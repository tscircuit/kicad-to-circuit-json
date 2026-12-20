import type { TextEffectsFont } from "kicadts"

// The name of KiCad's built-in stroke font (KICAD_FONT_NAME in
// include/font/kicad_font_name.h).
const KICAD_STROKE_FONT_NAME = "KiCad Font"

/**
 * KiCad draws a text without a font face, or with a face that starts with
 * "KiCad Font", in its stroke font; any other face is an outline font
 * (FONT::GetFont in common/font/font.cpp).
 */
function isKicadStrokeFont(fontFace: string | undefined): boolean {
  if (!fontFace) return true

  return fontFace.startsWith(KICAD_STROKE_FONT_NAME)
}

/**
 * The colour KiCad draws a text in. A text whose font has a colour of its
 * own, `(font (color R G B A))`, is drawn in that colour; any other text in
 * the colour of its layer in the colour theme (SCH_FIELD::Plot in
 * eeschema/sch_field.cpp). KiCad writes `(color 0 0 0 0)` for a text without
 * a colour of its own: that is COLOR4D::UNSPECIFIED.
 *
 * KiCad's SVG export draws a text in its stroke font as strokes, which are
 * always solid (stroke-opacity:1 in common/plotters/SVG_plotter.cpp), and a
 * text in an outline font as filled glyphs, which keep the alpha of the
 * colour (fill-opacity).
 */
export function getKicadTextColor({
  font,
  themeColor,
}: {
  font: TextEffectsFont | undefined
  themeColor: string
}): string {
  if (!font?.color) return themeColor

  const { r, g, b, a } = font.color
  if (
    !Number.isFinite(r) ||
    !Number.isFinite(g) ||
    !Number.isFinite(b) ||
    !Number.isFinite(a)
  ) {
    return themeColor
  }
  if (r === 0 && g === 0 && b === 0 && a === 0) return themeColor

  if (a === 1 || isKicadStrokeFont(font.face)) return `rgb(${r}, ${g}, ${b})`
  return `rgba(${r}, ${g}, ${b}, ${a})`
}
