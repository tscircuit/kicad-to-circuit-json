import type {
  PcbRenderLayer,
  PcbSmtPadPolygon,
  PcbSmtPadRect,
  PcbSmtPadRotatedRect,
} from "circuit-json"
import {
  type Footprint,
  type FpArc,
  type FpCircle,
  type FpLine,
  type FpPoly,
  PtsArc,
  Xy,
} from "kicadts"
import { applyToPoint } from "transformation-matrix"
import type {
  ConverterContext,
  FootprintPlacement,
  Point,
} from "../../../types"
import {
  getLayerRefsFromLayers,
  isPcbAnnotationRenderLayer,
  mapKicadLayerToPcbRenderLayer,
} from "../layer-mapping"
import { approximateArcPoints } from "../arc-utils"
import { mapTextLayer } from "./layer-utils"
import { assembleCourtyardContours } from "./assemble-courtyard-contours"
import { getRightAngleTurns, normalizeRotationDegrees } from "./pad-rotation"

type CourtyardRoute = { layer: "top" | "bottom"; route: Point[] }

function insertFootprintRoute(options: {
  ctx: ConverterContext
  componentId: string
  layer: "top" | "bottom"
  renderLayer: PcbRenderLayer
  route: Array<{ x: number; y: number }>
  strokeWidth: number
  courtyardRoutes: CourtyardRoute[]
}) {
  const {
    ctx,
    componentId,
    layer,
    renderLayer,
    route,
    strokeWidth,
    courtyardRoutes,
  } = options

  if (renderLayer.endsWith("_silkscreen")) {
    ctx.db.pcb_silkscreen_path.insert({
      pcb_component_id: componentId,
      layer,
      route,
      stroke_width: strokeWidth,
    })
    return
  }

  if (renderLayer.endsWith("_fabrication_note")) {
    ctx.db.pcb_fabrication_note_path.insert({
      pcb_component_id: componentId,
      layer,
      route,
      stroke_width: strokeWidth,
    })
    return
  }

  courtyardRoutes.push({ layer, route })
}

function getGraphicStrokeWidth(graphic: any, fallback = 0.12): number {
  return (
    graphic.stroke?.width ??
    graphic.stroke?._sxWidth?.value ??
    graphic._sxStroke?._sxWidth?.value ??
    graphic.width ??
    graphic._sxWidth?.value ??
    fallback
  )
}

/**
 * Rotates a point by a given angle (in degrees)
 */
export function rotatePoint(params: {
  point: Point
  ccwRotationDegrees: number
}): Point {
  const { point, ccwRotationDegrees } = params
  const rotationRad = (ccwRotationDegrees * Math.PI) / 180
  return {
    x: point.x * Math.cos(rotationRad) - point.y * Math.sin(rotationRad),
    y: point.x * Math.sin(rotationRad) + point.y * Math.cos(rotationRad),
  }
}

/**
 * Processes all graphical elements in a footprint (lines, circles, arcs)
 */
