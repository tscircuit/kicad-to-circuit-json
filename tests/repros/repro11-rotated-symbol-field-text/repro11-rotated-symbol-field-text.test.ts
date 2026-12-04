import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson, SchematicText } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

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
  C1: { rotation: 0, anchor: "center_left" },
  "0deg": { rotation: 0, anchor: "center_left" },
  C2: { rotation: -90, anchor: "center_left" },
  "90deg": { rotation: -90, anchor: "center_left" },
  C3: { rotation: 0, anchor: "center_right" },
  "180deg": { rotation: 0, anchor: "center_right" },
  C4: { rotation: -90, anchor: "center_right" },
  "270deg": { rotation: -90, anchor: "center_right" },
  C5: { rotation: 0, anchor: "bottom_right" },
  mirY: { rotation: 0, anchor: "top_right" },
  C6: { rotation: -90, anchor: "center_right" },
  "90mirX": { rotation: -90, anchor: "center_right" },
  C7: { rotation: 0, anchor: "center_right" },
  fld90: { rotation: 0, anchor: "center_right" },
  C8: { rotation: 0, anchor: "top_right" },
  "180tb": { rotation: 0, anchor: "bottom_right" },
}

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

async function readFixture() {
  return Bun.file(new URL(`./${fixtureFileName}`, import.meta.url)).text()
}

async function importFixture() {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(fixtureFileName, await readFixture())
  converter.runUntilFinished()

  return converter.getOutput()
}

async function drawFixtureWithKicad() {
  const kicadSnapshot = await takeKicadSnapshot({
    kicadFileContent: await readFixture(),
    kicadFileType: "sch",
    generatePng: false,
    excludeDrawingSheet: true,
  })
  const kicadSvg = Object.values(kicadSnapshot.generatedFileContent)[0]
  if (!kicadSvg) throw new Error("Expected KiCad to draw the fixture")

  return kicadSvg.toString()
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

function countFieldsPlacedUnlikeKicad(
  importedFieldPlacements: Record<string, FieldPlacement>,
) {
  let fieldsPlacedUnlikeKicad = 0
  for (const [text, kicadFieldPlacement] of Object.entries(
    kicadFieldPlacements,
  )) {
    const importedFieldPlacement = importedFieldPlacements[text]
    if (
      importedFieldPlacement?.rotation !== kicadFieldPlacement.rotation ||
      importedFieldPlacement?.anchor !== kicadFieldPlacement.anchor
    ) {
      fieldsPlacedUnlikeKicad++
    }
  }

  return fieldsPlacedUnlikeKicad
}

test("repro11: snapshots symbol field text beside KiCad's own drawing", async () => {
  const imported = await importFixture()
  const kicadSvg = await drawFixtureWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  const fieldCount = Object.keys(kicadFieldPlacements).length
  const fieldsPlacedUnlikeKicad = countFieldsPlacedUnlikeKicad(
    getFieldPlacements(imported),
  )
  let importedSummary = `all ${fieldCount} field texts written the way KiCad writes them`
  if (fieldsPlacedUnlikeKicad > 0) {
    importedSummary = `${fieldsPlacedUnlikeKicad} of ${fieldCount} field texts written another way`
  }

  const panelWidth = 880
  const panelHeight = 480
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">One capacitor in each rotation (C1 to C4), mirrored (C5, C6) and with turned fields (C7); C5 and C8 have top and bottom justified fields; every field is left justified in the file</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "field-text")
}, 30_000)

test("repro11: writes symbol field text the way KiCad does", async () => {
  const imported = await importFixture()

  expect(getFieldPlacements(imported)).toEqual(kicadFieldPlacements)
})
