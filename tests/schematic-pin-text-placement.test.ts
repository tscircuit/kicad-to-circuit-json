import { expect, test } from "bun:test"
import type { SchematicText } from "circuit-json"
import { applyToPoint, inverse } from "transformation-matrix"
import { KicadToCircuitJsonConverter } from "../lib"

/** The way a pin points on the sheet, from the end wires connect to */
type PinDirection = "right" | "left" | "down" | "up"

type PinTextPlacement = [
  /** Measured from the middle of the pin, or from its end at the symbol */
  from: "middle" | "end",
  /** Millimetres on the sheet, where y points down */
  dx: number,
  dy: number,
  rotation: SchematicText["rotation"],
  anchor: SchematicText["anchor"],
]

type PinTextPlacements = Record<
  PinDirection,
  { name: PinTextPlacement; number: PinTextPlacement }
>

// How KiCad 10.0.1 places the name and the number of a pin, read from its own
// drawing of a box with a pin on each side, placed in every rotation and
// mirroring. The 12 placements agree: only the way the pin ends up pointing on
// the sheet counts. rotation and anchor are the schematic_text values that
// give the same drawing. A rotation of -90 is text read from bottom to top.
const kicadPinTextPlacements: Record<string, PinTextPlacements> = {
  // The name beside the pin, the number on the other side
  "(pin_names (offset 0))": {
    right: {
      name: ["middle", 0, -0.254, 0, "bottom"],
      number: ["middle", 0, 0.254, 0, "top"],
    },
    left: {
      name: ["middle", 0, -0.254, 0, "bottom"],
      number: ["middle", 0, 0.254, 0, "top"],
    },
    down: {
      name: ["middle", -0.254, 0, -90, "bottom"],
      number: ["middle", 0.254, 0, -90, "top"],
    },
    up: {
      name: ["middle", -0.254, 0, -90, "bottom"],
      number: ["middle", 0.254, 0, -90, "top"],
    },
  },
  // The name inside the symbol, the number beside the pin
  "(pin_names (offset 1.016))": {
    right: {
      name: ["end", 1.016, 0, 0, "left"],
      number: ["middle", 0, -0.254, 0, "bottom"],
    },
    left: {
      name: ["end", -1.016, 0, 0, "right"],
      number: ["middle", 0, -0.254, 0, "bottom"],
    },
    down: {
      name: ["end", 0, 1.016, -90, "right"],
      number: ["middle", -0.254, 0, -90, "bottom"],
    },
    up: {
      name: ["end", 0, -1.016, -90, "left"],
      number: ["middle", -0.254, 0, -90, "bottom"],
    },
  },
}

const symbolAngles = [0, 90, 180, 270]
const symbolMirrors = [undefined, "x", "y"]

// One box per pin name setting, rotation and mirroring. Every pin on the sheet
// has its own number, and the name N followed by that number.
const boxPlacements = Object.keys(kicadPinTextPlacements).flatMap(
  (pinNames, pinNamesIndex) =>
    symbolMirrors.flatMap((mirror, mirrorIndex) =>
      symbolAngles.map((angle, angleIndex) => {
        const boxIndex =
          (pinNamesIndex * symbolMirrors.length + mirrorIndex) *
            symbolAngles.length +
          angleIndex
        return {
          pinNames,
          angle,
          mirror,
          libraryId: `test:Box${boxIndex}`,
          x: 30 + (mirrorIndex * symbolAngles.length + angleIndex) * 30,
          y: 30 + pinNamesIndex * 30,
          pinNumbers: [1, 2, 3, 4].map((pin) => boxIndex * 4 + pin),
        }
      }),
    ),
)

