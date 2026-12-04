import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson, Point } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { applyToPoint, inverse, type Matrix } from "transformation-matrix"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// U1 is the 74LS245 of KiCad's interf_u demo, whose pin 19 (CE) is an
// inverted pin. U2 and U3 are a box with one pin of each of KiCad's nine pin
// graphic styles, each pin named after its style: U2 as drawn in its library,
// U3 turned by 90 degrees.
const fixtureFileName = "pin-graphic-styles.kicad_sch"

// Where the fixture places each symbol, in millimetres on the sheet. The
// import places a schematic_component at that point.
const symbolPositions: Record<string, Point> = {
  U1: { x: 25.4, y: 38.1 },
  U2: { x: 81.28, y: 38.1 },
  U3: { x: 144.78, y: 38.1 },
}

type KicadPinShapes = {
  symbol: string
  pinLabel: string
  shapes: string[]
}

// The shapes KiCad 10.0.1 draws for the pins (kicad-cli sch export svg), in
// millimetres on the sheet: the pin line, a bubble "circle (center) r radius"
// and the strokes of the marks. A stroke is written from the end with the
// smaller x, or the smaller y when both ends have the same x.
//
// For U1 only its inverted pin is listed.
const kicadPinShapes: KicadPinShapes[] = [
  {
    symbol: "U1",
    pinLabel: "19 CE (inverted)",
    shapes: ["circle (17.145, 50.8) r 0.635", "(12.7, 50.8) (16.51, 50.8)"],
  },
  {
    symbol: "U2",
    pinLabel: "line",
    shapes: ["(58.42, 33.02) (63.5, 33.02)"],
  },
  {
    symbol: "U2",
    pinLabel: "inverted",
    shapes: ["circle (62.865, 35.56) r 0.635", "(58.42, 35.56) (62.23, 35.56)"],
  },
  {
    symbol: "U2",
    pinLabel: "clock",
    shapes: [
      "(58.42, 38.1) (63.5, 38.1)",
      "(63.5, 37.465) (64.77, 38.1) (63.5, 38.735)",
    ],
  },
  {
    symbol: "U2",
    pinLabel: "inverted_clock",
    shapes: [
      "circle (62.865, 40.64) r 0.635",
      "(58.42, 40.64) (62.23, 40.64)",
      "(63.5, 40.005) (64.77, 40.64) (63.5, 41.275)",
    ],
  },
  {
    symbol: "U2",
    pinLabel: "input_low",
    shapes: [
      "(58.42, 43.18) (63.5, 43.18)",
      "(62.23, 43.18) (62.23, 41.91) (63.5, 43.18)",
    ],
  },
  {
    symbol: "U2",
    pinLabel: "clock_low",
    shapes: [
      "(99.06, 33.02) (104.14, 33.02)",
      "(99.06, 32.385) (97.79, 33.02) (99.06, 33.655)",
      "(99.06, 33.02) (100.33, 31.75) (100.33, 33.02)",
    ],
  },
  {
    symbol: "U2",
    pinLabel: "output_low",
    shapes: [
      "(99.06, 35.56) (104.14, 35.56)",
      "(99.06, 34.29) (100.33, 35.56)",
    ],
  },
  {
    symbol: "U2",
    pinLabel: "edge_clock_high",
    shapes: [
      "(99.06, 37.465) (100.33, 38.1) (99.06, 38.735)",
      "(100.33, 38.1) (104.14, 38.1)",
    ],
  },
  {
    symbol: "U2",
    pinLabel: "non_logic",
    shapes: [
      "(99.06, 40.64) (104.14, 40.64)",
      "(98.425, 41.275) (99.695, 40.005)",
      "(98.425, 40.005) (99.695, 41.275)",
    ],
  },
  {
    symbol: "U3",
    pinLabel: "line",
    shapes: ["(139.7, 55.88) (139.7, 60.96)"],
  },
  {
    symbol: "U3",
    pinLabel: "inverted",
    shapes: [
      "circle (142.24, 56.515) r 0.635",
      "(142.24, 57.15) (142.24, 60.96)",
    ],
  },
  {
    symbol: "U3",
    pinLabel: "clock",
    shapes: [
      "(144.78, 55.88) (144.78, 60.96)",
      "(144.145, 55.88) (144.78, 54.61) (145.415, 55.88)",
    ],
  },
  {
    symbol: "U3",
    pinLabel: "inverted_clock",
    shapes: [
      "circle (147.32, 56.515) r 0.635",
      "(147.32, 57.15) (147.32, 60.96)",
      "(146.685, 55.88) (147.32, 54.61) (147.955, 55.88)",
    ],
  },
  {
    symbol: "U3",
    pinLabel: "input_low",
    shapes: [
      "(149.86, 55.88) (149.86, 60.96)",
      "(149.86, 55.88) (148.59, 57.15) (149.86, 57.15)",
    ],
  },
  {
    symbol: "U3",
    pinLabel: "clock_low",
    shapes: [
      "(139.7, 15.24) (139.7, 20.32)",
      "(139.065, 20.32) (139.7, 21.59) (140.335, 20.32)",
      "(139.7, 19.05) (138.43, 19.05) (139.7, 20.32)",
    ],
  },
  {
    symbol: "U3",
    pinLabel: "output_low",
    shapes: [
      "(142.24, 15.24) (142.24, 20.32)",
      "(140.97, 20.32) (142.24, 19.05)",
    ],
  },
  {
    symbol: "U3",
    pinLabel: "edge_clock_high",
    shapes: [
      "(144.145, 20.32) (144.78, 19.05) (145.415, 20.32)",
      "(144.78, 15.24) (144.78, 19.05)",
    ],
  },
  {
    symbol: "U3",
    pinLabel: "non_logic",
    shapes: [
      "(147.32, 15.24) (147.32, 20.32)",
      "(146.685, 19.685) (147.955, 20.955)",
      "(146.685, 20.955) (147.955, 19.685)",
    ],
  },
]

