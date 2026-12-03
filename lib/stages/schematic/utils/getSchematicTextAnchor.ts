import type { SchematicText } from "circuit-json"

type HorizontalJustify = "left" | "center" | "right"
type VerticalJustify = "top" | "center" | "bottom"

/**
 * The schematic_text anchor of a KiCad text justification. A text that is
 * centred vertically gets its horizontal justification alone ("left",
 * "center" or "right"), because Circuit JSON has no "center_center" anchor and
 * circuit-to-svg starts a text with an anchor it does not know at its
 * position.
 */
export function getSchematicTextAnchor({
  horizontalJustify,
  verticalJustify,
}: {
  horizontalJustify: HorizontalJustify
  verticalJustify: VerticalJustify
}): SchematicText["anchor"] {
  if (verticalJustify === "center") return horizontalJustify
  return `${verticalJustify}_${horizontalJustify}`
}
