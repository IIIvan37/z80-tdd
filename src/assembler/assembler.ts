export interface Block {
  readonly address: number;
  readonly bytes: readonly number[];
  /** The 6128 bank the bytes are stored in, 4 to 7, shown at #4000-#7FFF; none for the main 64 KB. */
  readonly bank?: number;
}

/** What an Assembler produces from one source file: machine code at its load addresses, and the symbol table. */
export interface Assembly {
  readonly blocks: readonly Block[];
  readonly symbols: Readonly<Record<string, number>>;
}

export interface Assembler {
  /** `root` is the project root, which a relative path starts from. */
  assemble(source: string, root: string): Promise<Assembly>;
}
