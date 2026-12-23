// PIN kids (src/kids.ts, I-059) and each kid's own limit (I-043).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { chorePeople, kidMayAdd, kidMayPreview, kidsFor, meKey, NO_KEY, padFits, pinKids, pinRole, pinRows, pinWhy } from '../src/kids.ts';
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

test('a removed PIN kid with a login is not on the default grown-ups list, though a tablet’s own People list still holds them', () => {
  const h = hass();
  const own = [{ entity: 'person.alex' }, { entity: 'person.kai' }];
  applyConfig({ people: own, pinKids: [], removedKids: ['person.kai'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.alex']);
  assert.equal(pinRole(h, 'person.kai'), undefined, 'neither a grown-up nor a kid');
  applyConfig({ people: own, pinKids: [], removedKids: ['person.kai'], adults: ['person.kai'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.kai'], 'the YAML `adults` still decides');
  applyConfig({ people: own, pinKids: [] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.alex', 'person.kai'], 'added again: the mark is gone');
  applyConfig(undefined);
});

test('pinRole and padFits: a pad that picked a grown-up no longer fits once they are a PIN kid, and the other way round', () => {
  const h = hass();
  const pad = (kid: boolean, may = true) => ({ person: 'person.kai', kid, may: () => may });
  applyConfig({ kidSafeUsers: ['Kiosk'], people: PEOPLE });
  assert.equal(pinRole(h, 'person.kai'), 'adult');
  assert.equal(padFits(h, pad(false)), true);
  assert.equal(padFits(h, pad(true)), false);
  applyConfig({ kidSafeUsers: ['Kiosk'], people: PEOPLE, pinKids: ['person.kai'] });
  assert.equal(pinRole(h, 'person.kai'), 'kid');
  assert.equal(padFits(h, pad(false)), false);
  assert.equal(padFits(h, pad(true)), true);
  assert.equal(padFits(h, pad(true, false)), false, 'a kid this pad does not take');
  assert.equal(pinRole(h, 'name:noor-example'), undefined);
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

test('pinRows: a row for each person on Now in order, then grown-ups not on Now, with what each is', () => {
  const h = hass();
  h.states['person.sam'] = person('sam', 'Sam Example'); // no login
  applyConfig({ kidSafeUsers: ['Kiosk'], people: [{ entity: 'person.alex' }, { entity: 'person.kai' }, { name: 'Noor' }, { entity: 'person.sam' }, { name: 'Кай' }], pinKids: ['name:noor'] });
  const rows = pinRows(h);
  assert.deepEqual(rows.map((r) => [r.key, r.kind, r.pick]), [['person.alex', 'adult', true], ['person.kai', 'adult', true], ['name:noor', 'kid', false], ['person.sam', 'none', true], ['name:', 'none', false]]);
  assert.equal(rows[3].why, 'No Home Assistant login is linked to them.');
  assert.equal(rows[4].why, NO_KEY, 'a name with no letter A to Z or digit: no button');
  assert.deepEqual(rows.map((r) => r.login), [true, true, false, false, false]);
  applyConfig({ kidSafeUsers: ['Kiosk'], people: [{ entity: 'person.kai' }, { name: 'Noor' }], adults: ['person.alex'] });
  const yaml = pinRows(h);
  assert.deepEqual(yaml.map((r) => [r.key, r.kind, r.onNow, r.pick]), [['person.kai', 'none', true, true], ['name:noor', 'none', true, true], ['person.alex', 'yaml', false, false]]);
  assert.equal(yaml[0].why, 'Not in `adults` in the YAML settings.');
  assert.equal(yaml[1].why, 'Listed by name only, with no Home Assistant login.');
  applyConfig(undefined);
});

test('pinWhy: each reason; the kid-safe login gets its own and no button', () => {
  const h = hass();
  h.states['person.sam'] = person('sam', 'Sam');
  applyConfig({ kidSafeUsers: ['Kiosk'], people: [{ entity: 'person.kiosk_example' }] });
  assert.equal(pinWhy(h, 'person.kiosk_example', 'Kiosk'), 'This is the tablet’s own login.');
  assert.deepEqual(pinRows(h).find((r) => r.key === 'person.kiosk_example')?.pick, false);
  assert.equal(pinWhy(h, undefined, 'Noor'), 'Listed by name only, with no Home Assistant login.');
  assert.equal(pinWhy(h, 'person.sam', 'Sam'), 'No Home Assistant login is linked to them.');
  applyConfig({ adults: ['person.alex'] });
  assert.equal(pinWhy(h, 'person.sam', 'Sam'), 'Not in `adults` in the YAML settings.');
  applyConfig(undefined);
});

test('chorePeople: the people on Now with a key, then grown-ups not on Now; not the kid-safe login, nobody hidden, no name without a key', () => {
  const h = hass();
  h.states['person.sam'] = person('sam', 'Sam Example', 'u4');
  applyConfig({ kidSafeUsers: ['Kiosk'], people: [...PEOPLE, { name: '\u041a\u0430\u0439' }], adults: ['person.alex', 'person.sam'] });
  assert.deepEqual(chorePeople(h).map((p) => [p.key, p.name, p.full, p.initial]), [
    ['person.alex', 'Alex', 'Alex Example', 'A'], ['person.kai', 'Kai', 'Kai', 'K'], ['name:noor-example', 'Noor', 'Noor Example', 'N'], ['person.sam', 'Sam', 'Sam Example', 'S']]);
  applyConfig({ kidSafeUsers: ['Kiosk'], people: PEOPLE, hide: ['person.kai'] });
  assert.deepEqual(chorePeople(h).map((p) => p.key), ['person.alex', 'name:noor-example']);
  applyConfig(undefined);
});

test('meKey: on the kid-safe login the grown-up, else the signed-in kid, else nobody; elsewhere the linked person, when listed', () => {
  const h = { ...hass(), user: { id: 'u1', name: 'Alex', is_admin: false } } as Hass;
  applyConfig({ kidSafeUsers: ['Kiosk'], people: PEOPLE });
  assert.equal(meKey(h, { kidSafe: true, adult: 'person.alex', kid: null }), 'person.alex', 'a grown-up’s PIN');
  assert.equal(meKey(h, { kidSafe: true, adult: null, kid: 'name:noor-example' }), 'name:noor-example', 'a signed-in kid');
  assert.equal(meKey(h, { kidSafe: true, adult: null, kid: null }), null, 'the sign-in time ended: never the login’s own person');
  assert.equal(meKey(h, { kidSafe: false, adult: null, kid: null }), 'person.alex', 'a linked login');
  assert.equal(meKey({ ...h, user: { id: 'nobody', name: 'x', is_admin: true } }, { kidSafe: false, adult: null, kid: null }), null, 'an unlinked login');
  assert.equal(meKey({ ...h, user: undefined }, { kidSafe: false, adult: null, kid: null }), null);
  applyConfig({ kidSafeUsers: ['Kiosk'], people: PEOPLE, hide: ['person.alex'] });
  assert.equal(meKey(h, { kidSafe: false, adult: null, kid: null }), null, 'linked but hidden');
  applyConfig(undefined);
});

test('a hidden name-only PIN kid is in neither pinKids() nor chorePeople(), and is again after Show (I-082)', () => {
  const h = hass();
  const cfg = { kidSafeUsers: ['Kiosk'], people: PEOPLE, pinKids: ['name:noor-example'] };
  applyConfig({ ...cfg, hide: ['name:noor-example'] });
  assert.deepEqual(pinKids(h), []);
  assert.ok(!chorePeople(h).some((p) => p.key === 'name:noor-example'));
  applyConfig(cfg);
  assert.deepEqual(pinKids(h).map((k) => k.id), ['name:noor-example']);
  assert.ok(chorePeople(h).some((p) => p.key === 'name:noor-example'));
  applyConfig(undefined);
});
