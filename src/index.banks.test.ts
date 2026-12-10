import { describe, expect, it } from "vitest";
import { type Assembly, inMemoryAssembler, loadProgram } from "./index.ts";

const LD_BC_NN = 0x01;
const LD_A_N = 0x3e;
const LD_A_FROM_NN = 0x3a;
const LD_NN_FROM_A = 0x32;
const LD_D_A = 0x57;
const ED = 0xed;
const OUT_C_C = 0x49;
const OUT_C_A = 0x79;
const RET = 0xc9;

// ld bc,#7Fxx / out (c),c: the 6128 RAM configuration xx.
const show = (configuration: number) => [
  LD_BC_NN,
  configuration,
  0x7f,
  ED,
  OUT_C_C,
];
const read = (address: number) => [LD_A_FROM_NN, address & 0xff, address >> 8];
const write = (address: number) => [LD_NN_FROM_A, address & 0xff, address >> 8];

function load(assembly: Assembly) {
  return loadProgram({
    source: "main.asm",
    assembler: inMemoryAssembler({ "main.asm": assembly }),
  });
}

// The Routine at #0100, #11 at #4000 of the main 64 KB, #45 at #4000 of bank 5.
function loadRoutine(code: readonly number[], banks: Assembly["blocks"] = []) {
  return load({
    blocks: [
      { address: 0x0100, bytes: [...code, RET] },
      { address: 0x4000, bytes: [0x11] },
      { address: 0x4000, bytes: [0x45], bank: 5 },
      ...banks,
    ],
    symbols: { routine: 0x0100 },
  });
}

describe("RAM banks of the 6128", () => {
  it("shows at #4000 the bank a Port write selects, then the main 64 KB again on #C0", async () => {
    const program = await loadRoutine([
      ...show(0xc5),
      ...read(0x4000),
      LD_D_A,
      ...show(0xc0),
      ...read(0x4000),
    ]);

    const run = program.run("routine");

    expect(run.registers.d).toBe(0x45);
    expect(run.registers.a).toBe(0x11);
    expect(run.memory(0x4000)).toEqual([0x11]);
  });

  it("keeps in the bank what the Routine writes while the bank is shown", async () => {
    const program = await loadRoutine([
      ...show(0xc4),
      LD_A_N,
      0x33,
      ...write(0x4000),
      ...show(0xc0),
      ...read(0x4000),
      ...write(0x9000),
      ...show(0xc4),
      ...read(0x4000),
      ...write(0x9001),
      ...show(0xc0),
    ]);

    const run = program.run("routine");

    expect(run.memory(0x9000, 2)).toEqual([0x11, 0x33]);
    expect(run.memoryChanges.map(({ address }) => address)).toEqual([
      0x9000, 0x9001,
    ]);
  });

  it("gives zeros in a bank the Program put no byte in", async () => {
    const program = await loadRoutine([...show(0xc7), ...read(0x4000)]);

    expect(program.run("routine", { registers: { a: 0xff } }).registers.a).toBe(
      0,
    );
  });

  it("starts each Run in configuration #C0, with the banks as the Program loaded them", async () => {
    const program = await loadRoutine([
      ...show(0xc5),
      ...read(0x4000),
      LD_D_A,
      LD_A_N,
      0x99,
      ...write(0x4000),
    ]);

    program.run("routine");
    const run = program.run("routine", {
      memory: [{ at: 0x4000, bytes: [0x22] }],
    });

    expect(run.registers.d).toBe(0x45);
  });

  it("gives the Memory changes of the bank shown at the end against that same bank before the Run", async () => {
    const program = await loadRoutine([
      ...show(0xc5),
      LD_A_N,
      0x99,
      ...write(0x4001),
    ]);

    const run = program.run("routine");

    expect(run.memoryChanges).toEqual([
      { address: 0x4001, before: 0, after: 0x99 },
    ]);
    expect(run.memory(0x4000, 2)).toEqual([0x45, 0x99]);
  });

  // show (7 NOPs), ld a,#99 (2), ld (#4000),a (4): the write ends at NOP 13.
  const writeInBank5 = [...show(0xc5), LD_A_N, 0x99, ...write(0x4000)];

  it("gives no Write time at #4000 for a write in a bank the Routine hides at the end", async () => {
    const program = await loadRoutine([...writeInBank5, ...show(0xc0)]);

    const run = program.run("routine");

    expect(run.writeTimes(0x4000)).toEqual([undefined]);
    expect(run.memory(0x4000)).toEqual([0x11]);
  });

  it("gives the Write time of a write in the bank shown at the end", async () => {
    const program = await loadRoutine(writeInBank5);

    expect(program.run("routine").writeTimes(0x4000)).toEqual([13]);
  });

  it("keeps the Write time of the main 64 KB at #4000 while a bank is shown", async () => {
    // ld a,#99 (2), ld (#4000),a (4): the write ends at NOP 6.
    const program = await loadRoutine([
      LD_A_N,
      0x99,
      ...write(0x4000),
      ...show(0xc5),
      ...show(0xc0),
    ]);

    expect(program.run("routine").writeTimes(0x4000)).toEqual([6]);
  });

  it("records the Port writes that select a bank", async () => {
    const program = await loadRoutine([...show(0xc5), ...show(0xc0)]);

    expect(program.run("routine").portWrites).toEqual([
      { address: 0x7fc5, value: 0xc5 },
      { address: 0x7fc0, value: 0xc0 },
    ]);
  });

  it.each([
    ["an ink, mode or pen value", 0x7f00, 0x8d],
    ["a port whose bit 15 is set", 0xbcc5, 0xc5],
  ])("leaves memory as it is on %s", async (_, port, value) => {
    const program = await loadRoutine([
      LD_BC_NN,
      port & 0xff,
      port >> 8,
      LD_A_N,
      value,
      ED,
      OUT_C_A,
      ...read(0x4000),
    ]);

    expect(program.run("routine").registers.a).toBe(0x11);
  });

  it.each(["C1", "C2", "C3", "CC", "FF"])(
    "fails on RAM configuration #%s, which z80-tdd does not show",
    async (name) => {
      const configuration = Number.parseInt(name, 16);
      const program = await loadRoutine(show(configuration));

      const failure = () => program.run("routine");

      expect(failure).toThrow(
        `The Routine selected RAM configuration #${name} by port #7F${name} at #0103: z80-tdd shows #C0 and #C4 to #C7 only`,
      );
      expect(failure).toThrow(/PC #0103/);
    },
  );
});

describe("bytes in a bank, as the Program loads them", () => {
  it.each([0, 1, 3, 8])("fails on bank %i", async (bank) => {
    await expect(
      load({
        blocks: [{ address: 0x4000, bytes: [1], bank }],
        symbols: {},
      }),
    ).rejects.toThrow(
      `The Program stores bytes at #4000 of bank ${bank}: z80-tdd loads banks 4 to 7`,
    );
  });

  it.each([
    ["3FFF", 2],
    ["7FFF", 2],
    ["8000", 1],
  ])(
    "fails on bytes outside the window #4000-#7FFF, from #%s",
    async (name, length) => {
      const address = Number.parseInt(name, 16);
      await expect(
        load({
          blocks: [{ address, bytes: new Array(length).fill(1), bank: 6 }],
          symbols: {},
        }),
      ).rejects.toThrow(
        `The Program stores ${length} bytes of bank 6 from #${name}: a bank shows at #4000-#7FFF`,
      );
    },
  );
});
