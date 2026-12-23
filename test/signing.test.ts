// End to end: sign with the passphrase key (Node), install with the HA-side updater (Python),
// served from a local stand-in for GitHub releases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { join } from 'node:path';
// @ts-ignore plain JS module
import { keyFromPassphrase, signRelease, verifyRelease } from '../scripts/signkey.mjs';
import { ARGS, CHORES, CY, REPO, exec, fakeRepo, house, install, keys, publish, put, release, server, snapshot, temp, type Files } from './ha-helpers.ts';

const PASS = 'correct horse battery staple orange lamp';

test('same passphrase, same key; different passphrase, different key', () => {
  assert.equal(keyFromPassphrase(PASS).publicKey, keyFromPassphrase(PASS).publicKey);
  assert.notEqual(keyFromPassphrase(PASS).publicKey, keyFromPassphrase(PASS + 's').publicKey);
  assert.throws(() => keyFromPassphrase('short'));
});

test('signature binds the version, the file and the kind of file', () => {
  const { privateKey, publicKey } = keyFromPassphrase(PASS);
  const sig = signRelease(privateKey, 'v1.0.0', 'ab'.repeat(32));
  assert.ok(verifyRelease(publicKey, 'v1.0.0', 'ab'.repeat(32), sig));
  assert.ok(!verifyRelease(publicKey, 'v1.0.1', 'ab'.repeat(32), sig));
  assert.ok(!verifyRelease(publicKey, 'v1.0.0', 'cd'.repeat(32), sig));
  assert.ok(!verifyRelease(publicKey, 'v1.0.0', 'ab'.repeat(32), sig, 'family-dash-ha'));
});

/** A house with everything installed at v1.0.0, and a release server. */
async function setup() {
  const first = fakeRepo('v1.0.0');
  const gh = await server();
  const cfg = house();
  const r = await install(first.dir, ['--arr', '--chores', ...ARGS], { cfg, releases: null, supervisor: undefined });
  assert.equal(r.code, 3, r.out); // a new house with no release changes nothing
  // As install.sh leaves it, with v1.0.0's dash.js in place.
  put(join(cfg, 'www/family-dash/dash.js'), 'dash v1.0.0\n');
  put(join(cfg, 'family_dash/installed.txt'), 'v1.0.0\n');
  const ok = await install(first.dir, ['--arr', '--chores', ...ARGS], { cfg, releases: null });
  assert.equal(ok.code, 0, ok.out);
  return { first, gh, cfg, loaded: first.marker };
}

const env = (cfg: string, url: string, more: Record<string, string> = {}) => ({ FAMILY_DASH_CONFIG: cfg, FAMILY_DASH_BASE: url, ...more });
/** Runs the house's own update.py, as the shell command does. */
const update = (cfg: string, url: string, ...args: string[]) => exec('python3', [join(cfg, 'family_dash/update.py'), ...args], env(cfg, url));

/** v1.1.0 with a change in every HA file. */
const next = (version = 'v1.1.0', tag = version) => fakeRepo(version, {
  'deploy/update.py': (t) => `${t}# ${tag}\n`,
  'deploy/family_dash_updater.yaml': (t) => `${t}# ${tag}\n`,
  'deploy/family_dash_arr.yaml': (t) => `${t}# ${tag}\n`,
  'deploy/loader.js': (t) => `${t}// ${tag}\n`,
  [`${CHORES}/const.py`]: (t) => `${t}# ${tag}\n`,
  [`${CHORES}/new.py`]: () => `# ${tag}\n`,
});

const dirty = (cfg: string) => ['family_dash/stage', 'family_dash/previous.new'].filter((d) => existsSync(join(cfg, d)));

