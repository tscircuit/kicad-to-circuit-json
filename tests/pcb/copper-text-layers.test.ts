import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("board and footprint copper text retain their copper layers", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "layers.kicad_pcb",
    `(kicad_pcb (version 20260206) (generator pcbnew)
      (general (thickness 1.6))
      (layers (0 "F.Cu" signal) (4 "In1.Cu" signal) (6 "In2.Cu" signal) (2 "B.Cu" signal))
      (gr_text "Front" (at 1 1) (layer "F.Cu") (effects (font (size 1 1))))
      (gr_text "Board" (at 2 2) (layer "In1.Cu") (effects (font (size 1 1))))
      (gr_text "Back" (at 3 3) (layer "B.Cu") (effects (font (size 1 1)) (justify mirror)))
      (footprint "Test:Mark" (layer "F.Cu") (at 4 4)
        (uuid "11111111-1111-4111-8111-111111111111")
        (property "Reference" "U1" (at 0 0) (layer "F.SilkS"))
        (fp_text user "Footprint" (at 0 0) (layer "In2.Cu") (effects (font (size 1 1))))))`,
  )
  converter.runUntilFinished()
  const labels = converter
    .getOutput()
    .filter((e) => e.type === "pcb_copper_text")
  expect(Object.fromEntries(labels.map((e) => [e.text, e.layer]))).toEqual({
    Front: "top",
    Board: "inner1",
    Footprint: "inner2",
    Back: "bottom",
  })
})