// U2 alone, with pin numbers 1 mm and pin names 2 mm high, in a project whose
// pin symbol size is 0 (Schematic Setup > Formatting > Pin symbol size).
// KiCad then sizes the marks from the pin texts instead of the pin symbol
// size. Two pins differ: the name of the clock pin has a text size of 0, and
// the number of the inverted_clock pin has no text size, which KiCad reads as
// its default of 1.27 mm.
const pinTextSizedMarksFileNames = [
  "pin-text-sized-marks.kicad_sch",
  "pin-text-sized-marks.kicad_pro",
]

// The shapes KiCad 10.0.1 draws for the pins of that U2 (kicad-cli sch export
// svg of the sheet beside its project file), written like kicadPinShapes. A
// bubble has a radius of half the height of the pin number: 0.5 mm, and
// 0.635 mm on the inverted_clock pin. A clock triangle is as wide and deep as
// the pin name is high: 2 mm, and 1 mm on the clock pin, whose name has a size
// of 0, so KiCad takes the height of its number instead.
const kicadShapesWithPinTextSizedMarks = [
  "(58.42, 33.02) (63.5, 33.02)",
  "circle (63, 35.56) r 0.5",
  "(58.42, 35.56) (62.5, 35.56)",
  "(58.42, 38.1) (63.5, 38.1)",
  "(63.5, 37.6) (64.5, 38.1) (63.5, 38.6)",
  "circle (62.865, 40.64) r 0.635",
  "(58.42, 40.64) (62.23, 40.64)",
  "(63.5, 39.64) (65.5, 40.64) (63.5, 41.64)",
  "(58.42, 43.18) (63.5, 43.18)",
  "(62.5, 43.18) (62.5, 42.18) (63.5, 43.18)",
  "(99.06, 33.02) (104.14, 33.02)",
  "(99.06, 32.02) (97.06, 33.02) (99.06, 34.02)",
  "(99.06, 33.02) (100.06, 32.02) (100.06, 33.02)",
  "(99.06, 35.56) (104.14, 35.56)",
  "(99.06, 34.56) (100.06, 35.56)",
  "(99.06, 37.1) (101.06, 38.1) (99.06, 39.1)",
  "(101.06, 38.1) (104.14, 38.1)",
  "(99.06, 40.64) (104.14, 40.64)",
  "(98.56, 41.14) (99.56, 40.14)",
  "(98.56, 40.14) (99.56, 41.14)",
]

