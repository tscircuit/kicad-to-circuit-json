import { expect, test } from "bun:test"
import type { PcbSolderPaste } from "circuit-json"
import { KicadFootprintToCircuitJsonConverter } from "../../../lib/KicadFootprintToCircuitJsonConverter"

// A roundrect pad with roundrect_rratio 0 has square corners, so its paste
// is a plain rect without a corner radius.
const ZERO_RADIUS_FOOTPRINT = `(footprint "ZeroRadiusRoundrectPad"
  (layer "F.Cu")
  (pad "1" smd roundrect (at 0 0) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0))
)`

test("repro: zero-radius roundrect pad paste is a plain rect", () => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile("ZeroRadiusRoundrectPad.kicad_mod", ZERO_RADIUS_FOOTPRINT)
  converter.runUntilFinished()

  const pastes = (converter.getOutput() as PcbSolderPaste[]).filter(
    (element) => element.type === "pcb_solder_paste",
  )

  expect(pastes).toMatchInlineSnapshot(`
    [
      {
        "height": 1.5,
        "layer": "top",
        "pcb_component_id": "pcb_component_0",
        "pcb_smtpad_id": "pcb_smtpad_0",
        "pcb_solder_paste_id": "pcb_solder_paste_0",
        "radius": 0,
        "shape": "pill",
        "type": "pcb_solder_paste",
        "width": 2,
        "x": 0,
        "y": 0,
      },
    ]
  `)
})
