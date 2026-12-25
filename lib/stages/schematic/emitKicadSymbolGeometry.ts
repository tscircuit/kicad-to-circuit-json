import type {
  Point,
  SchematicArc,
  SchematicCircle,
  SchematicLine,
  SchematicPath,
} from "circuit-json"
import type {
  SchematicSymbol,
  SymbolArc,
  SymbolCircle,
  SymbolPin,
  SymbolPolyline,
  SymbolRectangle,
  SymbolText,
} from "kicadts"
import {
  applyToPoint,
  compose,
  type Matrix,
  rotateDEG,
  scale,
  translate,
} from "transformation-matrix"
import type { ConverterContext } from "../../types"
import { parseKicadOverlineText } from "../../utils/parse-kicad-overline-text"
import { getKicadTextColor } from "./utils/getKicadTextColor"
import { getPinDecorationSizes } from "./utils/getPinDecorationSizes"
import { getPinGraphicStyleShapes } from "./utils/getPinGraphicStyleShapes"
import { getPinTextPlacements } from "./utils/getPinTextPlacements"
import { getSchematicFontSize } from "./utils/getSchematicFontSize"
import { getSymbolFieldTextPlacement } from "./utils/getSymbolFieldTextPlacement"

const SYMBOL_STROKE_COLOR = "rgb(132, 0, 0)"
const SYMBOL_FILL_COLOR = "rgb(255, 255, 194)"
const SCHEMATIC_ARC_ANGLE_FRAME = scale(1, -1)
// The pin name offset of a symbol that does not write one.
const DEFAULT_PIN_NAME_OFFSET_MM = 0.508
// KiCad leaves this much room between a pin line and the text beside it. The
// text is attached that far from the pin line, plus half the width of the pin
// line and half the width of the strokes of the text. Both have the default
// line width of the schematic. A project that sets its own is not read.
const PIN_TEXT_CLEARANCE_MM = 0.1016
const DEFAULT_LINE_WIDTH_MM = 0.1524
const PIN_TEXT_DISTANCE_BESIDE_PIN_MM =
  PIN_TEXT_CLEARANCE_MM + DEFAULT_LINE_WIDTH_MM

type ShapeChild = {
  token: string
  x?: number
  y?: number
  value?: number
  width?: number
  type?: string
}

type SymbolGeometryParams = {
  ctx: ConverterContext
  instance: SchematicSymbol
  unit: number
  librarySymbol: SchematicSymbol
  schematicComponentId: string
  componentCenter: Point
}

type SymbolPartsParams = {
  librarySymbol: SchematicSymbol
  instance: SchematicSymbol
  unit: number
}

type SymbolGeometryResult = {
  size: { width: number; height: number }
}

/**
 * A library symbol keeps its drawing in sub-symbols named
 * <name>_<unit>_<bodyStyle>. Unit 0 is drawn for every unit and body style 0
 * for every body style.
 */
const getSubSymbolUnitAndBodyStyle = (
  subSymbol: SchematicSymbol,
): { unit: number; bodyStyle: number } | null => {
  const unitAndBodyStyle = subSymbol.libraryId?.match(/_(\d+)_(\d+)$/)
  if (!unitAndBodyStyle) return null

  return {
    unit: Number(unitAndBodyStyle[1]),
    bodyStyle: Number(unitAndBodyStyle[2]),
  }
}

/**
 * The number of units of a library symbol: the highest unit number among its
 * sub-symbols. This is how KiCad counts them, so a symbol whose only
 * sub-symbols are units 1 and 3 has three units.
 */
export const getSymbolUnitCount = (librarySymbol: SchematicSymbol): number =>
  Math.max(
    0,
    ...librarySymbol.subSymbols.map(
      (subSymbol) => getSubSymbolUnitAndBodyStyle(subSymbol)?.unit ?? 0,
    ),
  )

/**
 * The parts of a library symbol that are drawn for a placed symbol. The unit
 * is the one of the instance the symbol is drawn from, which need not be the
 * unit the symbol itself has in the file.
 */
export const getApplicableSymbolParts = ({
  librarySymbol,
  instance,
  unit,
}: SymbolPartsParams): SchematicSymbol[] => {
  const bodyStyle = instance.bodyStyle ?? 1
  const applicableSubSymbols = librarySymbol.subSymbols.filter((subSymbol) => {
    const subSymbolPart = getSubSymbolUnitAndBodyStyle(subSymbol)
    if (!subSymbolPart) return true

    return (
      (subSymbolPart.unit === 0 || subSymbolPart.unit === unit) &&
      (subSymbolPart.bodyStyle === 0 || subSymbolPart.bodyStyle === bodyStyle)
    )
  })

  return [librarySymbol, ...applicableSubSymbols]
}

