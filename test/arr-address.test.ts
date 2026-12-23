// The address entries (v0.43.0): which address is used and offered, for an old package and a new one, and the exact
// websocket messages that make, change and clear an entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARR, arrAddress, arrOld, arrOldPackage, arrSetup, saveArrAddress } from '../src/arr.ts';

const URL_ID = 'input_text.family_dash_sonarr_url';
const ADDR_ID = 'input_text.family_dash_sonarr_address';
const NEW_HELPER = { unit_of_measurement: 'before v0.43.0' };

/** `old`: the old helper (absent when undefined), `entry`: the address entry. */
function hass(old?: { state: string; attributes?: object }, entry?: { attributes?: object }, items: Array<{ id: string }> = [], sent: unknown[] = []) {
  const states: Record<string, unknown> = {};
  if (old) states[URL_ID] = { state: old.state, attributes: old.attributes ?? {} };
  if (entry) states[ADDR_ID] = { state: 'unknown', attributes: entry.attributes ?? {} };
  return {
    states, services: { rest_command: Object.fromEntries(Object.values(ARR).map((c) => [c, {}])) },
    async callWS(msg: Record<string, unknown>) { sent.push(msg); return msg.type === 'input_text/list' ? items : {}; },
  } as any;
}

const at = (url: string) => ({ attributes: { unit_of_measurement: url } });

test('old package: the old helper is used; the entry is only saved', () => {
  const a = arrAddress(hass({ state: 'http://old.example/' }), 'sonarr');
  assert.deepEqual(a, { used: 'http://old.example', saved: null, before: 'http://old.example', offer: 'http://old.example' });
  const b = arrAddress(hass({ state: 'http://old.example' }, at('http://new.example')), 'sonarr');
  assert.deepEqual(b, { used: 'http://old.example', saved: 'http://new.example', before: 'http://old.example', offer: null });
  assert.equal(arrOldPackage(hass({ state: '' }), 'sonarr'), true);
});

test('new package: only the entry is used; the old helper is offered until an entry exists', () => {
  const before = arrAddress(hass({ state: 'http://old.example', attributes: NEW_HELPER }), 'sonarr');
  assert.deepEqual(before, { used: null, saved: null, before: 'http://old.example', offer: 'http://old.example' });
  const saved = arrAddress(hass({ state: 'http://old.example', attributes: NEW_HELPER }, at('http://new.example/')), 'sonarr');
  assert.deepEqual(saved, { used: 'http://new.example', saved: 'http://new.example', before: 'http://old.example', offer: null });
  // cleared: the entry is there without an address, so the old helper (which any user can set) is not offered again
  const cleared = arrAddress(hass({ state: 'http://old.example', attributes: NEW_HELPER }, {}), 'sonarr');
  assert.deepEqual(cleared, { used: null, saved: null, before: 'http://old.example', offer: null });
});

test('no old helper counts as a new package', () => {
  const h = hass(undefined, at('http://new.example'));
  assert.equal(arrOldPackage(h, 'sonarr'), false);
  assert.deepEqual(arrAddress(h, 'sonarr'), { used: 'http://new.example', saved: 'http://new.example', before: null, offer: null });
  assert.deepEqual(arrAddress(hass(), 'sonarr'), { used: null, saved: null, before: null, offer: null });
});

test('a bad address in either place counts as none', () => {
  const a = arrAddress(hass({ state: 'ftp://nas', attributes: NEW_HELPER }, at('nas:8989')), 'sonarr');
  assert.deepEqual(a, { used: null, saved: null, before: null, offer: null });
  assert.equal(arrAddress(hass({ state: 'javascript:alert(1)' }), 'sonarr').used, null);
});

test('setup is ready on the address the package uses; an old package asks for the installer line', () => {
  const oldPkg = hass({ state: 'http://old.example' });
  assert.equal(arrSetup(oldPkg).sonarr, 'ready');
  assert.equal(arrOld(oldPkg), true);
  const moved = hass({ state: 'http://old.example', attributes: NEW_HELPER });
  moved.states['input_text.family_dash_radarr_url'] = { state: '', attributes: NEW_HELPER };
  assert.equal(arrSetup(moved).sonarr, 'noaddress');
  assert.equal(arrOld(moved), false);
  const saved = hass({ state: '', attributes: NEW_HELPER }, at('http://new.example'));
  assert.equal(arrSetup(saved).sonarr, 'ready');
  assert.equal(arrOld(saved), false);
});

const FIELDS = { name: 'Family dash Sonarr address', icon: 'mdi:television-classic', max: 255 };

test('save: makes an entry, changes it and clears it with exactly these messages', async () => {
  let sent: unknown[] = [];
  await saveArrAddress(hass(undefined, undefined, [], sent), 'sonarr', 'http://nas.example');
  assert.deepEqual(sent, [{ type: 'input_text/list' }, { type: 'input_text/create', ...FIELDS, unit_of_measurement: 'http://nas.example' }]);
  const there = [{ id: 'family_dash_sonarr_address' }];
  sent = [];
  await saveArrAddress(hass(undefined, undefined, there, sent), 'sonarr', 'http://other.example');
  assert.deepEqual(sent[1], { type: 'input_text/update', input_text_id: 'family_dash_sonarr_address', ...FIELDS, unit_of_measurement: 'http://other.example' });
  sent = [];
  await saveArrAddress(hass(undefined, undefined, there, sent), 'sonarr', '');
  assert.deepEqual(sent[1], { type: 'input_text/update', input_text_id: 'family_dash_sonarr_address', ...FIELDS });
  sent = [];
  await saveArrAddress(hass(undefined, undefined, [], sent), 'sonarr', '');
  assert.deepEqual(sent, [{ type: 'input_text/list' }]); // nothing to clear
  sent = [];
  await saveArrAddress(hass(undefined, undefined, [], sent), 'radarr', 'http://nas.example');
  assert.deepEqual(sent[1], { type: 'input_text/create', name: 'Family dash Radarr address', icon: 'mdi:movie-open-outline', max: 255, unit_of_measurement: 'http://nas.example' });
});

test('save: a refusal goes to the caller', async () => {
  const h = hass();
  h.callWS = async () => { throw { code: 'unauthorized' }; };
  await assert.rejects(saveArrAddress(h, 'sonarr', 'http://nas.example'));
});