export function processFootprintGraphics(params: {
  ctx: ConverterContext
  footprint: Footprint
  footprintReference: string
  componentId: string
  footprintPlacement: FootprintPlacement
}) {
  const { ctx, footprint, componentId, footprintPlacement } = params
  if (!ctx.k2cMatPcb) return

  const courtyardRoutes: CourtyardRoute[] = []

  // Process fp_line elements
  const lines = footprint.fpLines || []
  const lineArray = Array.isArray(lines) ? lines : lines ? [lines] : []
  for (const line of lineArray) {
    createFootprintLine({
      ctx,
      line,
      componentId,
      footprintPlacement,
      courtyardRoutes,
    })
  }

  // Process fp_rect elements
  const rects = footprint.fpRects || []
  const rectArray = Array.isArray(rects) ? rects : rects ? [rects] : []
  for (const rect of rectArray) {
    createFootprintRect({
      ctx,
      rect,
      footprintReference: params.footprintReference,
      componentId,
      footprintPlacement,
      courtyardRoutes,
    })
  }

  // Process fp_circle elements
  const circles = footprint.fpCircles || []
  const circleArray = Array.isArray(circles)
    ? circles
    : circles
      ? [circles]
      : []
  for (const circle of circleArray) {
    if (
      circle.fill === true &&
      mapKicadLayerToPcbRenderLayer(circle.layer)?.endsWith("_fabrication_note")
    ) {
      ;(ctx.warnings ??= []).push(
        `Footprint ${params.footprintReference}: filled fabrication circle ${circle.uuid ?? "without UUID"} on ${circle.layer?.names.join(", ")} was imported as an unfilled outline; solid fill is not preserved by this conversion.`,
      )
    }
    createFootprintCircle({
      ctx,
      circle,
      componentId,
      footprintPlacement,
      courtyardRoutes,
    })
  }

  // Process fp_arc elements
  const arcs = footprint.fpArcs || []
  const arcArray = Array.isArray(arcs) ? arcs : arcs ? [arcs] : []
  for (const arc of arcArray) {
    createFootprintArc({
      ctx,
      arc,
      componentId,
      footprintPlacement,
      courtyardRoutes,
    })
  }

  // Process fp_poly elements
  const polys = footprint.fpPolys || []
  const polyArray = Array.isArray(polys) ? polys : polys ? [polys] : []
  for (const poly of polyArray) {
    createFootprintPoly({
      ctx,
      poly,
      footprintReference: params.footprintReference,
      componentId,
      footprintPlacement,
      courtyardRoutes,
    })
  }
  for (const layer of ["top", "bottom"] as const) {
    const { outlines, invalidCount } = assembleCourtyardContours(
      courtyardRoutes
        .filter((path) => path.layer === layer)
        .map((path) => path.route),
    )
    for (const outline of outlines) {
      ctx.db.pcb_courtyard_outline.insert({
        pcb_component_id: componentId,
        layer,
        outline,
      })
    }
    if (invalidCount > 0) {
      ;(ctx.warnings ??= []).push(
        `Footprint ${params.footprintReference}: omitted ${invalidCount} invalid ${layer} courtyard contour(s); paths must form closed, simple, non-zero-area rings.`,
      )
    }
  }
}

/**
 * Creates a footprint line graphic on the matching output layer type
 */
export function createFootprintLine(params: {
  ctx: ConverterContext
  line: FpLine
  componentId: string
  footprintPlacement: FootprintPlacement
  courtyardRoutes: CourtyardRoute[]
}) {
  const { ctx, line, componentId, footprintPlacement, courtyardRoutes } = params
  if (!ctx.k2cMatPcb) return

  const renderLayer = mapKicadLayerToPcbRenderLayer(line.layer)
  if (!isPcbAnnotationRenderLayer(renderLayer)) return

  const start = line.start || { x: 0, y: 0 }
  const end = line.end || { x: 0, y: 0 }

  // Rotate line points by component rotation (negated for Y-axis flip)
  const rotatedStart = rotatePoint({
    point: start,
    ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
  })
  const rotatedEnd = rotatePoint({
    point: end,
    ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
  })

  // Apply component position
  const startKicadPos = {
    x: footprintPlacement.kicadComponentPos.x + rotatedStart.x,
    y: footprintPlacement.kicadComponentPos.y + rotatedStart.y,
  }
  const endKicadPos = {
    x: footprintPlacement.kicadComponentPos.x + rotatedEnd.x,
    y: footprintPlacement.kicadComponentPos.y + rotatedEnd.y,
  }

  // Transform to Circuit JSON coordinates
  const startPos = applyToPoint(ctx.k2cMatPcb, startKicadPos)
  const endPos = applyToPoint(ctx.k2cMatPcb, endKicadPos)

  const layer = mapTextLayer(line.layer)
  const strokeWidth = getGraphicStrokeWidth(line)

  insertFootprintRoute({
    ctx,
    componentId,
    layer,
    renderLayer,
    route: [startPos, endPos],
    strokeWidth,
    courtyardRoutes,
  })
}

/**
 * Creates a footprint rectangle graphic on the matching output layer type
 */