// The shapes KiCad 10.0.1 draws for the pins of that U2 when its project sets
// a pin symbol size of 50 mils (1.27 mm) instead of 0: every mark is that
// size, whatever the pin texts.
const pinSymbolSizeMils = 50
const kicadShapesWithPinSymbolSize = [
  "(58.42, 33.02) (63.5, 33.02)",
  "circle (62.23, 35.56) r 1.27",
  "(58.42, 35.56) (60.96, 35.56)",
  "(58.42, 38.1) (63.5, 38.1)",
  "(63.5, 36.83) (66.04, 38.1) (63.5, 39.37)",
  "circle (62.23, 40.64) r 1.27",
  "(58.42, 40.64) (60.96, 40.64)",
  "(63.5, 39.37) (66.04, 40.64) (63.5, 41.91)",
  "(58.42, 43.18) (63.5, 43.18)",
  "(60.96, 43.18) (60.96, 40.64) (63.5, 43.18)",
  "(99.06, 33.02) (104.14, 33.02)",
  "(99.06, 31.75) (96.52, 33.02) (99.06, 34.29)",
  "(99.06, 33.02) (101.6, 30.48) (101.6, 33.02)",
  "(99.06, 35.56) (104.14, 35.56)",
  "(99.06, 33.02) (101.6, 35.56)",
  "(99.06, 36.83) (101.6, 38.1) (99.06, 39.37)",
  "(101.6, 38.1) (104.14, 38.1)",
  "(99.06, 40.64) (104.14, 40.64)",
  "(97.79, 41.91) (100.33, 39.37)",
  "(97.79, 39.37) (100.33, 41.91)",
]

// Pin symbol sizes outside the 0 to 1000 mils KiCad accepts from a project.
// With either of them as the pin symbol size of pin-text-sized-marks.kicad_pro,
// KiCad 10.0.1 draws that U2 as with its default of 25 mils: the shapes of U2
// in kicadPinShapes.
const pinSymbolSizesOutsideKicadRangeMils = [2000, -5]

// A symbol that is one input_low pin and nothing else. KiCad 10.0.1 draws its
// pin line 5.08 mm long and the slope of its mark 1.27 mm above the pin line.
const pinMarkInSymbolSizeFileName = "pin-mark-in-symbol-size.kicad_sch"

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

async function readFixture(fileName = fixtureFileName) {
  return Bun.file(new URL(`./${fileName}`, import.meta.url)).text()
}

async function importFixture(fileNames = [fixtureFileName]) {
  const files: { fileName: string; content: string }[] = []
  for (const fileName of fileNames) {
    files.push({ fileName, content: await readFixture(fileName) })
  }

  return importFiles(files)
}

/**
 * pin-text-sized-marks.kicad_sch in a project whose pin symbol size is the
 * given one instead of 0.
 */
async function importPinTextSizedMarksWithPinSymbolSize(
  projectPinSymbolSizeMils: number,
) {
  const sheetFileName = pinTextSizedMarksFileNames[0]!
  const projectFileName = pinTextSizedMarksFileNames[1]!
  const kicadProject = {
    schematic: { drawing: { pin_symbol_size: projectPinSymbolSizeMils } },
  }

  return importFiles([
    { fileName: sheetFileName, content: await readFixture(sheetFileName) },
    { fileName: projectFileName, content: JSON.stringify(kicadProject) },
  ])
}

