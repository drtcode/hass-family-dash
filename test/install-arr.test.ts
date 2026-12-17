import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, chmodSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const KEY = 'A'.repeat(43) + '=';
function run(cfgYaml: string, secrets: string | null, checkOk = true) {
  const dir = mkdtempSync(join(tmpdir(), 'fd-arr-'));
  const cfg = join(dir, 'config');
  mkdirSync(cfg);
  writeFileSync(join(cfg, 'configuration.yaml'), cfgYaml);
  if (secrets != null) writeFileSync(join(cfg, 'secrets.yaml'), secrets);
  const ha = join(dir, 'ha');
  writeFileSync(ha, `#!/bin/sh\necho "ha $*" >> "${dir}/ha.log"\n[ "$1 $2" = "core check" ] && exit ${checkOk ? 0 : 1}\nexit 0\n`);
  chmodSync(ha, 0o755);
  let code = 0, out = '';
  try {
    out = execFileSync('bash', ['install.sh', '--arr', 'owner/repo', KEY, 'v9.9.9'], {
      env: { ...process.env, FAMILY_DASH_RAW: `file://${resolve('.')}`, FAMILY_DASH_CONFIG: cfg, FAMILY_DASH_HA: ha, SUPERVISOR_TOKEN: 'x' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e: any) { code = e.status; out = String(e.stdout); }
  const read = (f: string) => (existsSync(join(cfg, f)) ? readFileSync(join(cfg, f), 'utf8') : null);
  return { code, out, read, log: existsSync(join(dir, 'ha.log')) ? readFileSync(join(dir, 'ha.log'), 'utf8') : '' };
}
const CY = 'homeassistant:\n  packages:\n    family_dash: !include packages/family_dash.yaml\n    family_dash_updater: !include packages/family_dash_updater.yaml\n';

test('--arr: adds the package, its configuration line, placeholder keys; checks and restarts', () => {
  const r = run(CY, 'sonarr_api_key: real\n');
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

test('--arr: running it again adds nothing twice', () => {
  const r1 = run(CY, '');
  assert.equal(r1.code, 0);
  const again = run(r1.read('configuration.yaml')!, r1.read('secrets.yaml')!);
  assert.equal(again.code, 0);
  assert.equal((again.read('configuration.yaml')!.match(/family_dash_arr:/g) ?? []).length, 1);
  assert.equal((again.read('secrets.yaml')!.match(/radarr_api_key/g) ?? []).length, 1);
});

test('--arr: a failed config check puts everything back', () => {
  const r = run(CY, 'sonarr_api_key: real\n', false);
  assert.equal(r.code, 6);
  assert.equal(r.read('configuration.yaml'), CY);
  assert.equal(r.read('secrets.yaml'), 'sonarr_api_key: real\n');
  assert.equal(r.read('packages/family_dash_arr.yaml'), null);
  assert.doesNotMatch(r.log, /restart/);
});

test('--arr: no updater line to follow → a manual step, nothing changed', () => {
  const cy = 'default_config:\n';
  const r = run(cy, null);
  assert.equal(r.code, 5);
  assert.equal(r.read('configuration.yaml'), cy);
  assert.equal(r.read('packages/family_dash_arr.yaml'), null);
  assert.match(r.out, /family_dash_arr: !include packages\/family_dash_arr\.yaml/);
});

test('--arr: a packages folder include needs no new line', () => {
  const cy = 'homeassistant:\n  packages: !include_dir_named packages\n';
  const r = run(cy, '');
  assert.equal(r.code, 0, r.out);
  assert.equal(r.read('configuration.yaml'), cy);
});
