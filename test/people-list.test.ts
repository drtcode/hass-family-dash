// Adding a person to the People list (src/people-list.ts, I-065).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { PALETTE } from '../src/discover.ts';
import { addable, addedNote, joinPins, nextColor, pinAct } from '../src/people-list.ts';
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
