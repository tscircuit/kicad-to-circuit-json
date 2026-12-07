import type { RGBAColor } from "kicadts"

/**
 * The CSS color of a text that has a color of its own, (color R G B A) in
 * its font, with red, green and blue from 0 to 255 and alpha from 0 to 1.
 *
 * KiCad writes (color 0 0 0 0) for a color that is not set
 * (COLOR4D::UNSPECIFIED, common/gal/color4d.cpp) and then draws the text in
 * the color of its layer; this returns undefined for it. KiCad's SVG export
 * draws text strokes solid whatever the alpha (stroke-opacity:1 in
 * common/plotters/SVG_plotter.cpp), so the alpha is left out.
 */
export function getCssTextColorFromKicadColor(
  kicadColor: RGBAColor | undefined,
): string | undefined {
  if (!kicadColor) return undefined

  const { r, g, b, a } = kicadColor
  if (r === 0 && g === 0 && b === 0 && a === 0) return undefined

  return `rgb(${r}, ${g}, ${b})`
}
