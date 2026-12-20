import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { house, sentence } from '../src/discover.ts';
import { eventShown } from '../src/model.ts';
import type { Hass, HassEntity } from '../src/types.ts';

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '' });

function hass(): Hass {
  const states = Object.fromEntries([
    st('light.den_lamp', 'on', { friendly_name: 'Den Lamp' }),
    st('light.hub_led', 'off', { friendly_name: 'Hub LED' }),
    st('switch.kettle', 'off', { friendly_name: 'Kitchen Kettle' }),
    st('climate.hall', 'heat', { friendly_name: 'Hall Thermostat', current_temperature: 21 }),
    st('lock.front', 'locked', { friendly_name: 'Side Door Lock' }),
    st('binary_sensor.front_door', 'off', { friendly_name: 'Side Door Lock Door', device_class: 'door' }),
    st('binary_sensor.front_jammed', 'off', { friendly_name: 'Side Door Lock Jammed', device_class: 'problem' }),
    st('person.alex', 'home', { friendly_name: 'Alex' }),
    st('person.kiosk', 'unknown', { friendly_name: 'Kiosk' }),
    st('calendar.garbage', 'off', { friendly_name: 'Recycling Days' }),
    st('weather.home', 'sunny'),
  ].map((e) => [e.entity_id, e]));
  return {
    states,
    floors: { ground: { floor_id: 'ground', name: 'Ground Floor', level: 0 } },
    areas: {
      den: { area_id: 'den', name: 'Den', floor_id: 'ground' },
      kitchen: { area_id: 'kitchen', name: 'Kitchen', floor_id: 'ground' },
      ground_general: { area_id: 'ground_general', name: 'Ground Floor General', floor_id: 'ground' },
      entry: { area_id: 'entry', name: 'Side Entry', floor_id: 'ground' },
    },
    devices: { lockdev: { id: 'lockdev', area_id: 'entry' } },
    entities: {
      'light.den_lamp': { entity_id: 'light.den_lamp', area_id: 'den' },
      'light.hub_led': { entity_id: 'light.hub_led', entity_category: 'config' },
      'switch.kettle': { entity_id: 'switch.kettle', area_id: 'kitchen' },
      'climate.hall': { entity_id: 'climate.hall', area_id: 'ground_general' },
      'lock.front': { entity_id: 'lock.front', device_id: 'lockdev' },
      'binary_sensor.front_door': { entity_id: 'binary_sensor.front_door', device_id: 'lockdev' },
      'binary_sensor.front_jammed': { entity_id: 'binary_sensor.front_jammed', device_id: 'lockdev' },
    },
    config: { time_zone: 'UTC', unit_system: { temperature: '°C' } },
  } as unknown as Hass;
}

test('sentence case keeps acronyms, possessives and people', () => {
  assert.equal(sentence('Reading Room TV'), 'Reading room TV');
  assert.equal(sentence("Sam's Bathroom Floor"), 'Sam’s bathroom floor');
  assert.equal(sentence('Office Of Robin', new Set(['robin'])), 'Office of Robin');
});

test('discovers the house with no settings', () => {
  applyConfig({ kidSafeUsers: ['kiosk'] });
  const H = house(hass());
  assert.deepEqual(H.lights.map((l) => l.entity), ['light.den_lamp']); // config entity skipped
  assert.equal(H.climate[0].name, 'Ground floor'); // named after its room, "General" dropped
  assert.equal(H.door?.contact, 'binary_sensor.front_door');
  assert.equal(H.door?.jammed, 'binary_sensor.front_jammed');
  assert.equal(H.door?.name, 'Side door');
  assert.deepEqual(H.people.map((p) => p.entity), ['person.alex']); // the kiosk user isn't a person to show
  assert.equal(H.calendars[0].chore, true);
  assert.equal(H.weather, 'weather.home');
  const rooms = H.floors[0].rooms.map((r) => r.name);
  assert.equal(rooms[0], 'Ground floor'); // the floor's catch-all room comes first
  assert.ok(rooms.includes('Kitchen'));
  const den = H.floors[0].rooms.find((r) => r.area === 'den')!;
  assert.equal(den.toggles[0].name, 'Lamp'); // room name dropped inside the room
});

