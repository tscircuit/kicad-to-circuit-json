import type { PadPrimitiveGrCircle } from "kicadts"
import type { Point } from "../../../types"

export function getCircleRadius(circle: PadPrimitiveGrCircle) {
  const { center, end } = circle
  if (!center || !end) return 0
  return Math.hypot(end.x - center.x, end.y - center.y)
}

// A rectangular anchor with a filled disk on each short end is exactly a
// capsule. Matching in pad coordinates also works for rotated footprints.
export function getCapsuleSize(circles: PadPrimitiveGrCircle[], size: Point) {
  if (circles.length !== 2) return
  for (const axis of ["x", "y"] as const) {
    const other = axis === "x" ? "y" : "x"
    const radius = size[other] / 2
    if (
      circles.every(
        (c) =>
          c.fill &&
          !c.width &&
          c.center &&
          Math.abs(c.center[other]) < 1e-9 &&
          Math.abs(Math.abs(c.center[axis]) - size[axis] / 2) < 1e-9 &&
          Math.abs(getCircleRadius(c) - radius) < 1e-9,
      ) &&
      circles[0]!.center![axis] * circles[1]!.center![axis] < 0
    ) {
      return { ...size, [axis]: size[axis] + 2 * radius }
    }
  }
}

// Polygon SMT pads have no holes. Use two simple half-rings so polygon
// clipping (including solder paste generation) sees no overlapping edges.
export function getAnnulusHalves(center: Point, outer: number, inner: number) {
  const steps = Math.max(32, Math.ceil((Math.PI * outer) / 0.25))
  const arc = (radius: number, start: number) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const angle = (((start + i) % (2 * steps)) * Math.PI) / steps
      return {
        x: center.x + radius * Math.cos(angle),
        y: center.y + radius * Math.sin(angle),
      }
    })
  return [0, steps].map((start) => [
    ...arc(outer, start),
    ...arc(inner, start).reverse(),
  ])
}
