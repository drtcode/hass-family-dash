// install.sh: one run for everything. Folders stand in for the repo at the commit and for /config, a script for `ha`,
// and a local server for the Supervisor, which runs the house's own update.py as the shell command does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARGS, CHORES, CY, exec, fakeRepo, house, install, publish, put, release, server, snapshot } from './ha-helpers.ts';

const DASH = { 'www/family-dash/dash.js': 'dash\n' };
/** The house's /config without the stand-ins' own file. */
const files = (cfg: string) => { const s = snapshot(cfg); delete s.loaded; return s; };
const signed = { tag: 'v1.0.0' };

test('one run installs every part with one check and one restart; a later run updates only what is installed', async () => {
  const repo = fakeRepo('v1.0.0');
  const cfg = house();
  const r = await install(repo.dir, ['--chores', '--arr', ...ARGS], { cfg, latest: signed });
  assert.equal(r.code, 0, r.out);
  assert.equal(r.checks, 1);
  assert.equal(r.restarts, 1);
  for (const f of ['family_dash/update.py', 'packages/family_dash.yaml', 'packages/family_dash_arr.yaml', 'packages/family_dash_updater.yaml', 'www/family-dash/loader.js', `${CHORES}/manifest.json`]) assert.ok(r.read(f), f);
  assert.match(r.read('configuration.yaml')!, /family_dash_arr: !include/);
  assert.match(r.out, /Last step, in Home Assistant/);
  assert.match(r.out, /If the response says restart, open Home as an admin and hold Hold to restart\./);

  const next = fakeRepo('v1.1.0', {
    'deploy/family_dash_arr.yaml': (t) => `${t}# next\n`,
    [`${CHORES}/const.py`]: (t) => `${t}# next\n`,
  });
  put(join(cfg, CHORES, 'gone.py'), 'old\n');
  put(join(cfg, 'family_dash/previous/set.json'), '{}');
  const again = await install(next.dir, ARGS, { cfg, latest: signed });
  assert.equal(again.code, 0, again.out);
  assert.equal(again.checks, 1);
  assert.equal(again.restarts, 1);
  assert.match(again.read('packages/family_dash_arr.yaml')!, /# next\n$/);
  assert.match(again.read(`${CHORES}/const.py`)!, /# next\n$/);
  assert.equal(again.read(`${CHORES}/gone.py`), null);
  assert.equal(again.read('family_dash/previous/set.json'), null, 'the updater\'s saved set is from before these files');
  assert.doesNotMatch(again.out, /add House chores in Settings|Movies & TV/);

  // A house with neither gets neither.
  const bare = house();
  const b = await install(repo.dir, ARGS, { cfg: bare, latest: signed });
  assert.equal(b.code, 0, b.out);
  assert.equal(b.read('packages/family_dash_arr.yaml'), null);
  assert.equal(b.read(`${CHORES}/manifest.json`), null);
  assert.equal(b.read('secrets.yaml'), null);
});

test('a failed check puts every file back: updater, loader, TV & Movies and House chores', async () => {
  const cfg = house(CY, DASH);
  assert.equal((await install(fakeRepo('v1.0.0').dir, ['--arr', '--chores', ...ARGS], { cfg, latest: signed })).code, 0);
  const before = files(cfg);
  const next = fakeRepo('v1.1.0', {
    'deploy/update.py': (t) => `${t}# next\n`, 'deploy/loader.js': (t) => `${t}// next\n`,
    'deploy/family_dash_arr.yaml': (t) => `${t}# next\n`, [`${CHORES}/const.py`]: (t) => `${t}# next\n`,
  });
  const r = await install(next.dir, ARGS, { cfg, latest: signed, checks: [1] });
  assert.equal(r.code, 6, r.out);
  assert.equal(r.restarts, 0);
  assert.deepEqual(files(cfg), before);

  // A first install with flags leaves no trace either.
  const fresh = house();
  const start = files(fresh);
  const f = await install(fakeRepo('v1.0.0').dir, ['--arr', '--chores', ...ARGS], { cfg: fresh, latest: signed, checks: [1] });
  assert.equal(f.code, 6, f.out);
  assert.deepEqual(files(fresh), start);
});

test('the newest release isn\'t signed: with dash.js there only the release step is skipped; a new house stops', async () => {
  const repo = fakeRepo('v1.0.0');
  for (const assets of [['dash.js'], ['dash.js', 'dash.js.sig']]) {
    const cfg = house(CY, DASH);
    const r = await install(repo.dir, ARGS, { cfg, latest: { tag: 'v1.0.0', assets } });
    assert.equal(r.code, 0, r.out);
    assert.equal(r.restarts, 1);
    assert.match(r.out, /release step was skipped: v1\.0\.0 isn't signed yet/);
    const fresh = house();
    const n = await install(repo.dir, ARGS, { cfg: fresh, latest: { tag: 'v1.0.0', assets } });
    assert.equal(n.code, 3, n.out);
    assert.match(n.out, /isn't signed yet/);
    assert.equal(n.log, '');
    assert.equal(n.read('family_dash/update.py'), null);
  }
  const none = await install(repo.dir, ARGS, { cfg: house(), latest: null });
  assert.equal(none.code, 3);
  assert.match(none.out, /No release found/);
});

test('never backwards: a line from an older release changes nothing, with or without flags', async () => {
  const cfg = house(CY, DASH);
  assert.equal((await install(fakeRepo('v1.2.0').dir, ['--arr', ...ARGS], { cfg, latest: signed })).code, 0);
  put(join(cfg, 'family_dash/installed.txt'), 'v1.2.0\n');
  const before = files(cfg);
  for (const flags of [[], ['--arr'], ['--chores']]) {
    const r = await install(fakeRepo('v1.1.0', { 'deploy/family_dash_arr.yaml': (t) => `${t}# old\n` }).dir, [...flags, ...ARGS], { cfg, latest: signed });
    assert.equal(r.code, 3, r.out);
    assert.match(r.out, /This line is from v1\.1\.0 and you have v1\.2\.0\. Copy the line again from Settings → Updates\./);
    assert.equal(r.log, '');
    assert.deepEqual(files(cfg), before);
  }
  // The same version goes on, so a run can repair.
  assert.equal((await install(fakeRepo('v1.2.0').dir, ARGS, { cfg, latest: signed })).code, 0);
});

test('arguments: flags in any order; an unknown flag or anything after COMMIT is refused', async () => {
  const repo = fakeRepo('v1.0.0');
  for (const args of [['--updates', ...ARGS], [...ARGS, '--arr'], [...ARGS, 'more']]) {
    const r = await install(repo.dir, args, { cfg: house(), latest: signed });
    assert.equal(r.code, 2, JSON.stringify(args));
    assert.equal(r.log, '');
  }
  const sh = readFileSync('install.sh', 'utf8');
  assert.match(sh, /^\s*--arr\) /m);
  assert.match(sh, /^\s*--chores\) /m);
});

/**
 * A Supervisor whose Home Assistant runs the house's update.py, with the marker loaded at the last restart. `early`: what the sensor
 * shows the first times it is asked, while Home Assistant is still starting (null: no such entity yet).
 */
async function supervisor(cfg: string, early: Array<string | null> = []) {
  const calls: string[] = [];
  const waiting = [...early];
  const gh = await server({}, async (req, res, body) => {
    const json = (o: unknown, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    const loaded = () => { try { return readFileSync(join(cfg, 'loaded'), 'utf8').trim(); } catch { return 'unknown'; } };
    // The sensor as it stands: what the shell command's template would be given.
    const shows = () => (waiting.length ? waiting[0] : loaded());
    if (req.url === '/core/api/') return json({ message: 'API running.' });
    if (req.url === '/core/api/states/sensor.family_dash_files') {
      const state = shows();
      waiting.shift();
      return state === null ? json({ message: 'Entity not found.' }, 404) : json({ state });
    }
    if (req.url?.startsWith('/core/api/services/shell_command/family_dash_update')) {
      const { version } = JSON.parse(body);
      calls.push(version);
      const r = await exec('python3', [join(cfg, 'family_dash/update.py'), shows() ?? 'unknown', version], { FAMILY_DASH_CONFIG: cfg, FAMILY_DASH_BASE: gh.url });
      return json({ changed_states: [], service_response: { stdout: r.out.trim(), stderr: '', returncode: r.code } });
    }
    res.writeHead(404); res.end();
  });
  return { gh, calls };
}

const newer = () => fakeRepo('v1.1.0', { 'deploy/family_dash_arr.yaml': (t) => `${t}# v1.1.0\n`, [`${CHORES}/const.py`]: (t) => `${t}# v1.1.0\n` });

test('the release step installs the newest signed release, and a release as old as the line restarts once', async () => {
  const repo = fakeRepo('v1.1.0');
  const cfg = house(CY, DASH);
  const { gh, calls } = await supervisor(cfg);
  try {
    publish(gh.files, 'v1.1.0', release(repo));
    const r = await install(repo.dir, ARGS, { cfg, latest: { tag: 'v1.1.0' }, supervisor: gh.url });
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(calls, ['v1.1.0']);
    assert.equal(r.restarts, 1);
    assert.equal(r.read('www/family-dash/dash.js'), 'dash v1.1.0\n');
    assert.match(r.out, /Installed v1\.1\.0 \(sha256 [0-9a-f]{12}\.\.\.\)\.\n\n==> Done/);
    const again = await install(repo.dir, ARGS, { cfg, latest: { tag: 'v1.1.0' }, supervisor: gh.url });
    assert.match(again.out, /v1\.1\.0 was already installed/);
  } finally { await gh.close(); }
});

test('a line older than the newest signed release: a second check and restart', async () => {
  const cfg = house(CY, DASH);
  const { gh, calls } = await supervisor(cfg);
  try {
    publish(gh.files, 'v1.1.0', release(newer()));
    const r = await install(fakeRepo('v1.0.0').dir, ['--arr', '--chores', ...ARGS], { cfg, latest: { tag: 'v1.1.0' }, supervisor: gh.url });
    assert.equal(r.code, 0, r.out);
    assert.equal(r.checks, 2);
    assert.equal(r.restarts, 2);
    assert.deepEqual(calls, ['v1.1.0']);
    assert.match(r.read(`${CHORES}/const.py`)!, /# v1\.1\.0\n$/);
    assert.match(r.out, /Installed v1\.1\.0 \([^\n]*\.\n\n==> Checking the configuration with v1\.1\.0's files[\s\S]*Restarting[\s\S]*==> Done/);
    assert.doesNotMatch(r.out, /\\n|Not running yet/);
  } finally { await gh.close(); }
});

test('a line older than the newest release whose files fail the second check: the release is taken back', async () => {
  const cfg = house(CY, DASH);
  // While it starts, the sensor is missing, then shows the state it had before the restart: the run waits for its own marker.
  const { gh, calls } = await supervisor(cfg, [null, 'unknown', '0000000000aa']);
  try {
    publish(gh.files, 'v1.1.0', release(newer()));
    const r = await install(fakeRepo('v1.0.0').dir, ['--arr', '--chores', ...ARGS], { cfg, latest: { tag: 'v1.1.0' }, supervisor: gh.url, checks: [0, 1] });
    assert.equal(r.code, 6, r.out);
    assert.equal(r.restarts, 1);
    assert.deepEqual(calls, ['v1.1.0', 'undo']);
    assert.match(r.out, /The newest release was taken back/);
    assert.doesNotMatch(r.out, /Done/);
    assert.doesNotMatch(r.read(`${CHORES}/const.py`)!, /# v1\.1\.0/);
    assert.doesNotMatch(r.read('packages/family_dash_arr.yaml')!, /# v1\.1\.0/);
    assert.equal(r.read('www/family-dash/dash.js'), 'dash\n');
  } finally { await gh.close(); }
});
