const KICAD5_MODULE_ROOT_RE = /^(\uFEFF?\s*)\(module(?=[\s"])/
const MODEL_START_RE = /\(model[\s"]/g
const LEGACY_MODEL_OFFSET_RE = /\(at\s+\(xyz\s+(\S+)\s+(\S+)\s+(\S+?)\s*\)\s*\)/

const inchesToMm = (inches: string) => {
  const mm = Number(inches) * 25.4
  return Number.isFinite(mm) ? String(Number(mm.toFixed(6))) : null
}

/** Index just past the parenthesis that closes the list opening at `start`. */
const findListEnd = (content: string, start: number) => {
  let depth = 0
  let inString = false
  for (let i = start; i < content.length; i++) {
    const char = content[i]
    if (inString) {
      if (char === "\\") i++
      else if (char === '"') inString = false
    } else if (char === '"') inString = true
    else if (char === "(") depth++
    else if (char === ")" && --depth === 0) return i + 1
  }
  return content.length
}

/**
 * KiCad 5 wrote a 3D model's offset as `(at (xyz x y z))` in inches. KiCad 6
 * writes `(offset (xyz x y z))` in mm, and KiCad's own parser multiplies the
 * legacy values by 25.4 when it reads them.
 */
const upgradeLegacyModelOffsets = (content: string) => {
  let upgraded = ""
  let copiedUpTo = 0
  for (const match of content.matchAll(MODEL_START_RE)) {
    const modelStart = match.index
    if (modelStart < copiedUpTo) continue
    const modelEnd = findListEnd(content, modelStart)
    const modelBlock = content
      .slice(modelStart, modelEnd)
      .replace(LEGACY_MODEL_OFFSET_RE, (legacyOffset, x, y, z) => {
        const [xMm, yMm, zMm] = [x, y, z].map(inchesToMm)
        if (xMm === null || yMm === null || zMm === null) return legacyOffset
        return `(offset (xyz ${xMm} ${yMm} ${zMm}))`
      })
    upgraded += content.slice(copiedUpTo, modelStart) + modelBlock
    copiedUpTo = modelEnd
  }
  return upgraded + content.slice(copiedUpTo)
}

/**
 * Best-effort upgrade path for legacy KiCad 5 standalone footprint files.
 *
 * Normalizes the KiCad 5 `(module ...)` root token into KiCad 6's
 * `(footprint ...)` root and legacy 3D model offsets into KiCad 6's
 * `(offset ...)` so modern parsers can continue from there. Additional KiCad 5
 * compatibility rewrites should live here rather than inside `kicadts`.
 */
export function upgradeKicad5FootprintToKicad6(content: string) {
  return upgradeLegacyModelOffsets(
    content.replace(KICAD5_MODULE_ROOT_RE, "$1(footprint"),
  )
}
