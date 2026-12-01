// KiCad draws the capital letters of a text as high as its text size, and
// writes the text into its own SVG drawings with a font size of four thirds of
// its text size.
const FONT_SIZE_PER_KICAD_TEXT_SIZE = 4 / 3

/**
 * A KiCad text size is the height of a capital letter. The font_size of a
 * Circuit JSON text is the size of its font, and the capital letters of a font
 * are smaller than its size. A text that gets its KiCad text size as font_size
 * is therefore drawn smaller than KiCad draws it.
 */
export function getSchematicFontSize({
  kicadTextSize,
  scaleFactor,
}: {
  /** The height of a capital letter, in millimetres */
  kicadTextSize: number
  /** Schematic units per millimetre on the KiCad sheet */
  scaleFactor: number
}): number {
  return kicadTextSize * FONT_SIZE_PER_KICAD_TEXT_SIZE * scaleFactor
}
