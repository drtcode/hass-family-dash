// install.sh --chores: downloads the House chores files from a pinned commit, checks each SHA-256, replaces
// custom_components/house_chores/ in one step, puts the old folder back on any failure, and never touches configuration.yaml.
// A temp folder stands in for the repo at the commit (FAMILY_DASH_RAW) and another for /config (FAMILY_DASH_CONFIG).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ARGS, CHORES, fakeRepo, house, install, put, sha } from './ha-helpers.ts';

const PRE = `${CHORES}/`;
const SAMPLE: Record<string, string> = {
  '__init__.py': '# sample integration\n',
  'manifest.json': '{ "domain": "house_chores" }\n',
  'translations/en.json': '{}\n',
};

/** A fake repo at a commit, its integration swapped for these files, with deploy/chores.files (or `list`). */
function repo(files = SAMPLE, list?: string) {
  const raw = fakeRepo('v9.9.9').dir;
  rmSync(join(raw, CHORES), { recursive: true });
  for (const [rel, body] of Object.entries(files)) put(join(raw, PRE, rel), body);
  put(join(raw, 'deploy/chores.files'), list ?? Object.entries(files).map(([rel, body]) => `${sha(body)} ${PRE}${rel}\n`).join(''));
  return raw;
}

async function run(raw: string, o: { args?: string[]; old?: boolean; checkOk?: boolean } = {}) {
  const cy = 'homeassistant:\n  packages: !include_dir_named packages\n';
  const cfg = house(cy, { 'www/family-dash/dash.js': 'dash\n', ...(o.old ? { [`${PRE}old.py`]: 'old\n' } : {}) });
  const r = await install(raw, ['--chores', ...(o.args ?? ARGS)], { cfg, releases: null, checks: o.checkOk === false ? [1] : [] });
  return { ...r, cfg, cy };
}
/** Nothing is left beside the integration folder (no staging or old copy). */
const tidy = (cfg: string) => assert.deepEqual(readdirSync(join(cfg, 'custom_components')).filter((n) => n.startsWith('.')), []);

test('--chores: installs the listed files, checks and restarts, leaves configuration.yaml alone', async () => {
  const r = await run(repo());
  assert.equal(r.code, 0, r.out);
  for (const [rel, body] of Object.entries(SAMPLE)) assert.equal(r.read(PRE + rel), body);
  assert.equal(r.read('configuration.yaml'), r.cy);
  assert.match(r.log, /core check[\s\S]*core restart/);
  assert.match(r.out, /add House chores in Settings > Devices & services\./);
  tidy(r.cfg);
});

test('--chores: a newer version replaces the old folder, files that are gone included', async () => {
  const r = await run(repo(), { old: true });
  assert.equal(r.code, 0, r.out);
  assert.equal(r.read(PRE + 'old.py'), null);
  assert.equal(r.read(PRE + '__init__.py'), SAMPLE['__init__.py']);
  tidy(r.cfg);
});

test('--chores: the real file list in this repo installs', async () => {
  const r = await run(resolve('.'));
  assert.equal(r.code, 0, r.out);
  assert.ok(r.read(PRE + 'manifest.json')?.includes('"house_chores"'));
  assert.equal(r.read(PRE + 'translations/en.json') !== null, true);
});

test('--chores: a file that doesn\'t match its checksum leaves the old folder in place', async () => {
  const raw = repo();
  writeFileSync(join(raw, PRE, 'manifest.json'), '{ "domain": "tampered" }\n');
  const r = await run(raw, { old: true });
  assert.equal(r.code, 4);
  assert.match(r.out, /manifest\.json doesn't match its checksum/);
  assert.equal(r.read(PRE + 'old.py'), 'old\n');
  assert.equal(r.read(PRE + '__init__.py'), null);
  assert.doesNotMatch(r.log, /core/);
  tidy(r.cfg);
});

test('--chores: a missing file leaves the old folder in place', async () => {
  const raw = repo(SAMPLE, `${sha('x')} ${PRE}nope.py\n` + readFileSync(join(repo(), 'deploy/chores.files'), 'utf8'));
  const r = await run(raw, { old: true });
  assert.equal(r.code, 4);
  assert.equal(r.read(PRE + 'old.py'), 'old\n');
});

test('--chores: a failed config check puts the old folder back (or removes the new one)', async () => {
  const r = await run(repo(), { old: true, checkOk: false });
  assert.equal(r.code, 6);
  assert.equal(r.read(PRE + 'old.py'), 'old\n');
  assert.equal(r.read(PRE + '__init__.py'), null);
  assert.doesNotMatch(r.log, /restart/);
  tidy(r.cfg);
  const fresh = await run(repo(), { checkOk: false });
  assert.equal(fresh.code, 6);
  assert.equal(existsSync(join(fresh.cfg, PRE)), false);
});

test('--chores: names in the list that leave the folder are refused, nothing is written', async () => {
  const bad = ['../evil.py', 'a/../../evil.py', '/abs/evil.py', '.hidden.py', 'a/.b.py', 'sp ace.py', 'back\\slash.py', ''];
  for (const name of bad) {
    const raw = repo(SAMPLE, Object.entries(SAMPLE).map(([rel, body]) => `${sha(body)} ${PRE}${rel}\n`).join('') + `${sha('x')} ${PRE}${name}\n`);
    const r = await run(raw, { old: true });
    assert.equal(r.code, 4, `${JSON.stringify(name)}: ${r.out}`);
    assert.equal(r.read(PRE + 'old.py'), 'old\n');
    assert.equal(r.read(PRE + '__init__.py'), null);
  }
  // A path outside the folder altogether.
  const out = await run(repo(SAMPLE, `${sha('x')} custom_components/other/x.py\n`), { old: true });
  assert.equal(out.code, 4);
  assert.equal(out.read(PRE + 'old.py'), 'old\n');
  assert.equal(existsSync(join(out.cfg, 'custom_components/other')), false);
});

test('--chores: a list without __init__.py and manifest.json is refused', async () => {
  const r = await run(repo({ 'other.py': 'x\n' }), { old: true });
  assert.equal(r.code, 4);
  assert.equal(r.read(PRE + 'old.py'), 'old\n');
});

test('--chores: bad arguments are refused before anything runs', async () => {
  const raw = repo();
  const KEY = ARGS[1];
  for (const args of [[], ['owner', KEY, 'v1.0.0'], ['owner/repo', 'short', 'v1.0.0'], ['owner/repo', KEY, 'bad ref'], ['owner/repo', KEY, '../x']]) {
    const r = await run(raw, { args });
    assert.equal(r.code, 2, JSON.stringify(args));
    assert.equal(existsSync(join(r.cfg, 'custom_components')), false);
    assert.equal(r.log, '');
  }
});
