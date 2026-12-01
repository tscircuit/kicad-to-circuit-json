import { expect, test } from "bun:test"
import type { PcbSolderPaste } from "circuit-json"
import { KicadFootprintToCircuitJsonConverter } from "../../../lib/KicadFootprintToCircuitJsonConverter"

// tscircuit/core#4800: paste under a KiCad roundrect pad is a rounded
// rectangle, not a pill. A pill means fully rounded ends, which is what the
// gerber stencil export draws for it.
const ROUNDRECT_FOOTPRINT = `(footprint "RoundrectPad"
  (layer "F.Cu")
  (pad "1" smd roundrect (at -1 0) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25))
  (pad "2" smd roundrect (at 1 0 30) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25))
)`

test("repro: roundrect pad paste keeps the pad's corner radius", () => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile("RoundrectPad.kicad_mod", ROUNDRECT_FOOTPRINT)
  converter.runUntilFinished()

  const pastes = (converter.getOutput() as PcbSolderPaste[]).filter(
    (element) => element.type === "pcb_solder_paste",
  )

  expect(pastes).toMatchInlineSnapshot(`
    [
      {
        "corner_radius": 0.375,
        "height": 1.5,
        "layer": "top",
        "pcb_component_id": "pcb_component_0",
        "pcb_smtpad_id": "pcb_smtpad_0",
        "pcb_solder_paste_id": "pcb_solder_paste_0",
        "shape": "rect",
        "type": "pcb_solder_paste",
        "width": 2,
        "x": -1,
        "y": 0,
      },
      {
        "ccw_rotation": 30,
        "corner_radius": 0.375,
        "height": 1.5,
        "layer": "top",
        "pcb_component_id": "pcb_component_0",
        "pcb_smtpad_id": "pcb_smtpad_1",
        "pcb_solder_paste_id": "pcb_solder_paste_1",
        "shape": "rotated_rect",
        "type": "pcb_solder_paste",
        "width": 2,
        "x": 1,
        "y": 0,
      },
    ]
  `)
})