test('every HA file lands with this updater\'s repository and key; a file that is gone goes too', async () => {
  const { gh, cfg, loaded } = await setup();
  try {
    put(join(cfg, CHORES, 'gone.py'), 'old\n');
    put(join(cfg, CHORES, '__pycache__/x.pyc'), 'x');
    const two = next();
    publish(gh.files, 'v1.1.0', release(two));
    const r = await update(cfg, gh.url, loaded, 'v1.1.0');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /^Installed v1\.1\.0 \(sha256 [0-9a-f]{12}\.\.\.\)\. Not running yet: open Home as an admin and hold Hold to restart\.\nrestart\n$/);
    const got = snapshot(cfg);
    assert.equal(got['www/family-dash/dash.js'], 'dash v1.1.0\n');
    assert.equal(got['family_dash/installed.txt'], 'v1.1.0\n');
    assert.match(got['www/family-dash/loader.js'], /\/\/ v1\.1\.0\n$/);
    assert.match(got['packages/family_dash_arr.yaml'], /# v1\.1\.0\n$/);
    assert.match(got['packages/family_dash_updater.yaml'], new RegExp(`repos/${REPO}/releases[\\s\\S]*state: "${two.marker}"`));
    assert.match(got[`${CHORES}/new.py`], /v1\.1\.0/);
    assert.equal(got[`${CHORES}/gone.py`], undefined);
    assert.ok(got['family_dash/update.py'].includes(`\nREPO = "${REPO}"\nPUBKEY = "${keys.publicKey}"\n`));
    assert.ok(!got['packages/family_dash_updater.yaml'].includes('__REPO__') && !got['family_dash/update.py'].includes('__REPO__'));
    assert.deepEqual(dirty(cfg), []);
  } finally { await gh.close(); }
});

test('a house without TV & Movies or House chores gets neither', async () => {
  const gh = await server();
  const cfg = house(CY, { 'www/family-dash/dash.js': 'x' });
  try {
    const first = fakeRepo('v1.0.0');
    assert.equal((await install(first.dir, ARGS, { cfg, releases: null })).code, 0);
    publish(gh.files, 'v1.1.0', release(next()));
    const r = await update(cfg, gh.url, first.marker, 'v1.1.0');
    assert.equal(r.code, 0, r.out);
    assert.equal(existsSync(join(cfg, 'packages/family_dash_arr.yaml')), false);
    assert.equal(existsSync(join(cfg, 'custom_components')), false);
    assert.match(r.out, /\nrestart\n$/); // the updater package changed: one marker covers all
  } finally { await gh.close(); }
});

test('anything wrong with the release leaves every file as it was', async () => {
  const { gh, cfg, loaded } = await setup();
  try {
    const evil = keyFromPassphrase('somebody else entirely guessing words');
    const two = next();
    const good = release(two);
    const bundleOf = (change: (doc: { version: string; files: Record<string, string> }) => void) => {
      const doc = JSON.parse(good['ha-files.json']);
      change(doc);
      return release(two, { files: JSON.stringify(doc) });
    };
    const added = (path: string, text = 'x\n') => bundleOf((d) => { d.files[path] = text; });
    const cases: Array<[string, Files, number]> = [
      ['no ha-files signature', { ...good, 'ha-files.json.sig': '' }, 6],
      ['the dash.js signature for the bundle', { ...good, 'ha-files.json.sig': good['dash.js.sig'] }, 6],
      ['the bundle signature for dash.js', { ...good, 'dash.js.sig': good['ha-files.json.sig'] }, 6],
      ['dash.js swapped after signing', { ...good, 'dash.js': 'tampered' }, 6],
      ['bundle swapped after signing', { ...good, 'ha-files.json': `${good['ha-files.json']} ` }, 6],
      ['signed with another key', release(two, { key: evil.privateKey }), 6],
      ['signed for another version', release({ ...two, version: 'v1.0.9' }), 6],
      ['another version inside', bundleOf((d) => { d.version = 'v1.0.9'; }), 7],
      ['not JSON', release(two, { files: 'nope' }), 7],
      ['configuration.yaml', added('configuration.yaml'), 7],
      ['secrets.yaml', added('secrets.yaml'), 7],
      ['the house package', added('packages/family_dash.yaml'), 7],
      ['out of the folder', added(`${CHORES}/../../evil.py`), 7],
      ['a hidden file', added(`${CHORES}/.evil.py`), 7],
      ['an absolute path', added('/etc/evil'), 7],
      ['a bytecode cache', added(`${CHORES}/__pycache__/x.py`), 7],
      ['another integration', added('custom_components/other/x.py'), 7],
      ['a file short', bundleOf((d) => { delete d.files['www/family-dash/loader.js']; }), 7],
      ['a .py that doesn\'t compile', added(`${CHORES}/bad.py`, 'def (:\n'), 7],
      ['a new update.py that doesn\'t compile', bundleOf((d) => { d.files['family_dash/update.py'] += 'def (:\n'; }), 7],
      ['a new update.py with a blank left', bundleOf((d) => { d.files['family_dash/update.py'] += '# __PUBKEY__\n'; }), 7],
      ['a new update.py without its lines', bundleOf((d) => { d.files['family_dash/update.py'] = 'print()\n'; }), 7],
      ['a new update.py with a line twice', bundleOf((d) => { d.files['family_dash/update.py'] += '\nREPO = "__REPO__"\n'; }), 7],
      ['a huge bundle', { ...good, 'ha-files.json': ' '.repeat(2_000_001) }, 5],
    ];
    const before = snapshot(cfg);
    for (const [name, assets, code] of cases) {
      publish(gh.files, 'v1.1.0', assets);
      const r = await update(cfg, gh.url, loaded, 'v1.1.0');
      assert.equal(r.code, code, `${name}: ${r.out}`);
      assert.deepEqual(snapshot(cfg), before, name);
      assert.equal(existsSync(join(cfg, '..', 'evil.py')), false, name);
    }
    delete gh.files['/v1.1.0/ha-files.json'];
    assert.equal((await update(cfg, gh.url, loaded, 'v1.1.0')).code, 4);
    assert.deepEqual(snapshot(cfg), before);
  } finally { await gh.close(); }
});

