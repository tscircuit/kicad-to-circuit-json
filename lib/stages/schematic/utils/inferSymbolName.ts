import { rotationToDirection } from "./rotationToDirection"

export function inferSymbolName({
  libId,
  reference,
  rotation,
}: {
  libId: string
  reference: string
  rotation: number
}): string | undefined {
  // Map KiCad library IDs to schematic-symbols symbol names
  const lower = libId.toLowerCase()
  const symbolPart = lower.includes(":")
    ? (lower.split(":").at(-1) ?? lower)
    : lower
  const prefix = reference
    .trim()
    .match(/^([A-Z]+)/i)?.[1]
    ?.toUpperCase()
  const direction = rotationToDirection(rotation)

  // Resistors
  if (symbolPart === "r" || symbolPart.startsWith("r_") || prefix === "R") {
    return `boxresistor_${direction}`
  }

  // Capacitors
  if (
    symbolPart === "c" ||
    symbolPart === "cp" ||
    symbolPart.startsWith("c_") ||
    symbolPart.startsWith("cp_") ||
    prefix === "C"
  ) {
    if (
      lower.includes("polarized") ||
      lower.includes("_pol") ||
      symbolPart === "cp" ||
      symbolPart.startsWith("cp_")
    ) {
      return `capacitor_polarized_${direction}`
    }
    return `capacitor_${direction}`
  }

  // Inductors
  if (symbolPart === "l" || symbolPart.startsWith("l_") || prefix === "L") {
    return `inductor_${direction}`
  }

  // Diodes
  if (
    symbolPart === "d" ||
    symbolPart.startsWith("d_") ||
    lower.includes("diode") ||
    lower.includes("led") ||
    prefix === "D" ||
    prefix === "LED"
  ) {
    if (lower.includes("led") || prefix === "LED") {
      return `led_${direction}`
    }
    if (lower.includes("schottky")) {
      return `schottky_diode_${direction}`
    }
    if (lower.includes("zener")) {
      return `zener_diode_${direction}`
    }
    return `diode_${direction}`
  }

  // Transistors
  if (symbolPart === "q" || symbolPart.startsWith("q_") || prefix === "Q") {
    if (lower.includes("npn")) {
      return `npn_bipolar_transistor_${direction}`
    }
    if (lower.includes("pnp")) {
      return `pnp_bipolar_transistor_${direction}`
    }
    if (lower.includes("_n_") || lower.includes("nmos")) {
      return `n_channel_mosfet_transistor_${direction}`
    }
    if (lower.includes("_p_") || lower.includes("pmos")) {
      return `p_channel_mosfet_transistor_${direction}`
    }
    return `npn_bipolar_transistor_${direction}`
  }

  // Power symbols - these should NOT have symbol_name
  // as they should be rendered as net_labels instead
  if (lower.includes("gnd") || lower.includes("ground")) {
    return undefined // Will be handled separately as net_label
  }
  if (
    lower.includes("vcc") ||
    lower.includes("vdd") ||
    lower.includes("power")
  ) {
    return undefined // Will be handled separately as net_label
  }
}
