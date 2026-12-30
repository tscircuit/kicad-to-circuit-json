import type { Footprint, FootprintPad } from "kicadts"
import type { KicadNetKey } from "../../types"
import { getKicadNetKey } from "./net-utils"

export function getSourcePortIdForPad(params: {
  componentId: string
  footprint: Footprint
  pad: FootprintPad
}): string | undefined {
  const { componentId, footprint, pad } = params
  const padNumber = pad.number?.toString()
  if (!padNumber) return undefined

  // Keep null distinct from a KiCad 10 net literally named "none".
  const netKeys = new Set<KicadNetKey | null>()
  for (const contact of footprint.fpPads) {
    if (contact.number?.toString() !== padNumber) continue
    netKeys.add(getKicadNetKey(contact))
  }

  if (netKeys.size <= 1) return `${componentId}_port_${padNumber}`

  // Put the discriminator before the free-form pin number: appending
  // "_net_1" to "S" would alias a separate pin literally named "S_net_1".
  const netIndex = [...netKeys].indexOf(getKicadNetKey(pad))
  return `${componentId}_split_${netIndex}_port_${padNumber}`
}
