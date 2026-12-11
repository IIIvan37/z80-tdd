import type { Block } from "./assembler/index.ts";
import { checkByte, hex, isWholeIn } from "./cpu/index.ts";

// The 6128 shows one of its banks 4 to 7 at #4000-#7FFF, by RAM configurations #C4 to #C7.
const WINDOW = 0x4000;
const WINDOW_END = 0x8000;
const FIRST_BANK = 4;
const LAST_BANK = 7;
/** The main 64 KB, shown at #4000-#7FFF by RAM configuration #C0, among the bank numbers. */
export const MAIN_RAM = 0;

/** Whether `length` bytes from `address` lie in the window #4000-#7FFF. */
function inWindow(address: number, length: number): boolean {
  return (
    isWholeIn(length, 0, WINDOW_END - WINDOW) &&
    isWholeIn(address, WINDOW, WINDOW_END - length)
  );
}

/** The bytes of banks 4 to 7, 16 KB each, as the Program loads them: zeros where it put none. */
export type BankBytes = ReadonlyMap<number, Uint8Array>;

/** The banks of `blocks`; fails on a bank other than 4 to 7, or on bytes outside #4000-#7FFF. */
export function bankBytes(blocks: readonly Block[]): BankBytes {
  const banks = new Map<number, Uint8Array>();
  for (let bank = FIRST_BANK; bank <= LAST_BANK; bank++) {
    banks.set(bank, new Uint8Array(WINDOW_END - WINDOW));
  }
  for (const { address, bytes, bank } of blocks) {
    if (bank === undefined) {
      continue;
    }
    const held = banks.get(bank);
    if (held === undefined) {
      throw new Error(
        `The Program stores bytes at ${hex(address)} of bank ${bank}: z80-tdd loads banks ${FIRST_BANK} to ${LAST_BANK}`,
      );
    }
    if (!inWindow(address, bytes.length)) {
      throw new Error(
        `The Program stores ${bytes.length} bytes of bank ${bank} from ${hex(address)}: a bank shows at ${hex(WINDOW)}-${hex(WINDOW_END - 1)}`,
      );
    }
    held.set(bytes, address - WINDOW);
  }
  return banks;
}

/** A Port write that selects a RAM configuration z80-tdd does not show, thrown out of the CPU's step for the Run to fail on. */
export class BankRefusal extends Error {
  constructor(
    readonly port: number,
    readonly configuration: number,
  ) {
    super(
      `selected RAM configuration ${hex(configuration, 2)} by port ${hex(port)}`,
    );
  }

  /** The reason the Run fails, with the PC of the `OUT`. */
  reason(pc: string): string {
    return `The Routine ${this.message} at ${pc}: z80-tdd shows #C0 and #C4 to #C7 only`;
  }
}

/** The banks of one Run: which one #4000-#7FFF shows, and the bytes of the others. */
export class RamBanks {
  private shown = MAIN_RAM;
  // What each configuration held at #4000-#7FFF when the Routine last hid it.
  private readonly saved = new Map<number, Uint8Array>();
  // Each bank as the Run starts: the Program's bytes, copied only for a bank the test writes in.
  private readonly start: Map<number, Uint8Array>;
  private readonly copied = new Set<number>();

  /** Starts in configuration #C0. A bank holds what the Program loaded, and the test wrote, until the Routine first shows it. */
  constructor(
    private readonly memory: Uint8Array,
    loaded: BankBytes,
  ) {
    this.start = new Map(loaded);
  }

  /** Writes `bytes` of the test from `address` of `bank` before the Run; fails outside banks 4 to 7 at #4000-#7FFF, or on a value that is not a byte. */
  writeBefore(bank: number, address: number, bytes: readonly number[]): void {
    let held = this.checked("writes", bank, address, bytes.length);
    for (const [i, byte] of bytes.entries()) {
      checkByte(byte, `${hex(address + i)} of bank ${bank}`);
    }
    // The Program's bytes serve every Run: copy them before the first write.
    if (!this.copied.has(bank)) {
      held = held.slice();
      this.start.set(bank, held);
      this.copied.add(bank);
    }
    held.set(bytes, address - WINDOW);
  }

  /** Keeps aside what `final`, the memory once the Routine has returned, shows at #4000-#7FFF, for `read`. */
  end(final: Uint8Array): void {
    this.saved.set(this.shown, final.subarray(WINDOW, WINDOW_END));
  }

  /** The `length` bytes from `address` of `bank` once the Run has ended, shown or hidden; fails outside banks 4 to 7 at #4000-#7FFF. */
  read(bank: number, address: number, length: number): readonly number[] {
    const held = this.checked("reads", bank, address, length);
    const bytes = this.saved.get(bank) ?? held;
    return Object.freeze(
      Array.from(bytes.subarray(address - WINDOW, address - WINDOW + length)),
    );
  }

  // The bytes of `bank` as the Run starts, once the test's `length` bytes from `address` are known to lie in it.
  private checked(
    action: "writes" | "reads",
    bank: number,
    address: number,
    length: number,
  ): Uint8Array {
    const held = this.start.get(bank);
    if (held === undefined) {
      throw new Error(
        `The test ${action === "writes" ? "writes in" : "reads"} bank ${bank}: z80-tdd loads banks ${FIRST_BANK} to ${LAST_BANK}`,
      );
    }
    if (!inWindow(address, length)) {
      throw new Error(
        `The test ${action} ${length} bytes of bank ${bank} from ${hex(address)}: a bank shows at ${hex(WINDOW)}-${hex(WINDOW_END - 1)}`,
      );
    }
    return held;
  }

  /** The bank that holds the byte the CPU sees at `address`: the main 64 KB outside #4000-#7FFF. */
  bankAt(address: number): number {
    return address >= WINDOW && address < WINDOW_END ? this.shown : MAIN_RAM;
  }

  /** Shows the bank a Port write selects. Only a write to a port whose bit 15 is 0, of #C0 to #FF, selects one. */
  write(port: number, value: number): void {
    if ((port & 0x8000) !== 0 || (value & 0xc0) !== 0xc0) {
      return;
    }
    const bank = value & 0x3f;
    if (bank !== MAIN_RAM && !this.start.has(bank)) {
      throw new BankRefusal(port, value);
    }
    if (bank === this.shown) {
      return;
    }
    this.saved.set(this.shown, this.memory.slice(WINDOW, WINDOW_END));
    // The first switch saves the main 64 KB, so only a bank not shown yet is missing from `saved`.
    this.memory.set(
      this.saved.get(bank) ?? (this.start.get(bank) as Uint8Array),
      WINDOW,
    );
    this.shown = bank;
  }

  /** Puts into `initial`, the memory before the Run, #4000-#7FFF as the configuration shown now held it then. */
  before(initial: Uint8Array): Uint8Array {
    const bytes = this.start.get(this.shown);
    if (bytes !== undefined) {
      initial.set(bytes, WINDOW);
    }
    return initial;
  }
}
