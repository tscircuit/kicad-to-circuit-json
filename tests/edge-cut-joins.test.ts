import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../lib"

test.failing("preserves short reversed edges, arc endpoints and nearby cutouts", () => {
  const importer = new KicadToCircuitJsonConverter()
  importer.addFile(
    "board.kicad_pcb",
    `(kicad_pcb (version 20240108) (generator "pcbnew")
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (gr_line (start 0 0) (end 3.998 0) (layer "Edge.Cuts"))
    (gr_line (start 3.999999 0) (end 3.998 0) (layer "Edge.Cuts"))
    (gr_arc (start 4 0) (mid 5 1) (end 4 2) (layer "Edge.Cuts"))
    (gr_line (start 4 2) (end 0 2) (layer "Edge.Cuts"))
    (gr_line (start 0 2) (end 0 0) (layer "Edge.Cuts"))
    (gr_rect (start 0.005 0.005) (end 1 1) (layer "Edge.Cuts")))`,
  )
  importer.runUntilFinished()
  const db = importer.getOutput()
  const points = db.find((e) => e.type === "pcb_board")!.outline!
  expect(points.slice(0, 4).map((p) => [Number(p.x.toFixed(6)), p.y])).toEqual([
    [-2.5, 1],
    [1.498, 1],
    [1.499999, 1],
    [1.5, 1],
  ])
  expect(points.length).toBeGreaterThan(10)
  expect(points.slice(-3)).toEqual([
    { x: 1.5, y: -1 },
    { x: -2.5, y: -1 },
    { x: -2.5, y: 1 },
  ])
  expect(db.filter((e) => e.type === "pcb_cutout")).toHaveLength(1)
})
