import Flatten from "@flatten-js/core"
import {
  type FootprintPad,
  PadPrimitiveGrArc,
  PadPrimitiveGrCircle,
  PadPrimitiveGrLine,
  PadPrimitiveGrPoly,
} from "kicadts"
import type { Point } from "../../../types"
import { approximateArcPoints, getArcGeometry } from "../arc-utils"
import {
  getCustomPadPolygonContours,
  type PolygonContour,
} from "./custom-pad-polygon-contours"

type FlattenPolygon = InstanceType<typeof Flatten.Polygon>

function createEllipsePoints(params: {
  center?: Point
  width: number
  height: number
  segments?: number
}): Point[] {
  const { center = { x: 0, y: 0 }, width, height, segments = 32 } = params
  const points: Point[] = []

  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2
    points.push({
      x: center.x + (width / 2) * Math.cos(angle),
      y: center.y + (height / 2) * Math.sin(angle),
    })
  }

  return points
}

function createEllipsePolygon(params: {
  center?: Point
  width: number
  height: number
  segments?: number
}): FlattenPolygon {
  return new Flatten.Polygon(
    createEllipsePoints(params).map(({ x, y }) => [x, y] as [number, number]),
  )
}

function createRectanglePolygon(start: Point, end: Point): FlattenPolygon {
  return new Flatten.Polygon([
    [Math.min(start.x, end.x), Math.min(start.y, end.y)],
    [Math.max(start.x, end.x), Math.min(start.y, end.y)],
    [Math.max(start.x, end.x), Math.max(start.y, end.y)],
    [Math.min(start.x, end.x), Math.max(start.y, end.y)],
  ])
}

export function getCapsulePolygonPoints(params: {
  start: Point
  end: Point
  width: number
  capSegments?: number
}): Point[] {
  const { start, end, width, capSegments = 8 } = params
  if (width <= 0) return []

  const radius = width / 2
  const deltaX = end.x - start.x
  const deltaY = end.y - start.y

  if (Math.hypot(deltaX, deltaY) < 1e-9) {
    return createEllipsePoints({
      center: start,
      width,
      height: width,
      segments: capSegments * 2,
    })
  }

  const direction = Math.atan2(deltaY, deltaX)
  const points: Point[] = []

  for (let index = 0; index <= capSegments; index += 1) {
    const angle = direction - Math.PI / 2 + (index / capSegments) * Math.PI
    points.push({
      x: end.x + radius * Math.cos(angle),
      y: end.y + radius * Math.sin(angle),
    })
  }

  for (let index = 0; index <= capSegments; index += 1) {
    const angle = direction + Math.PI / 2 + (index / capSegments) * Math.PI
    points.push({
      x: start.x + radius * Math.cos(angle),
      y: start.y + radius * Math.sin(angle),
    })
  }

  return points
}

function createCapsulePolygon(params: {
  start: Point
  end: Point
  width: number
  capSegments?: number
}): FlattenPolygon {
  return new Flatten.Polygon(
    getCapsulePolygonPoints(params).map(
      ({ x, y }) => [x, y] as [number, number],
    ),
  )
}

function getPolygonFaceContours(polygon: FlattenPolygon): PolygonContour[] {
  const faces = [...polygon.faces]
    .map((face) => {
      const contour = [...face.edges].map((edge) => ({
        x: edge.start.x,
        y: edge.start.y,
      }))
      return {
        contour,
        absArea: Math.abs(face.signedArea()),
      }
    })
    .filter(({ contour }) => contour.length >= 3)
    .sort((first, second) => second.absArea - first.absArea)

  return faces.map(({ contour }) => contour)
}

