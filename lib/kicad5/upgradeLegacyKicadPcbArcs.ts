import { type Footprint, FpArc } from "kicadts"

export interface LegacyArcPoint {
  x: number
  y: number
}

export interface ThreePointArcSegment {
  start: LegacyArcPoint
  mid: LegacyArcPoint
  end: LegacyArcPoint
}

const LEGACY_PCB_ARC_START_RE = /\((fp_arc|gr_arc)(?=[\s(])/g

const formatMm = (mm: number): string => String(Number(mm.toFixed(7)))

const formatPointCoords = (pt: LegacyArcPoint): string =>
  `${formatMm(pt.x)} ${formatMm(pt.y)}`

/**
 * Turns `point` around `center` using KiCad's legacy arc angle convention
 * (`EDA_SHAPE::SetArcAngleAndEnd`), where positive degrees sweep in the
 * +angle direction of KiCad file coordinates (`x' = x cos - y sin`, `y' = x sin + y cos`).
 */
export function rotatePointAboutCenter(params: {
  point: LegacyArcPoint
  center: LegacyArcPoint
  degrees: number
}): LegacyArcPoint {
  const { point, center, degrees } = params
  const radians = (degrees * Math.PI) / 180
  const dx = point.x - center.x
  const dy = point.y - center.y
  return {
    x: center.x + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: center.y + dx * Math.sin(radians) + dy * Math.cos(radians),
  }
}

/**
 * Converts a legacy KiCad arc (`(start center) (end arcStart) (angle sweepDegrees)`)
 * into one or two `(start) (mid) (end)` three-point arc segments.
 * Full turns (`|sweepDegrees| >= 360`) are split into two 180-degree arcs so
 * `start` and `end` do not coincide in 3-point circle fitting.
 */
export function convertLegacyCenterAngleArcToThreePoints(params: {
  center: LegacyArcPoint
  arcStart: LegacyArcPoint
  sweepDegrees: number
}): ThreePointArcSegment[] {
  const { center, arcStart, sweepDegrees } = params
  if (Math.abs(sweepDegrees) >= 360) {
    const sign = sweepDegrees < 0 ? -1 : 1
    const mid1 = rotatePointAboutCenter({
      point: arcStart,
      center,
      degrees: sign * 90,
    })
    const opposite = rotatePointAboutCenter({
      point: arcStart,
      center,
      degrees: sign * 180,
    })
    const mid2 = rotatePointAboutCenter({
      point: arcStart,
      center,
      degrees: sign * 270,
    })
    return [
      { start: arcStart, mid: mid1, end: opposite },
      { start: opposite, mid: mid2, end: arcStart },
    ]
  }

  const mid = rotatePointAboutCenter({
    point: arcStart,
    center,
    degrees: sweepDegrees / 2,
  })
  const end = rotatePointAboutCenter({
    point: arcStart,
    center,
    degrees: sweepDegrees,
  })
  return [{ start: arcStart, mid, end }]
}

/** Returns the index just past the closing `)` matching the opening `(` at `start`. */
function findListEnd(content: string, start: number): number {
  let depth = 0
  let inString = false
  for (let i = start; i < content.length; i++) {
    const char = content[i]
    if (inString) {
      if (char === "\\") {
        i++
      } else if (char === '"') {
        inString = false
      }
    } else if (char === '"') {
      inString = true
    } else if (char === "(") {
      depth++
    } else if (char === ")") {
      depth--
      if (depth === 0) {
        return i + 1
      }
    }
  }
  return content.length
}

interface ChildItem {
  head: string
  raw: string
  innerTokens: string[]
}

function parseArcChildItems(block: string, headLength: number): ChildItem[] {
  const items: ChildItem[] = []
  let i = 1 + headLength
  const limit = block.length - 1

  while (i < limit) {
    while (i < limit && /\s/.test(block[i]!)) {
      i++
    }
    if (i >= limit) break

    if (block[i] === "(") {
      const childEnd = findListEnd(block, i)
      const raw = block.slice(i, childEnd)
      const inner = raw.slice(1, -1).trim()
      const innerTokens = inner ? inner.split(/\s+/) : []
      items.push({
        head: innerTokens[0] ?? "",
        raw,
        innerTokens,
      })
      i = childEnd
      continue
    }

    const tokenStart = i
    if (block[i] === '"') {
      i++
      while (i < limit) {
        if (block[i] === "\\") {
          i += 2
          continue
        }
        if (block[i] === '"') {
          i++
          break
        }
        i++
      }
    } else {
      while (i < limit && !/[\s()"]/.test(block[i]!)) {
        i++
      }
    }
    const raw = block.slice(tokenStart, i)
    items.push({ head: "", raw, innerTokens: [raw] })
  }

  return items
}

function tryRewriteLegacyArcBlock(
  arcHead: string,
  block: string,
): string | null {
  const children = parseArcChildItems(block, arcHead.length)
  if (children.some((child) => child.head === "mid")) {
    return null
  }

  const startChild = children.find(
    (child) => child.head === "start" && child.innerTokens.length === 3,
  )
  const endChild = children.find(
    (child) => child.head === "end" && child.innerTokens.length === 3,
  )
  const angleChild = children.find(
    (child) => child.head === "angle" && child.innerTokens.length === 2,
  )
  if (!startChild || !endChild || !angleChild) {
    return null
  }

  const center = {
    x: Number(startChild.innerTokens[1]),
    y: Number(startChild.innerTokens[2]),
  }
  const arcStart = {
    x: Number(endChild.innerTokens[1]),
    y: Number(endChild.innerTokens[2]),
  }
  const sweepDegrees = Number(angleChild.innerTokens[1])
  const nums = [center.x, center.y, arcStart.x, arcStart.y, sweepDegrees]
  if (!nums.every(Number.isFinite)) {
    return null
  }

  const segments = convertLegacyCenterAngleArcToThreePoints({
    center,
    arcStart,
    sweepDegrees,
  })
  const preservedChildren = children
    .filter(
      (child) =>
        child.head !== "start" &&
        child.head !== "end" &&
        child.head !== "angle",
    )
    .map((child) => child.raw)

  const suffix =
    preservedChildren.length > 0 ? ` ${preservedChildren.join(" ")}` : ""

  return segments
    .map(
      (seg) =>
        `(${arcHead} (start ${formatPointCoords(seg.start)}) (mid ${formatPointCoords(seg.mid)}) (end ${formatPointCoords(seg.end)})${suffix})`,
    )
    .join(" ")
}

/**
 * Rewrites KiCad 5 / legacy (`version <= 20210925`) center-and-angle `fp_arc` and `gr_arc`
 * S-expressions inside `.kicad_pcb` files into `(start) (mid) (end)` three-point form.
 */
export function upgradeLegacyKicadPcbArcs(content: string): string {
  if (!content.includes("(angle")) {
    return content
  }

  let upgraded = ""
  let copiedUpTo = 0
  LEGACY_PCB_ARC_START_RE.lastIndex = 0

  for (const match of content.matchAll(LEGACY_PCB_ARC_START_RE)) {
    const arcStartIdx = match.index
    if (arcStartIdx === undefined || arcStartIdx < copiedUpTo) {
      continue
    }
    const arcHead = match[1]!
    const arcEndIdx = findListEnd(content, arcStartIdx)
    const block = content.slice(arcStartIdx, arcEndIdx)
    const rewritten = tryRewriteLegacyArcBlock(arcHead, block)
    if (rewritten !== null) {
      upgraded += content.slice(copiedUpTo, arcStartIdx) + rewritten
      copiedUpTo = arcEndIdx
    }
  }

  if (copiedUpTo === 0) {
    return content
  }
  return upgraded + content.slice(copiedUpTo)
}

/**
 * Normalizes any legacy center-and-angle `FpArc` AST nodes already attached to a
 * parsed `Footprint` (e.g. if a caller populated `ctx.kicadPcb` directly with `parseKicadPcb`).
 */
export function normalizeLegacyFootprintArcsInPlace(
  footprint: Footprint,
): void {
  const rawArcs = footprint.fpArcs
  if (!rawArcs || (Array.isArray(rawArcs) && rawArcs.length === 0)) {
    return
  }
  const arcs = Array.isArray(rawArcs) ? rawArcs : [rawArcs]
  const normalized: FpArc[] = []
  let didModify = false

  for (const arc of arcs) {
    const angle = arc.angle
    if (
      !arc.mid &&
      typeof angle === "number" &&
      Number.isFinite(angle) &&
      arc.start &&
      arc.end
    ) {
      const segments = convertLegacyCenterAngleArcToThreePoints({
        center: { x: arc.start.x, y: arc.start.y },
        arcStart: { x: arc.end.x, y: arc.end.y },
        sweepDegrees: angle,
      })
      const [first, second] = segments
      if (first) {
        arc.start = first.start
        arc.mid = first.mid
        arc.end = first.end
        arc.angle = undefined
        normalized.push(arc)
        didModify = true
        if (second) {
          normalized.push(
            new FpArc({
              start: second.start,
              mid: second.mid,
              end: second.end,
              layer: arc.layer,
              width: arc.width,
              stroke: arc.stroke,
            }),
          )
        }
        continue
      }
    }
    normalized.push(arc)
  }

  if (didModify) {
    footprint.fpArcs = normalized
  }
}
