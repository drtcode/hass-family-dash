// Dev harness: an in-memory House chores integration (?chores=...), for test:ui and npm run shots. Never in dash.js.
//   ?chores=1       the integration with about 20 made-up chores in every bucket and every where kind
//                   (area, floor, whole house, a room that no longer exists -> "Other rooms")
//   ?chores=empty   the integration, no chores
//   ?chores=old     like 1, from before v0.31.1: its snapshot has no `boot` (and none of v0.36's fields)
//   ?chores=people  like 1, with v0.36's integration in use: some chores assigned to the first two people with logins, and to Kai with &kids=1;
//                   streaks of 5 (the first), 0 (the second) and 12 (Kai); Toilet has a made-up photo
//   ?chores=v40     like people, from before v0.41: no person/move command
//   ?chores=v35     like 1, from before v0.36: no `person`, `photo` or `streaks`; photo commands are unknown, and `person` is refused
//   ?chores=many    80 chores (scrolling, the report)
//   ?chores=offline like 1, but the socket drops 1.5 s after the first snapshot: every later command fails
//   ?chores=0       the integration is missing (no `house_chores` in config.components), same as no flag
// It answers every command of section 4.2 with the same rules as the server (section 2): done / skip / snooze /
// restart / archive, undo within 120 s while it is the chore's newest event, the report, history, categories and
// settings (admin only). Chores sit in the areas and floors the harness has (by name hint, else by position),
// so it works on fixtures.sample/ and on any other snapshot, and no name here belongs to a real house.

import type { Chore, ChoreCategory, ChoreInput, ChoreReport, ChoresSettings, ChoresSnapshot, HistoryItem, Occurrence, ReportCell, WhereKind } from '../chores-types.ts';
import { addDays, dayKey } from '../time.ts';
import { ICON_KEYS, daysBetween, firstDueError, formError, nextDue, snoozeUntil } from '../chores.ts';

/** A made-up drawing of a toilet, as a small JPEG in base64: the photo ?chores=people starts with. */
export const SAMPLE_PHOTO = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCABIAGADASIAAhEBAxEB/8QAGQABAQEBAQEAAAAAAAAAAAAAAAQFAwIG/8QAMRAAAQQBAQMHDQAAAAAAAAAAAAECAwQRBRITURUhMTN0gcEGFBYiQVNVcpKTsdHh/8QAFwEBAQEBAAAAAAAAAAAAAAAAAAIBA//EABcRAQEBAQAAAAAAAAAAAAAAAAABETH/2gAMAwEAAhEDEQA/APsQAc1AAAAh5TRZJGx07cu7erHOji2kyneOUX/DtQ+x/QLgQ8ov+Hah9j+jlNEkjbJTtxbx6Ma6SLZTK94FwAAAAAAAAAA4aB1d7tkngaxk6B1d7tkngXvuVY1xJZhYvB0iIXOJdzJ1/q6PbI/EvZcqyLiOzC9eDXopBr/V0e2R+Io7gAhQAAAAAElm29s7atSLfWXJnHsYnFVKyfRFatrUNrrt9z8dnHq+JsHGPycR8b/O7kyukcr3NiXZZlenmXI9FKPvbP1N/RugrEsL0Uo+9s/U39CTycRkbPNLkyOjcj2tlXaZlOjmTBugYMWtbe6d1W3FubLUzj2PTiilZNratS1p+z12+5uOzj1vApJqgAGAAABJYqvWdLVSTdWWpjKplr04KhWAJ2a0sCY1CrJCqdMjE22L3p0FUer6fImW3IU+Z2z+TyUPp1ZFzJWhevF0aKVKxwk1fT40y65Cvyu2vwTP1pZ0xp9WSZV6JHpsMTvXpNBlOrGuY60LF4tjRCcWiSvVek62rcm9suTGUTDWJwRCsAloAAAAAAAAAAAAAAAAAAP/2Q==';
const PHOTO_B64 = 400 * 1024, BAD_PHOTO = "That photo can't be used. Pick another.";

interface AreaLike { area_id: string; name: string; floor_id?: string | null }
interface FloorLike { floor_id: string; name: string; level?: number | null }
interface UserLike { id: string; name: string; is_admin: boolean }

