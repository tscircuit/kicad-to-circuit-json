import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../../lib"

test("filled copper rectangles include the stroke on both axes", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "stroked.kicad_pcb",
    `(kicad_pcb
    (version 20240108) (generator "pcbnew")
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal))
    (footprint "Test" (layer "F.Cu") (uuid "11111111-1111-1111-1111-111111111111") (at 10 10 30)
      (property "Reference" "U1" (at 0 -4 0) (layer "F.SilkS") (effects (font (size 1 1))))
      (fp_rect (start -1 -0.6) (end 1 0.6) (stroke (width 0.2) (type solid)) (fill solid) (layer "F.Cu")))
    (footprint "Test2" (layer "F.Cu") (uuid "22222222-1111-1111-1111-111111111111") (at 20 10 90)
      (property "Reference" "U2" (at 0 -4 0) (layer "F.SilkS") (effects (font (size 1 1))))
      (fp_rect (start -2 -0.5) (end 2 0.5) (stroke (width 0.2) (type solid)) (fill solid) (layer "F.Cu")))
  )`,
  )
  converter.runUntilFinished()
  const pads = converter
    .getOutput()
    .filter((e) => e.type === "pcb_smtpad" && e.port_hints?.length === 0)
  expect(pads).toContainEqual(
    expect.objectContaining({ shape: "rotated_rect", width: 2.2, height: 1.4 }),
  )
  expect(pads).toContainEqual(
    expect.objectContaining({ shape: "rect", width: 1.2, height: 4.2 }),
  )
})
