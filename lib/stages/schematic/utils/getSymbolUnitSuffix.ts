import type { SchematicSymbol } from "kicadts"
import type { KicadProject } from "../../../types"
import { getSymbolUnitCount } from "../emitKicadSymbolGeometry"
import type { SymbolSheetInstance } from "./getSymbolSheetInstance"

function charCode(character: string): number {
  return character.charCodeAt(0)
}

const LETTERS_IN_ALPHABET = 26

// What KiCad uses for a schematic without a project file: units are lettered
// from A and nothing stands between the Reference and the unit.
const DEFAULT_FIRST_UNIT_ID = charCode("A")
const NO_SEPARATOR = 0

// KiCad replaces a setting outside its range with the default.
const FIRST_UNIT_ID_RANGE = { min: charCode("1"), max: charCode("z") }
const SEPARATOR_RANGE = { min: 0, max: 126 }

function getCharCodeSetting(
  value: unknown,
  range: { min: number; max: number },
  defaultCharCode: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultCharCode
  }

  const code = Math.trunc(value)
  if (code < range.min || code > range.max) return defaultCharCode

  return code
}

/**
 * Units are lettered like spreadsheet columns: A to Z, then AA, AB and so on.
 */
function getUnitLetters(unit: number, firstLetterCode: number): string {
  let letters = ""
  let remainingUnits = unit
  while (remainingUnits > 0) {
    const letterIndex = (remainingUnits - 1) % LETTERS_IN_ALPHABET
    letters = String.fromCharCode(firstLetterCode + letterIndex) + letters
    remainingUnits = (remainingUnits - 1 - letterIndex) / LETTERS_IN_ALPHABET
  }

  return letters
}

/**
 * KiCad draws the Reference of a symbol that has more than one unit with its
 * unit behind it: the four gates of U2 are U2A, U2B, U2C and U2D. The unit
 * comes from the instance the symbol is drawn from. A symbol with a single
 * unit gets nothing.
 *
 * The project decides how the unit is written (Schematic Setup > Formatting >
 * Symbol unit notation). subpart_first_id is the character code of the first
 * unit: a letter, or a digit to number the units instead. subpart_id_separator
 * is the character code written before the unit, or 0 for none.
 */
export function getSymbolUnitSuffix({
  librarySymbol,
  sheetInstance,
  kicadProject,
}: {
  librarySymbol: SchematicSymbol | undefined
  sheetInstance: SymbolSheetInstance
  kicadProject: KicadProject | undefined
}): string {
  if (!librarySymbol || getSymbolUnitCount(librarySymbol) <= 1) return ""
  if (!Number.isInteger(sheetInstance.unit) || sheetInstance.unit < 1) {
    return ""
  }

  const unitNotation = kicadProject?.schematic
  const firstUnitId = getCharCodeSetting(
    unitNotation?.subpart_first_id,
    FIRST_UNIT_ID_RANGE,
    DEFAULT_FIRST_UNIT_ID,
  )
  const separatorCode = getCharCodeSetting(
    unitNotation?.subpart_id_separator,
    SEPARATOR_RANGE,
    NO_SEPARATOR,
  )

  let separator = ""
  if (separatorCode !== NO_SEPARATOR) {
    separator = String.fromCharCode(separatorCode)
  }

  const unitsAreNumbered =
    firstUnitId >= charCode("0") && firstUnitId <= charCode("9")
  if (unitsAreNumbered) return `${separator}${sheetInstance.unit}`

  return separator + getUnitLetters(sheetInstance.unit, firstUnitId)
}
