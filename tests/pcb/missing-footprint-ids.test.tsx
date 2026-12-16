import { expect, test } from "bun:test"
import "bun-match-svg"
import { KicadToCircuitJsonConverter } from "../../lib"
import { renderCircuitJsonPcbToSvg } from "../fixtures/render-circuit-json-pcb-to-svg"
import { takeKicadSnapshot } from "../fixtures/take-kicad-snapshot"

// KiCad accepts both footprints without a uuid or legacy tstamp.
const board = `(kicad_pcb (version 20260206) (generator "pcbnew")
  (general (thickness 1.6))
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (25 "Edge.Cuts" user))
  (gr_rect (start 20 20) (end 36 30) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts"))
  (footprint "Test:Socket" (layer "F.Cu") (at 23 25)
    (property "Reference" "J1" (at 0 0) (layer "F.SilkS") (hide yes))
    (pad "1" thru_hole oval (at 0 -2) (size 2 3) (drill oval 0.9 1.8) (layers "*.Cu" "*.Mask") (net "SENSE"))
    (pad "2" smd trapezoid (at 0 2) (size 2 2) (layers "F.Cu") (net "RETURN")))
  (footprint "Test:Contact" (layer "F.Cu") (at 33 25)
    (property "Reference" "J2" (at 0 0) (layer "F.SilkS") (hide yes))
    (pad "1" smd rect (at 0 -2) (size 2 2) (layers "F.Cu") (net "SENSE"))
    (pad "2" smd custom (at 0 2) (size 2 2) (layers "F.Cu") (net "RETURN")
      (options (clearance outline) (anchor rect))
      (primitives (gr_poly (pts (xy 0 -1) (xy 2 0) (xy 0 1)) (width 0) (fill yes)))))
  (segment (start 23 23) (end 33 23) (width 0.4) (layer "F.Cu") (net "SENSE"))
  (arc (start 23 27) (mid 28 29) (end 33 27) (width 0.4) (layer "F.Cu") (net "RETURN")))`

test("footprints without IDs retain their copper and named connections", async () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("contacts.kicad_pcb", board)
  converter.runUntilFinished()
  const circuitJson = converter.getOutput()
  // Keep the native panel stable across KiCad patch versions. Use BUN_UPDATE_SNAPSHOTS=1 to
  // regenerate the pair. Always redraw the importer output under test.
  const hash = Bun.SHA256.hash(board, "hex")
  const snapshot = Bun.file(
    import.meta.dir + "/__snapshots__/missing-footprint-ids.snap.svg",
  )
  let reference: string
  if (process.env.BUN_UPDATE_SNAPSHOTS || !(await snapshot.exists())) {
    const source = await takeKicadSnapshot({
      kicadFileContent: board,
      kicadFileType: "pcb",
      generatePng: false,
    })
    const native = source.generatedFileContent["temp_file.svg"]!.toString()
    const viewBox = native.match(/viewBox="([^"]+)"/)?.[1]
    if (!viewBox) throw Error("Missing KiCad viewBox")
    reference = `<svg data-board="${hash}" y="48" width="560" height="350" viewBox="${viewBox}">${native.slice(native.indexOf("<g "))}`
  } else {
    const panel = (await snapshot.text()).match(
      /<svg data-board="[^"]+"[\s\S]*?<\/svg>\n/,
    )?.[0]
    if (!panel?.includes(hash))
      throw Error("Refresh the KiCad reference with BUN_UPDATE_SNAPSHOTS=1")
    reference = panel
  }
  const rendered = renderCircuitJsonPcbToSvg({ circuitJson, width: 560 })
  await expect(`<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="398">
    <rect width="100%" height="100%" fill="#101820"/>
    <g fill="white" font-family="sans-serif" font-size="22" text-anchor="middle">
      <text x="280" y="32">KiCad</text><text x="840" y="32">tscircuit</text>
    </g>
    <rect y="48" width="1120" height="350" fill="black"/>
    ${reference}
    <g transform="translate(560 48)">${rendered.slice(rendered.indexOf("<svg"))}</g>
  </svg>`).toMatchSvgSnapshot(import.meta.path)
  expect(circuitJson.filter((e) => e.type === "pcb_component")).toHaveLength(2)
  const traces = circuitJson.filter((e) => e.type === "source_trace")
  expect(traces.map((t) => t.connected_source_port_ids.length)).toEqual([2, 2])
  expect(new Set(traces.flatMap((t) => t.connected_source_port_ids)).size).toBe(
    4,
  )
})
