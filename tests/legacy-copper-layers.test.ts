import { expect, test } from "bun:test"
import { KicadToCircuitJsonConverter } from "../lib"

function convert(board: string) {
  const converter = new KicadToCircuitJsonConverter()
  converter.addFile("board.kicad_pcb", board)
  converter.runUntilFinished()
  return converter.getOutput()
}

test.failing("legacy copper names resolve across footprints, pads, tracks and vias", () => {
  const db = convert(`(kicad_pcb (version 20171130) (generator "pcbnew")
    (layers (0 "Outer A" power) (1 GND power) (2 Link signal)
      (3 Plane mixed) (4 In4.Cu signal) (5 Spare jumper) (6 Bus signal)
      (31 Return power) (34 B.Paste user) (44 Edge.Cuts user))
    (net 1 Return)
    (gr_line (start 0 0) (end 10 0) (layer Edge.Cuts) (width 0.1))
    (gr_line (start 10 0) (end 10 10) (layer Edge.Cuts) (width 0.1))
    (gr_line (start 10 10) (end 0 10) (layer Edge.Cuts) (width 0.1))
    (gr_line (start 0 10) (end 0 0) (layer Edge.Cuts) (width 0.1))
    (zone (net 1) (net_name Return) (layer GND)
      (filled_polygon (pts (xy 1 1) (xy 2 1) (xy 2 2))))
    (footprint "Demo" (layer Return) (at 5 5 90)
      (fp_text reference C1 (at 0 0) (layer B.SilkS))
      (pad 1 smd rect (at 0 0 90) (size 1 1) (layers Return B.Paste) (net 1 Return))
      (pad 2 smd rect (at 2 0) (size 1 1) (layers B.Paste)))
    (segment (start 5 5) (end 6 5) (width 0.2) (layer Return) (net 1))
    (segment (start 6 5) (end 7 5) (width 0.2) (layer Bus) (net 1))
    (via (at 6 5) (size 0.6) (drill 0.3) (layers "Outer A" Return) (net 1)))`)
  expect(db.find((e) => e.type === "pcb_board")?.num_layers).toBe(8)
  expect(db.find((e) => e.type === "pcb_component")?.layer).toBe("bottom")
  const pads = db.filter((e) => e.type === "pcb_smtpad")
  expect(pads.map((p) => p.layer)).toEqual(["bottom"])
  expect(db.find((e) => e.type === "pcb_copper_pour")?.layer).toBe("inner1")
  expect(db.find((e) => e.type === "source_net")?.name).toBe("Return")
  const wires = db
    .filter((e) => e.type === "pcb_trace")
    .flatMap((t) => t.route)
    .filter((p) => p.route_type === "wire")
  expect(new Set(wires.map((p) => p.layer))).toEqual(
    new Set(["bottom", "inner6"]),
  )
  expect(db.find((e) => e.type === "pcb_via")?.layers).toEqual([
    "top",
    "inner1",
    "inner2",
    "inner3",
    "inner4",
    "inner5",
    "inner6",
    "bottom",
  ])
})

test.failing("a circular anchor can cross a diagonal inside the polygon bounds", () => {
  const db = convert(`(kicad_pcb (version 20171130) (generator "pcbnew")
    (layers (0 F.Cu signal) (31 B.Cu signal))
    (footprint "Demo" (layer F.Cu) (at 0 0)
      (fp_text reference U1 (at 0 0) (layer F.SilkS))
      (pad 1 smd custom (at 0 0) (size 1 1) (layers F.Cu)
        (options (clearance outline) (anchor circle))
        (primitives (gr_poly (pts (xy -1 -1) (xy 1 -1) (xy 1 -0.6)
          (xy -0.6 1) (xy -1 1)) (width 0))))))`)
  const pads = db.filter((e) => e.type === "pcb_smtpad")
  expect(pads.map((p) => p.shape)).toEqual(["polygon", "circle"])
  expect(pads[0]?.pcb_port_id).toBeDefined()
  expect(pads[1]).toMatchObject({
    radius: 0.5,
    pcb_port_id: pads[0]?.pcb_port_id,
  })
})
