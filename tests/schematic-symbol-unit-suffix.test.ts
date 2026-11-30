import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../lib"

// Every expected text in this file is what KiCad 10.0.1 draws for the same
// schematic and project (kicad-cli sch export svg).

const schematicUuid = "00000000-0000-4000-8000-ffffffffffff"
const sheetOfAnotherProject =
  "/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222"

// The file format of KiCad 6. KiCad 7 and later write 20221002 or higher.
const kicad6Version = 20211123

type UnitNotation = {
  subpart_first_id?: unknown
  subpart_id_separator?: unknown
}

/**
 * Where the schematic records that a symbol is on its root sheet, which is
 * what makes KiCad draw the unit:
 * - "in the symbol": the (instances ...) of the symbol, as KiCad 7 and later
 *   write it.
 * - "in the schematic": the (symbol_instances ...) at the end of a root
 *   schematic, as KiCad 6 wrote it.
 * - the "for another sheet" variants: the symbol is recorded on a sheet of
 *   another project, as in a sub-sheet taken out of its project.
 */
type Annotation =
  | "in the symbol"
  | "in the symbol, for another sheet"
  | "in the schematic"
  | "in the schematic, for another sheet"
  | "nowhere"

function getSymbolUuid(symbolIndex: number): string {
  return `00000000-0000-4000-8000-${String(symbolIndex).padStart(12, "0")}`
}

/**
 * A schematic that places the library symbol test:Gate once per entry of
 * `placedSymbols`, from left to right. `subSymbols` are the
 * <unit>_<bodyStyle> endings of the library symbol's sub-symbols,
 * `instancesInSymbol` is the (instances ...) of a placed symbol and
 * `instancesInSchematic` the (symbol_instances ...) of the schematic.
 */
function createSchematic({
  subSymbols,
  placedSymbols,
  version = 20260101,
  instancesInSchematic = "",
}: {
  subSymbols: string[]
  placedSymbols: Array<{
    unit: number
    reference: string
    instancesInSymbol: string
  }>
  version?: number
  instancesInSchematic?: string
}): string {
  return `(kicad_sch
  (version ${version})
  (generator "eeschema")
  (uuid "${schematicUuid}")
  (paper "A4")
  (lib_symbols
    (symbol "test:Gate"
      (property "Reference" "U" (at 0 0 0) (effects (font (size 1.27 1.27))))${subSymbols
        .map(
          (subSymbol) => `
      (symbol "Gate_${subSymbol}"
        (rectangle (start -1.27 1.27) (end 1.27 -1.27)
          (stroke (width 0) (type default))
          (fill (type none))
        )
      )`,
        )
        .join("")}
    )
  )${placedSymbols
    .map(
      ({ unit, reference, instancesInSymbol }, symbolIndex) => `
  (symbol
    (lib_id "test:Gate")
    (at ${20 + symbolIndex * 10} 20 0)
    (unit ${unit})
    (uuid "${getSymbolUuid(symbolIndex)}")
    (property "Reference" "${reference}" (at ${20 + symbolIndex * 10} 17 0)
      (effects (font (size 1.27 1.27)))
    )${instancesInSymbol}
  )`,
    )
    .join("")}${instancesInSchematic}
)`
}

/** Imports a schematic and returns its texts from left to right. */
function importSchematicTexts(
  schematic: string,
  project?: { schematic?: UnitNotation },
): string[] {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("units.kicad_sch", schematic)
  if (project) {
    converter.addFile("units.kicad_pro", JSON.stringify(project))
  }
  converter.runUntilFinished()

  return converter
    .getOutput()
    .filter((element) => element.type === "schematic_text")
    .sort((textA, textB) => textA.position.x - textB.position.x)
    .map((schematicText) => schematicText.text)
}

/** The (instances ...) of a placed symbol. */
function createInstancesInSymbol({
  annotation,
  reference,
  unit,
}: {
  annotation: Annotation
  reference: string
  unit: number
}): string {
  let sheetPath: string
  if (annotation === "in the symbol") {
    sheetPath = `/${schematicUuid}`
  } else if (annotation === "in the symbol, for another sheet") {
    sheetPath = sheetOfAnotherProject
  } else {
    return ""
  }

  return `
    (instances
      (project "units"
        (path "${sheetPath}" (reference "${reference}") (unit ${unit}))
      )
    )`
}

