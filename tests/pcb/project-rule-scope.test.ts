import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("board floors and inherited net properties retain their individual sources", (): void => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "scope.kicad_pcb",
    `(kicad_pcb (version 20241229)
    (gr_rect (start 0 0) (end 14 8) (layer "Edge.Cuts") (width 0.05))
    (net 1 "/bus/A+") (net 2 GND)
    (segment (start 1 1) (end 3 1) (width 0.37) (layer "F.Cu") (net 1))
    (segment (start 1 4) (end 3 4) (width 0.39) (layer "F.Cu") (net 2)))`,
  )
  converter.addFile(
    "scope.kicad_pro",
    JSON.stringify({
      board: {
        design_settings: {
          rules: {
            min_track_width: 0.13,
            min_clearance: 0.17,
            min_via_diameter: 0.41,
            min_through_hole_diameter: 0.21,
            min_hole_to_hole: 0.26,
            min_copper_edge_clearance: 0.52,
          },
        },
      },
      net_settings: {
        meta: { version: 4 },
        classes: [
          { name: "Default", track_width: 0.24, clearance: 0.12 },
          { name: "Wide", priority: 1, track_width: 0.32, clearance: 0.22 },
          { name: "Isolated", priority: 0, clearance: 0.36 },
        ],
        netclass_assignments: { "/bus/A+": ["Wide"] },
        netclass_patterns: [{ pattern: "/bus/*", netclass: "Isolated" }],
      },
    }),
  )

  const output = converter.getOutput()
  const board = output.find((e) => e.type === "pcb_board")
  const nets = output.filter((e) => e.type === "source_net")
  const bus = nets.find((e) => e.name === "bus_A_P")
  expect(board).toMatchObject({
    min_trace_width: 0.13,
    default_nominal_trace_width: 0.24,
    min_via_pad_diameter: 0.41,
    min_via_hole_diameter: 0.21,
    min_via_hole_edge_to_via_hole_edge_clearance: 0.26,
    min_board_edge_clearance: 0.52,
    min_different_net_trace_edge_to_trace_edge_clearance: 0.17,
  })
  expect(bus).toMatchObject({ trace_width: 0.32, min_trace_clearance: 0.36 })
  expect(nets.find((e) => e.name === "GND")).toMatchObject({
    trace_width: 0.24,
    min_trace_clearance: 0.17,
  })
  expect(output.find((e) => e.type === "pcb_trace")?.route[0]).toMatchObject({
    width: 0.37,
  })
  const sources = converter.ctx?.designRuleSources
  expect(sources?.filter((s) => s.targetId === bus?.source_net_id)).toEqual([
    {
      file: "scope.kicad_pro",
      rule: "net_settings.classes[1].track_width",
      valueMm: 0.32,
      netClass: "Wide",
      kicadNetName: "/bus/A+",
      targetId: bus!.source_net_id,
      field: "trace_width",
    },
    {
      file: "scope.kicad_pro",
      rule: "net_settings.classes[2].clearance",
      valueMm: 0.36,
      netClass: "Isolated",
      kicadNetName: "/bus/A+",
      targetId: bus!.source_net_id,
      field: "min_trace_clearance",
    },
  ])
  expect(converter.getOutputString()).not.toContain("designRuleSources")
})
