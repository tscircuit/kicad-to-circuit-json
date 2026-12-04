import { expect, test } from "bun:test"
import { cju } from "@tscircuit/circuit-json-util"
import { parseKicadSch } from "kicadts"
import {
  CollectSchematicAnnotationsStage,
  InitializeSchematicContextStage,
  KicadToCircuitJsonConverter,
} from "../lib"
import type { SheetPropertyWithOptionalHidden } from "../lib/stages/schematic/utils/isSheetPropertyHidden"

function getImportedSheetTexts(schContent: string): string[] {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("sheet-visibility.kicad_sch", schContent)
  converter.runUntilFinished()
  return cju(converter.getOutput())
    .schematic_text.list()
    .map((item) => item.text)
}

test("keeps sheet properties with (hide no) visible while omitting (hide yes), (hide), and bare hide", () => {
  const texts = getImportedSheetTexts(`(kicad_sch
    (version 20250610)
    (generator "eeschema")
    (sheet
      (at 10 10)
      (size 25.4 15.24)
      (property "Sheetname" "Power" (at 10 9 0) (hide no)
        (effects (font (size 1.27 1.27)))
      )
      (property "Sheetfile" "power.kicad_sch" (at 10 26 0) (hide no)
        (effects (font (size 1.27 1.27)))
      )
      (property "HiddenYes" "secret-yes" (at 10 28 0) (hide yes)
        (effects (font (size 1.27 1.27)))
      )
      (property "HiddenParen" "secret-paren" (at 10 30 0) (hide)
        (effects (font (size 1.27 1.27)))
      )
      (property "HiddenAtom" "secret-atom" (at 10 32 0) hide
        (effects (font (size 1.27 1.27)))
      )
      (property "VisibleNote" "Rev 1.2" (at 10 34 0)
        (effects (font (size 1.27 1.27)))
      )
      (property "hide" "hide" (at 10 36 0)
        (effects (font (size 1.27 1.27)))
      )
    )
  )`)

  expect(texts).toEqual(["Power", "File: power.kicad_sch", "Rev 1.2", "hide"])
})

test("continues hiding KiCad 7-9 sheet properties with (effects ... (hide yes)) and bare hide in effects", () => {
  const texts = getImportedSheetTexts(`(kicad_sch
    (version 20231120)
    (generator "eeschema")
    (sheet
      (at 10 10)
      (size 25.4 12.7)
      (property "Sheetname" "Audio" (at 10 9 0)
        (effects (font (size 1.27 1.27)))
      )
      (property "Sheetfile" "audio.kicad_sch" (at 10 24 0)
        (effects (font (size 1.27 1.27)) (hide yes))
      )
      (property "LegacyHidden" "legacy-secret" (at 10 26 0)
        (effects (font (size 1.27 1.27)) hide)
      )
      (property "LegacyEmptyParenHide" "legacy-paren-secret" (at 10 27 0)
        (effects (font (size 1.27 1.27)) (hide))
      )
      (property "LegacyVisible" "legacy-shown" (at 10 28 0)
        (effects (font (size 1.27 1.27)) (hide no))
      )
    )
  )`)

  expect(texts).toEqual(["Audio", "legacy-shown"])
})

test("handles escaped quotes, parentheses inside strings, and multiple sheets with independent Sheetfile visibility", () => {
  const texts = getImportedSheetTexts(`(kicad_sch
    (version 20250610)
    (generator "eeschema")
    ; comment mentioning (sheet (property "Fake" "Fake" (hide yes)))
    (sheet
      (at 10 10)
      (size 25.4 12.7)
      (uuid "11111111-1111-4111-8111-111111111111")
      (property "Sheetname" "USB \\"Host\\"" (at 10 9 0)
        (effects (font (size 1.27 1.27)))
      )
      (property "Sheetfile" "usb_host.kicad_sch" (at 10 24 0)
        (hide yes)
        (effects (font (size 1.27 1.27)))
      )
      (property "Comment" "Keep \\"(hide yes)\\" literal\\\\" (at 10 26 0)
        (effects (font (size 1.27 1.27)))
      )
      (property "HiddenQuote" "Hidden \\"quoted\\" field\\\\" (at 10 28 0)
        (hide yes)
        (effects (font (size 1.27 1.27)))
      )
    )
    (sheet
      (at 50 10)
      (size 25.4 12.7)
      (uuid "22222222-2222-4222-8222-222222222222")
      (property "Sheetname" "Ethernet" (at 50 9 0)
        (effects (font (size 1.27 1.27)))
      )
      (property "Sheetfile" "ethernet.kicad_sch" (at 50 24 0)
        (effects (font (size 1.27 1.27)))
      )
    )
  )`)

  expect(texts).toEqual([
    'USB "Host"',
    'Keep "(hide yes)" literal\\',
    "Ethernet",
    "File: ethernet.kicad_sch",
  ])
})

test("honors pre-populated hidden: true on SheetProperty when running schematic stages directly", () => {
  const kicadSch = parseKicadSch(`(kicad_sch
    (version 20250610)
    (generator "eeschema")
    (sheet
      (at 10 10)
      (size 25.4 12.7)
      (property "Sheetname" "HDMI" (at 10 9 0)
        (effects (font (size 1.27 1.27)))
      )
      (property "Sheetfile" "hdmi.kicad_sch" (at 10 24 0)
        (effects (font (size 1.27 1.27)))
      )
    )
  )`)

  const sheetNameProperty: SheetPropertyWithOptionalHidden =
    kicadSch.sheets[0]!.properties[0]!
  sheetNameProperty.hidden = false
  const sheetFileProperty: SheetPropertyWithOptionalHidden =
    kicadSch.sheets[0]!.properties[1]!
  sheetFileProperty.hidden = true

  const ctx = {
    db: cju([]),
    kicadSch,
    warnings: [],
    stats: {},
  }
  new InitializeSchematicContextStage(ctx).runUntilFinished()
  new CollectSchematicAnnotationsStage(ctx).runUntilFinished()

  const texts = ctx.db.schematic_text.list().map((item) => item.text)
  expect(texts).toEqual(["HDMI"])
})