/** The (symbol_instances ...) of a root schematic. */
function createInstancesInSchematic({
  annotation,
  reference,
  placedUnits,
}: {
  annotation: Annotation
  reference: string
  placedUnits: number[]
}): string {
  let sheetPath: string
  if (annotation === "in the schematic") {
    sheetPath = ""
  } else if (annotation === "in the schematic, for another sheet") {
    sheetPath = sheetOfAnotherProject
  } else {
    return ""
  }

  return `
  (symbol_instances${placedUnits
    .map(
      (unit, symbolIndex) => `
    (path "${sheetPath}/${getSymbolUuid(symbolIndex)}"
      (reference "${reference}") (unit ${unit}) (value "") (footprint "")
    )`,
    )
    .join("")}
  )`
}

/**
 * Imports a schematic that places one library symbol once per unit in
 * `placedUnits`, and returns the Reference texts in that order. `project` is
 * the content of the project file, if there is one.
 */
function importReferenceTexts({
  subSymbols,
  placedUnits,
  reference = "U1",
  project,
  version,
  annotation = "in the symbol",
}: {
  subSymbols: string[]
  placedUnits: number[]
  reference?: string
  project?: { schematic?: UnitNotation }
  version?: number
  annotation?: Annotation
}): string[] {
  return importSchematicTexts(
    createSchematic({
      subSymbols,
      placedSymbols: placedUnits.map((unit) => ({
        unit,
        reference,
        instancesInSymbol: createInstancesInSymbol({
          annotation,
          reference,
          unit,
        }),
      })),
      version,
      instancesInSchematic: createInstancesInSchematic({
        annotation,
        reference,
        placedUnits,
      }),
    }),
    project,
  )
}

const numberedSubSymbols = (unitCount: number): string[] =>
  Array.from({ length: unitCount }, (_, unitIndex) => `${unitIndex + 1}_1`)

test("a Reference gets its unit only when the library symbol has more than one unit", () => {
  const kicadCases: Array<{
    subSymbols: string[]
    placedUnits: number[]
    reference?: string
    referenceTexts: string[]
  }> = [
    {
      subSymbols: ["1_1", "2_1", "3_1", "4_1"],
      placedUnits: [1, 2, 3, 4],
      referenceTexts: ["U1A", "U1B", "U1C", "U1D"],
    },
    // Sub-symbol 0 is drawn for every unit and is not a unit itself.
    { subSymbols: ["0_1", "1_1"], placedUnits: [1], referenceTexts: ["U1"] },
    { subSymbols: ["0_1"], placedUnits: [1], referenceTexts: ["U1"] },
    {
      subSymbols: ["0_0", "1_0", "2_0"],
      placedUnits: [2],
      referenceTexts: ["U1B"],
    },
    // Body styles are other drawings of the same unit.
    { subSymbols: ["1_1", "1_2"], placedUnits: [1], referenceTexts: ["U1"] },
    { subSymbols: ["1_1", "2_2"], placedUnits: [1], referenceTexts: ["U1A"] },
    // The library symbol decides, not how many of its units are placed.
    { subSymbols: ["1_1", "2_1"], placedUnits: [2], referenceTexts: ["U1B"] },
    // The highest unit number is the unit count, even when units are missing.
    {
      subSymbols: ["1_1", "3_1"],
      placedUnits: [1, 3],
      referenceTexts: ["U1A", "U1C"],
    },
    {
      subSymbols: ["0_1", "2_1"],
      placedUnits: [1, 2],
      referenceTexts: ["U1A", "U1B"],
    },
    // A symbol that is not annotated yet.
    {
      subSymbols: ["1_1", "2_1"],
      placedUnits: [2],
      reference: "U?",
      referenceTexts: ["U?B"],
    },
  ]

  expect(
    kicadCases.map((kicadCase) => ({
      ...kicadCase,
      referenceTexts: importReferenceTexts(kicadCase),
    })),
  ).toEqual(kicadCases)
})

