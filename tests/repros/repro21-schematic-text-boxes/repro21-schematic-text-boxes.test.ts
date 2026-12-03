import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { applyToPoint, inverse, type Matrix } from "transformation-matrix"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// Seven KiCad text boxes:
// - The note of KiCad's IBIS demo (demos/simulation/ibis): a 78.74 x 30.48 mm
//   box with KiCad's default border (width 0, no colour), a 1.27 mm text
//   justified left top, and paragraphs separated by line breaks.
// - Six numbered cells of the LED matrix of the Arduino UNO R4 WiFi: 10.16 mm
//   boxes with a black border and a bold 2.54 mm number, without justify.
const fixtureFileName = "schematic-text-boxes.kicad_sch"

const ibisNote = [
  'IBIS models are either "drivers" or "devices".',
  "",
  "Drivers simulate outputs from an IC. In addition to modifying the device parasitics, you can select from several types of output waveforms in the Simulation Model Editor:",
  "- rectangle waves",
  "- PRBS patterns",
  "- constant values (high, low, or high impedance)",
  "",
  "Devices simulate inputs to an IC. You can modify the device parisitics in the Simulation Model Editor.",
  "",
  "This demo contains one driver (output) for each type of output waveform and one device (input).",
].join("\n")

// The border KiCad 10.0.1 draws for each text box (kicad-cli sch export svg),
// in millimetres on the sheet, y pointing down like KiCad's. A border of width
// 0 is drawn with the default line width of the schematic, 0.1524 mm.
const kicadBorders = [
  { x: 203.2, y: 15.24, width: 78.74, height: 30.48, strokeWidth: 0.1524 },
  { x: 157.48, y: 20.574, width: 10.16, height: 10.16, strokeWidth: 0.1524 },
  { x: 167.64, y: 20.574, width: 10.16, height: 10.16, strokeWidth: 0.1524 },
  { x: 177.8, y: 20.574, width: 10.16, height: 10.16, strokeWidth: 0.1524 },
  { x: 157.48, y: 30.734, width: 10.16, height: 10.16, strokeWidth: 0.1524 },
  { x: 167.64, y: 30.734, width: 10.16, height: 10.16, strokeWidth: 0.1524 },
  { x: 177.8, y: 30.734, width: 10.16, height: 10.16, strokeWidth: 0.1524 },
]
const kicadCellBorderColor = "rgba(0, 0, 0, 1)"

// Where KiCad 10.0.1 attaches the text of each text box, in millimetres on
// the sheet. The note is justified left top: KiCad attaches it at the top left
// corner of its box, inside a margin of 0.9525 mm (three quarters of its text
// size). The numbers have no justify, which KiCad reads as centred: each is
// attached at the centre of its box.
const kicadTexts = [
  { text: ibisNote, x: 204.1525, y: 16.1925 },
  { text: "1", x: 162.56, y: 25.654 },
  { text: "2", x: 172.72, y: 25.654 },
  { text: "3", x: 182.88, y: 25.654 },
  { text: "13", x: 162.56, y: 35.814 },
  { text: "14", x: 172.72, y: 35.814 },
  { text: "15", x: 182.88, y: 35.814 },
]

// The part of the sheet that holds the text boxes, with a margin. Both
// drawings are framed to it.
const frameOnSheet = { x: 152.5, y: 10, width: 135, height: 41 }

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

const roundMillimetres = (millimetres: number) =>
  Math.round(millimetres * 10_000) / 10_000

async function readFixture() {
  return Bun.file(new URL(`./${fixtureFileName}`, import.meta.url)).text()
}

