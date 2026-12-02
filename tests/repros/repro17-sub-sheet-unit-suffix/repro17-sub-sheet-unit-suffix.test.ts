import { expect, test } from "bun:test"
import "bun-match-svg"
import { join } from "node:path"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// A project of two sheets that share the four buffer gates of U1, like the
// resistor network RN1 of the Arduino Uno, whose resistors are spread over
// the root sheet and two sub-sheets:
// - The root sheet has the first two gates, U1A and U1B, and a sheet symbol
//   "Outputs" for the sub-sheet.
// - The sub-sheet has the other two gates, U1C and U1D, and a buffer U2 whose
//   symbol has one unit.
const rootSheetFileName = "sub-sheet-units.kicad_sch"
const subSheetFileName = "output-gates.kicad_sch"
const subSheetName = "Outputs"

// The Reference texts KiCad 10.0.1 draws on the sub-sheet when it draws the
// project (kicad-cli sch export svg on the root sheet).
const kicadReferenceTexts = ["U1C", "U1D", "U2"]

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

function getFixturePath(fileName: string) {
  return join(import.meta.dir, fileName)
}

// The sub-sheet is imported the way tscircuit desktop opens it: as a file of
// its own, without the root sheet.
async function importSubSheet() {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    subSheetFileName,
    await Bun.file(getFixturePath(subSheetFileName)).text(),
  )
  converter.runUntilFinished()

  return converter.getOutput()
}

// KiCad draws every sheet of the project when it is given the root sheet, and
// names the drawing of a sub-sheet after the root sheet and the sheet symbol.
async function drawSubSheetWithKicad() {
  const kicadSnapshot = await takeKicadSnapshot({
    kicadFilePath: getFixturePath(rootSheetFileName),
    kicadFileType: "sch",
    generatePng: false,
    excludeDrawingSheet: true,
  })
  const subSheetDrawingName = Object.keys(
    kicadSnapshot.generatedFileContent,
  ).find((drawingName) => drawingName.endsWith(`-${subSheetName}.svg`))
  if (!subSheetDrawingName) {
    throw new Error("Expected KiCad to draw the sub-sheet")
  }

  return kicadSnapshot.generatedFileContent[subSheetDrawingName]!.toString()
}

// Every Reference of the fixture is a U followed by a number. Its other texts
// are Values such as "unit 3 of 4".
function getReferenceTexts(circuitJson: CircuitJson) {
  return circuitJson
    .filter((element) => element.type === "schematic_text")
    .map((schematicText) => schematicText.text)
    .filter((text) => /^U\d/.test(text))
    .sort()
}

test("repro17: snapshots the Reference text of multi-unit symbols on a sub-sheet beside KiCad's own drawing", async () => {
  const imported = await importSubSheet()
  const kicadSvg = await drawSubSheetWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  const importedReferenceTexts = getReferenceTexts(imported)
  const referencesWrittenUnlikeKicad = kicadReferenceTexts.filter(
    (kicadReferenceText) =>
      !importedReferenceTexts.includes(kicadReferenceText),
  ).length
  let importedSummary = `all ${kicadReferenceTexts.length} References written the way KiCad writes them`
  if (referencesWrittenUnlikeKicad > 0) {
    importedSummary = `${referencesWrittenUnlikeKicad} of ${kicadReferenceTexts.length} References written without their unit`
  }

  const panelWidth = 880
  const panelHeight = 320
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad: the sub-sheet drawn in its project</text>
    <text x="${panelWidth + 16}" y="27">Imported sub-sheet file: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">Sub-sheet "${subSheetName}": the third and fourth of the four gates of U1, whose first two gates are on the root sheet, and U2, which has one unit</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "reference-text")
}, 30_000)

test.failing("repro17: writes the unit of a multi-unit symbol behind its Reference on a sub-sheet", async () => {
  const imported = await importSubSheet()

  expect(getReferenceTexts(imported)).toEqual(kicadReferenceTexts)
})
