# RAM banks are shown by the Port writes of the Routine

A CPC 6128 program can keep its data in the banks 4 to 7 and show one at `#4000`-`#7FFF` by an `OUT` of RAM configuration `#C4` to `#C7`. Until 0.4.0, z80-tdd refused a source that stored bytes in a bank. A test showed a bank only with a Stub's `effect`, which needs a `CALL` to a routine of its own and the bank's bytes from somewhere else. A project whose code, data and screen fill more than 64 KB (twillight, 2026-12-11: the vine's streams in bank 4, the Hero's compiled sprites in bank 5) could then test only part of its program per build.

Since 0.5.0, the Program loads the banks 4 to 7 from the Assembler's blocks, and the Run applies each Port write that selects a RAM configuration: it copies the 16 KB of the selected bank into the CPU's memory at `#4000` and keeps aside the bytes it hides. The Run keeps the Write times of each bank apart. A Routine runs with its real `OUT (C),C`, at its real duration, on the same source as the SNA.

## Considered Options

- **A Stub's `effect`** (until 0.4.0): no change to z80-tdd, but each bank switch becomes a `CALL` (8 NOPs more), and the default build must still know the labels of the bytes in the banks.
- **Two builds, one per bank in the window**: no change to z80-tdd, but labels of the missing bank need stand-ins, and a test that crosses both banks times one of them with a Stub.
- **A Write time by CPU address, whatever bank was shown**: one table of 64 KB, no copy at a switch. But the CRTC always reads the main 64 KB, even in `#C4` to `#C7`. A write in bank 5 at `#4000` would then give a Write time to a screen byte at `#4000` that the Routine did not write, and a beam race test on that screen would pass on a false time.
- **A full memory map of the CPU core**: the core reads and writes through 4 pages of 16 KB. It would avoid the 16 KB copy at each switch, but cell80 owns a flat 64 KB in WebAssembly (ADR 0004), and a copy costs far less than a Run.

## Consequences

- Only `#C0` and `#C4` to `#C7` are shown. `#C1` to `#C3`, which also move the main 64 KB, and the configurations of expansions beyond 128 KB fail the Run with the value, the port and the PC.
- A Port write selects a configuration when its port has bit 15 at 0 and its value has bits 7 and 6 set, as the 6128's decoding does. Other Gate Array writes (pen, ink, mode) change nothing.
- `memory()`, the Memory changes and a Stub's `effect` see the 64 KB the CPU sees. The Memory changes compare the bank shown at the end with that same bank before the Run, so a Routine that ends with a bank shown does not report the difference between two banks as changes.
- A Write time stays with the byte written: the Run records it in the bank shown at that moment. `writeTimes()` gives the Write times of the bytes `memory()` gives, and a write in a bank hidden at the end has none there.
- A Routine that returns with a bank shown and its SP in `#4000`-`#7FFF` reads its return address from that bank, as the 6128 does. The Run goes on from there and usually reaches its NOP limit.
- The RASM adapter does not read banks yet: it saves the main 64 KB only.
- From 0.5.1, a test writes bytes in a bank by the `memory` option with `bank`, and reads a bank after the Run by `bankMemory()`, shown or hidden. Without them, a test of a routine that reads or fills a bank needed a Stub at the right place, or code of its own to copy the bytes (twillight, 2026-12-11). The Write times of a hidden bank stay out of reach.
