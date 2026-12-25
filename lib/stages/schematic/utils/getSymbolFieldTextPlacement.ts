import type { SchematicText } from "circuit-json"
import type { SchematicSymbol, SymbolProperty } from "kicadts"
import { applyToPoint, compose, rotateDEG } from "transformation-matrix"
import { createSymbolOrientationTransform } from "../emitKicadSymbolGeometry"
import { getSchematicTextAnchor } from "./getSchematicTextAnchor"

const OPPOSITE_HORIZONTAL_JUSTIFY = {
  left: "right",
  center: "center",
  right: "left",
} as const

const OPPOSITE_VERTICAL_JUSTIFY = {
  top: "bottom",
  center: "center",
  bottom: "top",
} as const

type HorizontalJustify = keyof typeof OPPOSITE_HORIZONTAL_JUSTIFY
type VerticalJustify = keyof typeof OPPOSITE_VERTICAL_JUSTIFY

// schematic_text rotation is the negated KiCad text angle, and KiCad writes
// vertical field text at 90 degrees: read from bottom to top.
const VERTICAL_FIELD_TEXT_ROTATION = -90

/**
 * A symbol field keeps its angle and justification relative to the library
 * symbol. KiCad carries the field's text box through the rotation and
 * mirroring of the placed symbol, then writes the text in that box the
 * readable way: from left to right, or from bottom to top. A box that ends up
 * running leftwards or downwards from the field position therefore has its
 * text justified on the opposite side, and a box that ends up upside down has
 * top and bottom exchanged.
 */
export function getSymbolFieldTextPlacement({
  instance,
  property,
  angle = property.at?.angle ?? 0,
}: {
  instance: SchematicSymbol
  angle?: number
  property: Pick<SymbolProperty, "at" | "effects">
}): Pick<SchematicText, "rotation" | "anchor"> {
  const fieldOrientation = compose(
    createSymbolOrientationTransform(instance),
    rotateDEG(angle),
  )
  const writingDirection = applyToPoint(fieldOrientation, { x: 1, y: 0 })
  const glyphTopDirection = applyToPoint(fieldOrientation, { x: 0, y: 1 })

  let rotation: number
  let isWrittenBackwards: boolean
  let isUpsideDown: boolean
  if (Math.abs(writingDirection.y) > Math.abs(writingDirection.x)) {
    // Vertical text is read from bottom to top, with the top of its glyphs on
    // the left.
    rotation = VERTICAL_FIELD_TEXT_ROTATION
    isWrittenBackwards = writingDirection.y < 0
    isUpsideDown = glyphTopDirection.x > 0
  } else {
    rotation = 0
    isWrittenBackwards = writingDirection.x < 0
    isUpsideDown = glyphTopDirection.y < 0
  }

  const justify = property.effects?.justify
  let horizontalAnchor: HorizontalJustify = justify?.horizontal ?? "center"
  if (isWrittenBackwards) {
    horizontalAnchor = OPPOSITE_HORIZONTAL_JUSTIFY[horizontalAnchor]
  }
  let verticalAnchor: VerticalJustify = justify?.vertical ?? "center"
  if (isUpsideDown) {
    verticalAnchor = OPPOSITE_VERTICAL_JUSTIFY[verticalAnchor]
  }

  return {
    rotation,
    anchor: getSchematicTextAnchor({
      horizontalJustify: horizontalAnchor,
      verticalJustify: verticalAnchor,
    }),
  }
}
