import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { KicadToCircuitJsonConverter } from "../../lib"

test("stitches outer-to-inner-to-outer trace through multi-layer through-vias", () => {
  const kicadPcb = `(kicad_pcb
    (version 20241229)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (1 "In1.Cu" signal)
      (2 "In2.Cu" signal)
      (31 "B.Cu" signal)
      (44 "Edge.Cuts" user)
    )
    (net 0 "")
    (net 1 "SIG")
    (gr_rect (start 0 0) (end 40 20) (stroke (width 0.1) (type solid)) (fill none) (layer "Edge.Cuts"))
    (footprint "Test:Pad" (layer "F.Cu")
      (at 10 10)
      (uuid "11111111-1111-4111-8111-111111111111")
      (property "Reference" "J1" (at 0 0) (layer "F.SilkS"))
      (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "SIG"))
    )
    (footprint "Test:Pad" (layer "B.Cu")
      (at 30 10)
      (uuid "22222222-2222-4222-8222-222222222222")
      (property "Reference" "J2" (at 0 0) (layer "B.SilkS"))
      (pad "1" smd rect (at 0 0) (size 1 1) (layers "B.Cu") (net 1 "SIG"))
    )
    (segment (start 10 10) (end 15 10) (width 0.2) (layer "F.Cu") (net 1))
    (via (at 15 10) (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") (net 1))
    (segment (start 15 10) (end 25 10) (width 0.2) (layer "In2.Cu") (net 1))
    (via (at 25 10) (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") (net 1))
    (segment (start 25 10) (end 30 10) (width 0.2) (layer "B.Cu") (net 1))
  )`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("multi-layer-via.kicad_pcb", kicadPcb)
  converter.runUntilFinished()

  const output = converter.getOutput() as any[]
  const pcbTraces = output.filter((el) => el.type === "pcb_trace")
  const pcbPorts = output.filter((el) => el.type === "pcb_port")
  const j1Port = pcbPorts.find((p) => p.layers?.includes("top"))
  const j2Port = pcbPorts.find((p) => p.layers?.includes("bottom"))

  expect(j1Port).toBeDefined()
  expect(j2Port).toBeDefined()
  expect(pcbTraces).toHaveLength(1)

  const route = pcbTraces[0].route
  const firstWire = route[0]
  const lastWire = route[route.length - 1]
  const routeVias = route.filter((p: any) => p.route_type === "via")

  expect(firstWire.start_pcb_port_id).toBe(j1Port.pcb_port_id)
  expect(lastWire.end_pcb_port_id).toBe(j2Port.pcb_port_id)
  expect(routeVias).toHaveLength(2)
  expect(routeVias.map((v: any) => [v.from_layer, v.to_layer].sort())).toEqual([
    ["inner2", "top"],
    ["bottom", "inner2"],
  ])
})

test("stitches inner-to-inner via transitions and honors blind via layer spans", () => {
  const kicadPcb = `(kicad_pcb
    (version 20241229)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (1 "In1.Cu" signal)
      (2 "In2.Cu" signal)
      (31 "B.Cu" signal)
      (44 "Edge.Cuts" user)
    )
    (net 0 "")
    (net 1 "INNER_PAIR")
    (net 2 "BLIND_CHECK")
    (gr_rect (start 0 0) (end 40 30) (stroke (width 0.1) (type solid)) (fill none) (layer "Edge.Cuts"))
    (segment (start 5 5) (end 15 5) (width 0.2) (layer "In1.Cu") (net 1))
    (via (at 15 5) (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") (net 1))
    (segment (start 15 5) (end 25 5) (width 0.2) (layer "In2.Cu") (net 1))

    (segment (start 5 15) (end 15 15) (width 0.2) (layer "F.Cu") (net 2))
    (via (at 15 15) (size 0.5) (drill 0.25) (layers "F.Cu" "In1.Cu") (net 2))
    (segment (start 15 15) (end 25 15) (width 0.2) (layer "In2.Cu") (net 2))
  )`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("inner-and-blind-vias.kicad_pcb", kicadPcb)
  converter.runUntilFinished()

  const output = converter.getOutput() as any[]
  const sourceTraces = output.filter((el) => el.type === "source_trace")
  const innerPairSource = sourceTraces.find(
    (st) => st.display_name === "INNER_PAIR",
  )
  const blindCheckSource = sourceTraces.find(
    (st) => st.display_name === "BLIND_CHECK",
  )

  const innerPairTraces = output.filter(
    (el) =>
      el.type === "pcb_trace" &&
      el.source_trace_id === innerPairSource.source_trace_id,
  )
  expect(innerPairTraces).toHaveLength(1)
  expect(
    innerPairTraces[0].route.find((p: any) => p.route_type === "via"),
  ).toMatchObject({
    route_type: "via",
    from_layer: "inner1",
    to_layer: "inner2",
  })

  // A blind F.Cu->In1.Cu via must NOT stitch to an In2.Cu segment at the same XY
  const blindCheckTraces = output.filter(
    (el) =>
      el.type === "pcb_trace" &&
      el.source_trace_id === blindCheckSource.source_trace_id,
  )
  expect(blindCheckTraces).toHaveLength(2)
})

test("stitches real 6-layer DDR5 testbed inner-layer via routes (DQ3)", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "ddr5-testbed.kicad_pcb",
    readFileSync("tests/assets/ddr5-testbed.kicad_pcb", "utf8"),
  )
  converter.runUntilFinished()

  const output = converter.getOutput() as any[]
  const dq3Source = output.find(
    (el) => el.type === "source_trace" && el.display_name === "DQ3",
  )
  expect(dq3Source).toBeDefined()

  const dq3Traces = output.filter(
    (el) =>
      el.type === "pcb_trace" &&
      el.source_trace_id === dq3Source.source_trace_id,
  )
  expect(dq3Traces).toHaveLength(1)

  const dq3Route = dq3Traces[0].route
  const vias = dq3Route.filter((p: any) => p.route_type === "via")
  expect(vias).toHaveLength(2)
  expect(dq3Route[0].start_pcb_port_id).toBeDefined()
  expect(dq3Route[dq3Route.length - 1].end_pcb_port_id).toBeDefined()
  expect(
    dq3Route.some((p: any) => p.route_type === "wire" && p.layer === "inner2"),
  ).toBe(true)
})