async function importFixture() {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(fixtureFileName, await readFixture())
  converter.runUntilFinished()

  return {
    imported: converter.getOutput(),
    schematicToSheet: inverse(converter.ctx!.k2cMatSch!),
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
 * Draws the import framed to the same part of the sheet as KiCad's drawing.
 * circuit-to-svg 0.0.473 measures a text as one line, as wide as all its
 * characters, when it fits the drawing into the picture, so the long note
 * shrinks the whole drawing. Where the imported borders landed in the picture
 * tells which part of it shows frameOnSheet. Without them the whole picture is
 * shown.
 */
function drawImport(
  imported: CircuitJson,
  panelSize: { width: number; height: number },
) {
  const importedSvg = convertCircuitJsonToSchematicSvg(imported, panelSize)
  const borderRects = [
    ...importedSvg.matchAll(
      /class="sch-rect" x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g,
    ),
  ].map(([, x, y, width, height]) => ({
    left: Number(x),
    top: Number(y),
    right: Number(x) + Number(width),
  }))

  let viewBox = `0 0 ${panelSize.width} ${panelSize.height}`
  if (borderRects.length > 0) {
    const left = Math.min(...borderRects.map((rect) => rect.left))
    const top = Math.min(...borderRects.map((rect) => rect.top))
    const right = Math.max(...borderRects.map((rect) => rect.right))
    const leftOnSheet = Math.min(...kicadBorders.map((border) => border.x))
    const topOnSheet = Math.min(...kicadBorders.map((border) => border.y))
    const rightOnSheet = Math.max(
      ...kicadBorders.map((border) => border.x + border.width),
    )
    const pixelsPerMillimetre = (right - left) / (rightOnSheet - leftOnSheet)
    viewBox = [
      left + (frameOnSheet.x - leftOnSheet) * pixelsPerMillimetre,
      top + (frameOnSheet.y - topOnSheet) * pixelsPerMillimetre,
      frameOnSheet.width * pixelsPerMillimetre,
      frameOnSheet.height * pixelsPerMillimetre,
    ].join(" ")
  }

  return `<svg width="${panelSize.width}" height="${panelSize.height}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(importedSvg)}</svg>`
}

/** The imported borders, in millimetres on the KiCad sheet. */
function getBordersOnSheet(circuitJson: CircuitJson, schematicToSheet: Matrix) {
  const millimetresPerSchematicUnit = Math.abs(schematicToSheet.a)
  return circuitJson
    .filter((element) => element.type === "schematic_rect")
    .map((rect) => {
      const center = applyToPoint(schematicToSheet, rect.center)
      const width = rect.width * millimetresPerSchematicUnit
      const height = rect.height * millimetresPerSchematicUnit
      return {
        x: roundMillimetres(center.x - width / 2),
        y: roundMillimetres(center.y - height / 2),
        width: roundMillimetres(width),
        height: roundMillimetres(height),
        strokeWidth: roundMillimetres(
          (rect.stroke_width ?? 0) * millimetresPerSchematicUnit,
        ),
      }
    })
}

/** The imported texts, attached where on the KiCad sheet, in millimetres. */
function getTextsOnSheet(circuitJson: CircuitJson, schematicToSheet: Matrix) {
  return circuitJson
    .filter((element) => element.type === "schematic_text")
    .map((schematicText) => {
      const position = applyToPoint(schematicToSheet, schematicText.position)
      return {
        text: schematicText.text,
        x: roundMillimetres(position.x),
        y: roundMillimetres(position.y),
      }
    })
}

test("repro21: snapshots schematic text boxes beside KiCad's own drawing", async () => {
  const { imported, schematicToSheet } = await importFixture()
  const kicadSvg = await drawFixtureWithKicad()

  const importedBorderCount = getBordersOnSheet(
    imported,
    schematicToSheet,
  ).length
  const importedTextCount = getTextsOnSheet(imported, schematicToSheet).length
  const importedSummary = `${importedBorderCount} of ${kicadBorders.length} borders and ${importedTextCount} of ${kicadTexts.length} texts drawn`

  const panelWidth = 900
  const panelHeight = 300
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">Six numbered cells of the Arduino UNO R4 WiFi LED matrix (black border, number centred) and the note of KiCad's IBIS demo (default border, text left top, line breaks)</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${frameOnSheet.x} ${frameOnSheet.y} ${frameOnSheet.width} ${frameOnSheet.height}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${drawImport(imported, {
    width: panelWidth,
    height: panelHeight,
  })}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "text-boxes")
}, 30_000)

test.failing("repro21: draws the border of every text box where KiCad draws it", async () => {
  const { imported, schematicToSheet } = await importFixture()

  expect(getBordersOnSheet(imported, schematicToSheet)).toEqual(kicadBorders)
  const cellBorderColors = imported
    .filter((element) => element.type === "schematic_rect")
    .slice(1)
    .map((rect) => rect.color)
  expect(cellBorderColors).toEqual(Array(6).fill(kicadCellBorderColor))
})

test.failing("repro21: writes the text of every text box where KiCad attaches it", async () => {
  const { imported, schematicToSheet } = await importFixture()

  expect(getTextsOnSheet(imported, schematicToSheet)).toEqual(kicadTexts)
  const noteAnchors = imported
    .filter((element) => element.type === "schematic_text")
    .filter((schematicText) => schematicText.text === ibisNote)
    .map((schematicText) => schematicText.anchor)
  expect(noteAnchors).toEqual(["top_left"])
})