test("a Reference gets its unit only when the symbol is recorded on the sheet", () => {
  const kicadCases: Array<{
    version: number
    annotation: Annotation
    referenceTexts: string[]
  }> = [
    {
      version: 20260101,
      annotation: "in the symbol",
      referenceTexts: ["U1A", "U1B"],
    },
    {
      version: 20260101,
      annotation: "in the symbol, for another sheet",
      referenceTexts: ["U1", "U1"],
    },
    { version: 20260101, annotation: "nowhere", referenceTexts: ["U1", "U1"] },
    // KiCad 6 files list the symbols of the root sheet in the schematic.
    {
      version: kicad6Version,
      annotation: "in the schematic",
      referenceTexts: ["U1A", "U1B"],
    },
    {
      version: kicad6Version,
      annotation: "in the schematic, for another sheet",
      referenceTexts: ["U1", "U1"],
    },
    {
      version: kicad6Version,
      annotation: "nowhere",
      referenceTexts: ["U1", "U1"],
    },
    // A file in the old format without that list is read like a new one.
    {
      version: kicad6Version,
      annotation: "in the symbol",
      referenceTexts: ["U1A", "U1B"],
    },
    // KiCad stopped reading that list with file format 20221002.
    {
      version: 20221001,
      annotation: "in the schematic",
      referenceTexts: ["U1A", "U1B"],
    },
    {
      version: 20221002,
      annotation: "in the schematic",
      referenceTexts: ["U1", "U1"],
    },
  ]

  expect(
    kicadCases.map((kicadCase) => ({
      ...kicadCase,
      referenceTexts: importReferenceTexts({
        subSymbols: ["1_1", "2_1"],
        placedUnits: [1, 2],
        ...kicadCase,
      }),
    })),
  ).toEqual(kicadCases)
})

test("the unit is read from the instance the way KiCad reads it", () => {
  const instancesOnTheSheet = (instancePath: string) => `
    (instances
      (project "units"
        ${instancePath}
      )
    )`

  // Every symbol has (unit 2) on the symbol itself.
  const schematic = createSchematic({
    subSymbols: ["1_1", "2_1"],
    placedSymbols: [
      // The uuids of a sheet path are compared without regard to case.
      {
        unit: 2,
        reference: "U1",
        instancesInSymbol: instancesOnTheSheet(
          `(path "/${schematicUuid.toUpperCase()}" (reference "U1") (unit 2))`,
        ),
      },
      // An instance without a unit has the first one.
      {
        unit: 2,
        reference: "U2",
        instancesInSymbol: instancesOnTheSheet(
          `(path "/${schematicUuid}" (reference "U2"))`,
        ),
      },
      // No unit is drawn for a unit below 1.
      {
        unit: 2,
        reference: "U3",
        instancesInSymbol: instancesOnTheSheet(
          `(path "/${schematicUuid}" (reference "U3") (unit 0))`,
        ),
      },
    ],
  })

  expect(importSchematicTexts(schematic)).toEqual(["U1B", "U2A", "U3"])
})

test("the list of a KiCad 6 schematic is read before the instances in a symbol", () => {
  const schematic = createSchematic({
    subSymbols: ["1_1", "2_1"],
    version: kicad6Version,
    placedSymbols: [
      {
        unit: 1,
        reference: "U1",
        instancesInSymbol: `
    (instances
      (project "units"
        (path "/${schematicUuid}" (reference "U1") (unit 1))
      )
    )`,
      },
    ],
    instancesInSchematic: `
  (symbol_instances
    (path "/${getSymbolUuid(0)}"
      (reference "U1") (unit 2) (value "") (footprint "")
    )
  )`,
  })

  expect(importSchematicTexts(schematic)).toEqual(["U1B"])
})

test("units after the 26th are lettered AA, AB and so on", () => {
  expect(
    importReferenceTexts({
      subSymbols: numberedSubSymbols(54),
      placedUnits: [1, 26, 27, 28, 52, 53],
    }),
  ).toEqual(["U1A", "U1Z", "U1AA", "U1AB", "U1AZ", "U1BA"])
})

