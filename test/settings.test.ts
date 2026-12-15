import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editMode, effective, mergeSection, validate, ART_DEFAULTS } from '../src/settings.ts';

test('validate keeps known keys in range and drops the rest', () => {
  const v = validate({
    night: { fromHour: 22, toHour: 6, idleMinutes: 5 }, lowBattery: 30, fridgeDoorMinutes: 0, cooktopAlertMinutes: 90,
    kidSafeUsers: [], adults: ['person.x'], updateSensor: 'sensor.evil', extra: 1,
    calendars: [{ entity: 'calendar.family', color: '#e07', label: 'Family', chore: false, x: 1 }, { entity: 'light.x' }, 'bad'],
    names: { 'light.porch': ' Porch ', 'bad key!': 'x', 'switch.a': 5 },
    hide: ['media_player.*_group', 'DROP TABLE', 3],
  }, 'house');
  assert.deepEqual(v, {
    night: { fromHour: 22, toHour: 6, idleMinutes: 5 }, lowBattery: 30, cooktopAlertMinutes: 90,
    calendars: [{ entity: 'calendar.family', color: '#e07', label: 'Family', chore: false }],
    names: { 'light.porch': 'Porch' }, hide: ['media_player.*_group'],
  });
});

test('validate: who is kid-safe or an adult can never come from a stored layer', () => {
  for (const layer of ['house', 'tablet'] as const) {
    const v = validate({ kidSafeUsers: [], adults: ['person.kid'], settingsAdults: ['person.kid'], updateSensor: 'x' }, layer) as Record<string, unknown>;
    assert.deepEqual(Object.keys(v), [], layer);
  }
});

test('validate: the tablet layer can not change how long adult mode lasts', () => {
  assert.equal(validate({ grownUpSeconds: 600 }, 'house').grownUpSeconds, 600);
  assert.equal(validate({ grownUpSeconds: 600 }, 'tablet').grownUpSeconds, undefined);
  assert.equal(validate({ grownUpSeconds: 99999 }, 'house').grownUpSeconds, undefined, 'out of range');
});

test('validate: garbage in, nothing out', () => {
  for (const raw of [null, undefined, 'x', 3, [], [{}]]) assert.deepEqual(validate(raw, 'house'), {});
});

test('validate: art fills defaults and checks the style term', () => {
  assert.deepEqual(validate({ art: { enabled: true } }, 'house').art, { ...ART_DEFAULTS, enabled: true });
  const a = validate({ art: { enabled: true, rate: 6, source: 'met', style: 'Japanese prints', idleMinutes: 15 } }, 'house').art!;
  assert.equal(a.rate, 6); assert.equal(a.source, 'met'); assert.equal(a.style, 'custom:Japanese prints'); assert.equal(a.fit, 'contain'); assert.equal(a.idleMinutes, 15);
  assert.equal(validate({ art: { style: '<script>' } }, 'house').art!.style, ART_DEFAULTS.style);
  assert.equal(validate({ art: { style: 'landscape', fit: 'cover' } }, 'house').art!.style, 'landscapes'); // old free text migrates
  assert.equal(validate({ art: { fit: 'cover' } }, 'house').art!.fit, 'cover');
  assert.equal(validate({ art: { fit: 'stretch' } }, 'house').art!.fit, 'contain');
  assert.equal(validate({ art: { rate: 'secondly' } }, 'house').art!.rate, ART_DEFAULTS.rate);
  assert.equal(validate({ art: { source: 'cma' } }, 'house').art!.source, 'cma');
  assert.equal(validate({ art: { source: 'evil.example' } }, 'house').art!.source, 'auto');
  assert.equal(ART_DEFAULTS.source, 'auto');
});

test('effective: tablet beats house beats YAML; night and art merge key by key', () => {
  const yaml = { lowBattery: 40, night: { fromHour: 21, toHour: 6, idleMinutes: 3 }, kidSafeUsers: ['Kiosk'] };
  const e = effective(yaml, { lowBattery: 25, night: { fromHour: 22, toHour: 6, idleMinutes: 3 }, art: { ...ART_DEFAULTS, enabled: true } }, { lowBattery: 15, art: { ...ART_DEFAULTS, style: 'abstract' } });
  assert.equal(e.lowBattery, 15);
  assert.equal(e.night!.fromHour, 22);
  assert.deepEqual(e.kidSafeUsers, ['Kiosk'], 'YAML-only keys untouched');
  assert.equal(e.art!.style, 'abstract');
  assert.equal(e.art!.enabled, false, 'the tablet art object (with defaults) wins whole keys it carries');
  assert.equal(effective(yaml, {}, {}).lowBattery, 40, 'reset: back to YAML');
});

test('mergeSection: keeps the other sections someone else saved', () => {
  const latest = { lowBattery: 20, names: { 'light.a': 'A' } };
  assert.deepEqual(mergeSection(latest, { hide: ['light.b'] }, 'house'), { lowBattery: 20, names: { 'light.a': 'A' }, hide: ['light.b'] });
  assert.deepEqual(mergeSection('garbage', { lowBattery: 10 }, 'house'), { lowBattery: 10 });
});

test('editMode: admins edit the house; the kid-safe login edits its own layer only with a settings adult\'s PIN', () => {
  const base = { isAdmin: false, kidLogin: false, adultActive: false, adultBy: null, settingsAdults: ['person.dad'] };
  assert.equal(editMode({ ...base, isAdmin: true }), 'house');
  assert.equal(editMode(base), 'read');
  assert.equal(editMode({ ...base, kidLogin: true }), 'hidden');
  assert.equal(editMode({ ...base, kidLogin: true, adultActive: true, adultBy: 'person.mum' }), 'read', 'not a settings adult');
  assert.equal(editMode({ ...base, kidLogin: true, adultActive: true, adultBy: 'person.dad' }), 'tablet');
});
