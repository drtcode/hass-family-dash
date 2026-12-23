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
//     allChoresGroups(vms, filter) the All chores groups, with titles   whoFilter(pick, me, keys)   what its Who filter shows
//     twoLetters(name)             the letters a narrow cell of Manage chores draws for a room or a person (v0.40.0)
//   Forms, report
//     formError(input)             plain-words check of the 4.5 limits    ICON_KEYS   the category icon keys
//     firstDueError(value, today)  the "First due on" date check (v0.31.1)  firstDueText(value, today)  the words under the date
//     rowDraft(chore, openDue) / rowChanged(chore, draft, openDue) / rowInput(chore, draft)   a Manage chores row edited in place
//     rowNextDue(draft, openDue)  the moved Next due day to send    rowDueError(draft, today, openDue)  its check
//   Fresh, export, import (v0.31.1)
//     pollKind(held, got)          what a polled answer does: 'apply' | 'touch'     isOlderAnswer(held, got)  a late answer of the same run     POLL_MS   the 30 s poll
//     buildExport(snap, nameOf)    the export file       exportFileName(today)    parseImport(text, today)   untrusted JSON -> rows
//     exportText(chores, missing)  the words after an export that lacks photos (v0.40.0)
//     planImport(file, snap, places, people)  what an import would write      previewText(plan)   "12 chores: 9 new, 3 already there"
//     importedText(added, pics, missing, plan) / stoppedText(...)  the words when an import ends or stops
//     rowError(row, today)         one row's limits, shared by the JSON and the CSV (chores-csv.ts)
//   People (v0.36.0)
//     hasPeople(snap)              the integration knows people, so the dash shows and sends them
//     mayTick(chore, who)          may this screen tick it      asksWho(chore, me)   must it ask "Who did it?"
//     askPeople(people, assigned, me)   the question's buttons, in order      doneCredit(...)   the `person` and `by` of a Done
//     personName(people, key)      a row's words for the assigned person
//     streakLines(snap, people)    who has an "on time in a row" line, and its words
//     band(ok, total)              'hi' | 'mid' | 'lo' | 'none'           completion(report)   done / (done + skipped + overdue in period)
//     historyOutcome(item)         text and tone for a history row       historyCsv(items, names)   the Download CSV text

import type { Chore, ChoreCategory, ChoreInput, ChoreReport, ChoresSnapshot, HistoryItem, Occurrence, WhereKind } from './chores-types.ts';
import { isPhotoData } from './chore-photo.ts';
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
/** While the panel is open the dash asks the integration for the list this often: "fresh" means it answered, not that something changed. */
export const POLL_MS = 30_000;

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
    default: return `Shows ${dayText(from)}; due ${dayText(o.due)}`;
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

// ---------- people (v0.36.0) ----------

/** Someone a chore can belong to (kids.ts chorePeople lists them). `name` is the first name, `full` the whole one. */
export interface ChorePerson { key: string; name: string; full: string; initial: string; color: string }
/** The `by` of a Done that a guest or someone not listed did: it credits nobody. */
export const SOMEONE_ELSE = 'Someone else';
export const NOT_LISTED = 'Someone not on the dashboard';

/** An integration from before v0.36 has no streaks: then nothing about people shows and nothing new is sent (HA5). */
export const hasPeople = (s: Pick<ChoresSnapshot, 'streaks'> | null | undefined): boolean => !!s?.streaks;

/** A grown-up ticks anything; a signed-in PIN kid (`kid`, their key) only their own and the ones for anyone; nobody else ticks. */
export const mayTick = (c: Pick<Chore, 'person'>, o: { canWrite: boolean; kid: string | null }): boolean =>
  o.canWrite || (!!o.kid && (!c.person || c.person === o.kid));

/** Someone else's chore (also when this screen's person is unknown): ask who did it, so the right streak moves. */
export const asksWho = (c: Pick<Chore, 'person'>, me: string | null): boolean => !!c.person && c.person !== me;

/** The question's buttons: the assigned person, then me, then the others. Someone not listed has no button. */
export function askPeople(people: ChorePerson[], assigned: string | null | undefined, me: string | null): ChorePerson[] {
  const rank = (p: ChorePerson) => (p.key === assigned ? 0 : p.key === me ? 1 : 2);
  return [...people].sort((a, b) => rank(a) - rank(b));
}