test('arguments: one command, an optional loaded marker, nothing else; never older', async () => {
  const { gh, cfg, loaded } = await setup();
  try {
    publish(gh.files, 'v1.1.0', release(next()));
    for (const args of [[], [''], ['v1.1.0; rm -rf /'], ['v1.1.0', '--extra'], [loaded, 'v1.1.0', '--extra'], ['restart']]) {
      assert.equal((await update(cfg, gh.url, ...args)).code, 2, JSON.stringify(args));
    }
    assert.equal((await update(cfg, gh.url, 'v9.9.9')).code, 4); // no such release
    assert.equal((await update(cfg, gh.url, 'v1.1.0')).code, 0); // one argument: the shell command from before the restart
    assert.equal((await update(cfg, gh.url, loaded, 'v1.1.0')).code, 3);
    assert.equal((await update(cfg, gh.url, 'unknown', 'v1.0.0')).code, 3);
  } finally { await gh.close(); }
});

test('a swap that fails half way puts everything back; a run after one that stopped repairs first', async () => {
  const { gh, cfg, loaded } = await setup();
  try {
    publish(gh.files, 'v1.1.0', release(next()));
    // A folder where loader.js goes: arr, House chores and the updater package are already in by then.
    rmSync(join(cfg, 'www/family-dash/loader.js'));
    mkdirSync(join(cfg, 'www/family-dash/loader.js'));
    const before = snapshot(cfg);
    const r = await update(cfg, gh.url, loaded, 'v1.1.0');
    assert.equal(r.code, 8, r.out);
    assert.match(r.out, /The old files are back/);
    const after = snapshot(cfg);
    for (const [f, text] of Object.entries(before)) assert.equal(after[f], text, f);
    assert.equal(after[`${CHORES}/new.py`], undefined);
    rmSync(join(cfg, 'www/family-dash/loader.js'), { recursive: true });
    put(join(cfg, 'www/family-dash/loader.js'), 'loader\n');

    // A run that stopped half way: its set says "swapping", and some new files are in.
    assert.equal((await update(cfg, gh.url, loaded, 'v1.1.0')).code, 0);
    const set = join(cfg, 'family_dash/previous/set.json');
    writeFileSync(set, JSON.stringify({ ...JSON.parse(readFileSync(set, 'utf8')), state: 'swapping' }));
    put(join(cfg, 'www/family-dash/dash.js'), 'half');
    assert.equal((await update(cfg, gh.url, loaded, 'status')).code, 0); // status changes nothing
    assert.equal(readFileSync(join(cfg, 'www/family-dash/dash.js'), 'utf8'), 'half');
    const again = await update(cfg, gh.url, loaded, 'v1.0.5');
    assert.equal(again.code, 4, again.out); // the old files are back first, then this release turns out not to exist
    assert.equal(readFileSync(join(cfg, 'www/family-dash/dash.js'), 'utf8'), 'dash v1.0.0\n');
    assert.equal(readFileSync(join(cfg, 'family_dash/installed.txt'), 'utf8'), 'v1.0.0\n');
  } finally { await gh.close(); }
});

