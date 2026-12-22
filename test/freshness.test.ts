import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bannerVersion, isOther } from '../src/freshness.ts';

test('another installed release is noticed, newer or older; dev builds are not', () => {
  assert.equal(bannerVersion('/*! family-dash v0.4.0 */\nconst x=1'), 'v0.4.0');
  assert.equal(bannerVersion('const x = "family-dash"'), null);
  assert.equal(isOther('v0.4.0', 'v0.3.0'), true);
  assert.equal(isOther('v0.3.0', 'v0.3.0'), false);
  assert.equal(isOther('v0.2.9', 'v0.3.0'), true, 'the old version back after an undo');
  assert.equal(isOther('v1.0.0', 'v0.9.9'), true);
  assert.equal(isOther('v9.9.9', 'v0.4.0-dev'), false);
  assert.equal(isOther('v9.9.9-dev', 'v0.4.0'), false);
  assert.equal(isOther('', 'v0.4.0'), false);
});
