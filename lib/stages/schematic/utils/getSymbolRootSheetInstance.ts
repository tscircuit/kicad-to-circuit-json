import type { KicadSch, SchematicSymbol } from "kicadts"

// Since this file format version every symbol lists its own instances. Older
// files (KiCad 6) list the instances of all symbols at the end of the root
// schematic, and KiCad reads those first.
const FIRST_VERSION_WITH_INSTANCES_IN_SYMBOLS = 20221002

// KiCad gives an instance that has no unit the first one.
const DEFAULT_INSTANCE_UNIT = 1

export interface SymbolSheetInstance {
  unit: number
}

function findInstanceOnSheet(
  instancePaths: Array<{ value: string; unit?: number }>,
  sheetPath: string,
): SymbolSheetInstance | undefined {
  // KiCad compares the uuids of a path without regard to case.
  const instancePath = instancePaths.find(
    (candidate) => candidate.value.toLowerCase() === sheetPath.toLowerCase(),
  )
  if (!instancePath) return undefined

  return { unit: instancePath.unit ?? DEFAULT_INSTANCE_UNIT }
}

/**
 * A sheet can be drawn several times in a project, each time with other
 * references. So KiCad keeps the reference and unit of a symbol in an
 * instance for every sheet path the symbol is drawn on, and draws the symbol
 * from the instance of the sheet it is drawing.
 *
 * Returns the instance a symbol has on the root sheet of a schematic file,
 * which is the sheet the file is when it is opened on its own. A symbol has
 * none when the file is a sub-sheet taken out of its project, or when it was
 * not written by KiCad.
 */
export function getSymbolRootSheetInstance(
  kicadSch: KicadSch,
  symbol: SchematicSymbol,
): SymbolSheetInstance | undefined {
  const symbolUuid = symbol.uuid
  const schematicUuid = kicadSch.uuid?.value

  // Before a root sheet had a path of its own, a symbol on it had the path
  // /<symbol uuid>.
  if (
    symbolUuid &&
    (kicadSch.version ?? 0) < FIRST_VERSION_WITH_INSTANCES_IN_SYMBOLS
  ) {
    const instanceInRootSchematic = findInstanceOnSheet(
      kicadSch.symbolInstances?.paths ?? [],
      `/${symbolUuid}`,
    )
    if (instanceInRootSchematic) return instanceInRootSchematic
  }

  if (!schematicUuid) return undefined

  return findInstanceOnSheet(
    symbol.instances?.projects.flatMap((project) => project.paths) ?? [],
    `/${schematicUuid}`,
  )
}
