import { type KicadSch, parseKicadSch } from "kicadts"
import type { SheetPropertyWithOptionalHidden } from "./isSheetPropertyHidden"
import { parseKicadSexprNodes, type SexprNode } from "./parseKicadSexprNodes"

type SexprListNode = Extract<SexprNode, { kind: "list" }>

export function parseKicadSchWithSheetVisibility(schContent: string): KicadSch {
  const kicadSch = parseKicadSch(schContent)
  if (kicadSch.sheets.length === 0) return kicadSch

  const roots = parseKicadSexprNodes(schContent)
  const rootList = roots.find(
    (node): node is SexprListNode =>
      node.kind === "list" &&
      node.items[0]?.kind === "atom" &&
      !node.items[0].quoted &&
      node.items[0].token === "kicad_sch",
  )
  if (!rootList) return kicadSch

  const sheetNodes = rootList.items
    .slice(1)
    .filter(
      (node): node is SexprListNode =>
        node.kind === "list" &&
        node.items[0]?.kind === "atom" &&
        !node.items[0].quoted &&
        node.items[0].token === "sheet",
    )

  for (const [sheetIndex, sheet] of kicadSch.sheets.entries()) {
    const sheetNode = sheetNodes[sheetIndex]
    if (!sheetNode) continue

    const propertyNodes = sheetNode.items
      .slice(1)
      .filter(
        (node): node is SexprListNode =>
          node.kind === "list" &&
          node.items[0]?.kind === "atom" &&
          !node.items[0].quoted &&
          node.items[0].token === "property",
      )

    for (const [propertyIndex, property] of sheet.properties.entries()) {
      const propertyNode = propertyNodes[propertyIndex]
      if (!propertyNode) continue

      let parsedHidden: boolean | undefined
      for (const modifier of propertyNode.items.slice(3)) {
        if (
          modifier.kind === "atom" &&
          !modifier.quoted &&
          modifier.token === "hide"
        ) {
          parsedHidden = true
          continue
        }
        if (
          modifier.kind === "list" &&
          modifier.items[0]?.kind === "atom" &&
          !modifier.items[0].quoted
        ) {
          const headToken = modifier.items[0].token
          if (headToken === "hide") {
            const hideArg = modifier.items[1]
            if (!hideArg) {
              parsedHidden = true
            } else if (hideArg.kind === "atom") {
              if (
                hideArg.token === "yes" ||
                hideArg.token === "true" ||
                hideArg.token === "#t"
              ) {
                parsedHidden = true
              } else if (
                hideArg.token === "no" ||
                hideArg.token === "false" ||
                hideArg.token === "#f"
              ) {
                parsedHidden = false
              }
            }
          } else if (headToken === "effects") {
            const hasBareParenHide = modifier.items
              .slice(1)
              .some(
                (effectItem) =>
                  effectItem.kind === "list" &&
                  effectItem.items.length === 1 &&
                  effectItem.items[0]?.kind === "atom" &&
                  !effectItem.items[0].quoted &&
                  effectItem.items[0].token === "hide",
              )
            if (hasBareParenHide) {
              parsedHidden = true
            }
          }
        }
      }

      if (parsedHidden !== undefined) {
        const propertyWithHidden: SheetPropertyWithOptionalHidden = property
        propertyWithHidden.hidden = parsedHidden
      }
    }
  }

  return kicadSch
}