export const getPinsForSymbolInstance = ({
  librarySymbol,
  instance,
  unit,
}: SymbolPartsParams): SymbolPin[] =>
  getApplicableSymbolParts({ librarySymbol, instance, unit }).flatMap(
    (symbolPart) => symbolPart.pins,
  )

/**
 * The rotation and mirroring of a placed symbol, without its position and
 * scale.
 */
export const createSymbolOrientationTransform = (
  instance: SchematicSymbol,
): Matrix => {
  const mirrorX = instance.mirror === "y" ? -1 : 1
  const mirrorY = instance.mirror === "x" ? -1 : 1

  return compose(
    // compose applies the rightmost matrix first. KiCad rotates symbol
    // geometry before applying the instance mirror.
    scale(mirrorX, mirrorY),
    rotateDEG(instance.at?.angle ?? 0),
  )
}

export const createSymbolTransform = (
  instance: SchematicSymbol,
  componentCenter: Point,
  scaleFactor: number,
): Matrix =>
  compose(
    translate(componentCenter.x, componentCenter.y),
    scale(scaleFactor),
    createSymbolOrientationTransform(instance),
  )

export const emitKicadSymbolGeometry = ({
  ctx,
  instance,
  unit,
  librarySymbol,
  schematicComponentId,
  componentCenter,
}: SymbolGeometryParams): SymbolGeometryResult => {
  if (!ctx.k2cMatSch) return { size: { width: 1, height: 1 } }

  const symbolParts = getApplicableSymbolParts({
    librarySymbol,
    instance,
    unit,
  })
  const scaleFactor = Math.abs(ctx.k2cMatSch.a || 1 / 15)
  const transform = createSymbolTransform(
    instance,
    componentCenter,
    scaleFactor,
  )
  const transformedBoundsPoints: Point[] = []
  const trackPoint = (point: Point): Point => {
    transformedBoundsPoints.push(point)
    return point
  }
  const transformPoint = (point: Point): Point =>
    trackPoint(applyToPoint(transform, point))

  const polylines = symbolParts.flatMap((symbolPart) => symbolPart.polylines)
  const rectangles = symbolParts.flatMap((symbolPart) => symbolPart.rectangles)
  const circles = symbolParts.flatMap((symbolPart) => symbolPart.circles)
  const arcs = symbolParts.flatMap((symbolPart) => symbolPart.arcs)
  const emitFillableGeometry = (layer: "background" | "foreground") => {
    const belongsToLayer = (fillType: string | undefined) =>
      (fillType === "background") === (layer === "background")

    for (const polyline of polylines) {
      if (belongsToLayer(polyline.fill?.type)) {
        emitPolyline({
          ctx,
          schematicComponentId,
          polyline,
          transformPoint,
          scaleFactor,
        })
      }
    }
    for (const rectangle of rectangles) {
      if (belongsToLayer(getShapeFillType(rectangle))) {
        emitRectangle({
          ctx,
          schematicComponentId,
          rectangle,
          transformPoint,
          scaleFactor,
        })
      }
    }
    for (const circle of circles) {
      if (belongsToLayer(getShapeFillType(circle))) {
        emitCircle({
          ctx,
          schematicComponentId,
          circle,
          transform,
          transformPoint,
          scaleFactor,
        })
      }
    }
    for (const arc of arcs) {
      if (belongsToLayer(getShapeFillType(arc))) {
        emitArc({
          ctx,
          schematicComponentId,
          arc,
          transformPoint,
          scaleFactor,
        })
      }
    }
  }

  emitFillableGeometry("background")

  for (const pin of symbolParts.flatMap((symbolPart) => symbolPart.pins)) {
    if (!pin.at) continue
    const pinStart = transformPoint(pin.at)
    if (pin.hidden || !pin.length) continue

    const pinAngle = ((pin.at.angle ?? 0) * Math.PI) / 180
    const pinEnd = transformPoint({
      x: pin.at.x + Math.cos(pinAngle) * pin.length,
      y: pin.at.y + Math.sin(pinAngle) * pin.length,
    })
    emitPinLineAndMarks({
      ctx,
      schematicComponentId,
      pin,
      pinStart,
      pinEnd,
      trackPoint,
      scaleFactor,
    })
    emitPinTexts({
      ctx,
      pin,
      pinStart,
      pinEnd,
      scaleFactor,
      pinNamesHidden: librarySymbol.pinNames?.hide === true,
      pinNumbersHidden: librarySymbol.pinNumbers?.hide === true,
      pinNameOffset:
        librarySymbol.pinNames?.offset ?? DEFAULT_PIN_NAME_OFFSET_MM,
    })
  }

  emitFillableGeometry("foreground")

  for (const text of symbolParts.flatMap((symbolPart) => symbolPart.texts)) {
    emitSymbolText({ ctx, instance, text, transform, scaleFactor })
  }

  if (transformedBoundsPoints.length === 0) {
    return { size: { width: 1, height: 1 } }
  }

  const xs = transformedBoundsPoints.map((point) => point.x)
  const ys = transformedBoundsPoints.map((point) => point.y)
  return {
    size: {
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
  }
}

const emitPolyline = (params: {
  ctx: ConverterContext
  schematicComponentId: string
  polyline: SymbolPolyline
  transformPoint: (point: Point) => Point
  scaleFactor: number
}) => {
  const { ctx, schematicComponentId, polyline, transformPoint, scaleFactor } =
    params
  const points =
    polyline.points?.points.flatMap((point) =>
      "x" in point && "y" in point
        ? [transformPoint({ x: point.x, y: point.y })]
        : [],
    ) ?? []
  if (points.length < 2) return

  const fillType = polyline.fill?.type
  const isFilled = fillType !== undefined && fillType !== "none"
  if (isFilled) {
    insertPath(
      ctx,
      schematicComponentId,
      points,
      toStrokeWidth(polyline.stroke?.width, scaleFactor),
      polyline.stroke?.type === "dash",
      true,
      fillType === "background" ? SYMBOL_FILL_COLOR : SYMBOL_STROKE_COLOR,
    )
    return
  }

  insertPath(
    ctx,
    schematicComponentId,
    points,
    toStrokeWidth(polyline.stroke?.width, scaleFactor),
    polyline.stroke?.type === "dash",
    false,
  )
}

const emitRectangle = (params: {
  ctx: ConverterContext
  schematicComponentId: string
  rectangle: SymbolRectangle
  transformPoint: (point: Point) => Point
  scaleFactor: number
}) => {
  const { ctx, schematicComponentId, rectangle, transformPoint, scaleFactor } =
    params
  const start = getShapePoint(rectangle, "start")
  const end = getShapePoint(rectangle, "end")
  if (!start || !end) return

  const points = [
    transformPoint(start),
    transformPoint({ x: end.x, y: start.y }),
    transformPoint(end),
    transformPoint({ x: start.x, y: end.y }),
    transformPoint(start),
  ]
  const fillType = getShapeFillType(rectangle)
  const isFilled = fillType !== undefined && fillType !== "none"
  insertPath(
    ctx,
    schematicComponentId,
    points,
    toStrokeWidth(getShapeStroke(rectangle)?.width, scaleFactor),
    getShapeStroke(rectangle)?.type === "dash",
    isFilled,
    isFilled
      ? fillType === "background"
        ? SYMBOL_FILL_COLOR
        : SYMBOL_STROKE_COLOR
      : undefined,
  )
}

const emitCircle = (params: {
  ctx: ConverterContext
  schematicComponentId: string
  circle: SymbolCircle
  transform: Matrix
  transformPoint: (point: Point) => Point
  scaleFactor: number
}) => {
  const {
    ctx,
    schematicComponentId,
    circle,
    transform,
    transformPoint,
    scaleFactor,
  } = params
  const center = getShapePoint(circle, "center")
  const radius = getShapeNumber(circle, "radius")
  if (!center || radius === undefined) return

  const transformedCenter = transformPoint(center)
  transformPoint({ x: center.x + radius, y: center.y })
  const fillType = getShapeFillType(circle)
  const isFilled = fillType !== undefined && fillType !== "none"
  const circleData: Omit<SchematicCircle, "type" | "schematic_circle_id"> = {
    schematic_component_id: schematicComponentId,
    center: transformedCenter,
    radius: radius * Math.hypot(transform.a, transform.b),
    stroke_width: toStrokeWidth(getShapeStroke(circle)?.width, scaleFactor),
    color: SYMBOL_STROKE_COLOR,
    is_filled: isFilled,
    fill_color: isFilled
      ? fillType === "background"
        ? SYMBOL_FILL_COLOR
        : SYMBOL_STROKE_COLOR
      : undefined,
    is_dashed: getShapeStroke(circle)?.type === "dash",
  }
  ctx.db.schematic_circle.insert(circleData)
}

const emitArc = (params: {
  ctx: ConverterContext
  schematicComponentId: string
  arc: SymbolArc
  transformPoint: (point: Point) => Point
  scaleFactor: number
}) => {
  const { ctx, schematicComponentId, arc, transformPoint, scaleFactor } = params
  const start = getShapePoint(arc, "start")
  const mid = getShapePoint(arc, "mid")
  const end = getShapePoint(arc, "end")
  if (!start || !mid || !end) return

  const transformedStart = transformPoint(start)
  const transformedMid = transformPoint(mid)
  const transformedEnd = transformPoint(end)
  const geometry = getArcGeometry(
    transformedStart,
    transformedMid,
    transformedEnd,
  )

  if (!geometry) {
    insertPath(
      ctx,
      schematicComponentId,
      [transformedStart, transformedMid, transformedEnd],
      toStrokeWidth(getShapeStroke(arc)?.width, scaleFactor),
      getShapeStroke(arc)?.type === "dash",
      false,
    )
    return
  }

  const fillType = getShapeFillType(arc)
  if (fillType !== undefined && fillType !== "none") {
    // Circuit JSON arcs do not carry fill data, so emit the filled segment as
    // a closed path and retain the arc element for its curved stroke.
    const filledArcPoints = getFilledArcPathPoints(geometry, transformedMid)
    filledArcPoints[0] = transformedStart
    filledArcPoints[filledArcPoints.length - 1] = transformedEnd
    insertPath(
      ctx,
      schematicComponentId,
      filledArcPoints,
      toStrokeWidth(getShapeStroke(arc)?.width, scaleFactor),
      getShapeStroke(arc)?.type === "dash",
      true,
      fillType === "background" ? SYMBOL_FILL_COLOR : SYMBOL_STROKE_COLOR,
    )
  }

  const arcData: Omit<SchematicArc, "type" | "schematic_arc_id"> = {
    schematic_component_id: schematicComponentId,
    ...geometry,
    stroke_width: toStrokeWidth(getShapeStroke(arc)?.width, scaleFactor),
    color: SYMBOL_STROKE_COLOR,
    is_dashed: getShapeStroke(arc)?.type === "dash",
  }
  ctx.db.schematic_arc.insert(arcData)
}

const emitSymbolText = (params: {
  ctx: ConverterContext
  instance: SchematicSymbol
  text: SymbolText
  transform: Matrix
  scaleFactor: number
}) => {
  const { ctx, instance, text, transform, scaleFactor } = params
  if (!text.value || text.effects?.hiddenText) return

  const label = parseKicadOverlineText(text.value)
  const placement = getSymbolFieldTextPlacement({
    instance,
    property: text,
    // Library graphic text uses tenths of a degree, unlike fields.
    angle: (text.at?.angle ?? 0) / 10,
  })
  ctx.db.schematic_text.insert({
    text: label.text,
    ...(label.textParts ? { text_parts: label.textParts } : {}),
    font_size: Math.max(
      0.05,
      getSchematicFontSize({
        kicadTextSize: getKicadTextSize(text.effects),
        scaleFactor,
      }),
    ),
    position: applyToPoint(transform, text.at ?? { x: 0, y: 0 }),
    ...placement,
    color: getKicadTextColor({
      font: text.effects?.font,
      themeColor: SYMBOL_STROKE_COLOR,
    }),
  })
}

const emitPinLineAndMarks = (params: {
  ctx: ConverterContext
  schematicComponentId: string
  pin: SymbolPin
  pinStart: Point
  pinEnd: Point
  /** Counts a point of a mark in the size of the symbol */
  trackPoint: (point: Point) => Point
  scaleFactor: number
}) => {
  const {
    ctx,
    schematicComponentId,
    pin,
    pinStart,
    pinEnd,
    trackPoint,
    scaleFactor,
  } = params
  const decorationSizes = getPinDecorationSizes({
    pin,
    kicadProject: ctx.kicadProject,
  })
  const pinShapes = getPinGraphicStyleShapes({
    pinGraphicStyle: pin.pinGraphicStyle,
    pinStart,
    pinEnd,
    externalSize: decorationSizes.externalSizeMm * scaleFactor,
    internalSize: decorationSizes.internalSizeMm * scaleFactor,
  })

  insertLine(
    ctx,
    schematicComponentId,
    pinShapes.pinLine.start,
    pinShapes.pinLine.end,
    null,
    false,
  )
  // The marks are shapes drawn for the symbol, so they count in its size like
  // the pin line and the body.
  for (const circle of pinShapes.circles) {
    trackPoint({ x: circle.center.x - circle.radius, y: circle.center.y })
    trackPoint({ x: circle.center.x + circle.radius, y: circle.center.y })
    trackPoint({ x: circle.center.x, y: circle.center.y - circle.radius })
    trackPoint({ x: circle.center.x, y: circle.center.y + circle.radius })
    const circleData: Omit<SchematicCircle, "type" | "schematic_circle_id"> = {
      schematic_component_id: schematicComponentId,
      center: circle.center,
      radius: circle.radius,
      stroke_width: null,
      color: SYMBOL_STROKE_COLOR,
      is_filled: false,
      is_dashed: false,
    }
    ctx.db.schematic_circle.insert(circleData)
  }
  for (const polyline of pinShapes.polylines) {
    for (const point of polyline) trackPoint(point)
    insertPath(ctx, schematicComponentId, polyline, null, false, false)
  }
}

const emitPinTexts = (params: {
  ctx: ConverterContext
  pin: SymbolPin
  pinStart: Point
  pinEnd: Point
  scaleFactor: number
  pinNamesHidden: boolean
  pinNumbersHidden: boolean
  pinNameOffset: number
}) => {
  const {
    ctx,
    pin,
    pinStart,
    pinEnd,
    scaleFactor,
    pinNamesHidden,
    pinNumbersHidden,
    pinNameOffset,
  } = params
  if (pinStart.x === pinEnd.x && pinStart.y === pinEnd.y) return

  let pinNumber = pin.numberString
  if (pinNumbersHidden) pinNumber = undefined
  let pinName = pin.name
  if (pinNamesHidden || pinName === "~") pinName = undefined
  const placements = getPinTextPlacements({
    pinStart,
    pinEnd,
    pinNameOffset: pinNameOffset * scaleFactor,
    distanceBesidePin: PIN_TEXT_DISTANCE_BESIDE_PIN_MM * scaleFactor,
    isNameDrawn: Boolean(pinName),
  })

  if (pinNumber) {
    ctx.db.schematic_text.insert({
      text: pinNumber,
      font_size: Math.max(
        0.05,
        getSchematicFontSize({
          kicadTextSize: getKicadTextSize(pin._sxNumber?.effects),
          scaleFactor,
        }),
      ),
      ...placements.number,
      color: SYMBOL_STROKE_COLOR,
    })
  }

  if (pinName) {
    const pinNameLabel = parseKicadOverlineText(pinName)
    ctx.db.schematic_text.insert({
      text: pinNameLabel.text,
      text_parts: pinNameLabel.textParts,
      font_size: Math.max(
        0.05,
        getSchematicFontSize({
          kicadTextSize: getKicadTextSize(pin._sxName?.effects),
          scaleFactor,
        }),
      ),
      ...placements.name,
      color: "rgb(0, 100, 100)",
    })
  }
}

const insertLine = (
  ctx: ConverterContext,
  schematicComponentId: string,
  start: Point,
  end: Point,
  strokeWidth: number | null,
  isDashed: boolean,
) => {
  const lineData: Omit<SchematicLine, "type" | "schematic_line_id"> = {
    schematic_component_id: schematicComponentId,
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    stroke_width: strokeWidth,
    color: SYMBOL_STROKE_COLOR,
    is_dashed: isDashed,
  }
  ctx.db.schematic_line.insert(lineData)
}

const insertPath = (
  ctx: ConverterContext,
  schematicComponentId: string,
  points: Point[],
  strokeWidth: number | null,
  isDashed: boolean,
  isFilled: boolean,
  fillColor?: string,
) => {
  const pathData: Omit<SchematicPath, "type" | "schematic_path_id"> = {
    schematic_component_id: schematicComponentId,
    points,
    stroke_width: strokeWidth,
    stroke_color: SYMBOL_STROKE_COLOR,
    is_dashed: isDashed,
    is_filled: isFilled,
    fill_color: fillColor,
  }
  ctx.db.schematic_path.insert(pathData)
}

const getShapeChildren = (shape: { getChildren(): unknown[] }) =>
  shape.getChildren() as ShapeChild[]

const getShapeChild = (
  shape: { getChildren(): unknown[] },
  token: string,
): ShapeChild | undefined =>
  getShapeChildren(shape).find((child) => child.token === token)

const getShapePoint = (
  shape: { getChildren(): unknown[] },
  token: string,
): Point | undefined => {
  const child = getShapeChild(shape, token)
  if (child?.x === undefined || child.y === undefined) return undefined
  return { x: child.x, y: child.y }
}

const getShapeNumber = (
  shape: { getChildren(): unknown[] },
  token: string,
): number | undefined => getShapeChild(shape, token)?.value

const getShapeStroke = (shape: {
  getChildren(): unknown[]
}): { width?: number; type?: string } | undefined =>
  getShapeChild(shape, "stroke")

const getShapeFillType = (shape: { getChildren(): unknown[] }) =>
  getShapeChild(shape, "fill")?.type

const toStrokeWidth = (
  width: number | undefined,
  scaleFactor: number,
): number | null => {
  if (!width) return null
  return Math.max(0.01, width * scaleFactor)
}

const getKicadTextSize = (
  effects: { font?: { size?: { height: number; width: number } } } | undefined,
): number => {
  const size = effects?.font?.size
  return size ? Math.max(size.height, size.width) : 1.27
}

const getArcGeometry = (
  start: Point,
  mid: Point,
  end: Point,
): Pick<
  SchematicArc,
  | "center"
  | "radius"
  | "start_angle_degrees"
  | "end_angle_degrees"
  | "direction"
> | null => {
  const denominator =
    2 *
    (start.x * (mid.y - end.y) +
      mid.x * (end.y - start.y) +
      end.x * (start.y - mid.y))
  if (Math.abs(denominator) < 1e-9) return null

  const startLength = start.x ** 2 + start.y ** 2
  const midLength = mid.x ** 2 + mid.y ** 2
  const endLength = end.x ** 2 + end.y ** 2
  const center = {
    x:
      (startLength * (mid.y - end.y) +
        midLength * (end.y - start.y) +
        endLength * (start.y - mid.y)) /
      denominator,
    y:
      (startLength * (end.x - mid.x) +
        midLength * (start.x - end.x) +
        endLength * (mid.x - start.x)) /
      denominator,
  }
  const cross =
    (mid.x - start.x) * (end.y - mid.y) - (mid.y - start.y) * (end.x - mid.x)

  return {
    center,
    radius: Math.hypot(start.x - center.x, start.y - center.y),
    start_angle_degrees: getArcAngleDegrees(start, center),
    end_angle_degrees: getArcAngleDegrees(end, center),
    direction: cross >= 0 ? "counterclockwise" : "clockwise",
  }
}

const getArcAngleDegrees = (point: Point, center: Point): number => {
  const { x, y } = applyToPoint(SCHEMATIC_ARC_ANGLE_FRAME, {
    x: point.x - center.x,
    y: point.y - center.y,
  })
  return (Math.atan2(y, x) * 180) / Math.PI
}

const getFilledArcPathPoints = (
  geometry: NonNullable<ReturnType<typeof getArcGeometry>>,
  mid: Point,
): Point[] => {
  const {
    center,
    radius,
    start_angle_degrees: startAngle,
    end_angle_degrees: endAngle,
  } = geometry
  const positiveModulo = (value: number) => ((value % 360) + 360) % 360
  const midAngle = getArcAngleDegrees(mid, center)
  const counterclockwiseSweep = positiveModulo(endAngle - startAngle)
  const counterclockwiseSweepToMid = positiveModulo(midAngle - startAngle)
  const sweep =
    counterclockwiseSweepToMid <= counterclockwiseSweep + 1e-9
      ? counterclockwiseSweep
      : -positiveModulo(startAngle - endAngle)
  const segmentCount = Math.max(2, Math.ceil(Math.abs(sweep) / 10))

  return Array.from({ length: segmentCount + 1 }, (_, index) => {
    const angleDegrees = startAngle + (sweep * index) / segmentCount
    const angleRadians = (angleDegrees * Math.PI) / 180
    return {
      x: center.x + radius * Math.cos(angleRadians),
      y: center.y - radius * Math.sin(angleRadians),
    }
  })
}
