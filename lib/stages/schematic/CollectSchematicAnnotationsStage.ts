import type {
  SchematicArc as CircuitJsonSchematicArc,
  Point,
} from "circuit-json"
import type {
  Bus,
  BusEntry,
  GlobalLabel,
  Label,
  Polyline,
  SchematicArc,
  SchematicRectangle,
  SchematicText,
  SchematicTextBox,
  Sheet,
} from "kicadts"
import {
  At,
  Color,
  Stroke,
  SymbolFillType,
  TextBoxFill,
  TextBoxSize,
  TextEffects,
} from "kicadts"
import { applyToPoint } from "transformation-matrix"
import { ConverterStage } from "../../types"
import { parseKicadOverlineText } from "../../utils/parse-kicad-overline-text"
import { getCssColorFromKicadColor } from "./utils/getCssColorFromKicadColor"
import { getSchematicFontSize } from "./utils/getSchematicFontSize"
import { getShapeStrokeWidthMm } from "./utils/getShapeStrokeWidthMm"
import { getTextBoxTextPosition } from "./utils/getTextBoxTextPosition"

const GRAPHIC_COLOR = "rgb(0, 0, 132)"
const TEXT_COLOR = "rgb(0, 0, 132)"
const LOCAL_LABEL_COLOR = "rgb(15, 15, 15)"
const SHEET_PIN_COLOR = "rgb(0, 100, 100)"
const SHEET_FILE_COLOR = "rgb(132, 0, 0)"
const NO_CONNECT_COLOR = "rgb(0, 0, 132)"
const BUS_COLOR = "rgb(0, 0, 132)"
const BUS_ENTRY_COLOR = "rgb(0, 150, 0)"
// KiCad's colour for the background fill of symbol bodies and shapes.
const DEVICE_BACKGROUND_COLOR = "rgb(255, 255, 194)"
// KiCad's text size where a text does not set one, 50 mil.
const DEFAULT_TEXT_SIZE_MM = 1.27

type TextAnchor =
  | "top_left"
  | "top_center"
  | "top_right"
  | "center_left"
  | "center"
  | "center_right"
  | "bottom_left"
  | "bottom_center"
  | "bottom_right"

/** Converts standalone schematic labels, text, sheets, and drawing primitives. */
export class CollectSchematicAnnotationsStage extends ConverterStage {
  private sourceNetIds = new Map<string, string>()

  step(): boolean {
    const { kicadSch, k2cMatSch } = this.ctx
    if (!kicadSch || !k2cMatSch) {
      this.finished = true
      return false
    }

    for (const label of kicadSch.labels) this.processLocalLabel(label)
    for (const label of kicadSch.globalLabels) {
      this.processGlobalLabel(label)
    }
    for (const text of kicadSch.texts) this.processText(text)
    for (const textBox of kicadSch.textBoxes) this.processTextBox(textBox)
    for (const sheet of kicadSch.sheets) this.processSheet(sheet)

    const portIdsByPosition: Record<string, string | null> = {}
    if (kicadSch.noConnects.length > 0) {
      for (const port of this.ctx.db.schematic_port.list()) {
        const key = getSchematicPointKey(port.center)
        const existingId = portIdsByPosition[key]
        // Multiple physical ports may share one logical terminal. Distinct
        // source ports at the same point are ambiguous, never interchangeable.
        portIdsByPosition[key] =
          existingId === undefined || existingId === port.source_port_id
            ? port.source_port_id
            : null
      }
    }
    for (const noConnect of kicadSch.noConnects) {
      if (!noConnect.at) continue
      const center = applyToPoint(k2cMatSch, noConnect.at)
      const sourcePortId = portIdsByPosition[getSchematicPointKey(center)]
      if (sourcePortId) {
        this.ctx.db.source_port.update(sourcePortId, { do_not_connect: true })
      } else {
        ;(this.ctx.warnings ??= []).push(
          `No-connect marker ${noConnect.uuid?.value ?? "without UUID"} at (${noConnect.at.x}, ${noConnect.at.y}) has ${sourcePortId === null ? "ambiguous" : "no matching"} logical terminals; its electrical constraint was not imported. Resolve the marker-to-pin association before routing.`,
        )
      }
      this.processNoConnect(noConnect.at)
    }
    for (const rectangle of kicadSch.rectangles) {
      this.processRectangle(rectangle)
    }
    for (const polyline of kicadSch.polylines) {
      this.processPolyline(polyline)
    }
    // A bus bundles multiple nets. Preserve its drawing without turning it
    // or its entries into scalar electrical traces.
    for (const bus of kicadSch.buses) this.processBus(bus)
    for (const entry of kicadSch.busEntries) this.processBusEntry(entry)
    for (const arc of kicadSch.arcs) this.processArc(arc)

    this.finished = true
    return false
  }

