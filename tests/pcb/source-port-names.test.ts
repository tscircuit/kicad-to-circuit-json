import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { KicadToCircuitJsonConverter } from "../../lib"
import { sanitizeCircuitJsonNetName } from "../../lib/stages/pcb/CollectNetsStage"

function convertPcb(path: string) {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(path.split("/").pop()!, readFileSync(path, "utf-8"))
  converter.runUntilFinished()
  return converter.getOutput() as any[]
}

test("pcb net names are sanitized for circuit-json source nets", () => {
  expect(sanitizeCircuitJsonNetName("Net-(D5-A)", "Net_1")).toBe("Net_D5_A")
  expect(sanitizeCircuitJsonNetName("VCC+", "Net_2")).toBe("VCC_P")
  expect(sanitizeCircuitJsonNetName("+5V", "Net_3")).toBe("P5V")
  expect(sanitizeCircuitJsonNetName("1V8", "Net_4")).toBe("net_1V8")
})

test("pcb source ports use local numeric pad aliases", () => {
  const circuitJson = convertPcb(
    "tests/repros/repro01-joule-thief/joule-thief.kicad_pcb",
  )
  const sourceComponents = circuitJson.filter(
    (element) => element.type === "source_component",
  )
  const sourcePorts = circuitJson.filter(
    (element) => element.type === "source_port",
  )
  const sourceNets = circuitJson.filter(
    (element) => element.type === "source_net",
  )
  const sourceTraces = circuitJson.filter(
    (element) => element.type === "source_trace",
  )
  const pcbTraces = circuitJson.filter(
    (element) => element.type === "pcb_trace",
  )

  const u3 = sourceComponents.find((component) => component.name === "U3")
  expect(u3).toBeDefined()

  const u3Pin11 = sourcePorts.find(
    (port) =>
      port.source_component_id === u3.source_component_id &&
      port.pin_number === 11,
  )
  expect(u3Pin11).toBeDefined()
  expect(u3Pin11.name).toBe("pin11")

  for (const port of sourcePorts) {
    const component = sourceComponents.find(
      (sourceComponent) =>
        sourceComponent.source_component_id === port.source_component_id,
    )
    expect(component).toBeDefined()
    expect(port.name.startsWith(`${component.name}.`)).toBe(false)
  }

  const sourcePortIds = new Set(
    sourcePorts.map((port) => port.source_port_id).filter(Boolean),
  )
  const sourceNetIds = new Set(
    sourceNets.map((net) => net.source_net_id).filter(Boolean),
  )
  expect(sourceNets.length).toBeGreaterThan(0)
  const sourceTraceNetIds = new Set<string>()
  for (const sourceTrace of sourceTraces) {
    expect(sourceTrace.connected_source_net_ids.length).toBe(1)
    const sourceNetId = sourceTrace.connected_source_net_ids[0]
    expect(sourceNetIds.has(sourceNetId)).toBe(true)
    expect(sourceTraceNetIds.has(sourceNetId)).toBe(false)
    sourceTraceNetIds.add(sourceNetId)

    for (const sourcePortId of sourceTrace.connected_source_port_ids ?? []) {
      expect(sourcePortIds.has(sourcePortId)).toBe(true)
    }
  }

  const sourceTraceIds = new Set(
    sourceTraces.map((trace) => trace.source_trace_id).filter(Boolean),
  )
  for (const pcbTrace of pcbTraces.filter((trace) => trace.source_trace_id)) {
    expect(sourceTraceIds.has(pcbTrace.source_trace_id)).toBe(true)
  }
})

test("pcb source ports preserve nonnumeric pad names as local aliases", () => {
  const circuitJson = convertPcb(
    "tests/assets/corne-keyboard/corne-keyboard.kicad_pcb",
  )
  const sourceComponents = circuitJson.filter(
    (element) => element.type === "source_component",
  )
  const sourcePorts = circuitJson.filter(
    (element) => element.type === "source_port",
  )

  const j2 = sourceComponents.find((component) => component.name === "J2")
  expect(j2).toBeDefined()

  const j2R = sourcePorts.find(
    (port) =>
      port.source_component_id === j2.source_component_id &&
      port.pin_number === "R",
  )
  expect(j2R).toBeDefined()
  expect(j2R.name).toBe("R")
})

test("duplicate pad labels on different nets use distinct source ports", () => {
  const circuitJson = convertPcb(
    "tests/assets/dual-camera-to-gmsl-serializer-csi-adapter.kicad_pcb",
  )
  const sourceComponents = circuitJson.filter(
    (element) => element.type === "source_component",
  )
  const sourcePorts = circuitJson.filter(
    (element) => element.type === "source_port",
  )
  const sourceTraces = circuitJson.filter(
    (element) => element.type === "source_trace",
  )

  for (const refdes of ["J4", "J5"]) {
    const component = sourceComponents.find(
      (sourceComponent) => sourceComponent.name === refdes,
    )
    expect(component).toBeDefined()

    const mpPorts = sourcePorts.filter(
      (sourcePort) =>
        sourcePort.source_component_id === component.source_component_id &&
        sourcePort.pin_number === "MP",
    )
    expect(mpPorts).toHaveLength(2)
    expect(new Set(mpPorts.map((port) => port.source_port_id)).size).toBe(2)

    const connectedSourceTraceIds = new Set(
      mpPorts.map((port) => {
        const sourceTrace = sourceTraces.find((trace) =>
          trace.connected_source_port_ids.includes(port.source_port_id),
        )
        expect(sourceTrace).toBeDefined()
        return sourceTrace.source_trace_id
      }),
    )
    expect(connectedSourceTraceIds.size).toBe(2)
  }
})

test("unassigned copper pads retain their source ports without creating nets", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "pads.kicad_pcb",
    `(kicad_pcb (version 20240108) (generator pcbnew)
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
    (net 0 "")
    (footprint "Example:Jack" (layer "F.Cu")
      (uuid "11111111-1111-4111-8111-111111111111")
      (at 12 12)
      (property "Reference" "J1" (at 0 0) (layer "F.SilkS"))
      (pad "MP" smd rect (at 0 0) (size 1 1) (layers "F.Cu"))
      (pad "MP" smd rect (at 2 0) (size 1 1) (layers "F.Cu"))
      (pad "A8" smd rect (at 4 0) (size 1 1) (layers "F.Cu") (net 0 ""))
      (pad "P" smd rect (at 6 0) (size 1 1) (layers "F.Paste"))))`,
  )
  converter.runUntilFinished()
  const db = converter.getOutput()
  const pcbPorts = db.filter((e) => e.type === "pcb_port")
  const sourcePorts = db.filter((e) => e.type === "source_port")
  expect(pcbPorts).toHaveLength(3)
  expect(sourcePorts.map((p) => p.name).sort()).toEqual(["A8", "MP"])
  for (const port of pcbPorts) {
    expect(
      sourcePorts.some((p) => p.source_port_id === port.source_port_id),
    ).toBe(true)
  }
  expect(
    db.filter((e) => e.type === "source_trace" || e.type === "source_net"),
  ).toHaveLength(0)
})
