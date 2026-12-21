// House chores: the pure rules the dash applies to the server's chore data (v0.31.0). No Lit, no DOM (E2).
// Why: the integration (custom_components/house_chores/) stores chores and sends dates as 'YYYY-MM-DD'
// strings in Home Assistant's time zone. The dash never works out "today" itself: it always uses
// `snapshot.today`, so every screen agrees. All date maths here is whole days on date strings (Date.UTC),
// so a daylight-saving change can never move a chore by a day.
//
// What C (the screens) can import, grouped:
//   Dates and words
//     daysBetween(a, b)            b - a in whole days
//     dayText(key)                 "Mon, Jan 5" (time.ts shortDay)       monthDay(key)  "Jan 5"
//     hiddenUntilText(until)       "Hidden until Fri, Jan 9"             plural(n, 'day') -> "3 days"
//     everyText(days)              "every day" / "every 7 days"          pctText(ok, total) -> "86%" or "—"
//     lateText(days)               "2 days late"                         avgLateText(n | null) -> "1.5 days" or "—"
//     agoText(ms)                  "just now" / "3 min ago" / "2 h ago"  (the stale line)
//   Rules (mirrors of logic.py, used by the mock and for previews)
//     nextDue(today, oldDue, reset, fixed)   snoozeUntil(today, due, days)   showFrom(due, showBefore, snoozedUntil)
//     bucketOf(today, due, showBefore, snoozedUntil)   defaultSnoozeDays(chore)   snoozeError(n)
//   View models
//     choreVMs(snapshot, placeOf)  one ChoreVM per open occurrence, sorted      choreVM(...)  one of them
//     sortVMs(a, b)                bucket, due date, name                        isVisible(vm)  not snoozed, not later
//   Places (a "place" is a key: 'area:<id>' | 'floor:<id>' | 'house' | OTHER_PLACE)
//     makePlaceOf(ctx)             the placeOf function choreVM wants, from the house setting, catch-alls and the registries
//     placeKey(chore, houseArea, catchAll)   catchAllMap(floors)   defaultHouseArea(areas)   resolveHouseArea(setting, areas)
//     placeName(key, floors, areas) for a row's place label          whereOptions(floors, looseAreas) for the Where select
//     whereValue(chore) / whereFromValue(value)   the select's value <-> where_kind + where_id
//     extraCards(...)              chore-only cards for a floor tab    extraFloorTabs(...)   floors that need a tab only for chores
//   Lists
//     roomCategories(vms, place) / pickCategory(present, selected)   cardLine(vms, place)   stripText(vms)
//     allChoresGroups(vms, filter) the All chores groups, with titles
//   Forms, report
//     formError(input)             plain-words check of the 4.5 limits    ICON_KEYS   the category icon keys
//     band(ok, total)              'hi' | 'mid' | 'lo' | 'none'           completion(report)   done / (done + skipped + overdue in period)
//     historyOutcome(item)         text and tone for a history row       historyCsv(items, names)   the Download CSV text

import type { Chore, ChoreCategory, ChoreInput, ChoreReport, ChoresSnapshot, HistoryItem, Occurrence, WhereKind } from './chores-types.ts';
import { addDays, shortDay } from './time.ts';

export type Bucket = 'overdue' | 'today' | 'soon' | 'snoozed' | 'later';
export interface ChoreVM {
  occ: Occurrence; chore: Chore; cat: ChoreCategory | undefined; bucket: Bucket;
  badge: string; tone: 'alert' | 'today' | 'soon' | 'muted';
  /** The place KEY from placeOf (see placeKey), not its name: use placeName for the words. */
  place: string;
  every: string; within30: boolean;
}

