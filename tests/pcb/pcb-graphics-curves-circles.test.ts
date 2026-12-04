import { expect, test } from "bun:test"
import type {
  PcbBoard,
  PcbCourtyardCircle,
  PcbFabricationNotePath,
  PcbSilkscreenCircle,
  PcbSilkscreenPath,
} from "circuit-json"
import { KicadToCircuitJsonConverter } from "../../lib"

const KICAD_PCB_HEADER = `(kicad_pcb
  (version 20240108)
  (generator "pcbnew")
  (generator_version "8.0")
  (general (thickness 1.6))
  (paper "A4")
  (layers
    (0 "F.Cu" signal)
    (31 "B.Cu" signal)
    (36 "B.SilkS" user "B.Silkscreen")
    (37 "F.SilkS" user "F.Silkscreen")
    (44 "Edge.Cuts" user)
    (46 "B.CrtYd" user "B.Courtyard")
    (47 "F.CrtYd" user "F.Courtyard")
    (48 "B.Fab" user)
    (49 "F.Fab" user)
  )
  (setup (pad_to_mask_clearance 0))
  (net 0 "")
`

function convertPcb(body: string) {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("graphics.kicad_pcb", `${KICAD_PCB_HEADER}\n${body}\n)`)
  converter.runUntilFinished()
  return converter.getOutput()
}

test("imports board-level gr_circle on silkscreen, fabrication, and courtyard layers", () => {
  const output = convertPcb(`
    (gr_rect (start 0 0) (end 20 20) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))
    (gr_circle (center 5 5) (end 7 5) (stroke (width 0.25) (type solid)) (fill yes) (layer "F.SilkS"))
    (gr_circle (center 12 12) (end 15 12) (stroke (width 0.1) (type solid)) (fill none) (layer "B.CrtYd"))
    (gr_circle (center 15 5) (end 16.5 5) (stroke (width 0.2) (type solid)) (fill none) (layer "F.Fab"))
  `)

  const silkCircles = output.filter(
    (e): e is PcbSilkscreenCircle => e.type === "pcb_silkscreen_circle",
  )
  expect(silkCircles).toHaveLength(1)
  expect(silkCircles[0]!.layer).toBe("top")
  expect(silkCircles[0]!.radius).toBeCloseTo(2, 4)
  expect(silkCircles[0]!.stroke_width).toBeCloseTo(0.25, 4)
  expect(silkCircles[0]!.is_filled).toBe(true)

  const courtyardCircles = output.filter(
    (e): e is PcbCourtyardCircle => e.type === "pcb_courtyard_circle",
  )
  expect(courtyardCircles).toHaveLength(1)
  expect(courtyardCircles[0]!.layer).toBe("bottom")
  expect(courtyardCircles[0]!.radius).toBeCloseTo(3, 4)

  const fabPaths = output.filter(
    (e): e is PcbFabricationNotePath => e.type === "pcb_fabrication_note_path",
  )
  expect(fabPaths).toHaveLength(1)
  expect(fabPaths[0]!.layer).toBe("top")
  expect(fabPaths[0]!.stroke_width).toBeCloseTo(0.2, 4)
  expect(fabPaths[0]!.route.length).toBeGreaterThanOrEqual(16)
})

test("imports board-level gr_curve on silkscreen and fabrication layers", () => {
  const output = convertPcb(`
    (gr_rect (start 0 0) (end 20 20) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))
    (gr_curve
      (pts (xy 2 2) (xy 5 8) (xy 10 8) (xy 13 2))
      (stroke (width 0.3) (type solid))
      (layer "F.SilkS")
    )
    (gr_curve
      (pts (xy 2 15) (xy 6 12) (xy 9 18) (xy 14 15))
      (stroke (width 0.18) (type solid))
      (layer "B.Fab")
    )
  `)

  const silkPaths = output.filter(
    (e): e is PcbSilkscreenPath => e.type === "pcb_silkscreen_path",
  )
  expect(silkPaths).toHaveLength(1)
  expect(silkPaths[0]!.layer).toBe("top")
  expect(silkPaths[0]!.stroke_width).toBeCloseTo(0.3, 4)
  expect(silkPaths[0]!.route.length).toBeGreaterThanOrEqual(9)

  const fabPaths = output.filter(
    (e): e is PcbFabricationNotePath => e.type === "pcb_fabrication_note_path",
  )
  expect(fabPaths).toHaveLength(1)
  expect(fabPaths[0]!.layer).toBe("bottom")
  expect(fabPaths[0]!.stroke_width).toBeCloseTo(0.18, 4)
  expect(fabPaths[0]!.route.length).toBeGreaterThanOrEqual(9)
})

test("imports footprint fp_curve on annotation layers and Edge.Cuts with footprint rotation", () => {
  const output = convertPcb(`
    (footprint "Custom:CurvedPart"
      (layer "F.Cu")
      (uuid "00000000-0000-4000-8000-000000000010")
      (at 10 10 90)
      (property "Reference" "J1" (at 0 0 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
      (fp_curve
        (pts (xy 0 0) (xy 1 2) (xy 3 2) (xy 4 0))
        (stroke (width 0.22) (type solid))
        (layer "F.SilkS")
      )
      (fp_line (start -5 -5) (end 5 -5) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
      (fp_line (start 5 -5) (end 5 5) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
      (fp_curve
        (pts (xy 5 5) (xy 2 7) (xy -2 7) (xy -5 5))
        (stroke (width 0.1) (type solid))
        (layer "Edge.Cuts")
      )
      (fp_line (start -5 5) (end -5 -5) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts"))
    )
  `)

  const silkPaths = output.filter(
    (e): e is PcbSilkscreenPath => e.type === "pcb_silkscreen_path",
  )
  expect(silkPaths).toHaveLength(1)
  expect(silkPaths[0]!.stroke_width).toBeCloseTo(0.22, 4)
  expect(silkPaths[0]!.route.length).toBeGreaterThanOrEqual(9)

  // Verify the footprint fp_curve on Edge.Cuts closed the board contour with curved points
  const board = output.find((e): e is PcbBoard => e.type === "pcb_board")
  expect(board).toBeDefined()
  expect(board!.outline!.length).toBeGreaterThan(10)
})
