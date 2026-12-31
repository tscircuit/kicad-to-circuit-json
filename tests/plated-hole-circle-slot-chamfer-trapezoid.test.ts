import { expect, test } from "bun:test"
import "bun-match-svg"
import { convertCircuitJsonToPcbSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../lib"

test("circular thru_hole pad with an oval drill preserves its slotted hole dimensions and rotation", () => {
  const source = `(kicad_pcb (version 20240108) (generator pcbnew)
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (gr_rect (start -20 -20) (end 20 20)
      (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))
    (footprint "Connector:BarrelJack" (layer "F.Cu")
      (at 0 0 0)
      (uuid "11111111-2222-3333-4444-555555555555")
      (property "Reference" "J1" (at 0 0) (layer "F.SilkS"))
      (pad "SH" thru_hole circle (at 2 -3 45) (size 3.2 3.2)
        (drill oval 0.9 2.1)
        (layers "*.Cu" "*.Mask"))))`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", source)
  converter.runUntilFinished()

  const platedHoles = converter
    .getOutput()
    .filter((el) => el.type === "pcb_plated_hole")
  expect(platedHoles).toHaveLength(1)
  expect(platedHoles[0]).toMatchObject({
    type: "pcb_plated_hole",
    shape: "pill",
    x: 2,
    y: 3,
    outer_width: 3.2,
    outer_height: 3.2,
    hole_width: 0.9,
    hole_height: 2.1,
    ccw_rotation: 45,
  })
})

test("trapezoid thru_hole pad emits a plated hole instead of being silently dropped", () => {
  const source = `(kicad_pcb (version 20240108) (generator pcbnew)
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (gr_rect (start -20 -20) (end 20 20)
      (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))
    (footprint "Synthetic:TrapezoidTHT" (layer "F.Cu")
      (at 0 0 0)
      (uuid "22222222-3333-4444-5555-666666666666")
      (property "Reference" "P1" (at 0 0) (layer "F.SilkS"))
      (pad "1" thru_hole trapezoid (at -4 1 30) (size 2.0 1.6)
        (rect_delta 0.4 0)
        (drill 0.9)
        (layers "*.Cu" "*.Mask"))))`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", source)
  converter.runUntilFinished()

  const output = converter.getOutput()
  const platedHoles = output.filter((el) => el.type === "pcb_plated_hole")
  expect(platedHoles).toHaveLength(1)
  expect(platedHoles[0]).toMatchObject({
    type: "pcb_plated_hole",
    shape: "circular_hole_with_rect_pad",
    x: -4,
    y: -1,
    hole_diameter: 0.9,
    rect_pad_width: 2.0,
    rect_pad_height: 2.0,
    rect_ccw_rotation: 30,
  })
  expect(converter.getWarnings()).toHaveLength(1)
  expect(converter.getWarnings()[0]).toContain("nonzero rect_delta")
})

test("chamfered roundrect thru_hole pad preserves its chamfered polygon pad outline", () => {
  const source = `(kicad_pcb (version 20240108) (generator pcbnew)
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (gr_rect (start -20 -20) (end 20 20)
      (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))
    (footprint "Connector:PinHeader" (layer "F.Cu")
      (at 0 0 0)
      (uuid "33333333-4444-5555-6666-777777777777")
      (property "Reference" "J2" (at 0 0) (layer "F.SilkS"))
      (pad "1" thru_hole roundrect (at 0 0 0) (size 2.0 2.0)
        (drill 1.0)
        (layers "*.Cu" "*.Mask")
        (roundrect_rratio 0)
        (chamfer_ratio 0.25)
        (chamfer top_left))))`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", source)
  converter.runUntilFinished()

  const platedHoles = converter
    .getOutput()
    .filter((el) => el.type === "pcb_plated_hole")
  expect(platedHoles).toHaveLength(1)
  const hole = platedHoles[0]!
  expect(hole).toMatchObject({
    type: "pcb_plated_hole",
    shape: "hole_with_polygon_pad",
    hole_shape: "circle",
    hole_diameter: 1.0,
    x: 0,
    y: 0,
  })
  if (hole.shape !== "hole_with_polygon_pad") {
    throw new Error(`Expected hole_with_polygon_pad, got ${hole.shape}`)
  }
  // 4 corners with top_left chamfered (5 vertices, (-1, 1) bevelled to (-0.5, 1) and (-1, 0.5))
  expect(hole.pad_outline).toHaveLength(5)
  expect(hole.pad_outline).toContainEqual({ x: -0.5, y: 1 })
  expect(hole.pad_outline).toContainEqual({ x: -1, y: 0.5 })
})

test("PCB visual snapshot renders slotted circle, trapezoid, and chamfered roundrect thru_hole pads", async () => {
  const source = `(kicad_pcb (version 20240108) (generator pcbnew)
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (gr_rect (start -10 -5) (end 10 5)
      (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))
    (footprint "Test:ThruHoleVariants" (layer "F.Cu")
      (at 0 0 0)
      (uuid "44444444-5555-6666-7777-888888888888")
      (property "Reference" "J1" (at 0 -3.5) (layer "F.SilkS"))
      (pad "1" thru_hole roundrect (at -5 0 0) (size 2.2 2.2)
        (drill 1.0)
        (layers "*.Cu" "*.Mask")
        (roundrect_rratio 0)
        (chamfer_ratio 0.25)
        (chamfer top_left))
      (pad "2" thru_hole circle (at 0 0 45) (size 3.2 3.2)
        (drill oval 0.9 2.1)
        (layers "*.Cu" "*.Mask"))
      (pad "3" thru_hole trapezoid (at 5 0 30) (size 2.0 1.6)
        (rect_delta 0.4 0)
        (drill 0.9)
        (layers "*.Cu" "*.Mask"))))`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", source)
  converter.runUntilFinished()

  const pcbSvg = convertCircuitJsonToPcbSvg(converter.getOutput() as any)
  await expect(pcbSvg).toMatchSvgSnapshot(import.meta.path)
})
