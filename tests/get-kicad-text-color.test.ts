import { expect, test } from "bun:test"
import { type RGBAColor, TextEffectsFont } from "kicadts"
import { getKicadTextColor } from "../lib/stages/schematic/utils/getKicadTextColor"

// KiCad's default colour theme draws symbol fields other than Reference and
// Value in this colour.
const themeColor = "rgb(132, 0, 132)"

function createFont({
  color,
  face,
}: {
  color: RGBAColor
  face?: string
}): TextEffectsFont {
  const font = new TextEffectsFont()
  font.color = color
  font.face = face
  return font
}

test("a text without a font takes the theme colour", () => {
  expect(getKicadTextColor({ font: undefined, themeColor })).toBe(themeColor)
})

test("a text whose font has no colour takes the theme colour", () => {
  expect(getKicadTextColor({ font: new TextEffectsFont(), themeColor })).toBe(
    themeColor,
  )
})

test("a text whose font colour is (color 0 0 0 0) takes the theme colour", () => {
  expect(
    getKicadTextColor({
      font: createFont({ color: { r: 0, g: 0, b: 0, a: 0 } }),
      themeColor,
    }),
  ).toBe(themeColor)
})

test("a text with a font colour of its own takes that colour", () => {
  expect(
    getKicadTextColor({
      font: createFont({ color: { r: 0, g: 0, b: 255, a: 1 } }),
      themeColor,
    }),
  ).toBe("rgb(0, 0, 255)")
})

test("a black font colour is a colour of its own", () => {
  expect(
    getKicadTextColor({
      font: createFont({ color: { r: 0, g: 0, b: 0, a: 1 } }),
      themeColor,
    }),
  ).toBe("rgb(0, 0, 0)")
})

// KiCad 10.0.1 (kicad-cli sch export svg) draws (color 0 0 255 0.5) with
// stroke-opacity:1 in its stroke font, and with fill-opacity:0.5 in Arial.

test("a text in KiCad's stroke font is drawn solid whatever its alpha", () => {
  expect(
    getKicadTextColor({
      font: createFont({ color: { r: 255, g: 0, b: 0, a: 0.5 } }),
      themeColor,
    }),
  ).toBe("rgb(255, 0, 0)")
  expect(
    getKicadTextColor({
      font: createFont({
        color: { r: 255, g: 0, b: 0, a: 0.5 },
        face: "KiCad Font",
      }),
      themeColor,
    }),
  ).toBe("rgb(255, 0, 0)")
})

test("a text in an outline font keeps the alpha of its colour", () => {
  expect(
    getKicadTextColor({
      font: createFont({
        color: { r: 255, g: 0, b: 0, a: 0.5 },
        face: "Arial",
      }),
      themeColor,
    }),
  ).toBe("rgba(255, 0, 0, 0.5)")
})
