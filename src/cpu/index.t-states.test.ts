import { describe, expect, it } from "vitest";
import { createCpu, type Registers } from "./index.ts";

/** The T-states of one step of `code`, run from address 0 with the given registers. */
function tStatesOf(
  code: readonly number[],
  registers: Partial<Registers> = {},
) {
  const cpu = createCpu();
  cpu.memory.set(code);
  cpu.setRegisters({ pc: 0, ...registers });
  const before = cpu.elapsedTStates();
  cpu.step();
  return cpu.elapsedTStates() - before;
}

describe("elapsedTStates", () => {
  // Durations from the Z80 user manual (UM0080). ldi and djnz differ from 4 × their NOPs on the CPC.
  it.each([
    ["add a,a", [0x87], {}, 4],
    ["sla a", [0xcb, 0x27], {}, 8],
    ["ldi", [0xed, 0xa0], { bc: 2 }, 16],
    ["djnz taken", [0x10, 0xfe], { bc: 0x0200 }, 13],
    ["djnz not taken", [0x10, 0xfe], { bc: 0x0100 }, 8],
    ["ld (ix+n),n", [0xdd, 0x36, 0x01, 0x12], { ix: 0x6000 }, 19],
  ])("counts %s as the Z80 user manual does", (_, code, registers, tStates) => {
    expect(tStatesOf(code, registers)).toBe(tStates);
  });
});
