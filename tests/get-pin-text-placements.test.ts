import { expect, test } from "bun:test"
import { getPinTextPlacements } from "../lib/stages/schematic/utils/getPinTextPlacements"

// Points are in Circuit JSON units, where y points up. A pin runs from
// pinStart, where wires connect, to pinEnd at the symbol. A rotation of -90 is
// text read from bottom to top.

test("offset 0 puts the name above a horizontal pin and the number below it", () => {
  expect(
    getPinTextPlacements({
      pinStart: { x: 10, y: 20 },
      pinEnd: { x: 14, y: 20 },
      pinNameOffset: 0,
      distanceBesidePin: 1,
      isNameDrawn: true,
    }),
  ).toEqual({
    name: { position: { x: 12, y: 21 }, rotation: 0, anchor: "bottom" },
    number: { position: { x: 12, y: 19 }, rotation: 0, anchor: "top" },
  })
})

test("offset 0 puts the name left of a vertical pin and the number right of it", () => {
  expect(
    getPinTextPlacements({
      pinStart: { x: 10, y: 20 },
      pinEnd: { x: 10, y: 24 },
      pinNameOffset: 0,
      distanceBesidePin: 1,
      isNameDrawn: true,
    }),
  ).toEqual({
    name: { position: { x: 9, y: 22 }, rotation: -90, anchor: "bottom" },
    number: { position: { x: 11, y: 22 }, rotation: -90, anchor: "top" },
  })
})

test("a number without a name takes the name's place beside the pin", () => {
  const { number } = getPinTextPlacements({
    pinStart: { x: 10, y: 20 },
    pinEnd: { x: 14, y: 20 },
    pinNameOffset: 0,
    distanceBesidePin: 1,
    isNameDrawn: false,
  })

  expect(number).toEqual({
    position: { x: 12, y: 21 },
    rotation: 0,
    anchor: "bottom",
  })
})

test("another offset starts the name inside the symbol, past the end of the pin", () => {
  expect(
    getPinTextPlacements({
      pinStart: { x: 10, y: 20 },
      pinEnd: { x: 14, y: 20 },
      pinNameOffset: 2,
      distanceBesidePin: 1,
      isNameDrawn: true,
    }),
  ).toEqual({
    name: { position: { x: 16, y: 20 }, rotation: 0, anchor: "left" },
    number: { position: { x: 12, y: 21 }, rotation: 0, anchor: "bottom" },
  })
})

test("a name inside the symbol ends at the offset on a pin that points left", () => {
  const { name } = getPinTextPlacements({
    pinStart: { x: 14, y: 20 },
    pinEnd: { x: 10, y: 20 },
    pinNameOffset: 2,
    distanceBesidePin: 1,
    isNameDrawn: true,
  })

  expect(name).toEqual({
    position: { x: 8, y: 20 },
    rotation: 0,
    anchor: "right",
  })
})

test("text on a pin that points down is still read from bottom to top", () => {
  expect(
    getPinTextPlacements({
      pinStart: { x: 10, y: 24 },
      pinEnd: { x: 10, y: 20 },
      pinNameOffset: 2,
      distanceBesidePin: 1,
      isNameDrawn: true,
    }),
  ).toEqual({
    name: { position: { x: 10, y: 18 }, rotation: -90, anchor: "right" },
    number: { position: { x: 9, y: 22 }, rotation: -90, anchor: "bottom" },
  })
})
