import type {
  GrArc,
  GrCircle,
  GrCurve,
  GrLine,
  GrPoly,
  KicadPcb,
  Layer,
  PcbArc,
  PtsArc,
  Xy,
} from "kicadts"

export interface PcbPoint {
  x: number
  y: number
}

const FULL_TURN = Math.PI * 2

export function normalizeToArray<T>(value: T | T[] | null | undefined): T[] {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}

export function getLayerNames(
  layer: Layer | string | null | undefined,
): string[] {
  if (!layer) return []
  if (typeof layer === "string") return [layer]
  return layer.names || []
}

export function getGraphicLayerNames(
  graphic: { layer?: Layer | string | undefined } | null | undefined,
): string[] {
  return getLayerNames(graphic?.layer)
}

export function getPcbPoint(
  point: { x: number; y: number } | null | undefined,
): PcbPoint {
  return {
    x: point?.x ?? 0,
    y: point?.y ?? 0,
  }
}

export function getLineStartEnd(line: GrLine): {
  start: PcbPoint
  end: PcbPoint
} {
  return {
    start: getPcbPoint(line.start),
    end: getPcbPoint(line.end),
  }
}

export function getArcStartMidEnd(arc: GrArc | PcbArc): {
  start: PcbPoint
  mid: PcbPoint
  end: PcbPoint
} {
  return {
    start: getPcbPoint(arc.start),
    mid: getPcbPoint(arc.mid),
    end: getPcbPoint(arc.end),
  }
}

export function getCircleCenterEnd(circle: GrCircle): {
  center: PcbPoint
  end: PcbPoint
} {
  return {
    center: getPcbPoint(circle.center),
    end: getPcbPoint(circle.end),
  }
}

export function getGraphicArcs(kicadPcb: KicadPcb): GrArc[] {
  return normalizeToArray(kicadPcb.graphicArcs)
}

export function getGraphicCircles(kicadPcb: KicadPcb): GrCircle[] {
  return normalizeToArray(kicadPcb.graphicCircles)
}

export function getGraphicCurves(kicadPcb: KicadPcb): GrCurve[] {
  return normalizeToArray(kicadPcb.graphicCurves)
}

export function getGraphicPolys(kicadPcb: KicadPcb): GrPoly[] {
  return normalizeToArray(kicadPcb.graphicPolys)
}

export type PolygonEdgeSegment =
  | { type: "line"; start: PcbPoint; end: PcbPoint }
  | { type: "arc"; start: PcbPoint; mid: PcbPoint; end: PcbPoint }

/**
 * Returns the closed edge of a gr_poly as line and arc segments, in the order
 * KiCad lists its points, including the edge from the last point back to the
 * first one.
 */
export function getPolygonEdgeSegments(poly: GrPoly): PolygonEdgeSegment[] {
  const segments: PolygonEdgeSegment[] = []
  const pts = poly.points?.points ?? []
  let firstPoint: PcbPoint | undefined
  let lastPoint: PcbPoint | undefined

  const addLine = (start: PcbPoint | undefined, end: PcbPoint) => {
    if (start && (start.x !== end.x || start.y !== end.y)) {
      segments.push({ type: "line", start, end })
    }
  }

  for (const pt of pts) {
    if (pt.token === "xy") {
      const point = getPcbPoint(pt as Xy)
      addLine(lastPoint, point)
      firstPoint = firstPoint ?? point
      lastPoint = point
    } else if (pt.token === "arc") {
      const arc = pt as PtsArc
      const start = getPcbPoint(arc.start)
      const end = getPcbPoint(arc.end)
      addLine(lastPoint, start)
      segments.push({ type: "arc", start, mid: getPcbPoint(arc.mid), end })
      firstPoint = firstPoint ?? start
      lastPoint = end
    }
  }

  if (firstPoint && lastPoint) addLine(lastPoint, firstPoint)

  return segments
}

export function getTopLevelCopperArcs(kicadPcb: KicadPcb): PcbArc[] {
  return normalizeToArray(kicadPcb.arcs)
}

export function approximateArcPoints(params: {
  start: PcbPoint
  mid: PcbPoint
  end: PcbPoint
  segmentLength?: number
  minSegments?: number
}): PcbPoint[] {
  const { start, mid, end, segmentLength = 0.25, minSegments = 8 } = params
  const geometry = getArcGeometry({ start, mid, end })

  if (!geometry) {
    return [start, end]
  }

  const arcLength = Math.abs(geometry.radius * geometry.sweepAngle)
  const numSegments = Math.max(
    2,
    minSegments,
    Math.ceil(arcLength / segmentLength),
  )

  const points: PcbPoint[] = []

  for (let i = 0; i <= numSegments; i++) {
    const t = i / numSegments
    const angle = geometry.startAngle + geometry.sweepAngle * t
    points.push({
      x: geometry.center.x + geometry.radius * Math.cos(angle),
      y: geometry.center.y + geometry.radius * Math.sin(angle),
    })
  }

  return points
}

