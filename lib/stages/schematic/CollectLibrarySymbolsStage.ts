import type { SchematicSymbol } from "kicadts"
import { applyToPoint } from "transformation-matrix"
import { ConverterStage } from "../../types"
import {
  getSourcePortNameFromKicadText,
  parseKicadOverlineText,
} from "../../utils/parse-kicad-overline-text"
import {
  inferSourceComponentFtype,
  type SupportedSourceComponentFtype,
} from "../symbol-library/infer-source-component-ftype"
import {
  createSymbolTransform,
  emitKicadSymbolGeometry,
  getPinsForSymbolInstance,
} from "./emitKicadSymbolGeometry"
import { getKicadTextColor } from "./utils/getKicadTextColor"
import { getSchematicFontSize } from "./utils/getSchematicFontSize"
import { getSymbolFieldTextPlacement } from "./utils/getSymbolFieldTextPlacement"
import { getSymbolSheetInstance } from "./utils/getSymbolSheetInstance"
import { getSymbolUnitSuffix } from "./utils/getSymbolUnitSuffix"
import { inferSymbolName } from "./utils/inferSymbolName"

const REFERENCE_AND_VALUE_TEXT_COLOR = "rgb(132, 0, 0)"
// KiCad draws a symbol field other than Reference and Value on its fields
// layer (SCH_FIELD::GetDefaultLayer in eeschema/sch_field.cpp), which is
// rgb(132, 0, 132) in KiCad's default colour theme
// (common/settings/builtin_color_themes.h).
const FIELD_TEXT_COLOR = "rgb(132, 0, 132)"

/**
 * CollectLibrarySymbolsStage extracts KiCad schematic symbols and creates:
 * - source_component entries (with ftype inferred from library id)
 * - schematic_component entries with positions
 * - schematic_port entries for each pin
 */
export class CollectLibrarySymbolsStage extends ConverterStage {
  private processedSymbols = new Set<string>()

  step(): boolean {
    if (!this.ctx.kicadSch || !this.ctx.k2cMatSch) {
      this.finished = true
      return false
    }

    const symbols = this.ctx.kicadSch.symbols || []

    for (const symbol of symbols) {
      const uuid = symbol.uuid
      if (!uuid || this.processedSymbols.has(uuid)) continue

      this.processSymbol(symbol)
      this.processedSymbols.add(uuid)
    }

    this.finished = true
    return false
  }

  private processSymbol(symbol: SchematicSymbol) {
    if (!this.ctx.kicadSch || !this.ctx.k2cMatSch) return

    // KiCad draws the Reference of a symbol, the unit behind it and the body
    // of that unit from one instance of the symbol.
    const sheetInstance = getSymbolSheetInstance(this.ctx.kicadSch, symbol)

    // Get symbol properties
    const reference = sheetInstance.reference || "U?"
    const value = this.getProperty(symbol, "Value") || ""
    const libId = symbol.libraryId || ""

    // Transform position from KiCad to CJ coordinates
    const at = symbol.at
    const kicadPos = { x: at?.x ?? 0, y: at?.y ?? 0 }
    const cjPos = applyToPoint(this.ctx.k2cMatSch, kicadPos)

    const rotation = at?.angle ?? 0
    // Infer component type from library id
    const ftype = this.inferFtype(libId, reference)

    const sourceComponent = this.ctx.db.source_component.insert({
      name: libId || reference,
      ftype,
      manufacturer_part_number: value || undefined,
    })

    // Create schematic_component
    const uuid = symbol.uuid
    if (!uuid) return

    const symbolName = inferSymbolName({ libId, reference, rotation })
    // A symbol edited in the schematic keeps its edited copy in lib_symbols
    // under a new name, which KiCad writes on the placed symbol as lib_name.
    // KiCad draws a placed symbol with the lib_symbols entry named by its
    // lib_name when it has one, else by its lib_id
    // (SCH_SYMBOL::GetSchSymbolLibraryName).
    const libSymbolName = symbol.libraryName || libId
    const libSymbol = this.ctx.kicadSch?.libSymbols?.symbols?.find(
      (librarySymbol) => librarySymbol.libraryId === libSymbolName,
    )

    const inserted = this.ctx.db.schematic_component.insert({
      source_component_id: sourceComponent.source_component_id,
      center: { x: cjPos.x, y: cjPos.y },
      size: { width: 1, height: 1 },
      ...(symbol.dnp ? { do_not_place: true } : {}),
      is_box_with_pins: !libSymbol,
      ...(!libSymbol && symbolName ? { symbol_name: symbolName } : {}),
      symbol_display_value: value || undefined,
    })

    const componentId = inserted.schematic_component_id

    // Map uuid to component id for later reference
    this.ctx.symbolUuidToComponentId?.set(uuid, componentId)

    // Create ports for pins
    if (libSymbol) {
      this.createPorts({
        symbol,
        libSymbol,
        unit: sheetInstance.unit,
        sourceComponentId: sourceComponent.source_component_id,
        componentId,
        componentCenter: cjPos,
      })
      const geometry = emitKicadSymbolGeometry({
        ctx: this.ctx,
        instance: symbol,
        unit: sheetInstance.unit,
        librarySymbol: libSymbol,
        schematicComponentId: componentId,
        componentCenter: cjPos,
      })
      this.ctx.db.schematic_component.update(componentId, {
        size: geometry.size,
      })
    }

    const unitSuffix = getSymbolUnitSuffix({
      librarySymbol: libSymbol,
      sheetInstance,
      kicadProject: this.ctx.kicadProject,
    })
    this.createPropertyTexts(symbol, reference + unitSuffix)

    // Update stats
    if (this.ctx.stats) {
      this.ctx.stats.components = (this.ctx.stats.components || 0) + 1
    }
  }

