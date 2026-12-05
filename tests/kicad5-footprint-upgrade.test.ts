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
