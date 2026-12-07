import { expect, test } from "bun:test"
import { upgradeKicad5FootprintToKicad6 } from "../lib/kicad5/upgradeKicad5FootprintToKicad6"

test("kicad5 upgrader: rewrites legacy module-root footprints to footprint root", () => {
  const upgraded = upgradeKicad5FootprintToKicad6(
    `(module LegacyFootprint (layer F.Cu)
      (fp_text reference REF** (at 0 -1.5) (layer F.SilkS))
    )`,
  )

  expect(upgraded.startsWith("(footprint LegacyFootprint")).toBe(true)
  expect(upgraded.includes("(module LegacyFootprint")).toBe(false)
})

test("kicad5 upgrader: rewrites legacy 3D model offsets from inches to mm", () => {
  const upgraded = upgradeKicad5FootprintToKicad6(
    `(module LegacyFootprint (layer F.Cu)
      (fp_text reference REF** (at 0 -1.5) (layer F.SilkS))
      (pad 1 smd rect (at 0.5 0) (size 1 1) (layers F.Cu F.Paste F.Mask))
      (model "\${KISYS3DMOD}/Legacy.3dshapes/Part (rev 2).wrl"
        (at (xyz 0.1 -0.05 0))
        (scale (xyz 1 1 1))
        (rotate (xyz 0 0 90))
      )
    )`,
  )

  expect(upgraded).toContain("(offset (xyz 2.54 -1.27 0))")
  expect(upgraded).not.toContain("(at (xyz")
  expect(upgraded).toContain("(at 0 -1.5)")
  expect(upgraded).toContain("(at 0.5 0)")
  expect(upgraded).toContain("(rotate (xyz 0 0 90))")
})

test("kicad5 upgrader: rewrites legacy center-and-angle arcs to three points", () => {
  const upgraded = upgradeKicad5FootprintToKicad6(
    `(module LegacyFootprint (layer F.Cu)
      (fp_arc (start 0 0) (end 1 0) (angle 90) (layer F.SilkS) (width 0.12))
      (pad 1 smd custom (at 0 0) (size 0.87 1.07) (layers F.Cu)
        (primitives
          (gr_arc (start -0.585 0.085) (end -0.585 0.285) (angle -90) (width 0.2))
        ))
      (fp_arc (start 1 0) (mid 0 1) (end -1 0) (layer F.Fab) (width 0.1))
    )`,
  )

  expect(upgraded).toContain(
    "(fp_arc (start 1 0) (mid 0.707107 0.707107) (end 0 1) (layer F.SilkS)",
  )
  expect(upgraded).toContain(
    "(gr_arc (start -0.585 0.285) (mid -0.443579 0.226421) (end -0.385 0.085) (width 0.2))",
  )
  expect(upgraded).toContain(
    "(fp_arc (start 1 0) (mid 0 1) (end -1 0) (layer F.Fab)",
  )
  expect(upgraded).not.toContain("(angle")
})
