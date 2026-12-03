// KiCad's default line width of a schematic, 6 mil (DEFAULT_LINE_WIDTH_MILS
// in eeschema/default_values.h). A project that sets its own is not read.
const DEFAULT_LINE_WIDTH_MM = 0.1524

/**
 * The width KiCad draws the outline of a schematic shape with, from the width
 * written in its (stroke (width ..)): a width of 0, or none, means the default
 * line width of the schematic, and a negative width means no outline
 * (SCH_SHAPE::GetEffectiveWidth in KiCad's eeschema/sch_shape.cpp).
 */
export function getShapeStrokeWidthMm(
  kicadStrokeWidthMm: number | undefined,
): number {
  if (kicadStrokeWidthMm === undefined || kicadStrokeWidthMm === 0) {
    return DEFAULT_LINE_WIDTH_MM
  }
  if (kicadStrokeWidthMm < 0) return 0
  return kicadStrokeWidthMm
}
