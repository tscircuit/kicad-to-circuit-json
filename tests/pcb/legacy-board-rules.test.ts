import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("legacy setup minima and literal class membership are not editor presets", (): void => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "old.kicad_pcb",
    `(kicad_pcb (version 20171130) (host pcbnew 5.1.9)
    (general (thickness 1.6) (tracks 2) (nets 3)) (page A4)
    (setup (last_trace_width 0.9) (user_trace_width 0.8)
      (trace_min 0.14) (trace_clearance 0.21) (via_size 0.7) (via_drill 0.38)
      (via_min_size 0.48) (via_min_drill 0.24) (uvia_min_size 0.2))
    (net 1 "/Supply (A)") (net 2 GND)
    ; (net_class Bogus "never" (trace_width 9))
    (net_class Default "default (net_class test)" (trace_width 0.28))
    (net_class "Power A" "supply" (trace_width 0.56) (clearance 0.35)
      (via_dia 0.8) (add_net "/Supply (A)"))
    (gr_line (start 0 0) (end 10 0) (layer Edge.Cuts) (width 0.1))
    (gr_line (start 10 0) (end 10 8) (layer Edge.Cuts) (width 0.1))
    (gr_line (start 10 8) (end 0 8) (layer Edge.Cuts) (width 0.1))
    (gr_line (start 0 8) (end 0 0) (layer Edge.Cuts) (width 0.1))
    (segment (start 1 2) (end 3 2) (width 0.25) (layer F.Cu) (net 1))
    (segment (start 1 4) (end 3 4) (width 0.25) (layer F.Cu) (net 2)))`,
  )
  const output = converter.getOutput()
  const board = output.find((e) => e.type === "pcb_board")
  const nets = output.filter((e) => e.type === "source_net")
  expect(board).toMatchObject({
    thickness: 1.6,
    min_trace_width: 0.14,
    default_nominal_trace_width: 0.28,
    min_via_pad_diameter: 0.48,
    min_via_hole_diameter: 0.24,
  })
  expect(
    board?.min_different_net_trace_edge_to_trace_edge_clearance,
  ).toBeUndefined()
  expect(nets.find((e) => e.name === "Supply_A")).toMatchObject({
    trace_width: 0.56,
    min_trace_clearance: 0.35,
  })
  expect(nets.find((e) => e.name === "GND")).toMatchObject({
    trace_width: 0.28,
    min_trace_clearance: 0.21,
  })
  expect(
    converter.ctx?.designRuleSources?.find(
      (s) => s.field === "min_trace_width",
    ),
  ).toMatchObject({
    file: "old.kicad_pcb",
    rule: "setup.trace_min",
    valueMm: 0.14,
  })
  expect(converter.getWarnings().join("\n")).toContain("uvia_min_size")
  expect(converter.getWarnings().join("\n")).toContain("via_dia")
})
