import type { KicadNetClass } from "../types"

const LEGACY_METADATA = new Set([
  "kicad_pcb.host",
  "kicad_pcb.page",
  "general.drawings",
  "general.tracks",
  "general.zones",
  "general.modules",
  "general.nets",
  "general.links",
  "general.no_connects",
  "general.area",
  "setup.user_trace_width",
  "setup.user_via",
  "setup.user_diff_pair",
])

const SETUP_RULES = new Set([
  "trace_min",
  "via_min_size",
  "via_min_drill",
  "trace_clearance",
])

/**
 * kicadts does not recognize the KiCad 4/5 top-level net_class form or the
 * accompanying obsolete header, object counts and editor presets. Leave all
 * geometry and quoted text to the board parser.
 * Membership is the same explicit list as in KiCad 6 project classes.
 */
export function extractLegacyNetClasses(
  board: string,
  path: string,
  warnings: string[],
): { board: string; classes: KicadNetClass[] } {
  const classes: KicadNetClass[] = []
  if (
    !/\(\s*(?:net_class|host|trace_min|via_min_size|via_min_drill|trace_clearance)\s/.test(
      board,
    )
  ) {
    return { board, classes }
  }

  const pieces: string[] = []
  const forms: { start: number; key?: string }[] = []
  const setupKeys = new Set<string>()
  let lastEnd = 0
  let classTokens: string[] | undefined
  const tokenPattern = /;[^\n]*|"(?:\\.|[^"\\])*"|[()]|[^\s()"]+/g
  for (const match of board.matchAll(tokenPattern)) {
    const token = match[0]
    if (token.startsWith(";")) continue
    if (token === "(") {
      forms.push({ start: match.index })
    } else if (token === ")") {
      const form = forms.pop()
      if (!form?.key) throw new Error(`${path}: malformed board form`)
      const { key, start } = form
      const parent = forms.at(-1)?.key
      if (forms.length === 2 && parent === "setup" && SETUP_RULES.has(key)) {
        // The board parser would otherwise keep just the last value.
        if (setupKeys.has(key)) {
          throw new Error(`${path}: duplicate setup.${key}`)
        }
        setupKeys.add(key)
      }
      if (forms.length === 1 && classTokens) {
        classes.push(parseClass(classTokens, path, warnings))
        classTokens = undefined
      } else if (forms.length > 2 || !LEGACY_METADATA.has(`${parent}.${key}`)) {
        classTokens?.push(token)
        continue
      }
      pieces.push(board.slice(lastEnd, start))
      lastEnd = match.index + 1
      continue
    } else {
      const form = forms.at(-1)
      if (form && !form.key) {
        form.key = token
        if (forms.length === 2 && token === "net_class") {
          classTokens = []
          continue
        }
      }
    }
    classTokens?.push(token)
  }
  if (classTokens) throw new Error(`${path}: unterminated net_class`)
  pieces.push(board.slice(lastEnd))
  return { board: pieces.join(""), classes }
}

function parseClass(
  tokens: string[],
  path: string,
  warnings: string[],
): KicadNetClass {
  const name = tokens[0]
  if (!name || name === "(" || !tokens[1] || tokens[1] === "(") {
    throw new Error(`${path}: expected a net_class name and description`)
  }
  const nets: string[] = []
  const netClass: KicadNetClass = {
    name: name.startsWith('"') ? JSON.parse(name) : name,
    nets,
  }
  for (let i = 2; i < tokens.length; i += 4) {
    const key = tokens[i + 1]
    const value = tokens[i + 2]
    if (tokens[i] !== "(" || !key || !value || tokens[i + 3] !== ")") {
      throw new Error(`${path}: malformed rule in net_class ${name}`)
    }
    if (key === "add_net") {
      nets.push(value.startsWith('"') ? JSON.parse(value) : value)
    } else if (key === "trace_width" || key === "clearance") {
      const field = key === "trace_width" ? "track_width" : key
      if (netClass[field] !== undefined || !/^\d*\.?\d+$/.test(value)) {
        throw new Error(
          `${path}: duplicate or invalid net_class ${name}.${key}`,
        )
      }
      netClass[field] = Number(value)
    } else {
      warnings.push(`${path}: unsupported net_class ${name}.${key} (${value})`)
    }
  }
  return netClass
}