test('no restart line when only dash.js, loader.js or update.py changed', async () => {
  const { gh, cfg, loaded, first } = await setup();
  try {
    const two = fakeRepo('v1.1.0', { 'deploy/update.py': (t) => `${t}# new\n`, 'deploy/loader.js': (t) => `${t}// new\n` });
    assert.equal(two.marker, first.marker);
    publish(gh.files, 'v1.1.0', release(two));
    const r = await update(cfg, gh.url, loaded, 'v1.1.0');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /^Installed v1\.1\.0 \(sha256 [0-9a-f]{12}\.\.\.\)\.\n$/);
    assert.match(readFileSync(join(cfg, 'family_dash/update.py'), 'utf8'), /# new\n$/);
  } finally { await gh.close(); }
});

test('status and undo: only the version Home Assistant still runs can come back', async () => {
  const { gh, cfg, loaded } = await setup();
  try {
    const status = async (l = loaded) => (await update(cfg, gh.url, l, 'status')).out.trim();
    const PARTS = '\nparts arr yes chores yes line yes keys yes';
    const undo = (l = loaded) => update(cfg, gh.url, l, 'undo');
    assert.equal(await status(), `installed v1.0.0 disk ${loaded} undo no${PARTS}`);
    assert.equal((await undo()).code, 10);
    const two = next();
    publish(gh.files, 'v1.1.0', release(two));
    const before = snapshot(cfg);
    assert.equal((await update(cfg, gh.url, loaded, 'v1.1.0')).code, 0);
    assert.equal(await status(), `installed v1.1.0 disk ${two.marker} undo yes${PARTS}`);
    assert.equal(await status('unknown'), `installed v1.1.0 disk ${two.marker} undo no${PARTS}`);
    assert.equal((await undo('unknown')).code, 10);
    assert.equal((await update(cfg, gh.url, 'undo')).code, 10);
    assert.equal((await undo(two.marker)).code, 10); // after the restart
    const r = await undo();
    assert.equal(r.code, 0, r.out);
    const after = snapshot(cfg);
    for (const [f, text] of Object.entries(before)) assert.equal(after[f], text, f);
    assert.equal(after[`${CHORES}/new.py`], undefined);
    assert.equal(await status(), `installed v1.0.0 disk ${loaded} undo no${PARTS}`);
    assert.equal((await undo()).code, 10); // twice

    // Two installs without a restart, then undo: what Home Assistant runs, not the one in between.
    assert.equal((await update(cfg, gh.url, loaded, 'v1.1.0')).code, 0);
    publish(gh.files, 'v1.2.0', release(next('v1.2.0')));
    assert.equal((await update(cfg, gh.url, loaded, 'v1.2.0')).code, 0);
    assert.equal((await undo()).code, 0);
    const back = snapshot(cfg);
    for (const [f, text] of Object.entries(before)) assert.equal(back[f], text, f);
  } finally { await gh.close(); }
});

