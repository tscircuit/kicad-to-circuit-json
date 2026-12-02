import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import type { PcbSmtPad, PcbSolderPaste } from "circuit-json"
import { KicadFootprintToCircuitJsonConverter } from "../../../lib"

const converter = new KicadFootprintToCircuitJsonConverter()
converter.addFile(
  "Polygon_Pad_Paste.kicad_mod",
  readFileSync(
    new URL("./Polygon_Pad_Paste.kicad_mod", import.meta.url),
    "utf8",
  ),
)
converter.runUntilFinished()

const output = converter.getOutput()
const pads = output
  .filter((element): element is PcbSmtPad => element.type === "pcb_smtpad")
  .sort((a, b) => Number(a.port_hints?.[0]) - Number(b.port_hints?.[0]))
const paste = output.filter(
  (element): element is PcbSolderPaste => element.type === "pcb_solder_paste",
)
const pasteForPad = (pad: PcbSmtPad) =>
  paste.filter((opening) => opening.pcb_smtpad_id === pad.pcb_smtpad_id)

test("fixture has five copper pads and no paste on pads 4 and 5", () => {
  expect(pads.map((pad) => pad.shape)).toEqual([
    "rect",
    "polygon",
    "polygon",
    "polygon",
    "polygon",
  ])
  expect(pasteForPad(pads[3]!)).toHaveLength(0)
  expect(pasteForPad(pads[4]!)).toHaveLength(0)
})

test.failing("chamfered and custom pads keep their declared paste openings", () => {
  expect(pads.map((pad) => pasteForPad(pad).length)).toEqual([1, 1, 1, 0, 0])
  expect(paste).toHaveLength(3)
  for (const pad of pads.slice(1, 3)) {
    if (pad.shape !== "polygon") throw new Error("Expected polygon copper")
    const opening = pasteForPad(pad)[0]!
    expect(opening.shape).toBe("polygon")
    expect(opening.layer).toBe("top")
    if (opening.shape !== "polygon") throw new Error("Expected polygon paste")
    expect(opening.points).toEqual(pad.points)
  }
})

// Render actual converted geometry, with copper outlines behind the stencil.
// Normalize each pad to its copper bounds to avoid viewport/placement noise.
test("polygon pad stencil SVG snapshot", () => {
  const labels = [
    "1 Rect",
    "2 Chamfer",
    "3 Custom",
    "4 No paste",
    "5 No paste",
  ]
  const rectPoints = (x: number, y: number, width: number, height: number) => [
    { x: x - width / 2, y: y - height / 2 },
    { x: x + width / 2, y: y - height / 2 },
    { x: x + width / 2, y: y + height / 2 },
    { x: x - width / 2, y: y + height / 2 },
  ]
  const canonicalPoints = (points: string[]) =>
    [points, [...points].reverse()]
      .flatMap((ring) =>
        ring.map((_, i) => [...ring.slice(i), ...ring.slice(0, i)].join(" ")),
      )
      .sort()[0]

  const panels = pads.map((pad, i) => {
    if (pad.shape !== "rect" && pad.shape !== "polygon")
      throw new Error("Unexpected copper shape")
    const points =
      pad.shape === "polygon"
        ? pad.points
        : rectPoints(pad.x, pad.y, pad.width, pad.height)
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2
    const toSvg = (ring: { x: number; y: number }[]) =>
      canonicalPoints(
        ring.map(
          (p) =>
            `${Math.round(70 + (p.x - cx) * 60)},${Math.round(95 - (p.y - cy) * 60)}`,
        ),
      )
    const openings = pasteForPad(pad).map((opening) => {
      if (opening.shape !== "rect" && opening.shape !== "polygon")
        throw new Error("Unexpected stencil shape")
      const ring =
        opening.shape === "polygon"
          ? opening.points
          : rectPoints(opening.x, opening.y, opening.width, opening.height)
      return `<polygon points="${toSvg(ring)}" fill="#ddd"/>`
    })
    return `<g transform="translate(${i * 144},0)"><text x="70" y="24" text-anchor="middle">${labels[i]}</text><polygon points="${toSvg(points)}" fill="#712f29" stroke="#ff886b" stroke-width="2"/>${openings.join("")}<text x="70" y="164" text-anchor="middle">Paste: ${openings.length}</text></g>`
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="204" viewBox="0 0 720 204"><rect width="720" height="204" fill="#171b22"/><g fill="#eee" font-family="sans-serif" font-size="13">${panels.join("")}<text x="360" y="192" text-anchor="middle">Copper: red outline | F.Paste: gray fill</text></g></svg>`
  expect(svg).toBe(
    readFileSync(new URL("./polygon-pad-paste.snap.svg", import.meta.url), "utf8").trim(),
  )
})
