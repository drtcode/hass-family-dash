// Adding a person to the People list (src/people-list.ts, I-065).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { PALETTE } from '../src/discover.ts';
import {
  addable, addedNote, fixColours, fromAfterAdd, fromAfterRemove, goneKeys, goneNote, joinPins, linkDefault, linkedRow, linkNote, linkPerson, linkTargets, movesText, nextColor, peopleToSave,
  pinAct, putBack, removedKids, rowId, rowKey,
} from '../src/people-list.ts';
import type { Stored } from '../src/settings.ts';
import type { PinRow } from '../src/kids.ts';
import type { Hass, HassEntity } from '../src/types.ts';

const person = (id: string, name: string, user?: string): HassEntity =>
  ({ entity_id: `person.${id}`, state: 'home', attributes: { friendly_name: name, ...(user ? { user_id: user } : {}) }, last_changed: '', last_updated: '' });
const hass = (): Hass => ({
  states: Object.fromEntries([person('robin', 'Robin', 'u1'), person('sam', 'Sam', 'u2'), person('kai', 'Kai'), person('ari', 'Ari'), person('kiosk_example', 'Kiosk', 'u3'),
    { entity_id: 'light.lamp', state: 'on', attributes: { friendly_name: 'Lamp' }, last_changed: '', last_updated: '' }].map((e) => [e.entity_id, e])),
  entities: { 'person.ari': { entity_id: 'person.ari', hidden: true } },
  config: { time_zone: 'UTC', unit_system: { temperature: '°C' } },
}) as unknown as Hass;

test('addable: people not on the list, not hidden and not the kid-safe login’s own, sorted by name; no ids in the names', () => {
  applyConfig({ kidSafeUsers: ['Kiosk'] });
  assert.deepEqual(addable(hass(), [{ entity: 'person.robin' }]).map((p) => p.name), ['Ari', 'Kai', 'Sam'], 'someone the registry hides can be added');
  applyConfig({ kidSafeUsers: ['Kiosk'], hide: ['person.ka*'] });
  assert.deepEqual(addable(hass(), [{ entity: 'person.sam' }, { name: 'Kai' }]).map((p) => p.entity), ['person.ari', 'person.robin'], 'hidden people are left out');
  applyConfig({ kidSafeUsers: ['Wall tablet'] });
  const h = { ...hass(), user: { id: 'u3', name: 'Wall tablet', is_admin: false } } as Hass;
  assert.ok(!addable(h, []).some((p) => p.entity === 'person.kiosk_example'), 'the signed-in kid-safe login’s person, whatever their name');
  applyConfig(undefined);
});

test('nextColor: the first colour nobody uses, else by position; an unset colour counts as its position’s', () => {
  assert.equal(nextColor([]), PALETTE[0]);
  assert.equal(nextColor([PALETTE[0], PALETTE[1]]), PALETTE[2]);
  assert.equal(nextColor([undefined, PALETTE[2]]), PALETTE[1]);
  assert.equal(nextColor([PALETTE[1].toLowerCase()]), PALETTE[0]);
  assert.equal(nextColor([...PALETTE]), PALETTE[0]);
  assert.equal(nextColor([...PALETTE, PALETTE[0]]), PALETTE[1]);
});

test('addedNote: the YAML adults, a picked kid, a YAML list without them, a login, no login', () => {
  const h = hass();
  applyConfig({ adults: ['person.sam'], pinKids: ['person.sam', 'person.kai'] });
  assert.equal(addedNote(h, 'person.sam'), 'Grown-up: `adults` in the YAML settings names them.');
  assert.equal(addedNote(h, 'person.kai'), 'Picked for a kid PIN.');
  assert.match(addedNote(h, 'person.ari'), /^Not a grown-up: `adults` in the YAML settings doesn’t name them\. After you save, tap the key to give them a kid PIN\.$/);
  applyConfig({});
  assert.equal(addedNote(h, 'person.sam'), 'Counts as a grown-up, because they have a Home Assistant login. To change that, save, then tap the key and pick Make kid PIN.');
  assert.equal(addedNote(h, 'person.kai'), 'No Home Assistant login, so no grown-up PIN. After you save, tap the key to give them a kid PIN.');
  applyConfig(undefined);
});

const row = (key: string, kind: PinRow['kind'], pick = false): PinRow => ({ key, name: key, initial: 'X', color: '#000', kind, pick, why: '', onNow: true, login: false });

