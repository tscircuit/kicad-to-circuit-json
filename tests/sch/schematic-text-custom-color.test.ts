import { expect, test } from "bun:test"
import { parseKicadSch } from "kicadts"
import { KicadToCircuitJsonConverter } from "../../lib"

test("standalone schematic text preserves custom font colors and keeps default theme color otherwise", () => {
  const schContent = `(kicad_sch
  (version 20231120)
  (generator "eeschema")
  (uuid "00000000-0000-0000-0000-000000000001")
  (paper "A4")
  (text "RED"
    (exclude_from_sim no)
    (at 105 148.5 0)
    (effects
      (font
        (size 1.27 1.27)
        (color 255 0 0 1)
      )
    )
    (uuid "00000000-0000-0000-0000-000000000002")
  )
  (text "TRANSLUCENT"
    (exclude_from_sim no)
    (at 115 148.5 0)
    (effects
      (font
        (face "Arial")
        (size 1.27 1.27)
        (color 0 128 255 0.5)
      )
    )
    (uuid "00000000-0000-0000-0000-000000000003")
  )
  (text "DEFAULT"
    (exclude_from_sim no)
    (at 125 148.5 0)
    (effects
      (font
        (size 1.27 1.27)
      )
    )
    (uuid "00000000-0000-0000-0000-000000000004")
  )
)`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("main.kicad_sch", schContent)
  converter.runUntilFinished()
  const circuitJson = converter.getOutput()

  expect(parseKicadSch(schContent).texts).toHaveLength(3)

  const texts = circuitJson.filter((e) => e.type === "schematic_text")
  const byText = new Map(texts.map((t) => [t.text, t.color]))

  expect(byText.get("RED")).toBe("rgb(255, 0, 0)")
  expect(byText.get("TRANSLUCENT")).toBe("rgba(0, 128, 255, 0.5)")
  expect(byText.get("DEFAULT")).toBe("rgb(0, 0, 132)")
})