/**
 * What a Done says about who did it. `picked` is the question's answer (a person key, or null for Someone else); without one the credit
 * is mine, unless the chore is someone else's. A credited person is named by their first name, so the report has one name each.
 * Nobody credited: nothing here, and the caller sends `by` as before.
 */
export function doneCredit(s: Pick<ChoresSnapshot, 'streaks'>, c: Pick<Chore, 'person'>, people: ChorePerson[], me: string | null, picked?: string | null): { person?: string; by?: string } {
  if (!hasPeople(s)) return {};
  if (picked === null) return { by: SOMEONE_ELSE };
  const key = picked ?? (asksWho(c, me) ? null : me);
  const p = people.find((x) => x.key === key);
  return p ? { person: p.key, by: p.name } : {};
}

/** The assigned person's first name; '' for a chore for anyone. A key is never shown (D22). */
export const personName = (people: ChorePerson[], key: string | null | undefined): string =>
  (key ? people.find((p) => p.key === key)?.name ?? NOT_LISTED : '');

/** "5 on time in a row". The integration works the number out; 0 and no entry read the same. */
const streakWords = (n: number | undefined): string => (!n ? 'none in a row yet' : n === 1 ? '1 on time' : `${n} on time in a row`);
/** One line for each person with a streak entry or an assigned chore, in the order of `people` (the order of Now). */
export function streakLines(s: Pick<ChoresSnapshot, 'streaks' | 'chores'>, people: ChorePerson[]): Array<{ key: string; name: string; words: string }> {
  const n = s.streaks;
  if (!n) return [];
  return people.filter((p) => n[p.key] !== undefined || s.chores.some((c) => c.person === p.key))
    .map((p) => ({ key: p.key, name: p.name, words: streakWords(n[p.key]) }));
}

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

/**
 * The two letters of a name, for a narrow cell of Manage chores: the first letter of its first two words, else the first two letters
 * of its one word, in capitals. Words end at anything but a letter, a digit or an apostrophe. It counts whole characters.
 */
