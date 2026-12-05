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
