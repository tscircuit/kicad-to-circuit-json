import type { PcbSmtPad, PcbSolderPaste } from "circuit-json"
import type { Footprint, FootprintPad } from "kicadts"
import { applyToPoint } from "transformation-matrix"
import type { ConverterContext, Point } from "../../../types"
import {
  extractKicadLayerNames,
  mapKicadLayerToVisibleLayer,
} from "../layer-mapping"
import type { PcbSmtPadPolygonWithContours } from "./custom-pad-polygon-contours"
import { getChamferedPadPoints } from "./get-chamfered-pad-points"
import { getPadShape } from "./get-pad-shape"
import { offsetPastePolygon } from "./offset-paste-polygon"
import { getNextPcbSolderPasteId } from "./pad-element-ids"
import { getRightAngleTurns, normalizeRotationDegrees } from "./pad-rotation"
import { rotatePoint } from "./process-graphics"

/**
 * Position is a board-world point in right-handed mm (+X right, +Y up, +Z above).
 * Rotation is the pad's CCW board angle, after KiCad's downward Y is converted.
 */
export function processSolderPaste({
  ctx,
  footprint,
  pad,
  componentId,
  position,
  hasCopper,
  pcbSmtPadIds,
  padKicadPos,
}: {
  ctx: ConverterContext
  footprint: Footprint
  pad: FootprintPad
  componentId: string
  position: Point
  hasCopper: boolean
  pcbSmtPadIds: PcbSmtPad["pcb_smtpad_id"][]
  padKicadPos: Point
}): void {
  const layers = extractKicadLayerNames(pad.layers)
  const pasteLayers = (["F.Paste", "B.Paste"] as const).filter(
    (layer) => layers.includes(layer) || layers.includes("*.Paste"),
  )
  if (pasteLayers.length === 0) return
  if (!["circle", "rect", "oval", "roundrect", "custom"].includes(pad.shape))
    return

  const size = pad.size
  if (!size) return
  let margin = 0
  let ratio = 0
  if (hasCopper) {
    margin = pad.solderPasteMargin ?? footprint.solderPasteMargin?.value ?? 0
    ratio =
      pad.solderPasteMarginRatio ??
      footprint.solderPasteMarginRatio?.value ??
      footprint.solderPasteRatio?.value ??
      0
  }
  const marginX = margin + size.width * ratio
  const marginY = margin + size.height * ratio
  const width = Math.max(0, size.width + 2 * marginX)
  const height = Math.max(0, size.height + 2 * marginY)
  const isChamfered =
    pad.shape === "roundrect" && pad.chamferRatio && pad.chamferCorners?.length
  const pcbSmtPadId = pcbSmtPadIds[0]
  const baseForLayer = (
    pasteLayer: (typeof pasteLayers)[number],
    id = pcbSmtPadId,
  ) => ({
    type: "pcb_solder_paste" as const,
    pcb_solder_paste_id: getNextPcbSolderPasteId(ctx),
    pcb_component_id: componentId,
    pcb_smtpad_id: id,
    layer: mapKicadLayerToVisibleLayer(pasteLayer),
  })

  if (pad.shape === "custom") {
    // A custom KiCad pad can emit several copper records (primitives and
    // anchor). Each aperture must retain the corresponding generated ID.
    const ids = new Set(pcbSmtPadIds)
    const copperPads = ctx.db.pcb_smtpad
      .list()
      .filter((p) => ids.has(p.pcb_smtpad_id))
    for (const copper of copperPads) {
      for (const pasteLayer of pasteLayers) {
        const base = () => baseForLayer(pasteLayer, copper.pcb_smtpad_id)
        if (copper.shape === "polygon") {
          const contours = (copper as PcbSmtPadPolygonWithContours).contours
          const outline = contours?.[0] ?? copper.points
          const holes = contours?.slice(1)
          for (const contour of offsetPastePolygon(
            { points: outline, ...(holes?.length ? { holes } : {}) },
            marginX,
          )) {
            ctx.db.pcb_solder_paste.insert({
              ...base(),
              shape: "polygon",
              ...contour,
            })
          }
        } else if (copper.shape === "circle") {
          const radius = copper.radius + marginX
          if (radius <= 0) continue
          ctx.db.pcb_solder_paste.insert({
            ...base(),
            shape: "circle",
            x: copper.x,
            y: copper.y,
            radius,
          })
        } else if (copper.shape === "rect" || copper.shape === "rotated_rect") {
          const width = copper.width + 2 * marginX
          const height = copper.height + 2 * marginX
          if (width <= 0 || height <= 0) continue
          const rotation =
            copper.shape === "rotated_rect" ? copper.ccw_rotation : 0
          ctx.db.pcb_solder_paste.insert({
            ...base(),
            x: copper.x,
            y: copper.y,
            ...getPadShape({
              shape: marginX > 0 ? "pill" : "rect",
              width,
              height,
              ccwRotationDegrees: rotation,
              radius: Math.min(marginX, width / 2, height / 2),
            }),
          })
        }
      }
    }
    return
  }

  if (width === 0 || height === 0) return

  if (isChamfered) {
    // KiCad resizes chamfered pads for negative/unequal margins, and
    // offsets their original outline for positive equal margins.
    const inflate = marginX > 0 && marginX === marginY
    const points = getChamferedPadPoints({
      width: inflate ? size.width : width,
      height: inflate ? size.height : height,
      chamferRatio: pad.chamferRatio!,
      chamferCorners: pad.chamferCorners!,
      roundrectRatio: pad.roundrectRatio ?? 0,
    }).map((point) => {
      const rotated = rotatePoint({
        point,
        ccwRotationDegrees: -(pad.at?.angle ?? 0),
      })
      return applyToPoint(ctx.k2cMatPcb!, {
        x: padKicadPos.x + rotated.x,
        y: padKicadPos.y + rotated.y,
      })
    })
    const contours = offsetPastePolygon({ points }, inflate ? marginX : 0)
    for (const pasteLayer of pasteLayers) {
      for (const contour of contours) {
        ctx.db.pcb_solder_paste.insert({
          ...baseForLayer(pasteLayer),
          shape: "polygon",
          ...contour,
        })
      }
    }
    return
  }

  let radius: number | undefined
  if (pad.shape === "oval") {
    radius = Math.min(width, height) / 2
  } else if (pad.shape === "roundrect") {
    radius = Math.max(
      0,
      Math.min(
        Math.min(size.width, size.height) * (pad.roundrectRatio ?? 0) +
          Math.min(marginX, marginY),
        width / 2,
        height / 2,
      ),
    )
  }

  for (const pasteLayer of pasteLayers) {
    const base = {
      ...baseForLayer(pasteLayer),
      x: position.x,
      y: position.y,
    }
    let aperture: PcbSolderPaste
    if (pad.shape === "circle") {
      const turns = getRightAngleTurns(normalizeRotationDegrees(pad.at?.angle))
      let diameter = width
      if (turns !== null && turns % 2 !== 0) diameter = height
      aperture = {
        ...base,
        shape: "circle",
        radius: diameter / 2,
      }
    } else {
      aperture = {
        ...base,
        ...getPadShape({
          shape: radius === undefined ? "rect" : "pill",
          width,
          height,
          radius,
          ccwRotationDegrees: pad.at?.angle,
        }),
      }
    }
    ctx.db.pcb_solder_paste.insert(aperture)
  }
}
