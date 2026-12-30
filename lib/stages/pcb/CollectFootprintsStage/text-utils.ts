import type { Footprint } from "kicadts"
import type { NinePointAnchor } from "circuit-json"

/**
 * Gets a text value from a footprint by type (e.g., "reference", "value")
 */
export function getTextValue(
  footprint: Footprint,
  type: string,
): string | undefined {
  const texts = footprint.fpTexts || []
  const textArray = Array.isArray(texts) ? texts : [texts]
  const text = textArray.find((t: any) => t.type === type)
  return text?.text
}

/**
 * Gets a property value from a footprint by property name
 */
export function getPropertyValue(
  footprint: Footprint,
  propertyName: string,
): string | undefined {
  const properties = footprint.properties || []
  const propertyArray = Array.isArray(properties) ? properties : [properties]
  const property = propertyArray.find((p: any) => p.key === propertyName)
  return property?.value
}

/**
 * Split before substituting values so a literal %R in a value never becomes
 * a reference binding. Leave percent units such as %RH intact.
 */
export function resolveKicadText(text: string, footprint: Footprint) {
  const reference =
    getPropertyValue(footprint, "Reference") ||
    getTextValue(footprint, "reference") ||
    "?"
  const value =
    getPropertyValue(footprint, "Value") ||
    getTextValue(footprint, "value") ||
    ""

  const referenceTextParts = text
    .split(/\$\{REFERENCE\}|%R(?![A-Za-z0-9_])/g)
    .map((part) => part.replace(/\$\{VALUE\}|%V(?![A-Za-z0-9_])/g, () => value))

  return { text: referenceTextParts.join(reference), referenceTextParts }
}

export function substituteKicadVariables(
  text: string,
  footprint: Footprint,
): string {
  return resolveKicadText(text, footprint).text
}

/**
 * Maps KiCad text justification to Circuit JSON anchor alignment
 */
export function mapKicadJustifyToAnchorAlignment(
  justify: any,
): NinePointAnchor {
  if (!justify) return "center"

  const horizontal = justify.horizontal || "center"
  const vertical = justify.vertical || "center"

  if (vertical === "top") {
    if (horizontal === "left") return "top_left"
    if (horizontal === "center") return "top_center"
    if (horizontal === "right") return "top_right"
  }
  if (vertical === "center") {
    if (horizontal === "left") return "center_left"
    if (horizontal === "center") return "center"
    if (horizontal === "right") return "center_right"
  }
  if (vertical === "bottom") {
    if (horizontal === "left") return "bottom_left"
    if (horizontal === "center") return "bottom_center"
    if (horizontal === "right") return "bottom_right"
  }

  return "center"
}
