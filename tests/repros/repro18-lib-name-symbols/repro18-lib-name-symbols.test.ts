import { expect, test } from "bun:test"
import "bun-match-svg"
import { cju } from "@tscircuit/circuit-json-util"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

// Two symbols that were edited inside their schematic. KiCad keeps the edited
// copy of such a symbol in the lib_symbols of the schematic under a new name,
// and writes that name as lib_name on the placed symbol, beside its lib_id:
// - U1A, a 74LS125 buffer gate of KiCad's "sonde xilinx" demo: lib_name
//   "74LS125_1", lib_id "sonde_xilinx:74LS125_1".
// - D1, a diode of KiCad's boost converter simulation demo (smps-com):
//   lib_name "D_1", lib_id "Simulation_SPICE:D".
// Neither lib_id names a symbol of lib_symbols.
const fixtureFileName = "lib-name-symbols.kicad_sch"

// What KiCad 10.0.1 draws for each placed symbol: the drawing of its lib_name,
// with the pins of the unit it shows. U1A also has the two hidden power pins
// that every unit of the 74LS125 shares (7 and 14).
const kicadSymbols = [
  { libraryId: "Simulation_SPICE:D", isBoxWithPins: false, pinNumbers: [1, 2] },
  {
    libraryId: "sonde_xilinx:74LS125_1",
    isBoxWithPins: false,
    pinNumbers: [1, 2, 3, 7, 14],
  },
]

// The part of the A4 sheet the two symbols are drawn on, in millimetres.
const sheetFrame = { x: 122, y: 12, width: 54, height: 46 }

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

/**
 * Each imported symbol by its lib_id, with whether it is drawn as a box and
 * the numbers of its pins.
 */
function getImportedSymbols(circuitJson: CircuitJson) {
  const db = cju(circuitJson)

  return db.schematic_component
    .list()
    .map((schematicComponent) => {
      const pinNumbers = db.schematic_port
        .list({
          schematic_component_id: schematicComponent.schematic_component_id,
        })
        .flatMap((schematicPort) => schematicPort.pin_number ?? [])

      // The converter names a source component after the lib_id of its symbol.
      let libraryId = ""
      if (schematicComponent.source_component_id) {
        libraryId =
          db.source_component.get(schematicComponent.source_component_id)
            ?.name ?? ""
      }

      return {
        libraryId,
        isBoxWithPins: schematicComponent.is_box_with_pins,
        pinNumbers: pinNumbers.sort((a, b) => a - b),
      }
    })
    .sort((a, b) => a.libraryId.localeCompare(b.libraryId))
}

test("repro18: snapshots symbols that carry a lib_name beside KiCad's own drawing", async () => {
  const imported = await importFixture()
  const kicadSvg = await drawFixtureWithKicad()

  const importedSymbols = getImportedSymbols(imported)
  const symbolsDrawnAsBoxes = importedSymbols.filter(
    (importedSymbol) => importedSymbol.isBoxWithPins,
  ).length
  let importedSummary = `all ${kicadSymbols.length} symbols drawn from their lib_name`
  if (symbolsDrawnAsBoxes > 0) {
    importedSummary = `${symbolsDrawnAsBoxes} of ${kicadSymbols.length} symbols drawn as a box without their drawing`
  }

  const panelWidth = 720
  const panelHeight = Math.round(
    (panelWidth * sheetFrame.height) / sheetFrame.width,
  )
  const snapshot = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelWidth * 2}" height="${panelHeight + 72}" viewBox="0 0 ${panelWidth * 2} ${panelHeight + 72}">
  <rect width="100%" height="100%" fill="#101820"/>
  <g fill="white" font-family="sans-serif" font-size="19">
    <text x="16" y="27">Native KiCad</text>
    <text x="${panelWidth + 16}" y="27">Imported: ${importedSummary}</text>
    <text x="16" y="53" font-size="15">U1A (lib_name "74LS125_1", lib_id "sonde_xilinx:74LS125_1") and D1 (lib_name "D_1", lib_id "Simulation_SPICE:D"), both edited in their schematic</text>
  </g>
  <rect x="0" y="72" width="${panelWidth}" height="${panelHeight}" fill="#f5f1ed"/>
  <svg x="0" y="72" width="${panelWidth}" height="${panelHeight}" viewBox="${sheetFrame.x} ${sheetFrame.y} ${sheetFrame.width} ${sheetFrame.height}" preserveAspectRatio="xMidYMid meet">${svgContents(kicadSvg)}</svg>
  <g transform="translate(${panelWidth} 72)">${convertCircuitJsonToSchematicSvg(
    imported,
    { width: panelWidth, height: panelHeight },
  )}</g>
</svg>`
  await expect(snapshot).toMatchSvgSnapshot(
    import.meta.path,
    "lib-name-symbols",
  )
}, 30_000)

test.failing("repro18: draws a symbol that carries a lib_name from the lib_symbols entry of that name", async () => {
  const imported = await importFixture()

  expect(getImportedSymbols(imported)).toEqual(kicadSymbols)
})
