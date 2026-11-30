import { expect, test } from "bun:test"
import "bun-match-svg"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import type { CircuitJson, Point, SchematicPath } from "circuit-json"
import { parseKicadSch } from "kicadts"
import { applyToPoint, fromString, inverse } from "transformation-matrix"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

const fixtureName = "esp32-poe-buses.kicad_sch"
const readFixture = () =>
  Bun.file(new URL(`./${fixtureName}`, import.meta.url)).text()

async function importSchematic(content: string) {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(fixtureName, content)
  converter.runUntilFinished()
  return { converter, imported: converter.getOutput() }
}

// Compare in native millimetres rather than relying on output order or IDs.
const segmentKey = (points: Point[]) =>
  JSON.stringify(
    points.map(({ x, y }) => [Number(x.toFixed(6)), Number(y.toFixed(6))]),
  )

function sourceGraphics(content: string) {
  const source = parseKicadSch(content)
  return [
    ...source.buses.map((bus) => ({
      points: bus.points!.points.map((point) => {
        if (!("x" in point)) throw new Error("Expected a straight bus point")
        return { x: point.x, y: point.y }
      }),
      color: "rgb(0, 0, 132)",
      width: bus.stroke?.width || 0.3048,
      dashed: bus.stroke?.type === "dash",
    })),
    ...source.busEntries.map((entry) => ({
      points: [
        { x: entry.at!.x, y: entry.at!.y },
        { x: entry.at!.x + entry.size!.x, y: entry.at!.y + entry.size!.y },
      ],
      color: "rgb(0, 150, 0)",
      width: entry.stroke?.width || 0.1524,
      dashed: entry.stroke?.type === "dash",
    })),
  ]
}

function checkGraphics(
  imported: CircuitJson,
  converter: KicadToCircuitJsonConverter,
  content: string,
) {
  const toNative = inverse(converter.ctx!.k2cMatSch!)
  const paths = imported.filter(
    (element): element is SchematicPath => element.type === "schematic_path",
  )
  const byGeometry = new Map(
    paths.map((path) => [
      segmentKey(path.points.map((point) => applyToPoint(toNative, point))),
      path,
    ]),
  )
  const expected = sourceGraphics(content)
  expect(paths).toHaveLength(expected.length)
  for (const graphic of expected) {
    const path = byGeometry.get(segmentKey(graphic.points))
    expect(path, segmentKey(graphic.points)).toBeDefined()
    expect(path!.stroke_color).toBe(graphic.color)
    expect(path!.stroke_width! * 15).toBeCloseTo(graphic.width, 6)
    expect(path!.is_dashed).toBe(graphic.dashed)
    expect(path!.is_filled).toBe(false)
  }
}

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

