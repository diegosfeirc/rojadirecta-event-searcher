import type { SportsEvent } from "../domain/SportsEvent.ts";
import { eventMarks } from "../names/eventMarks.ts";
import { findLeague } from "../names/normalizeLeague.ts";
import {
  assertThreshold,
  highestSimilarity,
  similarity,
} from "../names/similarity.ts";
import { teamDirectory } from "../names/TeamDirectory.ts";
import { readWords } from "../names/words.ts";

export interface SearchOptions {
  /** How alike a misspelled word must be, from 0 to 1. */
  threshold?: number;
}

/** The words of one name, in order. */
type Name = readonly string[];

/** How well a word of the query fits a name, from 0 (not at all) to 1. */
type WordScore = (word: string, name: Name) => number;

interface Term {
  word: string;
  scoreIn: WordScore;
}

/** Everything an event is called, by its sources or by the dictionary. */
interface Searchable {
  /** The names of each team. Absent when the event has no teams. */
  teams?: readonly [readonly Name[], readonly Name[]];
  /** What is of the whole event: its league, and whether it is for women. */
  shared: readonly Name[];
  /** Apart from the names, because it usually has two of them. */
  title: Name;
}

interface Rank {
  /** How the words of the query are spread, added over its sides. It goes before the score. */
  spread: number;
  score: number;
}

const DEFAULT_THRESHOLD = 0.75;

/**
 * No name is this long. The search is synchronous and its cost grows with the
 * query, so without a limit one long query would block the whole server.
 */
const MAX_QUERY_LENGTH = 100;

/** People write these between two teams, so what is around them are two names. */
const SEPARATORS = new Set(["vs", "v", "x", "contra"]);

/** These can be between two teams, but also inside a name, so they split nothing. */
const IGNORED_WORDS = new Set(["y", "and", "at"]);

/** Shorter words are neither guessed nor searched across several words: `lens` is not `Pens`. */
const MIN_LONG_WORD = 5;

/** Several of these, like `la u`, start words of almost any event, so together they must start one name. */
const SHORT_WORD = /^\p{L}{1,2}$/u;

const WORD_START_SCORE = 0.9;

// The values of `spread` for one side of the query: it is a whole name, it is
// inside one name, or its words are in several.
const WHOLE_NAME = 2;
const INSIDE_ONE_NAME = 1;
const SEVERAL_NAMES = 0;

/**
 * The events that have every word of the query in their teams, title or league,
 * the best ones first. It also knows the other names of the teams and leagues
 * of the dictionary, like `la u`. An empty query gives every event, and only
 * the first 100 characters count.
 *
 * The sides of `la u vs uc` are searched one by one, and an event needs them
 * all. Each one must be a different team, if the event has teams.
 *
 * A word may be only the start of another one. If no event has it at all it is
 * probably a typo, and then the words that look like it count.
 *
 * When every word of a side has one or two letters, they must start one name in
 * that order, like `la se` in `La Serena`. So two short names need a `vs`
 * between them: `la u uc` finds nothing.
 *
 * It needs the whole dictionary, so call it from the server and not from the browser.
 *
 * @throws RangeError when the threshold is not from 0 to 1
 */
export const searchEvents = (
  events: readonly SportsEvent[],
  query: string,
  { threshold = DEFAULT_THRESHOLD }: SearchOptions = {},
): SportsEvent[] => {
  assertThreshold(threshold);
  const sides = readQuery(query);
  if (sides.length === 0) return [...events];

  const candidates = events.map((event) => ({ event, ...readEvent(event) }));
  const scoreTypo: WordScore = (word, name) => {
    const best = Math.max(
      0,
      ...name
        .filter((other) => highestSimilarity(word, other) >= threshold)
        .map((other) => similarity(word, other)),
    );
    return best >= threshold ? best : 0;
  };
  const toTerm = (word: string): Term => {
    const isWritten = candidates.some((candidate) =>
      allNames(candidate).some((name) => scoreWritten(word, name) > 0),
    );
    const isTypo = !isWritten && word.length >= MIN_LONG_WORD;
    return { word, scoreIn: isTypo ? scoreTypo : scoreWritten };
  };
  const terms = sides.map((words) => words.map(toTerm));

  return candidates
    .flatMap(({ event, ...searchable }) => {
      const rank = rankSides(searchable, terms);
      return rank ? [{ event, rank }] : [];
    })
    .sort((a, b) => compareRanks(a.rank, b.rank))
    .map(({ event }) => event);
};

const readName = (text: string): Name => readWords(text).map((w) => w.text);

/** The words of each side; only one side when nothing splits the query. */
const readQuery = (query: string): string[][] => {
  const words = readName(query.slice(0, MAX_QUERY_LENGTH));
  const sides: string[][] = [[]];
  for (const word of words) {
    if (SEPARATORS.has(word)) sides.push([]);
    else if (!IGNORED_WORDS.has(word)) sides.at(-1)?.push(word);
  }
  // A side is empty while someone is still typing it.
  const written = sides.filter((side) => side.length > 0);
  // Only words like "x" are left: they are all there is to search.
  if (written.length === 0 && words.length > 0) return [[...words]];
  return written.map(joinRepeated);
};