test('one update at a time, and a slow server ends within the deadline', async () => {
  const { gh, cfg, loaded } = await setup();
  const sockets: Socket[] = [];
  const slow = createServer((s) => sockets.push(s)); // accepts, never answers
  await new Promise<void>((r) => slow.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(slow.address() as { port: number }).port}`;
  try {
    const held = spawn('python3', ['-c', 'import fcntl,sys,time\nf=open(sys.argv[1],"w")\nfcntl.flock(f,fcntl.LOCK_EX)\nprint("held",flush=True)\ntime.sleep(60)', join(cfg, 'family_dash/lock')]);
    await new Promise((r) => held.stdout.once('data', r));
    const busy = await update(cfg, gh.url, loaded, 'v1.1.0');
    const adding = await update(cfg, gh.url, loaded, 'add-chores');
    held.kill();
    assert.equal(adding.code, 9, adding.out);
    assert.equal(busy.code, 9, busy.out);
    assert.match(busy.out, /Another update is running/);

    const started = Date.now();
    const r = await exec('python3', [join(cfg, 'family_dash/update.py'), loaded, 'v1.1.0'], env(cfg, url, { FAMILY_DASH_DEADLINE: '1' }));
    assert.equal(r.code, 4, r.out);
    assert.match(r.out, /longer than 1 seconds/);
    assert.ok(Date.now() - started < 15_000);
  } finally {
    for (const s of sockets) s.destroy();
    slow.close();
    await gh.close();
  }
});

test('chain: the update.py that install.sh writes installs release 1, and release 1\'s installs release 2', async () => {
  const gh = await server();
  const cfg = house(CY, { 'www/family-dash/dash.js': 'x' });
  const temp1 = temp('chain');
  try {
    const first = fakeRepo('v1.0.0');
    assert.equal((await install(first.dir, ARGS, { cfg, releases: null })).code, 0);
    const written = readFileSync(join(cfg, 'family_dash/update.py'), 'utf8');
    assert.ok(written.includes(`\nREPO = "${REPO}"\nPUBKEY = "${keys.publicKey}"\n`), 'install.sh fills the two lines');
    put(join(temp1, 'update.py'), written);
    const releases = [1, 2].map((n) => fakeRepo(`v1.${n}.0`, { 'deploy/update.py': (t) => `${t}# release ${n}\n` }));
    for (const r of releases) publish(gh.files, r.version, release(r));
    for (const [i, r] of releases.entries()) {
      const got = await update(cfg, gh.url, first.marker, r.version);
      assert.equal(got.code, 0, got.out);
      const script = readFileSync(join(cfg, 'family_dash/update.py'), 'utf8');
      assert.match(script, new RegExp(`# release ${i + 1}\n$`));
      assert.ok(script.includes(`\nREPO = "${REPO}"\nPUBKEY = "${keys.publicKey}"\n`));
      assert.equal(script.replace(`# release ${i + 1}\n`, ''), written, 'only the two lines differ from the file install.sh wrote');
    }
  } finally { await gh.close(); }
});

// add-arr and add-chores: TV & Movies and House chores for the first time.

/** A house with neither part and v1.0.0 installed and published. `configuration` and `secrets` replace what the install left. */
async function bare(o: { configuration?: string; secrets?: string } = {}) {
  const first = fakeRepo('v1.0.0');
  const gh = await server();
  const cfg = house(CY, { 'www/family-dash/dash.js': 'dash v1.0.0\n' });
  const r = await install(first.dir, ARGS, { cfg, releases: null });
  assert.equal(r.code, 0, r.out);
  put(join(cfg, 'family_dash/installed.txt'), 'v1.0.0\n');
  if (o.configuration !== undefined) put(join(cfg, 'configuration.yaml'), o.configuration);
  if (o.secrets !== undefined) put(join(cfg, 'secrets.yaml'), o.secrets);
  publish(gh.files, 'v1.0.0', release(first));
  return { first, gh, cfg, loaded: first.marker };
}

const FOLDER = 'homeassistant:\n  packages: !include_dir_named packages\n';
const OTHER = 'homeassistant:\n  packages: !include_dir_merge_named things\n';
const KEYS = 'sonarr_api_key: "paste-the-sonarr-key"\nradarr_api_key: "paste-the-radarr-key"\n';
/** What a release's bundle says each part is, as { path under /config: text }. */
const signedPart = (repo: { dir: string; version: string }, prefix: string) => Object.fromEntries(
  Object.entries(JSON.parse(release(repo)['ha-files.json']).files as Record<string, string>).filter(([path]) => path.startsWith(prefix)));
