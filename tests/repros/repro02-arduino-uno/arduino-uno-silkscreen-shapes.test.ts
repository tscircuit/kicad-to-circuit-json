import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { KicadToCircuitJsonConverter } from "../../../lib"

test("Arduino Uno keeps the rectangles and polygons drawn on its silkscreen", () => {
  const kicadPcbPath =
    "tests/repros/repro02-arduino-uno/arduino-uno.source.kicad_pcb"
  const kicadPcbContent = readFileSync(kicadPcbPath, "utf-8")

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("arduino-uno.kicad_pcb", kicadPcbContent)
  converter.runUntilFinished()

  const circuitJson = converter.getOutput()
  const silkscreenRects = circuitJson.filter(
    (element) => element.type === "pcb_silkscreen_rect",
  )
  const filledRects = silkscreenRects.filter((rect) => rect.is_filled)
  const outlineRects = silkscreenRects.filter((rect) => !rect.is_filled)
  const silkscreenGraphics = circuitJson.filter(
    (element) => element.type === "pcb_silkscreen_graphic",
  )
  const boardSilkscreenPaths = circuitJson.filter(
    (element) =>
      element.type === "pcb_silkscreen_path" && element.pcb_component_id === "",
  )

  // The marker blocks beside the GND header pins
  expect(filledRects.filter((rect) => rect.layer === "top")).toHaveLength(16)
  expect(filledRects.filter((rect) => rect.layer === "bottom")).toHaveLength(6)

  // The frame around "UNO RC"
  expect(outlineRects.map((rect) => rect.layer).sort()).toEqual([
    "bottom",
    "top",
  ])

  // The USB-C logo, two polygons on each side
  expect(silkscreenGraphics.map((graphic) => graphic.layer).sort()).toEqual([
    "bottom",
    "bottom",
    "top",
    "top",
  ])

  // The logo polygons are filled and have no outline stroke, so the paths on
  // the board are still only its 10 lines on F.SilkS.
  expect(boardSilkscreenPaths).toHaveLength(10)
})