function createSchematicWithOneBoxPerPlacement() {
  const pin = (at: string, pinNumber: number) => `
        (pin passive line (at ${at}) (length 3.81)
          (name "N${pinNumber}" (effects (font (size 1.27 1.27))))
          (number "${pinNumber}" (effects (font (size 1.27 1.27))))
        )`
  const librarySymbols = boxPlacements.map(
    ({ libraryId, pinNames, pinNumbers }) => `
    (symbol "${libraryId}"
      ${pinNames}
      (property "Reference" "U" (at 0 0 0) (effects (font (size 1.27 1.27)) (hide yes)))
      (symbol "${libraryId.replace("test:", "")}_1_1"
        (rectangle (start -6.35 6.35) (end 6.35 -6.35)
          (stroke (width 0) (type default))
          (fill (type none))
        )${pin("-10.16 0 0", pinNumbers[0]!)}${pin("10.16 0 180", pinNumbers[1]!)}${pin("0 10.16 270", pinNumbers[2]!)}${pin("0 -10.16 90", pinNumbers[3]!)}
      )
    )`,
  )
  const symbols = boxPlacements.map(
    ({ libraryId, x, y, angle, mirror }, boxIndex) => `
  (symbol
    (lib_id "${libraryId}")
    (at ${x} ${y} ${angle})
    ${mirror ? `(mirror ${mirror})` : ""}
    (unit 1)
    (uuid "00000000-0000-4000-8000-${String(boxIndex).padStart(12, "0")}")
  )`,
  )

  return `(kicad_sch
  (version 20260101)
  (generator "eeschema")
  (uuid "00000000-0000-4000-8000-ffffffffffff")
  (paper "A3")
  (lib_symbols${librarySymbols.join("")}
  )${symbols.join("")}
)`
}

const directionVectors = {
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
}

const oppositeDirections = {
  right: "left",
  left: "right",
  down: "up",
  up: "down",
} as const

const roundToMicrometre = (millimetres: number) =>
  Math.round(millimetres * 1000) / 1000

test("pin names and numbers are placed where KiCad places them for every rotation and mirroring of their symbol", () => {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile(
    "pin-text-placement.kicad_sch",
    createSchematicWithOneBoxPerPlacement(),
  )
  converter.runUntilFinished()
  const circuitJson = converter.getOutput()
  const circuitJsonToKicadSheet = inverse(converter.ctx!.k2cMatSch!)
  const kicadSheetScale = Math.abs(circuitJsonToKicadSheet.a)

  const getTextOnSheet = (text: string) => {
    const schematicText = circuitJson.find(
      (element) => element.type === "schematic_text" && element.text === text,
    )
    if (schematicText?.type !== "schematic_text") {
      throw new Error(`Expected the pin text ${text}`)
    }
    const position = applyToPoint(
      circuitJsonToKicadSheet,
      schematicText.position,
    )

    return [
      roundToMicrometre(position.x),
      roundToMicrometre(position.y),
      schematicText.rotation,
      schematicText.anchor,
    ]
  }

  const importedPinTexts: Record<string, unknown> = {}
  const kicadPinTexts: Record<string, unknown> = {}
  for (const { pinNames, angle, mirror, pinNumbers } of boxPlacements) {
    for (const pinNumber of pinNumbers) {
      const port = circuitJson.find(
        (element) =>
          element.type === "schematic_port" && element.pin_number === pinNumber,
      )
      if (
        port?.type !== "schematic_port" ||
        !port.facing_direction ||
        !port.distance_from_component_edge
      ) {
        throw new Error(`Expected the port of pin ${pinNumber}`)
      }

      // A port faces away from its symbol. The pin points the other way.
      const pinDirection = oppositeDirections[port.facing_direction]
      const pinVector = directionVectors[pinDirection]
      const pinLength = port.distance_from_component_edge * kicadSheetScale
      const pinStart = applyToPoint(circuitJsonToKicadSheet, port.center)
      const pinPoints = {
        middle: {
          x: pinStart.x + (pinVector.x * pinLength) / 2,
          y: pinStart.y + (pinVector.y * pinLength) / 2,
        },
        end: {
          x: pinStart.x + pinVector.x * pinLength,
          y: pinStart.y + pinVector.y * pinLength,
        },
      }
      const placeOnSheet = ([
        from,
        dx,
        dy,
        rotation,
        anchor,
      ]: PinTextPlacement) => [
        roundToMicrometre(pinPoints[from].x + dx),
        roundToMicrometre(pinPoints[from].y + dy),
        rotation,
        anchor,
      ]

      const pinLabel = `${pinNames} rotated ${angle}${mirror ? ` mirrored ${mirror}` : ""}, pin ${pinNumber} pointing ${pinDirection}`
      const kicadPlacement = kicadPinTextPlacements[pinNames]![pinDirection]
      kicadPinTexts[pinLabel] = {
        name: placeOnSheet(kicadPlacement.name),
        number: placeOnSheet(kicadPlacement.number),
      }
      importedPinTexts[pinLabel] = {
        name: getTextOnSheet(`N${pinNumber}`),
        number: getTextOnSheet(String(pinNumber)),
      }
    }
  }

  expect(Object.keys(kicadPinTexts)).toHaveLength(96)
  expect(importedPinTexts).toEqual(kicadPinTexts)
})