// A normal test keeps snapshot/export errors outside the expected failure.
test("repro14: compares Olimex bus geometry with KiCad's actual drawing", async () => {
  const content = await readFixture()
  expect(parseKicadSch(content).buses).toHaveLength(50)
  expect(parseKicadSch(content).busEntries).toHaveLength(44)
  const { converter, imported } = await importSchematic(content)
  const native = await takeKicadSnapshot({
    kicadFileContent: content,
    kicadFileType: "sch",
    generatePng: false,
    excludeDrawingSheet: true,
  })
  expect(native.exitCode).toBe(0)
  const nativeSvg = Object.values(native.generatedFileContent)[0]!.toString()
  const converted = convertCircuitJsonToSchematicSvg(imported, {
    width: 900,
    height: 1100,
    includeVersion: false,
  })
  const transform = converted.match(
    /data-real-to-screen-transform="([^"]+)"/,
  )?.[1]
  if (!transform) throw new Error("Missing schematic renderer transform")
  const toScreen = fromString(transform)
  const allPoints = sourceGraphics(content).flatMap((graphic) => graphic.points)
  const source = parseKicadSch(content)
  for (const wire of source.wires) {
    for (const point of wire.points!.points) {
      if ("x" in point) allPoints.push({ x: point.x, y: point.y })
    }
  }
  const x = Math.min(...allPoints.map((point) => point.x)) - 5
  const y = Math.min(...allPoints.map((point) => point.y)) - 5
  const width = Math.max(...allPoints.map((point) => point.x)) - x + 5
  const height = Math.max(...allPoints.map((point) => point.y)) - y + 5
  const screenPoint = (point: Point) =>
    applyToPoint(toScreen, applyToPoint(converter.ctx!.k2cMatSch!, point))
  const start = screenPoint({ x, y })
  const end = screenPoint({ x: x + width, y: y + height })
  const importedPathCount = imported.filter(
    (element) => element.type === "schematic_path",
  ).length
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1172" viewBox="0 0 1800 1172">
    <rect width="100%" height="100%" fill="#f5f1ed"/>
    <g font-family="sans-serif" fill="#111827">
      <text x="20" y="28" font-size="20">Native KiCad: 50 bus segments, 44 entries</text>
      <text x="920" y="28" font-size="20">Imported: ${importedPathCount} of 94 bus/entry graphics</text>
      <text x="20" y="55" font-size="16">Unchanged Olimex ESP32-PoE bus excerpt; 44 scalar wires. Both panels use the same native-coordinate region.</text>
    </g>
    <svg x="0" y="72" width="900" height="1100" viewBox="${x} ${y} ${width} ${height}">${svgContents(nativeSvg)}</svg>
    <svg x="900" y="72" width="900" height="1100" viewBox="${start.x} ${start.y} ${end.x - start.x} ${end.y - start.y}">${svgContents(converted)}</svg>
  </svg>`
  await expect(snapshot.replace(/[ \t]+$/gm, "")).toMatchSvgSnapshot(
    import.meta.path,
    "esp32-poe-buses",
  )
}, 30_000)

test.failing("repro14: retains all 50 Olimex buses and 44 signed bus entries", async () => {
  const content = await readFixture()
  const { imported, converter } = await importSchematic(content)
  checkGraphics(imported, converter, content)
})

test.failing("repro14: preserves explicit strokes and all bus-entry directions", async () => {
  const content = `(kicad_sch (version 20250114) (generator "eeschema")
    (paper "A4") (lib_symbols)
    (bus (pts (xy 10 10) (xy 30 10) (xy 30 30)) (stroke (width 0.6) (type dash)))
    (bus_entry (at 10 10) (size 2.54 2.54) (stroke (width 0.3) (type dash)))
    (bus_entry (at 20 10) (size -2.54 2.54) (stroke (width 0.3) (type default)))
    (bus_entry (at 30 20) (size 2.54 -2.54) (stroke (width 0.3) (type default)))
    (bus_entry (at 30 30) (size -2.54 -2.54) (stroke (width 0.3) (type default))))`
  const { imported, converter } = await importSchematic(content)
  checkGraphics(imported, converter, content)
})

test("repro14: keeps the 44 scalar wires separate from bus drawing", async () => {
  const content = await readFixture()
  const source = parseKicadSch(content)
  const { imported, converter } = await importSchematic(content)
  const toNative = inverse(converter.ctx!.k2cMatSch!)
  const traces = imported.filter(
    (element) => element.type === "schematic_trace",
  )
  expect(source.wires).toHaveLength(44)
  expect(traces).toHaveLength(44)
  expect(
    traces
      .map((trace) =>
        segmentKey(
          trace.edges.flatMap(({ from, to }) => [
            applyToPoint(toNative, from),
            applyToPoint(toNative, to),
          ]),
        ),
      )
      .sort(),
  ).toEqual(
    source.wires
      .map((wire) =>
        segmentKey(
          wire.points!.points.map((point) => {
            if (!("x" in point))
              throw new Error("Expected a straight wire point")
            return point
          }),
        ),
      )
      .sort(),
  )
  expect(imported.filter((element) => element.type === "source_net")).toEqual(
    [],
  )
  expect(imported.filter((element) => element.type === "source_trace")).toEqual(
    [],
  )
})
