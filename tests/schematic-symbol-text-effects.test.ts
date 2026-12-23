import { expect, test } from "bun:test"
import type { SchematicText } from "circuit-json"
import {
  KicadSymbolToCircuitJsonConverter,
  KicadToCircuitJsonConverter,
} from "../lib"

test("schematic symbol text preserves overlines, justify, color, hide, and instance orientation", () => {
  const kicadSch = `(kicad_sch (version 20231120) (generator "eeschema")
  (lib_symbols
    (symbol "Custom:Labelled"
      (symbol "Labelled_0_1"
        (rectangle (start -5.08 -5.08) (end 5.08 5.08)
          (stroke (width 0.254) (type default))
          (fill (type background))
        )
        (text "~{RESET}" (at -2.54 1.27 0)
          (effects
            (font (size 1.27 1.27) (color 0 128 255 1))
            (justify left top)
          )
        )
        (text "VERT" (at 2 0 900) (effects (font (size 1 1))))
        (text "HIDDEN_NOTE" (at 0 -1.27 0)
          (effects
            (font (size 1.27 1.27))
            (hide yes)
          )
        )
      )
      (symbol "Labelled_1_1"
        (pin input line (at -7.62 0 0) (length 2.54)
          (name "IN" (effects (font (size 1.27 1.27))))
          (number "1" (effects (font (size 1.27 1.27))))
        )
      )
    )
  )
  (symbol (lib_id "Custom:Labelled") (at 100 100 90) (unit 1)
    (in_bom yes) (on_board yes)
    (uuid "11111111-1111-1111-1111-111111111111")
    (property "Reference" "U1" (at 100 110 0) (effects (font (size 1.27 1.27)) (hide yes)))
    (property "Value" "Labelled" (at 100 90 0) (effects (font (size 1.27 1.27)) (hide yes)))
  )
)`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("test.kicad_sch", kicadSch)
  converter.runUntilFinished()

  const texts = converter
    .getOutput()
    .filter((el): el is SchematicText => el.type === "schematic_text")

  expect(texts.find((t) => t.text === "VERT")?.rotation).toBeCloseTo(0)
  expect(texts.find((t) => t.text === "HIDDEN_NOTE")).toBeUndefined()

  const resetText = texts.find((t) => t.text === "RESET")
  expect(resetText).toBeDefined()
  expect(resetText?.text_parts).toEqual([{ text: "RESET", is_overlined: true }])
  expect(resetText?.color).toBe("rgb(0, 128, 255)")
  expect(resetText?.rotation).toBe(-90)
  expect(resetText?.anchor).toBe("top_left")
})

test("symbol library converter preserves symbol text overlines, justify, color, and hide", () => {
  const kicadSym = `(kicad_symbol_lib (version 20231120) (generator "kicad_symbol_editor")
  (symbol "Labelled"
    (property "Reference" "U" (at 0 7.62 0) (effects (font (size 1.27 1.27))))
    (property "Value" "Labelled" (at 0 -7.62 0) (effects (font (size 1.27 1.27))))
    (symbol "Labelled_0_1"
      (text "A~{CS}B" (at 0 2.54 0)
        (effects
          (font (size 1.27 1.27) (color 20 40 60 1))
          (justify right bottom)
        )
      )
      (text "VERT" (at 2 0 900) (effects (font (size 1 1))))
      (text "SECRET" (at 0 -2.54 0)
        (effects
          (font (size 1.27 1.27))
          (hide yes)
        )
      )
    )
    (symbol "Labelled_1_1"
      (pin input line (at -5.08 0 0) (length 2.54)
        (name "IN" (effects (font (size 1.27 1.27))))
        (number "1" (effects (font (size 1.27 1.27))))
      )
    )
  )
)`

  const converter = new KicadSymbolToCircuitJsonConverter()
  converter.addFile("test.kicad_sym", kicadSym)
  converter.runUntilFinished()

  const texts = converter
    .getOutput()
    .filter((el): el is SchematicText => el.type === "schematic_text")

  expect(texts.find((t) => t.text === "VERT")?.rotation).toBeCloseTo(-90)
  expect(texts.find((t) => t.text === "SECRET")).toBeUndefined()

  const csText = texts.find((t) => t.text === "ACSB")
  expect(csText).toBeDefined()
  expect(csText?.text_parts).toEqual([
    { text: "A" },
    { text: "CS", is_overlined: true },
    { text: "B" },
  ])
  expect(csText?.anchor).toBe("bottom_right")
  expect(csText?.color).toBe("rgb(20, 40, 60)")
})
