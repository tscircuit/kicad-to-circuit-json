import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson, Point, SchematicText } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { applyToPoint, inverse, type Matrix } from "transformation-matrix"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// Q1 to Q6 are one transistor with (pin_names (offset 0)), the setting of Q1
// to Q3 of KiCad's pic_programmer demo, in each rotation (Q1, Q3, Q4, Q5) and
// mirrored (Q2, Q6). U1 to U5 are a box with a pin on each side:
// U1, U2  (pin_names (offset 1.016)), U2 rotated and mirrored
// U3      offset 0 and hidden pin numbers
// U4      offset 0 and hidden pin names
// U5      no pin_names in the file, which is KiCad's default offset of 0.508
const fixtureFileName = "pin-name-placement.kicad_sch"

type PinText = [
  text: string,
  /** Where the text is attached, in millimetres on the KiCad sheet */
  x: number,
  y: number,
  rotation: SchematicText["rotation"],
  anchor: SchematicText["anchor"],
]

// Where KiCad 10.0.1 attaches every pin name and number of the fixture, read
// from its own drawing, with the schematic_text rotation and anchor that draw
// it the same way. A rotation
// of -90 is text read from bottom to top, the only way KiCad writes pin text
// on a vertical pin.
//
// An offset of 0 puts the name beside the pin: above a horizontal pin, left of
// a vertical one, with the number on the other side. Any other offset puts the
// name inside the symbol, that far past the end of the pin, and the number
// where the name would have been. A number without a name takes the place of
// the name too. Text beside a pin is 0.254 mm from the middle of the pin line.
const kicadPinTexts: Record<string, PinText[]> = {
  Q1: [
    ["C", 19.286, 9.19, -90, "bottom"],
    ["1", 19.794, 9.19, -90, "top"],
    ["B", 14.46, 12.746, 0, "bottom"],
    ["2", 14.46, 13.254, 0, "top"],
    ["E", 19.286, 16.81, -90, "bottom"],
    ["3", 19.794, 16.81, -90, "top"],
  ],
  Q2: [
    ["C", 37.286, 16.81, -90, "bottom"],
    ["1", 37.794, 16.81, -90, "top"],
    ["B", 32.46, 12.746, 0, "bottom"],
    ["2", 32.46, 13.254, 0, "top"],
    ["E", 37.286, 9.19, -90, "bottom"],
    ["3", 37.794, 9.19, -90, "top"],
  ],
  Q3: [
    ["C", 49.19, 10.206, 0, "bottom"],
    ["1", 49.19, 10.714, 0, "top"],
    ["B", 52.746, 15.54, -90, "bottom"],
    ["2", 53.254, 15.54, -90, "top"],
    ["E", 56.81, 10.206, 0, "bottom"],
    ["3", 56.81, 10.714, 0, "top"],
  ],
  Q4: [
    ["C", 68.206, 16.81, -90, "bottom"],
    ["1", 68.714, 16.81, -90, "top"],
    ["B", 73.54, 12.746, 0, "bottom"],
    ["2", 73.54, 13.254, 0, "top"],
    ["E", 68.206, 9.19, -90, "bottom"],
    ["3", 68.714, 9.19, -90, "top"],
  ],
  Q5: [
    ["C", 92.81, 15.286, 0, "bottom"],
    ["1", 92.81, 15.794, 0, "top"],
    ["B", 88.746, 10.46, -90, "bottom"],
    ["2", 89.254, 10.46, -90, "top"],
    ["E", 85.19, 15.286, 0, "bottom"],
    ["3", 85.19, 15.794, 0, "top"],
  ],
  Q6: [
    ["C", 104.206, 9.19, -90, "bottom"],
    ["1", 104.714, 9.19, -90, "top"],
    ["B", 109.54, 12.746, 0, "bottom"],
    ["2", 109.54, 13.254, 0, "top"],
    ["E", 104.206, 16.81, -90, "bottom"],
    ["3", 104.714, 16.81, -90, "top"],
  ],
  U1: [
    ["IN", 8.666, 40, 0, "left"],
    ["1", 5.745, 39.746, 0, "bottom"],
    ["OUT", 19.334, 40, 0, "right"],
    ["2", 22.255, 39.746, 0, "bottom"],
    ["VCC", 14, 34.666, -90, "right"],
    ["3", 13.746, 31.745, -90, "bottom"],
    ["GND", 14, 45.334, -90, "left"],
    ["4", 13.746, 48.255, -90, "bottom"],
  ],
  U2: [
    ["IN", 38, 34.666, -90, "right"],
    ["1", 37.746, 31.745, -90, "bottom"],
    ["OUT", 38, 45.334, -90, "left"],
    ["2", 37.746, 48.255, -90, "bottom"],
    ["VCC", 32.666, 40, 0, "left"],
    ["3", 29.745, 39.746, 0, "bottom"],
    ["GND", 43.334, 40, 0, "right"],
    ["4", 46.255, 39.746, 0, "bottom"],
  ],
  U3: [
    ["IN", 53.745, 39.746, 0, "bottom"],
    ["OUT", 70.255, 39.746, 0, "bottom"],
    ["VCC", 61.746, 31.745, -90, "bottom"],
    ["GND", 61.746, 48.255, -90, "bottom"],
  ],
  U4: [
    ["1", 77.745, 39.746, 0, "bottom"],
    ["2", 94.255, 39.746, 0, "bottom"],
    ["3", 85.746, 31.745, -90, "bottom"],
    ["4", 85.746, 48.255, -90, "bottom"],
  ],
  U5: [
    ["IN", 104.158, 40, 0, "left"],
    ["1", 101.745, 39.746, 0, "bottom"],
    ["OUT", 115.842, 40, 0, "right"],
    ["2", 118.255, 39.746, 0, "bottom"],
    ["VCC", 110, 34.158, -90, "right"],
    ["3", 109.746, 31.745, -90, "bottom"],
    ["GND", 110, 45.842, -90, "left"],
    ["4", 109.746, 48.255, -90, "bottom"],
  ],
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
    importedPinTexts: getImportedPinTexts(
      imported,
      inverse(converter.ctx!.k2cMatSch!),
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

type ImportedText = SchematicText & {
  /** Where the text is attached, in millimetres on the KiCad sheet */
  sheetPosition: Point
}

/**
 * For every pin text of KiCad's drawing, the imported text with the same
 * content that is nearest to it, written the way kicadPinTexts is.
 */
function getImportedPinTexts(
  circuitJson: CircuitJson,
  circuitJsonToKicadSheet: Matrix,
) {
  const importedTexts: ImportedText[] = []
  for (const element of circuitJson) {
    if (element.type !== "schematic_text") continue
    importedTexts.push({
      ...element,
      sheetPosition: applyToPoint(circuitJsonToKicadSheet, element.position),
    })
  }
  const roundToMicrometre = (millimetres: number) =>
    Math.round(millimetres * 1000) / 1000

  const importedPinTexts: Record<string, PinText[]> = {}
  for (const [symbol, pinTexts] of Object.entries(kicadPinTexts)) {
    importedPinTexts[symbol] = pinTexts.map(([text, x, y]) => {
      const distanceToKicadText = (importedText: ImportedText) =>
        Math.hypot(
          importedText.sheetPosition.x - x,
          importedText.sheetPosition.y - y,
        )
      const nearest = importedTexts
        .filter((importedText) => importedText.text === text)
        .sort((a, b) => distanceToKicadText(a) - distanceToKicadText(b))[0]
      if (!nearest) throw new Error(`${symbol}: pin text ${text} not imported`)

      return [
        text,
        roundToMicrometre(nearest.sheetPosition.x),
        roundToMicrometre(nearest.sheetPosition.y),
        nearest.rotation,
        nearest.anchor,
      ]
    })
  }

  return importedPinTexts
}

function countPinTextsPlacedUnlikeKicad(
  importedPinTexts: Record<string, PinText[]>,
) {
  let pinTextsPlacedUnlikeKicad = 0
  for (const [symbol, pinTexts] of Object.entries(kicadPinTexts)) {
    pinTexts.forEach((kicadPinText, index) => {
      const importedPinText = importedPinTexts[symbol]?.[index]
      if (JSON.stringify(importedPinText) !== JSON.stringify(kicadPinText)) {
        pinTextsPlacedUnlikeKicad++
      }
    })
  }

  return pinTextsPlacedUnlikeKicad
}

test("repro13: snapshots pin names and numbers beside KiCad's own drawing", async () => {
  const { imported, importedPinTexts } = await importFixture()
  const kicadSvg = await drawFixtureWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  const pinTextCount = Object.values(kicadPinTexts).flat().length
  const pinTextsPlacedUnlikeKicad =
    countPinTextsPlacedUnlikeKicad(importedPinTexts)
  let importedSummary = `all ${pinTextCount} pin names and numbers placed where KiCad places them`
  if (pinTextsPlacedUnlikeKicad > 0) {
    importedSummary = `${pinTextsPlacedUnlikeKicad} of ${pinTextCount} pin names and numbers placed another way`
  }

  const panelWidth = 920
  const panelHeight = 445
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">A transistor with pin name offset 0 in each rotation (Q1, Q3, Q4, Q5) and mirrored (Q2, Q6); a box with pin names inside (U1, U2, U5) and with offset 0 and hidden numbers (U3) or names (U4)</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "pin-text")
}, 30_000)

test.failing("repro13: places pin names and numbers where KiCad does", async () => {
  const { importedPinTexts } = await importFixture()
  expect(importedPinTexts).toEqual(kicadPinTexts)
})