test('pinAct: what the PIN button does, per kind of row', () => {
  assert.equal(pinAct(row('a', 'yaml')), 'set');
  assert.equal(pinAct(row('a', 'adult')), 'set', 'a grown-up who can’t get a kid PIN');
  assert.equal(pinAct(row('a', 'adult', true)), 'choose', 'one tap never takes a grown-up’s role');
  assert.equal(pinAct(row('a', 'kid')), 'set');
  assert.equal(pinAct(row('a', 'none', true)), 'give');
  assert.equal(pinAct(row('a', 'none')), 'none');
});

test('joinPins: rows follow the list being edited; someone added or hidden has none; the rest are extra', () => {
  const rows = [row('person.robin', 'adult', true), row('name:kai', 'kid'), row('person.ari', 'yaml')];
  const list = [{ name: 'Kai' }, { entity: 'person.robin' }, { entity: 'person.sam' }, { entity: 'person.tess' }];
  const saved = new Set(['person.robin', 'name:kai', 'person.tess']); // sam was just added; tess is hidden, so has no row
  const got = joinPins(list, rows, saved);
  assert.deepEqual(got.mine.map((r) => r?.key), ['name:kai', 'person.robin', undefined, undefined], 'the list’s order');
  assert.deepEqual(got.extra.map((r) => r.key), ['person.ari'], 'a grown-up who isn’t on the list');
  const added = joinPins([{ entity: 'person.ari' }], [row('person.ari', 'yaml')], new Set());
  assert.deepEqual([added.mine[0], added.extra.length], [undefined, 0], 'added and not saved: no row, and not extra either');
});

const linkHass = (): Hass => {
  const h = hass();
  for (const e of [person('kai_example', 'Kai Example'), person('noor_example', 'Noor Example', 'u9')]) h.states[e.entity_id] = e;
  return h;
};

test('rowId: the entity, or the name as written; two names with no A to Z keep apart', () => {
  assert.equal(rowId({ entity: 'person.sam', name: 'Sam' }), 'person.sam');
  assert.equal(rowId({ name: 'Kai' }), 'name:Kai');
  assert.notEqual(rowId({ name: 'Дарья' }), rowId({ name: 'Юля' }));
  assert.equal(rowKey({ name: 'Дарья' }), rowKey({ name: 'Юля' }));
});

test('fixColours: a row without a colour gets its position’s; putBack: back in its place, also with a shared key', () => {
  assert.deepEqual(fixColours([{ name: 'A' }, { name: 'B', color: '#000000' }, { name: 'C' }]).map((p) => p.color), [PALETTE[0], '#000000', PALETTE[2]]);
  const list = [{ name: 'Дарья' }, { name: 'Sam' }];
  assert.deepEqual(putBack(list, { row: { name: 'Юля' }, at: 1 }).map((p) => p.name), ['Дарья', 'Юля', 'Sam']);
  assert.deepEqual(putBack(list, { row: { name: 'Юля' }, at: 9 }).map((p) => p.name), ['Дарья', 'Sam', 'Юля'], 'past the end: at the end');
});

test('goneKeys: from the removed rows only, without a key the draft still has and without no key', () => {
  const gone = (...rows: Array<{ entity?: string; name?: string }>) => rows.map((row, at) => ({ row, at }));
  assert.deepEqual(goneKeys(gone({ name: 'Kai' }, { entity: 'person.sam' }), [{ name: 'Robin' }]), ['name:kai', 'person.sam']);
  assert.deepEqual(goneKeys(gone({ name: 'Kai' }), [{ name: 'kai' }]), [], 'another row has the key, so the PIN stays');
  assert.deepEqual(goneKeys(gone({ name: 'Дарья' }), []), []);
});

test('peopleToSave: someone added elsewhere stays, someone linked elsewhere stays linked, a removed row stays out', () => {
  const from = ['person.sam', 'name:kai', 'name:noor'];
  const draft = [{ entity: 'person.sam' }, { name: 'Kai' }]; // Noor was removed here
  const added = [{ entity: 'person.sam' }, { name: 'Kai' }, { name: 'Noor' }, { name: 'Ari' }];
  assert.deepEqual(peopleToSave(draft, added, from, []), [{ entity: 'person.sam' }, { name: 'Kai' }, { name: 'Ari' }]);
  const links = [{ id: 'linkid01', from: 'name:kai', to: 'person.kai_example', pin: true }];
  const linked = [{ entity: 'person.sam' }, { entity: 'person.kai_example', name: 'Kai' }, { name: 'Noor' }];
  assert.deepEqual(peopleToSave(draft, linked, from, links), [{ entity: 'person.sam' }, { entity: 'person.kai_example', name: 'Kai' }]);
});