export function createFootprintRect(params: {
  ctx: ConverterContext
  rect: any
  footprintReference?: string
  componentId: string
  footprintPlacement: FootprintPlacement
  courtyardRoutes: CourtyardRoute[]
}) {
  const { ctx, rect, componentId, footprintPlacement, courtyardRoutes } = params
  if (!ctx.k2cMatPcb) return

  const renderLayer = mapKicadLayerToPcbRenderLayer(rect.layer)
  const [copperLayer] = getLayerRefsFromLayers(rect.layer, ctx.kicadPcb)
  if (
    !renderLayer ||
    (!copperLayer && !isPcbAnnotationRenderLayer(renderLayer))
  ) {
    return
  }

  const start = rect.start || { x: 0, y: 0 }
  const end = rect.end || { x: 0, y: 0 }
  const center = {
    x: (start.x + end.x) / 2,
    y: (start.y + end.y) / 2,
  }

  // Rotate rectangle center by component rotation (negated for Y-axis flip)
  const rotatedCenter = rotatePoint({
    point: center,
    ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
  })

  // Apply component position
  const centerKicadPos = {
    x: footprintPlacement.kicadComponentPos.x + rotatedCenter.x,
    y: footprintPlacement.kicadComponentPos.y + rotatedCenter.y,
  }

  // Transform to Circuit JSON coordinates
  const centerPos = applyToPoint(ctx.k2cMatPcb, centerKicadPos)

  const layer = mapTextLayer(rect.layer)
  const width = Math.abs(end.x - start.x)
  const height = Math.abs(end.y - start.y)
  const strokeWidth = getGraphicStrokeWidth(rect, copperLayer ? 0 : undefined)
  const normalizedRotation = normalizeRotationDegrees(
    footprintPlacement.componentCcwRotationDegrees,
  )

  if (copperLayer) {
    if (rect.fill !== true && strokeWidth > 0) {
      ctx.warnings ??= []
      ctx.warnings.push(
        `Footprint ${params.footprintReference ?? componentId}: copper rectangle outline stroke (${strokeWidth}mm) on ${rect.layer?.names.join(" ")} is not supported and was not imported.`,
      )
    }
    if (rect.fill !== true || width <= 0 || height <= 0) return

    const copperWidth = width + strokeWidth
    const copperHeight = height + strokeWidth
    const rightAngleTurns = getRightAngleTurns(normalizedRotation)
    if (rightAngleTurns !== null) {
      const swapAxes = Math.abs(rightAngleTurns) % 2 === 1
      const copperRect: Omit<PcbSmtPadRect, "type" | "pcb_smtpad_id"> = {
        pcb_component_id: componentId,
        shape: "rect",
        x: centerPos.x,
        y: centerPos.y,
        width: swapAxes ? copperHeight : copperWidth,
        height: swapAxes ? copperWidth : copperHeight,
        layer: copperLayer,
        port_hints: [],
      }
      ctx.db.pcb_smtpad.insert(copperRect)
    } else {
      const copperRect: Omit<PcbSmtPadRotatedRect, "type" | "pcb_smtpad_id"> = {
        pcb_component_id: componentId,
        shape: "rotated_rect",
        x: centerPos.x,
        y: centerPos.y,
        width: copperWidth,
        height: copperHeight,
        ccw_rotation: normalizedRotation,
        layer: copperLayer,
        port_hints: [],
      }
      ctx.db.pcb_smtpad.insert(copperRect)
    }

    const maskWarning =
      "Copper footprint rectangle solder-mask coverage is not imported."
    ctx.warnings ??= []
    if (!ctx.warnings.includes(maskWarning)) {
      ctx.warnings.push(maskWarning)
    }
    if (ctx.stats) {
      ctx.stats.pads = (ctx.stats.pads ?? 0) + 1
    }
    return
  }

  if (renderLayer.endsWith("_courtyard")) {
    ctx.db.pcb_courtyard_rect.insert({
      pcb_component_id: componentId,
      center: centerPos,
      width,
      height,
      layer,
      ccw_rotation: normalizedRotation,
    })
    return
  }

  if (renderLayer.endsWith("_silkscreen") && rect.fill === true) {
    ctx.db.pcb_silkscreen_rect.insert({
      pcb_component_id: componentId,
      center: centerPos,
      width,
      height,
      layer,
      stroke_width: strokeWidth,
      is_filled: true,
      has_stroke: strokeWidth > 0,
      ...(normalizedRotation ? { ccw_rotation: normalizedRotation } : {}),
    })
    return
  }

  const { componentCcwRotationDegrees } = footprintPlacement
  if (
    renderLayer.endsWith("_fabrication_note") &&
    componentCcwRotationDegrees % 90 === 0
  ) {
    // Fabrication rectangles are axis-aligned; quarter turns exchange axes.
    const swapAxes = componentCcwRotationDegrees % 180 !== 0
    ctx.db.pcb_fabrication_note_rect.insert({
      pcb_component_id: componentId,
      center: centerPos,
      width: swapAxes ? height : width,
      height: swapAxes ? width : height,
      layer,
      stroke_width: strokeWidth,
      is_filled: rect.fill?.filled === true,
      has_stroke: true,
    })
    return
  }

  if (renderLayer.endsWith("_fabrication_note") && rect.fill === true) {
    ;(ctx.warnings ??= []).push(
      `Component ${componentId}: fabrication rectangle at ${componentCcwRotationDegrees}° is imported as an outline because rotated fills are not supported.`,
    )
  }

  const corners = [
    { x: start.x, y: start.y },
    { x: end.x, y: start.y },
    { x: end.x, y: end.y },
    { x: start.x, y: end.y },
    { x: start.x, y: start.y },
  ]
  const route = corners.map((point) => {
    const rotated = rotatePoint({
      point,
      ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
    })
    const kicadPos = {
      x: footprintPlacement.kicadComponentPos.x + rotated.x,
      y: footprintPlacement.kicadComponentPos.y + rotated.y,
    }
    return applyToPoint(ctx.k2cMatPcb!, kicadPos)
  })

  insertFootprintRoute({
    ctx,
    componentId,
    layer,
    renderLayer,
    route,
    strokeWidth,
    courtyardRoutes,
  })
}

