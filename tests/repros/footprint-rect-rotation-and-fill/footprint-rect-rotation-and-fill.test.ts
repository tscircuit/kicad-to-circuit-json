import { expect, test } from "bun:test"
import "bun-match-svg"
import { convertCircuitJsonToPcbSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"

const ROTATED_FOOTPRINT_RECT_PCB = `(kicad_pcb
  (version 20240108)
  (generator "pcbnew")
  (layers
    (0 "F.Cu" signal)
    (31 "B.Cu" signal)
    (36 "B.SilkS" user "B.Silkscreen")
    (37 "F.SilkS" user "F.Silkscreen")
    (38 "B.Mask" user)
    (39 "F.Mask" user)
    (44 "Edge.Cuts" user)
    (46 "B.CrtYd" user "B.Courtyard")
    (47 "F.CrtYd" user "F.Courtyard")
    (48 "B.Fab" user)
    (49 "F.Fab" user)
  )
  (gr_rect (start 90 90) (end 130 110) (stroke (width 0.1) (type solid)) (fill none) (layer "Edge.Cuts"))
  (footprint "Test:Rotated30"
    (layer "F.Cu")
    (uuid "11111111-1111-1111-1111-111111111111")
    (at 100 100 30)
    (property "Reference" "U1" (at 0 -4 30) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
    (fp_rect (start -4 -1.5) (end 4 1.5) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd"))
    (fp_rect (start -3 -1) (end -1.5 1) (stroke (width 0.12) (type solid)) (fill solid) (layer "F.SilkS"))
    (fp_rect (start 1.5 -0.8) (end 3 0.8) (stroke (width 0) (type solid)) (fill yes) (layer "B.SilkS"))
    (fp_rect (start -1 -0.6) (end 1 0.6) (stroke (width 0) (type solid)) (fill solid) (layer "F.Cu"))
    (pad "1" smd rect (at -2.5 0 30) (size 1.2 1.2) (layers "F.Cu" "F.Paste" "F.Mask"))
    (pad "2" smd rect (at 2.5 0 30) (size 1.2 1.2) (layers "F.Cu" "F.Paste" "F.Mask"))
  )
  (footprint "Test:RotatedNeg45"
    (layer "B.Cu")
    (uuid "22222222-2222-2222-2222-222222222222")
    (at 115 100 -45)
    (property "Reference" "U2" (at 0 -4 -45) (layer "B.SilkS") (effects (font (size 1 1) (thickness 0.15))))
    (fp_rect (start -3.5 -1.2) (end 3.5 1.2) (stroke (width 0.05) (type solid)) (fill none) (layer "B.CrtYd"))
    (pad "1" smd rect (at -2 0 -45) (size 1 1) (layers "B.Cu" "B.Paste" "B.Mask"))
  )
  (footprint "Test:Rotated90Copper"
    (layer "F.Cu")
    (uuid "33333333-3333-3333-3333-333333333333")
    (at 124 100 90)
    (property "Reference" "J1" (at 0 -3 90) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
    (fp_rect (start -2 -0.5) (end 2 0.5) (stroke (width 0) (type solid)) (fill solid) (layer "F.Cu"))
    (fp_rect (start -2.5 -1) (end 2.5 1) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd"))
  )
)
`

test("footprint fp_rect preserves positive CCW courtyard rotation, filled silkscreen rects, and filled copper rects", async () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("rotated-fp-rect.kicad_pcb", ROTATED_FOOTPRINT_RECT_PCB)
  converter.runUntilFinished()
  const circuitJson = converter.getOutput()

  const courtyardRects = circuitJson.filter(
    (e) => e.type === "pcb_courtyard_rect",
  )
  expect(courtyardRects).toHaveLength(3)

  const top30 = courtyardRects.find(
    (r) => r.layer === "top" && Math.abs(r.width - 8) < 1e-3,
  )
  expect(top30?.ccw_rotation).toBe(30)

  const bottomNeg45 = courtyardRects.find((r) => r.layer === "bottom")
  expect(bottomNeg45?.ccw_rotation).toBe(315)

  const top90 = courtyardRects.find(
    (r) => r.layer === "top" && Math.abs(r.width - 5) < 1e-3,
  )
  expect(top90?.ccw_rotation).toBe(90)

  const silkscreenRects = circuitJson.filter(
    (e) => e.type === "pcb_silkscreen_rect",
  )
  expect(silkscreenRects).toHaveLength(2)

  const topFilledSilk = silkscreenRects.find((r) => r.layer === "top")
  expect(topFilledSilk).toMatchObject({
    is_filled: true,
    has_stroke: true,
    stroke_width: 0.12,
    ccw_rotation: 30,
  })
  expect(topFilledSilk!.width).toBeCloseTo(1.5, 4)
  expect(topFilledSilk!.height).toBeCloseTo(2, 4)

  const bottomFilledSilk = silkscreenRects.find((r) => r.layer === "bottom")
  expect(bottomFilledSilk).toMatchObject({
    is_filled: true,
    has_stroke: false,
    stroke_width: 0,
    ccw_rotation: 30,
  })

  // 3 regular pads + 2 filled copper fp_rect elements
  const smtPads = circuitJson.filter((e) => e.type === "pcb_smtpad")
  expect(smtPads).toHaveLength(5)

  const copperRect30 = smtPads.find(
    (p) => p.shape === "rotated_rect" && p.port_hints?.length === 0,
  )
  expect(copperRect30).toBeDefined()
  if (copperRect30?.shape === "rotated_rect") {
    expect(copperRect30.width).toBeCloseTo(2, 4)
    expect(copperRect30.height).toBeCloseTo(1.2, 4)
    expect(copperRect30.ccw_rotation).toBe(30)
  }

  const copperRect90 = smtPads.find(
    (p) => p.shape === "rect" && p.port_hints?.length === 0,
  )
  expect(copperRect90).toBeDefined()
  if (copperRect90?.shape === "rect") {
    // 4x1 rotated 90 degrees becomes 1x4 axis-aligned
    expect(copperRect90.width).toBeCloseTo(1, 4)
    expect(copperRect90.height).toBeCloseTo(4, 4)
  }

  const svg = convertCircuitJsonToPcbSvg(circuitJson, {
    showCourtyards: true,
    width: 800,
    height: 450,
    includeVersion: false,
  })
  await expect(svg).toMatchSvgSnapshot(
    import.meta.path,
    "footprint-rect-rotation-and-fill",
  )
})
