import { expect, test } from "bun:test"
import { SheetProperty } from "kicadts"
import { getSheetFieldShownText } from "../lib/stages/schematic/utils/getSheetFieldShownText"

// The texts KiCad 10.0.1 draws for these fields (kicad-cli sch export svg).

test("the file name of a sheet is written behind File:", () => {
  const property = new SheetProperty({
    key: "Sheetfile",
    value: "pic_sockets.kicad_sch",
  })

  expect(getSheetFieldShownText(property)).toBe("File: pic_sockets.kicad_sch")
})

test("the name of a sheet is written alone", () => {
  const property = new SheetProperty({ key: "Sheetname", value: "pic_sockets" })

  expect(getSheetFieldShownText(property)).toBe("pic_sockets")
})

test("a field that shows its name is written behind its name", () => {
  const sheetFile = new SheetProperty({
    key: "Sheetfile",
    value: "pic_sockets.kicad_sch",
    showName: true,
  })
  const owner = new SheetProperty({
    key: "Owner",
    value: "bench",
    showName: true,
  })

  expect(getSheetFieldShownText(sheetFile)).toBe(
    "Sheetfile: pic_sockets.kicad_sch",
  )
  expect(getSheetFieldShownText(owner)).toBe("Owner: bench")
})

test("a field the user added is written alone", () => {
  const property = new SheetProperty({ key: "Owner", value: "bench" })

  expect(getSheetFieldShownText(property)).toBe("bench")
})

test("the names KiCad 6 wrote and names in another case are the same fields", () => {
  const sheetFile = new SheetProperty({
    key: "Sheet file",
    value: "pic_sockets.kicad_sch",
  })
  const sheetName = new SheetProperty({
    key: "sheet NAME",
    value: "pic_sockets",
    showName: true,
  })

  expect(getSheetFieldShownText(sheetFile)).toBe("File: pic_sockets.kicad_sch")
  expect(getSheetFieldShownText(sheetName)).toBe("Sheetname: pic_sockets")
})
