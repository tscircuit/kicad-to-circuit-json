import { expect, test } from "bun:test"
import { KicadSymbolToCircuitJsonConverter } from "../../lib"
import { inferSourceComponentFtype } from "../../lib/stages/symbol-library/infer-source-component-ftype"

const diodeSymbol = (name: string, reference: string) => `
  (symbol "${name}"
    (pin_names (offset 1.016) (hide yes))
    (exclude_from_sim no)
    (in_bom yes)
    (on_board yes)
    (property "Reference" "${reference}" (at 0 2.54 0) (effects (font (size 1.27 1.27))))
    (property "Value" "${name}" (at 0 -2.54 0) (effects (font (size 1.27 1.27))))
    (property "Footprint" "" (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))
    (property "Datasheet" "~" (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))
    (property "Description" "Diode" (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))
    (symbol "${name}_0_1"
      (polyline (pts (xy -1.27 1.27) (xy -1.27 -1.27)) (stroke (width 0.254) (type default)) (fill (type none)))
    )
    (symbol "${name}_1_1"
      (pin passive line (at -3.81 0 0) (length 2.54) (name "K" (effects (font (size 1.27 1.27)))) (number "1" (effects (font (size 1.27 1.27)))))
      (pin passive line (at 3.81 0 180) (length 2.54) (name "A" (effects (font (size 1.27 1.27)))) (number "2" (effects (font (size 1.27 1.27)))))
    )
  )`

test("filled diode symbols are imported as diodes, not LEDs", () => {
  const converter = new KicadSymbolToCircuitJsonConverter()
  converter.addFile(
    "Diodes.kicad_sym",
    `(kicad_symbol_lib
      (version 20231120)
      (generator "kicad_symbol_editor")
      ${diodeSymbol("D_Filled", "D")}
      ${diodeSymbol("D_Zener_Filled", "D")}
      ${diodeSymbol("D_Schottky_Filled", "D")}
      ${diodeSymbol("LED", "D")}
      ${diodeSymbol("LED_Small", "D")}
    )`,
  )
  converter.runUntilFinished()

  const ftypes = Object.fromEntries(
    converter
      .getOutput()
      .filter((element: any) => element.type === "source_component")
      .map((element: any) => [element.name, element.ftype]),
  )

  expect(ftypes).toEqual({
    D_Filled: "simple_diode",
    D_Zener_Filled: "simple_diode",
    D_Schottky_Filled: "simple_diode",
    LED: "simple_led",
    LED_Small: "simple_led",
  })

  // Schematic imports pass the lib_id, with the library name in front
  expect(
    inferSourceComponentFtype({ name: "Device:D_Filled", reference: "D1" }),
  ).toBe("simple_diode")
  expect(
    inferSourceComponentFtype({
      name: "Driver_LED:TLC5947DAP",
      reference: "U1",
    }),
  ).toBe("simple_chip")
  expect(
    inferSourceComponentFtype({ name: "Device:LED_RGB", reference: "D2" }),
  ).toBe("simple_led")
  expect(
    inferSourceComponentFtype({ name: "LED:WS2812B", reference: "D3" }),
  ).toBe("simple_led")
})