export const BUCKETS: readonly Bucket[] = ['overdue', 'today', 'soon', 'snoozed', 'later'];
/** The category icon keys the server accepts (section 6.7). The icons themselves live with the screen. */
export const ICON_KEYS = ['broom', 'wrench', 'tree', 'spray', 'trash', 'paw', 'car', 'tools', 'water', 'other'] as const;
/** The place key for chores whose area or floor no longer exists ("Other rooms", "Pick a new place"). */
export const OTHER_PLACE = 'other';
/** The server undoes an action for this long (and the toast offers Undo for 8 s of it). */
export const UNDO_MS = 120_000;
/** The dash treats a snapshot older than this as stale (HA4). */
export const STALE_MS = 120_000;

// ---------- dates and words ----------

/** b - a in whole days, from two 'YYYY-MM-DD' strings. Date.UTC makes every day 24 h, so DST can't skew it. */
export function daysBetween(a: string, b: string): number {
  const ms = (k: string) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** "Mon, Jan 5": the wording the mockup uses for every date. One place to change it. */
export const dayText = (key: string): string => shortDay(key);
/** "Jan 5". */
export const monthDay = (key: string): string => shortDay(key).replace(/^[^,]*, /, '');
/** "Hidden until Fri, Jan 9": the snooze prompt's result line. */
export const hiddenUntilText = (until: string): string => `Hidden until ${dayText(until)}`;
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "every day" or "every 7 days". */
export const everyText = (days: number): string => (days === 1 ? 'every day' : `every ${days} days`);
export const lateText = (days: number): string => `${plural(days, 'day')} late`;
/** "86%", or "—" when there is nothing to divide by. */
export const pctText = (ok: number, total: number): string => (total ? `${Math.round((100 * ok) / total)}%` : '—');
export const avgLateText = (n: number | null): string => (n === null ? '—' : plural(Number(n.toFixed(1)), 'day'));
/** "just now", "3 min ago", "2 h ago", "4 d ago": how long ago, for the "last checked" line. */
export function agoText(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}

// ---------- the rules (section 2; the server has the same ones in logic.py) ----------

/** The next due date after Done (fixed: counts from the old due date, catching up to today) or Skip (`fixed` false). */
export function nextDue(today: string, oldDue: string, reset: number, fixed: boolean): string {
  if (!fixed) return addDays(today, reset);
  let d = addDays(oldDue, reset);
  if (d < today) d = addDays(d, Math.ceil(daysBetween(d, today) / reset) * reset);
  return d;
}
/** Snooze hides the open occurrence until max(due, today) + days. The due date itself never moves. */
export const snoozeUntil = (today: string, due: string, days: number): string => addDays(due > today ? due : today, days);
/** The first day a chore shows: the snooze end when snoozed, else due - show_before_days. */
export const showFrom = (due: string, showBefore: number, snoozedUntil: string | null): string => snoozedUntil ?? addDays(due, -showBefore);
export function bucketOf(today: string, due: string, showBefore: number, snoozedUntil: string | null): Bucket {
  if (today >= showFrom(due, showBefore, snoozedUntil)) return today > due ? 'overdue' : today === due ? 'today' : 'soon';
  return snoozedUntil ? 'snoozed' : 'later';
}
/** Rule 1: the snooze prompt starts at the chore's snooze period, or 1 when that is 0. */
export const defaultSnoozeDays = (c: Pick<Chore, 'snooze_days'>): number => c.snooze_days || 1;
/** The snooze prompt's check: null when `n` is fine. */
export const snoozeError = (n: unknown): string | null =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 365 ? null : 'Pick a whole number of days, 1 to 365.';

// ---------- view models ----------

const TITLES: Record<Bucket, string> = { overdue: 'Overdue', today: 'Due today', soon: 'Coming up', snoozed: 'Snoozed', later: 'Next 30 days' };
const TONES: Record<Bucket, ChoreVM['tone']> = { overdue: 'alert', today: 'today', soon: 'soon', snoozed: 'muted', later: 'muted' };

function badgeFor(b: Bucket, today: string, o: Occurrence, from: string): string {
  switch (b) {
    case 'overdue': return `${plural(daysBetween(o.due, today), 'day')} overdue`;
    case 'today': return 'Due today';
    case 'soon': { const n = daysBetween(today, o.due); return n === 1 ? 'Due tomorrow' : `Due in ${n} days`; }
    case 'snoozed': return `Snoozed until ${dayText(o.snoozed_until ?? from)}`;
    default: return `Shows ${dayText(from)}, due ${dayText(o.due)}`;
  }
}

function build(s: ChoresSnapshot, o: Occurrence, chore: Chore, placeOf: (c: Chore) => string): ChoreVM {
  const bucket = bucketOf(s.today, o.due, chore.show_before_days, o.snoozed_until);
  const from = showFrom(o.due, chore.show_before_days, o.snoozed_until);
  return {
    occ: o, chore, cat: s.categories.find((c) => c.id === chore.category_id), bucket,
    badge: badgeFor(bucket, s.today, o, from), tone: TONES[bucket], place: placeOf(chore),
    every: everyText(chore.reset_days), within30: daysBetween(s.today, o.due) <= 30,
  };
}

/** One occurrence's view model. Throws when the chore isn't in the snapshot: use choreVMs for a whole list. */
export function choreVM(s: ChoresSnapshot, o: Occurrence, placeOf: (c: Chore) => string): ChoreVM {
  const chore = s.chores.find((c) => c.id === o.chore_id);
  if (!chore) throw new Error('That chore is no longer in the list.');
  return build(s, o, chore, placeOf);
}

/** Every open occurrence of an active chore, as view models, in sort order. */
export function choreVMs(s: ChoresSnapshot, placeOf: (c: Chore) => string): ChoreVM[] {
  const byId = new Map(s.chores.map((c) => [c.id, c]));
  const out: ChoreVM[] = [];
  for (const o of s.open) {
    const chore = byId.get(o.chore_id);
    if (chore && chore.active !== false && o.state === 'open') out.push(build(s, o, chore, placeOf));
  }
  return out.sort(sortVMs);
}

/** Bucket order, then due date, then name (then id, so the order never flickers). */
export function sortVMs(a: ChoreVM, b: ChoreVM): number {
  return BUCKETS.indexOf(a.bucket) - BUCKETS.indexOf(b.bucket)
    || (a.occ.due < b.occ.due ? -1 : a.occ.due > b.occ.due ? 1 : 0)
    || a.chore.name.localeCompare(b.chore.name)
    || (a.chore.id < b.chore.id ? -1 : a.chore.id > b.chore.id ? 1 : 0);
}
/** Shown on cards and in the strip: not snoozed and not still hidden. */
export const isVisible = (vm: ChoreVM): boolean => vm.bucket === 'overdue' || vm.bucket === 'today' || vm.bucket === 'soon';

// ---------- places (decision 8) ----------

type AreaRef = { id: string; name: string };
type FloorRef = { id: string; name: string; areas: AreaRef[] };

/** Place key: 'area:<id>' | 'floor:<id>' | 'house' after the Whole-house setting and the catch-all rooms are applied. */
export function placeKey(c: Chore, houseArea: string | null, catchAll: Record<string, string>): string {
  if (c.where_kind === 'area') return `area:${c.where_id}`;
  if (c.where_kind === 'floor') return catchAll[c.where_id ?? ''] ? `area:${catchAll[c.where_id ?? '']}` : `floor:${c.where_id}`;
  return houseArea ? `area:${houseArea}` : 'house';
}

/** floor id -> the area id of its catch-all room (a name that ends in "general", as discover.ts reads it). First one wins. */
export function catchAllMap(floors: FloorRef[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of floors) {
    const a = f.areas.find((x) => /\bgeneral$/i.test(x.name));
    if (a) out[f.id] = a.id;
  }
  return out;
}

/** The area an unset Whole-house setting uses: one named General, Everywhere or Whole house (in that order of preference). */
export function defaultHouseArea(areas: AreaRef[]): string | null {
  for (const want of ['general', 'everywhere', 'whole house']) {
    const a = areas.find((x) => x.name.trim().toLowerCase() === want);
    if (a) return a.id;
  }
  return null;
}

/** The setting choresHouseArea (null = default, 'none' = a Whole house card, else an area id) as an area id or null. */
export function resolveHouseArea(setting: string | null | undefined, areas: AreaRef[]): string | null {
  if (setting === 'none') return null;
  if (setting && areas.some((a) => a.id === setting)) return setting;
  return defaultHouseArea(areas);
}

export interface PlaceCtx {
  /** The result of resolveHouseArea. */
  houseArea: string | null;
  catchAll: Record<string, string>;
  /** Every area and floor that exists now; a chore pointing elsewhere goes to OTHER_PLACE. */
  areaIds: Set<string>;
  floorIds: Set<string>;
}
/** The `placeOf` function choreVM wants. */
export function makePlaceOf(ctx: PlaceCtx): (c: Chore) => string {
  const houseArea = ctx.houseArea && ctx.areaIds.has(ctx.houseArea) ? ctx.houseArea : null;
  return (c) => {
    if (c.where_kind === 'area' && !ctx.areaIds.has(c.where_id ?? '')) return OTHER_PLACE;
    if (c.where_kind === 'floor' && !ctx.floorIds.has(c.where_id ?? '')) return OTHER_PLACE;
    return placeKey(c, houseArea, ctx.catchAll);
  };
}

/** The words for a place key: a room's name, a floor's name, "Whole house", "Other rooms". A catch-all room drops "General". */
export function placeName(key: string, floors: FloorRef[], areas: AreaRef[]): string {
  if (key === 'house') return 'Whole house';
  if (key === OTHER_PLACE) return 'Other rooms';
  const id = key.slice(key.indexOf(':') + 1);
  if (key.startsWith('floor:')) return floors.find((f) => f.id === id)?.name ?? 'Other rooms';
  const a = areas.find((x) => x.id === id) ?? floors.flatMap((f) => f.areas).find((x) => x.id === id);
  return a ? a.name.replace(/\s+general$/i, '') || a.name : 'Other rooms';
}

/** The Where select's value for a chore: 'house' | 'floor:<id>' | 'area:<id>' (the raw place, no setting applied). */
export const whereValue = (c: Pick<Chore, 'where_kind' | 'where_id'>): string => (c.where_kind === 'house' ? 'house' : `${c.where_kind}:${c.where_id}`);
/** The reverse, for saving. An unknown value reads as the whole house. */
export function whereFromValue(v: string): { where_kind: WhereKind; where_id: string | null } {
  const i = v.indexOf(':');
  const kind = v.slice(0, i);
  if (i > 0 && (kind === 'area' || kind === 'floor')) return { where_kind: kind, where_id: v.slice(i + 1) };
  return { where_kind: 'house', where_id: null };
}

/** The Where select: Whole house, a divider, each floor by name with its rooms indented, then rooms that belong to no floor. */
export function whereOptions(floors: FloorRef[], looseAreas: AreaRef[]): Array<{ value: string; label: string; indent: boolean; divider?: true }> {
  const out: Array<{ value: string; label: string; indent: boolean; divider?: true }> = [
    { value: 'house', label: 'Whole house', indent: false },
    { value: '', label: '', indent: false, divider: true },
  ];
  for (const f of floors) {
    out.push({ value: `floor:${f.id}`, label: f.name, indent: false });
    for (const a of f.areas) out.push({ value: `area:${a.id}`, label: a.name, indent: true });
  }
  for (const a of looseAreas) out.push({ value: `area:${a.id}`, label: a.name, indent: false });
  return out;
}

export interface PlaceCard { key: string; name: string; sub: string; kind: 'room' | 'floor' | 'house' | 'area-only'; area?: string }

/**
 * The chore-only cards a floor tab adds: Whole floor first, then areas that have chores but no room card
 * (discover.ts drops rooms with nothing useful), then Whole house last on the first tab.
 * `keys` are the place keys that have chores; `roomAreas` are the area ids this tab already has room cards for.
 */
export function extraCards(floor: FloorRef, roomAreas: string[], keys: string[], first: boolean): PlaceCard[] {
  const has = new Set(keys);
  const cards: PlaceCard[] = [];
  if (has.has(`floor:${floor.id}`)) cards.push({ key: `floor:${floor.id}`, name: 'Whole floor', sub: floor.name, kind: 'floor' });
  for (const a of floor.areas) {
    if (!roomAreas.includes(a.id) && has.has(`area:${a.id}`)) cards.push({ key: `area:${a.id}`, name: a.name.replace(/\s+general$/i, '') || a.name, sub: floor.name, kind: 'area-only', area: a.id });
  }
  if (first && has.has('house')) cards.push({ key: 'house', name: 'Whole house', sub: 'Not pinned to a room', kind: 'house' });
  return cards;
}

/** Floors (in HA's order) that have chores but no tab of their own, so they need one. `areaFloor` maps area id -> floor id. */
export function extraFloorTabs(floorIds: string[], tabIds: string[], keys: string[], areaFloor: Record<string, string>): string[] {
  const withChores = new Set<string>();
  for (const k of keys) {
    const id = k.slice(k.indexOf(':') + 1);
    if (k.startsWith('floor:')) withChores.add(id);
    else if (k.startsWith('area:') && areaFloor[id]) withChores.add(areaFloor[id]);
  }
  return floorIds.filter((f) => withChores.has(f) && !tabIds.includes(f));
}

// ---------- lists and lines ----------

const here = (vms: ChoreVM[], place: string) => vms.filter((v) => v.place === place);

/** Category ids that have a chore in this place, in the categories' own order. */
export function roomCategories(vms: ChoreVM[], place: string): string[] {
  const seen = new Map<string, number>();
  for (const v of here(vms, place)) if (!seen.has(v.chore.category_id)) seen.set(v.chore.category_id, v.cat?.sort ?? Number.MAX_SAFE_INTEGER);
  return [...seen.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
}
/** The selected category when this place has it, else 'all'. */
export const pickCategory = (present: string[], selected: string): string => (present.includes(selected) ? selected : 'all');

/** A room card's chore line: the most urgent visible chore, how many more are visible, else when the next one shows. */
export function cardLine(vms: ChoreVM[], place: string): { top?: ChoreVM; more: number; next?: string } {
  const mine = here(vms, place).sort(sortVMs);
  const visible = mine.filter(isVisible);
  if (visible.length) return { top: visible[0], more: visible.length - 1 };
  const hidden = mine.slice().sort((a, b) => (a.occ.due < b.occ.due ? -1 : a.occ.due > b.occ.due ? 1 : 0))[0];
  return hidden ? { more: 0, next: `next ${dayText(hidden.occ.due)}` } : { more: 0 };
}

/** The Now strip's words: "3 chores overdue · 2 due today". null when nothing is overdue or due today. */
export function stripText(vms: ChoreVM[]): string | null {
  const od = vms.filter((v) => v.bucket === 'overdue').length;
  const td = vms.filter((v) => v.bucket === 'today').length;
  if (od && td) return `${plural(od, 'chore')} overdue · ${td} due today`;
  if (od) return `${plural(od, 'chore')} overdue`;
  if (td) return `${plural(td, 'chore')} due today`;
  return null;
}

/**
 * The All chores groups. `cat` is a category id or 'all'; `place` a place key, a Where value ('floor:<id>') or 'any'.
 * Snoozed ones show only with `snoozed`; later ones only with `next30` and when due within 30 days.
 */
export function allChoresGroups(vms: ChoreVM[], f: { cat: string; place: string; snoozed: boolean; next30: boolean }): Array<{ bucket: Bucket; title: string; rows: ChoreVM[] }> {
  const rows = vms.filter((v) => (f.cat === 'all' || v.chore.category_id === f.cat)
    && (f.place === 'any' || v.place === f.place || whereValue(v.chore) === f.place)
    && (v.bucket !== 'snoozed' || f.snoozed)
    && (v.bucket !== 'later' || (f.next30 && v.within30)));
  return BUCKETS.map((bucket) => ({ bucket, title: TITLES[bucket], rows: rows.filter((v) => v.bucket === bucket).sort(sortVMs) }))
    .filter((g) => g.rows.length);
}

// ---------- the form ----------

const whole = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi;

/** The first problem with a chore form, in plain words (the 4.5 limits), or null. Fields left out count as missing. */
export function formError(input: Partial<ChoreInput>): string | null {
  const name = (input.name ?? '').trim();
  if (!name) return 'Give the chore a name.';
  if (name.length > 100) return 'The name is too long: 100 characters at most.';
  if ((input.description ?? '').length > 500) return 'The description is too long: 500 characters at most.';
  if (!input.category_id) return 'Pick a category.';
  if (input.where_kind === 'house') { if (input.where_id) return 'A whole-house chore has no room.'; }
  else if (input.where_kind === 'area' || input.where_kind === 'floor') { if (!input.where_id) return 'Pick where it happens.'; }
  else return 'Pick where it happens.';
  if (!whole(input.reset_days, 1, 3650)) return 'Every: a whole number of days, 1 to 3650.';
  const early = input.show_before_days ?? 0;
  if (!whole(early, 0, input.reset_days - 1)) return input.reset_days === 1 ? 'Show early: 0 days when it repeats every day.' : `Show early: 0 to ${input.reset_days - 1} days.`;
  if (!whole(input.snooze_days ?? 0, 0, 365)) return 'Snooze: 0 to 365 days.';
  return null;
}

/** The report's colour-free bands: 85 % and up, 60 % and up, below, no data. */
export function band(ok: number, total: number): 'hi' | 'mid' | 'lo' | 'none' {
  if (!total) return 'none';
  return ok * 100 >= 85 * total ? 'hi' : ok * 100 >= 60 * total ? 'mid' : 'lo';
}

/** The Completion tile: done / (done + skipped + overdue in the period), as a whole percent, or null with no data. */
export function completion(r: Pick<ChoreReport, 'done' | 'skipped' | 'overdue_in_period'>): number | null {
  const total = r.done + r.skipped + r.overdue_in_period;
  return total ? Math.round((100 * r.done) / total) : null;
}

// ---------- history ----------

/** A history row's outcome words and band: done on time (hi), done late (mid), skipped (lo), the rest not counted (none). */
export function historyOutcome(h: Pick<HistoryItem, 'state' | 'due' | 'closed_on'>): { text: string; tone: 'hi' | 'mid' | 'lo' | 'none' } {
  if (h.state === 'restart') return { text: 'Restarted (not counted)', tone: 'none' };
  if (h.state === 'replaced') return { text: 'Archived', tone: 'none' };
  if (h.state === 'skipped') return { text: 'Skipped', tone: 'lo' };
  const late = daysBetween(h.due, h.closed_on);
  return late > 0 ? { text: `Done ${plural(late, 'day')} late`, tone: 'mid' } : { text: 'Done on time', tone: 'hi' };
}

/** The Download CSV text. A cell that starts with = + - or @ gets a leading ' so a spreadsheet never runs it. */
export function historyCsv(items: HistoryItem[], names: { category: (id: string) => string; place: (h: HistoryItem) => string }): string {
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [['Date', 'Chore', 'Place', 'Category', 'Outcome', 'Done by'], ...items.map((h) => [
    h.closed_on, h.chore_name, names.place(h), names.category(h.category_id), historyOutcome(h).text, h.by ?? '',
  ])];
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
