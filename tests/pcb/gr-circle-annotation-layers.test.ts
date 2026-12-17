import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("top-level gr_circle elements on silkscreen, courtyard, and fab layers are imported", () => {
  const pcbContent = `(kicad_pcb
  (version 20240108)
  (generator "pcbnew")
  (general (thickness 1.6))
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
  (gr_rect
    (start 0 0)
    (end 40 40)
    (stroke (width 0.1) (type solid))
    (fill none)
    (layer "Edge.Cuts")
  )
  (gr_circle
    (center 10 20)
    (end 11 20)
    (stroke (width 0.2) (type solid))
    (fill none)
    (layer "F.SilkS")
  )
  (gr_circle
    (center 15 20)
    (end 16.5 20)
    (stroke (width 0.15) (type solid))
    (fill yes)
    (layer "B.SilkS")
  )
  (gr_circle
    (center 25 20)
    (end 27 20)
    (stroke (width 0.05) (type solid))
    (fill none)
    (layer "F.CrtYd")
  )
  (gr_circle
    (center 30 20)
    (end 32 20)
    (stroke (width 0.1) (type solid))
    (fill none)
    (layer "F.Fab")
  )
)`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", pcbContent)
  converter.runUntilFinished()
  const circuitJson = converter.getOutput()

  const silkCircles = circuitJson.filter(
    (e) => e.type === "pcb_silkscreen_circle",
  )
  expect(silkCircles).toHaveLength(2)

  const topSilk = silkCircles.find((c) => c.layer === "top")
  const botSilk = silkCircles.find((c) => c.layer === "bottom")
  expect(topSilk).toBeDefined()
  expect(topSilk!.radius).toBeCloseTo(1, 5)
  expect(topSilk!.stroke_width).toBeCloseTo(0.2, 5)
  expect(topSilk!.is_filled).toBe(false)

  expect(botSilk).toBeDefined()
  expect(botSilk!.radius).toBeCloseTo(1.5, 5)
  expect(botSilk!.is_filled).toBe(true)

  const crtydCircles = circuitJson.filter(
    (e) => e.type === "pcb_courtyard_circle",
  )
  expect(crtydCircles).toHaveLength(1)
  expect(crtydCircles[0]!.layer).toBe("top")
  expect(crtydCircles[0]!.radius).toBeCloseTo(2, 5)

  const fabPaths = circuitJson.filter(
    (e) => e.type === "pcb_fabrication_note_path",
  )
  expect(fabPaths).toHaveLength(1)
  expect(fabPaths[0]!.layer).toBe("top")
  expect(fabPaths[0]!.route.length).toBeGreaterThanOrEqual(16)
})
