import { expect, test } from "bun:test"
import { parseKicadSch } from "kicadts"
import { getApplicableSymbolParts } from "../lib/stages/schematic/emitKicadSymbolGeometry"
import { getSymbolSheetInstance } from "../lib/stages/schematic/utils/getSymbolSheetInstance"
import { getSymbolUnitSuffix } from "../lib/stages/schematic/utils/getSymbolUnitSuffix"

// The expected values are what KiCad 10.0.1 draws: kicad-cli sch export svg,
// and the Schematic Editor for a symbol that has no instance on the root sheet
// of its file, where kicad-cli leaves the unit out.

const schematicUuid = "aaaaaaaa-0000-4000-8000-000000000000"
const projectRootSheetUuid = "cccccccc-0000-4000-8000-000000000000"
const firstSheetOfProject = `/${projectRootSheetUuid}/dddddddd-0000-4000-8000-000000000001`
const secondSheetOfProject = `/${projectRootSheetUuid}/dddddddd-0000-4000-8000-000000000002`

// test:Quad has four units and test:Single has one. Every symbol lists its
// own instances, as KiCad 7 and later write them. The Reference a symbol has
// itself, U9, and its own unit are ones that none of its instances has.
const schematic = parseKicadSch(`(kicad_sch
  (version 20260101)
  (uuid "${schematicUuid}")
  (lib_symbols
    (symbol "test:Quad"
      (symbol "Quad_1_1") (symbol "Quad_2_1") (symbol "Quad_3_1") (symbol "Quad_4_1")
    )
    (symbol "test:Single" (symbol "Single_0_1") (symbol "Single_1_1"))
  )
  (symbol (lib_id "test:Quad") (unit 1) (uuid "bbbbbbbb-0000-4000-8000-000000000001")
    (property "Reference" "U9")
    (instances (project "p" (path "/${schematicUuid}" (reference "U1") (unit 2))))
  )
  (symbol (lib_id "test:Quad") (unit 1) (uuid "bbbbbbbb-0000-4000-8000-000000000002")
    (property "Reference" "U9")
    (instances (project "p" (path "${firstSheetOfProject}" (reference "U2") (unit 3))))
  )
  (symbol (lib_id "test:Quad") (unit 1) (uuid "bbbbbbbb-0000-4000-8000-000000000003")
    (property "Reference" "U9")
    (instances (project "p"
      (path "${firstSheetOfProject}" (reference "U2") (unit 3))
      (path "${secondSheetOfProject}" (reference "U3") (unit 4))
    ))
  )
  (symbol (lib_id "test:Quad") (unit 1) (uuid "bbbbbbbb-0000-4000-8000-000000000004")
    (property "Reference" "U9")
    (instances (project "p"
      (path "${firstSheetOfProject}" (reference "U2") (unit 3))
      (path "/${schematicUuid}" (reference "U1") (unit 2))
    ))
  )
  (symbol (lib_id "test:Quad") (unit 1) (uuid "bbbbbbbb-0000-4000-8000-000000000005")
    (property "Reference" "U9")
  )
  (symbol (lib_id "test:Quad") (unit 1) (uuid "bbbbbbbb-0000-4000-8000-000000000006")
    (property "Reference" "U9")
    (instances (project "p" (path "/${schematicUuid.toUpperCase()}" (reference "U1") (unit 2))))
  )
  (symbol (lib_id "test:Quad") (unit 2) (uuid "bbbbbbbb-0000-4000-8000-000000000007")
    (property "Reference" "U9")
    (instances (project "p" (path "/${schematicUuid}" (reference "U1"))))
  )
)`)
const quadGate = schematic.libSymbols!.symbols[0]!
const singleGate = schematic.libSymbols!.symbols[1]!
const symbolOnRootSheet = schematic.symbols[0]!
const symbolOfSubSheet = schematic.symbols[1]!
const symbolOfSheetUsedTwice = schematic.symbols[2]!
const symbolWithRootSheetInstanceSecond = schematic.symbols[3]!
const symbolWithoutInstances = schematic.symbols[4]!
const symbolWithUpperCaseSheetPath = schematic.symbols[5]!
const symbolWithoutInstanceUnit = schematic.symbols[6]!

