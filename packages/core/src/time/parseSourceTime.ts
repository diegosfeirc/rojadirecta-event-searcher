/** `PlainDateTime.from` alone would drop an offset in silence and read a bare date as midnight. */
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;

/**
 * The instant of a time that a site shows without a time zone.
 *
 * When the clock changes, a time that is skipped moves forward by the length
 * of the jump, and a time that happens twice is the first of the two.
 *
 * @param local `YYYY-MM-DDTHH:mm`, with optional seconds
 * @param timeZone IANA name of the time zone the site writes in, like `Europe/Madrid`
 * @throws RangeError when the time has another format or does not exist, or the time zone is unknown
 */
export const parseSourceTime = (local: string, timeZone: string): Date => {
  if (!LOCAL_TIME.test(local)) {
    throw new RangeError(`"${local}" is not a local time (YYYY-MM-DDTHH:mm).`);
  }
  const { epochMilliseconds } = Temporal.PlainDateTime.from(local, {
    overflow: "reject",
  }).toZonedDateTime(timeZone, { disambiguation: "compatible" });
  return new Date(epochMilliseconds);
};
