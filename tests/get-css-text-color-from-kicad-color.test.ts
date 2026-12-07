import { expect, test } from "bun:test"
import { getCssTextColorFromKicadColor } from "../lib/stages/schematic/utils/getCssTextColorFromKicadColor"

// The colors KiCad 10.0.1 draws these sheet field texts in
// (kicad-cli sch export svg).

test("a text without a color has no color of its own", () => {
  expect(getCssTextColorFromKicadColor(undefined)).toBeUndefined()
})

test("(color 0 0 0 0) is a color that is not set", () => {
  expect(
    getCssTextColorFromKicadColor({ r: 0, g: 0, b: 0, a: 0 }),
  ).toBeUndefined()
})

test("a text is drawn in its own color", () => {
  expect(getCssTextColorFromKicadColor({ r: 255, g: 0, b: 0, a: 1 })).toBe(
    "rgb(255, 0, 0)",
  )
})

test("a text is drawn solid whatever the alpha of its color", () => {
  expect(getCssTextColorFromKicadColor({ r: 0, g: 132, b: 0, a: 0.5 })).toBe(
    "rgb(0, 132, 0)",
  )
})
