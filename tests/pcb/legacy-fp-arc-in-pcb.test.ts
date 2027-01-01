import { expect, test } from "bun:test"
import "bun-match-svg"
import {
  any_circuit_element,
  type PcbBoard,
  type PcbComponent,
  type PcbSilkscreenPath,
} from "circuit-json"
import { convertCircuitJsonToPcbSvg } from "circuit-to-svg"
import { parseKicadPcb } from "kicadts"
import { KicadToCircuitJsonConverter } from "../../lib"

const ISSUE_407_LEGACY_FP_ARC_PCB = `(kicad_pcb (version 20210807) (generator pcbnew)
  (general (thickness 1.6))
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (37 "F.SilkS" user) (44 "Edge.Cuts" user))
  (net 0 "")
  (footprint "LED_THT:LED_D3.0mm" (layer "F.Cu") (tstamp 00000000-0000-0000-0000-00005a22f49f) (at 2.54 12.7)
    (fp_arc (start 1.27 0) (end 4.26 -0.000462) (angle 148.9000046) (layer "F.SilkS") (width 0.12))
  )
)`

test("converts legacy center-and-angle fp_arc in .kicad_pcb without 866k-point blowup", async () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("issue407.kicad_pcb", ISSUE_407_LEGACY_FP_ARC_PCB)
  converter.runUntilFinished()

  const circuitJson = converter.getOutput()
  for (const element of circuitJson) {
    expect(any_circuit_element.safeParse(element).success).toBe(true)
  }

  const component = circuitJson.find(
    (el): el is PcbComponent => el.type === "pcb_component",
  )
  const silkPaths = circuitJson.filter(
    (el): el is PcbSilkscreenPath => el.type === "pcb_silkscreen_path",
  )

  expect(component).toBeDefined()
  expect(silkPaths).toHaveLength(1)

  const route = silkPaths[0]!.route
  expect(route.length).toBeGreaterThan(50)
  expect(route.length).toBeLessThan(120)

  const expectedCenter = {
    x: component!.center.x + 1.27,
    y: component!.center.y,
  }
  for (const pt of route) {
    const dist = Math.hypot(pt.x - expectedCenter.x, pt.y - expectedCenter.y)
    expect(dist).toBeCloseTo(2.99, 2)
  }

  await expect(
    convertCircuitJsonToPcbSvg(circuitJson as any),
  ).toMatchSvgSnapshot(import.meta.path)
})

test("supports multiline legacy fp_arc, reflex/360 angles, and legacy Edge.Cuts gr_arc", () => {
  const legacyPcb = `(kicad_pcb (version 20210722) (generator pcbnew)
    (general (thickness 1.6))
    (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (37 "F.SilkS" user) (44 "Edge.Cuts" user))
    (net 0 "")
    (gr_line (start 0 0) (end 10 0) (layer "Edge.Cuts") (width 0.1))
    (gr_arc
      (start 10 10)
      (end 10 0)
      (angle 90)
      (layer "Edge.Cuts")
      (width 0.1)
    )
    (gr_line (start 20 10) (end 20 20) (layer "Edge.Cuts") (width 0.1))
    (gr_line (start 20 20) (end 0 20) (layer "Edge.Cuts") (width 0.1))
    (gr_line (start 0 20) (end 0 0) (layer "Edge.Cuts") (width 0.1))
    (footprint "Test:LegacyArcs" (layer "F.Cu") (tstamp 00000000-0000-0000-0000-000000000001) (at 8 8)
      (fp_arc
        (start 0 0)
        (end 2 0)
        (angle -300)
        (layer "F.SilkS")
        (width 0.15)
      )
      (fp_arc (start 0 0) (end 1 0) (angle 360) (layer "F.SilkS") (width 0.12))
    )
  )`

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("legacy-arcs.kicad_pcb", legacyPcb)
  converter.runUntilFinished()

  const circuitJson = converter.getOutput()
  const board = circuitJson.find(
    (el): el is PcbBoard => el.type === "pcb_board",
  )
  const silkPaths = circuitJson.filter(
    (el): el is PcbSilkscreenPath => el.type === "pcb_silkscreen_path",
  )

  expect(board).toBeDefined()
  expect(board!.width).toBeCloseTo(20, 1)
  expect(board!.height).toBeCloseTo(20, 1)
  // One -300deg fp_arc + one 360deg fp_arc split into two 180deg segments
  expect(silkPaths).toHaveLength(3)
  for (const path of silkPaths) {
    expect(path.route.length).toBeLessThan(150)
  }
})

test("AST fallback normalizes legacy FpArc even when ctx.kicadPcb is pre-parsed", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "placeholder.kicad_pcb",
    `(kicad_pcb (version 20240108) (generator pcbnew) (layers (0 "F.Cu" signal)))`,
  )
  converter.initializePipeline()
  converter.ctx!.kicadPcb = parseKicadPcb(ISSUE_407_LEGACY_FP_ARC_PCB)

  for (const stage of converter.pipeline ?? []) {
    stage.runUntilFinished()
  }

  const circuitJson = converter.getOutput()
  const silkPaths = circuitJson.filter(
    (el): el is PcbSilkscreenPath => el.type === "pcb_silkscreen_path",
  )
  expect(silkPaths).toHaveLength(1)
  expect(silkPaths[0]!.route.length).toBeGreaterThan(50)
  expect(silkPaths[0]!.route.length).toBeLessThan(120)
})
