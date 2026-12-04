import type { Point } from "circuit-json"
import type { PinGraphicStyle } from "kicadts"
import { applyToPoint, scale } from "transformation-matrix"

// KiCad's sheet has y pointing down, Circuit JSON's schematic has y pointing
// up. The marks are worked out on KiCad's sheet, the way KiCad's source writes
// them, and turned back. The flip is its own inverse.
const KICAD_SHEET_FRAME = scale(1, -1)

type PinGraphicStyleShapes = {
  /** The pin line, from the end wires connect to */
  pinLine: { start: Point; end: Point }
  /** The bubble of an inverted pin */
  circles: { center: Point; radius: number }[]
  /** The strokes of the other marks */
  polylines: Point[][]
}

/**
 * The line and the marks KiCad draws for a pin of a graphic style:
 * SCH_PIN::PlotPinType in KiCad's eeschema/sch_pin.cpp, which draws the pins
 * of kicad-cli's exports. The cross KiCad draws on a pin of the no_connect
 * electrical type is not drawn here.
 *
 * A bubble sits just outside the symbol and the pin line starts at its far
 * side. Clock triangles are drawn inside the symbol. The marks of an active
 * low pin are drawn outside the symbol, above a horizontal pin and left of a
 * vertical one, whichever way the pin points.
 *
 * The pin has already been carried through the rotation and mirroring of its
 * symbol, so all of this is decided by where the pin ended up on the sheet.
 * Points and sizes are in Circuit JSON units, where y points up.
 */
export function getPinGraphicStyleShapes({
  pinGraphicStyle,
  pinStart,
  pinEnd,
  externalSize,
  internalSize,
}: {
  pinGraphicStyle: PinGraphicStyle | undefined
  /** The end of the pin that wires connect to */
  pinStart: Point
  /** The end of the pin at the symbol */
  pinEnd: Point
  /** The radius of a bubble and the size of the active low and non-logic marks */
  externalSize: number
  /** The size of the clock triangles, also of the edge_clock_high one */
  internalSize: number
}): PinGraphicStyleShapes {
  // KiCad calls the end at the symbol (x1, y1) and the direction out along
  // the pin (MapX1, MapY1). The direction is one of the four axis directions.
  const wireEnd = applyToPoint(KICAD_SHEET_FRAME, pinStart)
  const symbolEnd = applyToPoint(KICAD_SHEET_FRAME, pinEnd)
  const outward = { x: 0, y: 0 }
  if (Math.abs(wireEnd.x - symbolEnd.x) >= Math.abs(wireEnd.y - symbolEnd.y)) {
    outward.x = Math.sign(wireEnd.x - symbolEnd.x)
  } else {
    outward.y = Math.sign(wireEnd.y - symbolEnd.y)
  }
  const isHorizontal = outward.y === 0
  const fromSymbolEnd = (offsetX: number, offsetY: number): Point => ({
    x: symbolEnd.x + offsetX,
    y: symbolEnd.y + offsetY,
  })

  let lineStart = symbolEnd
  const circles: PinGraphicStyleShapes["circles"] = []
  const polylines: Point[][] = []

  if (pinGraphicStyle === "inverted" || pinGraphicStyle === "inverted_clock") {
    circles.push({
      center: fromSymbolEnd(outward.x * externalSize, outward.y * externalSize),
      radius: externalSize,
    })
    lineStart = fromSymbolEnd(
      outward.x * externalSize * 2,
      outward.y * externalSize * 2,
    )
  } else if (pinGraphicStyle === "edge_clock_high") {
    // A triangle outside the symbol, pointing away from it.
    if (isHorizontal) {
      polylines.push([
        fromSymbolEnd(0, internalSize),
        fromSymbolEnd(outward.x * internalSize * 2, 0),
        fromSymbolEnd(0, -internalSize),
      ])
    } else {
      polylines.push([
        fromSymbolEnd(internalSize, 0),
        fromSymbolEnd(0, outward.y * internalSize * 2),
        fromSymbolEnd(-internalSize, 0),
      ])
    }
    lineStart = fromSymbolEnd(
      outward.x * internalSize * 2,
      outward.y * internalSize * 2,
    )
  }

  if (
    pinGraphicStyle === "clock" ||
    pinGraphicStyle === "inverted_clock" ||
    pinGraphicStyle === "clock_low"
  ) {
    // A triangle inside the symbol, pointing into it.
    if (isHorizontal) {
      polylines.push([
        fromSymbolEnd(0, internalSize),
        fromSymbolEnd(-outward.x * internalSize * 2, 0),
        fromSymbolEnd(0, -internalSize),
      ])
    } else {
      polylines.push([
        fromSymbolEnd(internalSize, 0),
        fromSymbolEnd(0, -outward.y * internalSize * 2),
        fromSymbolEnd(-internalSize, 0),
      ])
    }
  }

  if (pinGraphicStyle === "input_low" || pinGraphicStyle === "clock_low") {
    // A right triangle on the pin line, above it or left of it.
    if (isHorizontal) {
      polylines.push([
        fromSymbolEnd(outward.x * externalSize * 2, 0),
        fromSymbolEnd(outward.x * externalSize * 2, -externalSize * 2),
        symbolEnd,
      ])
    } else {
      polylines.push([
        fromSymbolEnd(0, outward.y * externalSize * 2),
        fromSymbolEnd(-externalSize * 2, outward.y * externalSize * 2),
        symbolEnd,
      ])
    }
  }

  if (pinGraphicStyle === "output_low") {
    // A slope from above or left of the symbol end down to the pin line.
    if (isHorizontal) {
      polylines.push([
        fromSymbolEnd(0, -externalSize * 2),
        fromSymbolEnd(outward.x * externalSize * 2, 0),
      ])
    } else {
      polylines.push([
        fromSymbolEnd(-externalSize * 2, 0),
        fromSymbolEnd(0, outward.y * externalSize * 2),
      ])
    }
  } else if (pinGraphicStyle === "non_logic") {
    // A cross on the symbol end.
    const diagonal = {
      x: (outward.x + outward.y) * externalSize,
      y: (outward.y - outward.x) * externalSize,
    }
    const otherDiagonal = {
      x: (outward.x - outward.y) * externalSize,
      y: (outward.y + outward.x) * externalSize,
    }
    polylines.push([
      fromSymbolEnd(-diagonal.x, -diagonal.y),
      fromSymbolEnd(diagonal.x, diagonal.y),
    ])
    polylines.push([
      fromSymbolEnd(-otherDiagonal.x, -otherDiagonal.y),
      fromSymbolEnd(otherDiagonal.x, otherDiagonal.y),
    ])
  }

  const toSchematic = (pointOnKicadSheet: Point) =>
    applyToPoint(KICAD_SHEET_FRAME, pointOnKicadSheet)

  return {
    pinLine: { start: pinStart, end: toSchematic(lineStart) },
    circles: circles.map((circle) => ({
      center: toSchematic(circle.center),
      radius: circle.radius,
    })),
    polylines: polylines.map((polyline) => polyline.map(toSchematic)),
  }
}