/**
 * `colo colo` is one name: apart, both words would also fit `Colombia`. Short
 * words stay apart, because `la u u catolica` has two names.
 */
const joinRepeated = (words: readonly string[]) =>
  words.reduce<string[]>((joined, word, index) => {
    const isRepeated = word === words[index - 1] && !SHORT_WORD.test(word);
    if (isRepeated) joined.push(`${joined.pop() ?? ""}${word}`);
    else joined.push(word);
    return joined;
  }, []);

const readEvent = (event: SportsEvent): Searchable => {
  const { sport, teams, title, league } = event;
  const readTeam = (name: string) =>
    [name, ...knownNames(teamDirectory.find(name, sport).team)].map(readName);
  const shared = [
    ...(league ? [league] : []),
    ...knownNames(findLeague(event, sport)),
    ...(eventMarks(event).women ? ["femenino", "femenina", "women"] : []),
  ];
  return {
    teams: teams && [readTeam(teams[0]), readTeam(teams[1])],
    shared: shared.map(readName),
    title: readName(title),
  };
};

const knownNames = (entry?: { name: string; aliases: readonly string[] }) =>
  entry ? [entry.name, ...entry.aliases] : [];

const allNames = ({ teams = [[], []], shared, title }: Searchable) => [
  ...teams.flat(),
  ...shared,
  title,
];

/** A whole word, the start of one, or the start of several written together, like `colocolo`. */
const scoreWritten: WordScore = (word, name) => {
  if (name.includes(word)) return 1;
  const isStart = name.some(
    (other, index) =>
      other.startsWith(word) ||
      // "Saint" is read as "st", but whoever is typing it is still at "sai".
      (other === "st" && "saint".startsWith(word)) ||
      (word.length >= MIN_LONG_WORD &&
        name.slice(index).join("").startsWith(word)),
  );
  return isStart ? WORD_START_SCORE : 0;
};

/** None when a side is not in the event. */
const rankSides = (
  searchable: Searchable,
  sides: readonly (readonly Term[])[],
): Rank | undefined => {
  const { teams, shared, title } = searchable;
  const [first, second, third] = sides;
  // With more sides, a separator was part of a name, so nobody knows which is which.
  if (teams && first && second && !third) {
    const home = [...teams[0], ...shared];
    const away = [...teams[1], ...shared];
    const inOrder = addRanks([rankSide(home, first), rankSide(away, second)]);
    const swapped = addRanks([rankSide(away, first), rankSide(home, second)]);
    if (!inOrder || !swapped) return inOrder ?? swapped;
    return compareRanks(inOrder, swapped) <= 0 ? inOrder : swapped;
  }
  const names = [...(teams?.flat() ?? []), ...shared];
  return addRanks(sides.map((terms) => rankSide(names, terms, title)));
};

/** None when any of them is missing. */
const addRanks = (ranks: readonly (Rank | undefined)[]): Rank | undefined => {
  const total: Rank = { spread: 0, score: 0 };
  for (const rank of ranks) {
    if (!rank) return undefined;
    total.spread += rank.spread;
    total.score += rank.score;
  }
  return total;
};

/** The best one first. */
const compareRanks = (a: Rank, b: Rank) =>
  b.spread - a.spread || b.score - a.score;

/** None when a word of the side is nowhere in the names or the title. */
const rankSide = (
  names: readonly Name[],
  terms: readonly Term[],
  title: Name = [],
): Rank | undefined => {
  const side = terms.map(({ word }) => word).join("");
  if ([...names, title].some((name) => name.join("") === side)) {
    return { spread: WHOLE_NAME, score: terms.length };
  }
  if (terms.length > 1 && terms.every(({ word }) => SHORT_WORD.test(word))) {
    const typed = terms.map(({ word }) => word).join(" ");
    return [...names, title].some((name) => name.join(" ").startsWith(typed))
      ? { spread: INSIDE_ONE_NAME, score: terms.length * WORD_START_SCORE }
      : undefined;
  }
  const scoresIn = (name: Name) =>
    terms.map(({ word, scoreIn }) => scoreIn(word, name));

  const byName = names.map(scoresIn);
  const complete = byName.filter((scores) => !scores.includes(0)).map(sum);
  if (complete.length > 0) {
    return { spread: INSIDE_ONE_NAME, score: Math.max(...complete) };
  }
  const everywhere = [...byName, scoresIn(title)];
  const best = terms.map((_term, index) =>
    Math.max(...everywhere.map((scores) => scores[index] ?? 0)),
  );
  return best.includes(0)
    ? undefined
    : { spread: SEVERAL_NAMES, score: sum(best) };
};

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);
