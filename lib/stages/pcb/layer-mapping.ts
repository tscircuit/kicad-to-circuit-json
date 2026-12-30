import type { LayerRef, PcbRenderLayer } from "circuit-json"
import type { KicadPcb } from "kicadts"

const INNER_COPPER_LAYER_REGEX = /^In([1-9]\d*)\.Cu$/
const BOTTOM_LAYER_WORD_REGEX =
  /(?:^|[^A-Za-z0-9])(Back|Bottom)(?:$|[^A-Za-z0-9])/

const COPPER_WILDCARD_FILTERS: Readonly<
  Record<string, (layer: LayerRef) => boolean>
> = {
  "*.Cu": () => true,
  "F&B.Cu": (layer) => layer === "top" || layer === "bottom",
  "In*.Cu": (layer) => layer.startsWith("inner"),
}

function dedupeLayerRefs(layers: LayerRef[]): LayerRef[] {
  return [...new Set(layers)]
}

/** Order KiCad copper layers physically from top through inner1..N to bottom so via spans stay contiguous. */
function getCopperLayerSortOrder(layer: LayerRef): number {
  if (layer === "top") return 0
  if (layer === "bottom") return Number.POSITIVE_INFINITY
  const match = /^inner([1-9]\d*)$/.exec(layer)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

/** Match bottom-side prefixes/words without catching outer-pair wildcards such as F&B.Cu. */
function isBottomLayerName(layerName: string): boolean {
  return layerName.startsWith("B.") || BOTTOM_LAYER_WORD_REGEX.test(layerName)
}

export function extractKicadLayerNames(layer: any): string[] {
  if (!layer) return []
  if (typeof layer === "string") return [layer]
  if (Array.isArray(layer))
    return layer.filter((name) => typeof name === "string")

  return [
    ...(layer.names || []),
    ...(layer._names || []),
    ...(layer._layers || []),
    ...(layer.name ? [layer.name] : []),
    ...(layer._name ? [layer._name] : []),
  ].filter((name): name is string => typeof name === "string")
}

export function mapKicadLayerToPcbRenderLayer(
  layer: any,
): PcbRenderLayer | undefined {
  const layerNames = extractKicadLayerNames(layer)

  for (const layerName of layerNames) {
    const copperLayer = mapKicadLayerNameToLayerRef(layerName)
    if (copperLayer) {
      return `${copperLayer}_copper` as PcbRenderLayer
    }

    if (layerName.includes("Edge.Cuts")) {
      return "edge_cuts"
    }

    const side = mapKicadLayerToVisibleLayer(layerName)

    if (layerName.includes("CrtYd")) {
      return `${side}_courtyard`
    }

    if (layerName.includes("Fab")) {
      return `${side}_fabrication_note`
    }

    if (layerName.includes("SilkS")) {
      return `${side}_silkscreen`
    }
  }

  return undefined
}

export function isPcbAnnotationRenderLayer(
  renderLayer: PcbRenderLayer | undefined,
): renderLayer is PcbRenderLayer {
  return (
    renderLayer?.endsWith("_silkscreen") ||
    renderLayer?.endsWith("_fabrication_note") ||
    renderLayer?.endsWith("_courtyard") ||
    false
  )
}

export function isPcbTextRenderLayer(
  renderLayer: PcbRenderLayer | undefined,
): renderLayer is PcbRenderLayer {
  return (
    renderLayer?.endsWith("_silkscreen") ||
    renderLayer?.endsWith("_fabrication_note") ||
    renderLayer?.endsWith("_copper") ||
    false
  )
}

export function mapKicadLayerNameToLayerRef(
  layerName: string,
): LayerRef | undefined {
  if (layerName === "F.Cu") return "top"
  if (layerName === "B.Cu") return "bottom"

  const innerLayerMatch = layerName.match(INNER_COPPER_LAYER_REGEX)
  if (!innerLayerMatch) return undefined

  return `inner${innerLayerMatch[1]}` as LayerRef
}

export function mapKicadLayerToLayerRef(layer: any): LayerRef {
  const layerNames = extractKicadLayerNames(layer)

  for (const layerName of layerNames) {
    const mappedLayer = mapKicadLayerNameToLayerRef(layerName)
    if (mappedLayer) return mappedLayer
  }

  if (layerNames.some(isBottomLayerName)) {
    return "bottom"
  }

  return "top"
}

export function mapKicadLayerToVisibleLayer(layer: any): "top" | "bottom" {
  return mapKicadLayerToLayerRef(layer) === "bottom" ? "bottom" : "top"
}

export function getPcbCopperLayerRefs(kicadPcb?: KicadPcb): LayerRef[] {
  const definitions = kicadPcb?.layers?.definitions ?? []

  const copperLayers = definitions
    .map((definition) => mapKicadLayerNameToLayerRef(definition.name ?? ""))
    .filter((layer: LayerRef | undefined): layer is LayerRef => Boolean(layer))

  if (copperLayers.length > 0) {
    return dedupeLayerRefs(copperLayers).sort(
      (a, b) => getCopperLayerSortOrder(a) - getCopperLayerSortOrder(b),
    )
  }

  return ["top", "bottom"]
}

export function getPcbCopperLayerCount(kicadPcb?: KicadPcb): number {
  return getPcbCopperLayerRefs(kicadPcb).length
}

export function getLayerRefsFromLayers(
  layers: any,
  kicadPcb?: KicadPcb,
): LayerRef[] {
  const layerNames = extractKicadLayerNames(layers)
  const mappedLayers: LayerRef[] = []
  let boardCopperLayers: LayerRef[] | undefined

  for (const layerName of layerNames) {
    const wildcardFilter = COPPER_WILDCARD_FILTERS[layerName]
    if (wildcardFilter) {
      boardCopperLayers ??= getPcbCopperLayerRefs(kicadPcb)
      mappedLayers.push(...boardCopperLayers.filter(wildcardFilter))
      continue
    }

    const mappedLayer = mapKicadLayerNameToLayerRef(layerName)
    if (mappedLayer) {
      mappedLayers.push(mappedLayer)
    }
  }

  return dedupeLayerRefs(mappedLayers)
}

export function expandCopperLayerSpan(
  layers: LayerRef[],
  kicadPcb?: KicadPcb,
): LayerRef[] {
  if (layers.length <= 1) {
    return layers
  }

  const copperStack = getPcbCopperLayerRefs(kicadPcb)
  const startIndex = copperStack.indexOf(layers[0]!)
  const endIndex = copperStack.indexOf(layers[layers.length - 1]!)

  if (startIndex === -1 || endIndex === -1) {
    return dedupeLayerRefs(layers)
  }

  const [fromIndex, toIndex] =
    startIndex <= endIndex ? [startIndex, endIndex] : [endIndex, startIndex]

  return copperStack.slice(fromIndex, toIndex + 1)
}

export function getCopperSpanLayerRefsFromLayers(
  layers: any,
  kicadPcb?: KicadPcb,
): LayerRef[] {
  return expandCopperLayerSpan(
    getLayerRefsFromLayers(layers, kicadPcb),
    kicadPcb,
  )
}