  private processLocalLabel(label: Label) {
    if (!this.ctx.k2cMatSch || !label.at || !label.value) return

    const text = decodeKicadText(label.value)
    this.getOrCreateSourceNetId(text)
    this.insertText(text, label.at, label.effects, {
      color: LOCAL_LABEL_COLOR,
    })

    this.incrementLabelCount()
  }

  private processGlobalLabel(label: GlobalLabel) {
    if (!this.ctx.k2cMatSch || !label.at || !label.value) return

    const text = decodeKicadText(label.value)
    const sourceNetId = this.getOrCreateSourceNetId(text)

    const position = applyToPoint(this.ctx.k2cMatSch, label.at)
    const fontSize = getSchematicFontSize({
      kicadTextSize: label.effects?.font?.size?.height ?? 0,
      scaleFactor: Math.abs(this.ctx.k2cMatSch.a),
    })
    this.ctx.db.schematic_net_label.insert({
      source_net_id: sourceNetId,
      center: position,
      anchor_position: position,
      anchor_side: angleToAnchorSide(label.at.angle),
      text,
      ...(fontSize > 0 ? { font_size: fontSize } : {}),
      is_movable: false,
    })

    this.incrementLabelCount()
  }

  private getOrCreateSourceNetId(text: string): string {
    const existingSourceNetId = this.sourceNetIds.get(text)
    if (existingSourceNetId) return existingSourceNetId

    const sourceNet = this.ctx.db.source_net.insert({
      name: text,
      member_source_group_ids: [],
    } as any)
    this.sourceNetIds.set(text, sourceNet.source_net_id)
    return sourceNet.source_net_id
  }

  private incrementLabelCount() {
    if (this.ctx.stats) {
      this.ctx.stats.labels = (this.ctx.stats.labels || 0) + 1
    }
  }

  private processText(text: SchematicText) {
    if (!text.at || !text.value || text.effects?.hiddenText) return
    this.insertText(text.value, text.at, text.effects)
  }

  /**
   * A text box is a rectangle with a text inside it. KiCad draws it like a
   * rectangle of the schematic (SCH_SHAPE::Plot) and then its text, inside
   * the margins of the box (SCH_TEXTBOX::Plot in eeschema/sch_textbox.cpp).
   */
  private processTextBox(textBox: SchematicTextBox) {
    if (!this.ctx.k2cMatSch) return

    const children = textBox.getChildren()
    const at = children.find((child) => child instanceof At)
    const size = children.find((child) => child instanceof TextBoxSize)
    const stroke = children.find((child) => child instanceof Stroke)
    const fill = children.find((child) => child instanceof TextBoxFill)
    const effects = children.find((child) => child instanceof TextEffects)
    if (!at || !size) return

    // KiCad reads the box as the rectangle from (at) to (at) plus (size)
    // (SCH_IO_KICAD_SEXPR_PARSER::parseSchTextBoxContent). The angle of (at)
    // turns the text, not the box.
    const boxStart = { x: at.x, y: at.y }
    const boxEnd = { x: at.x + size.width, y: at.y + size.height }
    const start = applyToPoint(this.ctx.k2cMatSch, boxStart)
    const end = applyToPoint(this.ctx.k2cMatSch, boxEnd)
    const borderColor =
      getCssColorFromKicadColor(stroke?.color) ?? GRAPHIC_COLOR
    const fillColor = this.getTextBoxFillColor(fill, borderColor)
    this.ctx.db.schematic_rect.insert({
      center: {
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
      },
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
      rotation: 0,
      stroke_width:
        getShapeStrokeWidthMm(stroke?.width) * Math.abs(this.ctx.k2cMatSch.a),
      color: borderColor,
      is_filled: fillColor !== undefined,
      fill_color: fillColor,
      is_dashed: isDashed(stroke?.type),
    })

    if (!textBox.text) return

    // KiCad 7 and 8 write no (margins ..), and kicadts 0.0.66 cannot read a
    // file whose text boxes have them. A box without margins has the same
    // margin on every side: half the width written in its (stroke ..) plus
    // three quarters of its text height (SCH_TEXTBOX::GetLegacyTextMargin).
    // The margin follows the text height alone (GetTextSize().y), not the
    // larger of height and width that getKicadTextSize gives.
    const textHeightMm = effects?.font.size?.height ?? DEFAULT_TEXT_SIZE_MM
    const marginMm = (stroke?.width ?? 0) / 2 + textHeightMm * 0.75
    const textPosition = getTextBoxTextPosition({
      boxStart,
      boxEnd,
      marginMm,
      justify: effects?.justify,
      textAngleDegrees: at.angle ?? 0,
    })
    // KiCad keeps the line breaks written in the text. It also breaks lines
    // that are wider than the box, measured with its own stroke font
    // (KIFONT::FONT::LinebreakText); those breaks are not made here.
    this.insertText(textBox.text, at, effects, {
      position: applyToPoint(this.ctx.k2cMatSch, textPosition),
      color: getCssColorFromKicadColor(effects?.font.color) ?? TEXT_COLOR,
    })
  }

