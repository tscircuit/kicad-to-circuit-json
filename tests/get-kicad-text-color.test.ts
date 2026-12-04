import { expect, test } from "bun:test"
import { getKicadTextColor } from "../lib/stages/schematic/utils/getKicadTextColor"

// KiCad's default colour theme draws symbol fields other than Reference and
// Value in this colour.
const themeColor = "rgb(132, 0, 132)"

test("a text without a font colour takes the theme colour", () => {
  expect(getKicadTextColor({ fontColor: undefined, themeColor })).toBe(
    themeColor,
  )
})

test("a text whose font colour is (color 0 0 0 0) takes the theme colour", () => {
  expect(
    getKicadTextColor({
      fontColor: { r: 0, g: 0, b: 0, a: 0 },
      themeColor,
    }),
  ).toBe(themeColor)
})

test("a text with a font colour of its own takes that colour", () => {
  expect(
    getKicadTextColor({
      fontColor: { r: 0, g: 0, b: 255, a: 1 },
      themeColor,
    }),
  ).toBe("rgb(0, 0, 255)")
})

test("a black font colour is a colour of its own", () => {
  expect(
    getKicadTextColor({
      fontColor: { r: 0, g: 0, b: 0, a: 1 },
      themeColor,
    }),
  ).toBe("rgb(0, 0, 0)")
})

test("a font colour keeps its transparency", () => {
  expect(
    getKicadTextColor({
      fontColor: { r: 255, g: 0, b: 0, a: 0.5 },
      themeColor,
    }),
  ).toBe("rgba(255, 0, 0, 0.5)")
})
