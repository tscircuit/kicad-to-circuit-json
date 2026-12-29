import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../../lib"

test("ambiguous legacy rules fail instead of silently selecting a weaker rule", (): void => {
  const duplicate = new KicadToCircuitJsonConverter()
  duplicate.addFile(
    "old.kicad_pcb",
    `(kicad_pcb
    (setup (via_min_drill 0.35) (via_min_drill 0.1)))`,
  )
  expect(() => duplicate.getOutput()).toThrow("duplicate setup.via_min_drill")

  const conflicting = new KicadToCircuitJsonConverter()
  conflicting.addFile(
    "mixed.kicad_pcb",
    `(kicad_pcb
    (net_class Default "old" (clearance 0.42)))`,
  )
  conflicting.addFile(
    "mixed.kicad_pro",
    JSON.stringify({
      net_settings: { classes: [{ name: "Default", clearance: 0.15 }] },
    }),
  )
  expect(() => conflicting.getOutput()).toThrow("Ambiguous net classes")
})