/**
 * Creates a footprint circle graphic on the matching output layer type
 */
export function createFootprintCircle(params: {
  ctx: ConverterContext
  circle: FpCircle
  componentId: string
  footprintPlacement: FootprintPlacement
  courtyardRoutes: CourtyardRoute[]
}) {
  const { ctx, circle, componentId, footprintPlacement, courtyardRoutes } =
    params
  if (!ctx.k2cMatPcb) return

  const renderLayer = mapKicadLayerToPcbRenderLayer(circle.layer)
  if (!isPcbAnnotationRenderLayer(renderLayer)) return

  const center = circle.center || { x: 0, y: 0 }
  const end = circle.end || { x: 0, y: 0 }

  // Calculate radius (distance from center to end point)
  const radius = Math.sqrt((end.x - center.x) ** 2 + (end.y - center.y) ** 2)

  // Rotate center by component rotation (negated for Y-axis flip)
  const rotatedCenter = rotatePoint({
    point: center,
    ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
  })

  // Apply component position
  const centerKicadPos = {
    x: footprintPlacement.kicadComponentPos.x + rotatedCenter.x,
    y: footprintPlacement.kicadComponentPos.y + rotatedCenter.y,
  }

  // Transform to Circuit JSON coordinates
  const centerPos = applyToPoint(ctx.k2cMatPcb, centerKicadPos)

  const layer = mapTextLayer(circle.layer)
  const strokeWidth = getGraphicStrokeWidth(circle)

  if (renderLayer.endsWith("_courtyard")) {
    ctx.db.pcb_courtyard_circle.insert({
      pcb_component_id: componentId,
      center: centerPos,
      radius,
      layer,
    })
    return
  }

  if (renderLayer.endsWith("_silkscreen")) {
    ctx.db.pcb_silkscreen_circle.insert({
      pcb_component_id: componentId,
      center: centerPos,
      radius,
      layer,
      stroke_width: strokeWidth,
      is_filled: circle.fill === true,
    })
    return
  }

  // Circuit JSON does not currently have a fabrication-note circle primitive.
  const numPoints = 16
  const circleRoute: Array<{ x: number; y: number }> = []
  for (let i = 0; i <= numPoints; i++) {
    const angle = (i / numPoints) * 2 * Math.PI
    const x = centerPos.x + radius * Math.cos(angle)
    const y = centerPos.y + radius * Math.sin(angle)
    circleRoute.push({ x, y })
  }

  insertFootprintRoute({
    ctx,
    componentId,
    layer,
    renderLayer,
    route: circleRoute,
    strokeWidth,
    courtyardRoutes,
  })
}

/**
 * Calculates the center and radius of a circle passing through three points
 */
