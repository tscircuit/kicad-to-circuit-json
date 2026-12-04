import { expect, test } from "bun:test"
import { TextEffectsJustify } from "kicadts"
import { getTextBoxTextPosition } from "../lib/stages/schematic/utils/getTextBoxTextPosition"

// A box from (10, 20) to (50, 40) on the KiCad sheet, y pointing down, with a
// margin of 1 mm on every side.
const box = {
  boxStart: { x: 10, y: 20 },
  boxEnd: { x: 50, y: 40 },
  marginMm: 1,
}

test("text justified left top is attached at the top left margin", () => {
  expect(
    getTextBoxTextPosition({
      ...box,
      justify: new TextEffectsJustify({ horizontal: "left", vertical: "top" }),
      textAngleDegrees: 0,
    }),
  ).toEqual({ x: 11, y: 21 })
})

test("text without justify is attached at the centre of the box", () => {
  expect(
    getTextBoxTextPosition({ ...box, justify: undefined, textAngleDegrees: 0 }),
  ).toEqual({ x: 30, y: 30 })
})

test("text justified right bottom is attached at the bottom right margin", () => {
  expect(
    getTextBoxTextPosition({
      ...box,
      justify: new TextEffectsJustify({
        horizontal: "right",
        vertical: "bottom",
      }),
      textAngleDegrees: 0,
    }),
  ).toEqual({ x: 49, y: 39 })
})

test("vertical text justified left top starts at the bottom left margin", () => {
  expect(
    getTextBoxTextPosition({
      ...box,
      justify: new TextEffectsJustify({ horizontal: "left", vertical: "top" }),
      textAngleDegrees: 90,
    }),
  ).toEqual({ x: 11, y: 39 })
})
