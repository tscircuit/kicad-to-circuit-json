import { expect, test } from "bun:test"
import type { PcbPlatedHole, PcbPort, PcbSolderPaste } from "circuit-json"
import {
  KicadFootprintToCircuitJsonConverter,
  KicadToCircuitJsonConverter,
} from "../../lib"

const PCB_WITH_OFFSET_DRILLS = `(kicad_pcb (version 20240108) (generator "test")
  (layers
    (0 "F.Cu" signal)
    (31 "B.Cu" signal)
    (37 "F.Paste" user)
    (38 "F.Mask" user)
    (39 "B.Mask" user)
    (44 "Edge.Cuts" user)
  )
  (net 0 "")
  (net 1 "SIG1")
  (gr_rect (start 0 0) (end 20 20) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
  (footprint "Test:OffsetDrills"
    (layer "F.Cu")
    (at 10 10 0)
    (uuid "fp-offset-1")
    (property "Reference" "J1" (at 0 -5 0) (layer "F.SilkS"))
    (property "Value" "OffsetConn" (at 0 5 0) (layer "F.Fab"))
    ;; 1. Unrotated rect pad with circular drill offset (+0.5, +0.25) in KiCad Y-down
    (pad "1" thru_hole rect (at 0 0 0) (size 3 2) (drill 1.0 (offset 0.5 0.25)) (layers "*.Cu" "*.Mask" "F.Paste") (net 1 "SIG1"))
    ;; 2. 90-deg CCW rotated roundrect pad with oval drill offset (+0.5, 0) -> copper moves +0.5mm UP in CJ
    (pad "2" thru_hole roundrect (at 4 0 90) (size 3 1.8) (roundrect_rratio 0.25) (drill oval 0.8 1.4 (offset 0.5 0)) (layers "*.Cu" "*.Mask"))
    ;; 3. 45-deg CCW rotated rect pad with circular drill offset (+1.0, 0)
    (pad "3" thru_hole rect (at -4 0 45) (size 3 1.6) (drill 0.8 (offset 1.0 0)) (layers "*.Cu" "*.Mask"))
    ;; 4. Oval pad with circular drill offset (+0.6, 0)
    (pad "4" thru_hole oval (at 0 4 0) (size 3.2 1.6) (drill 0.8 (offset 0.6 0)) (layers "*.Cu" "*.Mask"))
    ;; 5. Circle pad with circular drill offset (+0.4, 0)
    (pad "5" thru_hole circle (at 4 4 0) (size 2.4 2.4) (drill 0.8 (offset 0.4 0)) (layers "*.Cu" "*.Mask"))
    ;; 6. Un-offset circle and oval pads must keep their original shapes
    (pad "6" thru_hole circle (at -4 4 0) (size 2.0 2.0) (drill 1.0) (layers "*.Cu" "*.Mask"))
    (pad "7" thru_hole oval (at -4 -4 0) (size 2.4 1.4) (drill oval 0.8 1.4) (layers "*.Cu" "*.Mask"))
  )
)`

