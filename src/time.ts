// All times render in the house's time zone (hass.config.time_zone), not the device's.

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = tz + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opts })));
  return f;
}
function parts(d: Date, tz: string, opts: Intl.DateTimeFormatOptions): Record<string, string> {
  return Object.fromEntries(fmt(tz, opts).formatToParts(d).map((p) => [p.type, p.value]));
}

/** "7:42" and "am" */
export function clock(d: Date, tz: string): { time: string; ampm: string } {
  const p = parts(d, tz, { hour: 'numeric', minute: '2-digit', hour12: true });
  return { time: `${p.hour}:${p.minute}`, ampm: (p.dayPeriod ?? '').toLowerCase() };
}

/** Hour 0-23 in the house's zone. */
export function hour24(d: Date, tz: string): number {
  return Number(parts(d, tz, { hour: 'numeric', hourCycle: 'h23' }).hour) % 24;
}

/** "Thursday, December 10" */
export function longDate(d: Date, tz: string): string {
  return fmt(tz, { weekday: 'long', month: 'long', day: 'numeric' }).format(d);
}

/** "2026-12-10": a calendar day in the house's zone. */
export function dayKey(d: Date, tz: string): string {
  const p = parts(d, tz, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${p.year}-${p.month}-${p.day}`;
}

/** Whole days from `now` to `d`, counted on the house's calendar. */
export function dayOffset(d: Date, now: Date, tz: string): number {
  const a = Date.parse(dayKey(d, tz) + 'T00:00:00Z');
  const b = Date.parse(dayKey(now, tz) + 'T00:00:00Z');
  return Math.round((a - b) / 86_400_000);
}

export function dayLabel(d: Date, now: Date, tz: string): string {
  const off = dayOffset(d, now, tz);
  if (off === 0) return 'Today';
  if (off === 1) return 'Tomorrow';
  if (off > 1 && off < 7) return fmt(tz, { weekday: 'long' }).format(d);
  return fmt(tz, { weekday: 'short', month: 'short', day: 'numeric' }).format(d);
}

/** "3p", "12a" for forecast columns */
export function shortHour(d: Date, tz: string): string {
  const p = parts(d, tz, { hour: 'numeric', hour12: true });
  return p.hour + (p.dayPeriod ?? '').toLowerCase().charAt(0);
}

/** "for 18 min", "for 3 h", "since Tue" */
export function since(iso: string, now: Date, tz: string): string {
  const mins = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `for ${mins} min`;
  if (mins < 60 * 24) return `for ${Math.round(mins / 60)} h`;
  return 'since ' + fmt(tz, { weekday: 'short' }).format(new Date(iso));
}

/** Parse a calendar date ("2026-12-17") as midnight in the house's zone. */
export function zonedMidnight(date: string, tz: string): Date {
  const guess = new Date(date + 'T12:00:00Z');
  const p = parts(guess, tz, { hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  const offsetMin = (Number(p.hour) % 24) * 60 + Number(p.minute) - 12 * 60;
  return new Date(Date.parse(date + 'T00:00:00Z') - offsetMin * 60_000);
}

// ---------- calendar days ("2026-12-10" keys; plain date arithmetic, no time zone) ----------

const utc = (key: string) => new Date(key + 'T00:00:00Z');
const keyOf = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(key: string, n: number): string {
  const d = utc(key);
  d.setUTCDate(d.getUTCDate() + n);
  return keyOf(d);
}

/** 0 = Sunday … 6 = Saturday */
export const weekday = (key: string) => utc(key).getUTCDay();

/** The Sunday that starts the week holding `key`. */
export const weekStart = (key: string) => addDays(key, -weekday(key));

/** "2026-12-01" for any day in December 2026, moved by `months`. */
export function monthStart(key: string, months = 0): string {
  const d = utc(key.slice(0, 8) + '01');
  d.setUTCMonth(d.getUTCMonth() + months);
  return keyOf(d);
}

/** Whole weeks (Sunday first) covering the month that holds `key`. */
export function monthGrid(key: string): string[][] {
  const first = monthStart(key);
  const next = monthStart(key, 1);
  const weeks: string[][] = [];
  for (let d = weekStart(first); d < next; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  return weeks;
}

/** "December 2026" */
export const monthLabel = (key: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(utc(key));

/** "Thu, Dec 10" */
export const shortDay = (key: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(utc(key));

/** The days a calendar range shows, from today. */
export type CalRange = 'today' | '3days' | 'week' | 'month';
export function rangeDays(range: CalRange, today: string, monthOffset = 0): string[] {
  if (range === 'month') return monthGrid(monthStart(today, monthOffset)).flat();
  const n = range === 'today' ? 1 : range === '3days' ? 3 : 7;
  return Array.from({ length: n }, (_, i) => addDays(today, i));
}

// ---------- wall-clock times in the house's zone ----------

/** "15:05": the house's wall-clock time of `d`. */
export function hhmm(d: Date, tz: string): string {
  const p = parts(d, tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${String(Number(p.hour) % 24).padStart(2, '0')}:${p.minute}`;
}

/** The UTC offset of the house's zone at instant `d`, in minutes (UTC−7 → −420). */
function offsetAt(d: Date, tz: string): number {
  const p = parts(d, tz, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const wall = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second));
  return Math.round((wall - Math.floor(d.getTime() / 1000) * 1000) / 60_000);
}

/** "2026-12-17T15:00:00-07:00": a wall-clock time in the house's zone, with its UTC offset. */
export function zonedIso(date: string, time: string, tz: string): string {
  const naive = Date.parse(`${date}T${time}:00Z`);
  let off = offsetAt(new Date(naive), tz);
  off = offsetAt(new Date(naive - off * 60_000), tz); // second pass settles DST edges
  const sign = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  return `${date}T${time}:00${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}
