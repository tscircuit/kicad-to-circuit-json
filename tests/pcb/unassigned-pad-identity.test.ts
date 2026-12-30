import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("a KiCad 10 net named none does not absorb an unassigned contact", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "contacts.kicad_pcb",
    `(kicad_pcb (version 20260206) (generator pcbnew)
      (layers (0 "F.Cu" signal) (2 "B.Cu" signal))
      (footprint "Test:Contacts" (layer "F.Cu") (at 0 0)
        (uuid "12151b3f-c5b5-4668-abfa-752f486c6157")
        (property "Reference" "J1" (at 0 0 0) (layer "F.SilkS"))
        (pad "1" smd circle (at 0 0) (size 1 1) (layers "F.Cu") (net "none"))
        (pad "1" smd circle (at 2 0) (size 1 1) (layers "F.Cu"))
        (pad "2" smd rect (at 4 0) (size 1 1) (layers "F.Paste"))
      ))`,
  )
  const cj = converter.getOutput()
  const ports = cj.filter((e) => e.type === "pcb_port")
  const sourcePorts = cj.filter((e) => e.type === "source_port")
  const traces = cj.filter((e) => e.type === "source_trace")
  expect(ports).toHaveLength(2)
  expect(sourcePorts).toHaveLength(2)
  expect(new Set(ports.map((p) => p.source_port_id))).toEqual(
    new Set(sourcePorts.map((p) => p.source_port_id)),
  )
  expect(traces).toHaveLength(1)
  expect(traces[0]).toMatchObject({
    display_name: "none",
    connected_source_port_ids: [ports.find((p) => p.x === 0)!.source_port_id],
  })
  expect(traces[0]!.connected_source_port_ids).not.toContain(
    ports.find((p) => p.x === 2)!.source_port_id,
  )
})
