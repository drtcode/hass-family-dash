// pickSet decides which fixture set the dev server answers from: the x-dash-fixtures header, then DASH_FIXTURES, then the disk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSet } from '../scripts/fixture-set.mjs';

test('no header and no env: house when there is a snapshot, else sample', () => {
  assert.deepEqual(pickSet({ haveHouse: true }), { set: 'house' });
  assert.deepEqual(pickSet({ haveHouse: false }), { set: 'sample' });
});

test('env picks the set when there is no header', () => {
  assert.deepEqual(pickSet({ env: 'sample', haveHouse: true }), { set: 'sample' });
  assert.deepEqual(pickSet({ env: 'house', haveHouse: true }), { set: 'house' });
});

test('a bad env throws, and house without a snapshot throws', () => {
  assert.throws(() => pickSet({ env: 'house', haveHouse: false }), /fixtures\/states\.json/);
  assert.throws(() => pickSet({ env: 'x', haveHouse: true }), /DASH_FIXTURES/);
});

test('the header wins over env, even a bad one', () => {
  assert.deepEqual(pickSet({ header: 'sample', env: 'house', haveHouse: true }), { set: 'sample' });
  assert.deepEqual(pickSet({ header: 'house', env: 'sample', haveHouse: true }), { set: 'house' });
  assert.deepEqual(pickSet({ header: 'sample', env: 'x', haveHouse: true }), { set: 'sample' });
});

test('a header of house without a snapshot still says house (every file is then a 404)', () => {
  assert.deepEqual(pickSet({ header: 'house', haveHouse: false }), { set: 'house' });
});

test('an empty header counts as none', () => {
  assert.deepEqual(pickSet({ header: '', haveHouse: false }), { set: 'sample' });
  assert.deepEqual(pickSet({ header: '', env: 'sample', haveHouse: true }), { set: 'sample' });
  assert.throws(() => pickSet({ header: '', env: 'x', haveHouse: true }), /DASH_FIXTURES/);
});

test('any other header value is a 400', () => {
  assert.deepEqual(pickSet({ header: 'other', haveHouse: true }), { status: 400 });
  assert.deepEqual(pickSet({ header: 'House', env: 'sample', haveHouse: true }), { status: 400 });
});
