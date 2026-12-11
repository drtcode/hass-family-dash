import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { house, sentence } from '../src/discover.ts';
import type { Hass, HassEntity } from '../src/types.ts';

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '' });

function hass(): Hass {
  const states = Object.fromEntries([
    st('light.living_room_lamp', 'on', { friendly_name: 'Living Room Lamp' }),
    st('light.hub_led', 'off', { friendly_name: 'Hub LED' }),
    st('switch.kettle', 'off', { friendly_name: 'Kitchen Kettle' }),
    st('climate.main', 'heat', { friendly_name: 'Main Thermostat', current_temperature: 21 }),
    st('lock.front', 'locked', { friendly_name: 'Front Door Lock' }),
    st('binary_sensor.front_door', 'off', { friendly_name: 'Front Door Lock Door', device_class: 'door' }),
    st('binary_sensor.front_jammed', 'off', { friendly_name: 'Front Door Lock Jammed', device_class: 'problem' }),
    st('person.alex', 'home', { friendly_name: 'Alex' }),
    st('person.kiosk', 'unknown', { friendly_name: 'Kiosk' }),
    st('calendar.garbage', 'off', { friendly_name: 'Garbage Schedule' }),
    st('weather.home', 'sunny'),
  ].map((e) => [e.entity_id, e]));
  return {
    states,
    floors: { main: { floor_id: 'main', name: 'Main Floor', level: 0 } },
    areas: {
      living_room: { area_id: 'living_room', name: 'Living Room', floor_id: 'main' },
      kitchen: { area_id: 'kitchen', name: 'Kitchen', floor_id: 'main' },
      main_general: { area_id: 'main_general', name: 'Main Floor General', floor_id: 'main' },
      entry: { area_id: 'entry', name: 'Entryway', floor_id: 'main' },
    },
    devices: { lockdev: { id: 'lockdev', area_id: 'entry' } },
    entities: {
      'light.living_room_lamp': { entity_id: 'light.living_room_lamp', area_id: 'living_room' },
      'light.hub_led': { entity_id: 'light.hub_led', entity_category: 'config' },
      'switch.kettle': { entity_id: 'switch.kettle', area_id: 'kitchen' },
      'climate.main': { entity_id: 'climate.main', area_id: 'main_general' },
      'lock.front': { entity_id: 'lock.front', device_id: 'lockdev' },
      'binary_sensor.front_door': { entity_id: 'binary_sensor.front_door', device_id: 'lockdev' },
      'binary_sensor.front_jammed': { entity_id: 'binary_sensor.front_jammed', device_id: 'lockdev' },
    },
    config: { time_zone: 'UTC', unit_system: { temperature: '°C' } },
  } as unknown as Hass;
}

test('sentence case keeps acronyms, possessives and people', () => {
  assert.equal(sentence('Living Room TV'), 'Living room TV');
  assert.equal(sentence("Sam's Bathroom Floor"), 'Sam’s bathroom floor');
  assert.equal(sentence('Office Of Robin', new Set(['robin'])), 'Office of Robin');
});

test('discovers the house with no settings', () => {
  applyConfig({ kidSafeUsers: ['kiosk'] });
  const H = house(hass());
  assert.deepEqual(H.lights.map((l) => l.entity), ['light.living_room_lamp']); // config entity skipped
  assert.equal(H.climate[0].name, 'Main floor'); // named after its room, "General" dropped
  assert.equal(H.door?.contact, 'binary_sensor.front_door');
  assert.equal(H.door?.jammed, 'binary_sensor.front_jammed');
  assert.equal(H.door?.name, 'Front door');
  assert.deepEqual(H.people.map((p) => p.entity), ['person.alex']); // the kiosk user isn't a person to show
  assert.equal(H.calendars[0].chore, true);
  assert.equal(H.weather, 'weather.home');
  const rooms = H.floors[0].rooms.map((r) => r.name);
  assert.equal(rooms[0], 'Main floor'); // the floor's catch-all room comes first
  assert.ok(rooms.includes('Kitchen'));
  const living = H.floors[0].rooms.find((r) => r.area === 'living_room')!;
  assert.equal(living.toggles[0].name, 'Lamp'); // room name dropped inside the room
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
