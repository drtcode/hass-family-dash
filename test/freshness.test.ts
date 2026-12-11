import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bannerVersion, isNewer } from '../src/freshness.ts';

test('a newer install is noticed; dev builds and older ones are not', () => {
  assert.equal(bannerVersion('/*! family-dash v0.4.0 */\nconst x=1'), 'v0.4.0');
  assert.equal(bannerVersion('const x = "family-dash"'), null);
  assert.equal(isNewer('v0.4.0', 'v0.3.0'), true);
  assert.equal(isNewer('v0.3.0', 'v0.3.0'), false);
  assert.equal(isNewer('v0.2.9', 'v0.3.0'), false);
  assert.equal(isNewer('v1.0.0', 'v0.9.9'), true);
  assert.equal(isNewer('v9.9.9', 'v0.4.0-dev'), false);
});