function calculateArcCenter(params: {
  start: Point
  mid: Point
  end: Point
}): { center: { x: number; y: number }; radius: number } | null {
  const { start, mid, end } = params
  const ax = start.x - mid.x
  const ay = start.y - mid.y
  const bx = mid.x - end.x
  const by = mid.y - end.y

  const denom = 2 * (ax * by - ay * bx)

  // Points are collinear
  if (Math.abs(denom) < 1e-10) {
    return null
  }

  const d1 =
    start.x * start.x + start.y * start.y - mid.x * mid.x - mid.y * mid.y
  const d2 = mid.x * mid.x + mid.y * mid.y - end.x * end.x - end.y * end.y

  const cx = (d1 * by - d2 * ay) / denom
  const cy = (ax * d2 - bx * d1) / denom

  const radius = Math.sqrt((start.x - cx) ** 2 + (start.y - cy) ** 2)

  return { center: { x: cx, y: cy }, radius }
}

/**
 * Creates a footprint arc graphic on the matching output layer type
 */
export function createFootprintArc(params: {
  ctx: ConverterContext
  arc: FpArc
  componentId: string
  footprintPlacement: FootprintPlacement
  courtyardRoutes: CourtyardRoute[]
}) {
  const { ctx, arc, componentId, footprintPlacement, courtyardRoutes } = params
  if (!ctx.k2cMatPcb) return

  const renderLayer = mapKicadLayerToPcbRenderLayer(arc.layer)
  if (!isPcbAnnotationRenderLayer(renderLayer)) return

  const start = arc.start || { x: 0, y: 0 }
  const mid = arc.mid || { x: 0, y: 0 }
  const end = arc.end || { x: 0, y: 0 }

  // Rotate arc points by component rotation (negated for Y-axis flip)
  const rotatedStart = rotatePoint({
    point: start,
    ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
  })
  const rotatedMid = rotatePoint({
    point: mid,
    ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
  })
  const rotatedEnd = rotatePoint({
    point: end,
    ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
  })

  // Apply component position - these are now in KiCad global coordinates
  const startKicadPos = {
    x: footprintPlacement.kicadComponentPos.x + rotatedStart.x,
    y: footprintPlacement.kicadComponentPos.y + rotatedStart.y,
  }
  const midKicadPos = {
    x: footprintPlacement.kicadComponentPos.x + rotatedMid.x,
    y: footprintPlacement.kicadComponentPos.y + rotatedMid.y,
  }
  const endKicadPos = {
    x: footprintPlacement.kicadComponentPos.x + rotatedEnd.x,
    y: footprintPlacement.kicadComponentPos.y + rotatedEnd.y,
  }

  const layer = mapTextLayer(arc.layer)
  const strokeWidth = arc.stroke?.width || arc.width || 0.12

  // Calculate the arc center and radius IN KICAD SPACE (before coordinate transformation)
  const arcInfo = calculateArcCenter({
    start: startKicadPos,
    mid: midKicadPos,
    end: endKicadPos,
  })

  if (!arcInfo) {
    // If points are collinear, fall back to straight line
    const startPos = applyToPoint(ctx.k2cMatPcb, startKicadPos)
    const endPos = applyToPoint(ctx.k2cMatPcb, endKicadPos)
    insertFootprintRoute({
      ctx,
      componentId,
      layer,
      renderLayer,
      route: [startPos, endPos],
      strokeWidth,
      courtyardRoutes,
    })
    return
  }

  const { center, radius } = arcInfo

  // Calculate angles for start, mid, and end points IN KICAD SPACE
  const startAngle = Math.atan2(
    startKicadPos.y - center.y,
    startKicadPos.x - center.x,
  )
  const midAngle = Math.atan2(
    midKicadPos.y - center.y,
    midKicadPos.x - center.x,
  )
  const endAngle = Math.atan2(
    endKicadPos.y - center.y,
    endKicadPos.x - center.x,
  )

  // Determine arc direction (clockwise or counter-clockwise)
  // by checking if mid angle is between start and end angles
  let sweepAngle = endAngle - startAngle
  let midSweep = midAngle - startAngle

  // Normalize angles to [-π, π]
  while (sweepAngle > Math.PI) sweepAngle -= 2 * Math.PI
  while (sweepAngle < -Math.PI) sweepAngle += 2 * Math.PI
  while (midSweep > Math.PI) midSweep -= 2 * Math.PI
  while (midSweep < -Math.PI) midSweep += 2 * Math.PI

  // Check if we need to go the long way around
  const isCCW = sweepAngle > 0
  const midIsBetween =
    (isCCW && midSweep > 0 && midSweep < sweepAngle) ||
    (!isCCW && midSweep < 0 && midSweep > sweepAngle)

  if (!midIsBetween) {
    // Take the long way around
    sweepAngle =
      sweepAngle > 0 ? sweepAngle - 2 * Math.PI : sweepAngle + 2 * Math.PI
  }

  // Calculate arc length
  const arcLength = Math.abs(radius * sweepAngle)

  // Create segments at 0.1mm resolution (Circuit JSON is in mm)
  const segmentLength = 0.1
  const numSegments = Math.max(2, Math.ceil(arcLength / segmentLength))

  const arcRoute: Array<{ x: number; y: number }> = []

  // Generate arc points in KiCad space, THEN transform to Circuit JSON space
  for (let i = 0; i <= numSegments; i++) {
    const t = i / numSegments
    const angle = startAngle + sweepAngle * t
    const kicadPoint = {
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    }
    // Transform each point to Circuit JSON coordinates
    const cjPoint = applyToPoint(ctx.k2cMatPcb, kicadPoint)
    arcRoute.push(cjPoint)
  }

  insertFootprintRoute({
    ctx,
    componentId,
    layer,
    renderLayer,
    route: arcRoute,
    strokeWidth,
    courtyardRoutes,
  })
}

