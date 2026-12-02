import Flatten from "@flatten-js/core"
import type { PcbSolderPastePolygon, Point } from "circuit-json"

type Contour = Pick<PcbSolderPastePolygon, "points" | "holes">

const polygon = (points: Point[]) => {
  const result = new Flatten.Polygon(
    points.map(({ x, y }) => [x, y] as [number, number]),
  )
  if (result.orientation() === Flatten.ORIENTATION.CW) result.reverse()
  return result
}

// Offset the boundary by adding/removing the swept area of a disk. The
// polygonal disks approximate KiCad's rounded joins; zero clearance keeps
// the exact input coordinates. Boolean operations preserve splits and holes.
export function offsetPastePolygon(
  contour: Contour,
  clearance: number,
): Contour[] {
  const { points, holes = [] } = contour
  if (points.length < 3) return []
  if (clearance === 0) return [contour]

  let result = polygon(points)
  for (const hole of holes) {
    result = Flatten.BooleanOperations.subtract(result, polygon(hole))
  }
  const radius = Math.abs(clearance)
  const applyBand = (band: Point[]) => {
    result =
      clearance > 0
        ? Flatten.BooleanOperations.unify(result, polygon(band))
        : Flatten.BooleanOperations.subtract(result, polygon(band))
  }
  for (const ring of [points, ...holes]) {
    for (const [i, point] of ring.entries()) {
      const next = ring[(i + 1) % ring.length]!
      const dx = next.x - point.x
      const dy = next.y - point.y
      const length = Math.hypot(dx, dy)
      if (length < 1e-9) continue
      const nx = (-dy / length) * radius
      const ny = (dx / length) * radius
      applyBand([
        { x: point.x + nx, y: point.y + ny },
        { x: next.x + nx, y: next.y + ny },
        { x: next.x - nx, y: next.y - ny },
        { x: point.x - nx, y: point.y - ny },
      ])
      if (result.faces.size === 0) return []

      // Round the corners instead of extending a miter beyond the margin.
      const segments = Math.max(
        16,
        Math.ceil(Math.PI * Math.sqrt(radius / 0.002)),
      )
      applyBand(
        Array.from({ length: segments }, (_, j) => {
          const angle = (j * Math.PI * 2) / segments
          return {
            x: point.x + radius * Math.cos(angle),
            y: point.y + radius * Math.sin(angle),
          }
        }),
      )
      if (result.faces.size === 0) return []
    }
  }

  return result.splitToIslands().map((island) => {
    const [outline, ...inner] = ([...island.faces] as Flatten.Face[]).sort(
      (a, b) => b.area() - a.area(),
    )
    return {
      points: outline!.vertices.map(({ x, y }) => ({ x, y })),
      ...(inner.length
        ? {
            holes: inner.map((face) =>
              face.vertices.map(({ x, y }) => ({ x, y })),
            ),
          }
        : {}),
    }
  })
}
