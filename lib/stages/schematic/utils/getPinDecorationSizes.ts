import type { SymbolPin } from "kicadts"
import type { KicadProject } from "../../../types"

const MILLIMETRES_PER_MIL = 0.0254
// KiCad's default for the pin symbol size: DEFAULT_TEXT_SIZE / 2 mils, in
// eeschema/schematic_settings.cpp and eeschema/eeschema_settings.cpp.
const DEFAULT_PIN_SYMBOL_SIZE_MILS = 25
// The text size of a pin name or number that does not write one:
// DEFAULT_PINNAME_SIZE and DEFAULT_PINNUM_SIZE, 50 mils, in
// eeschema/default_values.h.
const DEFAULT_PIN_TEXT_SIZE_MM = 1.27

/**
 * The sizes KiCad draws the marks of a pin's graphic style with, in
 * millimetres on the sheet: externalPinDecoSize and internalPinDecoSize of
 * KiCad's eeschema/sch_pin.cpp.
 *
 * The external size is the radius of the bubble of an inverted pin and the
 * size of the other marks outside the symbol. The internal size is the size
 * of the clock triangles.
 *
 * Both are the pin symbol size of the project (Schematic Setup > Formatting >
 * Pin symbol size, 25 mils unless the project sets another). Only a pin symbol
 * size of 0 sizes the marks from the pin's texts: half the height of its
 * number, and half the height of its name for the clock triangles.
 */
export function getPinDecorationSizes({
  pin,
  kicadProject,
}: {
  pin: SymbolPin
  kicadProject: KicadProject | undefined
}): { externalSizeMm: number; internalSizeMm: number } {
  const pinSymbolSizeMils =
    kicadProject?.schematic?.drawing?.pin_symbol_size ??
    DEFAULT_PIN_SYMBOL_SIZE_MILS
  if (pinSymbolSizeMils > 0) {
    const pinSymbolSizeMm = pinSymbolSizeMils * MILLIMETRES_PER_MIL
    return { externalSizeMm: pinSymbolSizeMm, internalSizeMm: pinSymbolSizeMm }
  }

  const numberTextHeightMm =
    pin._sxNumber?.effects?.font?.size?.height ?? DEFAULT_PIN_TEXT_SIZE_MM
  const nameTextHeightMm =
    pin._sxName?.effects?.font?.size?.height ?? DEFAULT_PIN_TEXT_SIZE_MM

  let internalSizeMm = nameTextHeightMm / 2
  if (nameTextHeightMm === 0) internalSizeMm = numberTextHeightMm / 2

  return { externalSizeMm: numberTextHeightMm / 2, internalSizeMm }
}
