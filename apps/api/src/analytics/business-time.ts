/** Dates and hours in the restaurant business's time zone, not the server's */
export const businessTimeZone = () => process.env.APP_TIMEZONE || 'Asia/Kolkata';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Minutes the zone is ahead of UTC at the given instant */
export function zoneOffsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((wall - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
}

/** The local calendar date (YYYY-MM-DD) of an instant in the zone */
export function localDateString(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

/** The instant local midnight starts on the given YYYY-MM-DD in the zone (null when the date is invalid) */
export function startOfLocalDay(date: string, timeZone: string): Date | null {
  const m = DATE_RE.exec(date);
  if (!m) return null;
  const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(guess)) return null;
  let result = guess - zoneOffsetMinutes(new Date(guess), timeZone) * 60000;
  // Second pass for days when the offset changes (daylight saving)
  result = guess - zoneOffsetMinutes(new Date(result), timeZone) * 60000;
  return new Date(result);
}

/** The instant right after the given local day ends */
export function endOfLocalDayExclusive(date: string, timeZone: string): Date | null {
  const m = DATE_RE.exec(date);
  if (!m) return null;
  const next = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  return startOfLocalDay(next.toISOString().slice(0, 10), timeZone);
}

export const isPlainDate = (value: string) => DATE_RE.test(value);
