import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../lib"

test.failing("retain coincident segment endpoints and merge only shared wire joints", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "board.kicad_pcb",
    `(kicad_pcb (version 20240108) (generator "pcbnew")
    (general (thickness 1.6))
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (net 0 "") (net 1 "GND")
    (gr_rect (start 0 0) (end 10 10) (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))
    (segment (start 2 3) (end 2 3) (width 0.4) (layer "B.Cu") (net 1))
    (segment (start 4 3) (end 5 3) (width 0.2) (layer "B.Cu") (net 1))
    (segment (start 5 3) (end 6 3) (width 0.3) (layer "B.Cu") (net 1)))`,
  )
  converter.runUntilFinished()
  const db = converter.getOutput()
  const traces = db.filter((e) => e.type === "pcb_trace")
  expect(traces).toHaveLength(2)
  const dot = traces.find((t) => t.route.length === 2)!
  expect(dot.route[0]).toMatchObject({
    route_type: "wire",
    x: -3,
    y: 2,
    width: 0.4,
    layer: "bottom",
  })
  expect(dot.route[1]).toEqual(dot.route[0])
  const net = db.find((e) => e.type === "source_net")
  expect(net).toMatchObject({ name: "GND" })
  const source = db.find(
    (e) =>
      e.type === "source_trace" && e.source_trace_id === dot.source_trace_id,
  )
  expect(source).toMatchObject({
    connected_source_net_ids: [net?.source_net_id],
  })
  expect(traces.find((t) => t !== dot)?.route).toMatchObject([
    { width: 0.2 },
    { width: 0.3 },
    { width: 0.3 },
  ])
})
