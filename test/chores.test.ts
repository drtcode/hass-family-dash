import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OTHER_PLACE, agoText, allChoresGroups, avgLateText, band, bucketOf, cardLine, catchAllMap, choreVM, choreVMs, completion, daysBetween,
  defaultHouseArea, defaultSnoozeDays, everyText, extraCards, extraFloorTabs, formError, hiddenUntilText, historyCsv, historyOutcome,
  isVisible, makePlaceOf, nextDue, pctText, pickCategory, placeKey, placeName, resolveHouseArea, roomCategories, showFrom, snoozeError,
  snoozeUntil, sortVMs, stripText, whereFromValue, whereOptions, whereValue,
  SOMEONE_ELSE, askPeople, asksWho, doneCredit, hasPeople, mayTick, personName, streakLines,
  buildExport, exportFileName, exportText, firstDueError, firstDueText, IMPORT_MAX_JSON, importedText, stoppedText, twoLetters, whoFilter, leftOutText, parseImport, isOlderAnswer, planImport, pollKind, previewText, rowChanged, rowDraft, rowDueError, rowInput, rowNextDue,
} from '../src/chores.ts';
import type { ChorePerson, ChoreVM } from '../src/chores.ts';
import type { Chore, ChoreCategory, ChoresSnapshot, HistoryItem, Occurrence } from '../src/chores-types.ts';
import { act, choresAvailable, choresStale, listChores, plainError, saveChore, socketUp, staleLine, subscribeChores } from '../src/chores-api.ts';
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

