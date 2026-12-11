# z80-tdd

A tool for writing Z80 assembly test-first: each test runs a piece of Z80 code from a real Amstrad CPC project and checks the machine state it leaves behind.

## Language

**Routine**:
The piece of Z80 assembly code a test exercises, entered at a label and finished when control returns to the address the test called it from.
_Avoid_: Function, subroutine, procedure

**Run**:
One execution of a **Routine** inside the tool, from its entry label until it returns or exceeds its time limit.
_Avoid_: Call, execution, invocation

**Assembler**:
The external program that turns the CPC project's source into machine code and a symbol table; z80-tdd supports RASM and FantAMS.
_Avoid_: Compiler, toolchain

**Configuration file**:
The typed `z80-tdd.config.ts` at the root of the CPC project, holding the **Assembler**, the default source file, the default SP, the default **NOP limit** and the **Port mask**; a test file or a **Run** can override each.
_Avoid_: Settings file, config

**CPU**:
The emulated Z80 processor that executes a **Run**, with its registers and flags.
_Avoid_: Processor

**Program**:
The machine code and symbol table the **Assembler** produces from one source file of the CPC project, loaded at its real addresses before each **Run**.
_Avoid_: Build, binary, image

**Memory change**:
One byte whose value after a **Run** differs from its value before, given by address, old value and new value.
_Avoid_: Diff, side effect

**Write time**:
The NOPs a **Run** has lasted at the end of the instruction or **Stub** call that last wrote a byte, even with the value the byte held, and on the stack too, which the **Memory changes** leave out; a byte the Run never wrote has none. At `#4000`-`#7FFF`, it is the Write time of the byte the **RAM configuration** shows at the end. A beam race test compares it with the moment the beam reaches the byte's line.
_Avoid_: Timestamp, write cycle

**Matcher**:
A Vitest assertion on a **Run** that the tool adds to `expect`, such as "only this range changed", whose failure message shows the state at fault.
_Avoid_: Assertion helper, checker

**NOP**:
The CPC unit of time, one microsecond, in which the duration of a **Run** is counted; the Z80 instruction of the same name is only ever written as code, `NOP`.
_Avoid_: Cycle, T-state, tick

**NOP limit**:
The longest a **Run** may last before the tool stops it and fails the test.
_Avoid_: Cycle budget, timeout

**T-state**:
The Z80 unit of time of the Z80 user manual (UM0080), without the CPC's alignment on a **NOP**. The **CPU** counts it for a tutorial to show, never to time a **Run**.
_Avoid_: Cycle, tick

**Stub**:
A label or address the test declares so that a **Routine** calling it returns at once, with outputs the test chooses, and each call is recorded.
_Avoid_: Mock, fake

**Stub effect**:
What the test makes a **Stub** do to memory at each call, in place of the code the Stub stands for.
_Avoid_: Side effect, callback, handler

**Port write**:
A value the **Routine** sends to an I/O port with `OUT`, recorded so a test can check it.

**Port read**:
A value the **Routine** receives from an I/O port with `IN`, supplied by the test.

**Port mask**:
The bits of a port address a **Port read** matches on, `#FF00` by default as the CPC decodes; see ADR 0007. The test supplies each port under its address once masked, its key: `0xf500` answers `#F5xx`.

**RAM configuration**:
What the 6128 shows at each 16 KB of the CPU's 64 KB, selected by a **Port write** of `#C0` to `#FF` to a port whose bit 15 is 0. z80-tdd shows `#C0`, the main 64 KB, and `#C4` to `#C7`, a **RAM bank** at `#4000`-`#7FFF`; any other one fails the **Run**.
_Avoid_: Memory mode, mapping

**RAM bank**:
One of the banks 4 to 7 of a CPC 6128, 16 KB each, which the **RAM configuration** `#C4` to `#C7` shows at `#4000`-`#7FFF` in place of the main 64 KB. The **Program** can store bytes in it; each **Run** starts in `#C0`, from the banks as the Program loaded them. A test can write bytes in a bank before the Run and read a bank after it, shown or hidden. A byte written in a bank keeps its **Write time** there.
_Avoid_: Page, extra RAM
