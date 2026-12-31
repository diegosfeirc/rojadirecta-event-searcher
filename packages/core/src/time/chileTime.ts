export const CHILE_TIME_ZONE = "America/Santiago";

// Intl instead of Temporal, because this also runs in browsers without it.
const chileClock = new Intl.DateTimeFormat("en", {
  timeZone: CHILE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23", // midnight is 00:00, never 24:00
});

/** The order and the separators of a locale can change, so only the parts are used. */
const chileParts = (date: Date) =>
  Object.fromEntries(
    chileClock.formatToParts(date).map(({ type, value }) => [type, value]),
  );

/** The time in Chile, like `14:30`. */
export const formatChileTime = (date: Date): string => {
  const { hour, minute } = chileParts(date);
  return `${hour}:${minute}`;
};

/** The day in Chile, like `2026-12-12`, to group events by day. */
export const chileDay = (date: Date): string => {
  const { year, month, day } = chileParts(date);
  return `${year}-${month}-${day}`;
};
