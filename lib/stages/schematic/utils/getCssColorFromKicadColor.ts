import type { RGBAColor } from "kicadts"

/**
 * A KiCad (color R G B A), with red, green and blue from 0 to 255 and alpha
 * from 0 to 1, as a CSS colour. KiCad writes (color 0 0 0 0) for a colour that
 * is not set (COLOR4D::UNSPECIFIED); KiCad then draws with the colour of the
 * layer, and this returns undefined.
 */
export function getCssColorFromKicadColor(
  kicadColor: RGBAColor | undefined,
): string | undefined {
  if (!kicadColor) return undefined
  const { r, g, b, a } = kicadColor
  if (r === 0 && g === 0 && b === 0 && a === 0) return undefined
  return `rgba(${r}, ${g}, ${b}, ${a})`
}
