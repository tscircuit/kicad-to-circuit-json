import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../lib"

test("numbered contacts without references retain their explicit nets", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "board.kicad_pcb",
    `(kicad_pcb (version 20240108) (generator pcbnew)
      (general (thickness 1.6))
      (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
      (net 0 "") (net 1 "ALERT") (net 2 "RETURN")
      (gr_rect (start 0 0) (end 20 20) (layer "Edge.Cuts") (width 0.05))
      (footprint "Contact" (layer "F.Cu") (at 5 5)
        (uuid "00000000-0000-4000-8000-000000000001")
        (property "Reference" "" (at 0 0) (layer "F.Cu"))
        (pad "1" smd circle (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "ALERT"))
        (pad "2" smd circle (at 2 0) (size 1 1) (layers "F.Cu") (net 0 "")))
      (footprint "Mount" (layer "F.Cu") (at 10 10)
        (uuid "00000000-0000-4000-8000-000000000002")
        (pad "1" thru_hole circle (at 0 0) (size 3 3) (drill 2)
          (layers "*.Cu" "*.Mask") (net 2 "RETURN"))))`,
  )
  converter.runUntilFinished()
  const db = converter.getOutput()
  const ports = db.filter((e) => e.type === "pcb_port")
  expect(ports).toHaveLength(2)
  for (const [type, name] of [
    ["pcb_smtpad", "ALERT"],
    ["pcb_plated_hole", "RETURN"],
  ] as const) {
    const pad = db.find((e) => e.type === type && e.pcb_port_id)
    if (!pad || pad.type !== type) throw new Error("Missing connected pad")
    const port = ports.find((p) => p.pcb_port_id === pad.pcb_port_id)!
    const net = db.find((e) => e.type === "source_net" && e.name === name)
    if (net?.type !== "source_net") throw new Error("Missing net")
    expect(db).toContainEqual(
      expect.objectContaining({
        type: "source_trace",
        connected_source_net_ids: [net.source_net_id],
        connected_source_port_ids: [port.source_port_id],
      }),
    )
  }
})
