import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../lib"

const kicadPcb = `(kicad_pcb (version 20210807) (generator pcbnew)
  (general (thickness 1.6))
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (37 "F.SilkS" user) (44 "Edge.Cuts" user))
  (net 0 "")
  (footprint "LED_THT:LED_D3.0mm" (layer "F.Cu") (tstamp 00000000-0000-0000-0000-00005a22f49f) (at 2.54 12.7)
    (fp_arc (start 1.27 0) (end 4.26 -0.000462) (angle 148.9000046) (layer "F.SilkS") (width 0.12))
  )
)`

test("a legacy fp_arc becomes a small silkscreen arc", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", kicadPcb)
  converter.runUntilFinished()

  const path = converter
    .getOutput()
    .find((el: any) => el.type === "pcb_silkscreen_path") as any
  expect(path).toBeDefined()

  const points: { x: number; y: number }[] = path.route
  expect(points.length).toBeLessThan(200)

  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(10)
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(10)
})
