import { expect, test } from "bun:test"
import Flatten from "@flatten-js/core"
import type { PcbPlatedHole, PcbSmtPadPolygon, PcbTrace } from "circuit-json"
import { KicadToCircuitJsonConverter } from "../../lib"
import { isPointInsidePolygonContours } from "../../lib/stages/pcb/polygon-contours"

function getPolygonArea(points: Array<{ x: number; y: number }>): number {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const current = points[i]!
    const next = points[(i + 1) % points.length]!
    area += current.x * next.y - next.x * current.y
  }
  return Math.abs(area) / 2
}

function getBounds(points: Array<{ x: number; y: number }>) {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  }
}

test("custom SMD pads preserve gr_line primitives, rotation, zero-size anchors, and trace connectivity", () => {
  // Board centered at (10, 10) in KiCad space so (10, 10) maps to (0, 0) in Circuit JSON.
  const kicadPcb = `(kicad_pcb
    (version 20241229)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (31 "B.Cu" signal)
      (44 "Edge.Cuts" user)
    )
    (net 0 "")
    (net 1 "SIG")
    (gr_rect (start 0 0) (end 20 20) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
    (footprint "Test:CustomLinePads"
      (layer "F.Cu")
      (at 10 10 180)
      (uuid "10000000-0000-0000-0000-000000000001")
      (property "Reference" "J1" (at 0 0) (layer "F.SilkS") (effects (font (size 1 1))))
      (pad "1" smd custom
        (at 0 0 90)
        (size 0 0)
        (layers "F.Cu")
        (net 1 "SIG")
        (options (clearance outline) (anchor rect))
        (primitives
          (gr_line (start 0 0) (end 2 0) (width 1))
        )
      )
      (pad "2" connect custom
        (at -4 0 0)
        (size 0.001 0.001)
        (layers "F.Cu")
        (options (clearance outline) (anchor circle))
        (primitives
          (width 0.8)
          (gr_line (start 0 0) (end 2 0))
        )
      )
    )
    (segment (start 10 8) (end 14 8) (width 0.25) (layer "F.Cu") (net 1))
  )`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("custom-line-pads.kicad_pcb", kicadPcb)
  converter.runUntilFinished()

  const output = converter.getOutput()
  const pad1Elements = output.filter(
    (el): el is PcbSmtPadPolygon =>
      el.type === "pcb_smtpad" && Boolean(el.port_hints?.includes("1")),
  )
  // Pad 1 has (size 0 0) anchor + one gr_line primitive: must emit exactly one
  // polygon pad and no phantom 1x1mm anchor rectangle.
  expect(pad1Elements).toHaveLength(1)
  const pad1 = pad1Elements[0]!
  expect(pad1.shape).toBe("polygon")

  // Pad angle is absolute 90° CCW: local segment (0,0)->(2,0) width 1 rotates to
  // (0,0)->(0,+2) in Circuit JSON (Y-up), spanning x in [-0.5, 0.5], y in [-0.5, 2.5].
  const bounds1 = getBounds(pad1.points)
  expect(bounds1.minX).toBeCloseTo(-0.5, 2)
  expect(bounds1.maxX).toBeCloseTo(0.5, 2)
  expect(bounds1.minY).toBeCloseTo(-0.5, 2)
  expect(bounds1.maxY).toBeCloseTo(2.5, 2)
  // Analytical capsule area: 2 * 1 + pi * 0.5^2 = 2.785398...
  expect(getPolygonArea(pad1.points)).toBeCloseTo(2 + Math.PI / 4, 1)
  expect(
    new Flatten.Polygon(pad1.points.map((p) => [p.x, p.y])).isValid(),
  ).toBe(true)

  // Trace starting at KiCad (10, 8) -> CJ (0, +2) lands on the tip of pad 1's
  // gr_line copper and must resolve start_pcb_port_id to pad 1's pcb_port.
  const trace = output.find((el): el is PcbTrace => el.type === "pcb_trace")
  expect(trace).toBeDefined()
  const startWire = trace?.route.find((pt) => pt.route_type === "wire")
  expect(startWire?.route_type === "wire" && startWire.start_pcb_port_id).toBe(
    pad1.pcb_port_id,
  )

  // Pad 2 is a "connect" custom pad whose gr_line inherits (width 0.8) from its
  // parent (primitives (width 0.8) ...).
  const pad2Elements = output.filter(
    (el): el is PcbSmtPadPolygon =>
      el.type === "pcb_smtpad" && Boolean(el.port_hints?.includes("2")),
  )
  expect(pad2Elements).toHaveLength(1)
  const pad2 = pad2Elements[0]!
  expect(pad2.shape).toBe("polygon")
  // Footprint at (10,10) rotated 180° moves local pad (-4,0) to KiCad (14,10) -> CJ (+4,0).
  // Pad angle is absolute 0°, so segment (0,0)->(2,0) width 0.8 spans x in [3.6, 6.4], y in [-0.4, 0.4].
  const bounds2 = getBounds(pad2.points)
  expect(bounds2.minX).toBeCloseTo(3.6, 2)
  expect(bounds2.maxX).toBeCloseTo(6.4, 2)
  expect(bounds2.minY).toBeCloseTo(-0.4, 2)
  expect(bounds2.maxY).toBeCloseTo(0.4, 2)
})

