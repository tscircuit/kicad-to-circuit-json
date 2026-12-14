import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("pcb trace endpoints inside rotated oval and custom polygon plated holes attach to owning pcb ports", () => {
  const kicadPcb = `(kicad_pcb (version 20240108) (generator pcbnew)
  (general (thickness 1.6))
  (layers
    (0 "F.Cu" signal)
    (31 "B.Cu" signal)
    (44 "Edge.Cuts" user)
  )
  (net 0 "")
  (net 1 "SIG")

  (footprint "Custom:RotatedOvalAndPolygonTHT" (layer "F.Cu")
    (uuid "11111111-1111-4111-8111-111111111111")
    (at 10 10)
    (property "Reference" "J1" (at 0 -4 0) (layer "F.SilkS"))
    (pad "1" thru_hole oval (at 0 0 90) (size 1.2 3.0) (drill 0.8) (layers "*.Cu" "*.Mask") (net 1 "SIG"))
    (pad "2" thru_hole custom (at 10 0) (size 0.8 0.8) (drill 0.6) (layers "*.Cu" "*.Mask") (net 1 "SIG")
      (options (clearance outline) (anchor circle))
      (primitives
        (gr_poly (pts
          (xy -2.0 -0.8)
          (xy 2.0 -0.8)
          (xy 2.0 0.8)
          (xy -2.0 0.8)
        ) (width 0) (fill yes))
      )
    )
  )

  (segment (start 11.1 10) (end 18.5 10) (width 0.25) (layer "F.Cu") (net 1))
  (gr_rect (start 5 5) (end 30 20) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts"))
)`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", kicadPcb)
  converter.runUntilFinished()
  const circuitJson = converter.getOutput() as any[]

  const pcbPorts = circuitJson.filter((el) => el.type === "pcb_port")
  expect(pcbPorts).toHaveLength(2)

  const pcbTraces = circuitJson.filter((el) => el.type === "pcb_trace")
  expect(pcbTraces).toHaveLength(1)

  const trace = pcbTraces[0]!
  const portIds = new Set(
    trace.route.flatMap((pt: any) =>
      [pt.start_pcb_port_id, pt.end_pcb_port_id].filter(Boolean),
    ),
  )

  expect(portIds.has(pcbPorts[0]!.pcb_port_id)).toBe(true)
  expect(portIds.has(pcbPorts[1]!.pcb_port_id)).toBe(true)
})