  private getProperty(
    symbol: SchematicSymbol,
    propName: string,
  ): string | undefined {
    const props = symbol.properties || []
    const prop = props.find((p: any) => p.key === propName)
    return prop?.value
  }

  private inferFtype(
    libId: string,
    reference: string,
  ): SupportedSourceComponentFtype {
    return inferSourceComponentFtype({
      name: libId,
      reference,
    })
  }

  private createPorts({
    symbol,
    libSymbol,
    unit,
    sourceComponentId,
    componentId,
    componentCenter,
  }: {
    symbol: SchematicSymbol
    libSymbol: SchematicSymbol
    unit: number
    sourceComponentId: string
    componentId: string
    componentCenter: { x: number; y: number }
  }) {
    if (!this.ctx.k2cMatSch) return
    const allPins = getPinsForSymbolInstance({
      librarySymbol: libSymbol,
      instance: symbol,
      unit,
    })

    if (allPins.length === 0) return

    const scaleFactor = Math.abs(this.ctx.k2cMatSch.a || 1 / 15)
    const transform = createSymbolTransform(
      symbol,
      componentCenter,
      scaleFactor,
    )

    for (const pin of allPins) {
      const pinAt = pin.at
      if (!pinAt) continue
      const portCenter = applyToPoint(transform, pinAt)
      const pinAngle = ((pinAt.angle ?? 0) * Math.PI) / 180
      const innerPoint = applyToPoint(transform, {
        x: pinAt.x + Math.cos(pinAngle) * (pin.length || 1),
        y: pinAt.y + Math.sin(pinAngle) * (pin.length || 1),
      })
      const pinNumberLabel = parseKicadOverlineText(pin.numberString || "")
      const pinNumberText = pinNumberLabel.text
      const facingDirection = this.vectorToDirection({
        x: portCenter.x - innerPoint.x,
        y: portCenter.y - innerPoint.y,
      })
      const sourcePort = this.ctx.db.source_port.insert({
        source_component_id: sourceComponentId,
        ...(pin.pinElectricalType === "no_connect"
          ? { do_not_connect: true }
          : {}),
        name:
          (pin.name ? getSourcePortNameFromKicadText(pin.name) : undefined) ||
          (/^\d+$/.test(pinNumberText) ? `pin${pinNumberText}` : pinNumberText),
        ...(/^\d+$/.test(pinNumberText)
          ? { pin_number: Number(pinNumberText) }
          : { port_hints: pinNumberText ? [pinNumberText] : [] }),
      })

      const sideOfComponent: "top" | "bottom" | "left" | "right" =
        facingDirection === "up"
          ? "top"
          : facingDirection === "down"
            ? "bottom"
            : facingDirection
      const schematicPort = {
        schematic_component_id: componentId,
        source_port_id: sourcePort.source_port_id,
        center: portCenter,
        facing_direction: facingDirection,
        side_of_component: sideOfComponent,
        pin_number: /^\d+$/.test(pinNumberText)
          ? Number(pinNumberText)
          : undefined,
        // Pin names are emitted as positioned schematic_text primitives.
        // A display_pin_label would make renderers draw the name twice.
        distance_from_component_edge:
          !pin.hidden && pin.length ? pin.length * scaleFactor : undefined,
      }
      this.ctx.db.schematic_port.insert(schematicPort)
    }
  }

  private vectorToDirection(vector: {
    x: number
    y: number
  }): "up" | "down" | "left" | "right" {
    if (Math.abs(vector.x) >= Math.abs(vector.y)) {
      return vector.x >= 0 ? "right" : "left"
    }
    return vector.y >= 0 ? "up" : "down"
  }

  private createPropertyTexts(symbol: SchematicSymbol, referenceText: string) {
    if (!this.ctx.k2cMatSch) return

    for (const property of symbol.properties) {
      if (property.hidden || property.effects?.hiddenText) continue

      // KiCad draws every field of a symbol that is not hidden and whose text
      // is not empty, and writes a field set to show its name as
      // "<name>: <text>" (SCH_FIELD::Plot and SCH_FIELD::GetShownText in
      // eeschema/sch_field.cpp).
      let text = property.value
      if (property.key === "Reference") text = referenceText
      if (property.showName) text = `${property.key}: ${text}`
      if (!text) continue

      let themeColor = FIELD_TEXT_COLOR
      if (property.key === "Reference" || property.key === "Value") {
        themeColor = REFERENCE_AND_VALUE_TEXT_COLOR
      }

      const textSize = property.effects?.font?.size
      this.ctx.db.schematic_text.insert({
        text,
        font_size: Math.max(
          0.05,
          getSchematicFontSize({
            kicadTextSize: Math.max(
              textSize?.height ?? 1.27,
              textSize?.width ?? 1.27,
            ),
            scaleFactor: Math.abs(this.ctx.k2cMatSch.a),
          }),
        ),
        position: applyToPoint(
          this.ctx.k2cMatSch,
          property.at ?? symbol.at ?? { x: 0, y: 0 },
        ),
        ...getSymbolFieldTextPlacement({ instance: symbol, property }),
        color: getKicadTextColor({
          fontColor: property.effects?.font?.color,
          themeColor,
        }),
      })
    }
  }
}
