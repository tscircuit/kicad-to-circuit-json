/**
 * The fields of a hierarchical sheet, after KiCad's FIELD_T: the name and the
 * file name every sheet has, and the fields a user adds.
 */
export type SheetFieldKind = "sheet_name" | "sheet_filename" | "sheet_user"

// KiCad 6 wrote "Sheet name" and "Sheet file"; KiCad still reads them.
const SHEET_NAME_FIELD_NAMES = ["sheetname", "sheet name"]
const SHEET_FILENAME_FIELD_NAMES = ["sheetfile", "sheet file"]

/**
 * KiCad tells the fields of a sheet apart by their names, ignoring case
 * (parseSchField in eeschema/sch_io/kicad_sexpr/sch_io_kicad_sexpr_parser.cpp).
 */
export function getSheetFieldKind(fieldName: string): SheetFieldKind {
  const lowerCaseFieldName = fieldName.toLowerCase()
  if (SHEET_NAME_FIELD_NAMES.includes(lowerCaseFieldName)) return "sheet_name"
  if (SHEET_FILENAME_FIELD_NAMES.includes(lowerCaseFieldName)) {
    return "sheet_filename"
  }

  return "sheet_user"
}
