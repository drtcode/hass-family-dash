import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rain, rainDrops, toMm } from '../src/rain.ts';

test('hourly band edges', () => {
  const at = (mm: number) => rainDrops(mm, 'hour');
  assert.deepEqual([0, 0.01, 0.49, 0.5, 2.49, 2.5, 7.59, 7.6, 49.9, 50, 120].map(at), [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
});

test('daily band edges', () => {
  const at = (mm: number) => rainDrops(mm, 'day');
  assert.deepEqual([0, 0.3, 0.99, 1, 9.9, 10, 24.9, 25, 49.9, 50].map(at), [0, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
});

test('NaN, negatives and junk are no rain', () => {
  assert.equal(rainDrops(NaN, 'hour'), 0);
  assert.equal(rainDrops(-1, 'hour'), 0);
  assert.equal(toMm('x', 'mm'), 0);
  assert.equal(toMm(-2, 'mm'), 0);
  assert.equal(rain(undefined, 'mm', 'hour'), null);
  assert.equal(rain(NaN, 'mm', 'hour'), null);
});

test('inches are converted to mm for the bands, but shown in inches', () => {
  assert.equal(toMm(1, 'in'), 25.4);
  assert.equal(rainDrops(toMm(0.1, 'in'), 'hour'), 3); // 2.54 mm/h
  assert.deepEqual(rain(0.1, 'in', 'hour'), { drops: 3, label: 'Moderate rain, 0.1 in' });
  assert.deepEqual(rain(1.2, 'mm', 'hour'), { drops: 2, label: 'Light rain, 1.2 mm' });
  assert.deepEqual(rain(0, 'mm', 'day'), { drops: 0, label: 'No rain' });
  assert.deepEqual(rain(32.2, undefined, 'day'), { drops: 4, label: 'Heavy rain, 32.2 mm' });
});
