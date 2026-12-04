import type { NinePointAnchor } from "circuit-json"

type HorizontalJustify = "left" | "center" | "right"
type VerticalJustify = "top" | "center" | "bottom"

/**
 * The schematic_text anchor of a KiCad text justification: the vertical
 * justification, then the horizontal one ("top_left", "center_right", ...).
 * Circuit JSON names the anchor of a text centred both ways "center", not
 * "center_center".
 */
export function getSchematicTextAnchor({
  horizontalJustify,
  verticalJustify,
}: {
  horizontalJustify: HorizontalJustify
  verticalJustify: VerticalJustify
}): NinePointAnchor {
  if (verticalJustify === "center") {
    if (horizontalJustify === "center") return "center"
    return `center_${horizontalJustify}`
  }
  return `${verticalJustify}_${horizontalJustify}`
}
