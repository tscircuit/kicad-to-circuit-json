import type { SheetProperty } from "kicadts"
import { getSheetFieldKind } from "./getSheetFieldKind"

/**
 * The name KiCad writes in front of a field that shows its name
 * (SCH_FIELD::GetName in eeschema/sch_field.cpp). The name and the file name
 * of a sheet always go by their canonical names, whatever the file calls
 * them; a field the user added keeps its own name.
 */
function getSheetFieldShownName(property: SheetProperty): string {
  const fieldKind = getSheetFieldKind(property.key)
  if (fieldKind === "sheet_name") return "Sheetname"
  if (fieldKind === "sheet_filename") return "Sheetfile"

  return property.key
}

/**
 * The text KiCad draws for a field of a hierarchical sheet
 * (SCH_FIELD::GetShownText in eeschema/sch_field.cpp): "<name>: <value>" for
 * a field that shows its name. Otherwise "File: <value>" for the file name of
 * the sheet, and the value alone for any other field.
 */
export function getSheetFieldShownText(property: SheetProperty): string {
  if (property.showName) {
    return `${getSheetFieldShownName(property)}: ${property.value}`
  }
  if (getSheetFieldKind(property.key) === "sheet_filename") {
    return `File: ${property.value}`
  }

  return property.value
}