test('settings pick, rename and hide', () => {
  applyConfig({ lights: ['switch.kettle'], names: { 'switch.kettle': 'Kettle!' }, hide: ['kitchen'] });
  const H = house(hass());
  assert.deepEqual(H.lights.map((l) => [l.entity, l.name]), [['switch.kettle', 'Kettle!']]);
  assert.ok(!H.floors[0].rooms.some((r) => r.area === 'kitchen')); // hidden by area
  applyConfig({ hide: ['light.*'] });
  assert.equal(house(hass()).lights.length, 0);
  applyConfig(undefined);
});

test('air quality joins the room; "High" only with a known unit', async () => {
  const { air } = await import('../src/model.ts');
  applyConfig(undefined);
  const h = hass();
  h.states['sensor.lr_pm25'] = st('sensor.lr_pm25', '41', { device_class: 'pm25', unit_of_measurement: 'µg/m³' });
  h.states['sensor.lr_voc'] = st('sensor.lr_voc', '120', { device_class: 'volatile_organic_compounds_parts', unit_of_measurement: 'ppb' });
  h.entities!['sensor.lr_pm25'] = { entity_id: 'sensor.lr_pm25', area_id: 'den' };
  h.entities!['sensor.lr_voc'] = { entity_id: 'sensor.lr_voc', area_id: 'den' };
  const lr = house(h).floors[0].rooms.find((r) => r.area === 'den')!;
  assert.equal(lr.pm25, 'sensor.lr_pm25');
  assert.equal(lr.voc, 'sensor.lr_voc');
  assert.equal(air(h.states['sensor.lr_pm25'], 'pm25')!.high, true);
  assert.equal(air(h.states['sensor.lr_voc'], 'voc')!.high, false);
  assert.equal(air(st('sensor.x', '999', { device_class: 'volatile_organic_compounds', unit_of_measurement: 'index' }), 'voc')!.high, false);
  assert.equal(air(st('sensor.x', '600', { device_class: 'volatile_organic_compounds', unit_of_measurement: 'µg/m³' }), 'voc')!.high, true);
  assert.equal(air(st('sensor.x', 'unavailable'), 'pm25'), null);
});

test('media kinds: screens, speakers, groups', async () => {
  const { mediaKind } = await import('../src/model.ts');
  assert.equal(mediaKind(st('media_player.tv', 'off', { device_class: 'tv' }), 'Den TV'), 'device');
  assert.equal(mediaKind(st('media_player.p', 'off'), 'Study projector'), 'device');
  assert.equal(mediaKind(st('media_player.s', 'off', { device_class: 'speaker' }), 'Study speaker'), 'speaker');
  assert.equal(mediaKind(st('media_player.g', 'off', { device_class: 'speaker' }), 'Loft speakers'), 'group');
  assert.equal(mediaKind(st('media_player.a', 'off', { device_class: 'speaker' }), 'Every room'), 'group');
  assert.equal(mediaKind(st('media_player.k', 'playing', { group_members: ['media_player.k', 'media_player.b'] }), 'Kitchen'), 'group');
  assert.equal(mediaKind(st('media_player.b', 'playing', { group_members: ['media_player.k', 'media_player.b'], device_class: 'speaker' }), 'Bath'), 'speaker');
});

test('floor icons: registry icon, then name, then level', async () => {
  const { floorIcon } = await import('../src/icons.ts');
  const m = await import('@mdi/js');
  assert.equal(floorIcon({ name: 'Upstairs', icon: 'mdi:home-floor-2' }), m.mdiHomeFloor2);
  assert.equal(floorIcon({ name: 'Outside' }), m.mdiTree);
  assert.equal(floorIcon({ name: 'Basement' }), m.mdiHomeFloorB);
  assert.equal(floorIcon({ name: 'Ground floor', level: 1 }), m.mdiHomeFloor1);
  assert.equal(floorIcon({ name: 'Annex', icon: 'mdi:unknown-thing' }), m.mdiHomeOutline);
});