  /**
   * The colour KiCad fills a text box with (SCH_SHAPE::Plot). An "outline"
   * fill takes the colour of the border
   * (SCH_IO_KICAD_SEXPR_PARSER::fixupSchFillMode). Circuit JSON has no
   * hatched fill, so a box with one is drawn without a fill.
   */
  private getTextBoxFillColor(
    fill: TextBoxFill | undefined,
    borderColor: string,
  ): string | undefined {
    const fillChildren = fill?.getChildren() ?? []
    const fillType = fillChildren.find(
      (child) => child instanceof SymbolFillType,
    )?.value
    if (fillType === "outline") return borderColor
    if (fillType === "background") return DEVICE_BACKGROUND_COLOR
    if (fillType !== "color") return undefined

    const fillColor = fillChildren.find((child) => child instanceof Color)
    return getCssColorFromKicadColor(fillColor?.color) ?? GRAPHIC_COLOR
  }

  private processSheet(sheet: Sheet) {
    if (!this.ctx.k2cMatSch || !sheet.position || !sheet.size) return

    const start = applyToPoint(this.ctx.k2cMatSch, sheet.position)
    const end = applyToPoint(this.ctx.k2cMatSch, {
      x: sheet.position.x + sheet.size.width,
      y: sheet.position.y + sheet.size.height,
    })
    this.ctx.db.schematic_box.insert({
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
      is_dashed: false,
    })

    for (const property of sheet.properties) {
      if (!property.at || !property.value || property.effects?.hiddenText) {
        continue
      }
      this.insertText(property.value, property.at, property.effects, {
        color:
          property.key === "Sheetname"
            ? SHEET_PIN_COLOR
            : property.key === "Sheetfile"
              ? SHEET_FILE_COLOR
              : TEXT_COLOR,
      })
    }

    for (const pin of sheet.pins) {
      if (!pin.position || !pin.name || pin.effects?.hiddenText) continue
      const textSize = getKicadTextSize(pin.effects)
      const angleRadians = ((pin.position.angle ?? 0) * Math.PI) / 180
      const position = applyToPoint(this.ctx.k2cMatSch, pin.position)
      const inset = textSize * Math.abs(this.ctx.k2cMatSch.a) * 1.2
      const pinTextPosition = {
        x: position.x - Math.cos(angleRadians) * inset,
        y: position.y + Math.sin(angleRadians) * inset,
      }
      const inward = {
        x: -Math.cos(angleRadians),
        y: Math.sin(angleRadians),
      }
      const perpendicular = { x: -inward.y, y: inward.x }
      const halfMarkerHeight = textSize * Math.abs(this.ctx.k2cMatSch.a) * 0.5
      const markerDepth = textSize * Math.abs(this.ctx.k2cMatSch.a) * (5 / 6)
      this.ctx.db.schematic_path.insert({
        points: [
          {
            x: position.x + perpendicular.x * halfMarkerHeight,
            y: position.y + perpendicular.y * halfMarkerHeight,
          },
          {
            x: position.x + inward.x * markerDepth,
            y: position.y + inward.y * markerDepth,
          },
          {
            x: position.x - perpendicular.x * halfMarkerHeight,
            y: position.y - perpendicular.y * halfMarkerHeight,
          },
        ],
        stroke_width: 0.01,
        stroke_color: SHEET_PIN_COLOR,
        is_dashed: false,
        is_filled: false,
      })
      this.insertText(pin.name, pin.position, pin.effects, {
        color: SHEET_PIN_COLOR,
        position: pinTextPosition,
      })
    }
  }

