// parseShotArgs reads the command line of npm run shots: `[scale] [--house] [--workers N] [--only text]`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseShotArgs, pickShots } from '../scripts/shots-args.mjs';

test('no arguments: scale 1, the made-up house, 4 workers', () => {
  assert.deepEqual(parseShotArgs([]), { scale: 1, house: false, workers: 4, only: '' });
});

test('the word after --workers is never the scale', () => {
  assert.deepEqual(parseShotArgs(['--workers', '2']), { scale: 1, house: false, workers: 2, only: '' });
  assert.deepEqual(parseShotArgs(['2', '--workers', '3']), { scale: 2, house: false, workers: 3, only: '' });
  assert.deepEqual(parseShotArgs(['--workers', '3', '2']), { scale: 2, house: false, workers: 3, only: '' });
});

test('--house turns the house snapshot on', () => {
  assert.deepEqual(parseShotArgs(['--house']), { scale: 1, house: true, workers: 4, only: '' });
  assert.deepEqual(parseShotArgs(['2', '--house', '--workers', '1']), { scale: 2, house: true, workers: 1, only: '' });
});

test('bad values throw', () => {
  assert.throws(() => parseShotArgs(['--workers', '0']), /--workers/);
  assert.throws(() => parseShotArgs(['--workers']), /--workers/);
  assert.throws(() => parseShotArgs(['x']), /scale/);
  assert.throws(() => parseShotArgs(['0']), /scale/);
  assert.throws(() => parseShotArgs(['-1']), /scale/);
});

test('--only takes the next word, which is never the scale', () => {
  assert.deepEqual(parseShotArgs(['--only', 'rooms']), { scale: 1, house: false, workers: 4, only: 'rooms' });
  assert.deepEqual(parseShotArgs(['2', '--only', 'rooms']), { scale: 2, house: false, workers: 4, only: 'rooms' });
  assert.deepEqual(parseShotArgs(['--only', 'rooms', '2']), { scale: 2, house: false, workers: 4, only: 'rooms' });
  assert.deepEqual(parseShotArgs(['--only', '2']), { scale: 1, house: false, workers: 4, only: '2' });
  assert.deepEqual(parseShotArgs(['--house', '--only', 'pin', '--workers', '2']), { scale: 1, house: true, workers: 2, only: 'pin' });
});

test('--only with no word is an error', () => {
  assert.throws(() => parseShotArgs(['--only']), /--only/);
  assert.throws(() => parseShotArgs(['--only', '--house']), /--only/);
});

test('pickShots keeps the names that have the text, in any case and in order', () => {
  const list = [['tablet-rooms', 1], ['phone-media', 2], ['phone-Rooms', 3]];
  assert.deepEqual(pickShots(list, 'ROOMS').map(([n]) => n), ['tablet-rooms', 'phone-Rooms']);
  assert.deepEqual(pickShots(list, 'media').map(([n]) => n), ['phone-media']);
  assert.deepEqual(pickShots(list, 'garage'), []);
  assert.equal(pickShots(list, '').length, 3);
});
