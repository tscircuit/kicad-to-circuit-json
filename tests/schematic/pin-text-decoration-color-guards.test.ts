import { describe, expect, test } from "bun:test"
import { getKicadTextColor } from "../../lib/stages/schematic/utils/getKicadTextColor"
import { getPinDecorationSizes } from "../../lib/stages/schematic/utils/getPinDecorationSizes"
import { getPinTextPlacements } from "../../lib/stages/schematic/utils/getPinTextPlacements"

describe("getPinTextPlacements", () => {
  test("returns finite placements for zero-length pins instead of NaN", () => {
    const placements = getPinTextPlacements({
      pinStart: { x: 10, y: 20 },
      pinEnd: { x: 10, y: 20 },
      pinNameOffset: 0.5,
      distanceBesidePin: 0.25,
      isNameDrawn: true,
    })

    expect(Number.isFinite(placements.name.position.x)).toBe(true)
    expect(Number.isFinite(placements.name.position.y)).toBe(true)
    expect(Number.isFinite(placements.number.position.x)).toBe(true)
    expect(Number.isFinite(placements.number.position.y)).toBe(true)
    expect(placements.name.position).toEqual({ x: 10.5, y: 20 })
    expect(placements.number.position).toEqual({ x: 10, y: 20.25 })
  })
})

describe("getPinDecorationSizes", () => {
  test("falls back to default 25 mil symbol size when pin_symbol_size is NaN", () => {
    const sizes = getPinDecorationSizes({
      pin: {
        _sxNumber: { effects: { font: { size: { height: 2 } } } },
        _sxName: { effects: { font: { size: { height: 4 } } } },
      } as any,
      kicadProject: {
        schematic: {
          drawing: {
            pin_symbol_size: Number.NaN,
          },
        },
      } as any,
    })

    expect(sizes.externalSizeMm).toBeCloseTo(25 * 0.0254, 6)
    expect(sizes.internalSizeMm).toBeCloseTo(25 * 0.0254, 6)
  })
})

describe("getKicadTextColor", () => {
  test("falls back to themeColor when font color contains non-finite channels", () => {
    expect(
      getKicadTextColor({
        font: {
          face: "Arial",
          color: { r: Number.NaN, g: 128, b: 255, a: 1 },
        } as any,
        themeColor: "#840000",
      }),
    ).toBe("#840000")

    expect(
      getKicadTextColor({
        font: {
          face: "Arial",
          color: { r: 10, g: 20, b: 30, a: Number.NaN },
        } as any,
        themeColor: "#840000",
      }),
    ).toBe("#840000")
  })
})
