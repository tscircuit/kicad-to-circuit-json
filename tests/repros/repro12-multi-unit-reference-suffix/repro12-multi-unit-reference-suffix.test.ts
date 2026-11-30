import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"

// Buffer gates whose library symbols have one, two and four units:
// - U1 has four units and all four are placed, like the 74HC125 U2 of KiCad's
//   pic_programmer demo, where the import writes U2 on each of the gates that
//   KiCad labels U2A, U2B, U2C and U2D.
// - U2 has one unit. Its library symbol also has a sub-symbol 0, which holds
//   what every unit shares and is not a unit itself.
// - U3 has one unit that can be drawn in two body styles.
// - U4 has two units and only the second one is placed.
const schematicFileName = "multi-unit-symbols.kicad_sch"

// A project whose symbol unit notation (Schematic Setup > Formatting) is ".1"
// instead of the default "A": subpart_first_id is 49, the character "1", and
// subpart_id_separator is 46, the character ".".
const numberedUnitsProjectFileName = "numbered-unit-notation.kicad_pro"

// The Reference texts KiCad 10.0.1 draws on the schematic when it has no
// project file (kicad-cli sch export svg).
const kicadReferenceTexts = ["U1A", "U1B", "U1C", "U1D", "U2", "U3", "U4B"]

// The same, with the project beside the schematic. KiCad pairs the two by file
// name, so the project was saved as multi-unit-symbols.kicad_pro for this.
const kicadReferenceTextsWithNumberedUnits = [
  "U1.1",
  "U1.2",
  "U1.3",
  "U1.4",
  "U2",
  "U3",
  "U4.2",
]

async function importFixture(fileNames: string[]) {
  const converter = new KicadToCircuitJsonConverter()
  for (const fileName of fileNames) {
    converter.addFile(
      fileName,
      await Bun.file(new URL(`./${fileName}`, import.meta.url)).text(),
    )
  }
  converter.runUntilFinished()

  return converter.getOutput()
}

// Every Reference of the fixture is a U followed by a number. Its other texts
// are Values such as "unit 2 of 4".
function getReferenceTexts(circuitJson: CircuitJson) {
  return circuitJson
    .flatMap((element) =>
      element.type === "schematic_text" ? [element.text] : [],
    )
    .filter((text) => /^U\d/.test(text))
    .sort()
}

test("repro12: snapshots the Reference text of multi-unit symbols", async () => {
  const imported = await importFixture([schematicFileName])

  await expect(
    convertCircuitJsonToSchematicSvg(imported, { width: 1200, height: 600 }),
  ).toMatchSvgSnapshot(import.meta.path, "reference-text")
})

test.failing("repro12: writes the unit of a multi-unit symbol behind its Reference", async () => {
  const imported = await importFixture([schematicFileName])

  expect(getReferenceTexts(imported)).toEqual(kicadReferenceTexts)
})

test.failing("repro12: writes the unit in the notation the project sets", async () => {
  const imported = await importFixture([
    schematicFileName,
    numberedUnitsProjectFileName,
  ])

  expect(getReferenceTexts(imported)).toEqual(
    kicadReferenceTextsWithNumberedUnits,
  )
})
