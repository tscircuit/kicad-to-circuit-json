import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// U1, the LM317 of KiCad's LM317 power supply simulation demo
// (demos/simulation/power_supplies/LM317_power_supply). Its Value, Footprint,
// Datasheet, Description and Sim.Library fields are hidden. Its Sim.Name and
// Sim.Pins fields are visible, and set to show their name.
const fixtureFileName = "visible-symbol-fields.kicad_sch"

// Every text KiCad 10.0.1 draws for U1 (kicad-cli sch export svg): the pin
// names and numbers, the Reference, and the two visible Sim fields, which
// KiCad writes as "<name>: <value>".
const kicadTexts = [
  "1",
  "2",
  "3",
  "ADJ",
  "Sim.Name: LM317",
  "Sim.Pins: 3=1 1=2 2=3",
  "U1",
  "VI",
  "VO",
]

// The fields of U1 that KiCad draws.
const kicadFieldTexts = ["U1", "Sim.Name: LM317", "Sim.Pins: 3=1 1=2 2=3"]

// KiCad draws a field other than Reference and Value in the colour of its
// "fields" layer, LAYER_FIELDS, which is rgb(132, 0, 132) in KiCad's default
// colour theme (common/settings/builtin_color_themes.h).
const kicadFieldColor = "rgb(132, 0, 132)"

// U1, its pins and its fields lie in this part of the A4 sheet, in
// millimetres.
const kicadSheetFrame = { x: 175, y: 80, width: 30, height: 20 }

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

function getSchematicTexts(circuitJson: CircuitJson) {
  return circuitJson.filter((element) => element.type === "schematic_text")
}

test("repro19: snapshots visible symbol fields beside KiCad's own drawing", async () => {
  const imported = await importFixture()
  const kicadSvg = await drawFixtureWithKicad()

  const importedTexts = getSchematicTexts(imported).map(
    (schematicText) => schematicText.text,
  )
  const missingFieldCount = kicadFieldTexts.filter(
    (kicadFieldText) => !importedTexts.includes(kicadFieldText),
  ).length
  let importedSummary = `all ${kicadFieldTexts.length} visible fields of U1`
  if (missingFieldCount > 0) {
    importedSummary = `${missingFieldCount} of ${kicadFieldTexts.length} visible fields of U1 missing`
  }

  const panelWidth = 880
  const panelHeight = 520
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">U1 of KiCad's LM317 power supply demo: Reference U1 and the fields Sim.Name and Sim.Pins are visible, Sim.Name and Sim.Pins show their name; Value, Footprint and Datasheet are hidden</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadSheetFrame.x} ${kicadSheetFrame.y} ${kicadSheetFrame.width} ${kicadSheetFrame.height}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "symbol-fields")
}, 30_000)

test.failing("repro19: imports every symbol field KiCad draws, and no hidden one", async () => {
  const imported = await importFixture()

  const importedTexts = getSchematicTexts(imported)
    .map((schematicText) => schematicText.text)
    .sort()
  expect(importedTexts).toEqual(kicadTexts)
})

test.failing("repro19: draws fields other than Reference and Value in KiCad's field colour", async () => {
  const imported = await importFixture()

  const textsInFieldColor = getSchematicTexts(imported)
    .filter((schematicText) => schematicText.color === kicadFieldColor)
    .map((schematicText) => schematicText.text)
    .sort()
  expect(textsInFieldColor).toEqual([
    "Sim.Name: LM317",
    "Sim.Pins: 3=1 1=2 2=3",
  ])
})