  private processNoConnect(at: At) {
    if (!this.ctx.k2cMatSch) return

    const center = applyToPoint(this.ctx.k2cMatSch, at)
    const halfSize = 0.04
    this.insertLine(
      { x: center.x - halfSize, y: center.y - halfSize },
      { x: center.x + halfSize, y: center.y + halfSize },
      NO_CONNECT_COLOR,
    )
    this.insertLine(
      { x: center.x - halfSize, y: center.y + halfSize },
      { x: center.x + halfSize, y: center.y - halfSize },
      NO_CONNECT_COLOR,
    )
  }

  private processRectangle(rectangle: SchematicRectangle) {
    if (!this.ctx.k2cMatSch || !rectangle.start || !rectangle.end) return

    const start = applyToPoint(this.ctx.k2cMatSch, rectangle.start)
    const end = applyToPoint(this.ctx.k2cMatSch, rectangle.end)
    const fillType = rectangle.fill?.type
    const isFilled = fillType !== undefined && fillType !== "none"
    this.ctx.db.schematic_rect.insert({
      center: {
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
      },
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
      rotation: 0,
      stroke_width:
        getShapeStrokeWidthMm(rectangle.stroke?.width) *
        Math.abs(this.ctx.k2cMatSch.a),
      color: GRAPHIC_COLOR,
      is_filled: isFilled,
      fill_color: isFilled ? GRAPHIC_COLOR : undefined,
      is_dashed: isDashed(rectangle.stroke?.type),
    })
  }

  private processPolyline(polyline: Polyline) {
    if (!this.ctx.k2cMatSch) return

    const points =
      polyline.points?.points.flatMap((point) =>
        "x" in point && "y" in point
          ? [applyToPoint(this.ctx.k2cMatSch!, point)]
          : [],
      ) ?? []
    if (points.length < 2) return

    // KiCad reads a polyline of two points as a line (SCH_LINE), which draws
    // a width of 0 or less at the default width (SCH_LINE::GetPenWidth). A
    // longer polyline is a shape like a rectangle.
    let kicadStrokeWidthMm = polyline.stroke?.width
    if (points.length === 2) {
      kicadStrokeWidthMm = Math.max(kicadStrokeWidthMm ?? 0, 0)
    }
    const fillType = polyline.fill?.type
    const isFilled = fillType !== undefined && fillType !== "none"
    this.ctx.db.schematic_path.insert({
      points,
      stroke_width:
        getShapeStrokeWidthMm(kicadStrokeWidthMm) *
        Math.abs(this.ctx.k2cMatSch.a),
      stroke_color: GRAPHIC_COLOR,
      is_dashed: isDashed(polyline.stroke?.type),
      is_filled: isFilled,
      fill_color: isFilled ? GRAPHIC_COLOR : undefined,
    })
  }

  private processBus(bus: Bus) {
    const points =
      bus.points?.points.flatMap((point) =>
        "x" in point && "y" in point
          ? [applyToPoint(this.ctx.k2cMatSch!, point)]
          : [],
      ) ?? []
    this.insertBusPath(points, bus.stroke, BUS_COLOR, 0.3048)
  }

  private processBusEntry(entry: BusEntry) {
    const at = entry.at
    const size = entry.size
    if (!at || !size) return

    this.insertBusPath(
      [
        applyToPoint(this.ctx.k2cMatSch!, at),
        applyToPoint(this.ctx.k2cMatSch!, {
          x: at.x + size.x,
          y: at.y + size.y,
        }),
      ],
      entry.stroke,
      BUS_ENTRY_COLOR,
      0.1524,
    )
  }

  private insertBusPath(
    points: Point[],
    stroke: Stroke | undefined,
    color: string,
    defaultWidth: number,
  ) {
    if (points.length < 2) return
    this.ctx.db.schematic_path.insert({
      points,
      // KiCad uses 12 mil buses and 6 mil wire entries when width is zero.
      stroke_width:
        (stroke?.width || defaultWidth) * Math.abs(this.ctx.k2cMatSch!.a),
      stroke_color: color,
      is_dashed: isDashed(stroke?.type),
      is_filled: false,
    })
  }

