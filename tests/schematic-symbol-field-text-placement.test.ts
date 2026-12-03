import { expect, test } from "bun:test"
import type { SchematicText } from "circuit-json"
import { KicadToCircuitJsonConverter } from "../lib"

type FieldPlacementCase = {
  symbolAngle: 0 | 90 | 180 | 270
  mirror?: "x" | "y"
  fieldAngle: 0 | 90
  justify?: string
  rotation: SchematicText["rotation"]
  anchor: SchematicText["anchor"]
}

type TopLeftJustifiedCase = [
  symbolAngle: FieldPlacementCase["symbolAngle"],
  mirror: FieldPlacementCase["mirror"],
  fieldAngle: FieldPlacementCase["fieldAngle"],
  rotation: FieldPlacementCase["rotation"],
  anchor: FieldPlacementCase["anchor"],
]

// A top left justified field shows which way the text ends up running and
// which side its top ends up on.
const topLeftJustifiedCases: TopLeftJustifiedCase[] = [
  [0, undefined, 0, 0, "top_left"],
  [0, undefined, 90, -90, "top_left"],
  [90, undefined, 0, -90, "top_left"],
  [90, undefined, 90, 0, "bottom_right"],
  [180, undefined, 0, 0, "bottom_right"],
  [180, undefined, 90, -90, "bottom_right"],
  [270, undefined, 0, -90, "bottom_right"],
  [270, undefined, 90, 0, "top_left"],
  [0, "x", 0, 0, "bottom_left"],
  [0, "x", 90, -90, "top_right"],
  [90, "x", 0, -90, "top_right"],
  [90, "x", 90, 0, "top_right"],
  [180, "x", 0, 0, "top_right"],
  [180, "x", 90, -90, "bottom_left"],
  [270, "x", 0, -90, "bottom_left"],
  [270, "x", 90, 0, "bottom_left"],
  [0, "y", 0, 0, "top_right"],
  [0, "y", 90, -90, "bottom_left"],
  [90, "y", 0, -90, "bottom_left"],
  [90, "y", 90, 0, "bottom_left"],
  [180, "y", 0, 0, "bottom_left"],
  [180, "y", 90, -90, "top_right"],
  [270, "y", 0, -90, "top_right"],
  [270, "y", 90, 0, "top_right"],
]

// How KiCad 10.0.1 draws a symbol field for each rotation and mirroring of its
// symbol, read from its own drawing of every combination: rotation and anchor
// are the schematic_text values that give the same drawing. A rotation of -90
// is text read from bottom to top.
const kicadFieldPlacementCases: FieldPlacementCase[] = [
  ...topLeftJustifiedCases.map(
    ([symbolAngle, mirror, fieldAngle, rotation, anchor]) => ({
      symbolAngle,
      mirror,
      fieldAngle,
      justify: "left top",
      rotation,
      anchor,
    }),
  ),
  // Other justifications
  {
    symbolAngle: 180,
    fieldAngle: 0,
    justify: "right",
    rotation: 0,
    anchor: "center_left",
  },
  {
    symbolAngle: 0,
    mirror: "y",
    fieldAngle: 0,
    justify: "right",
    rotation: 0,
    anchor: "center_left",
  },
  {
    symbolAngle: 90,
    fieldAngle: 90,
    justify: "right",
    rotation: 0,
    anchor: "center_left",
  },
  {
    symbolAngle: 270,
    mirror: "x",
    fieldAngle: 0,
    justify: "left bottom",
    rotation: -90,
    anchor: "top_left",
  },
  {
    symbolAngle: 0,
    mirror: "y",
    fieldAngle: 90,
    justify: "right bottom",
    rotation: -90,
    anchor: "top_right",
  },
  {
    symbolAngle: 270,
    fieldAngle: 90,
    justify: "right bottom",
    rotation: 0,
    anchor: "bottom_right",
  },
  // A centered field stays centered and only turns
  { symbolAngle: 0, fieldAngle: 0, rotation: 0, anchor: "center" },
  { symbolAngle: 90, fieldAngle: 0, rotation: -90, anchor: "center" },
  {
    symbolAngle: 180,
    mirror: "x",
    fieldAngle: 90,
    rotation: -90,
    anchor: "center",
  },
  {
    symbolAngle: 270,
    mirror: "y",
    fieldAngle: 90,
    rotation: 0,
    anchor: "center",
  },
]

function createSchematicWithOneSymbolPerCase(
  fieldPlacementCases: FieldPlacementCase[],
) {
  const symbols = fieldPlacementCases.map(
    ({ symbolAngle, mirror, fieldAngle, justify }, caseIndex) => `
  (symbol
    (lib_id "test:Box")
    (at ${caseIndex * 20} 0 ${symbolAngle})
    ${mirror ? `(mirror ${mirror})` : ""}
    (unit 1)
    (uuid "00000000-0000-4000-8000-${String(caseIndex).padStart(12, "0")}")
    (property "Reference" "U${caseIndex}"
      (at ${caseIndex * 20} -5 ${fieldAngle})
      (effects
        (font (size 1.27 1.27))
        ${justify ? `(justify ${justify})` : ""}
      )
    )
  )`,
  )

  return `(kicad_sch
  (version 20260101)
  (generator "eeschema")
  (uuid "00000000-0000-4000-8000-ffffffffffff")
  (paper "A4")
  (lib_symbols
    (symbol "test:Box"
      (property "Reference" "U" (at 0 0 0) (effects (font (size 1.27 1.27))))
      (symbol "Box_0_1"
        (rectangle (start -1.27 1.27) (end 1.27 -1.27)
          (stroke (width 0) (type default))
          (fill (type none))
        )
      )
    )
  )${symbols.join("")}
)`
}

test("symbol field text is written the way KiCad writes it for every rotation and mirroring of its symbol", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "field-text-placement.kicad_sch",
    createSchematicWithOneSymbolPerCase(kicadFieldPlacementCases),
  )
  converter.runUntilFinished()
  const circuitJson = converter.getOutput()

  const importedFieldPlacementCases = kicadFieldPlacementCases.map(
    (fieldPlacementCase, caseIndex) => {
      const fieldText = circuitJson.find(
        (element) =>
          element.type === "schematic_text" && element.text === `U${caseIndex}`,
      )
      if (fieldText?.type !== "schematic_text") {
        throw new Error(`Expected the Reference text of case ${caseIndex}`)
      }

      return {
        ...fieldPlacementCase,
        rotation: fieldText.rotation,
        anchor: fieldText.anchor,
      }
    },
  )

  expect(importedFieldPlacementCases).toEqual(kicadFieldPlacementCases)
})
