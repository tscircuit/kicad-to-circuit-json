import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { KicadFootprintToCircuitJsonConverter } from "../lib"

const footprint = readFileSync(
  "tests/assets/reference-fields.kicad_mod",
  "utf8",
)

function convertFootprint(content = footprint) {
  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile("ReferenceFields.kicad_mod", content)
  const bindings = converter.getReferenceTextBindings()
  const texts = converter
    .getOutput()
    .filter(
      (element) =>
        element.type === "pcb_silkscreen_text" ||
        element.type === "pcb_fabrication_note_text" ||
        element.type === "pcb_copper_text",
    )
  return { bindings, texts }
}

test("parsed reference roles and variables retain instance bindings", () => {
  const { texts, bindings } = convertFootprint()
  expect(texts.map((text) => text.text)).toEqual([
    "REF**",
    "KEEP_LITERAL",
    "REF**",
    "REF**",
    "Ref: REF** / REF**",
  ])
  expect(bindings).toEqual({
    pcb_silkscreen_text_0: ["", ""],
    pcb_fabrication_note_text_0: ["", ""],
    pcb_fabrication_note_text_1: ["", ""],
    pcb_fabrication_note_text_2: ["Ref: ", " / ", ""],
  })
})

test("Reference properties bind by role while ordinary REF** text stays literal", () => {
  const { texts, bindings } = convertFootprint(
    footprint
      .replace('fp_text reference "REF**"', 'property "Reference" "IC99"')
      .replace("KEEP_LITERAL", "REF**"),
  )
  expect(texts.map((text) => text.text)).toEqual([
    "IC99",
    "REF**",
    "IC99",
    "IC99",
    "Ref: IC99 / IC99",
  ])
  expect(bindings.pcb_silkscreen_text_0).toEqual(["", ""])
  expect(bindings.pcb_silkscreen_text_1).toBeUndefined()
})

test("hidden reference fields produce no binding; back-side layers are preserved", () => {
  const { texts, bindings } = convertFootprint(
    footprint
      .replace('(layer "F.SilkS")', '(layer "B.SilkS") hide')
      .replaceAll("F.Fab", "B.Fab"),
  )
  expect(texts.map((text) => text.text)).toEqual([
    "KEEP_LITERAL",
    "REF**",
    "REF**",
    "Ref: REF** / REF**",
  ])
  expect(bindings.pcb_silkscreen_text_0).toBeUndefined()
  expect(texts.filter((text) => text.layer === "bottom")).toHaveLength(3)
})

test("variable values and escaped literal segments are never rebound", () => {
  const label = 'Ω "%R" \\ ` ${REFERENCE} ${VALUE} ${UNKNOWN}'
  const { bindings } = convertFootprint(
    footprint
      .replace('"Ref: %R / ${REFERENCE}"', JSON.stringify(label))
      .replace("(attr smd)", '(attr smd) (property "Value" "${REFERENCE}")'),
  )
  expect(bindings.pcb_fabrication_note_text_2).toEqual([
    'Ω "',
    '" \\ ` ',
    " ${REFERENCE} ${UNKNOWN}",
  ])
})

test("quoted reference-looking text is parsed as an ordinary literal", () => {
  const literal = 'Quoted "(fp_text reference REF**)"'
  const { texts, bindings } = convertFootprint(
    footprint.replace('"KEEP_LITERAL"', JSON.stringify(literal)),
  )
  expect(texts.map((text) => text.text)).toContain(literal)
  expect(bindings.pcb_silkscreen_text_1).toBeUndefined()
})

test("copper labels bind only the emitted reference text", () => {
  const { texts, bindings } = convertFootprint(
    footprint.replaceAll("F.SilkS", "F.Cu").replace("KEEP_LITERAL", "REF**"),
  )
  const copper = texts.filter((text) => text.type === "pcb_copper_text")
  expect(copper.map((text) => text.text)).toEqual(["REF**", "REF**"])
  expect(bindings[copper[0]!.pcb_copper_text_id]).toEqual(["", ""])
  expect(bindings[copper[1]!.pcb_copper_text_id]).toBeUndefined()
})

test("legacy %V expands in labels without rebinding the value", () => {
  const { texts, bindings } = convertFootprint(
    footprint
      .replace("(attr smd)", () => '(attr smd) (property "Value" "10k $& %R")')
      .replace("KEEP_LITERAL", "VAL:%V")
      .replace("Ref: %R / ${REFERENCE}", "%R = %V / ${VALUE}"),
  )
  const labels = texts.map((text) => text.text)
  expect(labels).toContain("VAL:10k $& %R")
  expect(labels).toContain("REF** = 10k $& %R / 10k $& %R")
  expect(bindings.pcb_silkscreen_text_1).toBeUndefined()
  expect(bindings.pcb_fabrication_note_text_2).toEqual([
    "",
    " = 10k $& %R / 10k $& %R",
  ])
})

test("percent units stay literal in both rendered text and reference bindings", () => {
  const { texts, bindings } = convertFootprint(
    footprint
      .replace("KEEP_LITERAL", "±1%RH / %VOL")
      .replace("Ref: %R / ${REFERENCE}", "%R: 50%RH"),
  )
  const labels = texts.map((text) => text.text)
  expect(labels).toContain("±1%RH / %VOL")
  expect(labels).toContain("REF**: 50%RH")
  expect(bindings.pcb_silkscreen_text_1).toBeUndefined()
  expect(bindings.pcb_fabrication_note_text_2).toEqual(["", ": 50%RH"])
})