type Sample = { name: string; desc: string; cat: 0 | 1 | 2; where: [WhereKind, string]; reset: number; show: number; snooze: number; due: number; snoozed?: number; fixed?: boolean };

/** [name, description, category (0 Cleaning, 1 Maintenance, 2 Yard), where (kind, name hint), every, show early, snooze, due in days (from today), snoozed until (days)]. */
const SAMPLES: Sample[] = [
  { name: 'Toilet', desc: 'Clean toilet inside and out', cat: 0, where: ['area', 'bathroom'], reset: 7, show: 0, snooze: 0, due: -2 },
  { name: 'Shower glass', desc: 'Squeegee the glass and clear the drain', cat: 0, where: ['area', 'bathroom'], reset: 14, show: 2, snooze: 2, due: 1 },
  { name: 'Fridge clean-out', desc: 'Toss old food and wipe the shelves', cat: 0, where: ['area', 'kitchen'], reset: 7, show: 1, snooze: 1, due: 0 },
  { name: 'Oven', desc: 'Run self-clean and wipe the door glass', cat: 0, where: ['area', 'kitchen'], reset: 60, show: 5, snooze: 7, due: 3 },
  { name: 'Range hood filter', desc: 'Soak the filter in hot soapy water', cat: 1, where: ['area', 'kitchen'], reset: 90, show: 7, snooze: 7, due: 30 },
  { name: 'Dishwasher filter', desc: 'Rinse the filter and spray arms', cat: 1, where: ['area', 'kitchen'], reset: 30, show: 3, snooze: 3, due: -5 },
  { name: 'Vacuum', desc: 'Vacuum floors and under the sofa', cat: 0, where: ['area', 'lounge'], reset: 7, show: 0, snooze: 1, due: 0 },
  { name: 'Change sheets', desc: 'Strip and wash the bedding', cat: 0, where: ['area', 'bedroom'], reset: 14, show: 1, snooze: 1, due: 4 },
  { name: 'Dust the shelves', desc: 'Books, frames and the desk', cat: 0, where: ['area', 'study'], reset: 21, show: 2, snooze: 3, due: 6, snoozed: 9 },
  { name: 'Clear the attic vent', desc: 'Check the vent for nests and dust', cat: 1, where: ['area', 'attic'], reset: 180, show: 14, snooze: 14, due: 90 },
  { name: 'Sink and mirror', desc: 'Wipe the sink, faucet and mirror', cat: 0, where: ['area', 'hallway'], reset: 7, show: 0, snooze: 1, due: 1, snoozed: 3 },
  { name: 'Hallway and stairs', desc: 'Vacuum the hallway and stairs', cat: 0, where: ['floor', 'top'], reset: 7, show: 0, snooze: 1, due: -1 },
  { name: 'Window tracks', desc: 'Vacuum and wipe every window track', cat: 0, where: ['floor', 'ground'], reset: 60, show: 5, snooze: 5, due: 2 },
  { name: 'Test smoke alarms', desc: 'Press test on every alarm', cat: 1, where: ['house', ''], reset: 30, show: 3, snooze: 3, due: 0 },
  { name: 'Gutters', desc: 'Clear gutters and downspouts', cat: 2, where: ['house', ''], reset: 180, show: 14, snooze: 14, due: 10 },
  { name: 'Water the planters', desc: 'Front steps and balcony', cat: 2, where: ['house', ''], reset: 3, show: 1, snooze: 1, due: 2 },
  { name: 'Furnace filter', desc: 'Change the filter', cat: 1, where: ['house', ''], reset: 90, show: 7, snooze: 0, due: 40, fixed: true },
  { name: 'Salt bin', desc: 'Check the salt bin and refill it', cat: 2, where: ['area', 'attic'], reset: 30, show: 3, snooze: 3, due: 8 },
  { name: 'Old cupboard', desc: 'This room was removed in Home Assistant', cat: 1, where: ['area', '__gone'], reset: 30, show: 0, snooze: 0, due: 2 },
  { name: 'Wipe the doormat', desc: 'Shake it out on the step', cat: 0, where: ['area', 'hallway'], reset: 5, show: 0, snooze: 1, due: -9 },
];
const MANY_A = ['Wipe', 'Dust', 'Polish', 'Sweep', 'Tidy', 'Descale', 'Rinse', 'Check'];
const MANY_B = ['shelves', 'windowsill', 'mats', 'vents', 'drawers', 'handles', 'baseboards', 'lamps', 'cabinet', 'basket'];

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const fail = (code: string, message: string) => Object.assign(new Error(message), { code }); // like Home Assistant's { code, message }