const ARR = 'packages/family_dash_arr.yaml';

test('add-arr and add-chores put in place exactly the signed text of the installed version, and change nothing else', async () => {
  const { first, gh, cfg, loaded } = await bare();
  try {
    publish(gh.files, 'v1.1.0', release(next())); // a newer release is out: the add stays with the installed one
    let before = snapshot(cfg);
    const a = await update(cfg, gh.url, loaded, 'add-arr'); // the named layout: no keys needed, the file does nothing yet
    assert.equal(a.code, 0, a.out);
    assert.equal(a.out, 'Added TV & Movies.\n');
    assert.deepEqual(snapshot(cfg), { ...before, ...signedPart(first, ARR) });
    before = snapshot(cfg);
    const c = await update(cfg, gh.url, loaded, 'add-chores');
    assert.equal(c.code, 0, c.out);
    assert.equal(c.out, 'Added House chores.\n');
    assert.ok(Object.keys(signedPart(first, `${CHORES}/`)).length > 2);
    assert.deepEqual(snapshot(cfg), { ...before, ...signedPart(first, `${CHORES}/`) });
    assert.equal(existsSync(join(cfg, 'family_dash/previous')), false);
    assert.deepEqual(dirty(cfg), []);
    for (const [cmd, said] of [['add-arr', 'TV & Movies is already installed.'], ['add-chores', 'House chores is already installed.']]) {
      const again = await update(cfg, gh.url, loaded, cmd);
      assert.equal(again.code, 3, again.out);
      assert.equal(again.out.trim(), said);
    }
  } finally { await gh.close(); }
});

test('add: keys first in the folder and other layouts; House chores needs none', async () => {
  for (const [name, configuration] of [['folder', FOLDER], ['other', OTHER], ['no packages', 'default_config:\n'],
    ['the updater line commented out', CY.replace('family_dash_updater:', '# family_dash_updater:')]]) {
    for (const secrets of [undefined, 'sonarr_api_key: x\n', 'sonarr_api_key: x\n# radarr_api_key: y\n']) {
      const { gh, cfg, loaded } = await bare({ configuration, secrets });
      try {
        const before = snapshot(cfg);
        const r = await update(cfg, gh.url, loaded, 'add-arr');
        assert.equal(r.code, 12, `${name}: ${r.out}`);
        assert.equal(r.out.trim(), 'Add sonarr_api_key and radarr_api_key to secrets.yaml first.');
        assert.deepEqual(snapshot(cfg), before, name);
        assert.equal((await update(cfg, gh.url, loaded, 'add-chores')).code, 0, name);
        put(join(cfg, 'secrets.yaml'), KEYS); // placeholders count
        const ok = await update(cfg, gh.url, loaded, 'add-arr');
        assert.equal(ok.code, 0, `${name}: ${ok.out}`);
      } finally { await gh.close(); }
    }
  }
});