test('device details: sibling sensors, settings left out (battery kept)', async () => {
  const { deviceDetails, batteries, parseEvents, reading } = await import('../src/model.ts');
  applyConfig(undefined);
  const h = hass();
  h.devices!.heater = { id: 'heater', name: 'Garage heater', area_id: 'kitchen' };
  const add = (id: string, state: string, attrs: Record<string, unknown>, cat?: string) => {
    h.states[id] = st(id, state, attrs);
    h.entities![id] = { entity_id: id, device_id: 'heater', entity_category: cat ?? null };
  };
  add('switch.heater', 'on', { friendly_name: 'Garage heater' });
  add('sensor.heater_power', '1520.4', { friendly_name: 'Garage heater Power', unit_of_measurement: 'W', device_class: 'power' });
  add('sensor.heater_temp', '12.34', { friendly_name: 'Garage heater Temperature', unit_of_measurement: '°C' });
  add('sensor.heater_battery', '88', { friendly_name: 'Garage heater Battery', unit_of_measurement: '%', device_class: 'battery' }, 'diagnostic');
  add('sensor.heater_rssi', '-60', { friendly_name: 'Garage heater RSSI' }, 'diagnostic');
  add('binary_sensor.heater_leak', 'off', { friendly_name: 'Garage heater Leak', device_class: 'moisture' });
  const d = deviceDetails(h, 'switch.heater', 'Heater');
  assert.equal(d.room, 'Kitchen');
  assert.deepEqual(d.readings.map((r) => `${r.name}=${r.value}`), ['Battery=88%', 'Leak=Dry', 'Power=1520 W', 'Temperature=12.3 °C']);
  assert.equal(reading(st('sensor.x', 'unavailable')), 'Offline');

  h.states['sensor.remote_battery'] = st('sensor.remote_battery', '12', { friendly_name: 'Hall Remote Battery', unit_of_measurement: '%', device_class: 'battery' });
  const b = batteries(h);
  assert.equal(b[0].name, 'Hall remote');
  assert.equal(b[0].low, true);
  assert.equal(b.at(-1)!.level, 88);

  const [ev] = parseEvents('calendar.x', [{ summary: 'Swim', start: { dateTime: '2026-12-11T15:30:00Z' }, end: { dateTime: '2026-12-11T16:30:00Z' }, description: 'Goggles', uid: 'u1', recurrence_id: '20261211' }], (s) => new Date(s));
  assert.equal(ev.description, 'Goggles');
  assert.equal(ev.uid, 'u1');
  assert.equal(ev.recurrenceId, '20261211');
});

