import type { Block } from "./assembler/index.ts";
import { hex } from "./cpu/index.ts";

// The 6128 shows one of its banks 4 to 7 at #4000-#7FFF, by RAM configurations #C4 to #C7.
const WINDOW = 0x4000;
const WINDOW_END = 0x8000;
const FIRST_BANK = 4;
const LAST_BANK = 7;
/** The main 64 KB, shown at #4000-#7FFF by RAM configuration #C0, among the bank numbers. */
export const MAIN_RAM = 0;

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
    if (address < WINDOW || address + bytes.length > WINDOW_END) {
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

  /** Starts in configuration #C0. A bank holds what the Program loaded until the Routine first shows it. */
  constructor(
    private readonly memory: Uint8Array,
    private readonly loaded: BankBytes,
  ) {}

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
    if (bank !== MAIN_RAM && !this.loaded.has(bank)) {
      throw new BankRefusal(port, value);
    }
    if (bank === this.shown) {
      return;
    }
    this.saved.set(this.shown, this.memory.slice(WINDOW, WINDOW_END));
    // The first switch saves the main 64 KB, so only a bank not shown yet is missing from `saved`.
    this.memory.set(
      this.saved.get(bank) ?? (this.loaded.get(bank) as Uint8Array),
      WINDOW,
    );
    this.shown = bank;
  }

  /** Puts into `initial`, the memory before the Run, #4000-#7FFF as the configuration shown now held it then. */
  before(initial: Uint8Array): Uint8Array {
    const bytes = this.loaded.get(this.shown);
    if (bytes !== undefined) {
      initial.set(bytes, WINDOW);
    }
    return initial;
  }
}
