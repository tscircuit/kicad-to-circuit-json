import { expect, test } from "bun:test"
import { getFullConnectivityMapFromCircuitJson } from "circuit-json-to-connectivity-map"
import { KicadToCircuitJsonConverter } from "../../lib"

// S is split across two nets. S_net_1 is a real, unrelated pin number.
const board = `(kicad_pcb (version 20240108) (generator pcbnew)
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal))
  (net 1 "A") (net 2 "B")
  (footprint "Test:Split" (layer "F.Cu") (at 0 0)
    (uuid "481abdcc-a368-45f2-981d-d158ef7a748e")
    (property "Reference" "J1" (at 0 0 0) (layer "F.SilkS"))
    (pad "S" smd circle (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "A"))
    (pad "S" smd circle (at 0 4) (size 1 1) (layers "F.Cu") (net 2 "B"))
    (pad "2" thru_hole rect (at 6 0) (size 2 1.5) (drill 0.8)
      (layers "*.Cu" "*.Mask") (net 1 "A"))
    (pad "S_net_1" thru_hole rect (at 6 4) (size 2 1.5) (drill 0.8)
      (layers "*.Cu" "*.Mask") (net 2 "B"))
    (pad "S" smd circle (at 0 -4) (size 1 1) (layers "F.Cu") (net 1 "A"))
  )`

const copper = `
  (segment (start 0 0) (end 3 0) (width 0.25) (layer "F.Cu") (net 1))
  (via (at 3 0) (size 0.7) (drill 0.3) (layers "F.Cu" "B.Cu") (net 1))
  (segment (start 3 0) (end 6 0) (width 0.25) (layer "B.Cu") (net 1))`

test("pad identity and net membership are independent of routed copper", () => {
  for (const routes of ["", copper]) {
    const converter = new KicadToCircuitJsonConverter()
    converter.addFile("split.kicad_pcb", `${board}${routes})`)
    const cj = converter.getOutput()
    const pads = cj.filter((e) => e.type === "pcb_smtpad")
    const holes = cj.filter((e) => e.type === "pcb_plated_hole")
    const ports = cj.filter((e) => e.type === "pcb_port")
    const traces = cj.filter((e) => e.type === "source_trace")
    const nets = cj.filter((e) => e.type === "source_net")
    const map = getFullConnectivityMapFromCircuitJson(cj)

    expect(new Set(pads.map((p) => p.pcb_smtpad_id)).size).toBe(3)
    expect(new Set(holes.map((h) => h.pcb_plated_hole_id)).size).toBe(2)
    expect(new Set(ports.map((p) => p.pcb_port_id)).size).toBe(5)
    expect(cj.filter((e) => e.type === "source_port")).toHaveLength(4)
    expect(nets).toHaveLength(2)
    expect(traces).toHaveLength(2)
    for (const [name, y] of [
      ["A", 0],
      ["B", -4],
    ] as const) {
      const pad = pads.find((p) => "y" in p && p.y === y)!
      const hole = holes.find((h) => h.y === y)!
      expect(pad).toMatchObject({
        shape: "circle",
        x: 0,
        radius: 0.5,
        layer: "top",
      })
      expect(hole).toMatchObject({
        shape: "circular_hole_with_rect_pad",
        x: 6,
        rect_pad_width: 2,
        rect_pad_height: 1.5,
        hole_diameter: 0.8,
        layers: ["top", "bottom"],
      })
      const net = nets.find((n) => n.name === name)!
      const trace = traces.find((t) => t.display_name === name)!
      expect(trace.connected_source_net_ids).toEqual([net.source_net_id])
      expect(trace.connected_source_port_ids).toHaveLength(2)
      for (const port of ports) {
        const belongs = port.y === y || (name === "A" && port.y === 4)
        expect(
          trace.connected_source_port_ids.includes(port.source_port_id),
        ).toBe(belongs)
        expect(map.areIdsConnected(pad.pcb_smtpad_id, port.pcb_port_id)).toBe(
          belongs,
        )
      }
      expect(
        map.areIdsConnected(hole.pcb_plated_hole_id, net.source_net_id),
      ).toBe(true)
    }

    const tracks = cj.filter((e) => e.type === "pcb_trace")
    const vias = cj.filter((e) => e.type === "pcb_via")
    expect(tracks).toHaveLength(routes ? 1 : 0)
    expect(vias).toHaveLength(routes ? 1 : 0)
    if (!routes) continue
    const a = traces.find((t) => t.display_name === "A")!
    const start = ports.find((p) => p.x === 0 && p.y === 0)!
    const end = ports.find((p) => p.x === 6 && p.y === 0)!
    expect(vias[0]).toMatchObject({
      x: 3,
      y: 0,
      outer_diameter: 0.7,
      hole_diameter: 0.3,
      source_net_id: a.connected_source_net_ids[0],
    })
    expect(tracks[0]!.source_trace_id).toBe(a.source_trace_id)
    expect(tracks[0]!.route).toMatchObject([
      {
        route_type: "wire",
        x: 0,
        y: 0,
        layer: "top",
        width: 0.25,
        start_pcb_port_id: start.pcb_port_id,
      },
      { route_type: "wire", x: 3, y: 0, layer: "top", width: 0.25 },
      { route_type: "via", x: 3, y: 0, from_layer: "top", to_layer: "bottom" },
      { route_type: "wire", x: 3, y: 0, layer: "bottom", width: 0.25 },
      {
        route_type: "wire",
        x: 6,
        y: 0,
        layer: "bottom",
        width: 0.25,
        end_pcb_port_id: end.pcb_port_id,
      },
    ])
  }
})
