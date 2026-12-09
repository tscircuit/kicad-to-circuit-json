import { expect, test } from "bun:test"
import "bun-match-svg"
import { createCanvas, SvgExportFlag } from "@napi-rs/canvas"
import { CircuitToCanvasDrawer } from "circuit-to-canvas-rounded-paste"
import { KicadToCircuitJsonConverter } from "../../lib"

test("paste apertures inherit board margins independently unless overridden", async () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "paste.kicad_pcb",
    `(kicad_pcb (version 20260206) (generator pcbnew)
      (general (thickness 1.6))
      (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (5 "F.SilkS" user) (13 "F.Paste" user))
      (setup (pad_to_paste_clearance -0.125) (pad_to_paste_clearance_ratio -0.0625))
      (footprint "Test:A" (layer "F.Cu") (at 0 0)
        (uuid "11111111-1111-4111-8111-111111111111")
        (property "Reference" "U1" (at 0 0) (layer "F.SilkS"))
        (pad "1" smd rect (at 0 0) (size 2 1) (layers "F.Cu" "F.Paste"))
        (pad "2" smd rect (at 3 0) (size 2 1) (layers "F.Cu" "F.Paste")
          (solder_paste_margin 0))
        (pad "" smd rect (at 6 0) (size 2 1) (layers "F.Paste")))
      (footprint "Test:B" (layer "F.Cu") (at 9 0)
        (uuid "22222222-2222-4222-8222-222222222222")
        (property "Reference" "U2" (at 0 0) (layer "F.SilkS"))
        (solder_paste_margin_ratio 0)
        (pad "1" smd rect (at 0 0) (size 2 1) (layers "F.Cu" "F.Paste"))))`,
  )
  converter.runUntilFinished()
  const paste = converter
    .getOutput()
    .filter((e) => e.type === "pcb_solder_paste")
  expect(paste).toMatchObject([
    { width: 1.5, height: 0.625 },
    { width: 1.75, height: 0.875 },
    { width: 2, height: 1 },
    { width: 1.75, height: 0.75 },
  ])

  const canvas = createCanvas(960, 160, SvgExportFlag.ConvertTextToPaths)
  const ctx = canvas.getContext("2d")
  ctx.fillStyle = "#111"
  ctx.fillRect(0, 0, 960, 160)
  const drawer = new CircuitToCanvasDrawer(canvas)
  drawer.setCameraBounds({ minX: -1.5, maxX: 10.5, minY: -1, maxY: 1 })
  drawer.drawElements(paste, {
    drawBoardMaterial: false,
    drawSolderPaste: true,
    drawSolderPasteTop: true,
    layers: ["top_copper"],
  })
  await expect(canvas.getContent().toString()).toMatchSvgSnapshot(
    import.meta.path,
  )
})

test("legacy zero paste overrides inherit footprint and board settings", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "legacy.kicad_pcb",
    `(kicad_pcb (version 20240201) (generator pcbnew)
      (general (thickness 1.6))
      (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (35 "F.Paste" user) (37 "F.SilkS" user))
      (setup (pad_to_paste_clearance -0.125) (pad_to_paste_clearance_ratio -0.0625))
      (footprint "Test:A" (layer "F.Cu") (at 0 0)
        (uuid "33333333-3333-4333-8333-333333333333")
        (property "Reference" "U1" (at 0 0) (layer "F.SilkS"))
        (solder_paste_margin 0) (solder_paste_ratio 0)
        (pad "1" smd rect (at 0 0) (size 2 1) (layers "F.Cu" "F.Paste")
          (solder_paste_margin 0) (solder_paste_margin_ratio 0))))`,
  )
  converter.runUntilFinished()
  const paste = converter
    .getOutput()
    .filter((e) => e.type === "pcb_solder_paste")
  expect(paste).toMatchObject([{ width: 1.5, height: 0.625 }])
})
