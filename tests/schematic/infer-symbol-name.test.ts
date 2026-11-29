import { expect, test } from "bun:test"
import { cju } from "@tscircuit/circuit-json-util"
import { KicadToCircuitJsonConverter } from "../../lib"
import { inferSymbolName } from "../../lib/stages/schematic/utils/inferSymbolName"

test("infers polarized capacitor symbols and avoids misclassifying multi-letter prefixes", () => {
  expect(
    inferSymbolName({
      libId: "Device:C_Polarized",
      reference: "C1",
      rotation: 0,
    }),
  ).toBe("capacitor_polarized_up")
  expect(
    inferSymbolName({
      libId: "Device:CP",
      reference: "C2",
      rotation: 90,
    }),
  ).toBe("capacitor_polarized_right")
  expect(
    inferSymbolName({
      libId: "Connector:Conn_01x04",
      reference: "CN1",
      rotation: 0,
    }),
  ).toBeUndefined()
  expect(
    inferSymbolName({
      libId: "Relay:Relay_SPDT",
      reference: "RLY1",
      rotation: 0,
    }),
  ).toBeUndefined()

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "polarized-and-connectors.kicad_sch",
    `(kicad_sch (version 20230121) (generator eeschema)
      (lib_symbols)
      (symbol (lib_id "Device:C_Polarized") (at 50 50 0) (unit 1)
        (uuid "00000000-0000-0000-0000-000000000001")
        (property "Reference" "C1" (at 50 48 0))
        (property "Value" "10uF" (at 50 52 0))
      )
      (symbol (lib_id "Device:CP") (at 70 50 90) (unit 1)
        (uuid "00000000-0000-0000-0000-000000000002")
        (property "Reference" "C2" (at 70 48 0))
        (property "Value" "47uF" (at 70 52 0))
      )
      (symbol (lib_id "Connector:Conn_01x04") (at 90 50 0) (unit 1)
        (uuid "00000000-0000-0000-0000-000000000003")
        (property "Reference" "CN1" (at 90 48 0))
        (property "Value" "Conn_01x04" (at 90 52 0))
      )
      (symbol (lib_id "Relay:Relay_SPDT") (at 110 50 0) (unit 1)
        (uuid "00000000-0000-0000-0000-000000000004")
        (property "Reference" "RLY1" (at 110 48 0))
        (property "Value" "SPDT" (at 110 52 0))
      )
    )`,
  )
  converter.runUntilFinished()

  const schematicComponents = cju(
    converter.getOutput(),
  ).schematic_component.list()
  expect(schematicComponents.map((component) => component.symbol_name)).toEqual(
    [
      "capacitor_polarized_up",
      "capacitor_polarized_right",
      undefined,
      undefined,
    ],
  )
})
