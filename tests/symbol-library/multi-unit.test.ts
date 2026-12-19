import { expect, test } from "bun:test"
import "bun-match-svg"
import { cju } from "@tscircuit/circuit-json-util"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import { KicadSymbolToCircuitJsonConverter } from "../../lib"

test("a symbol library draws each unit and body style separately with shared physical pins", async () => {
  const converter = new KicadSymbolToCircuitJsonConverter()
  const file = Bun.file(new URL("./dual-buffer.kicad_sym", import.meta.url))
  converter.addFile("dual-buffer.kicad_sym", await file.text())
  converter.runUntilFinished()

  const circuitJson = converter.getOutput()
  const db = cju(circuitJson)
  const packages = db.source_component.list()
  const components = db.schematic_component.list()

  expect(packages).toHaveLength(1)
  expect(db.source_port.list()).toHaveLength(5)
  expect(converter.getStats()).toEqual({ components: 1, pads: 5 })

  // KiCad 10's sym export svg produces unit1, unit1_demorgan, unit2 and
  // unit2_demorgan. EN (pin 5) is common to both units and both styles.
  expect(components).toHaveLength(4)

  const positions = db.schematic_port
    .list()
    .map(({ center }) => `${center.x},${center.y}`)

  expect(new Set(positions).size).toBe(12)

  const previews = components.map((component) => {
    expect(component.source_component_id).toBe(packages[0]?.source_component_id)

    const id = { schematic_component_id: component.schematic_component_id }
    const ports = db.schematic_port.list(id)
    const pins = ports.map((port) => {
      const source = db.source_port.get(port.source_port_id)
      expect(source?.pin_number).toBe(port.pin_number)

      return port.pin_number
    })

    const reference = db.schematic_text
      .list(id)
      .find((t) => t.text.startsWith("U"))

    return {
      reference: reference?.text,
      pins: pins.sort(),
      lines: db.schematic_line.list(id).length,
      box: component.size.width > 0,
    }
  })

  expect(previews).toEqual([
    { reference: "U?A", pins: [1, 2, 5], lines: 0, box: true },
    { reference: "U?A", pins: [1, 2, 5], lines: 3, box: false },
    { reference: "U?B", pins: [3, 4, 5], lines: 0, box: true },
    { reference: "U?B", pins: [3, 4, 5], lines: 3, box: false },
  ])

  const svg = convertCircuitJsonToSchematicSvg(circuitJson, {
    width: 1200,
    height: 300,
  })

  await expect(svg).toMatchSvgSnapshot(import.meta.path)
})
