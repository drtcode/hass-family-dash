// install.sh --arr: TV & Movies on the one installer run (test/install.test.ts holds the run itself).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { ARGS, CY, house, install } from './ha-helpers.ts';

async function run(configuration: string, secrets: string | null, checkOk = true) {
  const cfg = house(configuration, { 'www/family-dash/dash.js': 'dash\n', ...(secrets === null ? {} : { 'secrets.yaml': secrets }) });
  return install(resolve('.'), ['--arr', ...ARGS], { cfg, releases: null, checks: checkOk ? [] : [1] });
}

test('--arr: adds the package, its configuration line, placeholder keys; checks and restarts', async () => {
  const r = await run(CY, 'sonarr_api_key: real\n');
  assert.equal(r.code, 0, r.out);
  assert.match(r.read('configuration.yaml')!, /\n    family_dash_updater: !include packages\/family_dash_updater\.yaml\n    family_dash_arr: !include packages\/family_dash_arr\.yaml\n/);
  assert.match(r.read('packages/family_dash_arr.yaml')!, /^rest_command:/m);
  const sec = r.read('secrets.yaml')!;
  assert.match(sec, /^sonarr_api_key: real$/m);
  assert.match(sec, /^radarr_api_key: "paste-your-key-here"$/m);
  assert.equal((sec.match(/sonarr_api_key/g) ?? []).length, 1);
  assert.match(r.log, /core check[\s\S]*core restart/);
  assert.match(r.out, /placeholders added for: radarr_api_key/);
});

test('--arr: running it again adds nothing twice', async () => {
  const r1 = await run(CY, '');
  assert.equal(r1.code, 0);
  const again = await run(r1.read('configuration.yaml')!, r1.read('secrets.yaml')!);
  assert.equal(again.code, 0);
  assert.equal((again.read('configuration.yaml')!.match(/family_dash_arr:/g) ?? []).length, 1);
  assert.equal((again.read('secrets.yaml')!.match(/radarr_api_key/g) ?? []).length, 1);
});

test('--arr: a failed config check puts everything back', async () => {
  const r = await run(CY, 'sonarr_api_key: real\n', false);
  assert.equal(r.code, 6);
  assert.equal(r.read('configuration.yaml'), CY);
  assert.equal(r.read('secrets.yaml'), 'sonarr_api_key: real\n');
  assert.equal(r.read('packages/family_dash_arr.yaml'), null);
  assert.doesNotMatch(r.log, /restart/);
});

test('--arr: no updater line to follow → a manual step, nothing changed', async () => {
  const cy = 'default_config:\n';
  const r = await run(cy, null);
  assert.equal(r.code, 5);
  assert.equal(r.read('configuration.yaml'), cy);
  assert.equal(r.read('packages/family_dash_arr.yaml'), null);
  assert.match(r.out, /family_dash_arr: !include packages\/family_dash_arr\.yaml/);
});

test('--arr: a packages folder include needs no new line', async () => {
  const cy = 'homeassistant:\n  packages: !include_dir_named packages\n';
  const r = await run(cy, '');
  assert.equal(r.code, 0, r.out);
  assert.equal(r.read('configuration.yaml'), cy);
});
