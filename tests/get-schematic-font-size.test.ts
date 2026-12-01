import { expect, test } from "bun:test"
import { getSchematicFontSize } from "../lib/stages/schematic/utils/getSchematicFontSize"

// A KiCad text size is the height of a capital letter, in millimetres. KiCad
// writes a text of size 1.27 into its own SVG drawings with a font size of
// 1.6933, four thirds of the text size.

test("the font size is four thirds of the KiCad text size", () => {
  expect(
    getSchematicFontSize({ kicadTextSize: 1.27, scaleFactor: 1 }),
  ).toBeCloseTo(1.6933, 4)
})

test("the font size is in schematic units", () => {
  expect(
    getSchematicFontSize({ kicadTextSize: 1.27, scaleFactor: 1 / 15 }),
  ).toBeCloseTo(1.6933 / 15, 4)
})

test("the font size grows with the KiCad text size", () => {
  expect(
    getSchematicFontSize({ kicadTextSize: 2.54, scaleFactor: 1 / 15 }),
  ).toBeCloseTo(3.3867 / 15, 4)
})

test("a text without a size has no font size", () => {
  expect(getSchematicFontSize({ kicadTextSize: 0, scaleFactor: 1 / 15 })).toBe(
    0,
  )
})
