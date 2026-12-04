import { expect, test } from "bun:test"
import "bun-match-svg"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// Two hierarchical sheets:
// - pic_sockets, the sheet of pic_programmer (KiCad's demos) as it is: its
//   name and file fields do not show their names.
// - named_sockets, the same sheet with show_name on both fields, and two user
//   fields that show their names too: Owner, and Revision, which has a color
//   of its own, (color 0 132 0 0.5).
const fixtureFileName = "sheet-file-prefix.kicad_sch"
const fixtureSheetNames = ["pic_sockets", "named_sockets"]

// The texts KiCad 10.0.1 draws for the sheet fields, in file order, and the
// colors it draws them in: #006464 for a sheet name, #725600 for a sheet file
// name and #840084 for any other sheet field, unless the field has a color of
// its own. Revision is drawn in its own color, #008400, solid.
const kicadSheetFieldTexts = [
  { text: "pic_sockets", color: "rgb(0, 100, 100)" },
  { text: "File: pic_sockets.kicad_sch", color: "rgb(114, 86, 0)" },
  { text: "Sheetname: named_sockets", color: "rgb(0, 100, 100)" },
  { text: "Sheetfile: named_sockets.kicad_sch", color: "rgb(114, 86, 0)" },
  { text: "Owner: bench", color: "rgb(132, 0, 132)" },
  { text: "Revision: B", color: "rgb(0, 132, 0)" },
]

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

// KiCad draws every sheet of the hierarchy. It names the drawing of a sheet
// after the root file and the sheet, "<root>-<sheet name>.svg"
// (SCHEMATIC::GetUniqueFilenameForCurrentSheet), and the drawing of the root
// sheet after the root file alone.
async function drawRootSheetWithKicad() {
  const kicadSnapshot = await takeKicadSnapshot({
    kicadFileContent: await readFixture(),
    kicadFileType: "sch",
    generatePng: false,
    excludeDrawingSheet: true,
  })
  const rootDrawingName = Object.keys(kicadSnapshot.generatedFileContent).find(
    (drawingName) =>
      !fixtureSheetNames.some((sheetName) =>
        drawingName.endsWith(`-${sheetName}.svg`),
      ),
  )
  if (!rootDrawingName) throw new Error("Expected KiCad to draw the root sheet")

  return kicadSnapshot.generatedFileContent[rootDrawingName]!.toString()
}

// The fixture has no symbols, labels or notes: every text is a sheet field.
function getSheetFieldTexts(circuitJson: CircuitJson) {
  return circuitJson
    .filter((element) => element.type === "schematic_text")
    .map(({ text, color }) => ({ text, color }))
}

function countFieldsDrawnUnlikeKicad(
  importedSheetFieldTexts: Array<{ text: string; color: string }>,
) {
  return kicadSheetFieldTexts.filter(
    (kicadField) =>
      !importedSheetFieldTexts.some(
        (importedField) =>
          importedField.text === kicadField.text &&
          importedField.color === kicadField.color,
      ),
  ).length
}

test("repro23: snapshots sheet fields beside KiCad's own drawing", async () => {
  const imported = await importFixture()
  const kicadSvg = await drawRootSheetWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  const fieldCount = kicadSheetFieldTexts.length
  const fieldsDrawnUnlikeKicad = countFieldsDrawnUnlikeKicad(
    getSheetFieldTexts(imported),
  )
  let importedSummary = `all ${fieldCount} sheet fields written and colored the way KiCad draws them`
  if (fieldsDrawnUnlikeKicad > 0) {
    importedSummary = `${fieldsDrawnUnlikeKicad} of ${fieldCount} sheet fields written or colored unlike KiCad`
  }

  const panelWidth = 880
  const panelHeight = 400
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">Right: pic_sockets from pic_programmer, its fields without their names. Left: the same sheet with show_name on its fields and user fields Owner and Revision, which has its own color</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(import.meta.path, "sheet-fields")
}, 30_000)

test.failing("repro23: writes and colors sheet fields the way KiCad draws them", async () => {
  const imported = await importFixture()

  expect(getSheetFieldTexts(imported)).toEqual(kicadSheetFieldTexts)
})
