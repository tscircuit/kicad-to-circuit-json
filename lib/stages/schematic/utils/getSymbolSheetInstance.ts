import type {
  KicadSch,
  LegacySymbolInstancePath,
  SchematicSymbol,
  SymbolInstancePath,
} from "kicadts"

// Since this file format version every symbol lists its own instances. Older
// files (KiCad 6) list the instances of all symbols at the end of the root
// schematic, and KiCad reads those first.
const FIRST_VERSION_WITH_INSTANCES_IN_SYMBOLS = 20221002

// KiCad gives an instance that has no unit the first one.
const DEFAULT_INSTANCE_UNIT = 1

export interface SymbolSheetInstance {
  reference?: string
  unit: number
}

type InstancePath = SymbolInstancePath | LegacySymbolInstancePath

function findInstancePathOfSheet(
  instancePaths: InstancePath[],
  sheetPath: string,
): InstancePath | undefined {
  // KiCad compares the uuids of a path without regard to case.
  return instancePaths.find(
    (candidate) => candidate.value.toLowerCase() === sheetPath.toLowerCase(),
  )
}

/**
 * The instance a symbol has on the root sheet of a schematic file, which is
 * the sheet the file is when it is opened on its own.
 */
function findInstancePathOfRootSheet({
  kicadSch,
  symbol,
  instancePaths,
}: {
  kicadSch: KicadSch
  symbol: SchematicSymbol
  instancePaths: InstancePath[]
}): InstancePath | undefined {
  const symbolUuid = symbol.uuid
  const schematicUuid = kicadSch.uuid?.value

  // Before a root sheet had a path of its own, a symbol on it had the path
  // /<symbol uuid>.
  if (
    symbolUuid &&
    (kicadSch.version ?? 0) < FIRST_VERSION_WITH_INSTANCES_IN_SYMBOLS
  ) {
    const instancePathInRootSchematic = findInstancePathOfSheet(
      kicadSch.symbolInstances?.paths ?? [],
      `/${symbolUuid}`,
    )
    if (instancePathInRootSchematic) return instancePathInRootSchematic
  }

  if (!schematicUuid) return undefined

  return findInstancePathOfSheet(instancePaths, `/${schematicUuid}`)
}

/**
 * A sheet can be drawn several times in a project, each time with other
 * references. So KiCad keeps the reference and unit of a symbol in an
 * instance for every sheet path the symbol is drawn on. It draws the
 * Reference, the unit behind it and the body of that unit from the instance
 * of the sheet it is drawing.
 *
 * Returns the instance KiCad's schematic editor draws a symbol from when it
 * opens the schematic file on its own:
 * - The instance on the root sheet of the file.
 * - A symbol without one is on a sub-sheet that was taken out of its project.
 *   Its instances are on the paths of that sheet in the project, and nothing
 *   says which of them is being drawn. KiCad draws the first one.
 * - A symbol without any instance, as in a sub-sheet of KiCad 6 or a file that
 *   was not written by KiCad, is drawn from its own Reference and unit.
 */
export function getSymbolSheetInstance(
  kicadSch: KicadSch,
  symbol: SchematicSymbol,
): SymbolSheetInstance {
  const instancePaths =
    symbol.instances?.projects.flatMap((project) => project.paths) ?? []
  const instancePath =
    findInstancePathOfRootSheet({ kicadSch, symbol, instancePaths }) ??
    instancePaths[0]

  if (!instancePath) {
    const referenceProperty = symbol.properties.find(
      (property) => property.key === "Reference",
    )

    return {
      reference: referenceProperty?.value,
      unit: symbol.unit ?? DEFAULT_INSTANCE_UNIT,
    }
  }

  return {
    reference: instancePath.reference,
    unit: instancePath.unit ?? DEFAULT_INSTANCE_UNIT,
  }
}
