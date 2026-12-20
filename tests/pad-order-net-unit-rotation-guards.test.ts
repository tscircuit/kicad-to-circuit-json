import { expect, test } from "bun:test"
import type { FootprintPad, SchematicSymbol } from "kicadts"
import { getChamferedPadPoints } from "../lib/stages/pcb/CollectFootprintsStage/get-chamfered-pad-points"
import { orderOverlappingFootprintPads } from "../lib/stages/pcb/CollectFootprintsStage/order-overlapping-footprint-pads"
import {
  getRightAngleTurns,
  normalizeRotationDegrees,
} from "../lib/stages/pcb/CollectFootprintsStage/pad-rotation"
import { getKicadNetKey, getKicadNetName } from "../lib/stages/pcb/net-utils"
import { getSymbolUnitSuffix } from "../lib/stages/schematic/utils/getSymbolUnitSuffix"
import { rotationToDirection } from "../lib/stages/schematic/utils/rotationToDirection"

const makePad = (
  id: string,
  shape: string,
  x: number,
  y = 0,
  size = 2,
): FootprintPad =>
  ({
    id,
    number: "1",
    padType: "thru_hole",
    shape,
    at: { x, y },
    size: { width: size, height: size },
  }) as unknown as FootprintPad

test("orderOverlappingFootprintPads places all custom pads before ordinary pads even when BFS visits out of index order", () => {
  // Chain: index 0 (x=0, ordinary) <-> index 3 (x=2, custom) <-> index 2 (x=4, custom) <-> index 1 (x=6, ordinary)
  const pads = [
    makePad("ord0", "circle", 0),
    makePad("ord1", "circle", 6),
    makePad("cust2", "custom", 4),
    makePad("cust3", "custom", 2),
  ]

  const ordered = orderOverlappingFootprintPads(pads)
  const shapes = ordered.map((p) => p.shape)
  expect(shapes).toEqual(["custom", "custom", "circle", "circle"])
  // Preserve original relative order within custom pads and within ordinary pads
  expect(ordered.map((p) => (p as unknown as { id: string }).id)).toEqual([
    "cust2",
    "cust3",
    "ord0",
    "ord1",
  ])
})

test("getKicadNetKey and getKicadNetName guard null inputs, fallback to netName, and reject non-finite numeric keys", () => {
  expect(() => getKicadNetKey(null as any)).not.toThrow()
  expect(getKicadNetKey(null as any)).toBeNull()
  expect(getKicadNetKey({ net: null as any })).toBeNull()
  expect(getKicadNetKey(Number.NaN)).toBeNull()
  expect(getKicadNetKey({ net: { id: Number.POSITIVE_INFINITY } })).toBeNull()

  expect(() => getKicadNetName(null as any)).not.toThrow()
  expect(getKicadNetName({ net: null as any, netName: "VCC" })).toBe("VCC")
  expect(getKicadNetName({ net: { id: 1 }, netName: "GND" })).toBe("GND")
})

test("getSymbolUnitSuffix guards NaN char-code settings and non-integer/non-finite unit numbers", () => {
  const twoUnitSymbol = {
    subSymbols: [{ libraryId: "U_1_1" }, { libraryId: "U_2_1" }],
  } as unknown as SchematicSymbol

  expect(
    getSymbolUnitSuffix({
      librarySymbol: twoUnitSymbol,
      sheetInstance: { unit: 1 } as any,
      kicadProject: {
        schematic: {
          subpart_first_id: Number.NaN,
          subpart_id_separator: Number.NaN,
        },
      } as any,
    }),
  ).toBe("A")

  expect(
    getSymbolUnitSuffix({
      librarySymbol: twoUnitSymbol,
      sheetInstance: { unit: 1.5 } as any,
      kicadProject: undefined,
    }),
  ).toBe("")

  expect(
    getSymbolUnitSuffix({
      librarySymbol: twoUnitSymbol,
      sheetInstance: { unit: Number.POSITIVE_INFINITY } as any,
      kicadProject: undefined,
    }),
  ).toBe("")
})

test("pad-rotation normalizes -360 to +0 and guards non-finite rotations", () => {
  expect(Object.is(normalizeRotationDegrees(-360), 0)).toBe(true)
  expect(normalizeRotationDegrees(Number.POSITIVE_INFINITY)).toBe(0)
  expect(normalizeRotationDegrees(Number.NaN)).toBe(0)
  expect(getRightAngleTurns(Number.NaN)).toBeNull()
  expect(getRightAngleTurns(Number.POSITIVE_INFINITY)).toBeNull()
})

test("getChamferedPadPoints clamps negative, >0.5, and NaN ratios within pad bounds", () => {
  const negPts = getChamferedPadPoints({
    width: 4,
    height: 4,
    chamferRatio: -0.5,
    chamferCorners: ["top_left"],
    roundrectRatio: Number.NaN,
  })
  expect(negPts.every((p) => Math.abs(p.x) <= 2 && Math.abs(p.y) <= 2)).toBe(
    true,
  )

  const overPts = getChamferedPadPoints({
    width: 4,
    height: 4,
    chamferRatio: 0.9,
    chamferCorners: ["top_left", "top_right", "bottom_right", "bottom_left"],
    roundrectRatio: 0,
  })
  // Clamped to 0.5: chamfer distance = 4 * 0.5 = 2, so top edge meets cleanly at (0, -2) without crossing
  expect(overPts[0]).toEqual({ x: -2, y: 0 })
  expect(overPts[1]).toEqual({ x: 0, y: -2 })
  expect(overPts[2]).toEqual({ x: 0, y: -2 })
  expect(overPts[3]).toEqual({ x: 2, y: 0 })
})

test("rotationToDirection defaults non-finite rotations to up", () => {
  expect(rotationToDirection(Number.NaN)).toBe("up")
  expect(rotationToDirection(Number.POSITIVE_INFINITY)).toBe("up")
})
