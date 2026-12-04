import { expect, test } from "bun:test"
import "bun-match-svg"
import { join } from "node:path"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// The sheet "USB" of KiCad's demos/cm5_minima/CM5_MINIMA_3.kicad_sch (file
// version 20250610, saved by a KiCad 10 development build), moved to the
// corner of a small page, without its pins. Its file name field is hidden the
// way KiCad 10 writes it: with (hide yes) inside the (property ...). KiCad 7
// to 9 wrote it inside the field's (effects ...) instead.
const fixtureFileName = "hidden-sheet-file.kicad_sch"
const fixtureSheetName = "USB"
const hiddenSheetFileName = "USB.kicad_sch"

// The only sheet field text KiCad 10.0.1 draws for the fixture.
const kicadSheetFieldTexts = ["USB"]

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

function getFixturePath() {
  return join(import.meta.dir, fixtureFileName)
}

async function importFixture() {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(fixtureFileName, await Bun.file(getFixturePath()).text())
  converter.runUntilFinished()

  return converter.getOutput()
}

// KiCad draws every sheet of the hierarchy. It names the drawing of a sheet
// after the root file and the sheet, "<root>-<sheet name>.svg"
// (SCHEMATIC::GetUniqueFilenameForCurrentSheet), and the drawing of the root
// sheet after the root file alone.
async function drawRootSheetWithKicad() {
  const kicadSnapshot = await takeKicadSnapshot({
    kicadFilePath: getFixturePath(),
    kicadFileType: "sch",
    generatePng: false,
    excludeDrawingSheet: true,
  })
  const rootDrawingName = Object.keys(kicadSnapshot.generatedFileContent).find(
    (drawingName) => !drawingName.endsWith(`-${fixtureSheetName}.svg`),
  )
  if (!rootDrawingName) throw new Error("Expected KiCad to draw the root sheet")

  return kicadSnapshot.generatedFileContent[rootDrawingName]!.toString()
}

// The fixture has no symbols, labels or notes: every text is a sheet field.
function getSheetFieldTexts(circuitJson: CircuitJson) {
  return circuitJson
    .filter((element) => element.type === "schematic_text")
    .map((schematicText) => schematicText.text)
}

test("repro24: snapshots a sheet with a hidden file name beside KiCad's own drawing", async () => {
  const imported = await importFixture()
  const kicadSvg = await drawRootSheetWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  const drawsHiddenFileName = getSheetFieldTexts(imported).some((text) =>
    text.includes(hiddenSheetFileName),
  )
  let importedSummary = "hidden file name left out, like KiCad"
  if (drawsHiddenFileName) {
    importedSummary = `draws the hidden file name ${hiddenSheetFileName}`
  }

  const panelWidth = 880
  const panelHeight = 600
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">Sheet "${fixtureSheetName}" from KiCad's cm5_minima demo. Its file name field has (hide yes) inside the property, as KiCad 10 writes it</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "sheet-fields")
}, 30_000)

test.failing("repro24: leaves out a sheet field hidden with (hide yes) on its property", async () => {
  const imported = await importFixture()

  expect(getSheetFieldTexts(imported)).toEqual(kicadSheetFieldTexts)
})
