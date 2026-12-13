import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { media } from '../src/model.ts';
import type { Hass } from '../src/types.ts';

// A real TV's features: pause, volume, mute, prev/next, turn off, play media, source, stop, play; no turn on.
const TV = 24381;

function tv(state: string, features: number): Hass {
  const id = 'media_player.living_room_tv';
  return {
    states: { [id]: { entity_id: id, state, attributes: { friendly_name: 'Living room TV', device_class: 'tv', supported_features: features }, last_changed: '', last_updated: '' } },
    config: { time_zone: 'Etc/GMT', unit_system: { temperature: '°C' } },
  } as unknown as Hass;
}

test('play/pause on a TV that is just "on", idle, playing or paused', () => {
  applyConfig(undefined);
  for (const st of ['on', 'idle', 'playing', 'paused', 'buffering']) assert.equal(media(tv(st, TV))[0]?.can.playPause, true, st);
  for (const st of ['off', 'unavailable', 'standby']) assert.equal(media(tv(st, TV))[0]?.can.playPause, false, st);
});

test('turn on only for an off TV that supports it', () => {
  applyConfig(undefined);
  assert.equal(media(tv('off', TV))[0]?.can.on, false, 'no TURN_ON bit');
  assert.equal(media(tv('off', TV | 128))[0]?.can.on, true);
  assert.equal(media(tv('unavailable', TV | 128))[0]?.can.on, false, 'unavailable: no button');
  assert.equal(media(tv('on', TV | 128))[0]?.can.on, false, 'already on');
});
