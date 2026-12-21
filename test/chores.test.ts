import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OTHER_PLACE, agoText, allChoresGroups, avgLateText, band, bucketOf, cardLine, catchAllMap, choreVM, choreVMs, completion, daysBetween,
  defaultHouseArea, defaultSnoozeDays, everyText, extraCards, extraFloorTabs, formError, hiddenUntilText, historyCsv, historyOutcome,
  isVisible, makePlaceOf, nextDue, pctText, pickCategory, placeKey, placeName, resolveHouseArea, roomCategories, showFrom, snoozeError,
  snoozeUntil, sortVMs, stripText, whereFromValue, whereOptions, whereValue,
} from '../src/chores.ts';
import type { ChoreVM } from '../src/chores.ts';
import type { Chore, ChoreCategory, ChoresSnapshot, HistoryItem, Occurrence } from '../src/chores-types.ts';
import { choresAvailable, choresStale, plainError, staleLine, subscribeChores } from '../src/chores-api.ts';
import { choresMock } from '../src/dev/chores-mock.ts';
import type { Hass } from '../src/types.ts';

const TODAY = '2026-01-05'; // a Monday
const CATS: ChoreCategory[] = [
  { id: 'c', name: 'Cleaning', icon: 'broom', sort: 0 },
  { id: 'm', name: 'Maintenance', icon: 'wrench', sort: 1 },
  { id: 'y', name: 'Yard', icon: 'tree', sort: 2 },
];
const chore = (id: string, o: Partial<Chore> = {}): Chore => ({
  id, category_id: 'c', where_kind: 'area', where_id: 'kitchen', name: id, description: '', reset_days: 7, show_before_days: 0, snooze_days: 0,
  fixed_schedule: false, active: true, ...o,
});
const occ = (chore_id: string, due: string, snoozed_until: string | null = null): Occurrence => ({ id: 'o_' + chore_id, chore_id, due, state: 'open', snoozed_until, snooze_count: snoozed_until ? 1 : 0 });
function snap(list: Array<[Chore, string, string | null?]>): ChoresSnapshot {
  return {
    today: TODAY, categories: CATS, chores: list.map(([c]) => c), open: list.map(([c, d, s]) => occ(c.id, d, s ?? null)), rev: 1,
    settings: { summary_enabled: false, summary_time: '08:00', summary_targets: [] },
  };
}
const key = (c: Chore) => placeKey(c, null, {});
const vms = (list: Array<[Chore, string, string | null?]>, placeOf = key) => choreVMs(snap(list), placeOf);
const vm1 = (c: Chore, due: string, sn: string | null = null) => vms([[c, due, sn]])[0];

// ---------- dates ----------

test('daysBetween counts whole days on date strings, across DST in America/Vancouver', () => {
  assert.equal(daysBetween('2026-01-05', '2026-01-05'), 0);
  assert.equal(daysBetween('2026-01-05', '2026-01-12'), 7);
  assert.equal(daysBetween('2026-01-12', '2026-01-05'), -7);
  assert.equal(daysBetween('2025-12-31', '2026-01-01'), 1);
  assert.equal(daysBetween('2024-02-28', '2024-03-01'), 2); // leap year
  // Spring forward 2026-03-08 and fall back 2026-11-01 (Vancouver): the day is 23 h or 25 h long, still one day.
  assert.equal(daysBetween('2026-03-07', '2026-03-08'), 1);
  assert.equal(daysBetween('2026-03-08', '2026-03-09'), 1);
  assert.equal(daysBetween('2026-03-01', '2026-03-15'), 14);
  assert.equal(daysBetween('2026-10-31', '2026-11-01'), 1);
  assert.equal(daysBetween('2026-11-01', '2026-11-02'), 1);
  assert.equal(daysBetween('2026-10-25', '2026-11-08'), 14);
  assert.equal(daysBetween('2026-01-01', '2027-01-01'), 365);
});