test('peopleToSave: an old sheet doesn’t bring back someone another screen removed', () => {
  const from = ['person.sam', 'person.ari', 'name:kai', 'name:noor'];
  const sheet = [{ entity: 'person.sam' }, { entity: 'person.ari' }, { name: 'Kai' }, { name: 'Noor' }];
  assert.deepEqual(peopleToSave(sheet, [{ entity: 'person.sam' }, { name: 'Noor' }], from, []), [{ entity: 'person.sam' }, { name: 'Noor' }]);
  // Linked elsewhere and then removed there: the links are carried out on `from` too.
  const links = [{ id: 'linkid01', from: 'name:kai', to: 'person.kai_example', pin: true }];
  assert.deepEqual(peopleToSave(sheet, [{ entity: 'person.sam' }, { entity: 'person.ari' }, { name: 'Noor' }], from, links), [{ entity: 'person.sam' }, { entity: 'person.ari' }, { name: 'Noor' }]);
  // Someone this sheet added (not in `from`) is kept.
  assert.deepEqual(peopleToSave([{ entity: 'person.sam' }, { entity: 'person.robin' }], [{ entity: 'person.sam' }], ['person.sam'], []), [{ entity: 'person.sam' }, { entity: 'person.robin' }]);
});

const kaiLink = [{ id: 'linkid01', from: 'name:kai', to: 'person.kai_example', pin: true }];

test('linkedRow and peopleToSave: a row removed here that another screen linked since stays removed (I-116)', () => {
  const from = ['person.sam', 'name:kai'];
  const gone = [{ row: { name: 'Kai', color: '#123456' }, at: 1 }];
  const draft = [{ entity: 'person.sam' }];
  const now = [{ entity: 'person.sam' }, { entity: 'person.kai_example', name: 'Kai', color: '#123456' }];
  assert.deepEqual(linkedRow(gone[0].row, kaiLink), { entity: 'person.kai_example', name: 'Kai', color: '#123456' });
  assert.deepEqual(linkedRow(gone[0].row, []), gone[0].row, 'no link: as it was');
  const list = peopleToSave(draft, now, from, kaiLink);
  assert.deepEqual(list, draft);
  assert.deepEqual(goneKeys(gone.map((g) => ({ ...g, row: linkedRow(g.row, kaiLink) })), list), ['person.kai_example'], 'their PIN goes with the key they have now');
});

test('fromAfterAdd: Add brings back someone another screen removed; fromAfterRemove: Remove takes them out again (I-116)', () => {
  const from = ['person.sam', 'person.ari'];
  const draft = [{ entity: 'person.sam' }, { entity: 'person.ari' }];
  const now = [{ entity: 'person.sam' }]; // Ari was removed elsewhere
  assert.deepEqual(peopleToSave(draft, now, from, []), now, 'an old row stays out');
  const added = fromAfterAdd(from, 'person.ari', []);
  assert.deepEqual(added, ['person.sam']);
  assert.deepEqual(peopleToSave(draft, now, added, []), draft, 'Add puts them on');
  // Add then Remove of someone still on the house’s list: without their key in `from` again, Save would bring them back.
  const again = fromAfterRemove(added, { entity: 'person.ari' });
  assert.deepEqual(again, ['person.sam', 'person.ari']);
  assert.deepEqual(peopleToSave([{ entity: 'person.sam' }], draft, again, []), [{ entity: 'person.sam' }]);
  assert.deepEqual(fromAfterRemove(again, { entity: 'person.ari' }), again, 'no key twice');
});

test('fromAfterAdd and peopleToSave: a link that was there before the sheet opened (I-116)', () => {
  // The name-only row was linked before: the sheet shows the person, and `from` has their key.
  const from = ['person.sam', 'person.kai_example'];
  const row = { entity: 'person.kai_example', name: 'Kai' };
  assert.deepEqual(linkedRow(row, kaiLink), row);
  assert.deepEqual(peopleToSave([{ entity: 'person.sam' }], [{ entity: 'person.sam' }, row], from, kaiLink), [{ entity: 'person.sam' }]);
  // Linked while the sheet was open: `from` still has the name, and Add of the person takes that out too.
  assert.deepEqual(fromAfterAdd(['person.sam', 'name:kai'], 'person.kai_example', kaiLink), ['person.sam']);
});

