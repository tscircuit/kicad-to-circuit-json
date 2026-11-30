import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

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

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

async function readFixtureFile(fileName: string) {
  return Bun.file(new URL(`./${fileName}`, import.meta.url)).text()
}

async function importFixture(fileNames: string[]) {
  const converter = new KicadToCircuitJsonConverter()
  for (const fileName of fileNames) {
    converter.addFile(fileName, await readFixtureFile(fileName))
  }
  converter.runUntilFinished()

  return converter.getOutput()
}

async function drawSchematicWithKicad() {
  const kicadSnapshot = await takeKicadSnapshot({
    kicadFileContent: await readFixtureFile(schematicFileName),
    kicadFileType: "sch",
    generatePng: false,
    excludeDrawingSheet: true,
  })
  const kicadSvg = Object.values(kicadSnapshot.generatedFileContent)[0]
  if (!kicadSvg) throw new Error("Expected KiCad to draw the schematic")

  return kicadSvg.toString()
}

// Every Reference of the fixture is a U followed by a number. Its other texts
// are Values such as "unit 2 of 4".
function getReferenceTexts(circuitJson: CircuitJson) {
  return circuitJson
    .filter((element) => element.type === "schematic_text")
    .map((schematicText) => schematicText.text)
    .filter((text) => /^U\d/.test(text))
    .sort()
}

test("repro12: snapshots the Reference text of multi-unit symbols beside KiCad's own drawing", async () => {
  const imported = await importFixture([schematicFileName])
  const kicadSvg = await drawSchematicWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  const importedReferenceTexts = getReferenceTexts(imported)
  const referencesWrittenUnlikeKicad = kicadReferenceTexts.filter(
    (kicadReferenceText) =>
      !importedReferenceTexts.includes(kicadReferenceText),
  ).length
  let importedSummary = `all ${kicadReferenceTexts.length} References written the way KiCad writes them`
  if (referencesWrittenUnlikeKicad > 0) {
    importedSummary = `${referencesWrittenUnlikeKicad} of ${kicadReferenceTexts.length} References written without their unit`
  }

  const panelWidth = 880
  const panelHeight = 440
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">Buffer gates: U1 has four units, all placed; U2 has one unit; U3 has one unit with two body styles; U4 has two units, only the second placed</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "reference-text")
}, 30_000)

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
