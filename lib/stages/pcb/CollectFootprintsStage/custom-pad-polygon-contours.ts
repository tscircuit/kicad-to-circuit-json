import type { PcbSmtPadPolygon } from "circuit-json"
import { type PadPrimitiveGrPoly, PtsArc } from "kicadts"
import type { Point } from "../../../types"
import { approximateArcPoints } from "../arc-utils"

export type PolygonContour = Point[]

export type PcbSmtPadPolygonWithContours = PcbSmtPadPolygon & {
  contours?: PolygonContour[]
}

export function getCustomPadPolygonContours(
  polygonPrimitive: PadPrimitiveGrPoly,
): PolygonContour[] {
  return polygonPrimitive.contours
    .map((contour) => {
      const hasArc = contour.points.some((point) => point instanceof PtsArc)
      const expandedPoints = contour.points.flatMap((point) => {
        if ("x" in point && "y" in point) return [{ x: point.x, y: point.y }]
        if (point instanceof PtsArc && point.start && point.mid && point.end) {
          return approximateArcPoints({
            start: point.start,
            mid: point.mid,
            end: point.end,
          })
        }
        return []
      })
      if (!hasArc) return expandedPoints

      const contourPoints: Point[] = []
      for (const point of expandedPoints) {
        const prev = contourPoints.at(-1)
        if (!prev || Math.hypot(point.x - prev.x, point.y - prev.y) > 1e-6) {
          contourPoints.push(point)
        }
      }
      const first = contourPoints[0]
      const last = contourPoints.at(-1)
      if (
        contourPoints.length > 1 &&
        first &&
        last &&
        Math.hypot(first.x - last.x, first.y - last.y) <= 1e-6
      ) {
        contourPoints.pop()
      }
      return contourPoints
    })
    .filter((contour) => contour.length > 0)
}

export function attachPadPolygonContours(
  pad: PcbSmtPadPolygon,
  contours: PolygonContour[],
): void {
  Object.defineProperty(pad, "contours", {
    value: contours,
    enumerable: false,
    configurable: true,
  })
}
