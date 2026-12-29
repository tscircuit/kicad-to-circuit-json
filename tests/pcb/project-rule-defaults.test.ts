import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("a PCB without rules gets no dimensions from presets or routed copper", (): void => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "bare.kicad_pcb",
    `(kicad_pcb
    (setup (last_trace_width 0.17) (via_size 0.64) (via_drill 0.31))
    (gr_rect (start 0 0) (end 10 10) (layer "Edge.Cuts") (width 0.05))
    (net 1 CLK)
    (segment (start 2 3) (end 8 3) (width 0.33) (layer "F.Cu") (net 1)))`,
  )

  const output = converter.getOutput()
  const board = output.find((e) => e.type === "pcb_board")
  const net = output.find((e) => e.type === "source_net")
  expect(board).toBeDefined()
  expect(net).toBeDefined()
  expect(board?.min_trace_width).toBeUndefined()
  expect(board?.default_nominal_trace_width).toBeUndefined()
  expect(board?.min_via_hole_diameter).toBeUndefined()
  expect(board?.min_via_pad_diameter).toBeUndefined()
  expect(net?.trace_width).toBeUndefined()
  expect(net?.min_trace_clearance).toBeUndefined()
  expect(converter.getWarnings()).toEqual([])
  expect(converter.ctx?.designRuleSources).toEqual([])
})
