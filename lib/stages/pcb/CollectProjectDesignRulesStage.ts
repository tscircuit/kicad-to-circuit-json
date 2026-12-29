import type { ManufacturingDrcProperties, SourceNet } from "circuit-json"
import {
  ConverterStage,
  type KicadNetClass,
  type KicadNetSettings,
} from "../../types"
import {
  getKicadNetClasses,
  isNetClassRegexSupported,
} from "./get-kicad-net-class"

/**
 * Board Setup > Constraints in KiCad, by what its DRC measures with each, and
 * the pcb_board minimums that bound the same distance. The minimum via annular
 * width, the microvia sizes and the silkscreen rules have no pcb_board field.
 */
const PCB_BOARD_FIELDS_BY_KICAD_RULE = {
  // Width of a track.
  min_track_width: ["min_trace_width"],
  // Pad diameter of a via.
  min_via_diameter: ["min_via_pad_diameter"],
  // Drill of a via or of a through-hole pad.
  min_through_hole_diameter: ["min_via_hole_diameter"],
  min_via_drill: ["min_via_hole_diameter"],
  // Edge to edge distance of two drilled holes, of vias and pads alike.
  min_hole_to_hole: [
    "min_via_hole_edge_to_via_hole_edge_clearance",
    "min_plated_hole_drill_edge_to_drill_edge_clearance",
  ],
  // Hole edge to the copper of another item.
  min_hole_clearance: ["min_trace_to_hole_edge_clearance"],
  // Copper to the board edge.
  min_copper_edge_clearance: ["min_board_edge_clearance"],
  // Copper to copper of different nets: the floor under every net class.
  min_clearance: [
    "min_trace_to_pad_edge_clearance",
    "min_pad_edge_to_pad_edge_clearance",
    "min_different_net_trace_edge_to_trace_edge_clearance",
    "min_via_edge_to_pad_edge_clearance",
  ],
} satisfies Record<string, (keyof ManufacturingDrcProperties)[]>

type BoardRule = keyof typeof PCB_BOARD_FIELDS_BY_KICAD_RULE
type NetRule = "track_width" | "clearance"
// These have only a subset of KiCad's item pairs in ManufacturingDrcProperties.
const UNSUPPORTED_SCOPES: Partial<Record<BoardRule, string>> = {
  min_clearance: "via-to-via and trace-to-via copper",
  min_hole_clearance: "hole clearance outside trace-to-non-plated-hole pairs",
  min_hole_to_hole: "mixed via and pad drills",
  min_through_hole_diameter: "non-via drills",
}

type ClassSource = {
  file: string
  rule: string
  netClass: string
  valueMm: number
}

// Colors and schematic line styles aren't PCB constraints.
const CLASS_METADATA = new Set([
  "name",
  "priority",
  "nets",
  "pcb_color",
  "schematic_color",
  "line_style",
  "bus_width",
  "wire_width",
  "track_width",
  "clearance",
])

/** Board minima and nominal class widths have different scopes and meanings. */
export class CollectProjectDesignRulesStage extends ConverterStage {
  step(): boolean {
    const boardRules = this.collectBoardRules()
    this.collectNetRules(boardRules)

    this.finished = true
    return false
  }

