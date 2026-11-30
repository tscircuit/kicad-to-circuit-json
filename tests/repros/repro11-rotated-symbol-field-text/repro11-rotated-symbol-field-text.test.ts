import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson, SchematicText } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"

// One capacitor placed eight times: in each rotation (C1 to C4), mirrored
// (C5 and C6) and with fields that were themselves turned (C7). C5 and C8
// have top and bottom justified fields. C5 and C7 are placed like U2D and C4
// of KiCad's pic_programmer demo, where the import writes the Reference and
// Value across the symbol.
// Every field is left justified in the file. The rotation and mirroring of its
// symbol decide which way KiCad writes it.
const fixtureFileName = "rotated-symbol-fields.kicad_sch"

type FieldPlacement = Pick<SchematicText, "rotation" | "anchor">

// How KiCad 10.0.1 draws each field of the fixture, as the schematic_text
// rotation and anchor that give the same drawing. A rotation of -90 is text
// read from bottom to top, the only way KiCad writes vertical field text.
const kicadFieldPlacements: Record<string, FieldPlacement> = {
  C1: { rotation: 0, anchor: "left" },
  "0deg": { rotation: 0, anchor: "left" },
  C2: { rotation: -90, anchor: "left" },
  "90deg": { rotation: -90, anchor: "left" },
  C3: { rotation: 0, anchor: "right" },
  "180deg": { rotation: 0, anchor: "right" },
  C4: { rotation: -90, anchor: "right" },
  "270deg": { rotation: -90, anchor: "right" },
  C5: { rotation: 0, anchor: "bottom_right" },
  mirY: { rotation: 0, anchor: "top_right" },
  C6: { rotation: -90, anchor: "right" },
  "90mirX": { rotation: -90, anchor: "right" },
  C7: { rotation: 0, anchor: "right" },
  fld90: { rotation: 0, anchor: "right" },
  C8: { rotation: 0, anchor: "top_right" },
  "180tb": { rotation: 0, anchor: "bottom_right" },
}

async function importFixture() {
  const converter = new KicadToCircuitJsonConverter()
  const content = await Bun.file(
    new URL(`./${fixtureFileName}`, import.meta.url),
  ).text()
  converter.addFile(fixtureFileName, content)
  converter.runUntilFinished()

  return converter.getOutput()
}

function getFieldPlacements(circuitJson: CircuitJson) {
  const fieldPlacements: Record<string, FieldPlacement> = {}
  for (const element of circuitJson) {
    if (element.type !== "schematic_text") continue
    if (!(element.text in kicadFieldPlacements)) continue
    fieldPlacements[element.text] = {
      rotation: element.rotation,
      anchor: element.anchor,
    }
  }

  return fieldPlacements
}

test("repro11: snapshots symbol field text on rotated and mirrored symbols", async () => {
  const imported = await importFixture()

  await expect(
    convertCircuitJsonToSchematicSvg(imported, { width: 1200, height: 660 }),
  ).toMatchSvgSnapshot(import.meta.path, "field-text")
})

test.failing("repro11: writes symbol field text the way KiCad does", async () => {
  const imported = await importFixture()

  expect(getFieldPlacements(imported)).toEqual(kicadFieldPlacements)
})
