import "bun-match-svg"
import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { convertCircuitJsonToPcbSvg } from "circuit-to-svg"
import { KicadFootprintToCircuitJsonConverter } from "../lib"

const converter = new KicadFootprintToCircuitJsonConverter()
converter.addFile(
  "ReferenceFields.kicad_mod",
  readFileSync("tests/assets/reference-fields.kicad_mod", "utf8").replace(
    '"REF**"',
    '"U7"',
  ),
)
const output = converter.getOutput()

test("standalone footprint reference fields on silkscreen and fabrication layers", async () => {
  await expect(
    convertCircuitJsonToPcbSvg(output, {
      width: 600,
      height: 600,
      viewport: { minX: -5, maxX: 5, minY: -5, maxY: 5 },
      showFabricationNotes: true,
      layer: "top",
    }),
  ).toMatchSvgSnapshot(import.meta.path, "reference-fields")
})

test.failing("legacy and modern variables resolve to the same footprint reference", () => {
  const labels = output.filter((el) => el.type === "pcb_fabrication_note_text")
  expect(labels.map((label) => label.text)).toEqual([
    "U7",
    "U7",
    "Ref: U7 / U7",
  ])
})
