import { expect, test } from "bun:test"
import { parseKicadSch } from "kicadts"
import { getSymbolRootSheetInstance } from "../lib/stages/schematic/utils/getSymbolRootSheetInstance"
import { getSymbolUnitSuffix } from "../lib/stages/schematic/utils/getSymbolUnitSuffix"

// The expected values are what KiCad 10.0.1 draws (kicad-cli sch export svg).

const schematicUuid = "aaaaaaaa-0000-4000-8000-000000000000"
const sheetOfAnotherProject =
  "/cccccccc-0000-4000-8000-000000000000/dddddddd-0000-4000-8000-000000000000"

// test:Quad has four units and test:Single has one. Every symbol lists its
// own instances, as KiCad 7 and later write them.
const schematic = parseKicadSch(`(kicad_sch
  (version 20260101)
  (uuid "${schematicUuid}")
  (lib_symbols
    (symbol "test:Quad"
      (symbol "Quad_1_1") (symbol "Quad_2_1") (symbol "Quad_3_1") (symbol "Quad_4_1")
    )
    (symbol "test:Single" (symbol "Single_0_1") (symbol "Single_1_1"))
  )
  (symbol (lib_id "test:Quad") (unit 2) (uuid "bbbbbbbb-0000-4000-8000-000000000001")
    (instances (project "p" (path "/${schematicUuid}" (reference "U1") (unit 2))))
  )
  (symbol (lib_id "test:Quad") (unit 2) (uuid "bbbbbbbb-0000-4000-8000-000000000002")
    (instances (project "p" (path "${sheetOfAnotherProject}" (reference "U1") (unit 2))))
  )
  (symbol (lib_id "test:Quad") (unit 2) (uuid "bbbbbbbb-0000-4000-8000-000000000003")
    (instances (project "p" (path "/${schematicUuid.toUpperCase()}" (reference "U1") (unit 2))))
  )
  (symbol (lib_id "test:Quad") (unit 2) (uuid "bbbbbbbb-0000-4000-8000-000000000004")
    (instances (project "p" (path "/${schematicUuid}" (reference "U1"))))
  )
)`)
const quadGate = schematic.libSymbols!.symbols[0]!
const singleGate = schematic.libSymbols!.symbols[1]!
const symbolOnRootSheet = schematic.symbols[0]!
const symbolOfAnotherSheet = schematic.symbols[1]!
const symbolWithUpperCaseSheetPath = schematic.symbols[2]!
const symbolWithoutInstanceUnit = schematic.symbols[3]!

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

test("a symbol without an instance on the sheet gets no unit", () => {
  expect(
    getSymbolUnitSuffix({
      librarySymbol: quadGate,
      sheetInstance: undefined,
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

test("a symbol has an instance on the root sheet of its schematic", () => {
  expect(getSymbolRootSheetInstance(schematic, symbolOnRootSheet)).toEqual({
    unit: 2,
  })
})

test("a symbol recorded on a sheet of another project has no instance", () => {
  expect(
    getSymbolRootSheetInstance(schematic, symbolOfAnotherSheet),
  ).toBeUndefined()
})

test("the uuids of a sheet path are compared without regard to case", () => {
  expect(
    getSymbolRootSheetInstance(schematic, symbolWithUpperCaseSheetPath),
  ).toEqual({ unit: 2 })
})

test("an instance without a unit has the first unit", () => {
  expect(
    getSymbolRootSheetInstance(schematic, symbolWithoutInstanceUnit),
  ).toEqual({ unit: 1 })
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
    getSymbolRootSheetInstance(kicad6Schematic, kicad6Schematic.symbols[0]!),
  ).toEqual({ unit: 2 })
})
