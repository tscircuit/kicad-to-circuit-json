import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../lib"

function convert(block: string) {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "board.kicad_pcb",
    `(kicad_pcb (version 20240108) (generator "pcbnew")
    (general (thickness 1.6))
    ${block}
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (gr_rect (start 0 0) (end 10 10) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))
    (gr_text "\${TITLE} / \${REVISION} / \${OTHER}" (at 3 3) (layer "F.Cu")
      (effects (font (size 1 1) (thickness 0.15))))
    (footprint "Mark" (layer "F.Cu") (at 5 5 90)
      (property "Reference" "G1" (at 0 3) (layer "F.SilkS"))
      (fp_text user "\${REFERENCE} / \${REVISION}" (at 1 1 0) (layer "B.Cu")
        (effects (font (size 1 1) (thickness 0.15))))
      (fp_line (start 0 0) (end 2 0) (stroke (width 0.2) (type solid)) (layer "F.Cu"))
      (fp_circle (center 2 0) (end 2.5 0) (stroke (width 0.2) (type solid)) (fill no) (layer "F.Cu"))
      (fp_circle (center 0 0) (end 1 0) (stroke (width 0) (type solid)) (fill yes) (layer "B.Cu"))
      (fp_line (start 0 0) (end 2 0) (stroke (width 0.2) (type solid)) (layer "F.Mask"))))`,
  )
  converter.runUntilFinished()
  return converter.getOutput()
}

test.failing("board variables use only available title block fields", () => {
  const label = (block: string) =>
    convert(block)
      .filter((e) => e.type === "pcb_copper_text")
      .find((e) => e.layer === "top")?.text
  const footprintText = convert('(title_block (rev "R2"))')
    .filter((e) => e.type === "pcb_copper_text")
    .find((e) => e.layer === "bottom")
  expect(footprintText?.text).toBe("G1 / R2")
  expect(label('(title_block (title "A $& B") (rev "R2"))')).toBe(
    "A $& B / R2 / ${OTHER}",
  )
  expect(label('(title_block (rev "R1"))')).toBe("${TITLE} / R1 / ${OTHER}")
  expect(label("")).toBe("${TITLE} / ${REVISION} / ${OTHER}")
})

test.failing("rotated copper stroke, hollow ring and solid disk exclude mask graphics", () => {
  const pads = convert("").filter((e) => e.type === "pcb_smtpad")
  expect(pads).toHaveLength(4)
  const [line, ...rings] = pads.filter((p) => p.layer === "top")
  if (line?.shape !== "polygon") throw Error("Missing line")
  expect(Math.max(...line.points.map((p) => p.y))).toBeCloseTo(2.1)
  expect(Math.min(...line.points.map((p) => p.y))).toBeCloseTo(-0.1)
  expect(rings).toHaveLength(2)
  for (const ring of rings) {
    if (ring.shape !== "polygon") throw Error("Missing half-ring")
    const radii = ring.points.map((p) => Math.hypot(p.x, p.y - 2))
    expect(Math.min(...radii)).toBeCloseTo(0.4)
    expect(Math.max(...radii)).toBeCloseTo(0.6)
    expect(ring.port_hints).toEqual([])
  }
  expect(pads.filter((p) => p.layer === "bottom")).toHaveLength(1)
})
