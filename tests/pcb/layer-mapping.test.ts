import { expect, test } from "bun:test"
import type { PcbVia } from "circuit-json"
import { parseKicadPcb } from "kicadts"
import { KicadToCircuitJsonConverter } from "../../lib"
import {
  expandCopperLayerSpan,
  getCopperSpanLayerRefsFromLayers,
  getLayerRefsFromLayers,
  getPcbCopperLayerCount,
  getPcbCopperLayerRefs,
  mapKicadLayerToLayerRef,
  mapKicadLayerToVisibleLayer,
} from "../../lib/stages/pcb/layer-mapping"

test("sorts copper layer definitions into physical stackup order for via spans", () => {
  const kicadPcb = parseKicadPcb(`(kicad_pcb
    (version 20240108)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (31 "B.Cu" signal)
      (1 "In1.Cu" signal)
      (10 "In10.Cu" signal)
      (2 "In2.Cu" signal)
      (44 "Edge.Cuts" user)
    )
    (net 0 "")
    (net 1 "GND")
    (via (at 5 5) (size 0.8) (drill 0.4) (layers "F.Cu" "B.Cu") (net 1))
  )`)

  expect(getPcbCopperLayerRefs(kicadPcb) as string[]).toEqual([
    "top",
    "inner1",
    "inner2",
    "inner10",
    "bottom",
  ])
  expect(getPcbCopperLayerCount(kicadPcb)).toBe(5)
  expect(
    expandCopperLayerSpan(["top", "bottom"], kicadPcb) as string[],
  ).toEqual(["top", "inner1", "inner2", "inner10", "bottom"])
  expect(
    getCopperSpanLayerRefsFromLayers(["In1.Cu", "B.Cu"], kicadPcb) as string[],
  ).toEqual(["inner1", "inner2", "inner10", "bottom"])

  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "four-layer.kicad_pcb",
    `(kicad_pcb
      (version 20240108)
      (generator "pcbnew")
      (layers
        (0 "F.Cu" signal)
        (31 "B.Cu" signal)
        (1 "In1.Cu" signal)
        (2 "In2.Cu" signal)
        (44 "Edge.Cuts" user)
      )
      (net 0 "")
      (net 1 "GND")
      (via (at 5 5) (size 0.8) (drill 0.4) (layers "F.Cu" "B.Cu") (net 1))
    )`,
  )
  converter.runUntilFinished()
  const via = converter
    .getOutput()
    .find((element): element is PcbVia => element.type === "pcb_via")
  expect(via?.layers).toEqual(["top", "inner1", "inner2", "bottom"])
})

test("expands F&B.Cu and In*.Cu copper wildcards in getLayerRefsFromLayers", () => {
  const fourLayerPcb = parseKicadPcb(`(kicad_pcb
    (version 20240108)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (31 "B.Cu" signal)
      (1 "In1.Cu" signal)
      (2 "In2.Cu" signal)
    )
  )`)
  const twoLayerPcb = parseKicadPcb(`(kicad_pcb
    (version 20240108)
    (generator "pcbnew")
    (layers
      (0 "F.Cu" signal)
      (31 "B.Cu" signal)
    )
  )`)

  expect(getLayerRefsFromLayers(["F&B.Cu", "*.Mask"], fourLayerPcb)).toEqual([
    "top",
    "bottom",
  ])
  expect(getLayerRefsFromLayers(["In*.Cu"], fourLayerPcb)).toEqual([
    "inner1",
    "inner2",
  ])
  expect(getLayerRefsFromLayers(["In*.Cu"], twoLayerPcb)).toEqual([])
})

test("does not misclassify F&B.Cu wildcard as bottom in single-layer helpers", () => {
  expect(mapKicadLayerToLayerRef(["F&B.Cu", "*.Mask"])).toBe("top")
  expect(mapKicadLayerToVisibleLayer("F&B.Cu")).toBe("top")

  expect(mapKicadLayerToLayerRef("B.Cu")).toBe("bottom")
  expect(mapKicadLayerToVisibleLayer("B.SilkS")).toBe("bottom")
  expect(mapKicadLayerToLayerRef("Back")).toBe("bottom")
  expect(mapKicadLayerToLayerRef("Bottom")).toBe("bottom")
})