export function getCurvePoints(curve: GrCurve): {
  start: PcbPoint
  control1: PcbPoint
  control2: PcbPoint
  end: PcbPoint
} | null {
  const ptsData = curve.points?.points ?? []
  const xyPoints = ptsData
    .filter((point): point is Xy => point.token === "xy")
    .map((point) => getPcbPoint(point))

  if (xyPoints.length < 4) {
    return null
  }

  return {
    start: xyPoints[0]!,
    control1: xyPoints[1]!,
    control2: xyPoints[2]!,
    end: xyPoints[3]!,
  }
}

export function approximateCubicBezierPoints(params: {
  start: PcbPoint
  control1: PcbPoint
  control2: PcbPoint
  end: PcbPoint
  segmentLength?: number
  minSegments?: number
}): PcbPoint[] {
  const {
    start,
    control1,
    control2,
    end,
    segmentLength = 0.25,
    minSegments = 8,
  } = params
  const controlPolygonLength =
    getDistance(start, control1) +
    getDistance(control1, control2) +
    getDistance(control2, end)
  const numSegments = Math.max(
    2,
    minSegments,
    Math.ceil(controlPolygonLength / segmentLength),
  )

  const points: PcbPoint[] = []

  for (let i = 0; i <= numSegments; i++) {
    const t = i / numSegments
    const omt = 1 - t
    points.push({
      x:
        omt ** 3 * start.x +
        3 * omt ** 2 * t * control1.x +
        3 * omt * t ** 2 * control2.x +
        t ** 3 * end.x,
      y:
        omt ** 3 * start.y +
        3 * omt ** 2 * t * control1.y +
        3 * omt * t ** 2 * control2.y +
        t ** 3 * end.y,
    })
  }

  return points
}

export function approximateCirclePoints(params: {
  center: PcbPoint
  end: PcbPoint
  segmentLength?: number
  minSegments?: number
}): PcbPoint[] {
  const { center, end, segmentLength = 0.25, minSegments = 16 } = params
  const radius = getDistance(center, end)
  if (radius <= 0) {
    return [center]
  }

  const circumference = FULL_TURN * radius
  const numSegments = Math.max(
    8,
    minSegments,
    Math.ceil(circumference / segmentLength),
  )
  const startAngle = Math.atan2(end.y - center.y, end.x - center.x)
  const points: PcbPoint[] = []

  for (let i = 0; i <= numSegments; i++) {
    const t = i / numSegments
    const angle = startAngle + FULL_TURN * t
    points.push({
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    })
  }

  return points
}

function getArcGeometry(params: {
  start: PcbPoint
  mid: PcbPoint
  end: PcbPoint
}): {
  center: PcbPoint
  radius: number
  startAngle: number
  sweepAngle: number
} | null {
  const { start, mid, end } = params
  const circle = calculateArcCenter({ start, mid, end })

  if (!circle) {
    return null
  }

  const startAngle = Math.atan2(
    start.y - circle.center.y,
    start.x - circle.center.x,
  )
  const midAngle = Math.atan2(mid.y - circle.center.y, mid.x - circle.center.x)
  const endAngle = Math.atan2(end.y - circle.center.y, end.x - circle.center.x)

  let sweepAngle = normalizeSignedAngle(endAngle - startAngle)
  const midSweep = normalizeSignedAngle(midAngle - startAngle)
  const isCounterClockwise = sweepAngle > 0
  const midIsBetween =
    (isCounterClockwise && midSweep > 0 && midSweep < sweepAngle) ||
    (!isCounterClockwise && midSweep < 0 && midSweep > sweepAngle)

  if (!midIsBetween) {
    sweepAngle =
      sweepAngle > 0 ? sweepAngle - FULL_TURN : sweepAngle + FULL_TURN
  }

  return {
    center: circle.center,
    radius: circle.radius,
    startAngle,
    sweepAngle,
  }
}

function normalizeSignedAngle(angle: number): number {
  while (angle <= -Math.PI) angle += FULL_TURN
  while (angle > Math.PI) angle -= FULL_TURN
  return angle
}

function calculateArcCenter(params: {
  start: PcbPoint
  mid: PcbPoint
  end: PcbPoint
}): { center: PcbPoint; radius: number } | null {
  const { start, mid, end } = params
  const ax = start.x
  const ay = start.y
  const bx = mid.x
  const by = mid.y
  const cx = end.x
  const cy = end.y

  const determinant = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))

  if (Math.abs(determinant) < 1e-10) {
    return null
  }

  const ux =
    ((ax * ax + ay * ay) * (by - cy) +
      (bx * bx + by * by) * (cy - ay) +
      (cx * cx + cy * cy) * (ay - by)) /
    determinant
  const uy =
    ((ax * ax + ay * ay) * (cx - bx) +
      (bx * bx + by * by) * (ax - cx) +
      (cx * cx + cy * cy) * (bx - ax)) /
    determinant

  return {
    center: { x: ux, y: uy },
    radius: Math.sqrt((ax - ux) ** 2 + (ay - uy) ** 2),
  }
}

function getDistance(a: PcbPoint, b: PcbPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}