test('add: everything that stops it leaves every file as it was', async () => {
  const { first, gh, cfg, loaded } = await bare();
  const state = join(cfg, 'family_dash/installed.txt');
  try {
    const refused = async (cmd: string, code: number, said: RegExp, name = cmd) => {
      const before = snapshot(cfg);
      const r = await update(cfg, gh.url, loaded, cmd);
      assert.equal(r.code, code, `${name}: ${r.out}`);
      assert.match(r.out, said, name);
      assert.deepEqual(snapshot(cfg), before, name);
      assert.deepEqual(dirty(cfg), [], name);
    };
    for (const cmd of ['add', 'add-tv', 'add-arr;']) await refused(cmd, 2, /Usage: .*add-arr \| add-chores/);
    assert.equal((await update(cfg, gh.url, loaded, 'add-arr', 'add-chores')).code, 2);

    unlinkSync(state);
    for (const cmd of ['add-arr', 'add-chores']) await refused(cmd, 13, /^No signed release is installed yet\. Run the installer line\.\n$/);

    put(state, 'v1.0.5\n'); // no such release
    await refused('add-chores', 4, /^Download failed: /);
    put(state, 'v1.0.0\n');

    const good = release(first);
    const evil = keyFromPassphrase('somebody else entirely guessing words');
    const otherVersion = JSON.stringify({ ...JSON.parse(good['ha-files.json']), version: 'v1.0.9' });
    const cases: Array<[string, Files, number]> = [
      ['signed with another key', release(first, { key: evil.privateKey }), 6],
      ['the dash.js signature', { ...good, 'ha-files.json.sig': good['dash.js.sig'] }, 6],
      ['bundle swapped after signing', { ...good, 'ha-files.json': `${good['ha-files.json']} ` }, 6],
      ['another version inside', release(first, { files: otherVersion }), 7],
    ];
    for (const [name, assets, code] of cases) {
      publish(gh.files, 'v1.0.0', assets);
      for (const cmd of ['add-arr', 'add-chores']) await refused(cmd, code, /Nothing installed\./, name);
    }
    publish(gh.files, 'v1.0.0', good);

    // Something in the way of the part: the move fails.
    mkdirSync(join(cfg, ARR));
    put(join(cfg, ARR, 'mine'), 'mine\n');
    await refused('add-arr', 8, /^Install failed: .*\. Nothing changed\.\n$/s);
    rmSync(join(cfg, ARR), { recursive: true });
    put(join(cfg, 'custom_components'), 'a file\n');
    await refused('add-chores', 8, /Nothing changed\./);
  } finally { await gh.close(); }
});

test('add: a copy that stops half way is removed again', async () => {
  const { gh, cfg, loaded } = await bare();
  // As on a disk of its own: the move becomes a copy, which fails after writing.
  const half = 'import runpy, shutil, sys\ndef half(src, dst):\n    shutil.copytree(src, dst)\n    raise OSError("disk full")\n'
    + 'shutil.move = half\nsys.argv = sys.argv[1:]\nrunpy.run_path(sys.argv[0], run_name="__main__")\n';
  try {
    for (const incomplete of [false, true]) {
      if (incomplete) put(join(cfg, CHORES, 'old.py'), 'old\n');
      const r = await exec('python3', ['-c', half, join(cfg, 'family_dash/update.py'), loaded, 'add-chores'], env(cfg, gh.url));
      assert.equal(r.code, 8, r.out);
      assert.equal(r.out, 'Install failed: disk full. Nothing changed.\n');
      assert.equal(existsSync(join(cfg, CHORES)), false);
      assert.deepEqual(dirty(cfg), []);
    }
  } finally { await gh.close(); }
});

test('add-chores replaces a folder without manifest.json', async () => {
  const { first, gh, cfg, loaded } = await bare();
  try {
    put(join(cfg, CHORES, 'leftover.py'), 'old\n');
    const before = snapshot(cfg);
    delete before[`${CHORES}/leftover.py`];
    assert.equal((await update(cfg, gh.url, loaded, 'add-chores')).code, 0);
    assert.deepEqual(snapshot(cfg), { ...before, ...signedPart(first, `${CHORES}/`) });
  } finally { await gh.close(); }
});

