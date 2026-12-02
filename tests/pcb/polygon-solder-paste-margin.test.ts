import { expect, test } from "bun:test"
import { offsetPastePolygon } from "../../lib/stages/pcb/CollectFootprintsStage/offset-paste-polygon"

const points = [
  { x: -1, y: -0.5 },
  { x: 1, y: -0.5 },
  { x: 1, y: 0.5 },
  { x: -1, y: 0.5 },
]
const bounds = (points: { x: number; y: number }[]) => ({
  minX: Math.min(...points.map((point) => point.x)),
  maxX: Math.max(...points.map((point) => point.x)),
  minY: Math.min(...points.map((point) => point.y)),
  maxY: Math.max(...points.map((point) => point.y)),
})

test("zero polygon paste margin preserves exact vertices", () => {
  expect(offsetPastePolygon({ points }, 0)).toEqual([{ points }])
})

test("negative polygon paste margin shrinks the copper outline", () => {
  const result = offsetPastePolygon({ points }, -0.1)
  expect(result).toHaveLength(1)
  const box = bounds(result[0]!.points)
  expect(box.minX).toBeCloseTo(-0.9, 6)
  expect(box.maxX).toBeCloseTo(0.9, 6)
  expect(box.minY).toBeCloseTo(-0.4, 6)
  expect(box.maxY).toBeCloseTo(0.4, 6)
})

test("a sufficiently negative margin removes the aperture", () => {
  expect(offsetPastePolygon({ points }, -0.6)).toHaveLength(0)
})

test("positive polygon paste margin expands the copper outline", () => {
  const result = offsetPastePolygon({ points }, 0.1)
  expect(result).toHaveLength(1)
  const box = bounds(result[0]!.points)
  expect(box.minX).toBeCloseTo(-1.1, 6)
  expect(box.maxX).toBeCloseTo(1.1, 6)
  expect(box.minY).toBeCloseTo(-0.6, 6)
  expect(box.maxY).toBeCloseTo(0.6, 6)
})
