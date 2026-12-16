import type { LayerRef, PcbHoleWithPolygonPad } from "circuit-json"
import type { FootprintPad } from "kicadts"
import type { ConverterContext, Point } from "../../../types"
import { getCustomPadCopperOutline } from "./custom-pad-copper-outline"
import { getNextPcbPlatedHoleId } from "./pad-element-ids"
import { normalizeRotationDegrees } from "./pad-rotation"

export function createCustomPlatedHole(params: {
  ctx: ConverterContext
  pad: FootprintPad
  componentId: string
  position: Point
  size: Point
  layers: LayerRef[]
  pcbPortId?: string
}): void {
  const { ctx, pad, componentId, position, size, layers, pcbPortId } = params

  // ccw_rotation applies to both the outline and the drill. Keep both
  // pad-local, reflecting only KiCad's downward Y axis.
  const padOutline = getCustomPadCopperOutline({ pad, size }).map(
    ({ x, y }) => ({
      x,
      y: -y,
    }),
  )

  const drillDiameter = pad.drill?.diameter ?? 0.8
  const drillLength = pad.drill?.width ?? drillDiameter
  const drillIsOval = Math.abs(drillLength - drillDiameter) > 1e-9
  const normalizedRotation = normalizeRotationDegrees(pad.at?.angle)

  const platedHole: PcbHoleWithPolygonPad = {
    type: "pcb_plated_hole",
    shape: "hole_with_polygon_pad",
    pcb_component_id: componentId,
    pcb_port_id: pcbPortId,
    pcb_plated_hole_id: getNextPcbPlatedHoleId(ctx),
    x: position.x,
    y: position.y,
    port_hints: [pad.number],
    hole_shape: drillIsOval ? "pill" : "circle",
    hole_offset_x: 0,
    hole_offset_y: 0,
    pad_outline: padOutline,
    ccw_rotation: normalizedRotation,
    layers,
  }

  if (drillIsOval) {
    platedHole.hole_width = drillDiameter
    platedHole.hole_height = drillLength
    if (normalizedRotation !== 0) {
      platedHole.hole_shape = "rotated_pill"
    }
  } else {
    platedHole.hole_diameter = drillDiameter
  }

  ctx.db.pcb_plated_hole.insert(platedHole)
}
