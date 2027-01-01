import { parseSourceTime } from "../time/parseSourceTime.ts";

const HALF_DAY_MINUTES = 12 * 60;

/**
 * The block of an agenda under one date. The sites keep the matches after
 * midnight in the block of the evening before: when the time drops more than 12
 * hours from one row to the next, the rest of the block is of the next day. It
 * happens once at most, so a row out of order never moves a block by two days.
 *
 * Read the rows in the order of the page.
 */
export class AgendaDay {
  private readonly day: string;
  private readonly timeZone: string;
  private previousMinutes = 0;
  private isNextDay = false;

  /** @param day like `2026-12-31` */
  constructor(day: string, timeZone: string) {
    this.day = day;
    this.timeZone = timeZone;
  }

  /** The instant of the next row, or `undefined` when `clock` is not a time like `9:30`. */
  startOf(clock: string): Date | undefined {
    const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
    if (!match) return undefined;
    const minutes = Number(match[1]) * 60 + Number(match[2]);
    const isNextDay =
      this.isNextDay || this.previousMinutes - minutes > HALF_DAY_MINUTES;
    try {
      const date = Temporal.PlainDate.from(this.day).add({
        days: isNextDay ? 1 : 0,
      });
      const start = parseSourceTime(
        `${date.toString()}T${clock.padStart(5, "0")}`,
        this.timeZone,
      );
      // Only now: a time that does not exist must not move the next rows.
      this.isNextDay = isNextDay;
      this.previousMinutes = minutes;
      return start;
    } catch (error) {
      // A time like 25:00: the builder counts that row as unreadable.
      if (error instanceof RangeError) return undefined;
      throw error;
    }
  }
}