test("custom SMD pads preserve gr_arc primitives including thick arcs and trace connectivity", () => {
  const sqrt2 = Math.SQRT2
  const kicadPcb = `(kicad_pcb
    (version 20241229)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (31 "B.Cu" signal)
      (44 "Edge.Cuts" user)
    )
    (net 0 "")
    (net 1 "ARC_NET")
    (gr_rect (start 0 0) (end 20 20) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
    (footprint "Test:CustomArcPads"
      (layer "F.Cu")
      (at 10 10 0)
      (uuid "10000000-0000-0000-0000-000000000002")
      (property "Reference" "J2" (at 0 0) (layer "F.SilkS") (effects (font (size 1 1))))
      (pad "1" smd custom
        (at 0 0 0)
        (size 0.001 0.001)
        (layers "F.Cu")
        (net 1 "ARC_NET")
        (options (clearance outline) (anchor circle))
        (primitives
          (gr_arc (start 2 0) (mid ${sqrt2} ${sqrt2}) (end 0 2) (width 1))
        )
      )
      (pad "2" smd custom
        (at -5 0 0)
        (size 0.001 0.001)
        (layers "F.Cu")
        (options (clearance outline) (anchor circle))
        (primitives
          (gr_arc (start 0.5 0) (mid 0 0.5) (end -0.5 0) (width 1.5))
        )
      )
    )
    (segment (start ${10 + sqrt2} ${10 + sqrt2}) (end 15 15) (width 0.25) (layer "F.Cu") (net 1))
  )`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("custom-arc-pads.kicad_pcb", kicadPcb)
  converter.runUntilFinished()

  const output = converter.getOutput()
  const pad1Elements = output.filter(
    (el): el is PcbSmtPadPolygon =>
      el.type === "pcb_smtpad" && Boolean(el.port_hints?.includes("1")),
  )
  expect(pad1Elements).toHaveLength(1)
  const pad1 = pad1Elements[0]!
  expect(pad1.shape).toBe("polygon")

  // In KiCad Y-down, arc sweeps from (2,0) through (sqrt2,sqrt2) to (0,2) with width 1.
  // In Circuit JSON Y-up, y is negated: x in [-0.5, 2.5], y in [-2.5, 0.5].
  const bounds1 = getBounds(pad1.points)
  expect(bounds1.minX).toBeCloseTo(-0.5, 2)
  expect(bounds1.maxX).toBeCloseTo(2.5, 2)
  expect(bounds1.minY).toBeCloseTo(-2.5, 2)
  expect(bounds1.maxY).toBeCloseTo(0.5, 2)

  // Analytical area: (pi/4)*(2.5^2 - 1.5^2) + pi*0.5^2 = 1.25*pi = 3.92699...
  expect(getPolygonArea(pad1.points)).toBeCloseTo(1.25 * Math.PI, 1)
  expect(
    new Flatten.Polygon(pad1.points.map((p) => [p.x, p.y])).isValid(),
  ).toBe(true)

  // Arc midpoint (sqrt2, -sqrt2) is inside the copper; arc center (0, 0) is outside.
  expect(
    isPointInsidePolygonContours({ x: sqrt2, y: -sqrt2 }, [pad1.points]),
  ).toBe(true)
  expect(isPointInsidePolygonContours({ x: 0, y: 0 }, [pad1.points])).toBe(
    false,
  )

  // Trace starting on the arc midpoint resolves start_pcb_port_id to pad 1's port.
  const trace = output.find((el): el is PcbTrace => el.type === "pcb_trace")
  const startWire = trace?.route.find((pt) => pt.route_type === "wire")
  expect(startWire?.route_type === "wire" && startWire.start_pcb_port_id).toBe(
    pad1.pcb_port_id,
  )

  // Pad 2 has width/2 (0.75) > radius (0.5): must remain a valid non-self-intersecting
  // polygon that covers the arc center (-5, 0) rather than pinching inside out.
  const pad2Elements = output.filter(
    (el): el is PcbSmtPadPolygon =>
      el.type === "pcb_smtpad" && Boolean(el.port_hints?.includes("2")),
  )
  expect(pad2Elements).toHaveLength(1)
  const pad2 = pad2Elements[0]!
  expect(pad2.shape).toBe("polygon")
  expect(
    new Flatten.Polygon(pad2.points.map((p) => [p.x, p.y])).isValid(),
  ).toBe(true)
  expect(isPointInsidePolygonContours({ x: -5, y: 0 }, [pad2.points])).toBe(
    true,
  )
})