  private collectBoardRules(): ManufacturingDrcProperties {
    const board = this.ctx.db.pcb_board.list()[0]
    const kicadRules = this.ctx.kicadProject?.board?.design_settings?.rules
    const setup = this.ctx.kicadPcb?.setup
    const boardRules: ManufacturingDrcProperties = {}
    const inputs: [file: string, rule: string, value: unknown, key: string][] =
      []
    for (const [key, value] of Object.entries(kicadRules ?? {})) {
      inputs.push([
        this.ctx.kicadProjectPath ?? ".kicad_pro",
        `board.design_settings.rules.${key}`,
        value,
        key,
      ])
    }
    if (setup) {
      // last_trace_width, via_size and via_drill are editing presets, not floors.
      const file = this.ctx.kicadPcbPath ?? ".kicad_pcb"
      inputs.push(
        [file, "setup.trace_min", setup.traceMin, "min_track_width"],
        [file, "setup.via_min_size", setup.viaMinSize, "min_via_diameter"],
        [file, "setup.via_min_drill", setup.viaMinDrill, "min_via_drill"],
        [
          file,
          "setup.uvia_min_size",
          setup.uviaMinSize,
          "min_microvia_diameter",
        ],
        [
          file,
          "setup.uvia_min_drill",
          setup.uviaMinDrill,
          "min_microvia_drill",
        ],
        [file, "setup.uvias_allowed", setup.uviasAllowed, "allow_microvias"],
        [file, "setup.zone_clearance", setup.zoneClearance, "zone_clearance"],
      )
    }

    for (const [file, rule, value, key] of inputs) {
      if (value === undefined || value === 0) continue
      if (!Object.hasOwn(PCB_BOARD_FIELDS_BY_KICAD_RULE, key)) {
        this.ctx.warnings?.push(`${file}: unsupported ${rule} (${value})`)
        continue
      }
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        // Includes the old negative outline-width sentinel, not a distance.
        this.ctx.warnings?.push(
          `${file}: unsupported ${rule} (${value}); expected a non-negative dimension in mm`,
        )
        continue
      }
      const unsupported = UNSUPPORTED_SCOPES[key as BoardRule]
      if (unsupported) {
        this.ctx.warnings?.push(
          `${file}: ${rule} unsupported for ${unsupported}`,
        )
      }
      for (const field of PCB_BOARD_FIELDS_BY_KICAD_RULE[key as BoardRule]) {
        boardRules[field] = Math.max(
          boardRules[field] ?? 0,
          board?.[field] ?? 0,
          value,
        )
        if (board) {
          this.ctx.designRuleSources?.push({
            file,
            rule,
            valueMm: value,
            targetId: board.pcb_board_id,
            field,
          })
        }
      }
    }
    if (Object.keys(boardRules).length) {
      if (board) {
        this.ctx.db.pcb_board.update(board.pcb_board_id, boardRules)
      } else {
        this.ctx.warnings?.push(
          "Cannot apply board minima: no pcb_board outline",
        )
      }
    }
    return boardRules
  }

  private getNetRules(widthFloor: number | undefined): {
    netSettings: KicadNetSettings
    sources: Map<KicadNetClass, Partial<Record<NetRule, ClassSource>>>
  } {
    const project = this.ctx.kicadProject?.net_settings
    const legacy = this.ctx.legacyNetClasses ?? []
    const setupClearance = this.ctx.kicadPcb?.setup?.traceClearance
    if (legacy.length && project?.classes?.length) {
      throw new Error(
        "Ambiguous net classes: both .kicad_pro and legacy board net_class definitions",
      )
    }
    const modern = legacy.length ? undefined : project
    const netSettings: KicadNetSettings = modern ?? { classes: legacy }
    const file = modern
      ? (this.ctx.kicadProjectPath ?? ".kicad_pro")
      : (this.ctx.kicadPcbPath ?? ".kicad_pcb")
    const classes = netSettings.classes ?? []
    const sources = new Map<
      KicadNetClass,
      Partial<Record<NetRule, ClassSource>>
    >()
    const seen = new Set<string>()
    const members = new Set<string>()
    for (const [index, netClass] of classes.entries()) {
      if (!netClass.name || seen.has(netClass.name)) {
        throw new Error(
          `${file}: missing or duplicate net class name "${netClass.name}"`,
        )
      }
      seen.add(netClass.name)
      if ((netSettings.meta?.version ?? 0) < 3 && netClass.name !== "Default") {
        for (const name of netClass.nets ?? []) {
          if (members.has(name)) {
            throw new Error(
              `${file}: "${name}" belongs to multiple legacy net classes`,
            )
          }
          members.add(name)
        }
      }
      for (const [key, value] of Object.entries(netClass)) {
        if (!CLASS_METADATA.has(key) && value != null && value !== 0) {
          this.ctx.warnings?.push(
            `${file}: unsupported net class "${netClass.name}".${key} (${value})`,
          )
        }
      }
      const rules: Partial<Record<NetRule, ClassSource>> = {}
      sources.set(netClass, rules)
      for (const key of ["track_width", "clearance"] as const) {
        const value = netClass[key]
        if (value === undefined || (key === "clearance" && value === 0)) {
          continue
        }
        const rule = modern
          ? `net_settings.classes[${index}].${key}`
          : `net_class.${key === "track_width" ? "trace_width" : key}`
        if (!Number.isFinite(value) || value <= 0) {
          this.ctx.warnings?.push(
            `${file}: invalid ${rule} (${value}) for "${netClass.name}"`,
          )
        } else if (
          key === "track_width" &&
          widthFloor !== undefined &&
          value < widthFloor
        ) {
          this.ctx.warnings?.push(
            `${file}: nominal ${rule} (${value}) for "${netClass.name}" below minimum ${widthFloor} mm; not applied`,
          )
        } else {
          rules[key] = { file, rule, valueMm: value, netClass: netClass.name }
        }
      }
    }

    for (const { pattern, netclass } of netSettings.netclass_patterns ?? []) {
      if (
        netclass === undefined ||
        !seen.has(netclass) ||
        pattern === undefined
      ) {
        this.ctx.warnings?.push(
          `${file}: unresolved net class pattern "${pattern}" → "${netclass}"`,
        )
      }
      if (pattern === undefined || isNetClassRegexSupported(pattern)) continue
      this.ctx.warnings?.push(
        `Net class pattern "${pattern}" uses unsupported regular expression syntax; only its wildcard reading was applied`,
      )
    }
    for (const [net, assignment] of Object.entries(
      netSettings.netclass_assignments ?? {},
    )) {
      for (const name of [assignment].flat()) {
        if (!seen.has(name)) {
          this.ctx.warnings?.push(
            `${file}: "${net}" references undefined net class "${name}"`,
          )
        }
      }
    }

    // Old setup clearance is a Default class value, not a global floor.
    // Do not modify the project or the original class records.
    if (setupClearance !== undefined && setupClearance !== 0) {
      const pcbFile = this.ctx.kicadPcbPath ?? ".kicad_pcb"
      const defaultClass = classes.find((c) => c.name === "Default")
      if (!Number.isFinite(setupClearance) || setupClearance < 0) {
        this.ctx.warnings?.push(
          `${pcbFile}: invalid setup.trace_clearance (${setupClearance})`,
        )
      } else if (setupClearance > (defaultClass?.clearance ?? 0)) {
        const setupClass = {
          ...defaultClass,
          name: "Default",
          clearance: setupClearance,
        }
        sources.set(setupClass, {
          ...(defaultClass && sources.get(defaultClass)),
          clearance: {
            file: pcbFile,
            rule: "setup.trace_clearance",
            valueMm: setupClearance,
            netClass: "Default",
          },
        })
        if (defaultClass) sources.delete(defaultClass)
        return {
          netSettings: {
            ...netSettings,
            classes: [...classes.filter((c) => c !== defaultClass), setupClass],
          },
          sources,
        }
      }
    }
    return { netSettings, sources }
  }

  private collectNetRules(boardRules: ManufacturingDrcProperties): void {
    const board = this.ctx.db.pcb_board.list()[0]
    const { netSettings, sources } = this.getNetRules(
      boardRules.min_trace_width ?? board?.min_trace_width,
    )
    if (!sources.size) return
    const classClearance = Array.from(sources.values()).find(
      (s) => s.clearance,
    )?.clearance
    if (classClearance) {
      this.ctx.warnings?.push(
        `${classClearance.file}: net class clearance imported for traces; unsupported for pairs without a trace`,
      )
    }
    const defaultClass = netSettings.classes?.find(
      (c) => c.name === "Default" && c.track_width !== undefined,
    )
    const nominal = defaultClass && sources.get(defaultClass)?.track_width
    if (board && nominal) {
      this.ctx.db.pcb_board.update(board.pcb_board_id, {
        default_nominal_trace_width: nominal.valueMm,
      })
      this.ctx.designRuleSources?.push({
        ...nominal,
        targetId: board.pcb_board_id,
        field: "default_nominal_trace_width",
      })
    }
    if (!this.ctx.netNumToSourceNetId) return
    const clearanceFloor =
      boardRules.min_different_net_trace_edge_to_trace_edge_clearance ??
      board?.min_different_net_trace_edge_to_trace_edge_clearance
    for (const [netKey, sourceNetId] of this.ctx.netNumToSourceNetId) {
      const kicadNetName = this.ctx.netNumToKicadNetName?.get(netKey)
      if (!kicadNetName) continue

      // KiCad 9+ inherits each property independently in priority order.
      const netClasses = getKicadNetClasses({ netSettings, kicadNetName })
      const widthClass = netClasses.find((c) => c.track_width !== undefined)
      const clearanceClass = netClasses.find((c) => c.clearance !== undefined)
      const width = widthClass && sources.get(widthClass)?.track_width
      const clearance = clearanceClass && sources.get(clearanceClass)?.clearance
      const updates: Partial<SourceNet> = {}
      if (width) {
        updates.trace_width = width.valueMm
        this.ctx.designRuleSources?.push({
          ...width,
          kicadNetName,
          targetId: sourceNetId,
          field: "trace_width",
        })
      }
      if (clearance) {
        updates.min_trace_clearance = Math.max(
          clearance.valueMm,
          clearanceFloor ?? 0,
          this.ctx.db.source_net.get(sourceNetId)?.min_trace_clearance ?? 0,
        )
        this.ctx.designRuleSources?.push({
          ...clearance,
          kicadNetName,
          targetId: sourceNetId,
          field: "min_trace_clearance",
        })
      }
      if (width || clearance) {
        this.ctx.db.source_net.update(sourceNetId, updates)
      }
    }
  }
}
