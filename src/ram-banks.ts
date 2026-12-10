import type { Block } from "./assembler/index.ts";
import { hex } from "./cpu/index.ts";

// The 6128 shows one of its banks 4 to 7 at #4000-#7FFF, by RAM configurations #C4 to #C7.
const WINDOW = 0x4000;
const WINDOW_END = 0x8000;
const FIRST_BANK = 4;
const LAST_BANK = 7;
// The main 64 KB, shown by RAM configuration #C0.
const MAIN = 0;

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
  /** Why the Run refuses it, for the failure message to give after the PC. */
  readonly why = "z80-tdd shows #C0 and #C4 to #C7 only";

  constructor(
    readonly port: number,
    readonly configuration: number,
  ) {
    super(
      `selected RAM configuration ${hex(configuration, 2)} by port ${hex(port)}`,
    );
  }
}

/** What a bank, or the main 64 KB, holds at #4000-#7FFF while it is not shown. */
interface Hidden {
  readonly bytes: Uint8Array;
  readonly times: Int32Array;
}

/** The banks of one Run: which one #4000-#7FFF shows, and the bytes and Write times of the others. */
export class RamBanks {
  private shown = MAIN;
  private readonly hidden = new Map<number, Hidden>();

  /**
   * Starts in configuration #C0, with copies of `loaded`. `times` holds a Write time per CPU address, -1 for none:
   * a switch moves them with the bytes, so a Write time stays with the byte written.
   */
  constructor(
    private readonly memory: Uint8Array,
    private readonly times: Int32Array,
    private readonly loaded: BankBytes,
  ) {
    for (const [bank, bytes] of loaded) {
      this.hidden.set(bank, {
        bytes: bytes.slice(),
        times: new Int32Array(WINDOW_END - WINDOW).fill(-1),
      });
    }
  }

  /** Shows the bank a Port write selects. Only a write to a port whose bit 15 is 0, of #C0 to #FF, selects one. */
  write(port: number, value: number): void {
    if ((port & 0x8000) !== 0 || (value & 0xc0) !== 0xc0) {
      return;
    }
    const configuration = value & 0x3f;
    const bank = configuration === 0 ? MAIN : configuration;
    if (bank !== MAIN && !this.loaded.has(bank)) {
      throw new BankRefusal(port, value);
    }
    if (bank === this.shown) {
      return;
    }
    // Not shown, so hidden: the main 64 KB since the first switch, a bank from the start.
    const { bytes, times } = this.hidden.get(bank) as Hidden;
    this.hidden.set(this.shown, {
      bytes: this.memory.slice(WINDOW, WINDOW_END),
      times: this.times.slice(WINDOW, WINDOW_END),
    });
    this.memory.set(bytes, WINDOW);
    this.times.set(times, WINDOW);
    this.hidden.delete(bank);
    this.shown = bank;
  }

  /** `initial`, the memory before the Run, with #4000-#7FFF as the configuration shown now held it then. */
  before(initial: Uint8Array): Uint8Array {
    const bytes = this.loaded.get(this.shown);
    if (bytes === undefined) {
      return initial;
    }
    const view = initial.slice();
    view.set(bytes, WINDOW);
    return view;
  }
}