test("custom thru_hole pads unify gr_arc copper into hole_with_polygon_pad outline", () => {
  const sqrt2 = Math.SQRT2
  const kicadPcb = `(kicad_pcb
    (version 20241229)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (31 "B.Cu" signal)
      (44 "Edge.Cuts" user)
    )
    (net 0 "")
    (gr_rect (start 0 0) (end 20 20) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
    (footprint "Test:CustomThArcPad"
      (layer "F.Cu")
      (at 10 10 0)
      (uuid "10000000-0000-0000-0000-000000000003")
      (property "Reference" "J3" (at 0 0) (layer "F.SilkS") (effects (font (size 1 1))))
      (pad "1" thru_hole custom
        (at 0 0 0)
        (size 1.6 1.6)
        (drill 0.8)
        (layers "*.Cu" "*.Mask")
        (options (clearance outline) (anchor circle))
        (primitives
          (gr_arc (start 0 0) (mid ${2 - sqrt2} ${sqrt2}) (end 2 2) (width 1))
        )
      )
    )
  )`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("custom-th-arc-pad.kicad_pcb", kicadPcb)
  converter.runUntilFinished()

  const output = converter.getOutput()
  const platedHole = output.find(
    (el): el is PcbPlatedHole =>
      el.type === "pcb_plated_hole" && el.shape === "hole_with_polygon_pad",
  )
  expect(platedHole).toBeDefined()
  if (!platedHole || platedHole.shape !== "hole_with_polygon_pad") {
    throw new Error("Expected hole_with_polygon_pad")
  }

  // Without gr_arc support, pad_outline only contains the 1.6mm circle (maxX ~ 0.8, minY ~ -0.8).
  // With gr_arc unified, the copper extends to (2, -2) + 0.5mm endcap (maxX >= 2.4, minY <= -2.4).
  const bounds = getBounds(platedHole.pad_outline)
  expect(bounds.maxX).toBeGreaterThan(2.3)
  expect(bounds.minY).toBeLessThan(-2.3)
  expect(
    isPointInsidePolygonContours({ x: 2 - sqrt2, y: -sqrt2 }, [
      platedHole.pad_outline,
    ]),
  ).toBe(true)
})

