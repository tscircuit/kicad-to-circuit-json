export type SexprNode =
  | { kind: "atom"; token: string; quoted: boolean }
  | { kind: "list"; items: SexprNode[] }

export function parseKicadSexprNodes(input: string): SexprNode[] {
  const roots: SexprNode[] = []
  const stack: Array<{ kind: "list"; items: SexprNode[] }> = []
  let index = 0

  while (index < input.length) {
    const ch = input[index]!

    if (/\s/.test(ch)) {
      index++
      continue
    }

    if (ch === ";") {
      while (index < input.length && input[index] !== "\n") {
        index++
      }
      continue
    }

    if (ch === "(") {
      const listNode: { kind: "list"; items: SexprNode[] } = {
        kind: "list",
        items: [],
      }
      const parentList = stack[stack.length - 1]
      if (parentList) {
        parentList.items.push(listNode)
      } else {
        roots.push(listNode)
      }
      stack.push(listNode)
      index++
      continue
    }

    if (ch === ")") {
      stack.pop()
      index++
      continue
    }

    if (ch === '"') {
      index++
      let decoded = ""
      while (index < input.length) {
        const currentChar = input[index++]!
        if (currentChar === '"') break
        if (currentChar === "\\" && index < input.length) {
          const escaped = input[index++]!
          decoded +=
            escaped === "n"
              ? "\n"
              : escaped === "r"
                ? "\r"
                : escaped === "t"
                  ? "\t"
                  : escaped
        } else {
          decoded += currentChar
        }
      }
      const atomNode: SexprNode = {
        kind: "atom",
        token: decoded,
        quoted: true,
      }
      const parentList = stack[stack.length - 1]
      if (parentList) {
        parentList.items.push(atomNode)
      } else {
        roots.push(atomNode)
      }
      continue
    }

    const start = index
    while (index < input.length) {
      const nextChar = input[index]!
      if (
        /\s/.test(nextChar) ||
        nextChar === "(" ||
        nextChar === ")" ||
        nextChar === '"'
      ) {
        break
      }
      index++
    }
    const atomNode: SexprNode = {
      kind: "atom",
      token: input.slice(start, index),
      quoted: false,
    }
    const parentList = stack[stack.length - 1]
    if (parentList) {
      parentList.items.push(atomNode)
    } else {
      roots.push(atomNode)
    }
  }

  return roots
}
