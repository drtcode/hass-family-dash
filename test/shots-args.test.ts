// parseShotArgs reads the command line of npm run shots: `[scale] [--house] [--workers N]`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseShotArgs } from '../scripts/shots-args.mjs';

test('no arguments: scale 1, the made-up house, 4 workers', () => {
  assert.deepEqual(parseShotArgs([]), { scale: 1, house: false, workers: 4 });
});

test('the word after --workers is never the scale', () => {
  assert.deepEqual(parseShotArgs(['--workers', '2']), { scale: 1, house: false, workers: 2 });
  assert.deepEqual(parseShotArgs(['2', '--workers', '3']), { scale: 2, house: false, workers: 3 });
  assert.deepEqual(parseShotArgs(['--workers', '3', '2']), { scale: 2, house: false, workers: 3 });
});

test('--house turns the house snapshot on', () => {
  assert.deepEqual(parseShotArgs(['--house']), { scale: 1, house: true, workers: 4 });
  assert.deepEqual(parseShotArgs(['2', '--house', '--workers', '1']), { scale: 2, house: true, workers: 1 });
});

test('bad values throw', () => {
  assert.throws(() => parseShotArgs(['--workers', '0']), /--workers/);
  assert.throws(() => parseShotArgs(['--workers']), /--workers/);
  assert.throws(() => parseShotArgs(['x']), /scale/);
  assert.throws(() => parseShotArgs(['0']), /scale/);
  assert.throws(() => parseShotArgs(['-1']), /scale/);
});
