import {
  createEventId,
  type Sport,
  type SportsEvent,
} from "../domain/SportsEvent.ts";
import type { Stream } from "../domain/Stream.ts";
import { ScraperError } from "../errors.ts";
import { isSameEvent } from "../names/isSameEvent.ts";
import { foldText } from "../names/words.ts";
import { localDay } from "../time/localDay.ts";
import { resolveHttpUrl } from "./resolveHttpUrl.ts";
import { uniqueStreams, type ParsedSchedule } from "./sourceEvents.ts";
import { normalizeLanguage } from "./sourceLanguage.ts";

/** One link of a row, as the site writes it. */
export interface ScheduleLink {
  url: string | undefined;
  language?: string;
  quality?: number;
}

/** One event as a site lists it. */
export interface ScheduleRow {
  /** The id of the event in the site. Leave it out, or blank, when the site has none. */
  externalId?: string;
  title: string;
  sport: Sport;
  teams?: [string, string];
  league?: string;
  /** `undefined` when the time of the row could not be read. */
  startsAt: Date | undefined;
  links: readonly ScheduleLink[];
}

export interface ScheduleBuilderOptions {
  sourceId: string;
  /** Relative links are resolved against it. */
  baseUrl: string;
  /** The one of the site, for the day of the ids that are built here. */
  timeZone?: string;
}

/** A readable row. Its event still has the id that it would have on its own. */
interface Listing {
  event: SportsEvent;
  externalId: string;
  streams: Stream[];
}

/** The rows of one event. */
type Group = [Listing, ...Listing[]];

/**
 * Turns the rows of a site into its schedule, so that each site only has to
 * know its own layout. It gives each event an id that lasts, joins the rows of
 * the same match and tells an empty day from a page that nobody can read.
 *
 * A row without an id gets one from its title, sport and day, never from its
 * time or its place on the page, which change while the event is the same. When
 * two different events end up with the same id, all of them add their start,
 * and their league if they are still equal. Never only the second one, because
 * it would inherit the id of the first when that one leaves the page. The
 * longer ids lead to the links even when the short one is enough, so an event
 * that was read next to the other one is still found when it is alone.
 */
export class ScheduleBuilder {
  private readonly sourceId: string;
  private readonly baseUrl: string;
  private readonly timeZone: string;
  private readonly groups: Group[] = [];
  private ignored = 0;
  private unreadable = 0;

  constructor({ sourceId, baseUrl, timeZone = "UTC" }: ScheduleBuilderOptions) {
    this.sourceId = sourceId;
    this.baseUrl = baseUrl;
    this.timeZone = timeZone;
  }

  /** Adds an event. Without a title or a start it counts as unreadable. */
  add(row: ScheduleRow): void {
    const title = cleanText(row.title);
    const { startsAt } = row;
    if (!title || !startsAt || Number.isNaN(startsAt.getTime())) {
      this.addUnreadable();
      return;
    }
    const listing = this.toListing(row, title, startsAt);
    const group = this.groups.find(
      (others) =>
        others.some((other) => hasSameFullId(other, listing)) ||
        others.every(({ event }) => isSameEvent(event, listing.event)),
    );
    if (group) group.push(listing);
    else this.groups.push([listing]);
  }

  /** Counts a row that is left out on purpose, like a channel that is always on. */
  ignore(): void {
    this.ignored += 1;
  }

  /** Counts a row that should be an event and could not be read. */
  addUnreadable(): void {
    this.unreadable += 1;
  }

  /**
   * @param canBeEmpty the page was recognized as one without events
   * @throws ScraperError when there are no rows, or none of the ones that matter
   * could be read: the site probably changed, and that must not look like a day
   * without matches
   */
  build({ canBeEmpty = false } = {}): ParsedSchedule {
    if (this.groups.length === 0) {
      if (this.unreadable > 0) {
        throw new ScraperError(
          `none of its ${this.unreadable} events could be read`,
        );
      }
      if (this.ignored === 0 && !canBeEmpty) {
        throw new ScraperError("it lists no events");
      }
    }
    const streamsByEventId = new Map<string, Stream[]>();
    const events = this.groups.map((group): SportsEvent => {
      const streams = uniqueStreams(group.flatMap(({ streams }) => streams));
      const toRef = (listing: Listing) => ({
        sourceId: this.sourceId,
        externalId: this.freeIds(listing, group)[0],
      });
      const [{ event }, ...repeated] = group;
      const first = toRef(group[0]);
      const others = new Map(
        repeated.map(toRef).map((ref) => [ref.externalId, ref]),
      );
      others.delete(first.externalId);
      const sources: SportsEvent["sources"] = [first, ...others.values()];
      // Every id leads to all the links, so the event is found even if the site
      // changes the order of its rows.
      for (const externalId of group.flatMap((listing) =>
        this.freeIds(listing, group),
      )) {
        const ref = { sourceId: this.sourceId, externalId };
        streamsByEventId.set(createEventId(ref), streams);
      }
      return { ...event, id: createEventId(first), sources };
    });
    return { events, streamsByEventId };
  }

  private toListing(
    { externalId, sport, teams, league, links }: ScheduleRow,
    title: string,
    startsAt: Date,
  ): Listing {
    const ownId = cleanText(externalId ?? "");
    const id =
      ownId === ""
        ? `${slugOf(title) || "event"}-${sport}-${localDay(startsAt, this.timeZone)}`
        : ownId;
    const ref = { sourceId: this.sourceId, externalId: id };
    const cleanLeague = cleanText(league ?? "");
    return {
      event: {
        id: createEventId(ref),
        sport,
        title,
        // A race has no two sides: `GP Qatar - Practice 2` is not a match.
        ...(teams && sport !== "motorsport" ? { teams } : {}),
        ...(cleanLeague ? { league: cleanLeague } : {}),
        startsAt,
        sources: [ref],
      },
      externalId: id,
      streams: links.flatMap((link) => this.toStream(link)),
    };
  }

  private toStream({ url, language, quality }: ScheduleLink): Stream[] {
    const resolved = resolveHttpUrl(url, this.baseUrl);
    if (!resolved) return [];
    const code = normalizeLanguage(language);
    return [
      {
        url: resolved,
        sourceId: this.sourceId,
        type: "iframe",
        ...(code ? { language: code } : {}),
        ...(quality ? { quality } : {}),
      },
    ];
  }

  /** The ids of the listing that no other event of the page has, the shortest first. */
  private freeIds(listing: Listing, group: Group): [string, ...string[]] {
    const others = this.groups.filter((other) => other !== group).flat();
    const [id = fullId(listing), ...longer] = [shortId, timedId, fullId]
      .filter((toId) => others.every((other) => toId(other) !== toId(listing)))
      .map((toId) => toId(listing));
    return [id, ...longer];
  }
}

const shortId = ({ externalId }: Listing) => externalId;

const timedId = ({ externalId, event }: Listing) =>
  `${externalId}-${event.startsAt.toISOString().slice(0, 16)}Z`;

const fullId = (listing: Listing) =>
  `${timedId(listing)}-${slugOf(listing.event.league ?? "")}`;

/** Nothing would tell their ids apart, so for the site they are one event. */
const hasSameFullId = (a: Listing, b: Listing) => fullId(a) === fullId(b);

/** HTML breaks a line wherever it wants. */
const cleanText = (text: string) => text.replace(/\s+/g, " ").trim();

const slugOf = (text: string) =>
  foldText(text)
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