interface HistRec extends HistoryItem { snoozes: number }
interface Ev { id: number; at: number; kind: string; chore_id: string | null; undo?: () => void }

export function choresMock(mode: string, now: Date, tz: string, areas: Record<string, AreaLike>, floors: Record<string, FloorLike>, user: () => UserLike | undefined) {
  const todayKey = dayKey(now, tz);
  const areaList = Object.values(areas);
  const floorList = Object.values(floors).sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
  let seq = 1000; // new ids start above the seeded chore_N and occ_N, so an added chore never shares an id with a sample one
  const id = (p: string) => `${p}_${(seq++).toString(36)}`;

  const categories: ChoreCategory[] = [
    { id: 'cat_cleaning', name: 'Cleaning', icon: 'broom', sort: 0 },
    { id: 'cat_maintenance', name: 'Maintenance', icon: 'wrench', sort: 1 },
    { id: 'cat_yard', name: 'Yard', icon: 'tree', sort: 2 },
  ];
  const chores: Chore[] = [];
  const open: Occurrence[] = [];
  const hist: HistRec[] = [];
  const events: Ev[] = [];
  const settings: ChoresSettings = { summary_enabled: false, summary_time: '08:00', summary_targets: [] };
  let rev = 1;
  const boot = 'mock-boot';
  const snapSubs = new Set<(s: ChoresSnapshot) => void>();
  let down = false;
  const photos = new Map<string, string>(); // chore id -> base64 JPEG
  let photoSeq = 0;
  const legacy = mode === 'old' || mode === 'v35'; // an integration from before people (v0.36)

  // ----- sample data -----
  const hint = (kind: 'area' | 'floor', h: string, i: number): string | null => {
    if (kind === 'area') {
      if (h === '__gone') return 'area_removed_example';
      const m = areaList.find((a) => a.name.toLowerCase().includes(h)) ?? areaList[i % Math.max(1, areaList.length)];
      return m?.area_id ?? null;
    }
    const m = floorList.find((f) => f.name.toLowerCase().includes(h)) ?? floorList[(h === 'top' ? floorList.length - 1 : 0)];
    return m?.floor_id ?? null;
  };
  const seed = (s: Sample, i: number) => {
    let kind: WhereKind = s.where[0];
    let wid: string | null = kind === 'house' ? null : hint(kind, s.where[1], i);
    if (kind !== 'house' && !wid) { kind = 'house'; wid = null; } // no registries: everything is whole-house
    const chore: Chore = { id: `chore_${i + 1}`, category_id: categories[s.cat].id, where_kind: kind, where_id: wid, name: s.name, description: s.desc,
      reset_days: s.reset, show_before_days: s.show, snooze_days: s.snooze, fixed_schedule: !!s.fixed, active: true, person: null, photo: null };
    chores.push(chore);
    const o: Occurrence = { id: `occ_${i + 1}`, chore_id: chore.id, due: addDays(todayKey, s.due), state: 'open',
      snoozed_until: s.snoozed !== undefined ? addDays(todayKey, s.snoozed) : null, snooze_count: s.snoozed !== undefined ? 1 : 0 };
    open.push(o);
    // A year of past occurrences, so the report has something to show. Deterministic, a mix of on time, late and skipped.
    for (let k = 1; ; k++) {
      const due = addDays(o.due, -s.reset * k);
      if (daysBetween(todayKey, due) < -365) break;
      if (due >= todayKey) continue;
      const r = (i * 7 + k * 3) % 10;
      const late = r === 1 || r === 2;
      const closed = r === 0 ? addDays(due, 1) : late ? addDays(due, ((i + k) % 4) + 1) : addDays(due, -((i + k) % 2));
      hist.push({ occurrence_id: `h_${i}_${k}`, chore_id: chore.id, chore_name: chore.name, category_id: chore.category_id, where_kind: kind, where_id: wid,
        due, closed_on: closed > todayKey ? todayKey : closed, state: r === 0 ? 'skipped' : 'done', by: (i + k) % 2 ? 'Robin' : 'Sam', snooze_count: (i + k) % 6 === 0 ? 1 : 0, snoozes: (i + k) % 6 === 0 ? 1 : 0 });
    }
  };
  if (mode === 'many') {
    for (let i = 0; i < 80; i++) {
      const wk: WhereKind = i % 11 === 0 ? 'house' : i % 7 === 0 ? 'floor' : 'area';
      seed({ name: `${MANY_A[i % MANY_A.length]} ${MANY_B[(i * 3) % MANY_B.length]} ${Math.floor(i / 10) + 1}`, desc: 'A made-up chore for scrolling', cat: (i % 3) as 0 | 1 | 2,
        where: [wk, wk === 'area' ? areaList[i % Math.max(1, areaList.length)]?.name.toLowerCase() ?? 'x' : i % 2 ? 'top' : 'ground'],
        reset: [7, 14, 30, 60, 90][i % 5], show: [0, 1, 3, 5][i % 4], snooze: [0, 1, 3][i % 3], due: ((i * 13) % 70) - 15, ...(i % 17 === 5 ? { snoozed: ((i * 13) % 70) + 4 } : {}) }, i);
    }
    seed(SAMPLES[18], 80);
  } else if (mode !== 'empty') SAMPLES.forEach(seed);

  /** Every Done with a credited person, in the order it was ticked: what the streaks are worked out from, as report.py does. */
  const credited: Array<{ person: string; onTime: boolean }> = [];
  const streaks = (): Record<string, number> => {
    const out: Record<string, number> = {}, ended = new Set<string>();
    for (let i = credited.length - 1; i >= 0; i--) {
      const x = credited[i];
      out[x.person] ??= 0;
      if (!x.onTime) ended.add(x.person);
      else if (!ended.has(x.person)) out[x.person]++;
    }
    return out;
  };

  /** ?chores=people: whose chore is whose, once the harness knows who is in the house. Keys: the first login, the second, Kai. */
  function assign(keys: Array<string | undefined>) {
    if (mode !== 'people' && mode !== 'v40') return;
    for (const c of chores) if (c.name === 'Toilet') putPhoto(c, SAMPLE_PHOTO);
    [['Fridge clean-out', 'Toilet'], ['Dishwasher filter', 'Range hood filter', 'Change sheets'], ['Vacuum', 'Wipe the doormat']].forEach((names, i) => {
      for (const c of chores) if (keys[i] && names.includes(c.name)) c.person = keys[i];
      for (let n = 0; keys[i] && n < [5, 1, 12][i]; n++) credited.push({ person: keys[i], onTime: i !== 1 }); // the second one's last was late
    });
  }

  /** Stores (or with null removes) a chore's photo; a new one gets a new version id. */
  function putPhoto(c: Chore, data: string | null): string | null {
    if (data === null) photos.delete(c.id); else photos.set(c.id, data);
    return (c.photo = data === null ? null : `ph_${++photoSeq}`);
  }
  /** `photo/save`'s data, held to the integration's limits: the text's length first, then strict base64 and the JPEG start. */
  const photoOf = (v: unknown): string | null => {
    if (v === null) return null;
    if (typeof v !== 'string' || v.length > Math.ceil(PHOTO_B64 / 3) * 4 || v.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(v)) throw fail('invalid', BAD_PHOTO);
    const bin = atob(v);
    if (bin.length > PHOTO_B64 || !bin.startsWith('\xff\xd8\xff')) throw fail('invalid', BAD_PHOTO);
    return v;
  };

  // ----- snapshot and push -----
  const sent = ({ person, photo, ...c }: Chore): Chore => (legacy ? c : { ...c, person: person ?? null, photo: photo ?? null });
  const snapshot = (): ChoresSnapshot => ({
    today: todayKey, categories: categories.map((c) => ({ ...c })), chores: chores.filter((c) => c.active).map(sent),
    open: open.map((o) => ({ ...o })), settings: { ...settings, summary_targets: [...settings.summary_targets] }, rev, ...(mode === 'old' ? {} : { boot }),
    ...(legacy ? {} : { streaks: streaks() }),
  });
  let pushTimer: ReturnType<typeof setTimeout> | undefined;
  const changed = () => {
    rev++;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { if (!down) snapSubs.forEach((f) => f(snapshot())); }, 250);
  };
  const log = (kind: string, chore_id: string | null, undo?: () => void): number => {
    const ev: Ev = { id: events.length + 1, at: Date.now(), kind, chore_id, undo };
    events.push(ev);
    return ev.id;
  };

  // ----- helpers -----
  const who = (msg: Record<string, unknown>): string => {
    if (msg.by !== undefined && (typeof msg.by !== 'string' || msg.by.length > 60)) throw fail('invalid', 'The name of who did it is too long.');
    return (msg.by as string | undefined) || user()?.name || '';
  };
  /** A person key or null, checked by shape only, as the integration does. An older one refuses the field, as Home Assistant does. */
  const personOf = (v: unknown): string | null => {
    if (legacy) throw fail('invalid', 'extra keys not allowed: person');
    if (v === null) return null;
    if (typeof v !== 'string' || !/^(person\.[a-z0-9_]{1,100}|name:[a-z0-9-]{1,40})$/.test(v)) throw fail('invalid', 'Pick a person from the list.');
    return v;
  };
  const openOf = (occId: unknown): Occurrence => {
    const o = open.find((x) => x.id === occId);
    if (!o) throw fail('not_open', 'That chore has already changed.');
    return o;
  };
  const choreOf = (cid: string): Chore => {
    const c = chores.find((x) => x.id === cid && x.active);
    if (!c) throw fail('not_found', 'That chore is no longer in the list.');
    return c;
  };
  const record = (c: Chore, o: Occurrence, state: HistoryItem['state'], by: string): HistRec => {
    const h: HistRec = { occurrence_id: o.id, chore_id: c.id, chore_name: c.name, category_id: c.category_id, where_kind: c.where_kind, where_id: c.where_id,
      due: o.due, closed_on: todayKey, state, by: by || null, snooze_count: o.snooze_count, snoozes: o.snooze_count };
    hist.push(h);
    return h;
  };
  const replaceOpen = (old: Occurrence, next: Occurrence | null) => {
    const i = open.indexOf(old);
    if (next) open.splice(i, 1, next); else open.splice(i, 1);
  };

  function act(msg: Record<string, unknown>) {
    const o = openOf(msg.occurrence_id);
    const c = choreOf(o.chore_id);
    const by = who(msg);
    const person = msg.action === 'done' && msg.person !== undefined ? personOf(msg.person) : null; // only a done counts for someone
    const action = msg.action;
    if (action === 'snooze') {
      const days = msg.days;
      if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 365) throw fail('invalid', 'Snooze for 1 to 365 days.');
      const before = { ...o };
      o.snoozed_until = snoozeUntil(todayKey, o.due, days);
      o.snooze_count++;
      return log('snooze', c.id, () => { Object.assign(o, before); });
    }
    if (action === 'restart') {
      const before = { ...o };
      const rec: HistRec = { occurrence_id: `restart_${events.length + 1}`, chore_id: c.id, chore_name: c.name, category_id: c.category_id, where_kind: c.where_kind, where_id: c.where_id,
        due: o.due, closed_on: todayKey, state: 'restart', by: by || null, snooze_count: 0, snoozes: 0 };
      hist.push(rec);
      o.due = addDays(todayKey, c.reset_days);
      o.snoozed_until = null;
      return log('restart', c.id, () => { Object.assign(o, before); hist.splice(hist.indexOf(rec), 1); });
    }
    if (action !== 'done' && action !== 'skip') throw fail('invalid', 'That is not something a chore can do.');
    o.state = action === 'done' ? 'done' : 'skipped';
    const rec = record(c, o, o.state, by);
    const credit = action === 'done' && person ? { person, onTime: todayKey <= o.due } : null;
    if (credit) credited.push(credit);
    const next: Occurrence = { id: id('occ'), chore_id: c.id, due: action === 'done' ? nextDue(todayKey, o.due, c.reset_days, c.fixed_schedule) : addDays(todayKey, c.reset_days), state: 'open', snoozed_until: null, snooze_count: 0 };
    replaceOpen(o, next);
    return log(action, c.id, () => { hist.splice(hist.indexOf(rec), 1); if (credit) credited.splice(credited.indexOf(credit), 1); o.state = 'open'; replaceOpen(next, o); });
  }

  function checkWhere(kind: unknown, wid: unknown) {
    if (kind === 'house') { if (wid) throw fail('invalid', 'A whole-house chore has no room.'); return; }
    if (kind === 'area' && typeof wid === 'string' && areas[wid]) return;
    if (kind === 'floor' && typeof wid === 'string' && floors[wid]) return;
    throw fail('invalid', 'Pick a room or floor that exists.');
  }
  function saveChore(msg: Record<string, unknown>) {
    const input: ChoreInput = {
      category_id: String(msg.category_id ?? ''), where_kind: msg.where_kind as WhereKind, where_id: (msg.where_id as string | null) ?? null,
      name: String(msg.name ?? '').trim(), description: String(msg.description ?? ''), reset_days: msg.reset_days as number,
      show_before_days: (msg.show_before_days as number | undefined) ?? 0, snooze_days: (msg.snooze_days as number | undefined) ?? 0, fixed_schedule: !!msg.fixed_schedule,
    };
    const err = formError(input);
    if (err) throw fail('invalid', err);
    if (!categories.some((c) => c.id === input.category_id)) throw fail('invalid', 'Pick a category.');
    checkWhere(input.where_kind, input.where_id);
    who(msg);
    if (msg.person !== undefined) input.person = personOf(msg.person); // absent on an edit: the stored one stays
    // first_due: a new chore's first due day (the server ignores it on an edit)
    const fd = msg.first_due;
    if (msg.chore_id === undefined && fd !== undefined && fd !== null) {
      const e = fd === '' ? 'First due must be a date like 2026-10-02, within ten years of today.' : firstDueError(fd, todayKey); // the server refuses '' too
      if (e) throw fail('invalid', e);
    }
    if (msg.chore_id !== undefined) {
      const c = choreOf(String(msg.chore_id));
      Object.assign(c, input);
      log('edit', c.id);
      // next_due moves the open occurrence and clears its snooze (the server logs it as a restart)
      const nd = msg.next_due;
      if (nd !== undefined && nd !== null) {
        const e = nd === '' ? 'First due must be a date like 2026-10-02, within ten years of today.' : firstDueError(nd, todayKey);
        if (e) throw fail('invalid', e);
        const o = open.find((x) => x.chore_id === c.id);
        if (o && o.due !== nd) { const before = { ...o }; o.due = nd as string; o.snoozed_until = null; log('restart', c.id, () => { Object.assign(o, before); }); }
      }
      return c.id;
    }
    const c: Chore = { person: null, ...input, id: id('chore'), active: true, photo: null };
    chores.push(c);
    open.push({ id: id('occ'), chore_id: c.id, due: typeof fd === 'string' ? fd : addDays(todayKey, c.reset_days), state: 'open', snoozed_until: null, snooze_count: 0 });
    log('create', c.id);
    return c.id;
  }

  function report(days: number): ChoreReport {
    if (![30, 90, 365].includes(days)) throw fail('invalid', 'Pick 30 days, 90 days or 12 months.');
    const since = addDays(todayKey, -days);
    const inP = (d: string) => d >= since && d <= todayKey;
    const closed = hist.filter((h) => (h.state === 'done' || h.state === 'skipped') && inP(h.due));
    const done = closed.filter((h) => h.state === 'done');
    const onTime = done.filter((h) => h.closed_on <= h.due);
    const lates = done.filter((h) => h.closed_on > h.due).map((h) => daysBetween(h.due, h.closed_on));
    const od = open.filter((o) => o.due < todayKey && chores.some((c) => c.id === o.chore_id && c.active));
    const odP = od.filter((o) => inP(o.due));
    const items = [
      ...closed.map((h) => ({ kind: h.where_kind, wid: h.where_id, cat: h.category_id, ok: h.state === 'done' && h.closed_on <= h.due })),
      ...odP.map((o) => { const c = chores.find((x) => x.id === o.chore_id)!; return { kind: c.where_kind, wid: c.where_id, cat: c.category_id, ok: false }; }),
    ];
    const cells = new Map<string, { kind: WhereKind; wid: string | null; by: Record<string, ReportCell>; all: ReportCell }>();
    for (const it of items) {
      const k = `${it.kind}:${it.wid ?? ''}`;
      const g = cells.get(k) ?? { kind: it.kind, wid: it.wid, by: {}, all: { ok: 0, total: 0 } };
      const cc = (g.by[it.cat] ??= { ok: 0, total: 0 });
      cc.total++; g.all.total++;
      if (it.ok) { cc.ok++; g.all.ok++; }
      cells.set(k, g);
    }
    const snoozes = new Map<string, number>();
    for (const h of closed) snoozes.set(h.chore_id, (snoozes.get(h.chore_id) ?? 0) + h.snoozes);
    for (const o of open) snoozes.set(o.chore_id, (snoozes.get(o.chore_id) ?? 0) + o.snooze_count);
    const byWho = new Map<string, number>();
    for (const h of done) if (h.by) byWho.set(h.by, (byWho.get(h.by) ?? 0) + 1);
    const newest = (a: HistRec, b: HistRec) => (a.closed_on < b.closed_on ? 1 : a.closed_on > b.closed_on ? -1 : 0);
    return {
      days, since, today: todayKey, done: done.length, on_time: onTime.length, skipped: closed.length - done.length, overdue_now: od.length, overdue_in_period: odP.length,
      avg_late_days: lates.length ? Math.round((lates.reduce((a, b) => a + b, 0) / lates.length) * 10) / 10 : null,
      grid: [...cells.values()].map((g) => ({ where_kind: g.kind, where_id: g.wid, by_category: g.by, all: g.all })),
      overdue: od.map((o) => ({ chore_id: o.chore_id, days_late: daysBetween(o.due, todayKey) })).sort((a, b) => b.days_late - a.days_late),
      most_snoozed: [...snoozes.entries()].filter(([cid, n]) => n > 0 && chores.some((c) => c.id === cid && c.active)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([chore_id, count]) => ({ chore_id, count })),
      recent_skips: closed.filter((h) => h.state === 'skipped').sort(newest).slice(0, 4).map((h) => ({ chore_id: h.chore_id, closed_on: h.closed_on })),
      who: [...byWho.entries()].sort((a, b) => b[1] - a[1]).map(([by, n]) => ({ by, done: n })),
      history: hist.slice().sort(newest).slice(0, 12).map(strip),
    };
  }
  const strip = ({ snoozes: _s, ...h }: HistRec): HistoryItem => h;

  // ----- commands (section 4.2) -----
  async function command(msg: Record<string, unknown>): Promise<unknown> {
    await new Promise((r) => setTimeout(r, 60));
    if (down) throw new Error('Connection lost');
    switch (msg.type) {
      case 'house_chores/list': return snapshot();
      case 'house_chores/history': {
        const since = String(msg.since ?? ''), until = msg.until === undefined ? '9999-12-31' : String(msg.until);
        if (!ISO_RE.test(since) || !ISO_RE.test(until)) throw fail('invalid', 'Dates look like 2026-01-31.');
        const limit = Math.min(2000, Math.max(1, Number(msg.limit ?? 2000)));
        const items = hist.filter((h) => h.closed_on >= since && h.closed_on <= until && (msg.chore_id === undefined || h.chore_id === msg.chore_id));
        return { items: items.sort((a, b) => (a.closed_on < b.closed_on ? 1 : a.closed_on > b.closed_on ? -1 : 0)).slice(0, limit).map(strip) };
      }
      case 'house_chores/report': return report(Number(msg.days));
      case 'house_chores/act': { const action_id = act(msg); changed(); return { action_id: String(action_id), snapshot: snapshot() }; }
      case 'house_chores/undo': {
        const ev = events.find((e) => String(e.id) === String(msg.action_id));
        const newest = ev && [...events].reverse().find((e) => e.chore_id === ev.chore_id);
        if (!ev || !ev.undo || newest !== ev || Date.now() - ev.at > 120_000) throw fail('undo_expired', 'Too late to undo that.');
        ev.undo(); ev.undo = undefined;
        log('undo', ev.chore_id);
        changed();
        return { snapshot: snapshot() };
      }
      case 'house_chores/chore/save': { const cid = saveChore(msg); changed(); return { id: cid, snapshot: snapshot() }; }
      case 'house_chores/chore/archive': {
        const c = choreOf(String(msg.chore_id));
        who(msg);
        c.active = false;
        putPhoto(c, null); // an archived chore can't come back
        const i = open.findIndex((o) => o.chore_id === c.id);
        if (i >= 0) { const o = open[i]; o.state = 'replaced'; record(c, o, 'replaced', who(msg)); open.splice(i, 1); }
        log('archive', c.id);
        changed();
        return { snapshot: snapshot() };
      }
      case 'house_chores/photo':
      case 'house_chores/photo/save': {
        if (legacy) throw fail('unknown_command', 'Unknown command.');
        const c = choreOf(String(msg.chore_id));
        if (msg.type === 'house_chores/photo') {
          const data = photos.get(c.id);
          if (!data) throw fail('not_found', 'That chore has no photo.');
          return { photo: c.photo, data };
        }
        who(msg);
        const photo = putPhoto(c, photoOf(msg.data));
        log('photo', c.id);
        changed();
        return { photo, snapshot: snapshot() };
      }
      case 'house_chores/category/save': {
        const name = String(msg.name ?? '').trim();
        if (!name || name.length > 40) throw fail('invalid', 'The category name needs 1 to 40 characters.');
        if (!(ICON_KEYS as readonly string[]).includes(String(msg.icon))) throw fail('invalid', 'Pick one of the icons.');
        let cat = msg.category_id === undefined ? undefined : categories.find((c) => c.id === msg.category_id);
        if (msg.category_id !== undefined && !cat) throw fail('not_found', 'That category is gone.');
        if (!cat) {
          if (categories.length >= 20) throw fail('invalid', 'There can be at most 20 categories.');
          categories.push((cat = { id: id('cat'), name, icon: String(msg.icon), sort: Number(msg.sort ?? categories.length) }));
        } else Object.assign(cat, { name, icon: String(msg.icon), ...(msg.sort !== undefined ? { sort: Number(msg.sort) } : {}) });
        log('category', null);
        changed();
        return { id: cat.id, snapshot: snapshot() };
      }
      case 'house_chores/person/move': { // v0.41's command: `v40` is an integration from before it, as Home Assistant answers one
        if (mode === 'v40' || legacy) throw fail('unknown_command', 'Unknown command.');
        if (!user()?.is_admin) throw fail('unauthorized', 'Unauthorized');
        const from = String(msg.from_person), to = String(msg.to_person);
        if (!/^name:[a-z0-9-]{1,40}$/.test(from) || !/^person\.[a-z0-9_]{1,100}$/.test(to)) throw fail('invalid', 'Pick a person from the list.');
        let moved = 0, done = 0;
        for (const c of chores) if (c.person === from) { c.person = to; moved++; }
        for (const x of credited) if (x.person === from) { x.person = to; done++; }
        if (moved || done) { log('person', null); changed(); }
        return { chores: moved, done, snapshot: snapshot() };
      }
      case 'house_chores/settings/update': {
        if (!user()?.is_admin) throw fail('unauthorized', 'Unauthorized');
        if (msg.summary_enabled !== undefined) settings.summary_enabled = !!msg.summary_enabled;
        if (msg.summary_time !== undefined) {
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(msg.summary_time))) throw fail('invalid', 'The time looks like 08:00.');
          settings.summary_time = String(msg.summary_time);
        }
        changed();
        return { snapshot: snapshot() };
      }
      default: throw fail('invalid', 'Unknown chores command.');
    }
  }

  return {
    /** What hass.config.components holds: the integration is loaded unless ?chores=0. */
    components: mode === '0' ? ['light'] : ['light', 'house_chores'],
    /** Answers a `house_chores/*` callWS message (rejects with { code, message }-like errors). */
    callWS: command,
    /** `house_chores/subscribe`: the snapshot at once, then one after every change; offline drops 1.5 s in. Returns the unsubscribe. */
    subscribe(cb: (m: unknown) => void): () => Promise<void> {
      if (down) throw new Error('Connection lost');
      const push = (s: ChoresSnapshot) => cb(s);
      snapSubs.add(push);
      setTimeout(() => { if (snapSubs.has(push)) push(snapshot()); }, 30);
      let drop: ReturnType<typeof setTimeout> | undefined;
      if (mode === 'offline') drop = setTimeout(() => { down = true; cb({ error: 'Connection lost' }); }, 1500);
      return async () => { snapSubs.delete(push); clearTimeout(drop); };
    },
    assign,
    /** For tests: the current state without the round trip. */
    peek: snapshot,
  };
}
