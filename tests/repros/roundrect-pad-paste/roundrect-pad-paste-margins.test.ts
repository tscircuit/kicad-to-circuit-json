import { expect, test } from "bun:test"
import type { PcbSolderPaste } from "circuit-json"
import { KicadFootprintToCircuitJsonConverter } from "../../../lib/KicadFootprintToCircuitJsonConverter"

// The pads are 2 x 1.5 mm with roundrect_rratio 0.25, a 0.375 mm corner radius.
// A paste margin grows or shrinks the aperture and its corner radius by the
// same amount; a margin larger than the radius leaves square corners.
const PASTE_MARGIN_FOOTPRINT = `(footprint "RoundrectPadPasteMargins"
  (layer "F.Cu")
  (pad "1" smd roundrect (at -3 0) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25) (solder_paste_margin 0.1))
  (pad "2" smd roundrect (at 0 0) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25) (solder_paste_margin -0.1))
  (pad "3" smd roundrect (at 3 0) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25) (solder_paste_margin -0.5))
)`

test("repro: roundrect pad paste follows positive and negative paste margins", () => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile(
    "RoundrectPadPasteMargins.kicad_mod",
    PASTE_MARGIN_FOOTPRINT,
  )
  converter.runUntilFinished()

  const pastes = (converter.getOutput() as PcbSolderPaste[]).filter(
    (element) => element.type === "pcb_solder_paste",
  )

  expect(pastes).toMatchInlineSnapshot(`
    [
      {
        "height": 1.7,
        "layer": "top",
        "pcb_component_id": "pcb_component_0",
        "pcb_smtpad_id": "pcb_smtpad_0",
        "pcb_solder_paste_id": "pcb_solder_paste_0",
        "radius": 0.475,
        "shape": "pill",
        "type": "pcb_solder_paste",
        "width": 2.2,
        "x": -3,
        "y": 0,
      },
      {
        "height": 1.3,
        "layer": "top",
        "pcb_component_id": "pcb_component_0",
        "pcb_smtpad_id": "pcb_smtpad_1",
        "pcb_solder_paste_id": "pcb_solder_paste_1",
        "radius": 0.275,
        "shape": "pill",
        "type": "pcb_solder_paste",
        "width": 1.8,
        "x": 0,
        "y": 0,
      },
      {
        "height": 0.5,
        "layer": "top",
        "pcb_component_id": "pcb_component_0",
        "pcb_smtpad_id": "pcb_smtpad_2",
        "pcb_solder_paste_id": "pcb_solder_paste_2",
        "radius": 0,
        "shape": "pill",
        "type": "pcb_solder_paste",
        "width": 1,
        "x": 3,
        "y": 0,
      },
    ]
  `)
})
