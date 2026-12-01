import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToPcbSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// A 30 mm x 16 mm board with the same shapes drawn on the board itself (not in
// a footprint) on each silkscreen layer, F.SilkS on the left half and B.SilkS
// on the right half:
// - a filled rectangle, like the marker blocks beside the GND header pins of
//   the Arduino Uno board (tests/repros/repro02-arduino-uno);
// - an outline rectangle, like the frame around "UNO RC" on that board;
// - a filled polygon, like its USB-C logo;
// - a line, which the import already keeps.
const fixtureFileName = "board-silkscreen-shapes.kicad_pcb"

// The rectangles and polygons KiCad 10.0.1 draws on the two silkscreen layers
// (kicad-cli pcb export svg).
const kicadSilkscreenShapes = [
  "bottom filled polygon",
  "bottom filled rectangle",
  "bottom outline rectangle",
  "top filled polygon",
  "top filled rectangle",
  "top outline rectangle",
]

// Both halves of the snapshot show the board with this much room around it.
const boardMarginMm = 1

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

function addMarginToViewBox(viewBox: string, margin: number) {
  const [minX = 0, minY = 0, width = 0, height = 0] = viewBox
    .split(/\s+/)
    .map(Number)

  return [
    minX - margin,
    minY - margin,
    width + 2 * margin,
    height + 2 * margin,
  ].join(" ")
}

async function readFixture() {
  return Bun.file(new URL(`./${fixtureFileName}`, import.meta.url)).text()
}

async function importFixture() {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(fixtureFileName, await readFixture())
  converter.runUntilFinished()

  return converter.getOutput()
}

async function drawBoardWithKicad() {
  const kicadSnapshot = await takeKicadSnapshot({
    kicadFileContent: await readFixture(),
    kicadFileType: "pcb",
    generatePng: false,
  })
  const kicadSvg = Object.values(kicadSnapshot.generatedFileContent)[0]
  if (!kicadSvg) throw new Error("Expected KiCad to draw the board")

  return kicadSvg.toString()
}

function getSilkscreenShapes(circuitJson: CircuitJson) {
  const silkscreenShapes: string[] = []
  for (const element of circuitJson) {
    if (element.type === "pcb_silkscreen_rect") {
      let rectangleKind = "outline rectangle"
      if (element.is_filled) rectangleKind = "filled rectangle"
      silkscreenShapes.push(`${element.layer} ${rectangleKind}`)
    }
    if (element.type === "pcb_silkscreen_graphic") {
      silkscreenShapes.push(`${element.layer} filled polygon`)
    }
  }

  return silkscreenShapes.sort()
}

test("repro16: snapshots the silkscreen rectangles and polygons of a board beside KiCad's own drawing", async () => {
  const imported = await importFixture()
  const kicadSvg = await drawBoardWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native board viewBox")

  const importedShapeCount = getSilkscreenShapes(imported).length
  const kicadShapeCount = kicadSilkscreenShapes.length

  // KiCad's drawing is as large as the board, 30 mm x 16 mm, and the import
  // puts the middle of the board at the origin.
  const paddedKicadViewBox = addMarginToViewBox(kicadViewBox, boardMarginMm)
  const importedViewport = {
    minX: -15 - boardMarginMm,
    maxX: 15 + boardMarginMm,
    minY: -8 - boardMarginMm,
    maxY: 8 + boardMarginMm,
  }

  const panelWidth = 720
  const panelHeight = 405
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedShapeCount} of ${kicadShapeCount} silkscreen rectangles and polygons</text>
    <text x="16" y="53" font-size="15">On F.SilkS (left half) and on B.SilkS (right half): a filled rectangle, an outline rectangle, a filled polygon and a line</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#000"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${paddedKicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToPcbSvg(
    imported,
    {
      width: panelWidth,
      height: panelHeight,
      includeVersion: false,
      viewport: importedViewport,
    },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(
    import.meta.path,
    "silkscreen-shapes",
  )
}, 30_000)

test.failing("repro16: imports the rectangles and polygons drawn on the silkscreen of a board", async () => {
  const imported = await importFixture()

  expect(getSilkscreenShapes(imported)).toEqual(kicadSilkscreenShapes)
})
