/** Finds an entry by any of its keys. It is built on the first search, so importing a dictionary costs nothing. */
export class AliasIndex<T> {
  private readonly entries: readonly T[];
  private readonly keysOf: (entry: T) => readonly string[];
  private byKey: ReadonlyMap<string, T | "ambiguous"> | undefined;

  /** @param keysOf what every spelling of each name of an entry has in common */
  constructor(entries: readonly T[], keysOf: (entry: T) => readonly string[]) {
    this.entries = entries;
    this.keysOf = keysOf;
  }

  /** The entry with that key; none when two entries claim it, because a guess could be wrong. */
  find(key: string): T | undefined {
    this.byKey ??= this.build();
    const entry = this.byKey.get(key);
    return entry === "ambiguous" ? undefined : entry;
  }

  private build() {
    const byKey = new Map<string, T | "ambiguous">();
    for (const entry of this.entries) {
      for (const key of this.keysOf(entry)) {
        const known = byKey.get(key);
        byKey.set(key, known && known !== entry ? "ambiguous" : entry);
      }
    }
    return byKey;
  }
}
