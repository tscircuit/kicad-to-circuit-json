import { expect, test } from "bun:test"
import { KicadFootprintToCircuitJsonConverter } from "../lib/KicadFootprintToCircuitJsonConverter"

test("kicad5 upgrader: standalone legacy module footprint converts through the footprint converter", () => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile(
    "LegacyFootprint.kicad_mod",
    `(module LegacyFootprint (layer F.Cu)
      (fp_text reference REF** (at 0 -1.5) (layer F.SilkS)
        (effects (font (size 1 1) (thickness 0.15)))
      )
      (fp_text value LegacyFootprint (at 0 1.5) (layer F.Fab)
        (effects (font (size 1 1) (thickness 0.15)))
      )
      (pad 1 smd rect (at 0 0) (size 1 1) (layers F.Cu F.Paste F.Mask))
    )`,
  )

  converter.runUntilFinished()

  const output = converter.getOutput() as any[]
  expect(output.find((el) => el.type === "source_component")).toMatchObject({
    name: "REF**",
  })
  expect(output.filter((el) => el.type === "pcb_smtpad")).toHaveLength(1)
  expect(converter.getWarnings()).toEqual([])
})

test("kicad5 upgrader: legacy footprint with a 3D model converts", () => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  // From KiCad 5's official library (Resistor_SMD.pretty).
  converter.addFile(
    "R_0603_1608Metric.kicad_mod",
    `(module R_0603_1608Metric (layer F.Cu) (tedit 5F68FEEE)
      (fp_text reference REF** (at 0 -1.43) (layer F.SilkS)
        (effects (font (size 1 1) (thickness 0.15)))
      )
      (fp_text value R_0603_1608Metric (at 0 1.43) (layer F.Fab)
        (effects (font (size 1 1) (thickness 0.15)))
      )
      (pad 1 smd roundrect (at -0.825 0) (size 0.8 0.95) (layers F.Cu F.Paste F.Mask) (roundrect_rratio 0.25))
      (pad 2 smd roundrect (at 0.825 0) (size 0.8 0.95) (layers F.Cu F.Paste F.Mask) (roundrect_rratio 0.25))
      (model \${KISYS3DMOD}/Resistor_SMD.3dshapes/R_0603_1608Metric.wrl
        (at (xyz 0 0 0))
        (scale (xyz 1 1 1))
        (rotate (xyz 0 0 0))
      )
    )`,
  )

  converter.runUntilFinished()

  const output = converter.getOutput() as any[]
  expect(output.filter((el) => el.type === "pcb_smtpad")).toHaveLength(2)
})

test("kicad5 upgrader: legacy custom pad with an arc primitive converts", () => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  // Pad shape from KiCad 5's Texas_QFN-41_10x16mm, on copper.
  converter.addFile(
    "LegacyCustomPad.kicad_mod",
    `(module LegacyCustomPad (layer F.Cu)
      (fp_text reference REF** (at 0 -1.5) (layer F.SilkS)
        (effects (font (size 1 1) (thickness 0.15)))
      )
      (pad 1 smd custom (at 0 0) (size 0.87 1.07) (layers F.Cu F.Paste F.Mask)
        (zone_connect 0)
        (options (clearance outline) (anchor rect))
        (primitives
          (gr_poly (pts
             (xy -0.81 0.285) (xy -0.81 0.485) (xy 0.385 0.485) (xy 0.385 -0.485) (xy -0.385 -0.485)
             (xy -0.385 0.285)) (width 0.2))
          (gr_arc (start -0.585 0.085) (end -0.585 0.285) (angle -90) (width 0.2))
        ))
    )`,
  )

  converter.runUntilFinished()

  const output = converter.getOutput() as any[]
  expect(
    output.filter((el) => el.type === "pcb_smtpad").length,
  ).toBeGreaterThan(0)
})

test("kicad5 upgrader: legacy footprint arcs keep their radius", () => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  // Silkscreen arc from KiCad 5's LED_D5.0mm: center (1.27, 0), radius 2.99.
  converter.addFile(
    "LegacyArc.kicad_mod",
    `(module LegacyArc (layer F.Cu)
      (fp_text reference REF** (at 0 -3.96) (layer F.SilkS)
        (effects (font (size 1 1) (thickness 0.15)))
      )
      (fp_arc (start 1.27 0) (end -1.29 -1.54483) (angle 148.9) (layer F.SilkS) (width 0.12))
      (pad 1 thru_hole rect (at 0 0) (size 1.8 1.8) (drill 0.9) (layers *.Cu *.Mask))
    )`,
  )

  converter.runUntilFinished()

  const output = converter.getOutput() as any[]
  const arcRoute = output.find(
    (el) => el.type === "pcb_silkscreen_path" && el.route.length > 2,
  )?.route as { x: number; y: number }[]
  expect(arcRoute).toBeDefined()
  const expectedRadius = Math.hypot(1.27 + 1.29, 1.54483)
  const first = arcRoute[0]!
  const middle = arcRoute[Math.floor(arcRoute.length / 2)]!
  const last = arcRoute[arcRoute.length - 1]!
  // Center of the circle through three route points.
  const d =
    2 *
    (first.x * (middle.y - last.y) +
      middle.x * (last.y - first.y) +
      last.x * (first.y - middle.y))
  const sq = (p: { x: number; y: number }) => p.x ** 2 + p.y ** 2
  const center = {
    x:
      (sq(first) * (middle.y - last.y) +
        sq(middle) * (last.y - first.y) +
        sq(last) * (first.y - middle.y)) /
      d,
    y:
      (sq(first) * (last.x - middle.x) +
        sq(middle) * (first.x - last.x) +
        sq(last) * (middle.x - first.x)) /
      d,
  }
  for (const point of arcRoute) {
    expect(Math.hypot(point.x - center.x, point.y - center.y)).toBeCloseTo(
      expectedRadius,
      3,
    )
  }
})