  private processArc(arc: SchematicArc) {
    if (!this.ctx.k2cMatSch || !arc.start || !arc.mid || !arc.end) return

    const start = applyToPoint(this.ctx.k2cMatSch, arc.start)
    const mid = applyToPoint(this.ctx.k2cMatSch, arc.mid)
    const end = applyToPoint(this.ctx.k2cMatSch, arc.end)
    const geometry = getArcGeometry(start, mid, end)
    if (!geometry) {
      this.ctx.db.schematic_path.insert({
        points: [start, mid, end],
        stroke_width:
          getShapeStrokeWidthMm(arc.stroke?.width) *
          Math.abs(this.ctx.k2cMatSch.a),
        stroke_color: GRAPHIC_COLOR,
        is_dashed: isDashed(arc.stroke?.type),
        is_filled: false,
      })
      return
    }

    this.ctx.db.schematic_arc.insert({
      ...geometry,
      stroke_width:
        getShapeStrokeWidthMm(arc.stroke?.width) *
        Math.abs(this.ctx.k2cMatSch.a),
      color: GRAPHIC_COLOR,
      is_dashed: isDashed(arc.stroke?.type),
    })
  }

  private insertText(
    kicadText: string,
    at: At,
    effects?: TextEffects,
    options: { color?: string; position?: Point } = {},
  ) {
    if (!this.ctx.k2cMatSch) return

    const label = parseKicadOverlineText(decodeKicadText(kicadText))
    const schematicText = {
      text: label.text,
      text_parts: label.textParts,
      font_size: Math.max(
        0.05,
        getSchematicFontSize({
          kicadTextSize: getKicadTextSize(effects),
          scaleFactor: Math.abs(this.ctx.k2cMatSch.a),
        }),
      ),
      position: options.position ?? applyToPoint(this.ctx.k2cMatSch, at),
      rotation: normalizeReadableRotation(-(at.angle ?? 0)),
      anchor: getTextAnchor(effects),
      color: options.color ?? TEXT_COLOR,
    }
    this.ctx.db.schematic_text.insert(schematicText)
  }

  private insertLine(start: Point, end: Point, color: string) {
    this.ctx.db.schematic_line.insert({
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      stroke_width: null,
      color,
      is_dashed: false,
    })
  }
}

// Remove transform round-off at a precision much finer than the schematic grid.
const getSchematicPointKey = ({ x, y }: Point): string =>
  `${Math.round(x * 1e6)},${Math.round(y * 1e6)}`

const decodeKicadText = (text: string): string =>
  text.replaceAll("{slash}", "/")

const angleToAnchorSide = (
  angle: number | undefined,
): "top" | "bottom" | "left" | "right" => {
  const normalized = (((angle ?? 0) % 360) + 360) % 360
  if (normalized === 90) return "bottom"
  if (normalized === 180) return "right"
  if (normalized === 270) return "top"
  return "left"
}

const getTextAnchor = (effects: TextEffects | undefined): TextAnchor => {
  const horizontal = effects?.justify?.horizontal ?? "center"
  const vertical = effects?.justify?.vertical ?? "center"
  return `${vertical}_${horizontal}` as TextAnchor
}

const getKicadTextSize = (effects: TextEffects | undefined): number => {
  const rawSize = effects?.font?.size as
    | { height: number; width: number }
    | Array<{ height: number; width: number }>
    | undefined
  const size = Array.isArray(rawSize) ? rawSize[0] : rawSize
  return size ? Math.max(size.height, size.width) : 1.27
}

const isDashed = (strokeType: string | undefined): boolean =>
  strokeType !== undefined && strokeType !== "default" && strokeType !== "solid"

const getArcGeometry = (
  start: Point,
  mid: Point,
  end: Point,
): Pick<
  CircuitJsonSchematicArc,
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
  const startAngle = angleFromCenter(center, start)
  const midAngle = angleFromCenter(center, mid)
  const endAngle = angleFromCenter(center, end)
  const counterclockwiseSweep = normalizeAngle(endAngle - startAngle)
  const midCounterclockwiseSweep = normalizeAngle(midAngle - startAngle)

  return {
    center,
    radius: Math.hypot(start.x - center.x, start.y - center.y),
    start_angle_degrees: startAngle,
    end_angle_degrees: endAngle,
    direction:
      midCounterclockwiseSweep <= counterclockwiseSweep
        ? "counterclockwise"
        : "clockwise",
  }
}

const angleFromCenter = (center: Point, point: Point): number =>
  (Math.atan2(point.y - center.y, point.x - center.x) * 180) / Math.PI

const normalizeAngle = (angle: number): number => ((angle % 360) + 360) % 360

const normalizeReadableRotation = (rotation: number): number => {
  let normalized = ((rotation % 360) + 360) % 360
  if (normalized > 180) normalized -= 360
  if (normalized > 90) normalized -= 180
  if (normalized < -90) normalized += 180
  return normalized
}