export function twoLetters(name: string): string {
  const words = name.normalize('NFC').split(/[^\p{L}\p{M}\p{N}'’]+/u).filter(Boolean).map((w) => Array.from(w));
  if (!words.length) return '';
  return (words.length > 1 ? [words[0][0], words[1][0]] : words[0].slice(0, 2)).join('').toUpperCase();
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
 * The All chores Who filter: the pick (a person key, 'none' or 'all'), or before one the person at this screen (`me`), so it starts on
 * your own chores. Nobody known, or a person who is no longer listed: 'all' (v0.40.0).
 */
export function whoFilter(pick: string | null, me: string | null, people: readonly string[]): string {
  const want = pick ?? me;
  return want === 'none' || (!!want && people.includes(want)) ? want : 'all';
}

/**
 * The All chores groups. `cat` is a category id or 'all'; `place` a place key, a Where value ('floor:<id>') or 'any'.
 * `who` is a person key (their own chores, not the ones for anyone), 'none' (the ones for anyone) or 'all' (the same as left out).
 * Snoozed ones show only with `snoozed`; later ones only with `next30` and when due within 30 days.
 */
export function allChoresGroups(vms: ChoreVM[], f: { cat: string; place: string; snoozed: boolean; next30: boolean; who?: string }): Array<{ bucket: Bucket; title: string; rows: ChoreVM[] }> {
  const who = f.who ?? 'all';
  const rows = vms.filter((v) => (f.cat === 'all' || v.chore.category_id === f.cat)
    && (f.place === 'any' || v.place === f.place || whereValue(v.chore) === f.place)
    && (who === 'all' || (who === 'none' ? !v.chore.person : v.chore.person === who))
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

// ---------- v0.31.1: polling, first due date, inline rows ----------

type Held = Pick<ChoresSnapshot, 'rev' | 'today' | 'boot'>;
/**
 * True when `got` is an older answer of the same run of the integration (same `boot`, lower `rev`): a poll that lost a race with a push.
 * A different or missing `boot` means the integration restarted (or is the older one without it): `rev` started again, so a lower
 * number is the newer list, and it must replace the held one (HA4: never keep showing a pre-restart list as fresh).
 */
export const isOlderAnswer = (held: Held | null, got: Held): boolean => !!held && !!got.boot && got.boot === held.boot && got.rev < held.rev;
/** A polled answer that differs from the held snapshot (another rev, another boot, or a new day) is applied; the same one only refreshes the time. */
export const pollKind = (held: Held | null, got: Held): 'apply' | 'touch' =>
  !held || isOlderAnswer(held, got) ? (held ? 'touch' : 'apply')
    : got.rev !== held.rev || got.boot !== held.boot || got.today !== held.today ? 'apply' : 'touch';

/** A real day written 'YYYY-MM-DD'. */
export const isDay = (k: unknown): k is string => {
  if (typeof k !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const [y, m, d] = k.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
/** The "First due on" check, in plain words (null when fine). A past day is allowed: the chore starts overdue. The server allows 3650 days either side. */
export const firstDueError = (v: unknown, today: string): string | null =>
  v === '' ? null : !isDay(v) ? 'Pick the day it is first due.' : Math.abs(daysBetween(today, v)) > 3650 ? 'First due: pick a day within 10 years of today.' : null;
/** The words under the date: "First due Fri, Dec 25 (today)", "(3 days ago)", "(in 5 days)". Empty while the date isn't one. */
export function firstDueText(v: string, today: string): string {
  const n = isDay(v) ? daysBetween(today, v) : NaN;
  return isNaN(n) ? '' : `First due ${dayText(v)} (${n === 0 ? 'today' : n < 0 ? `${plural(-n, 'day')} ago` : `in ${plural(n, 'day')}`}).`;
}

/** What a Manage chores row can change in place; strings, as typed. `due` is the open occurrence's due day ('' when the chore has none). */
export interface RowDraft { name: string; category_id: string; person: string; where: string; reset: string; show: string; snooze: string; due: string; error: string; busy: boolean }
export const rowDraft = (c: Chore, due = ''): RowDraft => ({ name: c.name, category_id: c.category_id, person: c.person ?? '', where: whereValue(c), reset: String(c.reset_days), show: String(c.show_before_days), snooze: String(c.snooze_days), due, error: '', busy: false });
/** True when the draft differs from the chore and its open due day (then the row shows Save and Cancel). The snooze default has no cell in the table, so it never differs. */
export const rowChanged = (c: Chore, d: RowDraft, openDue = ''): boolean => (['name', 'category_id', 'person', 'where', 'reset', 'show', 'snooze', 'due'] as const).some((k) => d[k] !== rowDraft(c, openDue)[k]);
/** The new due day a row asks for: the date when it moved, else undefined (nothing to send). */
export const rowNextDue = (d: RowDraft, openDue = ''): string | undefined => (openDue && d.due && d.due !== openDue ? d.due : undefined);
/** The check on a row's Next due cell, in plain words (null when fine or when the chore has no open day). Past days are fine: it shows overdue. */
export const rowDueError = (d: RowDraft, today: string, openDue = ''): string | null =>
  !openDue ? null : !isDay(d.due) ? 'Pick the day it is next due.' : Math.abs(daysBetween(today, d.due)) > 3650 ? 'Next due: pick a day within 10 years of today.' : null;
/** The chore/save input for a row: the edited cells, everything else as the chore has it. */
export const rowInput = (c: Chore, d: RowDraft): Partial<ChoreInput> => ({
  name: d.name.trim(), description: c.description, category_id: d.category_id, ...whereFromValue(d.where), reset_days: Number(d.reset),
  show_before_days: Number(d.show || 0), snooze_days: Number(d.snooze || 0), fixed_schedule: c.fixed_schedule,
  ...(c.person === undefined ? {} : { person: d.person || null }), // an older integration has no people: send nothing new
});

// ---------- v0.31.1: export and import (client side; the file is untrusted) ----------

export const IMPORT_MAX_BYTES = 200 * 1024;
export const IMPORT_MAX_CHORES = 500;
export const TOO_BIG_FILE = 'That file is too big: 200 KB and 500 chores at most.';
/** A JSON file may carry photos (v0.40.0), so its limit is higher. A CSV keeps IMPORT_MAX_BYTES. */
export const IMPORT_MAX_JSON = 40 * 1024 * 1024;
export const TOO_BIG_JSON = 'That file is too big: 40 MB and 500 chores at most.';
export interface ExportChore {
  name: string; description: string; category: string; where_kind: WhereKind; where_name: string; where_id: string | null;
  reset_days: number; show_before_days: number; snooze_days: number; fixed_schedule: boolean; next_due: string | null;
  /** v0.36: who it is for, by name and by key. Both optional, so `version` stays 1 and older files and dashes keep working. */
  who?: string; who_id?: string;
  /** v0.40: how it should look, a JPEG as base64. Optional for the same reason. */
  photo?: string;
}
export interface ExportFile { format: 'house-chores'; version: 1; categories: Array<{ name: string; icon: string }>; chores: ExportChore[] }
/** The download's name: house-chores-2026-12-11.json. */
export const exportFileName = (today: string): string => `house-chores-${today}.json`;

/**
 * The export: categories and active chores, places by id and by name (the dash's room or floor name), the open due date, who, and the
 * photos the caller collected (chore id -> base64). No history or streaks.
 */
export function buildExport(s: ChoresSnapshot, nameOf: (where: string) => string, people: ChorePerson[] = [], photos: ReadonlyMap<string, string> = new Map()): ExportFile {
  const cats = [...s.categories].sort((a, b) => a.sort - b.sort);
  return {
    format: 'house-chores', version: 1, categories: cats.map((c) => ({ name: c.name, icon: c.icon })),
    chores: s.chores.map((c) => ({
      name: c.name, description: c.description, category: cats.find((k) => k.id === c.category_id)?.name ?? '', where_kind: c.where_kind, where_name: nameOf(whereValue(c)),
      where_id: c.where_id, reset_days: c.reset_days, show_before_days: c.show_before_days, snooze_days: c.snooze_days, fixed_schedule: c.fixed_schedule,
      next_due: s.open.find((o) => o.chore_id === c.id)?.due ?? null,
      ...(c.person ? { who_id: c.person, ...((p) => (p ? { who: p.full } : {}))(people.find((x) => x.key === c.person)) } : {}),
      ...((photo) => (photo ? { photo } : {}))(photos.get(c.id)),
    })),
  };
}
/** After an export: nothing when every photo is in, else how many chores went out and how many photos didn't. */
export const exportText = (chores: number, missing: number): string =>
  (missing ? `Exported ${plural(chores, 'chore')}. ${missing} ${missing === 1 ? 'photo is' : 'photos are'} missing.` : '');

/** `badPhoto`: the file had a photo for this row that the dash can't use, so the row comes in without it. */
export type ImportRow = ExportChore & { badPhoto?: true };
export interface ParsedImport { categories: Array<{ name: string; icon: string }>; rows: ImportRow[]; bad: string[] }
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const NOT_FILE = 'That is not a chores file this dash can read.';

/** One row's limits, the same for a JSON file and a CSV, so a row the preview accepts is one the integration takes. */
export function rowError(x: ExportChore, today: string): string | null {
  if (!x.category.trim()) return 'needs a category.';
  if (x.category.trim().length > 40) return 'The category is too long: 40 characters at most.';
  return formError({ ...x, category_id: 'x', where_kind: 'house', where_id: null }) ?? (x.next_due ? firstDueError(x.next_due, today) : null);
}

/**
 * Reads an export file's text without trusting it: JSON.parse inside try, every field type-checked, the form's limits applied.
 * A row that fails goes to `bad` (with its number); the rest still import.
 */
export function parseImport(text: string, today: string): { error: string } | { file: ParsedImport } {
  if (text.length > IMPORT_MAX_JSON) return { error: TOO_BIG_JSON };
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { error: NOT_FILE }; }
  if (!isObj(j) || j.format !== 'house-chores' || j.version !== 1 || !Array.isArray(j.chores)) return { error: NOT_FILE };
  if (j.chores.length > IMPORT_MAX_CHORES) return { error: TOO_BIG_JSON };
  const categories = (Array.isArray(j.categories) ? j.categories : []).slice(0, 20).filter((c): c is Record<string, unknown> => isObj(c) && typeof c.name === 'string')
    .map((c) => ({ name: (c.name as string).trim(), icon: (ICON_KEYS as readonly unknown[]).includes(c.icon) ? (c.icon as string) : 'other' }));
  const rows: ImportRow[] = [], bad: string[] = [];
  const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
  j.chores.forEach((r, i) => {
    const e = isObj(r) ? r : {};
    // Defaults first, then one check of the types and one of the limits (rowError).
    const x = { name: e.name, description: e.description ?? '', category: e.category, where_kind: e.where_kind, where_name: e.where_name ?? '', where_id: e.where_kind === 'house' ? null : e.where_id,
      reset_days: e.reset_days, show_before_days: e.show_before_days ?? 0, snooze_days: e.snooze_days ?? 0, fixed_schedule: !!e.fixed_schedule, next_due: e.next_due ?? null } as ExportChore;
    const fine = str(x.name, 100) && str(x.category, 40) && str(x.description, 500) && str(x.where_name, 100) && (x.where_kind === 'house' || ((x.where_kind === 'area' || x.where_kind === 'floor') && str(x.where_id, 200)))
      && [x.reset_days, x.show_before_days, x.snooze_days].every(Number.isInteger) && typeof (e.fixed_schedule ?? false) === 'boolean';
    const err = fine ? rowError(x, today) : 'is not a chore the dash can read.';
    if (err) bad.push(`Row ${i + 1}: ${err}`);
    else rows.push({ ...x, name: x.name.trim(), category: x.category.trim(), where_name: x.where_name.trim(),
      ...(str(e.who, 100) && e.who.trim() ? { who: e.who.trim() } : {}), ...(str(e.who_id, 100) && e.who_id ? { who_id: e.who_id } : {}),
      ...(isPhotoData(e.photo) ? { photo: e.photo } : e.photo === undefined || e.photo === null ? {} : { badPhoto: true as const }) });
  });
  return { file: { categories, rows, bad } };
}

export interface ImportAdd { label: string; category: string; input: Omit<ChoreInput, 'category_id'>; first_due?: string; photo?: string }
/**
 * `noWho`: chores that come in for anyone because Who isn't listed. `whoLater` and `photoLater`: an older integration, so Who or the
 * photos are left out. `photos` and `badPhoto`: chores to add that come with a photo, and that had one the dash can't use.
 */
export interface ImportPlan { make: Array<{ name: string; icon: string }>; add: ImportAdd[]; same: number; noPlace: string[]; noCat: string[]; bad: string[]; total: number; noWho: number; whoLater: boolean; photos: number; badPhoto: number; photoLater: boolean }
const norm = (s: string) => s.trim().toLowerCase();

/**
 * What an import would write. "Already there" = same name and same place. A place matches by id when it exists, else by its name (one match
 * of the same kind), else the chore "needs a place". Categories match by name; new ones are made up to the limit of 20.
 * `places` are `{ value: 'house' | 'floor:<id>' | 'area:<id>', name }`. A person is matched by key, then by first or full name.
 */
export function planImport(f: ParsedImport, s: ChoresSnapshot, places: Array<{ value: string; name: string }>, people: ChorePerson[] = []): ImportPlan {
  const have = new Set(s.chores.map((c) => `${norm(c.name)}|${whereValue(c)}`)), cats = new Set(s.categories.map((c) => norm(c.name)));
  const out: ImportPlan = { make: [], add: [], same: 0, noPlace: [], noCat: [], bad: f.bad, total: f.rows.length + f.bad.length, noWho: 0, whoLater: false, photos: 0, badPhoto: 0, photoLater: false };
  for (const r of f.rows) {
    const named = places.filter((p) => p.value.startsWith(`${r.where_kind}:`) && !!r.where_name && norm(p.name) === norm(r.where_name));
    const where = r.where_kind === 'house' ? 'house' : places.find((p) => p.value === `${r.where_kind}:${r.where_id}`)?.value ?? (named.length === 1 ? named[0].value : '');
    if (!where) { out.noPlace.push(r.name); continue; }
    const key = `${norm(r.name)}|${where}`;
    if (have.has(key)) { out.same++; continue; }
    if (!cats.has(norm(r.category))) {
      if (cats.size >= 20) { out.noCat.push(r.name); continue; }
      cats.add(norm(r.category));
      out.make.push({ name: r.category, icon: f.categories.find((c) => norm(c.name) === norm(r.category))?.icon ?? 'other' });
    }
    have.add(key); // the file's own repeats count as already there
    let person: string | undefined;
    if (r.who || r.who_id) {
      if (!hasPeople(s)) out.whoLater = true;
      else {
        const named = r.who ? people.filter((p) => norm(p.name) === norm(r.who!) || norm(p.full) === norm(r.who!)) : [];
        person = (people.find((p) => p.key === r.who_id) ?? (named.length === 1 ? named[0] : undefined))?.key;
        if (!person) out.noWho++;
      }
    }
    // An integration from before v0.36 has no photos either.
    const photo = hasPeople(s) ? r.photo : undefined;
    if (!hasPeople(s) && r.photo) out.photoLater = true;
    if (photo) out.photos++;
    else if (r.badPhoto && hasPeople(s)) out.badPhoto++;
    out.add.push({ label: r.name, category: r.category, input: { name: r.name, description: r.description, ...whereFromValue(where), reset_days: r.reset_days,
      show_before_days: r.show_before_days, snooze_days: r.snooze_days, fixed_schedule: r.fixed_schedule, ...(person ? { person } : {}) }, ...(r.next_due ? { first_due: r.next_due } : {}), ...(photo ? { photo } : {}) });
  }
  return out;
}

/** What an import leaves out, as words: "3 already there, 2 need a place". */
export const leftOutText = (p: ImportPlan): string => ([[p.same, 'already there'], [p.noPlace.length, 'need a place'], [p.noCat.length, 'need a category (20 is the most)'], [p.bad.length, "can't be read"]] as const)
  .filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(', ');
/** The preview line: "12 chores: 9 new, 3 already there", then what else can't come in, the photos, and what becomes of Who. */
export function previewText(p: ImportPlan): string {
  const left = p.noPlace.length + p.noCat.length + p.bad.length ? `, ${leftOutText({ ...p, same: 0 })}` : '';
  const more = [
    p.photos ? `${p.photos} ${p.photos === 1 ? 'comes' : 'come'} with a photo` : '',
    p.badPhoto ? `${plural(p.badPhoto, 'photo')} can’t be read` : '',
    p.noWho ? `${p.noWho} ${p.noWho === 1 ? 'comes' : 'come'} in for anyone (Who isn’t on the dashboard)` : '',
  ].filter(Boolean).map((t) => `. ${t}`).join('');
  const later = p.whoLater || p.photoLater
    ? `. ${p.whoLater && p.photoLater ? 'Who and photos are' : p.whoLater ? 'Who is' : 'Photos are'} left out until Home Assistant restarts.` : '';
  return `${plural(p.total, 'chore')}: ${p.add.length} new, ${p.same} already there${left}${more}${later}`;
}

/** The last line of an import. `pics`: photos stored; `missing`: photos that couldn't be drawn or weren't taken. */
export function importedText(pics: number, missing: number, p: ImportPlan): string {
  const photos = missing ? ` ${missing} ${missing === 1 ? 'photo is' : 'photos are'} missing: use Edit to add ${missing === 1 ? 'it' : 'them'}.` : '';
  const left = leftOutText(p);
  return `Added ${plural(p.add.length, 'chore')}${pics ? `, ${pics} with a photo` : ''}.${photos}${left ? ` Left out: ${left}.` : ''}`;
}
/** When a save stops the import. `noPhoto`: the chore named was saved and only its photo wasn't, so it counts as done. */
export const stoppedText = (name: string, done: number, total: number, noPhoto: boolean, why: string): string =>
  `Stopped at ${name} (${done} of ${total} done${noPhoto ? ', its photo is missing' : ''}): ${why}`;
