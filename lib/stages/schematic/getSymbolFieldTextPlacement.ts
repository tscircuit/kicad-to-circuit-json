import type { SchematicText } from "circuit-json"
import type { SchematicSymbol, SymbolProperty } from "kicadts"
import { applyToPoint, compose, rotateDEG } from "transformation-matrix"
import { createSymbolOrientationTransform } from "./emitKicadSymbolGeometry"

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
export const getSymbolFieldTextPlacement = ({
  instance,
  property,
}: {
  instance: SchematicSymbol
  property: SymbolProperty
}): Pick<SchematicText, "rotation" | "anchor"> => {
  const fieldOrientation = compose(
    createSymbolOrientationTransform(instance),
    rotateDEG(property.at?.angle ?? 0),
  )
  const writingDirection = applyToPoint(fieldOrientation, { x: 1, y: 0 })
  const glyphTopDirection = applyToPoint(fieldOrientation, { x: 0, y: 1 })

  const isVertical = Math.abs(writingDirection.y) > Math.abs(writingDirection.x)
  const isWrittenBackwards = isVertical
    ? writingDirection.y < 0
    : writingDirection.x < 0
  // Text read from bottom to top has the top of its glyphs on the left.
  const isUpsideDown = isVertical
    ? glyphTopDirection.x > 0
    : glyphTopDirection.y < 0

  const justify = property.effects?.justify
  const horizontalJustify = justify?.horizontal ?? "center"
  const verticalJustify = justify?.vertical ?? "center"
  const horizontalAnchor = isWrittenBackwards
    ? OPPOSITE_HORIZONTAL_JUSTIFY[horizontalJustify]
    : horizontalJustify
  const verticalAnchor = isUpsideDown
    ? OPPOSITE_VERTICAL_JUSTIFY[verticalJustify]
    : verticalJustify

  return {
    rotation: isVertical ? VERTICAL_FIELD_TEXT_ROTATION : 0,
    anchor:
      verticalAnchor === "center"
        ? horizontalAnchor
        : `${verticalAnchor}_${horizontalAnchor}`,
  }
}