function importFiles(files: { fileName: string; content: string }[]) {
  const converter = new KicadToCircuitJsonConverter()
  for (const file of files) {
    converter.addFile(file.fileName, file.content)
  }
  converter.runUntilFinished()

  return {
    imported: converter.getOutput(),
    sheetToSchematic: converter.ctx!.k2cMatSch!,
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

function formatMillimetres(millimetres: number) {
  return String(Math.round(millimetres * 10_000) / 10_000)
}

function formatStroke(pointsOnSheet: Point[]) {
  const first = pointsOnSheet[0]!
  const last = pointsOnSheet[pointsOnSheet.length - 1]!
  let orderedPoints = pointsOnSheet
  if (first.x > last.x || (first.x === last.x && first.y > last.y)) {
    orderedPoints = [...pointsOnSheet].reverse()
  }

  return orderedPoints
    .map(
      (point) =>
        `(${formatMillimetres(point.x)}, ${formatMillimetres(point.y)})`,
    )
    .join(" ")
}

/**
 * The lines, circles and unfilled paths the import draws for a symbol, in
 * millimetres on the KiCad sheet, written like kicadPinShapes. The body of
 * every symbol of the fixture is a filled rectangle, so for U2 and U3 these are
 * the shapes of the pins.
 */
function getImportedShapes({
  imported,
  sheetToSchematic,
  reference,
}: {
  imported: CircuitJson
  sheetToSchematic: Matrix
  reference: string
}) {
  const schematicToSheet = inverse(sheetToSchematic)
  const schematicUnitsPerMillimetre = Math.abs(sheetToSchematic.a)
  const toSheet = (point: Point) => {
    const pointOnSheet = applyToPoint(schematicToSheet, point)
    return {
      x: Math.round(pointOnSheet.x * 10_000) / 10_000,
      y: Math.round(pointOnSheet.y * 10_000) / 10_000,
    }
  }
  const symbolPosition = symbolPositions[reference]
  const schematicComponent = imported.find((element) => {
    if (element.type !== "schematic_component") return false
    const centerOnSheet = toSheet(element.center)
    return (
      centerOnSheet.x === symbolPosition?.x &&
      centerOnSheet.y === symbolPosition?.y
    )
  })
  if (schematicComponent?.type !== "schematic_component") {
    throw new Error(`Expected the import to place ${reference}`)
  }

  const shapes: string[] = []
  for (const element of imported) {
    if (!("schematic_component_id" in element)) continue
    if (
      element.schematic_component_id !==
      schematicComponent.schematic_component_id
    ) {
      continue
    }

    if (element.type === "schematic_line") {
      shapes.push(
        formatStroke([
          toSheet({ x: element.x1, y: element.y1 }),
          toSheet({ x: element.x2, y: element.y2 }),
        ]),
      )
    }
    if (element.type === "schematic_path" && !element.is_filled) {
      shapes.push(formatStroke(element.points.map(toSheet)))
    }
    if (element.type === "schematic_circle") {
      const centerOnSheet = toSheet(element.center)
      const radiusOnSheet = element.radius / schematicUnitsPerMillimetre
      let filling = ""
      if (element.is_filled) filling = " filled"
      shapes.push(
        `circle ${formatStroke([centerOnSheet])} r ${formatMillimetres(radiusOnSheet)}${filling}`,
      )
    }
  }

  return shapes.sort()
}

function getKicadShapes(reference: string) {
  return kicadPinShapes
    .filter((pin) => pin.symbol === reference)
    .flatMap((pin) => pin.shapes)
    .sort()
}

/** The pins of kicadPinShapes that the import does not draw like KiCad. */
function getPinsDrawnUnlikeKicad(
  importedFixture: Awaited<ReturnType<typeof importFixture>>,
) {
  const importedShapesBySymbol = new Map<string, string[]>()
  for (const reference of ["U1", "U2", "U3"]) {
    importedShapesBySymbol.set(
      reference,
      getImportedShapes({ ...importedFixture, reference }),
    )
  }

  return kicadPinShapes
    .filter((pin) =>
      pin.shapes.some(
        (shape) => !importedShapesBySymbol.get(pin.symbol)!.includes(shape),
      ),
    )
    .map((pin) => `${pin.symbol} ${pin.pinLabel}`)
}

test("repro20: snapshots pin graphic styles beside KiCad's own drawing", async () => {
  const importedFixture = await importFixture()
  const kicadSvg = await drawFixtureWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  const pinCount = kicadPinShapes.length
  const pinsDrawnUnlikeKicad = getPinsDrawnUnlikeKicad(importedFixture).length
  let importedSummary = `all ${pinCount} listed pins drawn the way KiCad draws them`
  if (pinsDrawnUnlikeKicad > 0) {
    importedSummary = `${pinsDrawnUnlikeKicad} of ${pinCount} listed pins drawn as plain lines, not the way KiCad draws them`
  }

  const panelWidth = 1200
  const panelHeight = 520
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">U1: 74LS245 of interf_u, pin 19 (CE) is inverted. U2 and U3 (turned by 90 degrees): one pin of each of KiCad's nine pin graphic styles, named after its style. Listed: CE and the 18 pins of U2 and U3</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    importedFixture.imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(
    import.meta.path,
    "pin-graphic-styles",
  )
}, 30_000)

test("repro20: draws the bubbles and marks of every pin graphic style like KiCad", async () => {
  const importedFixture = await importFixture()

  expect(getPinsDrawnUnlikeKicad(importedFixture)).toEqual([])
  const isBubble = (shape: string) => shape.startsWith("circle")
  expect(
    getImportedShapes({ ...importedFixture, reference: "U1" }).filter(isBubble),
  ).toEqual(getKicadShapes("U1").filter(isBubble))
  for (const reference of ["U2", "U3"]) {
    expect(getImportedShapes({ ...importedFixture, reference })).toEqual(
      getKicadShapes(reference),
    )
  }
})

test("repro20: sizes the marks from the pin texts when the project's pin symbol size is 0", async () => {
  const importedFixture = await importFixture(pinTextSizedMarksFileNames)

  expect(getImportedShapes({ ...importedFixture, reference: "U2" })).toEqual(
    [...kicadShapesWithPinTextSizedMarks].sort(),
  )
})

test("repro20: sizes the marks with the project's pin symbol size", async () => {
  const importedFixture =
    await importPinTextSizedMarksWithPinSymbolSize(pinSymbolSizeMils)

  expect(getImportedShapes({ ...importedFixture, reference: "U2" })).toEqual(
    [...kicadShapesWithPinSymbolSize].sort(),
  )
})

test("repro20: uses KiCad's default pin symbol size for a project size outside 0 to 1000 mils", async () => {
  for (const pinSymbolSizeOutsideRangeMils of pinSymbolSizesOutsideKicadRangeMils) {
    const importedFixture = await importPinTextSizedMarksWithPinSymbolSize(
      pinSymbolSizeOutsideRangeMils,
    )

    expect(getImportedShapes({ ...importedFixture, reference: "U2" })).toEqual(
      getKicadShapes("U2"),
    )
  }
})

test("repro20: counts the pin marks in the size of the symbol", async () => {
  const { imported, sheetToSchematic } = await importFixture([
    pinMarkInSymbolSizeFileName,
  ])
  const schematicComponent = imported.find(
    (element) => element.type === "schematic_component",
  )
  if (schematicComponent?.type !== "schematic_component") {
    throw new Error("Expected the import to place the symbol")
  }
  const schematicUnitsPerMillimetre = Math.abs(sheetToSchematic.a)

  expect(
    schematicComponent.size.width / schematicUnitsPerMillimetre,
  ).toBeCloseTo(5.08, 4)
  expect(
    schematicComponent.size.height / schematicUnitsPerMillimetre,
  ).toBeCloseTo(1.27, 4)
})
