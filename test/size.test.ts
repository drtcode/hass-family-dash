import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';

// The tablet loads dash.js over Wi-Fi on every reload: keep it lean.
// Icons are imported one by one; this catches an accidental "all of MDI".
const BUDGET = 600 * 1024;

test('dist/dash.js stays under 600 KB', { skip: !existsSync('dist/dash.js') && 'not built' }, () => {
  const size = statSync('dist/dash.js').size;
  assert.ok(size <= BUDGET, `${Math.round(size / 1024)} KB`);
});
