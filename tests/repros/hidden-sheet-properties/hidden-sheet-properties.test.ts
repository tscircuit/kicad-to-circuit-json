import { expect, test } from "bun:test"
import "bun-match-svg"
import { join } from "node:path"
import { cju } from "@tscircuit/circuit-json-util"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"

async function importCm5MinimaUsbSheet() {
  const fixturePath = join(import.meta.dir, "cm5-minima-usb-sheet.kicad_sch")
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "cm5-minima-usb-sheet.kicad_sch",
    await Bun.file(fixturePath).text(),
  )
  converter.runUntilFinished()
  return converter.getOutput()
}

test("omits KiCad 10 hidden Sheetfile property on CM5_MINIMA_3 USB sheet and matches schematic SVG snapshot", async () => {
  const circuitJson = await importCm5MinimaUsbSheet()
  const sheetTexts = cju(circuitJson)
    .schematic_text.list()
    .map((item) => item.text)

  expect(sheetTexts).toEqual(["USB"])

  const renderedSvg = convertCircuitJsonToSchematicSvg(circuitJson, {
    width: 880,
    height: 600,
  })
  expect(renderedSvg).toContain("USB")
  expect(renderedSvg).not.toContain("USB.kicad_sch")

  await expect(renderedSvg).toMatchSvgSnapshot(import.meta.path)
})
