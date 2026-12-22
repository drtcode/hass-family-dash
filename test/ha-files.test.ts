// scripts/ha-files.mjs: the marker of the restart files, and the bundle a release carries for Home Assistant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-ignore plain JS module
import { bundle, listDisk, marker, markerIn, readDisk } from '../scripts/ha-files.mjs';

import { CHORES, put, temp, walk } from './ha-helpers.ts';

const UPDATER = 'deploy/family_dash_updater.yaml';
/** Reads the disk, with some files changed. */
const with_ = (edit: Record<string, (text: string) => string>) => (path: string) => (edit[path] ?? ((t: string) => t))(readDisk(path));

test('the committed marker is current, in the package and in deploy/ha.hash', () => {
  const now = marker(readDisk);
  assert.match(now, /^[0-9a-f]{12}$/);
  assert.equal(markerIn(readDisk(UPDATER)), now, 'run node scripts/ha-files.mjs (after bumping package.json)');
  assert.equal(readFileSync('deploy/ha.hash', 'utf8').trim().split(/\r?\n/).at(-1)?.split(' ')[1], now, 'run node scripts/ha-files.mjs');
  execFileSync('node', ['scripts/ha-files.mjs', '--check']);
});

test('the marker moves with each restart file, and not with itself, update.py or loader.js', () => {
  const now = marker(readDisk);
  const more = (t: string) => `${t}# more\n`;
  for (const path of ['deploy/family_dash_arr.yaml', 'deploy/chores.files', UPDATER]) assert.notEqual(marker(with_({ [path]: more })), now, path);
  assert.equal(marker(with_({ [UPDATER]: (t) => t.replace(/state: "[0-9a-f]+"/, 'state: "000000000000"') })), now, 'itself');
  assert.equal(marker(with_({ 'deploy/update.py': more, 'deploy/loader.js': more })), now);
  assert.equal(marker((p: string) => readDisk(p).replaceAll('\n', '\r\n')), now, 'a Windows checkout');
  assert.throws(() => marker(with_({ [UPDATER]: (t) => t.replace('family_dash_files', 'other') })), /no "Family dash files"/);
});

test('the bundle holds every HA file by its path under /config', () => {
  const text = bundle('v9.9.9', readDisk, listDisk);
  const { version, files } = JSON.parse(text);
  assert.equal(version, 'v9.9.9');
  const paths = Object.keys(files);
  assert.deepEqual(paths, [...paths].sort());
  for (const line of readFileSync('deploy/chores.files', 'utf8').split('\n').filter(Boolean)) assert.ok(line.split(' ')[1] in files, line);
  for (const p of ['family_dash/update.py', 'packages/family_dash_arr.yaml', 'packages/family_dash_updater.yaml', 'www/family-dash/loader.js']) assert.ok(p in files, p);
  assert.equal(paths.filter((p) => !p.startsWith('custom_components/house_chores/')).length, 4);
  // Both blanks stay: each house's updater fills them with its own.
  assert.match(files['family_dash/update.py'], /^REPO = "__REPO__"\nPUBKEY = "__PUBKEY__"$/m);
  assert.match(files['packages/family_dash_updater.yaml'], /__REPO__/);
  assert.ok(text.length < 2_000_000, 'update.py takes 2 MB at most');
  assert.throws(() => bundle('9.9.9', readDisk, listDisk), /Bad version/);
  assert.throws(() => bundle('v9.9.9', readDisk, () => ['custom_components/house_chores/sp ace.py']), /Bad file name/);
});

test('the bundle from disk is the bundle from git on a clean tree', (t) => {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  const paths = ['deploy/update.py', 'deploy/family_dash_updater.yaml', 'deploy/family_dash_arr.yaml', 'deploy/loader.js', 'custom_components/house_chores'];
  let dirty: string;
  try { dirty = git('status', '--porcelain', '--', ...paths); } catch { return t.skip('no git here'); }
  if (dirty) return t.skip('uncommitted HA files');
  const list = () => git('ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', 'custom_components/house_chores/').split('\0').filter(Boolean);
  assert.equal(bundle('v9.9.9', (p: string) => git('show', `HEAD:${p}`), list), bundle('v9.9.9', readDisk, listDisk));
});

test('release.yml attaches ha-files.json, built from the tag\'s version', () => {
  const yml = readFileSync('.github/workflows/release.yml', 'utf8');
  assert.ok(yml.includes('node scripts/ha-files.mjs --bundle dist/ha-files.json "$TAG"'));
  assert.match(yml, /gh release create "\$TAG" [^\n]*dist\/ha-files\.json/);
});

test('the updater package offers a release only once both files are signed, and passes the loaded marker', () => {
  const yaml = readDisk(UPDATER);
  assert.match(yaml, /resource: https:\/\/api\.github\.com\/repos\/__REPO__\/releases\?per_page=30\n/);
  assert.match(yaml, /'dash\.js\.sig' in names and 'ha-files\.json\.sig' in names and v > ns\.best/);
  assert.match(yaml, /tag='unsigned'/);
  assert.match(yaml, /update\.py \{\{ states\('sensor\.family_dash_files'\) \}\} \{\{ version \}\}/);
  assert.equal((yaml.match(/__REPO__/g) ?? []).length, 1); // scripts/package.mjs fills the first one only
});

test('a version bump alone moves neither the integration\'s version nor the marker; a changed byte moves both', () => {
  const dir = temp('package');
  for (const f of ['scripts/chores-package.mjs', 'scripts/ha-files.mjs', 'package.json', 'deploy']) cpSync(f, join(dir, f), { recursive: true });
  cpSync(CHORES, join(dir, CHORES), { recursive: true, filter: (from) => !from.includes('__pycache__') });
  const run = (script: string, ...args: string[]) => execFileSync('node', [join(dir, 'scripts', script), ...args], { stdio: 'pipe' });
  const both = () => { run('chores-package.mjs'); run('ha-files.mjs'); };
  const all = () => Object.fromEntries(walk(dir).filter((f) => f !== 'package.json').map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
  const version = () => JSON.parse(readFileSync(join(dir, CHORES, 'manifest.json'), 'utf8')).version;

  both();
  const before = all(), was = version();
  put(join(dir, 'package.json'), JSON.stringify({ version: '99.0.0' }));
  both();
  assert.deepEqual(all(), before);
  run('chores-package.mjs', '--check');
  run('ha-files.mjs', '--check');

  writeFileSync(join(dir, CHORES, 'const.py'), `${readFileSync(join(dir, CHORES, 'const.py'), 'utf8')}\n`);
  assert.throws(() => run('chores-package.mjs', '--check'));
  both();
  const after = all();
  assert.notEqual(version(), was);
  assert.equal(version(), '99.0.0');
  for (const f of [`${CHORES}/manifest.json`, 'deploy/chores.files', 'deploy/chores.hash', UPDATER, 'deploy/ha.hash']) assert.notEqual(after[f], before[f], f);
  assert.match(after['deploy/chores.hash'], /\nv99\.0\.0 [0-9a-f]{12}\n$/);
  run('chores-package.mjs', '--check');
  run('ha-files.mjs', '--check');

  // The integration's version set by hand doesn't pass.
  put(join(dir, CHORES, 'manifest.json'), after[`${CHORES}/manifest.json`].replace('99.0.0', '99.1.0'));
  assert.throws(() => run('chores-package.mjs', '--check'));
});
