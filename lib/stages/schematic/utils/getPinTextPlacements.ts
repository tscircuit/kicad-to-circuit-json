import type { Point, SchematicText } from "circuit-json"

type PinTextPlacement = Pick<SchematicText, "position" | "rotation" | "anchor">

// schematic_text rotation is the negated KiCad text angle, and KiCad writes
// vertical pin text at 90 degrees: read from bottom to top.
const VERTICAL_PIN_TEXT_ROTATION = -90

/**
 * KiCad writes the name and the number of a pin along the pin, the readable
 * way: from left to right on a horizontal pin and from bottom to top on a
 * vertical one, whichever way the pin points.
 *
 * A pin name offset of 0 puts the name beside the pin, on the side the tops of
 * its letters face: above a horizontal pin, left of a vertical one. The number
 * goes on the other side. Any other offset puts the name inside the symbol,
 * that far past the end of the pin, and the number takes the place beside the
 * pin that the name left. So does the number of a pin whose name is not drawn.
 *
 * The pin has already been carried through the rotation and mirroring of its
 * symbol, so all of this is decided by where the pin ended up on the sheet.
 * Points and distances are in Circuit JSON units, where y points up.
 */
export function getPinTextPlacements({
  pinStart,
  pinEnd,
  pinNameOffset,
  distanceBesidePin,
  isNameDrawn,
}: {
  /** The end of the pin that wires connect to */
  pinStart: Point
  /** The end of the pin at the symbol */
  pinEnd: Point
  pinNameOffset: number
  /** From the middle of the pin line to where text beside it is attached */
  distanceBesidePin: number
  isNameDrawn: boolean
}): { name: PinTextPlacement; number: PinTextPlacement } {
  const pinLength = Math.hypot(pinEnd.x - pinStart.x, pinEnd.y - pinStart.y)
  const intoSymbol =
    pinLength > 0 && Number.isFinite(pinLength)
      ? {
          x: (pinEnd.x - pinStart.x) / pinLength,
          y: (pinEnd.y - pinStart.y) / pinLength,
        }
      : { x: 1, y: 0 }
  const pinMiddle = {
    x: (pinStart.x + pinEnd.x) / 2,
    y: (pinStart.y + pinEnd.y) / 2,
  }

  let rotation: number
  let isWrittenIntoSymbol: boolean
  if (Math.abs(intoSymbol.y) > Math.abs(intoSymbol.x)) {
    rotation = VERTICAL_PIN_TEXT_ROTATION
    isWrittenIntoSymbol = intoSymbol.y > 0
  } else {
    rotation = 0
    isWrittenIntoSymbol = intoSymbol.x > 0
  }
  let writingDirection = intoSymbol
  if (!isWrittenIntoSymbol) {
    writingDirection = { x: -intoSymbol.x, y: -intoSymbol.y }
  }
  // The tops of the letters face a quarter turn counterclockwise from the
  // direction the text is written in.
  const letterTopDirection = { x: -writingDirection.y, y: writingDirection.x }

  // Text beside the pin is centred on the pin. On the side the tops of the
  // letters face it stands on the pin, on the other side it hangs from it.
  const standingOnPin: PinTextPlacement = {
    position: {
      x: pinMiddle.x + letterTopDirection.x * distanceBesidePin,
      y: pinMiddle.y + letterTopDirection.y * distanceBesidePin,
    },
    rotation,
    anchor: "bottom",
  }
  const hangingFromPin: PinTextPlacement = {
    position: {
      x: pinMiddle.x - letterTopDirection.x * distanceBesidePin,
      y: pinMiddle.y - letterTopDirection.y * distanceBesidePin,
    },
    rotation,
    anchor: "top",
  }

  if (pinNameOffset === 0) {
    if (isNameDrawn) {
      return { name: standingOnPin, number: hangingFromPin }
    }
    // A number without a name takes the name's place.
    return { name: standingOnPin, number: standingOnPin }
  }

  // Text inside the symbol starts or ends where the offset puts it, whichever
  // keeps it running away from the pin.
  const insideSymbol: PinTextPlacement = {
    position: {
      x: pinEnd.x + intoSymbol.x * pinNameOffset,
      y: pinEnd.y + intoSymbol.y * pinNameOffset,
    },
    rotation,
    anchor: "right",
  }
  if (isWrittenIntoSymbol) {
    insideSymbol.anchor = "left"
  }

  return { name: insideSymbol, number: standingOnPin }
}
