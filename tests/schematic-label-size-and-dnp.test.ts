import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { KicadToCircuitJsonConverter } from "../lib"

function convert(source: string) {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("test.kicad_sch", source)
  converter.runUntilFinished()
  return converter.getOutput()
}

// USB-interface excerpt from Carlos Sabogal's Arduino Uno (Type-C), revision 1:
// https://github.com/sabogalc/KiCad-Arduino-Boards/tree/0a25ca25953efb3fb045616e7c676a554ceaabc1/KiCad%20Projects/Uno/Arduino%20Uno
test("imports the Uno's seven U3 net labels at their native size and marks only R1 as DNP", () => {
  const source = readFileSync(
    new URL("./assets/arduino-uno-usb-detail.kicad_sch", import.meta.url),
    "utf8",
  )
  const circuit = convert(source)
  const labels = circuit
    .filter((el) => el.type === "schematic_net_label")
    .sort((a, b) => b.center.y - a.center.y)
  expect(labels.map((l) => l.text)).toEqual([
    "PB7",
    "PB6",
    "PB5",
    "PB4",
    "MISO2",
    "MOSI2",
    "SCK2",
  ])
  for (const [i, label] of labels.entries()) {
    // The native SVG plot uses a 1.6933 mm em for these 1.27 mm stroke glyphs.
    expect(label.font_size).toBeCloseTo(1.6933333333 / 15, 8)
    expect(label.anchor_position).toEqual(label.center)
    expect(label.center.x).toBeCloseTo((186.69 - 105) / 15, 8)
    expect(label.center.y).toBeCloseTo((148.5 - 100.33 - 2.54 * i) / 15, 8)
  }
  const components = circuit.filter((el) => el.type === "schematic_component")
  expect(components).toHaveLength(3)
  expect(
    components.filter((c) => c.do_not_place).map((c) => c.symbol_display_value),
  ).toEqual(["1M"])
})

test("uses the label's font height at any orientation and preserves an unspecified size", () => {
  const circuit = convert(`(kicad_sch
    (version 20231120) (generator "eeschema")
    (global_label "WIDE" (shape input) (at 10 20 90) (effects (font (size 2.54 3.81))))
    (global_label "DEFAULT" (shape input) (at 30 40 180)))`)
  const labels = circuit.filter((e) => e.type === "schematic_net_label")
  expect(labels[0]!.font_size).toBeCloseTo((2.54 * 4) / 3 / 15, 8)
  expect(labels[1]).not.toHaveProperty("font_size")
})
