import { expect, test } from "bun:test"
import { schematic_text } from "circuit-json"
import { getSchematicTextAnchor } from "../lib/stages/schematic/utils/getSchematicTextAnchor"

test("a text centred both ways gets the center anchor", () => {
  expect(
    getSchematicTextAnchor({
      horizontalJustify: "center",
      verticalJustify: "center",
    }),
  ).toBe("center")
})

test("a text centred vertically gets its horizontal justification alone", () => {
  expect(
    getSchematicTextAnchor({
      horizontalJustify: "left",
      verticalJustify: "center",
    }),
  ).toBe("left")
})

test("a text justified top or bottom gets both justifications", () => {
  expect(
    getSchematicTextAnchor({
      horizontalJustify: "right",
      verticalJustify: "bottom",
    }),
  ).toBe("bottom_right")
})

test("every anchor is a Circuit JSON schematic_text anchor", () => {
  for (const horizontalJustify of ["left", "center", "right"] as const) {
    for (const verticalJustify of ["top", "center", "bottom"] as const) {
      const anchor = getSchematicTextAnchor({
        horizontalJustify,
        verticalJustify,
      })
      expect(schematic_text.shape.anchor.safeParse(anchor).success).toBe(true)
    }
  }
})