function createArcStrokePolygon(params: {
  start: Point
  mid: Point
  end: Point
  width: number
  capSegments?: number
}): FlattenPolygon | undefined {
  const { start, mid, end, width, capSegments = 8 } = params
  if (width <= 0) return undefined

  const geometry = getArcGeometry({ start, mid, end })
  if (!geometry) {
    return createCapsulePolygon({ start, end, width, capSegments })
  }

  const halfWidth = width / 2
  const outerRadius = geometry.radius + halfWidth
  const innerRadius = geometry.radius - halfWidth
  const absSweep = Math.abs(geometry.sweepAngle)
  const endpointDistance = Math.hypot(end.x - start.x, end.y - start.y)
  const endcapsCanOverlap =
    absSweep > Math.PI && endpointDistance <= width + 1e-6

  if (innerRadius > 1e-6 && !endcapsCanOverlap) {
    const arcSegments = Math.max(8, Math.ceil((outerRadius * absSweep) / 0.25))
    const sweepSign = geometry.sweepAngle >= 0 ? 1 : -1
    const endAngle = geometry.startAngle + geometry.sweepAngle
    const arcStart = {
      x: geometry.center.x + geometry.radius * Math.cos(geometry.startAngle),
      y: geometry.center.y + geometry.radius * Math.sin(geometry.startAngle),
    }
    const arcEnd = {
      x: geometry.center.x + geometry.radius * Math.cos(endAngle),
      y: geometry.center.y + geometry.radius * Math.sin(endAngle),
    }
    const vertices: Array<[number, number]> = []

    for (let index = 0; index <= arcSegments; index += 1) {
      const angle =
        geometry.startAngle + geometry.sweepAngle * (index / arcSegments)
      vertices.push([
        geometry.center.x + outerRadius * Math.cos(angle),
        geometry.center.y + outerRadius * Math.sin(angle),
      ])
    }

    for (let index = 1; index <= capSegments; index += 1) {
      const angle = endAngle + sweepSign * (index / capSegments) * Math.PI
      vertices.push([
        arcEnd.x + halfWidth * Math.cos(angle),
        arcEnd.y + halfWidth * Math.sin(angle),
      ])
    }

    for (let index = 1; index <= arcSegments; index += 1) {
      const angle = endAngle - geometry.sweepAngle * (index / arcSegments)
      vertices.push([
        geometry.center.x + innerRadius * Math.cos(angle),
        geometry.center.y + innerRadius * Math.sin(angle),
      ])
    }

    for (let index = 1; index < capSegments; index += 1) {
      const angle =
        geometry.startAngle +
        sweepSign * Math.PI +
        sweepSign * (index / capSegments) * Math.PI
      vertices.push([
        arcStart.x + halfWidth * Math.cos(angle),
        arcStart.y + halfWidth * Math.sin(angle),
      ])
    }

    if (sweepSign < 0) {
      vertices.reverse()
    }

    return new Flatten.Polygon(vertices)
  }

  const centerlinePoints = approximateArcPoints({
    start,
    mid,
    end,
    segmentLength: Math.max(width / 4, 0.1),
    minSegments: 16,
  })
  if (centerlinePoints.length < 2) {
    return createCapsulePolygon({ start, end, width, capSegments })
  }

  let combinedArc = createCapsulePolygon({
    start: centerlinePoints[0]!,
    end: centerlinePoints[1]!,
    width,
    capSegments,
  })
  for (let index = 1; index < centerlinePoints.length - 1; index += 1) {
    const segmentCapsule = createCapsulePolygon({
      start: centerlinePoints[index]!,
      end: centerlinePoints[index + 1]!,
      width,
      capSegments,
    })
    combinedArc = Flatten.BooleanOperations.unify(combinedArc, segmentCapsule)
  }

  return combinedArc
}

export function getCustomPadLineContours(
  primitive: PadPrimitiveGrLine,
  fallbackWidth?: number,
): PolygonContour[] {
  const width = primitive.width ?? fallbackWidth ?? 0
  if (!primitive.start || !primitive.end || width <= 0) return []

  const points = getCapsulePolygonPoints({
    start: primitive.start,
    end: primitive.end,
    width,
  })
  return points.length >= 3 ? [points] : []
}

export function getCustomPadArcContours(
  primitive: PadPrimitiveGrArc,
  fallbackWidth?: number,
): PolygonContour[] {
  const arcPolygon = createArcPrimitiveOutline(primitive, fallbackWidth)
  if (!arcPolygon) return []

  return getPolygonFaceContours(arcPolygon)
}

function createAnchorPolygon(pad: FootprintPad, size: Point): FlattenPolygon {
  if (pad.options?.anchor === "circle") {
    return createEllipsePolygon({ width: size.x, height: size.y })
  }

  return createRectanglePolygon(
    { x: -size.x / 2, y: -size.y / 2 },
    { x: size.x / 2, y: size.y / 2 },
  )
}

