import { expect, test } from "bun:test"
import "bun-match-svg"
import type { PcbBoard, PcbCutout, PcbSmtPad } from "circuit-json"
import { convertCircuitJsonToPcbSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../lib"

test("converts gr_poly on Edge.Cuts into the board outline and a cutout", () => {
  const kicadPcb = `(kicad_pcb
    (version 20241229)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (31 "B.Cu" signal)
      (44 "Edge.Cuts" user)
    )
    (net 0 "")
    (gr_poly
      (pts (xy 100 100) (xy 130 100) (xy 130 110) (xy 115 110) (xy 115 120) (xy 100 120))
      (stroke (width 0.05) (type solid))
      (fill no)
      (layer "Edge.Cuts")
      (uuid "11111111-1111-4111-8111-111111111111")
    )
    (gr_poly
      (pts (xy 103 103) (xy 108 103) (xy 105 107))
      (stroke (width 0.05) (type solid))
      (fill no)
      (layer "Edge.Cuts")
      (uuid "22222222-2222-4222-8222-222222222222")
    )
    (footprint "Test:Pad" (layer "F.Cu")
      (uuid "33333333-3333-4333-8333-333333333333")
      (at 110 105)
      (property "Reference" "TP1" (at 0 -1.5 0) (layer "F.SilkS"))
      (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu" "F.Mask"))
    )
  )`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("gr-poly-edge-cuts.kicad_pcb", kicadPcb)
  converter.runUntilFinished()

  const circuitJson = converter.getOutput()
  const board = circuitJson.find(
    (el): el is PcbBoard => el.type === "pcb_board",
  )
  const cutouts = circuitJson.filter(
    (el): el is PcbCutout => el.type === "pcb_cutout",
  )
  const pad = circuitJson.find(
    (el): el is PcbSmtPad => el.type === "pcb_smtpad",
  )

  expect(board).toBeDefined()
  expect(board!.width).toBeCloseTo(30)
  expect(board!.height).toBeCloseTo(20)
  // Six corners of the L-shaped outline plus the closing point
  expect(board!.outline).toHaveLength(7)
  expect(board!.outline).toContainEqual({ x: 0, y: -10 })

  expect(cutouts).toHaveLength(1)
  const cutout = cutouts[0]!
  if (cutout.shape !== "polygon") throw new Error("Expected polygon cutout")
  expect(cutout.points).toHaveLength(4)

  // The board is centered at the origin, so the pad keeps its place on it
  expect(pad).toBeDefined()
  if (pad!.shape !== "rect") throw new Error("Expected rect pad")
  expect(pad!.x).toBeCloseTo(-5)
  expect(pad!.y).toBeCloseTo(5)

  expect(convertCircuitJsonToPcbSvg(circuitJson as any)).toMatchSvgSnapshot(
    import.meta.path,
  )
})