test('removedKids: a removed PIN kid with a person is marked; on the list again they are not; nobody else is', () => {
  const list = [{ entity: 'person.sam' }];
  assert.deepEqual(removedKids([], ['person.kai', 'name:noor', 'person.sam'], ['person.kai', 'name:noor', 'person.robin'], list), ['person.kai']);
  assert.deepEqual(removedKids(['person.kai'], [], [], list), ['person.kai'], 'stays marked through later Saves');
  assert.deepEqual(removedKids(['person.kai'], [], [], [...list, { entity: 'person.kai' }]), [], 'added again');
});

test('linkTargets: not hidden, not the kid-safe login’s own; the same first name first, then by name; people on the list count', () => {
  applyConfig({ kidSafeUsers: ['Kiosk'], hide: ['person.ari'] });
  const got = linkTargets(linkHass(), [{ entity: 'person.kai_example' }, { name: 'Kai' }], 'Kai');
  assert.deepEqual(got.map((t) => [t.name, t.listed]), [['Kai', false], ['Kai Example', true], ['Noor Example', false], ['Robin', false], ['Sam', false]]);
  assert.equal(linkDefault(got, 'Noor'), 'person.noor_example');
  assert.equal(linkDefault(got, 'Jules'), '');
  applyConfig(undefined);
});

test('linkNote: the YAML adults, both PIN kids, Kai a PIN kid, the picked person a PIN kid, then what they would be', () => {
  const h = linkHass();
  const kai = { name: 'Kai' };
  applyConfig({ adults: ['person.sam'], pinKids: ['name:kai'] });
  assert.equal(linkNote(h, kai, 'person.sam'), 'Grown-up: `adults` in the YAML settings names them. Kai’s kid PIN ends.');
  applyConfig({ adults: ['person.sam'] });
  assert.equal(linkNote(h, kai, 'person.sam'), 'Grown-up: `adults` in the YAML settings names them.');
  assert.equal(linkNote(h, kai, 'person.kai_example'), 'Not a grown-up: `adults` in the YAML settings doesn’t name them. Tap the key to give them a kid PIN.');
  applyConfig({ pinKids: ['name:kai', 'person.kai_example'] });
  assert.equal(linkNote(h, kai, 'person.kai_example'), 'If Kai has a PIN, it replaces theirs.');
  applyConfig({ pinKids: ['name:kai'] });
  assert.equal(linkNote(h, kai, 'person.kai_example'), 'They keep the kid PIN.');
  assert.equal(linkNote(h, kai, 'person.robin'), 'They keep the kid PIN. They don’t count as a grown-up on the tablet.');
  applyConfig({ pinKids: ['person.kai_example'] });
  assert.equal(linkNote(h, kai, 'person.kai_example'), 'They keep their own kid PIN.');
  applyConfig({});
  assert.equal(linkNote(h, kai, 'person.kai_example'), 'No Home Assistant login, so no grown-up PIN. Tap the key to give them a kid PIN.');
  assert.equal(linkNote(h, kai, 'person.robin'), 'Counts as a grown-up, because they have a Home Assistant login. To change that, tap the key and pick Make kid PIN.');
  applyConfig(undefined);
});

test('movesText: only what moves', () => {
  applyConfig({ pinKids: ['name:kai'] });
  assert.equal(movesText({ name: 'Kai' }, 'person.kai_example', true), 'Kai’s chores, streak, kid PIN, limit and folders move to them. This can’t be undone.');
  applyConfig({ pinKids: ['name:kai'], adults: ['person.sam'] });
  assert.equal(movesText({ name: 'Kai' }, 'person.sam', false), 'Kai’s limit and folders move to them. This can’t be undone.');
  applyConfig(undefined);
});