test("the unit is written in the notation the project sets", () => {
  const letterA = "A".charCodeAt(0)
  const digit1 = "1".charCodeAt(0)
  const dot = ".".charCodeAt(0)

  // The Reference texts of units 1 and 27 of a symbol with 27 units.
  const kicadCases: Array<{
    unitNotation: UnitNotation
    referenceTexts: [string, string]
  }> = [
    // The notations KiCad offers: A, .A, -A, _A, .1, -1 and _1
    {
      unitNotation: { subpart_first_id: letterA, subpart_id_separator: 0 },
      referenceTexts: ["U1A", "U1AA"],
    },
    {
      unitNotation: { subpart_first_id: letterA, subpart_id_separator: dot },
      referenceTexts: ["U1.A", "U1.AA"],
    },
    {
      unitNotation: {
        subpart_first_id: letterA,
        subpart_id_separator: "-".charCodeAt(0),
      },
      referenceTexts: ["U1-A", "U1-AA"],
    },
    {
      unitNotation: {
        subpart_first_id: letterA,
        subpart_id_separator: "_".charCodeAt(0),
      },
      referenceTexts: ["U1_A", "U1_AA"],
    },
    {
      unitNotation: { subpart_first_id: digit1, subpart_id_separator: dot },
      referenceTexts: ["U1.1", "U1.27"],
    },
    {
      unitNotation: {
        subpart_first_id: digit1,
        subpart_id_separator: "-".charCodeAt(0),
      },
      referenceTexts: ["U1-1", "U1-27"],
    },
    {
      unitNotation: {
        subpart_first_id: digit1,
        subpart_id_separator: "_".charCodeAt(0),
      },
      referenceTexts: ["U1_1", "U1_27"],
    },
    // Other values a project file can hold: any digit numbers the units, any
    // other character is the first letter.
    {
      unitNotation: { subpart_first_id: digit1, subpart_id_separator: 0 },
      referenceTexts: ["U11", "U127"],
    },
    {
      unitNotation: { subpart_first_id: "9".charCodeAt(0) },
      referenceTexts: ["U11", "U127"],
    },
    {
      unitNotation: { subpart_first_id: "a".charCodeAt(0) },
      referenceTexts: ["U1a", "U1aa"],
    },
    {
      unitNotation: { subpart_id_separator: "~".charCodeAt(0) },
      referenceTexts: ["U1~A", "U1~AA"],
    },
    {
      unitNotation: { subpart_id_separator: 46.9 },
      referenceTexts: ["U1.A", "U1.AA"],
    },
    // A missing setting, or one outside "1" to "z" for the first unit and 0
    // to 126 for the separator, is replaced by the default.
    { unitNotation: {}, referenceTexts: ["U1A", "U1AA"] },
    {
      unitNotation: { subpart_first_id: "0".charCodeAt(0) },
      referenceTexts: ["U1A", "U1AA"],
    },
    {
      unitNotation: { subpart_first_id: "z".charCodeAt(0) + 1 },
      referenceTexts: ["U1A", "U1AA"],
    },
    {
      unitNotation: { subpart_first_id: -1, subpart_id_separator: -1 },
      referenceTexts: ["U1A", "U1AA"],
    },
    {
      unitNotation: { subpart_first_id: "1", subpart_id_separator: "." },
      referenceTexts: ["U1A", "U1AA"],
    },
    {
      unitNotation: { subpart_first_id: null, subpart_id_separator: null },
      referenceTexts: ["U1A", "U1AA"],
    },
    {
      unitNotation: { subpart_id_separator: 127 },
      referenceTexts: ["U1A", "U1AA"],
    },
  ]

  expect(
    kicadCases.map(({ unitNotation }) => ({
      unitNotation,
      referenceTexts: importReferenceTexts({
        subSymbols: numberedSubSymbols(27),
        placedUnits: [1, 27],
        project: { schematic: unitNotation },
      }),
    })),
  ).toEqual(kicadCases)
})

test("a project without schematic settings leaves the default notation", () => {
  expect(
    importReferenceTexts({
      subSymbols: numberedSubSymbols(27),
      placedUnits: [1, 27],
      project: {},
    }),
  ).toEqual(["U1A", "U1AA"])
})
