import type { SheetProperty } from "kicadts"

export type SheetPropertyWithOptionalHidden = SheetProperty & {
  hidden?: boolean
}

export function isSheetPropertyHidden(
  property: SheetPropertyWithOptionalHidden,
): boolean {
  return Boolean(property.hidden || property.effects?.hiddenText)
}
