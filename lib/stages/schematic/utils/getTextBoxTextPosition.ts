import type { Point } from "circuit-json"
import type { TextEffectsJustify } from "kicadts"

/**
 * Where KiCad attaches the text of a text box: inside the box, at the margin
 * of the side the text is justified to, or halfway across the box where the
 * text is centred. A text turned to 90 or 270 degrees runs up the box, so its
 * horizontal justification goes along the height of the box and its vertical
 * justification along the width (SCH_TEXTBOX::GetDrawPos in KiCad's
 * eeschema/sch_textbox.cpp).
 *
 * Points and margins are in millimetres on the KiCad sheet, where y points
 * down.
 */
export function getTextBoxTextPosition({
  boxStart,
  boxEnd,
  marginMm,
  justify,
  textAngleDegrees,
}: {
  /** One corner of the box */
  boxStart: Point
  /** The opposite corner of the box */
  boxEnd: Point
  /** The margin on each side of the box */
  marginMm: number
  /** No justification on an axis means centred on it */
  justify: TextEffectsJustify | undefined
  textAngleDegrees: number
}): Point {
  const left = Math.min(boxStart.x, boxEnd.x) + marginMm
  const right = Math.max(boxStart.x, boxEnd.x) - marginMm
  const top = Math.min(boxStart.y, boxEnd.y) + marginMm
  const bottom = Math.max(boxStart.y, boxEnd.y) - marginMm
  const position = {
    x: (boxStart.x + boxEnd.x) / 2,
    y: (boxStart.y + boxEnd.y) / 2,
  }

  const isVertical = Math.abs(textAngleDegrees % 180) === 90
  if (isVertical) {
    if (justify?.horizontal === "left") position.y = bottom
    if (justify?.horizontal === "right") position.y = top
    if (justify?.vertical === "top") position.x = left
    if (justify?.vertical === "bottom") position.x = right
    return position
  }

  if (justify?.horizontal === "left") position.x = left
  if (justify?.horizontal === "right") position.x = right
  if (justify?.vertical === "top") position.y = top
  if (justify?.vertical === "bottom") position.y = bottom
  return position
}