test('add: a later install updates the added parts, undo keeps them, and a waiting update refuses an add', async () => {
  const { first, gh, cfg, loaded } = await bare();
  try {
    const two = next();
    publish(gh.files, 'v1.1.0', release(two));
    assert.equal((await update(cfg, gh.url, loaded, 'v1.1.0')).code, 0); // waits for its restart
    const waiting = snapshot(cfg);
    for (const cmd of ['add-arr', 'add-chores']) {
      const r = await update(cfg, gh.url, loaded, cmd);
      assert.equal(r.code, 11, r.out);
      assert.equal(r.out.trim(), 'Restart Home Assistant first: an update waits for it.');
    }
    assert.deepEqual(snapshot(cfg), waiting);
    assert.equal((await update(cfg, gh.url, loaded, 'undo')).code, 0);

    for (const cmd of ['add-arr', 'add-chores']) assert.equal((await update(cfg, gh.url, loaded, cmd)).code, 0);
    assert.equal((await update(cfg, gh.url, loaded, 'v1.1.0')).code, 0);
    assert.match(snapshot(cfg)[ARR], /# v1\.1\.0\n$/);
    assert.match(snapshot(cfg)[`${CHORES}/const.py`], /# v1\.1\.0\n$/);
    assert.equal((await update(cfg, gh.url, loaded, 'undo')).code, 0);
    const back = snapshot(cfg);
    for (const [path, text] of Object.entries({ ...signedPart(first, ARR), ...signedPart(first, `${CHORES}/`) })) assert.equal(back[path], text, path);
    assert.equal(back[`${CHORES}/new.py`], undefined);
  } finally { await gh.close(); }
});

test('status: the parts line, one layout at a time; it never says what is in the files', async () => {
  const { gh, cfg, loaded } = await bare();
  const said: string[] = [];
  const parts = async () => {
    const r = await update(cfg, gh.url, loaded, 'status');
    assert.equal(r.code, 0, r.out);
    said.push(r.out);
    const [first, second, end] = r.out.split('\n');
    assert.equal(first, `installed v1.0.0 disk ${loaded} undo no`);
    assert.equal(end, '');
    return second;
  };
  const cy = (text: string) => put(join(cfg, 'configuration.yaml'), text);
  const sec = (text: string) => put(join(cfg, 'secrets.yaml'), text);
  try {
    assert.equal(await parts(), 'parts arr no chores no line no keys no');
    const line = '    family_dash_arr: !include packages/family_dash_arr.yaml\n';
    cy(`${CY}${line}`);
    assert.match(await parts(), / line yes /);
    cy(`${CY}${line}`.replace(/\n/g, '\r\n'));
    assert.match(await parts(), / line yes /);
    cy(`${CY}    # ${line.trim()}\n`);
    assert.match(await parts(), / line no /);
    cy(`${CY}    family_dash_arr:\n !include packages/family_dash_arr.yaml\n`); // a pattern never reads across lines
    assert.match(await parts(), / line no /);
    cy(FOLDER);
    assert.match(await parts(), / line yes /);
    cy(OTHER);
    assert.match(await parts(), / line other /);
    rmSync(join(cfg, 'configuration.yaml'));
    assert.match(await parts(), / line other /);
    cy(`${CY}# zq-private-word\n`);

    sec('sonarr_api_key: zq-sonarr-value\n');
    assert.match(await parts(), / keys no$/);
    sec('wifi: zq-wifi-value\nsonarr_api_key: zq-sonarr-value\nradarr_api_key: zq-radarr-value\n');
    assert.match(await parts(), / keys yes$/);
    sec(`\ufeff${KEYS}\u0000`);
    assert.match(await parts(), / keys yes$/);
    writeFileSync(join(cfg, 'secrets.yaml'), Buffer.from([0xff, 0xfe, 0x0a])); // not UTF-8
    assert.match(await parts(), / keys no$/);
    rmSync(join(cfg, 'secrets.yaml'));
    mkdirSync(join(cfg, 'secrets.yaml')); // can't be read
    assert.match(await parts(), / keys no$/);
    rmSync(join(cfg, 'secrets.yaml'), { recursive: true });

    // Exit 12 with one key there, then an add: neither says a value or any other text of the two files.
    cy(`${FOLDER}# zq-private-word\n`);
    sec('sonarr_api_key: zq-sonarr-value\n');
    const short = await update(cfg, gh.url, loaded, 'add-arr');
    assert.equal(short.code, 12, short.out);
    sec('sonarr_api_key: zq-sonarr-value\nradarr_api_key: zq-radarr-value\n');
    const added = await update(cfg, gh.url, loaded, 'add-arr');
    assert.equal(added.code, 0, added.out);
    assert.equal(await parts(), 'parts arr yes chores no line yes keys yes');
    assert.doesNotMatch([...said, short.out, added.out].join(''), /zq-/);
  } finally { await gh.close(); }
});
