import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

type Point = { x: number; y: number }

// Circuit JSON flips the KiCad Y axis, so clockwise routes have positive area here.
function signedArea(points: Point[]) {
  return (
    points.reduce((sum, p, i) => {
      const q = points[(i + 1) % points.length]!
      return sum + p.y * q.x - p.x * q.y
    }, 0) / 2
  )
}

const converter = new KicadToCircuitJsonConverter()
converter.addFile(
  "circles.kicad_pcb",
  `(kicad_pcb
  (version 20240108) (generator "pcbnew")
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (37 "F.SilkS" user)
    (44 "Edge.Cuts" user) (47 "F.CrtYd" user))
  (gr_rect (start -10 -10) (end 10 10) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_arc (start -3 0) (mid -5 0) (end -3 0) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (gr_arc (start 5.5 0) (mid 2.5 0) (end 5.5 0) (stroke (width 0.1) (type solid)) (layer "F.SilkS"))
  (gr_arc (start 1 1) (mid 1 1) (end 1 1) (stroke (width 0.2) (type solid)) (layer "F.SilkS"))
  (footprint "Circles" (layer "F.Cu") (at 0 4 30)
    (uuid "10000000-0000-4000-8000-000000000001")
    (property "Reference" "U1" (at 0 -3) (layer "F.SilkS"))
    (fp_arc (start 1.5 0) (mid -1.5 0) (end 1.5 0) (stroke (width 0.1) (type solid)) (layer "F.SilkS"))
    (fp_arc (start 2 0) (mid -2 0) (end 2 0) (stroke (width 0.05) (type solid)) (layer "F.CrtYd"))
    (pad "1" smd circle (at 0 0) (size 0.3 0.3) (layers "F.Cu"))))`,
)
converter.runUntilFinished()
const output = converter.getOutput()
const paths = output.filter((e) => e.type === "pcb_silkscreen_path")

test("rotated footprint silkscreen follows one complete circle", () => {
  const component = output.find((e) => e.type === "pcb_component")!
  const { route } = paths.find(
    (p) => p.pcb_component_id === component.pcb_component_id,
  )!
  expect(route.length).toBeGreaterThanOrEqual(64)
  for (const p of route) {
    const radius = Math.hypot(
      p.x - component.center.x,
      p.y - component.center.y,
    )
    expect(Math.abs(radius - 1.5)).toBeLessThan(1e-4)
  }
  const first = route[0]!
  const last = route.at(-1)!
  expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeLessThan(1e-6)
  expect(Math.abs(signedArea(route) - Math.PI * 1.5 ** 2)).toBeLessThan(0.1)
})

test("rotated footprint courtyard forms one valid contour", () => {
  const outlines = output.filter((e) => e.type === "pcb_courtyard_outline")
  expect(outlines).toHaveLength(1)
  expect(
    Math.abs(Math.abs(signedArea(outlines[0]!.outline)) - Math.PI * 4),
  ).toBeLessThan(0.1)
  expect(
    converter.ctx?.warnings?.filter((w) => /invalid top courtyard/i.test(w)) ??
      [],
  ).toHaveLength(0)
})

test("board silkscreen preserves the full circle", () => {
  const { route } = paths.find(
    (p) => !p.pcb_component_id && p.stroke_width === 0.1,
  )!
  expect(route.length).toBeGreaterThanOrEqual(32)
  expect(
    Math.abs(Math.abs(signedArea(route)) - Math.PI * 1.5 ** 2),
  ).toBeLessThan(0.1)
})

test("full circle inside Edge.Cuts becomes a cutout", () => {
  expect(output.find((e) => e.type === "pcb_board")?.width).toBeCloseTo(20)
  const cutouts = output.filter((e) => e.type === "pcb_cutout")
  expect(cutouts).toHaveLength(1)
  const cutout = cutouts[0]!
  if (cutout.shape !== "polygon") throw new Error("Expected polygon cutout")
  expect(Math.abs(Math.abs(signedArea(cutout.points)) - Math.PI)).toBeLessThan(
    0.1,
  )
})

test("zero-radius arc keeps finite fallback points", () => {
  const { route } = paths.find(
    (p) => !p.pcb_component_id && p.stroke_width === 0.2,
  )!
  expect(route).toHaveLength(2)
  for (const p of route) {
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBeTrue()
  }
})