test("custom SMD pads handle degenerate gr_line, collinear gr_arc, CW gr_arc, and anchor deduplication", () => {
  const sqrt2 = Math.SQRT2
  const kicadPcb = `(kicad_pcb
    (version 20241229)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (31 "B.Cu" signal)
      (44 "Edge.Cuts" user)
    )
    (net 0 "")
    (gr_rect (start 0 0) (end 20 20) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
    (footprint "Test:CustomEdgeCases"
      (layer "F.Cu")
      (at 10 10 0)
      (uuid "10000000-0000-0000-0000-000000000004")
      (property "Reference" "J4" (at 0 0) (layer "F.SilkS") (effects (font (size 1 1))))
      (pad "1" smd custom
        (at 0 0 0)
        (size 0 0)
        (layers "F.Cu")
        (options (clearance outline) (anchor circle))
        (primitives
          (gr_line (start 0 0) (end 0 0) (width 1.2))
        )
      )
      (pad "2" smd custom
        (at 3 0 0)
        (size 0.001 0.001)
        (layers "F.Cu")
        (options (clearance outline) (anchor rect))
        (primitives
          (gr_arc (start 0 0) (mid 1 0) (end 2 0) (width 1))
        )
      )
      (pad "3" smd custom
        (at -4 0 0)
        (size 0.4 0.4)
        (layers "F.Cu")
        (options (clearance outline) (anchor rect))
        (primitives
          (gr_line (start -1 0) (end 1 0) (width 1))
        )
      )
      (pad "4" smd custom
        (at 0 4 0)
        (size 0.001 0.001)
        (layers "F.Cu")
        (options (clearance outline) (anchor circle))
        (primitives
          (gr_arc (start 0 2) (mid ${sqrt2} ${sqrt2}) (end 2 0) (width 1))
        )
      )
    )
  )`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("custom-edge-cases.kicad_pcb", kicadPcb)
  converter.runUntilFinished()

  const output = converter.getOutput()
  const getPads = (padNumber: string) =>
    output.filter(
      (el): el is PcbSmtPadPolygon =>
        el.type === "pcb_smtpad" && Boolean(el.port_hints?.includes(padNumber)),
    )

  // Pad 1: zero-length gr_line with width 1.2 becomes a 1.2mm disk polygon.
  const pad1List = getPads("1")
  expect(pad1List).toHaveLength(1)
  expect(getPolygonArea(pad1List[0]!.points)).toBeCloseTo(Math.PI * 0.6 ** 2, 1)

  // Pad 2: collinear gr_arc falls back to a capsule from (3,0) to (5,0) width 1.
  const pad2List = getPads("2")
  expect(pad2List).toHaveLength(1)
  const bounds2 = getBounds(pad2List[0]!.points)
  expect(bounds2.minX).toBeCloseTo(2.5, 2)
  expect(bounds2.maxX).toBeCloseTo(5.5, 2)
  expect(bounds2.minY).toBeCloseTo(-0.5, 2)
  expect(bounds2.maxY).toBeCloseTo(0.5, 2)

  // Pad 3: 0.4x0.4 anchor lies strictly inside the gr_line bounds, so no
  // redundant anchor pad is emitted.
  const pad3List = getPads("3")
  expect(pad3List).toHaveLength(1)
  expect(pad3List[0]!.shape).toBe("polygon")

  // Pad 4: CW quarter-circle arc produces the same valid geometry and area as CCW.
  const pad4List = getPads("4")
  expect(pad4List).toHaveLength(1)
  expect(getPolygonArea(pad4List[0]!.points)).toBeCloseTo(1.25 * Math.PI, 1)
  expect(
    new Flatten.Polygon(pad4List[0]!.points.map((p) => [p.x, p.y])).isValid(),
  ).toBe(true)
})
