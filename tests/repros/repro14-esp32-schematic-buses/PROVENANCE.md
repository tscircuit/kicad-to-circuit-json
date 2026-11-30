# ESP32-PoE bus drawing reproduction

Source: [Olimex ESP32-PoE Rev M2](https://github.com/OLIMEX/ESP32-POE/blob/deb38a377d50eadb04ddc7118a17a5ae58b1ee53/HARDWARE/ESP32-PoE-hardware-revision-M2/ESP32-PoE_Rev_M2.kicad_sch).

This excerpt retains all 50 bus segments and 44 bus entries, the scalar wires touching their endpoints. Selected expressions are copied verbatim: coordinates, signed entry sizes, strokes and UUIDs are unchanged. The rest of the circuit, unrelated annotations and embedded images are excluded. The symbol library is empty because this excerpt places no symbols.

This isolates drawing from the original file's separate parser failure on two local-label properties. Parser support for buses and entries is supplied by dependency PR [#345](https://github.com/tscircuit/kicad-to-circuit-json/pull/345). It does not expand bus members or infer bus connectivity.

The paired snapshot uses KiCad's actual SVG plot and the actual Circuit JSON schematic renderer, fitted to the same source-coordinate region. Numeric assertions compare every imported segment in native millimetres and ensure bus graphics do not become scalar electrical traces. No source logo or board has been redrawn.

The upstream Apache 2.0 license is reproduced in `LICENSE`.
