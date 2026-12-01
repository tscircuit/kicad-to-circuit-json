import { expect, test } from "bun:test"
import { KicadFootprintToCircuitJsonConverter } from "../../lib"

test("custom SMD and through-hole pads preserve PtsArc segments in gr_poly primitives", () => {
  const kicadMod = `(footprint "Test:CurvedCustomPads" (layer "F.Cu")
    (property "Reference" "U1" (at 0 -2) (layer "F.SilkS"))
    (pad "1" smd custom (at 0 0) (size 0.001 0.001) (layers "F.Cu" "F.Mask")
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly
          (pts
            (xy -1 0)
            (arc (start -1 0) (mid 0 -1) (end 1 0))
            (xy 1 0)
            (xy 1 1)
            (xy -1 1)
          )
          (width 0)
          (fill yes)
        )
      )
    )
    (pad "2" thru_hole custom (at 4 0) (size 0.001 0.001) (drill 0.6) (layers "*.Cu" "*.Mask")
      (options (clearance outline) (anchor circle))
      (primitives
        (gr_poly
          (pts
            (arc (start -1 0) (mid 0 -1) (end 1 0))
            (xy 1 1)
            (xy -1 1)
          )
          (width 0)
          (fill yes)
        )
      )
    )
  )`

  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile("CurvedCustomPads.kicad_mod", kicadMod)
  converter.runUntilFinished()
  const elements = converter.getOutput()

  const smtPad = elements.find(
    (el) => el.type === "pcb_smtpad" && el.shape === "polygon",
  )
  expect(smtPad?.type === "pcb_smtpad" && smtPad.shape === "polygon").toBe(true)
  if (smtPad?.type === "pcb_smtpad" && smtPad.shape === "polygon") {
    expect(smtPad.points.length).toBeGreaterThanOrEqual(10)
    expect(Math.max(...smtPad.points.map((pt) => pt.y))).toBeCloseTo(1, 1)
  }

  const platedHole = elements.find(
    (el) =>
      el.type === "pcb_plated_hole" && el.shape === "hole_with_polygon_pad",
  )
  expect(
    platedHole?.type === "pcb_plated_hole" &&
      platedHole.shape === "hole_with_polygon_pad",
  ).toBe(true)
  if (
    platedHole?.type === "pcb_plated_hole" &&
    platedHole.shape === "hole_with_polygon_pad"
  ) {
    expect(platedHole.pad_outline.length).toBeGreaterThanOrEqual(10)
    expect(Math.max(...platedHole.pad_outline.map((pt) => pt.y))).toBeCloseTo(
      1,
      1,
    )
  }
})
