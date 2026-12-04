import type { RGBAColor } from "kicadts"

/**
 * The colour KiCad draws a text in. A text whose font has a colour of its
 * own, `(font (color R G B A))`, is drawn in that colour; any other text in
 * the colour of its layer in the colour theme (SCH_FIELD::Plot in
 * eeschema/sch_field.cpp). KiCad writes `(color 0 0 0 0)` for a text without
 * a colour of its own: that is COLOR4D::UNSPECIFIED.
 */
export function getKicadTextColor({
  fontColor,
  themeColor,
}: {
  fontColor: RGBAColor | undefined
  themeColor: string
}): string {
  if (!fontColor) return themeColor

  const { r, g, b, a } = fontColor
  if (r === 0 && g === 0 && b === 0 && a === 0) return themeColor

  if (a === 1) return `rgb(${r}, ${g}, ${b})`
  return `rgba(${r}, ${g}, ${b}, ${a})`
}