test("the unit of a multi-unit symbol is written as a letter", () => {
  expect(
    getSymbolUnitSuffix({
      librarySymbol: quadGate,
      sheetInstance: { unit: 4 },
      kicadProject: undefined,
    }),
  ).toBe("D")
})

test("the unit after Z is AA", () => {
  expect(
    getSymbolUnitSuffix({
      librarySymbol: quadGate,
      sheetInstance: { unit: 27 },
      kicadProject: undefined,
    }),
  ).toBe("AA")
})

test("a symbol with one unit gets no unit", () => {
  expect(
    getSymbolUnitSuffix({
      librarySymbol: singleGate,
      sheetInstance: { unit: 1 },
      kicadProject: undefined,
    }),
  ).toBe("")
})

test("a unit below 1 is not written", () => {
  expect(
    getSymbolUnitSuffix({
      librarySymbol: quadGate,
      sheetInstance: { unit: 0 },
      kicadProject: undefined,
    }),
  ).toBe("")
})

test("the project can number the units and put a separator before them", () => {
  expect(
    getSymbolUnitSuffix({
      librarySymbol: quadGate,
      sheetInstance: { unit: 4 },
      kicadProject: {
        schematic: {
          subpart_first_id: "1".charCodeAt(0),
          subpart_id_separator: ".".charCodeAt(0),
        },
      },
    }),
  ).toBe(".4")
})

test("a project setting outside KiCad's range is replaced by the default", () => {
  expect(
    getSymbolUnitSuffix({
      librarySymbol: quadGate,
      sheetInstance: { unit: 4 },
      kicadProject: {
        schematic: { subpart_first_id: 0, subpart_id_separator: 200 },
      },
    }),
  ).toBe("D")
})

test("a symbol on the root sheet is drawn from its instance on that sheet", () => {
  expect(getSymbolSheetInstance(schematic, symbolOnRootSheet)).toEqual({
    reference: "U1",
    unit: 2,
  })
})

test("a symbol of a sub-sheet is drawn from its instance in the project", () => {
  expect(getSymbolSheetInstance(schematic, symbolOfSubSheet)).toEqual({
    reference: "U2",
    unit: 3,
  })
})

test("a symbol of a sheet that is used twice is drawn from its first instance", () => {
  expect(getSymbolSheetInstance(schematic, symbolOfSheetUsedTwice)).toEqual({
    reference: "U2",
    unit: 3,
  })
})

test("the instance on the root sheet comes before the first instance", () => {
  expect(
    getSymbolSheetInstance(schematic, symbolWithRootSheetInstanceSecond),
  ).toEqual({ reference: "U1", unit: 2 })
})

test("a symbol without instances is drawn from its own Reference and unit", () => {
  expect(getSymbolSheetInstance(schematic, symbolWithoutInstances)).toEqual({
    reference: "U9",
    unit: 1,
  })
})

test("a symbol is drawn with the body of the unit of its instance", () => {
  const drawnParts = getApplicableSymbolParts({
    librarySymbol: quadGate,
    instance: symbolOnRootSheet,
    unit: 2,
  })

  expect(drawnParts.map((symbolPart) => symbolPart.libraryId)).toEqual([
    "test:Quad",
    "Quad_2_1",
  ])
})

test("the uuids of a sheet path are compared without regard to case", () => {
  expect(
    getSymbolSheetInstance(schematic, symbolWithUpperCaseSheetPath),
  ).toEqual({ reference: "U1", unit: 2 })
})

test("an instance without a unit has the first unit", () => {
  expect(getSymbolSheetInstance(schematic, symbolWithoutInstanceUnit)).toEqual({
    reference: "U1",
    unit: 1,
  })
})

test("a KiCad 6 schematic lists the instances of its symbols itself", () => {
  const symbolUuid = "bbbbbbbb-0000-4000-8000-000000000001"
  const kicad6Schematic = parseKicadSch(`(kicad_sch
  (version 20211123)
  (uuid "${schematicUuid}")
  (symbol (lib_id "test:Quad") (unit 2) (uuid "${symbolUuid}"))
  (symbol_instances
    (path "/${symbolUuid}" (reference "U1") (unit 2) (value "") (footprint ""))
  )
)`)

  expect(
    getSymbolSheetInstance(kicad6Schematic, kicad6Schematic.symbols[0]!),
  ).toEqual({ reference: "U1", unit: 2 })
})
