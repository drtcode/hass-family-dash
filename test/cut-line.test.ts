import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutLine } from '../src/cut-line.ts';

test('no line while the screen is online and Home Assistant is connected', () => {
  assert.equal(cutLine(true, true), '');
});

test('disconnected: says Home Assistant can’t be reached', () => {
  assert.equal(cutLine(true, false), 'Can’t reach Home Assistant. Controls are off until it’s back.');
});

test('offline: says the screen is offline, also when Home Assistant is out too', () => {
  const words = 'This screen is offline. Controls are off until it’s back.';
  assert.equal(cutLine(false, true), words);
  assert.equal(cutLine(false, false), words);
});
