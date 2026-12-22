// PIN kids (src/kids.ts, I-059) and each kid's own limit (I-043).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { kidMayAdd, kidMayPreview, kidsFor, pinKids } from '../src/kids.ts';
import { adults } from '../src/model.ts';
import { hashPin, parseRecord, verifyPin } from '../src/pin.ts';
import type { Hass, HassEntity } from '../src/types.ts';

const person = (id: string, name: string, user?: string): HassEntity =>
  ({ entity_id: `person.${id}`, state: 'home', attributes: { friendly_name: name, ...(user ? { user_id: user } : {}) }, last_changed: '', last_updated: '' });
const hass = (): Hass => ({
  states: Object.fromEntries([person('alex', 'Alex Example', 'u1'), person('kai', 'Kai', 'u2'), person('kiosk_example', 'Kiosk', 'u3')].map((e) => [e.entity_id, e])),
  config: { time_zone: 'UTC', unit_system: { temperature: '°C' } },
}) as unknown as Hass;
const PEOPLE = [{ entity: 'person.alex' }, { entity: 'person.kai' }, { name: 'Noor Example' }, { entity: 'person.kiosk_example' }];
const KIDS = { limit: 2, find: true, unrated: false };

test('pinKids: by entity and by name only; YAML adults, the kid-safe login and unknown keys are left out', () => {
  const h = hass();
  applyConfig({ kidSafeUsers: ['Kiosk'], people: PEOPLE, pinKids: ['person.kai', 'name:noor-example', 'person.kiosk_example', 'name:nobody'] });
  assert.deepEqual(pinKids(h).map((k) => [k.id, k.name, k.initial]), [['person.kai', 'Kai', 'K'], ['name:noor-example', 'Noor', 'N']]);
  applyConfig({ kidSafeUsers: ['Kiosk'], people: PEOPLE, adults: ['person.kai'], pinKids: ['person.kai', 'name:noor-example'] });
  assert.deepEqual(pinKids(h).map((k) => k.id), ['name:noor-example'], 'a person the YAML names an adult is a grown-up');
  applyConfig({ pinKids: 'person.kai' as unknown as string[], people: PEOPLE });
  assert.deepEqual(pinKids(h), [], 'a YAML value that is not a list gives none');
  applyConfig(undefined);
});

test('the kid-safe login’s own person is never a PIN kid, even when the list names the user and not the person', () => {
  const h = { ...hass(), user: { id: 'u2', name: 'Wall tablet', is_admin: false } } as Hass;
  applyConfig({ kidSafeUsers: ['Wall tablet'], people: PEOPLE, pinKids: ['person.kai'] });
  assert.deepEqual(pinKids(h), []);
  applyConfig(undefined);
});

test('a removed kid gains a login: they are on the default adults list with no PIN, and their old kid PIN does not verify', () => {
  const h = hass();
  const rec = parseRecord({ v: 1, pins: {}, lock: { fails: 0, until: 0 }, kidPins: { 'person.kai': hashPin('1470', 50) } });
  applyConfig({ kidSafeUsers: ['Kiosk'], people: PEOPLE, pinKids: [] });
  assert.ok(adults(h).some((a) => a.id === 'person.kai'));
  assert.equal(rec.pins['person.kai'], undefined);
  assert.ok(!verifyPin('1470', rec.pins['person.kai'], 50), 'the adult check reads pins only');
  assert.ok(verifyPin('1470', rec.kidPins?.['person.kai'], 50), 'the hash is kept for when the kid PIN comes back');
  applyConfig(undefined);
});

test('kidsFor: a kid’s own limit, higher, lower, nothing, or the house’s when unset', () => {
  const arr = { quality: 'hd' as const, sonarr: {}, radarr: {}, limits: { 'name:kai': 3, 'name:noor': 1, 'name:ari': 0 } };
  assert.equal(kidsFor(KIDS, arr, null), KIDS);
  assert.equal(kidsFor(KIDS, arr, 'name:kai').limit, 3);
  assert.equal(kidsFor(KIDS, arr, 'name:noor').limit, 1);
  assert.equal(kidsFor(KIDS, arr, 'name:ari').limit, 0);
  assert.equal(kidsFor(KIDS, arr, 'name:jules'), KIDS);
  assert.equal(kidsFor(KIDS, undefined, 'name:kai'), KIDS);
  assert.deepEqual([kidsFor(KIDS, arr, 'name:kai').find, kidsFor(KIDS, arr, 'name:kai').unrated], [true, false], 'find and unrated follow the house');
});

test('kidMayAdd and kidMayPreview: within the kid’s limit, above it, and never a quality other than the default', () => {
  applyConfig({ arr: { quality: 'hd', sonarr: {}, radarr: {}, limits: { 'name:kai': 3 } } });
  assert.ok(kidMayAdd('name:kai', 'PG-13', 'hd', 'hd'));
  assert.ok(!kidMayAdd('name:kai', 'R', 'hd', 'hd'));
  assert.ok(!kidMayAdd('name:kai', 'PG', '4k', 'hd'));
  assert.ok(!kidMayAdd('name:noor', 'PG-13', 'hd', 'hd'), 'no limit of their own: the house’s PG');
  assert.ok(kidMayPreview('name:kai', 'PG-13'));
  assert.ok(!kidMayPreview('name:kai', 'R'));
  applyConfig(undefined);
});
