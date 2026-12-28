export interface Aliased {
  /** The usual name. */
  name: string;
  aliases: readonly string[];
}

/** Finds an entry by any of its names. It is built on the first search, so importing a dictionary costs nothing. */
export class AliasIndex<T extends Aliased> {
  private readonly entries: readonly T[];
  private readonly toKey: (name: string) => string;
  private byKey: ReadonlyMap<string, T | "ambiguous"> | undefined;

  /** @param toKey what two spellings of one name have in common */
  constructor(entries: readonly T[], toKey: (name: string) => string) {
    this.entries = entries;
    this.toKey = toKey;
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
      for (const name of [entry.name, ...entry.aliases]) {
        const key = this.toKey(name);
        const known = byKey.get(key);
        byKey.set(key, known && known !== entry ? "ambiguous" : entry);
      }
    }
    return byKey;
  }
}
