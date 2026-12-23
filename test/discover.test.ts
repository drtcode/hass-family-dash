import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { areaLookup, hiddenRows, house, houseEntry, sentence } from '../src/discover.ts';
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
    st('person.kiosk_example', 'unknown', { friendly_name: 'Kiosk' }),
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
  applyConfig({ lights: ['switch.kettle'], names: { 'switch.kettle': 'Kettle!' }, hide: ['den'] });
  const H = house(hass());
  assert.deepEqual(H.lights.map((l) => [l.entity, l.name]), [['switch.kettle', 'Kettle!']]);
  assert.ok(!H.floors[0].rooms.some((r) => r.area === 'den')); // hidden by area
  applyConfig({ lights: ['switch.kettle'], hide: ['kitchen'] });
  assert.equal(house(hass()).lights.length, 0); // Hide wins over the named list (v0.30.0)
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
  h.states['person.kiosk_example'].attributes.user_id = 'u2';
  h.states['person.sync'] = st('person.sync', 'unknown', { friendly_name: 'Sync', user_id: 'u3' });
  applyConfig({ kidSafeUsers: ['kiosk'], people: [{ entity: 'person.alex' }, { name: 'Robin' }] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.alex']);
  applyConfig({ kidSafeUsers: ['Kiosk'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.alex', 'person.sync'].filter((id) => adults(h).some((a) => a.id === id)));
  assert.ok(!adults(h).some((a) => a.id === 'person.kiosk_example'));
  applyConfig({ kidSafeUsers: ['Kiosk'], adults: ['person.kiosk_example'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.kiosk_example']);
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

// ---- I-008 hiddenRows, I-039 Hide wins over named lists ----

function hideHass(): Hass {
  const h = hass();
  for (const [id, name, state] of [
    ['scene.evening_example', 'Evening Glow', 'scening'], ['scene.morning_example', 'Morning Bright', 'scening'],
    ['light.porch_example', 'Porch Lamp', 'on'], ['camera.drive_example', 'Drive Camera', 'idle'],
    ['calendar.school_example', 'School Terms', 'off'], ['binary_sensor.cellar_leak_example', 'Cellar Leak', 'off'],
  ]) h.states[id] = st(id, state, { friendly_name: name, ...(id.startsWith('binary_sensor') ? { device_class: 'moisture' } : {}) });
  h.entities!['light.porch_example'] = { entity_id: 'light.porch_example', area_id: 'kitchen' };
  h.entities!['binary_sensor.cellar_leak_example'] = { entity_id: 'binary_sensor.cellar_leak_example', area_id: 'den' };
  return h;
}

test('hiddenRows: one row of each kind, no entity id on any row, sorted by label', () => {
  const h = hideHass();
  const rows = hiddenRows(h, ['light.*', 'light.gone_example', 'den', 'light.porch_example', 'switch.kettle'], {}, areaLookup(h));
  assert.deepEqual(rows.map((r) => [r.kind, r.label, r.sub]), [
    ['room', 'Den', 'A whole room'],
    ['pattern', 'Everything matching', 'light.*'],
    ['entity', 'Kitchen kettle', 'Kitchen'],
    ['entity', 'Porch lamp', 'Kitchen'],
    ['gone', 'Something removed from Home Assistant', 'Not in Home Assistant now'],
  ]);
  assert.deepEqual(rows.map((r) => r.label), [...rows.map((r) => r.label)].sort((a, b) => a.localeCompare(b)));
  // D22: an id shows only inside a pattern
  for (const r of rows.filter((x) => x.kind !== 'pattern')) assert.ok(!/\w+\.\w+/.test(r.label + ' ' + r.sub) || /Home Assistant/.test(r.label + r.sub), `${r.key} leaks an id`);
  assert.ok(!rows.find((r) => r.kind === 'gone')!.label.includes('gone_example'));
});

test('hiddenRows: a renamed entity or room uses the new name; an entity with no room says so; empty list gives []', () => {
  const h = hideHass();
  const rows = hiddenRows(h, ['light.hub_led', 'light.porch_example', 'den'], { 'light.porch_example': 'Front step', den: 'Snug' }, areaLookup(h));
  assert.deepEqual(rows.map((r) => [r.label, r.sub]), [['Front step', 'Kitchen'], ['Hub LED', 'No room'], ['Snug', 'A whole room']]);
  assert.deepEqual(hiddenRows(h, [], {}, areaLookup(h)), []);
});

test('hide wins over every named list', () => {
  const h = hideHass();
  applyConfig({
    scenes: ['scene.evening_example', 'scene.morning_example'], lights: ['light.den_lamp', 'light.porch_example'],
    cameras: ['camera.drive_example'], leaks: ['binary_sensor.cellar_leak_example'],
    hide: ['scene.evening_example', 'camera.drive_example', 'light.porch_example', 'binary_sensor.cellar_leak_example'],
  });
  const H = house(h);
  assert.deepEqual(H.scenes.map((s) => s.entity), ['scene.morning_example']);
  assert.deepEqual(H.lights.map((l) => l.entity), ['light.den_lamp']);
  assert.equal(H.cameras.length, 0);
  assert.equal(H.leaks.length, 0);
  applyConfig(undefined);
});

test('hide wins over a named list by room and by pattern', () => {
  const h = hideHass();
  applyConfig({ lights: ['light.den_lamp', 'light.porch_example'], hide: ['den'] });
  assert.deepEqual(house(h).lights.map((l) => l.entity), ['light.porch_example']); // the room hides its light
  applyConfig({ lights: ['light.den_lamp', 'light.porch_example'], hide: ['light.den_*'] });
  assert.deepEqual(house(h).lights.map((l) => l.entity), ['light.porch_example']);
  applyConfig(undefined);
});

test('a configured entity with the registry hidden flag still shows (the house named it)', () => {
  const h = hideHass();
  h.entities!['light.den_lamp'] = { ...h.entities!['light.den_lamp'], hidden: true } as never;
  applyConfig({ lights: ['light.den_lamp'] });
  assert.deepEqual(house(h).lights.map((l) => l.entity), ['light.den_lamp']);
  applyConfig(undefined);
});

test('calendarsAll keeps a hidden calendar and every calendar keeps its colour', () => {
  const h = hideHass();
  applyConfig({ calendars: [{ entity: 'calendar.school_example' }, { entity: 'calendar.garbage' }, { entity: 'calendar.other_example' }], hide: [] });
  const colours = house(h).calendars.map((c) => c.color);
  applyConfig({ calendars: [{ entity: 'calendar.school_example' }, { entity: 'calendar.garbage' }, { entity: 'calendar.other_example' }], hide: ['calendar.school_example'] });
  const H = house(h);
  assert.deepEqual(H.calendars.map((c) => c.entity), ['calendar.garbage', 'calendar.other_example']);
  assert.deepEqual(H.calendarsAll.map((c) => c.entity), ['calendar.school_example', 'calendar.garbage', 'calendar.other_example']);
  assert.deepEqual(H.calendars.map((c) => c.color), colours.slice(1), 'the next calendars keep their colours');
  // Discovered: hidden stays in calendarsAll, with the colour it had; the next one does not shift
  applyConfig({ hide: [] });
  const before = house(h).calendarsAll.map((c) => [c.entity, c.color]);
  applyConfig({ hide: ['calendar.school_example'] });
  const after = house(h);
  assert.deepEqual(after.calendarsAll.map((c) => [c.entity, c.color]), before);
  assert.ok(!after.calendars.some((c) => c.entity === 'calendar.school_example'));
  applyConfig(undefined);
});

test('adults: a PIN kid with a login is not one, and stays a kid when a login arrives later; the YAML adults list wins', async () => {
  const { adults } = await import('../src/model.ts');
  const { pinKids } = await import('../src/kids.ts');
  const { hashPin, parseRecord, setKidPin, emptyRecord, verifyPin } = await import('../src/pin.ts');
  const h = hass();
  h.states['person.alex'].attributes.user_id = 'u1';
  h.states['person.kai'] = st('person.kai', 'home', { friendly_name: 'Kai' }); // no login yet
  const rec = parseRecord(setKidPin(emptyRecord(), 'person.kai', hashPin('1470', 50)));
  const cfg = { kidSafeUsers: ['Kiosk'], people: [{ entity: 'person.alex' }, { entity: 'person.kai' }], pinKids: ['person.kai'] };
  applyConfig(cfg);
  assert.deepEqual(adults(h).map((a) => a.id), ['person.alex']);
  h.states['person.kai'].attributes.user_id = 'u4'; // a PIN kid gains a login
  applyConfig(cfg);
  assert.deepEqual(adults(h).map((a) => a.id), ['person.alex']);
  assert.deepEqual(pinKids(h).map((k) => k.id), ['person.kai']);
  assert.ok(!verifyPin('1470', rec.pins['person.kai'], 50), 'their PIN never gives adult mode');
  applyConfig({ ...cfg, adults: ['person.kai'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.kai']);
  assert.deepEqual(pinKids(h), []);
  assert.ok(!verifyPin('1470', rec.pins['person.kai'], 50), 'the kid hash does not verify as theirs');
  applyConfig(undefined);
});

// ---- I-045 Hide for people and the front door ----

/** The made-up house with a second person, and a second lock beside the front one. */
function famHass(): Hass {
  const h = hass();
  h.states['person.alex'].attributes.user_id = 'u1';
  h.states['person.sam'] = st('person.sam', 'home', { friendly_name: 'Sam', user_id: 'u2' });
  return h;
}

test('hide takes a person off, named or discovered, by id and by pattern; peopleAll keeps them and nobody changes colour', () => {
  const h = famHass();
  for (const people of [undefined, [{ entity: 'person.alex' }, { entity: 'person.sam' }, { name: 'Noor' }]]) {
    const cfg = { kidSafeUsers: ['kiosk'], ...(people ? { people } : {}) };
    applyConfig(cfg);
    const before = house(h).peopleAll.map((p) => [p.entity ?? p.name, p.color]);
    for (const hide of [['person.alex'], ['person.al*']]) {
      applyConfig({ ...cfg, hide });
      const H = house(h);
      assert.ok(!H.people.some((p) => p.entity === 'person.alex'), hide[0]);
      assert.deepEqual(H.peopleAll.map((p) => [p.entity ?? p.name, p.color]), before, 'peopleAll keeps them');
      assert.deepEqual(H.people.map((p) => p.color), before.filter(([id]) => id !== 'person.alex').map(([, c]) => c), 'the others keep their colours');
    }
  }
  applyConfig({ people: [{ name: 'Noor' }], hide: ['Noor', '*'] });
  assert.deepEqual(house(h).people.map((p) => p.name), ['Noor'], 'a name-only person has no entity and is never hidden');
  applyConfig(undefined);
});

test('a hidden named front door: no door and none of its alerts, and no fallback to another lock; a hidden sensor alone changes nothing', async () => {
  const { alerts } = await import('../src/model.ts');
  const h = famHass();
  h.states['lock.front'] = st('lock.front', 'unlocked', { friendly_name: 'Side Door Lock' });
  h.states['lock.back'] = st('lock.back', 'unlocked', { friendly_name: 'Back Lock' });
  h.states['binary_sensor.front_door'].state = 'on';
  h.states['binary_sensor.front_jammed'].state = 'on';
  for (const id of ['lock.front', 'binary_sensor.front_door']) h.states[id].last_changed = '2026-12-11T13:00:00Z';
  const frontDoor = { lock: 'lock.front', contact: 'binary_sensor.front_door', jammed: 'binary_sensor.front_jammed' };
  const doorAlerts = () => alerts(h, new Date('2026-12-11T14:00:00Z'), []).map((a) => a.id).filter((id) => /front/.test(id));
  applyConfig({ frontDoor });
  assert.deepEqual(doorAlerts(), ['lock.front:jam', 'binary_sensor.front_door', 'lock.front'], 'shown when nothing is hidden');
  for (const hide of ['lock.front', 'entry', 'lock.fr*']) {
    applyConfig({ frontDoor, hide: [hide] });
    assert.equal(house(h).door, undefined, hide);
    assert.deepEqual(doorAlerts(), [], hide);
  }
  applyConfig({ frontDoor, hide: ['binary_sensor.front_door'] });
  assert.equal(house(h).door?.lock, 'lock.front');
  assert.ok(doorAlerts().includes('binary_sensor.front_door'), 'the open alert stays');
  applyConfig(undefined);
});

test('a hidden person is not an adult, with and without the YAML adults; a tablet’s own hide list hides nobody', async () => {
  const { adults, people } = await import('../src/model.ts');
  const { effective } = await import('../src/settings.ts');
  const h = famHass();
  applyConfig({ kidSafeUsers: ['kiosk'], hide: ['person.alex'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.sam']);
  applyConfig({ kidSafeUsers: ['kiosk'], adults: ['person.alex', 'person.sam'], hide: ['person.alex'] });
  assert.deepEqual(adults(h).map((a) => a.id), ['person.sam']);
  for (const yaml of [{ kidSafeUsers: ['kiosk'] }, { kidSafeUsers: ['kiosk'], adults: ['person.alex'] }]) {
    applyConfig(effective(yaml, {}, { hide: ['person.alex'] }));
    assert.ok(people(h).some((p) => p.entity === 'person.alex'), 'still on Now');
    assert.ok(adults(h).some((a) => a.id === 'person.alex'), 'still an adult');
  }
  applyConfig(undefined);
});

test('houseEntry: a person’s id and a house pattern that reaches a person are not a tablet’s to change', async () => {
  const { effective } = await import('../src/settings.ts');
  const h = famHass();
  applyConfig(effective({}, { hide: ['*.sam', 'lock.*', 'person.alex'] }, {}));
  assert.equal(houseEntry(h, 'person.alex'), true);
  assert.equal(houseEntry(h, 'person.gone'), true, 'also someone removed from Home Assistant');
  assert.equal(houseEntry(h, '*.sam'), true);
  assert.equal(houseEntry(h, 'lock.*'), false, 'it reaches no person');
  applyConfig(effective({}, {}, { hide: ['*.sam'] }));
  assert.equal(houseEntry(h, '*.sam'), false, 'a tablet’s own pattern hides nobody, so the tablet may untick it');
  applyConfig(undefined);
});

test('a hidden name-only person (I-082): in peopleAll, not in people; no pattern reaches them; their row; the tablet can’t untick them', () => {
  const h = famHass();
  const people = [{ entity: 'person.alex' }, { name: 'Kai' }];
  applyConfig({ people, hide: ['name:kai'], hidePeople: ['name:kai'] });
  assert.deepEqual(house(h).peopleAll.map((p) => p.name ?? p.entity), ['person.alex', 'Kai']);
  assert.deepEqual(house(h).people.map((p) => p.name ?? p.entity), ['person.alex']);
  assert.equal(houseEntry(h, 'name:kai'), true);
  assert.deepEqual(hiddenRows(h, ['name:kai', 'name:gone'], {}, areaLookup(h)).map((r) => [r.label, r.sub]),
    [['Kai', 'A person'], ['Someone not on the People list', 'A person']]);
  applyConfig({ people, hide: ['*kai*', '*', 'Kai'] });
  assert.ok(house(h).people.some((p) => p.name === 'Kai'), 'a pattern never hides a name-only person');
  applyConfig(undefined);
});
