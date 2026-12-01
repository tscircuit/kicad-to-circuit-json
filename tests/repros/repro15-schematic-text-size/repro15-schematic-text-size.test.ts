import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// U1 is a box with a text in its body (LIB). Its Reference and its left pin
// (INH, 1) have KiCad's default text size of 1.27 mm, its Value (TEXT) and its
// right pin (ENL, 2) twice that. Around it are a power symbol (GND), a local
// label, a global label and a note at 1.27 mm and a note (HEAD) at 2.54 mm.
const fixtureFileName = "schematic-text-size.kicad_sch"

// The font size of every text of the fixture in KiCad 10.0.1's own drawing, in
// millimetres on the sheet.
//
// A KiCad text size is the height of a capital letter: KiCad draws the
// capitals of a 1.27 mm text 1.27 mm high. A font size is larger than the
// capitals of the font, and KiCad writes that text into its drawing with a
// font size of 1.693 mm, four thirds of the text size. font_size in Circuit
// JSON is a font size too.
const kicadFontSizes: Record<string, number> = {
  U1: 1.693,
  TEXT: 3.387,
  LIB: 1.693,
  INH: 1.693,
  "1": 1.693,
  ENL: 3.387,
  "2": 3.387,
  GND: 1.693,
  LOCAL: 1.693,
  GLOBAL: 1.693,
  NOTE: 1.693,
  HEAD: 3.387,
}

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

async function readFixture() {
  return Bun.file(new URL(`./${fixtureFileName}`, import.meta.url)).text()
}

async function importFixture() {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(fixtureFileName, await readFixture())
  converter.runUntilFinished()
  const imported = converter.getOutput()

  return {
    imported,
    importedFontSizes: getFontSizesOnKicadSheet(
      imported,
      Math.abs(converter.ctx!.k2cMatSch!.a),
    ),
  }
}

async function drawFixtureWithKicad() {
  const kicadSnapshot = await takeKicadSnapshot({
    kicadFileContent: await readFixture(),
    kicadFileType: "sch",
    generatePng: false,
    excludeDrawingSheet: true,
  })
  const kicadSvg = Object.values(kicadSnapshot.generatedFileContent)[0]
  if (!kicadSvg) throw new Error("Expected KiCad to draw the fixture")

  return kicadSvg.toString()
}

/**
 * The font size of every imported text of the fixture, in millimetres on the
 * KiCad sheet.
 */
function getFontSizesOnKicadSheet(
  circuitJson: CircuitJson,
  schematicUnitsPerMillimetre: number,
) {
  const fontSizes: Record<string, number> = {}
  for (const element of circuitJson) {
    if (
      element.type !== "schematic_text" &&
      element.type !== "schematic_net_label"
    ) {
      continue
    }
    if (!(element.text in kicadFontSizes)) continue
    if (element.font_size === undefined) continue

    const fontSizeOnSheet = element.font_size / schematicUnitsPerMillimetre
    fontSizes[element.text] = Math.round(fontSizeOnSheet * 1000) / 1000
  }

  return fontSizes
}

function countTextsSizedUnlikeKicad(importedFontSizes: Record<string, number>) {
  let textsSizedUnlikeKicad = 0
  for (const [text, kicadFontSize] of Object.entries(kicadFontSizes)) {
    if (importedFontSizes[text] !== kicadFontSize) textsSizedUnlikeKicad++
  }

  return textsSizedUnlikeKicad
}

test("repro15: snapshots schematic text beside KiCad's own drawing", async () => {
  const { imported, importedFontSizes } = await importFixture()
  const kicadSvg = await drawFixtureWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  const textCount = Object.keys(kicadFontSizes).length
  const textsSizedUnlikeKicad = countTextsSizedUnlikeKicad(importedFontSizes)
  let importedSummary = `all ${textCount} texts at the font size KiCad draws them with`
  if (textsSizedUnlikeKicad > 0) {
    importedSummary = `${textsSizedUnlikeKicad} of ${textCount} texts at another font size than KiCad draws them with`
  }

  const panelWidth = 920
  const panelHeight = 460
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">U1, its body text LIB and its left pin (INH, 1), GND, LOCAL, GLOBAL and NOTE have a text size of 1.27 mm; the Value TEXT, the right pin (ENL, 2) and HEAD have 2.54 mm</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "text-size")
}, 30_000)

test.failing("repro15: imports schematic text at the font size KiCad draws it with", async () => {
  const { importedFontSizes } = await importFixture()

  expect(importedFontSizes).toEqual(kicadFontSizes)
})