function createPolygonPrimitiveOutlines(
  primitive: PadPrimitiveGrPoly,
): FlattenPolygon[] {
  return getCustomPadPolygonContours(primitive)
    .filter((contour) => contour.length >= 3)
    .map(
      (contour) =>
        new Flatten.Polygon(
          contour.map(({ x, y }) => [x, y] as [number, number]),
        ),
    )
}

function createCirclePrimitiveOutline(
  primitive: PadPrimitiveGrCircle,
): FlattenPolygon | undefined {
  if (!primitive.center || !primitive.end) return undefined

  const centerlineRadius = Math.hypot(
    primitive.end.x - primitive.center.x,
    primitive.end.y - primitive.center.y,
  )
  const strokeWidth = primitive.width ?? 0
  const radius =
    primitive.fill === false && strokeWidth > 0
      ? centerlineRadius + strokeWidth / 2
      : centerlineRadius

  return createEllipsePolygon({
    center: primitive.center,
    width: radius * 2,
    height: radius * 2,
  })
}

function createLinePrimitiveOutline(
  primitive: PadPrimitiveGrLine,
  fallbackWidth?: number,
): FlattenPolygon | undefined {
  const width = primitive.width ?? fallbackWidth ?? 0
  if (!primitive.start || !primitive.end || width <= 0) return undefined

  return createCapsulePolygon({
    start: primitive.start,
    end: primitive.end,
    width,
  })
}

function createArcPrimitiveOutline(
  primitive: PadPrimitiveGrArc,
  fallbackWidth?: number,
): FlattenPolygon | undefined {
  const width = primitive.width ?? fallbackWidth ?? 0
  if (!primitive.start || !primitive.mid || !primitive.end || width <= 0) {
    return undefined
  }

  return createArcStrokePolygon({
    start: primitive.start,
    mid: primitive.mid,
    end: primitive.end,
    width,
  })
}

export function getCustomPadCopperOutline(params: {
  pad: FootprintPad
  size: Point
}): Point[] {
  const { pad, size } = params
  const copperPolygons: FlattenPolygon[] = []
  const defaultPrimitiveWidth = pad.primitives?.width

  if (size.x >= 0.01 && size.y >= 0.01) {
    copperPolygons.push(createAnchorPolygon(pad, size))
  }

  for (const primitive of pad.primitives?.graphics ?? []) {
    if (primitive instanceof PadPrimitiveGrPoly) {
      copperPolygons.push(...createPolygonPrimitiveOutlines(primitive))
      continue
    }

    if (primitive instanceof PadPrimitiveGrCircle) {
      const outline = createCirclePrimitiveOutline(primitive)
      if (outline) copperPolygons.push(outline)
      continue
    }

    if (primitive instanceof PadPrimitiveGrLine) {
      const outline = createLinePrimitiveOutline(
        primitive,
        defaultPrimitiveWidth,
      )
      if (outline) copperPolygons.push(outline)
      continue
    }

    if (primitive instanceof PadPrimitiveGrArc) {
      const outline = createArcPrimitiveOutline(
        primitive,
        defaultPrimitiveWidth,
      )
      if (outline) copperPolygons.push(outline)
    }
  }

  if (copperPolygons.length === 0) {
    return [
      { x: -size.x / 2, y: -size.y / 2 },
      { x: size.x / 2, y: -size.y / 2 },
      { x: size.x / 2, y: size.y / 2 },
      { x: -size.x / 2, y: size.y / 2 },
    ]
  }

  let combinedCopper = copperPolygons[0]!
  for (const polygon of copperPolygons.slice(1)) {
    combinedCopper = Flatten.BooleanOperations.unify(combinedCopper, polygon)
  }

  // Circuit JSON currently accepts one pad outline, so keep the largest island
  // if a KiCad custom pad contains disconnected copper primitives.
  const largestCopperIsland = combinedCopper
    .splitToIslands()
    .sort(
      (firstIsland, secondIsland) => secondIsland.area() - firstIsland.area(),
    )[0]

  return (largestCopperIsland ?? combinedCopper).vertices.map(({ x, y }) => ({
    x,
    y,
  }))
}
