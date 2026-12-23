// The address entries (v0.43.0): which address is used, what makes a package old, and the exact websocket messages that
// make, change and clear an entry, with the admin's self-signed tick (v0.45.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARR, ARR_INSECURE, SELF_SIGNED, arrAddress, arrOld, arrOldPackage, arrSelfSigned, arrSetup, saveArrEntry } from '../src/arr.ts';

const ADDR_ID = 'input_text.family_dash_sonarr_address';
type Item = { id: string; unit_of_measurement?: string; pattern?: string };

/** `entry`: the address entry's attributes (absent when undefined); `items`: what input_text/list answers. */
function hass(entry?: Record<string, unknown>, items: Item[] = [], sent: unknown[] = []) {
  const states: Record<string, unknown> = {};
  if (entry) states[ADDR_ID] = { state: 'unknown', attributes: entry };
  return {
    states,
    services: { rest_command: Object.fromEntries(Object.values(ARR).flatMap((c) => [[c, {}], [`${c}_insecure`, {}]])) },
    async callWS(msg: Record<string, unknown>) { sent.push(msg); return msg.type === 'input_text/list' ? items : {}; },
  } as any;
}

test('only the address entry holds the address; a bad one counts as none', () => {
  assert.equal(arrAddress(hass({ unit_of_measurement: 'http://new.example/' }), 'sonarr'), 'http://new.example');
  assert.equal(arrAddress(hass({ unit_of_measurement: 'nas:8989' }), 'sonarr'), null);
  assert.equal(arrAddress(hass({}), 'sonarr'), null);
  assert.equal(arrAddress(hass(), 'sonarr'), null);
  assert.equal(arrSetup(hass({ unit_of_measurement: 'http://new.example' })).sonarr, 'ready');
  assert.equal(arrSetup(hass()).sonarr, 'noaddress');
});

test('the self-signed tick is the entry\'s pattern, exactly', () => {
  assert.equal(arrSelfSigned(hass({ pattern: SELF_SIGNED }), 'sonarr'), true);
  for (const pattern of [undefined, null, 'self-signed', '.*']) assert.equal(arrSelfSigned(hass({ pattern }), 'sonarr'), false, String(pattern));
  assert.equal(arrSelfSigned(hass(), 'sonarr'), false);
});

test('old package: its switch is on or off; a removed one, which Home Assistant keeps as unavailable, is not', () => {
  const h = hass({ unit_of_measurement: 'http://new.example' });
  assert.equal(arrOldPackage(h, 'sonarr'), false);
  assert.equal(arrOld(h), false);
  for (const state of ['on', 'off']) {
    h.states[ARR_INSECURE.sonarr] = { state };
    assert.equal(arrOldPackage(h, 'sonarr'), true, state);
    assert.equal(arrOld(h), true, state);
  }
  h.states[ARR_INSECURE.sonarr] = { state: 'unavailable' };
  assert.equal(arrOldPackage(h, 'sonarr'), false);
  assert.equal(arrOld(h), false);
  delete h.services.rest_command[`${ARR.series}_insecure`]; // a package from before the twins counts as old
  assert.equal(arrOld(h), true);
});

const FIELDS = { name: 'Family dash Sonarr address', icon: 'mdi:television-classic', max: 255 };
const ID = 'family_dash_sonarr_address';
const UPDATE = { type: 'input_text/update', input_text_id: ID, ...FIELDS };
const NAS = 'http://nas.example';

async function sends(items: Item[], change: { url?: string; selfSigned?: boolean }): Promise<unknown[]> {
  const sent: unknown[] = [];
  await saveArrEntry(hass(undefined, items, sent), 'sonarr', change);
  assert.deepEqual(sent[0], { type: 'input_text/list' });
  return sent.slice(1);
}

test('save: an update sends the address and the tick, the changed one and the one that was there', async () => {
  const plain = [{ id: ID, unit_of_measurement: NAS }];
  const ticked = [{ id: ID, unit_of_measurement: NAS, pattern: SELF_SIGNED }];
  // make it
  assert.deepEqual(await sends([], { url: NAS }), [{ type: 'input_text/create', ...FIELDS, unit_of_measurement: NAS }]);
  // a new address keeps the tick
  assert.deepEqual(await sends(ticked, { url: 'http://other.example' }), [{ ...UPDATE, unit_of_measurement: 'http://other.example', pattern: SELF_SIGNED }]);
  assert.deepEqual(await sends(plain, { url: 'http://other.example' }), [{ ...UPDATE, unit_of_measurement: 'http://other.example' }]);
  // a tick and an untick keep the address
  assert.deepEqual(await sends(plain, { selfSigned: true }), [{ ...UPDATE, unit_of_measurement: NAS, pattern: SELF_SIGNED }]);
  assert.deepEqual(await sends(ticked, { selfSigned: false }), [{ ...UPDATE, unit_of_measurement: NAS }]);
  // a clear: both go
  assert.deepEqual(await sends(ticked, { url: '' }), [UPDATE]);
  // nothing is made to clear, or for the tick alone
  assert.deepEqual(await sends([], { url: '' }), []);
  assert.deepEqual(await sends([], { selfSigned: true }), []);
});

test('save: Radarr has its own entry; a refusal goes to the caller', async () => {
  const sent: unknown[] = [];
  await saveArrEntry(hass(undefined, [], sent), 'radarr', { url: NAS });
  assert.deepEqual(sent[1], { type: 'input_text/create', name: 'Family dash Radarr address', icon: 'mdi:movie-open-outline', max: 255, unit_of_measurement: NAS });
  const h = hass();
  h.callWS = async () => { throw { code: 'unauthorized' }; };
  await assert.rejects(saveArrEntry(h, 'sonarr', { url: NAS }));
});