test("preserves KiCad pad drill offsets on rect, roundrect, oval, and circle thru_hole pads", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", PCB_WITH_OFFSET_DRILLS)
  converter.runUntilFinished()

  const output = converter.getOutput()
  const platedHoles = output.filter(
    (el): el is PcbPlatedHole => el.type === "pcb_plated_hole",
  )
  const ports = output.filter((el): el is PcbPort => el.type === "pcb_port")
  const pastes = output.filter(
    (el): el is PcbSolderPaste => el.type === "pcb_solder_paste",
  )

  const getHole = (padNum: string) =>
    platedHoles.find((h) => h.port_hints?.includes(padNum))!
  const getPort = (hole: PcbPlatedHole) =>
    ports.find((p) => p.pcb_port_id === hole.pcb_port_id)!

  // Pad 1: unrotated rect, KiCad drill at (10, 10) -> CJ (0, 0)
  // KiCad pad copper offset (+0.5, +0.25) Y-down -> CJ (+0.5, -0.25)
  const pad1 = getHole("1")
  expect(pad1.shape).toBe("circular_hole_with_rect_pad")
  if (pad1.shape !== "circular_hole_with_rect_pad")
    throw new Error("unexpected")
  expect(pad1.x).toBeCloseTo(0.5, 6)
  expect(pad1.y).toBeCloseTo(-0.25, 6)
  expect(pad1.hole_offset_x).toBeCloseTo(-0.5, 6)
  expect(pad1.hole_offset_y).toBeCloseTo(0.25, 6)
  // Drill center matches pcb_port (KiCad anchor)
  const port1 = getPort(pad1)
  expect(pad1.x + pad1.hole_offset_x).toBeCloseTo(port1.x, 6)
  expect(pad1.y + pad1.hole_offset_y).toBeCloseTo(port1.y, 6)
  // Solder paste aperture is centered on the copper pad, not the offset drill
  expect(pastes).toHaveLength(1)
  const paste = pastes[0]!
  expect(paste.shape).toBe("rect")
  if (paste.shape !== "rect") throw new Error("unexpected")
  expect(paste.x).toBeCloseTo(0.5, 6)
  expect(paste.y).toBeCloseTo(-0.25, 6)

  // Pad 2: 90-deg CCW rotated roundrect with oval drill, KiCad drill at (14, 10) -> CJ (4, 0)
  // KiCad pad-local offset (+0.5, 0) rotated 90 deg CCW -> CJ (0, +0.5)
  const pad2 = getHole("2")
  expect(pad2.shape).toBe("rotated_pill_hole_with_rect_pad")
  if (pad2.shape !== "rotated_pill_hole_with_rect_pad")
    throw new Error("unexpected")
  expect(pad2.x).toBeCloseTo(4, 6)
  expect(pad2.y).toBeCloseTo(0.5, 6)
  expect(pad2.hole_offset_x).toBeCloseTo(0, 6)
  expect(pad2.hole_offset_y).toBeCloseTo(-0.5, 6)
  expect(pad2.rect_border_radius).toBeCloseTo(1.8 * 0.25, 6)
  expect(pad2.rect_ccw_rotation).toBe(90)
  expect(pad2.hole_ccw_rotation).toBe(90)

  // Pad 3: 45-deg CCW rotated rect, KiCad drill at (6, 10) -> CJ (-4, 0)
  // Offset (+1.0, 0) rotated 45 deg CCW -> CJ (+sqrt(2)/2, +sqrt(2)/2)
  const pad3 = getHole("3")
  expect(pad3.shape).toBe("circular_hole_with_rect_pad")
  if (pad3.shape !== "circular_hole_with_rect_pad")
    throw new Error("unexpected")
  const d = Math.SQRT1_2
  expect(pad3.x).toBeCloseTo(-4 + d, 6)
  expect(pad3.y).toBeCloseTo(d, 6)
  expect(pad3.hole_offset_x).toBeCloseTo(-d, 6)
  expect(pad3.hole_offset_y).toBeCloseTo(-d, 6)

  // Pad 4: oval pad with offset (+0.6, 0), KiCad drill at (10, 14) -> CJ (0, -4)
  const pad4 = getHole("4")
  expect(pad4.shape).toBe("circular_hole_with_rect_pad")
  if (pad4.shape !== "circular_hole_with_rect_pad")
    throw new Error("unexpected")
  expect(pad4.x).toBeCloseTo(0.6, 6)
  expect(pad4.y).toBeCloseTo(-4, 6)
  expect(pad4.hole_offset_x).toBeCloseTo(-0.6, 6)
  expect(pad4.hole_offset_y).toBeCloseTo(0, 6)
  expect(pad4.rect_pad_width).toBeCloseTo(3.2, 6)
  expect(pad4.rect_pad_height).toBeCloseTo(1.6, 6)
  expect(pad4.rect_border_radius).toBeCloseTo(0.8, 6)

  // Pad 5: circle pad with offset (+0.4, 0), KiCad drill at (14, 14) -> CJ (4, -4)
  const pad5 = getHole("5")
  expect(pad5.shape).toBe("circular_hole_with_rect_pad")
  if (pad5.shape !== "circular_hole_with_rect_pad")
    throw new Error("unexpected")
  expect(pad5.x).toBeCloseTo(4.4, 6)
  expect(pad5.y).toBeCloseTo(-4, 6)
  expect(pad5.hole_offset_x).toBeCloseTo(-0.4, 6)
  expect(pad5.hole_offset_y).toBeCloseTo(0, 6)
  expect(pad5.rect_pad_width).toBeCloseTo(2.4, 6)
  expect(pad5.rect_pad_height).toBeCloseTo(2.4, 6)
  expect(pad5.rect_border_radius).toBeCloseTo(1.2, 6)

  // Pads 6 & 7: zero-offset circle and oval pads retain original shapes
  expect(getHole("6").shape).toBe("circle")
  expect(getHole("7").shape).toBe("pill")
})

test("preserves KiCad pad drill offsets in standalone .kicad_mod footprint conversion", () => {
  const kicadMod = `(footprint "TestOffset"
    (layer "F.Cu")
    (property "Reference" "J1" (at 0 -3 0) (layer "F.SilkS"))
    (property "Value" "TestOffset" (at 0 3 0) (layer "F.Fab"))
    (pad "1" thru_hole rect (at 0 0 0) (size 3 2) (drill 1.0 (offset 0.5 -0.3)) (layers "*.Cu" "*.Mask"))
  )`

  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile("TestOffset.kicad_mod", kicadMod)
  converter.runUntilFinished()

  const platedHole = converter
    .getOutput()
    .find((el): el is PcbPlatedHole => el.type === "pcb_plated_hole")!
  expect(platedHole.shape).toBe("circular_hole_with_rect_pad")
  if (platedHole.shape !== "circular_hole_with_rect_pad")
    throw new Error("unexpected")
  // KiCad offset (+0.5, -0.3) Y-down -> CJ pad center (+0.5, +0.3), hole_offset (-0.5, -0.3)
  expect(platedHole.x).toBeCloseTo(0.5, 6)
  expect(platedHole.y).toBeCloseTo(0.3, 6)
  expect(platedHole.hole_offset_x).toBeCloseTo(-0.5, 6)
  expect(platedHole.hole_offset_y).toBeCloseTo(-0.3, 6)
})
