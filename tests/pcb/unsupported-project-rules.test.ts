import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("invalid, custom and unrepresentable dimensions are reported, never inferred", (): void => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "limits.kicad_pcb",
    `(kicad_pcb
    (setup (trace_min 0.23) (last_trace_width 0.54))
    (gr_rect (start 0 0) (end 10 10) (layer "Edge.Cuts") (width 0.05))
    (net 1 SCL)
    (segment (start 2 3) (end 8 3) (width 0.33) (layer "F.Cu") (net 1)))`,
  )
  converter.addFile(
    "limits.kicad_pro",
    JSON.stringify({
      board: {
        design_settings: {
          rules: {
            min_track_width: 0.12,
            min_clearance: 0,
            min_via_diameter: "0.5mm",
            min_hole_clearance: null,
            min_copper_edge_clearance: -0.01,
            min_via_annular_width: 0.14,
            min_microvia_diameter: 0.2,
            min_future_gap: 0.19,
          },
        },
      },
      net_settings: {
        classes: [
          {
            name: "Default",
            track_width: 0.18,
            via_diameter: 0.65,
            diff_pair_gap: 0.3,
          },
        ],
      },
    }),
  )
  converter.addFile(
    "limits.kicad_dru",
    `(version 1) (rule "park" (constraint clearance (min 1mm)))`,
  )
  converter.addFile("limits.pro", "[pcbnew]\nViaMinDrill=250\n")
  const output = converter.getOutput()
  const board = output.find((e) => e.type === "pcb_board")
  expect(board?.min_trace_width).toBe(0.23)
  expect(board?.default_nominal_trace_width).toBeUndefined()
  expect(board?.min_via_pad_diameter).toBeUndefined()
  expect(board?.min_via_hole_diameter).toBeUndefined()
  expect(board?.min_board_edge_clearance).toBeUndefined()
  expect(board?.min_trace_to_pad_edge_clearance).toBeUndefined()
  expect(
    output.find((e) => e.type === "source_net")?.trace_width,
  ).toBeUndefined()
  const warnings = converter.getWarnings().join("\n")
  for (const key of [
    "limits.kicad_dru",
    "limits.pro",
    "min_via_diameter",
    "min_hole_clearance",
    "min_copper_edge_clearance",
    "min_via_annular_width",
    "min_microvia_diameter",
    "min_future_gap",
    "via_diameter",
    "diff_pair_gap",
    "below minimum",
  ]) {
    expect(warnings).toContain(key)
  }
})