test('goneNote: the kid PIN, a default-list grown-up, one the YAML names; a shared key leaves out the PIN', () => {
  const h = linkHass();
  applyConfig({ pinKids: ['name:kai'] });
  assert.equal(goneNote(h, { name: 'Kai' }, 'Kai', false), 'Kai goes when you save. Their kid PIN is turned off.');
  assert.equal(goneNote(h, { name: 'Kai' }, 'Kai', true), 'Kai goes when you save.');
  applyConfig({ people: [{ entity: 'person.robin' }] });
  assert.equal(goneNote(h, { entity: 'person.robin' }, 'Robin', false), 'Robin goes when you save. They no longer count as a grown-up.');
  applyConfig({ adults: ['person.robin'] });
  assert.equal(goneNote(h, { entity: 'person.robin' }, 'Robin', false), 'Robin goes when you save. They stay a grown-up: `adults` in the YAML settings names them.');
  applyConfig(undefined);
});

const stored = (): Stored => ({
  people: [{ entity: 'person.sam' }, { name: 'Kai', color: '#123456' }, { name: 'Noor' }],
  pinKids: ['name:kai', 'name:noor'],
  arr: {
    quality: 'hd', person: 'name:kai', limits: { 'name:kai': 3, 'name:noor': 1 },
    sonarr: { folders: { 'name:kai': '/tv/kai', 'person.kai_example': '/tv/old' } }, radarr: { folders: { 'person.kai_example': '/movies/kept' } },
  },
  hide: ['name:kai', 'light.x'],
  links: [{ id: 'oldlink01', from: 'name:kai', to: 'person.gone', pin: false }, { id: 'oldlink02', from: 'name:ari', to: 'person.ari', pin: true }],
});

test('linkPerson: place, name and colour; unset colours filled; pinKids, limits, folders, default and hide move; the link', () => {
  const out = linkPerson(stored(), { name: 'Kai' }, 'person.kai_example', { id: 'newlink01', yamlAdult: false });
  assert.deepEqual(out.people, [{ entity: 'person.sam', color: PALETTE[0] }, { entity: 'person.kai_example', name: 'Kai', color: '#123456' }, { name: 'Noor', color: PALETTE[2] }]);
  assert.deepEqual(out.pinKids, ['person.kai_example', 'name:noor']);
  assert.deepEqual(out.arr!.limits, { 'name:noor': 1, 'person.kai_example': 3 });
  assert.deepEqual(out.arr!.sonarr.folders, { 'person.kai_example': '/tv/kai' }, 'Kai’s value wins');
  assert.deepEqual(out.arr!.radarr.folders, { 'person.kai_example': '/movies/kept' }, 'Kai has none: theirs stays');
  assert.equal(out.arr!.person, 'person.kai_example');
  assert.deepEqual(out.hide, ['person.kai_example', 'light.x']);
  assert.deepEqual(out.links, [{ id: 'oldlink02', from: 'name:ari', to: 'person.ari', pin: true }, { id: 'newlink01', from: 'name:kai', to: 'person.kai_example', pin: true }]);
});

test('linkPerson: linking to a removed PIN kid puts them on the list, so their mark goes', () => {
  const s: Stored = { people: [{ name: 'Kai' }], removedKids: ['person.kai_example', 'person.ari'] };
  assert.deepEqual(linkPerson(s, { name: 'Kai' }, 'person.kai_example', { id: 'newlink01', yamlAdult: false }).removedKids, ['person.ari']);
});

test('linkPerson: a listed row for the person merges; case 1 (YAML grown-up) drops the kid mark; no arr; no key', () => {
  const s: Stored = { people: [{ entity: 'person.kai_example' }, { name: 'Kai' }], pinKids: ['name:kai'] };
  const out = linkPerson(s, { name: 'Kai' }, 'person.kai_example', { id: 'newlink01', yamlAdult: true });
  assert.deepEqual(out.people, [{ entity: 'person.kai_example', name: 'Kai', color: PALETTE[1] }]);
  assert.deepEqual(out.pinKids, []);
  assert.equal(out.links![0].pin, false);
  assert.deepEqual([out.arr, out.hide], [undefined, undefined]);
  const nameless = linkPerson({ people: [{ name: 'Дарья' }, { name: 'Юля' }], pinKids: [] }, { name: 'Юля' }, 'person.sam', { id: 'newlink01', yamlAdult: false });
  assert.deepEqual(nameless.people!.map((p) => p.entity ?? p.name), ['Дарья', 'person.sam']);
  assert.deepEqual([nameless.pinKids, nameless.links], [undefined, undefined]);
  const bare = linkPerson({ people: [{ name: 'Kai' }] }, { name: 'Kai' }, 'person.kai_example', { id: 'newlink01', yamlAdult: false });
  assert.deepEqual(Object.keys(bare).sort(), ['links', 'people'], 'only what changes');
});
