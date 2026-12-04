import { beforeAll, expect, test } from "bun:test"
import "bun-match-svg"
import { createCanvas, SvgExportFlag } from "@napi-rs/canvas"
import { CircuitToCanvasDrawer } from "circuit-to-canvas-rounded-paste"
import { KicadFootprintToCircuitJsonConverter } from "../../lib"

const converter = new KicadFootprintToCircuitJsonConverter()

beforeAll(async () => {
  converter.addFile(
    "RoundedPaste.kicad_mod",
    `(footprint "RoundedPaste"
    (version 20240108) (generator "pcbnew") (layer "F.Cu")
    (pad "1" smd roundrect (at -4.5 0) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25))
    (pad "2" smd roundrect (at -1.5 0 30) (size 2 1.5) (layers "B.Cu" "B.Paste" "B.Mask") (roundrect_rratio 0.25))
    (pad "3" smd roundrect (at 1.5 0) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0))
    (pad "4" smd roundrect (at 4.5 0) (size 2 1.5) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25) (solder_paste_margin -0.1)))`,
  )
  converter.runUntilFinished()
  const canvas = createCanvas(1000, 400, SvgExportFlag.ConvertTextToPaths)
  const ctx = canvas.getContext("2d")
  ctx.fillStyle = "#111"
  ctx.fillRect(0, 0, 1000, 400)
  const drawer = new CircuitToCanvasDrawer(canvas)
  drawer.setCameraBounds({ minX: -7, maxX: 7, minY: -2.8, maxY: 2.8 })
  drawer.drawElements(
    converter
      .getOutput()
      .filter((element) => element.type === "pcb_solder_paste"),
    {
      drawBoardMaterial: false,
      drawSolderPaste: true,
      drawSolderPasteTop: true,
      drawSolderPasteBottom: true,
      layers: ["top_copper", "bottom_copper"],
    },
  )
  const svg = canvas
    .getContent()
    .toString()
    .replace(
      "</svg>",
      '<text x="100" y="350" fill="white" font-size="20">Paste: top rounded / bottom rotated / zero radius / inset</text></svg>',
    )
  await expect(svg).toMatchSvgSnapshot(import.meta.path)
})

test.failing("roundrect paste retains its corner radius instead of becoming a pill", () => {
  const paste = converter
    .getOutput()
    .filter((element) => element.type === "pcb_solder_paste")
  expect(paste).toHaveLength(4)
  expect(paste[0]).toMatchObject({
    shape: "rect",
    corner_radius: 0.375,
    layer: "top",
  })
  expect(paste[1]).toMatchObject({
    shape: "rotated_rect",
    corner_radius: 0.375,
    layer: "bottom",
  })
  expect(paste[2]).toMatchObject({ shape: "rect", corner_radius: 0 })
  expect(Reflect.get(paste[3]!, "corner_radius")).toBeCloseTo(0.275, 8)
})
