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
