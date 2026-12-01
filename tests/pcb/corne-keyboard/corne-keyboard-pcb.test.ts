import { test, expect } from "bun:test"
import "bun-match-svg"
import { readFileSync } from "node:fs"
import { applyToPoint, inverse } from "transformation-matrix"
import { KicadToCircuitJsonConverter } from "../../../lib"
import { takeKicadSnapshot } from "../../fixtures/take-kicad-snapshot"

test("kicad-to-circuit-json: corne-keyboard PCB", async () => {
  // Load the KiCad PCB file
  const kicadPcbPath = "tests/assets/corne-keyboard/corne-keyboard.kicad_pcb"
  const kicadPcbContent = readFileSync(kicadPcbPath, "utf-8")

  // Convert to Circuit JSON
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("corne-keyboard.kicad_pcb", kicadPcbContent)
  converter.runUntilFinished()

  const circuitJson = converter.getOutput()

  // Verify we got some output
  expect(circuitJson).toBeDefined()
  expect(circuitJson.length).toBeGreaterThan(0)

  // Write Circuit JSON to file for inspection
  const fs = await import("node:fs/promises")
  await fs.writeFile(
    "tests/pcb/corne-keyboard/__snapshots__/corne-keyboard-circuit-json.json",
    JSON.stringify(circuitJson, null, 2),
  )

  // Also export the circuit JSON as SVG for inspection
  const { convertCircuitJsonToPcbSvg } = await import("circuit-to-svg")
  const circuitJsonSvg = convertCircuitJsonToPcbSvg(circuitJson as any, {
    showCourtyards: true,
  })
  await fs.writeFile(
    "tests/pcb/corne-keyboard/__snapshots__/corne-keyboard-circuit-json.svg",
    circuitJsonSvg,
  )

  const board = circuitJson.find((element) => element.type === "pcb_board")
  if (!board?.width || !board.height) throw new Error("Missing board bounds")
  const center = applyToPoint(inverse(converter.ctx!.k2cMatPcb!), board.center)
  const width = board.width + 4
  const height = board.height + 4

  // Render the original KiCad source directly to SVG, in sheet coordinates,
  // so both views can show the same window of the board.
  const sourceSnapshot = await takeKicadSnapshot({
    kicadFileContent: kicadPcbContent,
    kicadFileType: "pcb",
    generatePng: false,
    pcbSnapshotBounds: "circuit-json",
  })
  const sourceSvg = Object.values(
    sourceSnapshot.generatedFileContent,
  )[0]!.toString()
  const importedSvg = convertCircuitJsonToPcbSvg(circuitJson as any, {
    width: 800,
    height: 600,
    viewport: {
      minX: board.center.x - width / 2,
      maxX: board.center.x + width / 2,
      minY: board.center.y - height / 2,
      maxY: board.center.y + height / 2,
    },
    showCourtyards: true,
  })

  const panel = (svg: string, x: number, viewBox: string) =>
    `<svg x="${x}" y="0" width="800" height="600" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">${svg
      .replace(/^[\s\S]*?<svg\b[^>]*>/, "")
      .replace(/<\/svg>\s*$/, "")
      .replace(/<title>[\s\S]*?<\/title>/, "")}</svg>`
  const sideBySideSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="600" viewBox="0 0 1600 600">
<rect width="100%" height="100%" fill="#000"/>
${panel(sourceSvg, 0, `${center.x - width / 2} ${center.y - height / 2} ${width} ${height}`)}
${panel(importedSvg, 800, "0 0 800 600")}
</svg>`
  await expect(sideBySideSvg).toMatchSvgSnapshot(import.meta.path)
}, 30_000)
