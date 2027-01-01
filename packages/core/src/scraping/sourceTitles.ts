/** `"A - B"`, `"A vs B"` or `"A vs. B"`: what most sites write. */
const TEAM_SEPARATOR = /\s+(?:-|vs\.?)\s+/i;

/** Splits a title into its two sides. A site that writes them in another way gives its own separator. */
export const splitTeams = (
  title: string,
  separator = TEAM_SEPARATOR,
): [string, string] | undefined => {
  const parts = title.split(separator);
  if (parts.length !== 2) return undefined;
  const home = parts[0]?.trim() ?? "";
  const away = parts[1]?.trim() ?? "";
  return home && away ? [home, away] : undefined;
};

/** Splits labels like `"NBA: Spurs vs Hornets"`. Without a league, the whole label is the title. */
export const splitLeague = (
  label: string,
): { league?: string; title: string } => {
  const text = label.replace(/\s+/g, " ").trim();
  const [, league, title] = /^([^:]+):\s*(.+)$/.exec(text) ?? [];
  return league && title ? { league, title } : { title: text };
};