test('the rules survive a DST change in the process time zone', () => {
  const was = process.env.TZ;
  try {
    for (const tz of ['America/Vancouver', 'Pacific/Auckland']) {
      process.env.TZ = tz;
      assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2, tz);
      assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2, tz);
      assert.equal(nextDue('2026-03-08', '2026-03-01', 7, false), '2026-03-15', tz);
      assert.equal(snoozeUntil('2026-11-01', '2026-10-30', 3), '2026-11-04', tz);
    }
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

test('words: dates, every, percent, late, ago', () => {
  assert.equal(hiddenUntilText('2026-01-09'), 'Hidden until Fri, Jan 9');
  assert.equal(everyText(1), 'every day');
  assert.equal(everyText(7), 'every 7 days');
  assert.equal(pctText(0, 0), '—');
  assert.equal(pctText(6, 7), '86%');
  assert.equal(avgLateText(null), '—');
  assert.equal(avgLateText(1), '1 day');
  assert.equal(avgLateText(1.54), '1.5 days');
  assert.equal(agoText(20_000), 'just now');
  assert.equal(agoText(3 * 60_000 + 5), '3 min ago');
  assert.equal(agoText(2 * 3_600_000), '2 h ago');
  assert.equal(agoText(3 * 86_400_000), '3 d ago');
});

// ---------- rules ----------

test('nextDue: from today, or from the old due date when fixed', () => {
  assert.equal(nextDue('2026-01-05', '2026-01-03', 7, false), '2026-01-12');
  assert.equal(nextDue('2026-01-05', '2026-01-03', 7, true), '2026-01-10'); // old due + reset
  assert.equal(nextDue('2026-01-05', '2025-12-01', 7, true), '2026-01-05'); // far overdue: catches up, lands today
  assert.equal(nextDue('2026-01-06', '2025-12-01', 7, true), '2026-01-12'); // stays on the old rhythm
  assert.equal(nextDue('2026-01-05', '2026-01-05', 7, true), '2026-01-12');
  assert.equal(nextDue('2026-01-05', '2026-01-20', 7, true), '2026-01-27'); // done early
});

test('snoozeUntil is max(due, today) + days; the due date is not touched', () => {
  assert.equal(snoozeUntil(TODAY, '2026-01-02', 3), '2026-01-08'); // overdue: counts from today
  assert.equal(snoozeUntil(TODAY, '2026-01-10', 3), '2026-01-13'); // not yet due: counts from due
  assert.equal(snoozeUntil(TODAY, TODAY, 1), '2026-01-06');
  const v = vm1(chore('a'), '2026-01-02');
  assert.equal(v.occ.due, '2026-01-02');
  assert.equal(defaultSnoozeDays({ snooze_days: 0 }), 1);
  assert.equal(defaultSnoozeDays({ snooze_days: 4 }), 4);
  assert.equal(snoozeError(1), null);
  assert.equal(snoozeError(365), null);
  assert.notEqual(snoozeError(0), null);
  assert.notEqual(snoozeError(366), null);
  assert.notEqual(snoozeError(1.5), null);
});

test('showFrom: the snooze end when snoozed, else due - show early', () => {
  assert.equal(showFrom('2026-01-11', 7, null), '2026-01-04');
  assert.equal(showFrom('2026-01-11', 7, '2026-01-08'), '2026-01-08');
});

// ---------- buckets and badges ----------

test('buckets and badges on the boundary days', () => {
  const c = chore('a');
  const at = (due: string, sn: string | null = null) => vm1(c, due, sn);
  assert.deepEqual([at('2026-01-04').bucket, at('2026-01-04').badge, at('2026-01-04').tone], ['overdue', '1 day overdue', 'alert']);
  assert.equal(at('2026-01-02').badge, '3 days overdue');
  assert.deepEqual([at(TODAY).bucket, at(TODAY).badge, at(TODAY).tone], ['today', 'Due today', 'today']);
  const tomorrow = vm1(chore('t', { show_before_days: 1 }), '2026-01-06');
  assert.deepEqual([tomorrow.bucket, tomorrow.badge, tomorrow.tone], ['soon', 'Due tomorrow', 'soon']);
  assert.equal(at('2026-01-06').bucket, 'later'); // show early 0: hidden until its day
  // show_before 0: a chore due in 2 days is hidden until its day
  assert.deepEqual([at('2026-01-07').bucket, at('2026-01-07').badge, at('2026-01-07').tone], ['later', 'Shows Wed, Jan 7, due Wed, Jan 7', 'muted']);
  // show_before 2: it shows the day it is 2 days away
  const early = chore('e', { show_before_days: 2 });
  assert.equal(vm1(early, '2026-01-07').bucket, 'soon');
  assert.equal(vm1(early, '2026-01-07').badge, 'Due in 2 days');
  assert.equal(vm1(early, '2026-01-08').bucket, 'later');
  assert.equal(vm1(early, '2026-01-08').badge, 'Shows Tue, Jan 6, due Thu, Jan 8');
  // snoozed: hidden until the snooze day, visible on it
  const sn = at('2026-01-02', '2026-01-06');
  assert.deepEqual([sn.bucket, sn.badge, sn.tone], ['snoozed', 'Snoozed until Tue, Jan 6', 'muted']);
  assert.equal(at('2026-01-02', TODAY).bucket, 'overdue'); // snooze ends today: back, still counted late
  assert.equal(at('2026-01-02', '2026-01-06').occ.due, '2026-01-02');
  assert.equal(bucketOf(TODAY, '2026-01-08', 6, null), 'soon'); // show_before = reset - 1
});

test('the two worked examples: Toilet 7/0/0 and Furnace filter 90/7/0', () => {
  const toilet = chore('toilet');
  const added = nextDue('2026-01-05', '2026-01-05', 7, false);
  assert.equal(added, '2026-01-12'); // added Monday, due next Monday
  assert.equal(bucketOf('2026-01-11', added, 0, null), 'later');
  assert.equal(bucketOf('2026-01-12', added, 0, null), 'today');
  const furnace = chore('f', { reset_days: 90, show_before_days: 7 });
  const due = '2026-04-05'; // 90 days after Jan 5
  assert.equal(daysBetween('2026-01-05', due), 90);
  assert.equal(bucketOf('2026-03-28', due, furnace.show_before_days, null), 'later'); // day 82
  assert.equal(bucketOf('2026-03-29', due, furnace.show_before_days, null), 'soon'); // day 83
  assert.equal(toilet.id, 'toilet');
});

test('within30, every and the category come along', () => {
  const v = vm1(chore('a', { reset_days: 1, category_id: 'm' }), '2026-02-04');
  assert.equal(v.within30, true);
  assert.equal(v.every, 'every day');
  assert.equal(v.cat?.name, 'Maintenance');
  assert.equal(vm1(chore('a'), '2026-02-05').within30, false);
  assert.equal(vm1(chore('a', { category_id: 'gone' }), TODAY).cat, undefined);
});

test('choreVM takes one occurrence; choreVMs skips what has no chore', () => {
  const s = snap([[chore('a'), TODAY]]);
  assert.equal(choreVM(s, s.open[0], key).badge, 'Due today');
  assert.throws(() => choreVM(s, occ('zzz', TODAY), key), /no longer/);
  s.open.push(occ('zzz', TODAY));
  assert.equal(choreVMs(s, key).length, 1);
});

test('sort: bucket, then due date, then name', () => {
  const list = vms([
    [chore('zeta'), '2026-01-08', null], [chore('beta'), TODAY], [chore('alpha'), TODAY], [chore('late'), '2026-01-01'],
    [chore('hid'), '2026-03-01'], [chore('snz'), '2026-01-01', '2026-01-09'], [chore('soon2', { show_before_days: 1 }), '2026-01-06'],
  ].map(([c, d, s]) => [c, d, s] as [Chore, string, string | null]).map((x) => (x[0].id === 'zeta' ? [{ ...x[0], show_before_days: 5 }, x[1], x[2]] : x) as [Chore, string, string | null]));
  assert.deepEqual(list.map((v) => v.chore.id), ['late', 'alpha', 'beta', 'soon2', 'zeta', 'snz', 'hid']);
  assert.equal(sortVMs(list[0], list[0]), 0);
  assert.equal(isVisible(list[0]), true);
  assert.equal(isVisible(list[5]), false);
});

// ---------- places ----------

test('placeKey: each where kind, with and without a catch-all and the house setting', () => {
  const area = chore('a');
  const floor = chore('f', { where_kind: 'floor', where_id: 'up' });
  const house = chore('h', { where_kind: 'house', where_id: null });
  assert.equal(placeKey(area, 'lounge', { up: 'up_general' }), 'area:kitchen');
  assert.equal(placeKey(floor, null, {}), 'floor:up');
  assert.equal(placeKey(floor, null, { down: 'down_general' }), 'floor:up');
  assert.equal(placeKey(floor, null, { up: 'up_general' }), 'area:up_general');
  assert.equal(placeKey(house, null, { up: 'up_general' }), 'house');
  assert.equal(placeKey(house, 'lounge', {}), 'area:lounge');
});

test('defaultHouseArea and resolveHouseArea', () => {
  const areas = [{ id: 'k', name: 'Kitchen' }, { id: 'w', name: 'Whole house' }, { id: 'e', name: ' everywhere ' }];
  assert.equal(defaultHouseArea(areas), 'e');
  assert.equal(defaultHouseArea([...areas, { id: 'g', name: 'GENERAL' }]), 'g');
  assert.equal(defaultHouseArea([{ id: 'k', name: 'Kitchen' }, { id: 'x', name: 'General store' }]), null);
  assert.equal(defaultHouseArea([]), null);
  assert.equal(resolveHouseArea(null, areas), 'e');
  assert.equal(resolveHouseArea(undefined, areas), 'e');
  assert.equal(resolveHouseArea('none', areas), null);
  assert.equal(resolveHouseArea('k', areas), 'k');
  assert.equal(resolveHouseArea('gone', areas), 'e'); // the stored room was deleted: back to the default
});

test('catchAllMap finds the room whose name ends in General', () => {
  const floors = [
    { id: 'down', name: 'Ground floor', areas: [{ id: 'k', name: 'Kitchen' }, { id: 'dg', name: 'Ground floor General' }] },
    { id: 'up', name: 'Top floor', areas: [{ id: 'b', name: 'Bedroom' }] },
  ];
  assert.deepEqual(catchAllMap(floors), { down: 'dg' });
});

test('makePlaceOf sends chores whose room or floor is gone to Other rooms', () => {
  const placeOf = makePlaceOf({ houseArea: 'lounge', catchAll: { up: 'upg' }, areaIds: new Set(['kitchen', 'lounge', 'upg']), floorIds: new Set(['up', 'down']) });
  assert.equal(placeOf(chore('a')), 'area:kitchen');
  assert.equal(placeOf(chore('a', { where_id: 'removed' })), OTHER_PLACE);
  assert.equal(placeOf(chore('f', { where_kind: 'floor', where_id: 'up' })), 'area:upg');
  assert.equal(placeOf(chore('f', { where_kind: 'floor', where_id: 'down' })), 'floor:down');
  assert.equal(placeOf(chore('f', { where_kind: 'floor', where_id: 'removed' })), OTHER_PLACE);
  assert.equal(placeOf(chore('h', { where_kind: 'house', where_id: null })), 'area:lounge');
  const gone = makePlaceOf({ houseArea: 'deleted', catchAll: {}, areaIds: new Set(['kitchen']), floorIds: new Set() });
  assert.equal(gone(chore('h', { where_kind: 'house', where_id: null })), 'house');
});

test('placeName', () => {
  const floors = [{ id: 'down', name: 'Ground floor', areas: [{ id: 'dg', name: 'Ground floor General' }] }];
  const areas = [{ id: 'k', name: 'Kitchen' }, { id: 'dg', name: 'Ground floor General' }];
  assert.equal(placeName('house', floors, areas), 'Whole house');
  assert.equal(placeName('floor:down', floors, areas), 'Ground floor');
  assert.equal(placeName('area:k', floors, areas), 'Kitchen');
  assert.equal(placeName('area:dg', floors, areas), 'Ground floor');
  assert.equal(placeName('area:nope', floors, areas), 'Other rooms');
  assert.equal(placeName(OTHER_PLACE, floors, areas), 'Other rooms');
});

test('whereOptions: Whole house, a divider, floors with rooms indented, loose rooms last', () => {
  const opts = whereOptions(
    [{ id: 'down', name: 'Ground floor', areas: [{ id: 'k', name: 'Kitchen' }, { id: 'l', name: 'Lounge' }] }, { id: 'up', name: 'Top floor', areas: [{ id: 'b', name: 'Bedroom' }] }],
    [{ id: 'shed', name: 'Shed' }],
  );
  assert.deepEqual(opts.map((o) => [o.value, o.label, o.indent, !!o.divider]), [
    ['house', 'Whole house', false, false], ['', '', false, true],
    ['floor:down', 'Ground floor', false, false], ['area:k', 'Kitchen', true, false], ['area:l', 'Lounge', true, false],
    ['floor:up', 'Top floor', false, false], ['area:b', 'Bedroom', true, false], ['area:shed', 'Shed', false, false],
  ]);
  assert.equal(whereOptions([], []).length, 2);
});

test('whereValue and whereFromValue round trip', () => {
  for (const c of [chore('a'), chore('f', { where_kind: 'floor', where_id: 'up' }), chore('h', { where_kind: 'house', where_id: null })]) {
    assert.deepEqual(whereFromValue(whereValue(c)), { where_kind: c.where_kind, where_id: c.where_id });
  }
  assert.deepEqual(whereFromValue('nonsense'), { where_kind: 'house', where_id: null });
  assert.deepEqual(whereFromValue(':x'), { where_kind: 'house', where_id: null });
});

test('extraCards: Whole floor first, chore-only rooms, Whole house last on the first tab', () => {
  const floor = { id: 'down', name: 'Ground floor', areas: [{ id: 'k', name: 'Kitchen' }, { id: 'a', name: 'Attic store' }, { id: 'g', name: 'Ground floor General' }] };
  const keys = ['house', 'floor:down', 'area:a', 'area:k', 'area:g', 'area:elsewhere'];
  const first = extraCards(floor, ['k'], keys, true);
  assert.deepEqual(first.map((c) => [c.key, c.name, c.sub, c.kind]), [
    ['floor:down', 'Whole floor', 'Ground floor', 'floor'],
    ['area:a', 'Attic store', 'Ground floor', 'area-only'],
    ['area:g', 'Ground floor', 'Ground floor', 'area-only'],
    ['house', 'Whole house', 'Not pinned to a room', 'house'],
  ]);
  assert.equal(first[1].area, 'a');
  assert.deepEqual(extraCards(floor, ['k', 'a', 'g'], keys, false).map((c) => c.key), ['floor:down']);
  assert.deepEqual(extraCards(floor, ['k', 'a', 'g'], [], true), []);
  assert.deepEqual(extraCards({ id: 'up', name: 'Top', areas: [] }, [], ['house'], false), []);
});

test('extraFloorTabs: a floor with chores but no tab gets one, in HA order', () => {
  const areaFloor = { k: 'down', b: 'up', s: 'cellar' };
  assert.deepEqual(extraFloorTabs(['cellar', 'down', 'up'], ['down'], ['area:b', 'floor:cellar', 'area:k'], areaFloor), ['cellar', 'up']);
  assert.deepEqual(extraFloorTabs(['cellar', 'down'], ['down'], ['area:s'], areaFloor), ['cellar']);
  assert.deepEqual(extraFloorTabs(['down'], ['down'], ['house', 'other', 'area:gone'], areaFloor), []);
});

// ---------- lists ----------

test('roomCategories and pickCategory', () => {
  const list = vms([[chore('a', { category_id: 'y' }), TODAY], [chore('b', { category_id: 'c' }), TODAY], [chore('c', { category_id: 'y' }), TODAY],
    [chore('d', { category_id: 'm', where_id: 'lounge' }), TODAY], [chore('e', { category_id: 'zz' }), TODAY]]);
  assert.deepEqual(roomCategories(list, 'area:kitchen'), ['c', 'y', 'zz']); // category order; unknown last
  assert.deepEqual(roomCategories(list, 'area:lounge'), ['m']);
  assert.deepEqual(roomCategories(list, 'area:nowhere'), []);
  assert.equal(pickCategory(['c', 'y'], 'y'), 'y');
  assert.equal(pickCategory(['c', 'y'], 'm'), 'all');
  assert.equal(pickCategory([], 'all'), 'all');
});

test('cardLine: none, one, many, only hidden', () => {
  const none = vms([[chore('a', { where_id: 'lounge' }), TODAY]]);
  assert.deepEqual(cardLine(none, 'area:kitchen'), { more: 0 });
  const one = vms([[chore('a'), '2026-01-04']]);
  assert.equal(cardLine(one, 'area:kitchen').top?.chore.id, 'a');
  assert.equal(cardLine(one, 'area:kitchen').more, 0);
  const many = vms([[chore('late'), '2026-01-01'], [chore('b'), TODAY], [chore('c', { show_before_days: 1 }), '2026-01-06', null], [chore('hidden'), '2026-02-01']]);
  const line = cardLine(many, 'area:kitchen');
  assert.equal(line.top?.chore.id, 'late');
  assert.equal(line.more, 2); // b and c; the hidden one is not counted
  assert.equal(line.next, undefined);
  const hidden = vms([[chore('x'), '2026-02-01'], [chore('y'), '2026-01-20'], [chore('z', { show_before_days: 0 }), '2026-01-09', '2026-01-10']]);
  assert.deepEqual(cardLine(hidden, 'area:kitchen'), { more: 0, next: 'next Fri, Jan 9' }); // the earliest due, snoozed or not
});

test('stripText', () => {
  const mk = (...dues: string[]) => vms(dues.map((d, i) => [chore('c' + i), d] as [Chore, string]));
  assert.equal(stripText([]), null);
  assert.equal(stripText(mk('2026-01-20')), null);
  assert.equal(stripText(mk('2026-01-01', '2026-01-02', '2026-01-03', TODAY, TODAY)), '3 chores overdue · 2 due today');
  assert.equal(stripText(mk('2026-01-01')), '1 chore overdue');
  assert.equal(stripText(mk(TODAY, TODAY)), '2 chores due today');
  assert.equal(stripText(mk('2026-01-01', TODAY)), '1 chore overdue · 1 due today');
});

test('allChoresGroups: filters and group order', () => {
  const list = vms([
    [chore('over', { category_id: 'c' }), '2026-01-01'],
    [chore('today', { category_id: 'm', where_id: 'lounge' }), TODAY],
    [chore('soon', { category_id: 'c', where_kind: 'floor', where_id: 'up', show_before_days: 1 }), '2026-01-06'],
    [chore('snz'), '2026-01-02', '2026-01-09'],
    [chore('near'), '2026-01-20'], [chore('far'), '2026-06-01'],
  ]);
  const f = { cat: 'all', place: 'any', snoozed: false, next30: false };
  assert.deepEqual(allChoresGroups(list, f).map((g) => [g.bucket, g.title, g.rows.map((r) => r.chore.id)]), [
    ['overdue', 'Overdue', ['over']], ['today', 'Due today', ['today']], ['soon', 'Coming up', ['soon']],
  ]);
  assert.deepEqual(allChoresGroups(list, { ...f, snoozed: true, next30: true }).map((g) => [g.title, g.rows.map((r) => r.chore.id)]).slice(3), [['Snoozed', ['snz']], ['Next 30 days', ['near']]]);
  assert.deepEqual(allChoresGroups(list, { ...f, cat: 'm' }).map((g) => g.rows[0].chore.id), ['today']);
  assert.deepEqual(allChoresGroups(list, { ...f, place: 'area:lounge' }).map((g) => g.rows[0].chore.id), ['today']);
  assert.deepEqual(allChoresGroups(list, { ...f, place: 'floor:up' }).map((g) => g.rows[0].chore.id), ['soon']);
  assert.deepEqual(allChoresGroups(list, { ...f, cat: 'y' }), []);
});

// ---------- form, band, report words ----------

test('formError: the 4.5 limits, first problem in plain words', () => {
  const ok = { category_id: 'c', where_kind: 'area' as const, where_id: 'k', name: 'Toilet', description: '', reset_days: 7, show_before_days: 0, snooze_days: 0, fixed_schedule: false };
  assert.equal(formError(ok), null);
  assert.equal(formError({ ...ok, name: '   ' }), 'Give the chore a name.');
  assert.equal(formError({ ...ok, name: 'x'.repeat(100) }), null);
  assert.match(formError({ ...ok, name: 'x'.repeat(101) })!, /name is too long/);
  assert.equal(formError({ ...ok, description: 'x'.repeat(500) }), null);
  assert.match(formError({ ...ok, description: 'x'.repeat(501) })!, /description is too long/);
  assert.equal(formError({ ...ok, category_id: '' }), 'Pick a category.');
  assert.equal(formError({ ...ok, where_id: null }), 'Pick where it happens.');
  assert.equal(formError({ ...ok, where_kind: 'floor', where_id: '' }), 'Pick where it happens.');
  assert.equal(formError({ ...ok, where_kind: 'house', where_id: null }), null);
  assert.match(formError({ ...ok, where_kind: 'house', where_id: 'k' })!, /no room/);
  assert.match(formError({ ...ok, reset_days: 0 })!, /1 to 3650/);
  assert.equal(formError({ ...ok, reset_days: 3650, show_before_days: 3649 }), null);
  assert.match(formError({ ...ok, reset_days: 3651 })!, /1 to 3650/);
  assert.match(formError({ ...ok, reset_days: 1.5 })!, /whole number/);
  assert.match(formError({ ...ok, reset_days: NaN })!, /whole number/);
  assert.equal(formError({ ...ok, reset_days: 7, show_before_days: 6 }), null); // reset - 1
  assert.match(formError({ ...ok, reset_days: 7, show_before_days: 7 })!, /0 to 6/);
  assert.match(formError({ ...ok, show_before_days: -1 })!, /0 to 6/);
  assert.match(formError({ ...ok, reset_days: 1, show_before_days: 1 })!, /0 days/);
  assert.equal(formError({ ...ok, snooze_days: 365 }), null);
  assert.match(formError({ ...ok, snooze_days: 366 })!, /365/);
  assert.match(formError({ ...ok, snooze_days: -1 })!, /365/);
  assert.equal(formError({}), 'Give the chore a name.');
});

test('band edges', () => {
  assert.equal(band(0, 0), 'none');
  assert.equal(band(85, 100), 'hi');
  assert.equal(band(84, 100), 'mid');
  assert.equal(band(17, 20), 'hi');
  assert.equal(band(60, 100), 'mid');
  assert.equal(band(59, 100), 'lo');
  assert.equal(band(0, 3), 'lo');
  assert.equal(band(1, 1), 'hi');
});

test('completion and history outcome words', () => {
  assert.equal(completion({ done: 0, skipped: 0, overdue_in_period: 0 }), null);
  assert.equal(completion({ done: 7, skipped: 2, overdue_in_period: 1 }), 70);
  const h = (state: HistoryItem['state'], due: string, closed_on: string) => ({ state, due, closed_on });
  assert.deepEqual(historyOutcome(h('done', '2026-01-05', '2026-01-05')), { text: 'Done on time', tone: 'hi' });
  assert.deepEqual(historyOutcome(h('done', '2026-01-05', '2026-01-03')), { text: 'Done on time', tone: 'hi' });
  assert.deepEqual(historyOutcome(h('done', '2026-01-05', '2026-01-06')), { text: 'Done 1 day late', tone: 'mid' });
  assert.deepEqual(historyOutcome(h('done', '2026-01-05', '2026-01-09')), { text: 'Done 4 days late', tone: 'mid' });
  assert.deepEqual(historyOutcome(h('skipped', '2026-01-05', '2026-01-05')), { text: 'Skipped', tone: 'lo' });
  assert.deepEqual(historyOutcome(h('restart', '2026-01-05', '2026-01-05')), { text: 'Restarted (not counted)', tone: 'none' });
  assert.deepEqual(historyOutcome(h('replaced', '2026-01-05', '2026-01-05')), { text: 'Archived', tone: 'none' });
});

test('historyCsv quotes cells and defuses formulas', () => {
  const item = (o: Partial<HistoryItem>): HistoryItem => ({ occurrence_id: 'o', chore_id: 'c', chore_name: 'Toilet', category_id: 'c', where_kind: 'house', where_id: null,
    due: '2026-01-05', closed_on: '2026-01-06', state: 'done', by: 'Robin', snooze_count: 0, ...o });
  const csv = historyCsv([item({}), item({ chore_name: '=SUM(A1)', by: null }), item({ chore_name: 'Wipe, "dry"' })], { category: () => 'Cleaning', place: () => 'Kitchen' });
  assert.deepEqual(csv.split('\r\n'), [
    'Date,Chore,Place,Category,Outcome,Done by',
    '2026-01-06,Toilet,Kitchen,Cleaning,Done 1 day late,Robin',
    "2026-01-06,'=SUM(A1),Kitchen,Cleaning,Done 1 day late,",
    '2026-01-06,"Wipe, ""dry""",Kitchen,Cleaning,Done 1 day late,Robin',
    '',
  ]);
});

// ---------- api ----------

const hassWith = (components?: string[]) => ({ config: { time_zone: 'UTC', unit_system: { temperature: 'C' }, components } }) as unknown as Hass;

test('choresAvailable needs the house_chores component', () => {
  assert.equal(choresAvailable(hassWith(['light', 'house_chores'])), true);
  assert.equal(choresAvailable(hassWith(['light'])), false);
  assert.equal(choresAvailable(hassWith()), false);
});

test('choresStale: socket down, never loaded, older than 2 minutes', () => {
  const now = 1_000_000_000;
  assert.equal(choresStale(now - 1000, now, true), false);
  assert.equal(choresStale(now - 120_000, now, true), false);
  assert.equal(choresStale(now - 120_001, now, true), true);
  assert.equal(choresStale(now - 1000, now, false), true);
  assert.equal(choresStale(0, now, true), true);
  assert.equal(staleLine(now - 3 * 60_000, now), "Can't reach Home Assistant · last checked 3 min ago");
  assert.equal(staleLine(0, now), "Can't reach Home Assistant · not checked yet");
});

test('plainError turns server codes into plain words', () => {
  assert.equal(plainError({ code: 'undo_expired', message: 'x' }).message, 'Too late to undo that.');
  assert.equal(plainError({ code: 'invalid', message: 'Give the chore a name.' }).message, 'Give the chore a name.');
  assert.match(plainError({ code: 'storage', message: 'sqlite3.OperationalError: disk I/O' }).message, /Couldn't reach/);
  assert.match(plainError(new Error('Connection lost')).message, /Couldn't reach/);
  assert.match(plainError(undefined).message, /Couldn't reach/);
  assert.match(plainError({ code: 'unauthorized', message: 'Unauthorized' }).message, /admin/);
});

test('subscribeChores passes snapshots, reports a dropped socket and a failed subscribe', async () => {
  const got: ChoresSnapshot[] = [];
  const errs: string[] = [];
  let cb: (m: unknown) => void = () => {};
  let offs = 0;
  const h = { connection: { subscribeMessage: async (f: (m: unknown) => void) => { cb = f; return async () => { offs++; }; } } } as unknown as Hass;
  const off = await subscribeChores(h, (s) => got.push(s), (m) => errs.push(m));
  cb(snap([[chore('a'), TODAY]]));
  cb({ nonsense: true });
  cb({ error: 'Connection lost' });
  assert.equal(got.length, 1);
  assert.equal(errs.length, 1);
  off();
  assert.equal(offs, 1);
  const bad = { connection: { subscribeMessage: async () => { throw { code: 'unknown_command', message: 'Unknown command.' }; } } } as unknown as Hass;
  const off2 = await subscribeChores(bad, () => {}, (m) => errs.push(m));
  assert.equal(errs.length, 2);
  off2();
});

// ---------- the mock (the same rules as the server, in memory) ----------

const AREAS = { kitchen: { area_id: 'kitchen', name: 'Kitchen', floor_id: 'down' }, bathroom: { area_id: 'bathroom', name: 'Bathroom', floor_id: 'up' } };
const FLOORS = { down: { floor_id: 'down', name: 'Ground floor', level: 0 }, up: { floor_id: 'up', name: 'Top floor', level: 1 } };
const ADMIN = { id: 'u', name: 'Admin', is_admin: true };
const mock = (mode: string, user = ADMIN) => choresMock(mode, new Date('2026-01-05T12:00:00Z'), 'Etc/GMT', AREAS, FLOORS, () => user);
const ws = (m: ReturnType<typeof mock>, msg: Record<string, unknown>) => m.callWS(msg) as Promise<any>;

test('mock: the sample has every bucket and every where kind; empty has none; many has 80', () => {
  const s = mock('1').peek();
  const list = choreVMs(s, makePlaceOf({ houseArea: null, catchAll: {}, areaIds: new Set(Object.keys(AREAS)), floorIds: new Set(Object.keys(FLOORS)) }));
  assert.ok(s.chores.length >= 18 && s.chores.length <= 22);
  assert.deepEqual([...new Set(list.map((v) => v.bucket))].sort(), ['later', 'overdue', 'snoozed', 'soon', 'today']);
  assert.deepEqual([...new Set(s.chores.map((c) => c.where_kind))].sort(), ['area', 'floor', 'house']);
  assert.ok(list.some((v) => v.place === OTHER_PLACE));
  assert.equal(s.today, '2026-01-05');
  assert.equal(mock('empty').peek().chores.length, 0);
  assert.equal(mock('many').peek().chores.length, 81); // 80 and the one in a removed room
  assert.deepEqual(mock('0').components.includes('house_chores'), false);
  assert.equal(s.open.length, s.chores.length);
});

test('mock: done, skip, snooze, restart follow the section 2 rules; undo reverses them', async () => {
  const m = mock('1');
  const find = (name: string) => { const s = m.peek(); const c = s.chores.find((x) => x.name === name)!; return { c, o: s.open.find((x) => x.chore_id === c.id)! }; };
  const { c, o } = find('Toilet'); // 7 days, due 2026-01-03 (overdue)
  let r = await ws(m, { type: 'house_chores/act', occurrence_id: o.id, action: 'done' });
  assert.equal(find('Toilet').o.due, '2026-01-12');
  assert.equal(r.snapshot.open.length, m.peek().open.length);
  let h = await ws(m, { type: 'house_chores/history', since: '2026-01-05', chore_id: c.id });
  assert.deepEqual(h.items.map((i: HistoryItem) => [i.state, i.by]), [['done', 'Admin']]);
  await ws(m, { type: 'house_chores/undo', action_id: r.action_id });
  assert.equal(find('Toilet').o.due, '2026-01-03');
  assert.equal(find('Toilet').o.id, o.id);
  h = await ws(m, { type: 'house_chores/history', since: '2026-01-05', chore_id: c.id });
  assert.equal(h.items.length, 0);
  // undo twice, or after a later action, is too late
  await assert.rejects(ws(m, { type: 'house_chores/undo', action_id: r.action_id }), { code: 'undo_expired' });
  r = await ws(m, { type: 'house_chores/act', occurrence_id: o.id, action: 'skip', by: 'Sam' });
  assert.equal(find('Toilet').o.due, '2026-01-12'); // today + reset
  h = await ws(m, { type: 'house_chores/history', since: '2026-01-05', chore_id: c.id });
  assert.deepEqual(h.items.map((i: HistoryItem) => [i.state, i.by]), [['skipped', 'Sam']]);
  const next = find('Toilet').o;
  const r2 = await ws(m, { type: 'house_chores/act', occurrence_id: next.id, action: 'snooze', days: 3 });
  assert.equal(find('Toilet').o.snoozed_until, '2026-01-15'); // max(due, today) + 3
  assert.equal(find('Toilet').o.snooze_count, 1);
  await assert.rejects(ws(m, { type: 'house_chores/undo', action_id: r.action_id }), { code: 'undo_expired' }); // a later action exists
  await ws(m, { type: 'house_chores/act', occurrence_id: next.id, action: 'restart' });
  assert.equal(find('Toilet').o.snoozed_until, null);
  assert.equal(find('Toilet').o.due, '2026-01-12');
  h = await ws(m, { type: 'house_chores/history', since: '2026-01-05', chore_id: c.id });
  assert.ok(h.items.some((i: HistoryItem) => i.state === 'restart'));
  await assert.rejects(ws(m, { type: 'house_chores/undo', action_id: r2.action_id }), { code: 'undo_expired' });
  await assert.rejects(ws(m, { type: 'house_chores/act', occurrence_id: next.id, action: 'snooze', days: 0 }), { code: 'invalid' });
  await assert.rejects(ws(m, { type: 'house_chores/act', occurrence_id: 'nope', action: 'done' }), { code: 'not_open' });
});

test('mock: a fixed-schedule chore counts from the old due date', async () => {
  const m = mock('1');
  const s = m.peek();
  const c = s.chores.find((x) => x.fixed_schedule)!;
  const o = s.open.find((x) => x.chore_id === c.id)!;
  await ws(m, { type: 'house_chores/act', occurrence_id: o.id, action: 'done' });
  assert.equal(m.peek().open.find((x) => x.chore_id === c.id)!.due, nextDue('2026-01-05', o.due, c.reset_days, true));
});

test('mock: save, validation, archive, categories, settings, report', async () => {
  const m = mock('empty');
  const input = { category_id: 'cat_cleaning', where_kind: 'area', where_id: 'kitchen', name: 'Wipe bench', description: '', reset_days: 7, show_before_days: 1, snooze_days: 0, fixed_schedule: false };
  await assert.rejects(ws(m, { type: 'house_chores/chore/save', ...input, name: ' ' }), { code: 'invalid' });
  await assert.rejects(ws(m, { type: 'house_chores/chore/save', ...input, where_id: 'removed' }), { code: 'invalid' });
  await assert.rejects(ws(m, { type: 'house_chores/chore/save', ...input, where_kind: 'house' }), { code: 'invalid' });
  const saved = await ws(m, { type: 'house_chores/chore/save', ...input });
  assert.equal(saved.snapshot.open[0].due, '2026-01-12'); // today + every
  const edit = await ws(m, { type: 'house_chores/chore/save', ...input, chore_id: saved.id, name: 'Wipe the bench', reset_days: 14 });
  assert.equal(edit.snapshot.chores[0].name, 'Wipe the bench');
  assert.equal(edit.snapshot.open[0].due, '2026-01-12'); // an edit leaves the open one's date alone
  await ws(m, { type: 'house_chores/act', occurrence_id: edit.snapshot.open[0].id, action: 'done' });
  const rep = await ws(m, { type: 'house_chores/report', days: 30 });
  assert.equal(rep.done, 0); // the chore was due in the future, so not in the period
  await ws(m, { type: 'house_chores/chore/archive', chore_id: saved.id });
  assert.equal(m.peek().chores.length, 0);
  assert.equal(m.peek().open.length, 0);
  const cat = await ws(m, { type: 'house_chores/category/save', name: 'Pets', icon: 'paw' });
  assert.equal(cat.snapshot.categories.length, 4);
  await assert.rejects(ws(m, { type: 'house_chores/category/save', name: 'x', icon: 'rocket' }), { code: 'invalid' });
  const set = await ws(m, { type: 'house_chores/settings/update', summary_enabled: true, summary_time: '07:30' });
  assert.deepEqual([set.snapshot.settings.summary_enabled, set.snapshot.settings.summary_time], [true, '07:30']);
  await assert.rejects(ws(mock('1', { id: 'k', name: 'Kiosk', is_admin: false }), { type: 'house_chores/settings/update', summary_enabled: true }), { code: 'unauthorized' });
});

test('mock: the report adds up', async () => {
  const m = mock('1');
  const r = await ws(m, { type: 'house_chores/report', days: 90 });
  assert.equal(r.days, 90);
  assert.equal(r.since, '2025-10-07');
  assert.ok(r.done > 0 && r.on_time <= r.done);
  assert.ok(r.overdue_now >= r.overdue_in_period);
  assert.ok(r.history.length === 12 && r.most_snoozed.length <= 4 && r.recent_skips.length <= 4);
  assert.equal(r.grid.reduce((a: number, g: any) => a + g.all.total, 0), r.done + r.skipped + r.overdue_in_period);
  assert.equal(r.who.reduce((a: number, w: any) => a + w.done, 0), r.done);
  const sorted = r.history.map((x: HistoryItem) => x.closed_on);
  assert.deepEqual(sorted, [...sorted].sort().reverse());
  const all = await ws(m, { type: 'house_chores/history', since: '2025-01-01', limit: 50 });
  assert.equal(all.items.length, 50);
  await assert.rejects(ws(m, { type: 'house_chores/report', days: 7 }), { code: 'invalid' });
});

test('mock: subscribe sends the snapshot at once and again after a change; offline drops the socket', async () => {
  const m = mock('1');
  const got: unknown[] = [];
  const off = m.subscribe((x) => got.push(x));
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(got.length, 1);
  const s = m.peek();
  await ws(m, { type: 'house_chores/act', occurrence_id: s.open[0].id, action: 'snooze', days: 2 });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(got.length, 2);
  assert.ok((got[1] as ChoresSnapshot).rev > (got[0] as ChoresSnapshot).rev);
  await off();
  const o = mock('offline');
  const seen: unknown[] = [];
  const off2 = o.subscribe((x) => seen.push(x));
  await new Promise((r) => setTimeout(r, 1700));
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[1], { error: 'Connection lost' });
  await assert.rejects(ws(o, { type: 'house_chores/list' }), /Connection lost/);
  await off2();
});