export function createFootprintPoly(params: {
  ctx: ConverterContext
  poly: FpPoly
  footprintReference: string
  componentId: string
  footprintPlacement: FootprintPlacement
  courtyardRoutes: CourtyardRoute[]
}) {
  const { ctx, poly, componentId, footprintPlacement, courtyardRoutes } = params
  if (!ctx.k2cMatPcb) return

  const renderLayer = mapKicadLayerToPcbRenderLayer(poly.layer)
  const [copperLayer] = getLayerRefsFromLayers(poly.layer, ctx.kicadPcb)
  if (
    !renderLayer ||
    (!copperLayer && !isPcbAnnotationRenderLayer(renderLayer))
  ) {
    return
  }

  const strokeWidth = getGraphicStrokeWidth(poly, copperLayer ? 0 : undefined)
  if (copperLayer) {
    if (strokeWidth > 0) {
      ctx.warnings ??= []
      ctx.warnings.push(
        `Footprint ${params.footprintReference}: copper polygon outline stroke (${strokeWidth}mm) on ${poly.layer?.names.join(" ")} is not supported and was not imported.`,
      )
    }
    if (!poly.fill?.filled) return
  }

  const points: Point[] = []
  for (const point of poly.points?.points ?? []) {
    if (point instanceof Xy) {
      points.push({ x: point.x, y: point.y })
    } else if (
      point instanceof PtsArc &&
      point.start &&
      point.mid &&
      point.end
    ) {
      points.push(
        ...approximateArcPoints({
          start: point.start,
          mid: point.mid,
          end: point.end,
        }),
      )
    }
  }
  if (points.length === 0 || (copperLayer && points.length < 3)) return

  const transformedPts = points.map((point) => {
    const rotated = rotatePoint({
      point,
      ccwRotationDegrees: -footprintPlacement.componentCcwRotationDegrees,
    })
    const kicadPos = {
      x: footprintPlacement.kicadComponentPos.x + rotated.x,
      y: footprintPlacement.kicadComponentPos.y + rotated.y,
    }
    return applyToPoint(ctx.k2cMatPcb!, kicadPos)
  })

  if (copperLayer) {
    const copperPolygon: Omit<PcbSmtPadPolygon, "type" | "pcb_smtpad_id"> = {
      pcb_component_id: componentId,
      shape: "polygon",
      points: transformedPts,
      layer: copperLayer,
      port_hints: [],
    }
    ctx.db.pcb_smtpad.insert(copperPolygon)
    const maskWarning =
      "Copper footprint polygon solder-mask coverage is not imported."
    ctx.warnings ??= []
    if (!ctx.warnings.includes(maskWarning)) {
      ctx.warnings.push(maskWarning)
    }
    if (ctx.stats) {
      ctx.stats.pads = (ctx.stats.pads ?? 0) + 1
    }
    return
  }

  const layer = mapTextLayer(poly.layer)

  if (renderLayer.endsWith("_courtyard")) {
    courtyardRoutes.push({
      layer,
      route: [...transformedPts, transformedPts[0]!],
    })
    return
  }

  insertFootprintRoute({
    ctx,
    componentId,
    layer,
    renderLayer,
    route: transformedPts,
    strokeWidth,
    courtyardRoutes,
  })
}
