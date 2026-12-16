import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../lib"

function convert(pad: string) {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "board.kicad_pcb",
    `(kicad_pcb (version 20240108)
    (generator "pcbnew") (general (thickness 1.6))
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (footprint "Test" (layer "F.Cu") (at 5 5)
      (property "Reference" "X1" (at 0 3) (layer "F.SilkS"))
      (pad "1" ${pad}))
    (gr_rect (start 0 0) (end 10 10) (stroke (width 0.05) (type default))
      (fill none) (layer "Edge.Cuts")))`,
  )
  converter.runUntilFinished()
  return converter
    .getOutput()
    .filter(
      (item) => item.type === "pcb_smtpad" || item.type === "pcb_plated_hole",
    )
}

function custom(size: string, anchor: string, primitives: string) {
  return convert(`smd custom (at 0 0 90) (size ${size}) (layers "F.Cu")
    (options (clearance outline) (anchor ${anchor}))
    (primitives ${primitives})`)
}

const square =
  "(gr_poly (pts (xy -1 -1) (xy 1 -1) (xy 1 1) (xy -1 1)) (width 0) (fill yes))"

test.failing("only elide rectangular anchors contained in polygon copper", () => {
  expect(custom("1 1", "rect", square)).toHaveLength(1)
  const pads = custom(
    "1 1",
    "rect",
    `
    (gr_poly (pts (xy 0 -1) (xy 1 -1) (xy 1 1) (xy 0 1)) (width 0) (fill yes))
    (gr_poly (pts (xy -1 0.6) (xy 1 0.6) (xy 1 1) (xy -1 1)) (width 0) (fill yes))`,
  )
  expect(pads.map((p) => p.shape)).toEqual([
    "polygon",
    "polygon",
    "rotated_rect",
  ])
  expect(new Set(pads.map((p) => p.pcb_port_id)).size).toBe(1)
  expect(
    custom(
      "0.01 0.01",
      "rect",
      "(gr_poly (pts (xy 0 0) (xy 1 0) (xy 0 1)) (width 0) (fill yes))",
    ),
  ).toHaveLength(2)
  expect(custom("0.4 0.4", "circle", square).map((p) => p.shape)).toEqual([
    "polygon",
    "circle",
  ])
})

test.failing("two end caps and a rectangular anchor form one rotated capsule", () => {
  const caps = `(gr_circle (center 0 0.4) (end 0.6 0.4) (width 0) (fill yes))
    (gr_circle (center 0 -0.4) (end 0.6 -0.4) (width 0) (fill yes))`
  const pads = custom("1.2 0.8", "rect", caps + square)
  expect(pads).toHaveLength(2)
  expect(pads[1]).toMatchObject({
    shape: "pill",
    width: 2,
    height: 1.2,
    radius: 0.6,
  })
  expect(custom("1.2 0.8", "rect", caps.replace("0.6", "0.7"))).toHaveLength(3)
})

test.failing("an offset unfilled circle has a hollow center and a separate anchor", () => {
  const pads = custom(
    "0.2 0.2",
    "rect",
    "(gr_circle (center -1 0) (end 0 0) (width 0.4) (fill no))",
  )
  expect(pads[2]).toMatchObject({ shape: "rotated_rect", x: 0, y: 0 })
  let area = 0
  for (const ring of pads.slice(0, 2)) {
    if (ring.shape !== "polygon") throw Error("expected polygon")
    area += ring.points.reduce((sum, p, i, points) => {
      const q = points[(i + 1) % points.length]!
      expect(Math.hypot(p.x, p.y + 1)).toBeGreaterThan(0.79)
      return sum + (p.x * q.y - q.x * p.y) / 2
    }, 0)
  }
  expect(area).toBeCloseTo(Math.PI * (1.2 ** 2 - 0.8 ** 2), 2)
})

test.failing("custom slot retains local dimensions and an explicit board angle", () => {
  for (const angle of [90, 37, -90]) {
    const [slot] = convert(`thru_hole custom (at 0 0 ${angle}) (size 3 2)
      (drill oval 0.4 1.4) (layers "*.Cu" "*.Mask")
      (options (clearance outline) (anchor rect)) (primitives ${square})`)
    if (slot?.shape !== "hole_with_polygon_pad") throw Error("expected slot")
    expect(Math.max(...slot.pad_outline.map((p) => p.x))).toBeCloseTo(1.5)
    expect(Math.max(...slot.pad_outline.map((p) => p.y))).toBeCloseTo(1)
    expect(slot).toMatchObject({
      hole_shape: "rotated_pill",
      hole_width: 0.4,
      hole_height: 1.4,
      ccw_rotation: (angle + 360) % 360,
    })
  }
})

test("mixed chamfer and radius preserve the cut and the remaining arcs", () => {
  const [pad] = convert(`smd roundrect (at 0 0) (size 2 1) (layers "F.Cu")
    (roundrect_rratio 0.2) (chamfer_ratio 0.3) (chamfer top_left)`)
  if (pad?.shape !== "polygon") throw Error("expected polygon")
  expect(pad.points.slice(0, 2)).toEqual([
    { x: -1, y: expect.closeTo(0.2) },
    { x: expect.closeTo(-0.7), y: 0.5 },
  ])
  expect(pad.points.length).toBeGreaterThan(8)
  expect(pad.points).toContainEqual({ x: expect.closeTo(0.8), y: 0.5 })
})