test('daysBetween counts whole days on date strings, across DST in America/Chicago', () => {
  assert.equal(daysBetween('2026-01-05', '2026-01-05'), 0);
  assert.equal(daysBetween('2026-01-05', '2026-01-12'), 7);
  assert.equal(daysBetween('2026-01-12', '2026-01-05'), -7);
  assert.equal(daysBetween('2025-12-31', '2026-01-01'), 1);
  assert.equal(daysBetween('2024-02-28', '2024-03-01'), 2); // leap year
  // Spring forward 2026-03-08 and fall back 2026-11-01 (Chicago): the day is 23 h or 25 h long, still one day.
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
    for (const tz of ['America/Chicago', 'Pacific/Auckland']) {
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

test('allChoresGroups: by person, their own and not the ones for anyone; for anyone; together with a category', () => {
  const list = vms([
    [chore('a', { person: 'name:kai', category_id: 'c' }), TODAY], [chore('b', { person: 'name:kai', category_id: 'm' }), TODAY],
    [chore('c', { person: 'name:noor', category_id: 'c' }), TODAY], [chore('d', { person: null, category_id: 'c' }), TODAY], [chore('e', { category_id: 'm' }), TODAY],
  ]);
  const ids = (who?: string, cat = 'all') => allChoresGroups(list, { cat, place: 'any', snoozed: false, next30: false, who }).flatMap((g) => g.rows.map((r) => r.chore.id));
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e'], 'left out');
  assert.deepEqual(ids('all'), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(ids('name:kai'), ['a', 'b']);
  assert.deepEqual(ids('none'), ['d', 'e']);
  assert.deepEqual(ids('name:kai', 'c'), ['a']);
  assert.deepEqual(ids('name:gone'), []);
});

test('whoFilter: starts on me when known, else everyone; a pick holds; someone no longer listed is everyone', () => {
  const people = ['person.robin', 'name:kai'];
  assert.equal(whoFilter(null, 'name:kai', people), 'name:kai', 'signed in: my own');
  assert.equal(whoFilter(null, null, people), 'all', 'the wall tablet with nobody in');
  assert.equal(whoFilter(null, 'person.gone', people), 'all', 'me, but not on the list');
  assert.equal(whoFilter('all', 'name:kai', people), 'all', 'Everyone picked while signed in');
  assert.equal(whoFilter('none', 'name:kai', people), 'none');
  assert.equal(whoFilter('person.robin', 'name:kai', people), 'person.robin');
  assert.equal(whoFilter('person.gone', 'name:kai', people), 'all');
});

test('twoLetters: the first letters of two words, else the first two letters of one, in capitals', () => {
  for (const [name, letters] of [
    ['Sun Room', 'SR'], ['Studio', 'ST'], ['Upper back deck', 'UB'], ['Kid\u2019s nook', 'KN'], ['Kid\'s', 'KI'], ['Wash-up area', 'WU'], ['Étage', 'ÉT'],
    ['E\u0301tage', 'ÉT'], ['Q', 'Q'], ['Room 2', 'R2'], ['Łukasz', 'ŁU'], ['  Sun   Room  ', 'SR'], ['', ''], [' - ', ''], ['𝒜bc', '𝒜B'],
  ]) assert.equal(twoLetters(name), letters, name);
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
  assert.equal(staleLine(now - 3 * 60_000, now, true), 'Last checked 3 min ago.', 'cut: the line on top says why');
  assert.equal(staleLine(0, now, true), 'Not checked yet.');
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

// ---------- v0.31.1: the poll keeps "fresh" true while the list is quiet ----------

test('pollKind: a changed answer is applied; the same one, or an older one of the same run that lost a race, only refreshes the time', () => {
  const held = { rev: 5, today: TODAY, boot: 'a' };
  assert.equal(pollKind(null, held), 'apply');
  assert.equal(pollKind(held, { rev: 6, today: TODAY, boot: 'a' }), 'apply');
  assert.equal(pollKind(held, { rev: 5, today: TODAY, boot: 'a' }), 'touch');
  assert.equal(pollKind(held, { rev: 4, today: TODAY, boot: 'a' }), 'touch');
  assert.equal(pollKind(held, { rev: 5, today: '2026-01-06', boot: 'a' }), 'apply'); // midnight moves "today" without a change
});

test('a restart of the integration (new boot, rev back at 1) replaces the held list: it is never shown as fresh (HA4)', () => {
  const held = { rev: 40, today: TODAY, boot: 'a' };
  const after = { rev: 1, today: TODAY, boot: 'b' };
  assert.equal(pollKind(held, after), 'apply');
  assert.equal(isOlderAnswer(held, after), false);
  assert.equal(isOlderAnswer(held, { rev: 39, today: TODAY, boot: 'a' }), true);
  // the integration without a boot id (0.31.0): a lower rev is taken as the newer list, so nothing stays frozen
  assert.equal(pollKind({ rev: 40, today: TODAY }, { rev: 1, today: TODAY }), 'apply');
  assert.equal(isOlderAnswer({ rev: 40, today: TODAY }, { rev: 1, today: TODAY }), false);
  assert.equal(isOlderAnswer(null, after), false);
});

test('staleness after a quiet 10 minutes: a poll every 30 s keeps the snapshot fresh; without one it turns stale after 2 minutes', () => {
  const t0 = 1_000_000_000;
  let at = t0; // the last good answer
  for (let t = t0; t <= t0 + 600_000; t += 30_000) { at = t; assert.equal(choresStale(at, t + 1000, true), false); }
  assert.equal(choresStale(t0, t0 + 120_001, true), true); // the v0.31.0 bug: no answer, no push
  assert.equal(choresStale(at, t0 + 600_000 + 119_000, true), false);
  assert.equal(choresStale(at, t0 + 600_000 + 30_000, false), true); // socket down: stale at once
});

test('socketUp reads hass.connected; a harness without it counts as up', () => {
  assert.equal(socketUp({} as unknown as Hass), true);
  assert.equal(socketUp({ connected: true } as unknown as Hass), true);
  assert.equal(socketUp({ connected: false } as unknown as Hass), false);
});

test('listChores returns a snapshot and refuses anything else; a failure is plain words', async () => {
  const good = snap([[chore('a'), TODAY]]);
  assert.equal(await listChores({ callWS: async () => good } as unknown as Hass), good);
  await assert.rejects(listChores({ callWS: async () => ({ nope: 1 }) } as unknown as Hass), /Couldn't reach/);
  await assert.rejects(listChores({ callWS: async () => { throw new Error('closed'); } } as unknown as Hass), /Couldn't reach/);
});

// ---------- v0.31.1: First due on ----------

test('firstDueError: a day within 3650 days either side; past is fine; anything else in plain words', () => {
  assert.equal(firstDueError('2026-01-05', TODAY), null);
  assert.equal(firstDueError('2025-10-02', TODAY), null); // the filter changed on Oct 2: it starts overdue
  assert.equal(firstDueError('2036-01-03', TODAY), null); // 3650 days
  assert.match(firstDueError('2036-01-04', TODAY)!, /within 10 years/);
  assert.match(firstDueError('2016-01-05', TODAY)!, /within 10 years/);
  assert.equal(firstDueError('', TODAY), null); // empty: the server starts it at today + every
  for (const bad of ['2026-1-5', '2026-02-30', 'tomorrow', '2026-13-01', null, undefined, 20260105]) assert.match(firstDueError(bad, TODAY)!, /Pick the day/, String(bad));
});

test('firstDueText names the day and how far away it is', () => {
  assert.equal(firstDueText('2026-01-05', TODAY), 'First due Mon, Jan 5 (today).');
  assert.equal(firstDueText('2026-01-02', TODAY), 'First due Fri, Jan 2 (3 days ago).');
  assert.equal(firstDueText('2026-01-06', TODAY), 'First due Tue, Jan 6 (in 1 day).');
  assert.equal(firstDueText('', TODAY), '');
});

test('saveChore sends first_due for a new chore only', async () => {
  const sent: Record<string, unknown>[] = [];
  const h = { callWS: async (m: Record<string, unknown>) => { sent.push(m); return { id: 'x', snapshot: snap([]) }; } } as unknown as Hass;
  const input = { category_id: 'c', where_kind: 'house', where_id: null, name: 'A', description: '', reset_days: 7, show_before_days: 0, snooze_days: 0, fixed_schedule: false } as const;
  await saveChore(h, input, { first_due: '2026-01-02' });
  await saveChore(h, input, { id: 'chore_1', first_due: '2026-01-02' });
  await saveChore(h, input);
  assert.equal(sent[0].first_due, '2026-01-02');
  assert.equal('first_due' in sent[1], false);
  assert.equal(sent[1].chore_id, 'chore_1');
  assert.equal('first_due' in sent[2], false);
});

test('mock: first_due sets a new chore\'s first due day (past, today, future); too far or not a day is refused; an edit ignores it', async () => {
  const m = mock('empty');
  const base = { type: 'house_chores/chore/save', category_id: 'cat_cleaning', where_kind: 'house', where_id: null, name: 'Filter', description: '', reset_days: 182, show_before_days: 0, snooze_days: 0, fixed_schedule: false };
  const dueOf = (r: { id: string; snapshot: ChoresSnapshot }) => r.snapshot.open.find((o) => o.chore_id === r.id)!.due;
  assert.equal(dueOf(await ws(m, { ...base })), '2026-07-06'); // no first_due: today + every
  const past = await ws(m, { ...base, name: 'Past', first_due: '2025-10-02' });
  assert.equal(dueOf(past), '2025-10-02');
  assert.equal(dueOf(await ws(m, { ...base, name: 'Today', first_due: TODAY })), TODAY);
  assert.equal(dueOf(await ws(m, { ...base, name: 'Later', first_due: '2026-02-01' })), '2026-02-01');
  await assert.rejects(ws(m, { ...base, name: 'Far', first_due: '2040-01-01' }), { code: 'invalid' });
  await assert.rejects(ws(m, { ...base, name: 'Bad', first_due: '5 Jan' }), { code: 'invalid' });
  const edit = await ws(m, { ...base, chore_id: past.id, name: 'Past', first_due: '2026-03-03' });
  assert.equal(dueOf(edit), '2025-10-02'); // ignored on an edit
});

// ---------- v0.31.1: Manage chores rows in place ----------

test('a Manage row: unchanged until a cell differs; rowInput keeps the other fields', () => {
  const c = chore('a', { name: 'Toilet', description: 'Inside and out', where_kind: 'floor', where_id: 'up', fixed_schedule: true, reset_days: 7, show_before_days: 2, snooze_days: 3 });
  const d = rowDraft(c);
  assert.equal(rowChanged(c, d), false);
  assert.equal(rowChanged(c, { ...d, name: 'Toilet seat' }), true);
  assert.equal(rowChanged(c, { ...d, where: 'area:kitchen' }), true);
  assert.equal(rowChanged(c, { ...d, reset: '7' }), false);
  assert.deepEqual(rowInput(c, { ...d, name: ' Toilet seat ', reset: '14', show: '', where: 'area:kitchen' }), {
    name: 'Toilet seat', description: 'Inside and out', category_id: 'c', where_kind: 'area', where_id: 'kitchen', reset_days: 14, show_before_days: 0, snooze_days: 3, fixed_schedule: true,
  });
  assert.match(formError(rowInput(c, { ...d, reset: '0' }))!, /Every/); // the row's error text is formError's
  assert.match(formError(rowInput(c, { ...d, name: '  ' }))!, /name/);
});

// ---------- v0.31.1: export and import ----------

const EXP = snap([[chore('a', { name: 'Toilet', where_id: 'kitchen' }), '2026-01-08'], [chore('b', { name: 'Gutters', where_kind: 'house', where_id: null, category_id: 'y', reset_days: 180 }), '2026-02-01'],
  [chore('c', { name: 'Hall floor', where_kind: 'floor', where_id: 'down' }), '2026-01-06']]);
const nameOf = (v: string) => ({ house: 'Whole house', 'area:kitchen': 'Kitchen', 'floor:down': 'Ground floor' } as Record<string, string>)[v] ?? '';
const PLACES = [{ value: 'house', name: 'Whole house' }, { value: 'floor:down', name: 'Ground floor' }, { value: 'floor:up', name: 'Top floor' }, { value: 'area:kitchen', name: 'Kitchen' }, { value: 'area:bath', name: 'Bathroom' }, { value: 'area:bath2', name: 'bathroom ' }];
const row = (o: Record<string, unknown> = {}) => ({ name: 'Wipe', description: '', category: 'Cleaning', where_kind: 'area', where_name: 'Kitchen', where_id: 'kitchen', reset_days: 7, show_before_days: 0, snooze_days: 0, fixed_schedule: false, next_due: '2026-01-09', ...o });
const file = (chores: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ format: 'house-chores', version: 1, categories: [{ name: 'Cleaning', icon: 'broom' }], chores, ...extra });
const parsed = (text: string) => { const r = parseImport(text, TODAY); assert.ok('file' in r, JSON.stringify(r)); return r.file; };

test('buildExport: categories in order, chores with places by id and by name, the open due date, no history', () => {
  const e = buildExport(EXP, nameOf);
  assert.equal(e.format, 'house-chores'); assert.equal(e.version, 1);
  assert.deepEqual(e.categories[0], { name: 'Cleaning', icon: 'broom' });
  assert.deepEqual(e.chores[0], { name: 'Toilet', description: '', category: 'Cleaning', where_kind: 'area', where_name: 'Kitchen', where_id: 'kitchen', reset_days: 7, show_before_days: 0, snooze_days: 0, fixed_schedule: false, next_due: '2026-01-08' });
  assert.equal(e.chores[1].where_name, 'Whole house'); assert.equal(e.chores[1].where_id, null); assert.equal(e.chores[1].category, 'Yard');
  assert.equal(exportFileName('2026-12-11'), 'house-chores-2026-12-11.json');
  assert.ok(!('history' in e));
  // a round trip: what we export, we can read back with nothing lost
  const back = parsed(JSON.stringify(e));
  assert.equal(back.rows.length, 3); assert.equal(back.bad.length, 0);
  assert.deepEqual(back.rows[0], e.chores[0]);
});

test('parseImport: refuses what is not ours, without throwing', () => {
  const err = (t: string) => { const r = parseImport(t, TODAY); return 'error' in r ? r.error : ''; };
  for (const t of ['', 'not json', '[]', 'null', '"x"', '{}', '{"format":"other","version":1,"chores":[]}', '{"format":"house-chores","version":2,"chores":[]}', '{"format":"house-chores","version":1}', '{"format":"house-chores","version":1,"chores":{}}'])
    assert.match(err(t), /not a chores file/, t);
  assert.equal(IMPORT_MAX_JSON, 40 * 1024 * 1024);
  assert.equal(err(' '.repeat(200 * 1024 + 1) + file([row()])), '', 'over 200 KB of JSON is read: it may carry photos');
  assert.match(err(' '.repeat(IMPORT_MAX_JSON + 1)), /too big: 40 MB and 500 chores/);
  assert.match(err(file(Array.from({ length: 501 }, () => row()))), /too big: 40 MB and 500 chores/);
  assert.equal(err(file(Array.from({ length: 500 }, () => row()))), '');
});

test('parseImport: every row is type-checked; the bad ones are listed by number, the rest still come in', () => {
  const f = parsed(file([
    row({ name: 'Good one' }), 'text', null, [], row({ name: 5 }), row({ name: '   ' }), row({ name: 'x'.repeat(101) }), row({ description: 'd'.repeat(501) }), row({ category: '' }),
    row({ category: 'c'.repeat(41) }), row({ where_kind: 'garage' }), row({ where_kind: 'area', where_id: 7 }), row({ reset_days: 0 }), row({ reset_days: '7' }), row({ reset_days: 7.5 }),
    row({ show_before_days: 7 }), row({ snooze_days: 366 }), row({ fixed_schedule: 'yes' }), row({ next_due: '2040-01-01' }), row({ next_due: 'soon' }), row({ where_name: 'w'.repeat(101) }),
    row({ name: 'No date', next_due: null }), row({ name: 'House one', where_kind: 'house', where_id: 99, where_name: 'Whole house' }),
  ]));
  assert.deepEqual(f.rows.map((r) => r.name), ['Good one', 'No date', 'House one']);
  assert.equal(f.rows[2].where_id, null); // a house chore has no id, whatever the file says
  assert.equal(f.bad.length, 20);
  assert.match(f.bad[0], /^Row 2: /);
  assert.ok(f.bad.every((b) => /^Row \d+: /.test(b)));
  assert.match(f.bad.find((b) => b.startsWith('Row 6:'))!, /name/);
});

test('parseImport: keeps markup as plain text, trims, and ignores keys it does not know', () => {
  const f = parsed(file([row({ name: ' <img src=x onerror=alert(1)> ', __proto__: { polluted: 1 }, extra: 'ignored', where_name: ' Kitchen ' })]));
  assert.equal(f.rows[0].name, '<img src=x onerror=alert(1)>');
  assert.equal(f.rows[0].where_name, 'Kitchen');
  assert.ok(!('extra' in f.rows[0]));
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.deepEqual(parsed(file([], { categories: [{ name: ' Zed ', icon: 'nope' }, { name: 5 }, 'x', null] })).categories, [{ name: 'Zed', icon: 'other' }]);
  assert.equal(parsed(file([], { categories: Array.from({ length: 30 }, (_, i) => ({ name: `C${i}`, icon: 'broom' })) })).categories.length, 20);
});

test('planImport: new, already there, places by id then by name, needs a place', () => {
  const f = parsed(file([
    row({ name: 'Toilet' }),                                                                    // same name + same place as an existing chore: already there
    row({ name: 'toilet ' }),                                                                   // the same again (case and spaces): already there
    row({ name: 'New by id' }),                                                                 // area:kitchen exists
    row({ name: 'New by name', where_id: 'old_id', where_name: 'kitchen' }),                    // no such id, one Kitchen by name
    row({ name: 'Ambiguous', where_id: 'x', where_name: 'Bathroom' }),                          // two places named Bathroom: needs a place
    row({ name: 'Nowhere', where_id: 'x', where_name: 'Attic' }),
    row({ name: 'Floor named like a room', where_kind: 'floor', where_id: 'zz', where_name: 'Kitchen' }), // a floor by that name: none
    row({ name: 'Whole', where_kind: 'house', where_id: null, where_name: 'Whole house' }),
    row({ name: 'Floor', where_kind: 'floor', where_id: 'up', where_name: 'Top floor', next_due: null }),
    row({ name: 'New by id' }),                                                                 // a repeat inside the file: already there
  ]));
  const p = planImport(f, EXP, PLACES);
  assert.deepEqual(p.add.map((a) => [a.label, a.input.where_kind, a.input.where_id]), [['New by id', 'area', 'kitchen'], ['New by name', 'area', 'kitchen'], ['Whole', 'house', null], ['Floor', 'floor', 'up']]);
  assert.equal(p.same, 3);
  assert.deepEqual(p.noPlace, ['Ambiguous', 'Nowhere', 'Floor named like a room']);
  assert.equal(p.add[0].first_due, '2026-01-09'); // next_due becomes first_due
  assert.equal('first_due' in p.add[3], false);
  assert.equal(previewText(p), '10 chores: 4 new, 3 already there, 3 need a place');
  assert.equal(leftOutText(p), '3 already there, 3 need a place');
});

test('planImport: categories match by name; new ones are made, up to 20; the rest are left out', () => {
  const cats = Array.from({ length: 20 }, (_, i) => ({ id: `k${i}`, name: `Cat ${i}`, icon: 'broom', sort: i }));
  const s = { ...EXP, categories: cats.slice(0, 18).concat([{ id: 'cc', name: 'Cleaning', icon: 'broom', sort: 18 }]) }; // 19 categories
  const f = parsed(file([row({ name: 'A', category: 'cleaning' }), row({ name: 'B', category: 'Brand new' }), row({ name: 'C', category: 'Too many' }), row({ name: 'D', category: 'brand NEW' })],
    { categories: [{ name: 'Brand new', icon: 'tree' }, { name: 'Too many', icon: 'paw' }] }));
  const p = planImport(f, s, PLACES);
  assert.deepEqual(p.make, [{ name: 'Brand new', icon: 'tree' }]); // one slot left: 19 + 1 = 20
  assert.deepEqual(p.add.map((a) => a.label), ['A', 'B', 'D']);
  assert.deepEqual(p.noCat, ['C']);
  assert.match(previewText(p), /1 need a category/);
  assert.deepEqual(planImport(parsed(file([row({ name: 'E', category: 'Cat 3' })], { categories: [{ name: 'Cat 3', icon: 'tree' }] })), { ...EXP, categories: cats }, PLACES).make, []);
});

test('a Manage row: Next due is a date cell; only a moved day is sent, and a bad or empty one is refused in plain words', () => {
  const c = chore('c1', { name: 'Gutters', reset_days: 90, show_before_days: 7, snooze_days: 7 });
  const d = rowDraft(c, '2026-01-20');
  assert.equal(d.due, '2026-01-20');
  assert.equal(rowChanged(c, d, '2026-01-20'), false);
  assert.equal(rowChanged(c, { ...d, due: '2026-01-02' }, '2026-01-20'), true);
  assert.equal(rowNextDue(d, '2026-01-20'), undefined); // same day: nothing to send
  assert.equal(rowNextDue({ ...d, due: '2025-10-02' }, '2026-01-20'), '2025-10-02'); // a past day is fine: it shows overdue
  assert.equal(rowNextDue({ ...d, due: '2026-01-02' }, ''), undefined); // no open occurrence: nothing to move
  assert.equal(rowDueError({ ...d, due: '2025-10-02' }, TODAY, '2026-01-20'), null);
  assert.match(rowDueError({ ...d, due: '' }, TODAY, '2026-01-20')!, /Pick the day it is next due/);
  assert.match(rowDueError({ ...d, due: '2026-02-30' }, TODAY, '2026-01-20')!, /Pick the day/);
  assert.match(rowDueError({ ...d, due: '2037-01-01' }, TODAY, '2026-01-20')!, /within 10 years/);
  assert.equal(rowDueError({ ...d, due: '' }, TODAY, ''), null); // a chore with no open day has no cell to check
});

// ---------- v0.40.0: photos in the export and the import ----------

const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]).toString('base64');

test('buildExport: a chore carries the photo collected for it, and no other chore does', () => {
  assert.ok(buildExport(EXP, nameOf).chores.every((c) => !('photo' in c)));
  const e = buildExport(EXP, nameOf, [], new Map([['a', PHOTO], ['gone', PHOTO]]));
  assert.deepEqual(e.chores.map((c) => c.photo), [PHOTO, undefined, undefined]);
  assert.equal(e.version, 1);
});

test('export then import keeps the photo; a bad one keeps the row and is counted; a file from v0.39 still reads', () => {
  const blank = { ...EXP, chores: [], open: [], streaks: {} };
  const e = buildExport(EXP, nameOf, [], new Map([['a', PHOTO]]));
  const p = planImport(parsed(JSON.stringify(e)), blank, PLACES);
  assert.deepEqual(p.add.map((a) => a.photo), [PHOTO, undefined, undefined]);
  assert.deepEqual([p.photos, p.badPhoto, p.photoLater], [1, 0, false]);

  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]).toString('base64');
  const long = `/9j/${'A'.repeat(600_000)}`;
  const f = parsed(file([row({ name: 'A', photo: png }), row({ name: 'B', photo: long }), row({ name: 'C', photo: 7 }), row({ name: 'D', photo: null }), row({ name: 'E', photo: PHOTO })]));
  assert.equal(f.rows.length, 5);
  assert.deepEqual(f.rows.map((r) => [r.photo === PHOTO, !!r.badPhoto]), [[false, true], [false, true], [false, true], [false, false], [true, false]]);
  const q = planImport(f, blank, PLACES);
  assert.deepEqual([q.photos, q.badPhoto, q.add.length], [1, 3, 5]);
  assert.equal(previewText(q), '5 chores: 5 new, 0 already there. 1 comes with a photo. 3 photos can’t be read');

  const old = parsed(file([row()])); // no photo key at all
  assert.equal(previewText(planImport(old, blank, PLACES)), '1 chore: 1 new, 0 already there');
});

test('planImport: photos only for chores it adds, and none for an integration from before v0.36', () => {
  const f = parsed(file([row({ name: 'Toilet', photo: PHOTO }), row({ name: 'New', photo: PHOTO }), row({ name: 'Other', photo: PHOTO })]));
  const now = planImport(f, { ...EXP, streaks: {} }, PLACES);
  assert.equal(now.photos, 2, 'Toilet is already there: its photo is not touched');
  assert.equal(previewText(now), '3 chores: 2 new, 1 already there. 2 come with a photo');
  const old = planImport(f, EXP, PLACES);
  assert.ok(old.add.every((a) => !a.photo));
  assert.equal(previewText(old), '3 chores: 2 new, 1 already there. Photos are left out until Home Assistant restarts.');
  const who = planImport(parsed(file([row({ name: 'New', who: 'Robin', photo: PHOTO })])), EXP, PLACES);
  assert.equal(previewText(who), '1 chore: 1 new, 0 already there. Who and photos are left out until Home Assistant restarts.');
});

test('the words after an export and an import', () => {
  assert.equal(exportText(12, 0), '');
  assert.equal(exportText(12, 1), 'Exported 12 chores. 1 photo is missing.');
  assert.equal(exportText(1, 2), 'Exported 1 chore. 2 photos are missing.');
  const p = planImport(parsed(file(Array.from({ length: 9 }, (_, i) => row({ name: `N${i}` })))), EXP, PLACES);
  assert.equal(importedText(0, 0, p), 'Added 9 chores.');
  assert.equal(importedText(4, 1, p), 'Added 9 chores, 4 with a photo. 1 photo is missing: use Edit to add it.');
  assert.equal(importedText(0, 2, { ...p, same: 3 }), 'Added 9 chores. 2 photos are missing: use Edit to add them. Left out: 3 already there.');
  assert.equal(stoppedText('Toilet', 3, 9, true, 'The PIN time ended.'), 'Stopped at Toilet (3 of 9 done, its photo is missing): The PIN time ended.');
  assert.equal(stoppedText('Toilet', 2, 9, false, 'No.'), 'Stopped at Toilet (2 of 9 done): No.');
});

// ---------- v0.36.0: people ----------

const PERSON = (key: string, name: string): ChorePerson => ({ key, name, full: `${name} Example`, initial: name[0], color: '#000' });
const FOLK = [PERSON('person.robin', 'Robin'), PERSON('person.sam', 'Sam'), PERSON('name:kai', 'Kai'), PERSON('name:noor', 'Noor')];

test('mayTick: a grown-up always; a PIN kid their own and the ones for anyone; nobody else', () => {
  const grown = { canWrite: true, kid: null }, kai = { canWrite: false, kid: 'name:kai' }, nobody = { canWrite: false, kid: null };
  for (const c of [{ person: null }, { person: 'name:kai' }, { person: 'name:noor' }, {}]) assert.equal(mayTick(c, grown), true);
  assert.equal(mayTick({ person: null }, kai), true);
  assert.equal(mayTick({}, kai), true, 'an older integration: nothing is assigned');
  assert.equal(mayTick({ person: 'name:kai' }, kai), true);
  assert.equal(mayTick({ person: 'name:noor' }, kai), false);
  for (const c of [{ person: null }, { person: 'name:kai' }]) assert.equal(mayTick(c, nobody), false);
});

test('asksWho: only for someone else\u2019s chore, also when nobody is known at this screen', () => {
  assert.equal(asksWho({ person: null }, 'person.robin'), false);
  assert.equal(asksWho({ person: null }, null), false);
  assert.equal(asksWho({}, null), false);
  assert.equal(asksWho({ person: 'person.robin' }, 'person.robin'), false);
  assert.equal(asksWho({ person: 'name:kai' }, 'person.robin'), true);
  assert.equal(asksWho({ person: 'name:kai' }, null), true);
});

test('askPeople: the assigned person, then me, then the others; an assigned person who is not listed has no button', () => {
  const keys = (a: string | null, me: string | null) => askPeople(FOLK, a, me).map((p) => p.name);
  assert.deepEqual(keys('name:kai', 'person.sam'), ['Kai', 'Sam', 'Robin', 'Noor']);
  assert.deepEqual(keys('name:noor', null), ['Noor', 'Robin', 'Sam', 'Kai']);
  assert.deepEqual(keys('person.gone', 'person.sam'), ['Sam', 'Robin', 'Kai', 'Noor']);
  assert.deepEqual(FOLK.map((p) => p.name), ['Robin', 'Sam', 'Kai', 'Noor'], 'the list itself is not reordered');
});

test('doneCredit: the person and the first name of each Done; Someone else and nobody credit no one', () => {
  const s = { streaks: {} };
  const credit = (person: string | null, me: string | null, picked?: string | null) => doneCredit(s, { person }, FOLK, me, picked);
  assert.deepEqual(credit(null, 'person.robin'), { person: 'person.robin', by: 'Robin' }, 'anyone\u2019s chore is mine');
  assert.deepEqual(credit('name:kai', 'name:kai'), { person: 'name:kai', by: 'Kai' }, 'my own');
  assert.deepEqual(credit(null, null), {}, 'nobody at this screen: `by` stays as before');
  assert.deepEqual(credit('name:kai', 'person.robin'), {}, 'someone else\u2019s is never credited without an answer');
  assert.deepEqual(credit('name:kai', 'person.robin', 'name:noor'), { person: 'name:noor', by: 'Noor' });
  assert.deepEqual(credit('name:kai', 'person.robin', null), { by: SOMEONE_ELSE });
  assert.deepEqual(credit(null, 'person.gone'), {}, 'someone not listed');
  assert.deepEqual(doneCredit({}, { person: null }, FOLK, 'person.robin'), {}, 'no streaks in the snapshot: nothing new is sent');
  assert.equal(hasPeople({}), false);
  assert.equal(hasPeople(null), false);
  assert.equal(hasPeople({ streaks: {} }), true);
});

test('personName: the first name, plain words for someone gone, nothing for anyone; a row draft carries the person', () => {
  assert.equal(personName(FOLK, 'name:kai'), 'Kai');
  assert.equal(personName(FOLK, 'person.gone'), 'Someone not on the dashboard');
  assert.equal(personName(FOLK, null), '');
  const c = chore('a', { person: 'name:kai' });
  const d = rowDraft(c);
  assert.equal(d.person, 'name:kai');
  assert.equal(rowChanged(c, d), false);
  assert.equal(rowChanged(c, { ...d, person: '' }), true);
  assert.equal(rowInput(c, d).person, 'name:kai');
  assert.equal(rowInput(c, { ...d, person: '' }).person, null, 'Anyone');
  assert.equal('person' in rowInput(chore('a'), rowDraft(chore('a'))), false, 'an older integration');
});

test('act sends `person` only when someone is credited', async () => {
  const sent: Record<string, unknown>[] = [];
  const h = { callWS: async (m: Record<string, unknown>) => { sent.push(m); return {}; } } as unknown as Hass;
  await act(h, 'o1', 'done', { person: 'name:kai', by: 'Kai' });
  await act(h, 'o2', 'done', {});
  assert.deepEqual(sent[0], { type: 'house_chores/act', occurrence_id: 'o1', action: 'done', by: 'Kai', person: 'name:kai' });
  assert.deepEqual(sent[1], { type: 'house_chores/act', occurrence_id: 'o2', action: 'done' });
});

test('mock: ?chores=people assigns chores; a person is kept on an edit that leaves it out, cleared by null, and checked', async () => {
  const m = mock('people');
  m.assign(['person.robin', 'person.sam', 'name:kai']);
  const named = () => m.peek().chores.find((c) => c.name === 'Vacuum')!;
  assert.equal(named().person, 'name:kai');
  assert.deepEqual(m.peek().streaks && typeof m.peek().streaks, 'object');
  const { person: _p, ...input } = named();
  const save = (o: Record<string, unknown>) => ws(m, { type: 'house_chores/chore/save', ...input, chore_id: input.id, ...o });
  await save({});
  assert.equal(named().person, 'name:kai', 'absent: the stored one stays');
  await save({ person: null });
  assert.equal(named().person, null);
  await assert.rejects(save({ person: 'Kai' }), /Pick a person from the list\./);
  await assert.rejects(ws(m, { type: 'house_chores/act', occurrence_id: m.peek().open[0].id, action: 'done', person: 5 }), /Pick a person/);
});

test('mock: the integration from before v0.36 has no person and no streaks, and refuses `person`', async () => {
  for (const mode of ['v35', 'old']) {
    const m = mock(mode), s = m.peek();
    assert.equal(s.streaks, undefined, mode);
    assert.ok(s.chores.every((c) => !('person' in c)), mode);
    await assert.rejects(ws(m, { type: 'house_chores/act', occurrence_id: s.open[0].id, action: 'done', person: 'name:kai' }), /extra keys/);
  }
  assert.deepEqual(mock('1').peek().streaks, {});
  assert.ok(mock('1').peek().chores.every((c) => c.person === null));
});

test('streakLines: people with an entry or an assigned chore, in the order of Now; the words for none, 0, 1 and 5', () => {
  const chores = [chore('a', { person: 'name:noor' }), chore('b', { person: 'person.gone' })];
  const lines = streakLines({ chores, streaks: { 'name:kai': 5, 'person.sam': 1, 'person.robin': 0, 'person.gone': 3 } }, FOLK);
  assert.deepEqual(lines.map((l) => `${l.name} · ${l.words}`), ['Robin · none in a row yet', 'Sam · 1 on time', 'Kai · 5 on time in a row', 'Noor · none in a row yet']);
  assert.deepEqual(streakLines({ chores: [], streaks: {} }, FOLK), []);
  assert.deepEqual(streakLines({ chores }, FOLK), [], 'an older integration');
});

test('mock: a Done on time raises the streak, a late one ends it, Undo takes it back; skip and an uncredited Done change nothing', async () => {
  const m = mock('people');
  m.assign(['person.robin', 'person.sam', 'name:kai']);
  const streak = () => m.peek().streaks!;
  assert.deepEqual([streak()['person.robin'], streak()['person.sam'], streak()['name:kai']], [5, 0, 12]);
  const occOf = (name: string) => { const c = m.peek().chores.find((x) => x.name === name)!; return m.peek().open.find((o) => o.chore_id === c.id)!.id; };
  const tick = (name: string, o: Record<string, unknown> = {}) => ws(m, { type: 'house_chores/act', occurrence_id: occOf(name), action: 'done', ...o });
  const onTime = await tick('Fridge clean-out', { person: 'person.robin' });
  assert.equal(streak()['person.robin'], 6);
  await ws(m, { type: 'house_chores/undo', action_id: onTime.action_id });
  assert.equal(streak()['person.robin'], 5);
  await tick('Test smoke alarms');
  await ws(m, { type: 'house_chores/act', occurrence_id: occOf('Gutters'), action: 'skip' });
  assert.deepEqual([streak()['person.robin'], streak()['name:kai']], [5, 12]);
  await tick('Toilet', { person: 'person.robin' }); // two days overdue
  assert.equal(streak()['person.robin'], 0);
});

test('planImport with people: by key, then by first or full name; two by one name, or none, comes in for anyone', () => {
  const s = { ...EXP, streaks: {} };
  const f = parsed(file([
    row({ name: 'By key', who_id: 'name:kai', who: 'Someone' }), row({ name: 'By first name', who_id: 'name:gone', who: 'sam' }), row({ name: 'By full name', who: 'Noor Example' }),
    row({ name: 'No match', who: 'Zed' }), row({ name: 'Nobody', who: '' }),
  ]));
  const p = planImport(f, s, PLACES, FOLK);
  assert.deepEqual(p.add.map((a) => a.input.person), ['name:kai', 'person.sam', 'name:noor', undefined, undefined]);
  assert.equal(p.noWho, 1);
  assert.equal(planImport(parsed(file([row({ name: 'Two', who: 'Sam' })])), s, PLACES, [...FOLK, PERSON('person.sam_2', 'Sam')]).noWho, 1);
  assert.equal(previewText(planImport(parsed(file([row({ name: 'X', who: 'Zed' }), row({ name: 'Y', who: 'Zee' })])), s, PLACES, FOLK)), '2 chores: 2 new, 0 already there. 2 come in for anyone (Who isn’t on the dashboard)');
});

test('export then import keeps the person; an export from before v0.36 still imports', () => {
  const s: ChoresSnapshot = { ...EXP, streaks: {}, chores: EXP.chores.map((c, i) => (i === 0 ? { ...c, person: 'name:kai' } : i === 1 ? { ...c, person: 'person.gone' } : c)) };
  const out = buildExport(s, nameOf, FOLK);
  assert.equal(out.version, 1);
  assert.deepEqual([out.chores[0].who_id, out.chores[0].who], ['name:kai', 'Kai Example']);
  assert.deepEqual([out.chores[1].who_id, 'who' in out.chores[1]], ['person.gone', false]);
  const empty = { ...s, chores: [], open: [] };
  const back = planImport(parsed(JSON.stringify(out)), empty, PLACES, FOLK);
  assert.equal(back.add[0].input.person, 'name:kai');
  assert.equal(back.noWho, 1, 'the person who is gone');
  const old = buildExport(EXP, nameOf);
  assert.ok(old.chores.every((c) => !('who' in c) && !('who_id' in c)));
  const again = planImport(parsed(JSON.stringify(old)), empty, PLACES, FOLK);
  assert.deepEqual([again.add.length > 0, again.noWho, again.whoLater], [true, 0, false]);
});