test('adults: linked people only, never kid-safe users; the setting wins', async () => {
  const { adults } = await import('../src/model.ts');
  const h = hass();
  h.states['person.alex'].attributes.user_id = 'u1';
  h.states['person.kiosk'].attributes.user_id = 'u2';
  h.states['person.sync'] = st('person.sync', 'unknown', { friendly_name: 'Sync', user_id: 'u3' });
  applyConfig({ kidSafeUsers: ['kiosk'], people: [{ entity: 'person.alex' }, { name: 'Robin' }] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.alex']);
  applyConfig({ kidSafeUsers: ['Kiosk'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.alex', 'person.sync'].filter((id) => adults(h).some((a) => a.id === id)));
  assert.ok(!adults(h).some((a) => a.id === 'person.kiosk'));
  applyConfig({ kidSafeUsers: ['Kiosk'], adults: ['person.kiosk'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.kiosk']);
  applyConfig(undefined);
});

test('chore notice uses the event name, nearest day only', async () => {
  const { alerts } = await import('../src/model.ts');
  applyConfig({ kidSafeUsers: ['kiosk'] });
  const now = new Date('2026-03-02T09:00:00Z');
  const ev = (summary: string, day: string) => ({ calendar: 'calendar.garbage', summary, start: new Date(`${day}T00:00:00Z`), end: new Date(`${day}T23:59:00Z`), allDay: true });
  const chore = (evs: ReturnType<typeof ev>[]) => alerts(hass(), now, evs).find((a) => a.id === 'chore');
  assert.equal(chore([ev('Yard waste', '2026-03-03')])?.title, 'Yard waste tomorrow');
  assert.equal(chore([ev('Recycling', '2026-03-03'), ev('Compost cart, trash cart, and recycling', '2026-03-02')])?.title, 'Compost, trash and recycling today');
  assert.equal(chore([ev('Bins', '2026-03-05')]), undefined);
});

test('eventTitle tidies only the events of a chore calendar (v0.24.0 review item 1)', async () => {
  const { eventTitle } = await import('../src/model.ts');
  const h = hass();
  h.states['calendar.family_plans'] = st('calendar.family_plans', 'off', { friendly_name: 'Family plans' });
  const on = (calendar: string, summary: string) => eventTitle(h, { calendar, summary });
  assert.equal(on('calendar.garbage', 'Compost cart, trash cart, and recycling'), 'Compost, trash and recycling'); // chore calendar
  assert.equal(on('calendar.family_plans', 'Compost cart, trash cart, and recycling'), 'Compost cart, trash cart, and recycling'); // not a chore calendar
  assert.equal(on('calendar.family_plans', 'Clean bins and mop'), 'Clean bins and mop');
  assert.equal(on('calendar.unknown_example', 'Clean bins and mop'), 'Clean bins and mop'); // a calendar the house doesn't list
});

test('tidySummary shortens a chore list and leaves other text alone', async () => {
  const { tidySummary } = await import('../src/model.ts');
  assert.equal(tidySummary('Compost cart, trash cart, and recycling'), 'Compost, trash and recycling');
  assert.equal(tidySummary('compost bin, trash bin and recycling'), 'Compost, trash and recycling'); // "bin", no Oxford comma, lower case
  assert.equal(tidySummary('Glass bins, paper bins and cans'), 'Glass, paper and cans'); // plural
  assert.equal(tidySummary('Soccer, piano, and swim'), 'Soccer, piano, and swim'); // a list with neither word: unchanged
  assert.equal(tidySummary('Yard waste'), 'Yard waste'); // one item
  assert.equal(tidySummary('Green bin'), 'Green bin'); // one item, even with "bin"
  assert.equal(tidySummary('Bins'), 'Bins');
  // Ordinary event titles that end in "bin" or "cart" or hold an "and" come back as they were (v0.24.0 review item 1)
  assert.equal(tidySummary('Robin and Sam wash the bins'), 'Robin and Sam wash the bins');
  assert.equal(tidySummary('Take out the bin and recycling'), 'Take out the bin and recycling');
  assert.equal(tidySummary('Buy a new trash can and a bin'), 'Buy a new trash can and a bin');
  assert.equal(tidySummary('Glass bins, paper and cans'), 'Glass bins, paper and cans'); // "paper" has no bin or cart: not a chore list
});

test('eventShown: a calendar the house lists and the filter keeps; a hidden or unlisted one is dropped', () => {
  const listed = ['calendar.family_example', 'calendar.chores_example'];
  const ev = (calendar: string) => ({ calendar });
  assert.equal(eventShown(ev('calendar.family_example'), listed, []), true);
  assert.equal(eventShown(ev('calendar.family_example'), listed, ['calendar.chores_example']), true);
  assert.equal(eventShown(ev('calendar.family_example'), listed, ['calendar.family_example']), false, 'in the filter\'s hidden list');
  assert.equal(eventShown(ev('calendar.hidden_example'), listed, []), false, 'not in the house list (hidden in Settings)');
  assert.equal(eventShown(ev('calendar.family_example'), [], []), false, 'no calendars listed');
});
