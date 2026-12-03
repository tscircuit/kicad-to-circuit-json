import { expect, test } from "bun:test"
import "bun-match-svg"
import { type SchematicText, schematic_text } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// The red note of KiCad's multichannel demo (multichannel_mixer.kicad_sch),
// without its colour. It has no (justify ...), so KiCad centres it on its
// position, (127.508, 19.812) on the sheet. The two short lines above and
// below the note mark that position.
const fixtureFileName = "centered-text-anchor.kicad_sch"
const noteText =
  "WARNING, this is just a demo board, not a working audio mixer. If you'll make one, it won't work :-)"

const svgContents = (svg: string) =>
  svg.replace(/^[\s\S]*?<svg\b[^>]*>/, "").replace(/<\/svg>\s*$/, "")

async function readFixture() {
  return Bun.file(new URL(`./${fixtureFileName}`, import.meta.url)).text()
}

async function importFixture() {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(fixtureFileName, await readFixture())
  converter.runUntilFinished()
  const imported = converter.getOutput()

  const note = imported.find(
    (element): element is SchematicText =>
      element.type === "schematic_text" && element.text === noteText,
  )
  if (!note) throw new Error("Expected the note to be imported")

  return { imported, note }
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

test("repro22: snapshots a centred note beside KiCad's own drawing", async () => {
  const { imported, note } = await importFixture()
  const kicadSvg = await drawFixtureWithKicad()
  const kicadViewBox = kicadSvg.match(/viewBox="([^"]+)"/)?.[1]
  if (!kicadViewBox) throw new Error("Missing native schematic viewBox")

  let importedSummary = `anchor "${note.anchor}", centred on its position like KiCad`
  if (!schematic_text.safeParse(note).success) {
    importedSummary = `anchor "${note.anchor}" is not a Circuit JSON anchor, so the note starts at its position`
  }

  const panelWidth = 1200
  const panelHeight = 190
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">The note has no justify, so KiCad centres it on its position (127.508, 19.812), marked by the two short lines above and below it</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${kicadViewBox}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(
    import.meta.path,
    "centered-text-anchor",
  )
}, 30_000)

test("repro22: a centred KiCad note gets an anchor Circuit JSON does not have", async () => {
  const { note } = await importFixture()

  expect(note.anchor as string).toBe("center_center")
  expect(schematic_text.safeParse(note).success).toBe(false)
})
