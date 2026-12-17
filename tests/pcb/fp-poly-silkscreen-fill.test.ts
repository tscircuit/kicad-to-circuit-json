import { expect, test } from "bun:test"
import { KicadFootprintToCircuitJsonConverter } from "../../lib/KicadFootprintToCircuitJsonConverter"

function signedArea(points: Array<{ x: number; y: number }>) {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const cur = points[i]!
    const next = points[(i + 1) % points.length]!
    area += cur.x * next.y - next.x * cur.y
  }
  return area / 2
}

test("footprint filled silkscreen fp_poly emits pcb_silkscreen_graphic brep fill and respects stroke width", () => {
  const kicadMod = `(footprint "Test:FilledSilkPoly" (version 20240108) (generator "test") (layer "F.Cu")
    (property "Reference" "U1" (at 0 -3 0) (layer "F.SilkS")
      (effects (font (size 1 1) (thickness 0.15)))
    )
    (property "Value" "Test" (at 0 3 0) (layer "F.Fab")
      (effects (font (size 1 1) (thickness 0.15)))
    )
    (fp_poly
      (pts (xy -2 -1) (xy -3 -0.5) (xy -3 -1.5))
      (stroke (width 0) (type solid))
      (fill yes)
      (layer "F.SilkS")
    )
    (fp_poly
      (pts (xy 1 0) (xy 2 0) (xy 2 1) (xy 1 1) (xy 1 0))
      (stroke (width 0.12) (type solid))
      (fill yes)
      (layer "B.SilkS")
    )
    (fp_poly
      (pts (xy 0 2) (xy 1 2) (xy 1 3) (xy 0 3))
      (stroke (width 0.12) (type solid))
      (fill none)
      (layer "F.SilkS")
    )
    (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu"))
  )`

  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile("FilledSilkPoly.kicad_mod", kicadMod)
  converter.runUntilFinished()

  const output = converter.getOutput() as any[]
  const component = output.find((el) => el.type === "pcb_component")
  expect(component).toBeDefined()

  const silkGraphics = output.filter(
    (el) => el.type === "pcb_silkscreen_graphic",
  )
  expect(silkGraphics).toHaveLength(2)

  const topFill = silkGraphics.find((el) => el.layer === "top")
  expect(topFill).toMatchObject({
    pcb_component_id: component.pcb_component_id,
    layer: "top",
    shape: "brep",
  })
  expect(topFill.brep_shape.outer_ring.vertices).toHaveLength(3)
  expect(signedArea(topFill.brep_shape.outer_ring.vertices)).toBeLessThan(0)

  const bottomFill = silkGraphics.find((el) => el.layer === "bottom")
  expect(bottomFill).toMatchObject({
    pcb_component_id: component.pcb_component_id,
    layer: "bottom",
    shape: "brep",
  })
  // Duplicate closing vertex stripped for clean brep outer ring
  expect(bottomFill.brep_shape.outer_ring.vertices).toHaveLength(4)
  expect(signedArea(bottomFill.brep_shape.outer_ring.vertices)).toBeLessThan(0)

  // Only the two non-zero-stroke polygons emit pcb_silkscreen_path
  const silkPaths = output.filter((el) => el.type === "pcb_silkscreen_path")
  expect(silkPaths).toHaveLength(2)
  expect(silkPaths.every((p) => p.stroke_width > 0)).toBe(true)
  expect(silkPaths.some((p) => p.layer === "bottom")).toBe(true)
  expect(silkPaths.some((p) => p.layer === "top")).toBe(true)
})
