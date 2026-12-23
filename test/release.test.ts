import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error plain JS module
import { changelogSection, checkFiles, previousTag, release, runState, hasAssets } from '../scripts/release.mjs';
// @ts-ignore plain JS module
import { buildDash, changeList, newestSigned, signTag } from '../scripts/sign.mjs';
// @ts-ignore plain JS module
import { bundle } from '../scripts/ha-files.mjs';
// @ts-ignore plain JS module
import { DASH, HA_FILES, signRelease, verifyRelease } from '../scripts/signkey.mjs';
import { CHORES, fakeRepo, keys, put, sha, walk } from './ha-helpers.ts';

test('release checks: CHANGELOG section, package version, previous tag, run state', () => {
  const log = '# Changelog\n\n## v0.13.0\n- a\n\n## v0.12.2\n- b\n';
  assert.equal(changelogSection(log, 'v0.13.0'), '## v0.13.0\n- a');
  assert.equal(changelogSection(log, 'v0.12.2'), '## v0.12.2\n- b');
  assert.equal(changelogSection(log, 'v0.1.0'), null);
  assert.equal(changelogSection('## v0.13.01\n', 'v0.13.0'), null);
  assert.deepEqual(checkFiles('v0.13.0', '{"version":"0.13.0"}', log), []);
  assert.equal(checkFiles('v0.13.1', '{"version":"0.13.0"}', log).length, 2);
  assert.equal(previousTag(['v0.9.4', 'v0.12.2', 'v0.10.0', 'v0.13.0', 'junk'], 'v0.13.0'), 'v0.12.2');
  assert.equal(previousTag([], 'v0.1.0'), null);
  assert.deepEqual(runState([]), { state: 'wait' });
  assert.deepEqual(runState([{ status: 'in_progress' }]), { state: 'wait' });
  assert.deepEqual(runState([{ status: 'completed', conclusion: 'success' }]), { state: 'ok' });
  assert.equal(runState([{ status: 'completed', conclusion: 'failure', url: 'u' }]).state, 'failed');
  const assets = [{ name: 'dash.js' }, { name: 'dash.js.sha256' }, { name: 'loader.js' }];
  assert.ok(hasAssets(assets, 'v0.33.0')); // an older tag can still be signed
  assert.ok(!hasAssets(assets, 'v0.34.0'));
  assert.ok(hasAssets([...assets, { name: 'ha-files.json' }], 'v0.34.0'));
  assert.ok(!hasAssets([{ name: 'dash.js' }], 'v0.33.0'));
});

// A real git repo with a bare "origin"; gh is faked.
function fixture(version = '0.13.0') {
  const dir = mkdtempSync(join(tmpdir(), 'fd-release-'));
  const origin = join(dir, 'origin.git');
  const work = join(dir, 'work');
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dir, 'clone', '-q', origin, work);
  git(work, 'config', 'user.email', 't@example.invalid'); git(work, 'config', 'user.name', 't'); git(work, 'config', 'commit.gpgsign', 'false'); git(work, 'config', 'tag.gpgsign', 'false');
  git(work, 'checkout', '-q', '-b', 'main');
  const commit = (v: string, msg: string) => {
    writeFileSync(join(work, 'package.json'), JSON.stringify({ version: v }));
    writeFileSync(join(work, 'CHANGELOG.md'), `# Changelog\n\n## v${v}\n- ${msg}\n`);
    git(work, 'add', '.'); git(work, 'commit', '-q', '-m', msg);
  };
  commit('0.12.2', 'old'); git(work, 'tag', 'v0.12.2');
  commit(version, 'new');
  git(work, 'push', '-q', 'origin', 'main', '--tags');
  return { dir, work, origin, git, commit };
}

function harness(work: string, gh: { runs?: unknown[][]; assetsAfter?: number } = {}) {
  const calls: string[] = [];
  let polls = 0;
  const run = (cmd: string, args: string[]) => {
    calls.push(`${cmd} ${args.join(' ')}`);
    if (cmd === 'gh') {
      if (args[0] === 'auth') return 'ok';
      if (args[0] === 'release') { polls++; return JSON.stringify({ assets: polls > (gh.assetsAfter ?? 1) ? [{ name: 'dash.js' }, { name: 'dash.js.sha256' }] : [] }); }
      if (args[0] === 'run') return JSON.stringify(gh.runs?.[Math.min(polls - 1, gh.runs.length - 1)] ?? []);
    }
    return execFileSync(cmd, args, { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  };
  const signed: string[] = [];
  const out: string[] = [];
  return { calls, signed, out, opts: { repo: 'o/r', run, log: (l: string) => out.push(l), sleep: async () => {}, sign: async (v: string) => { signed.push(v); } } };
}

test('release: dry run checks without tagging', async () => {
  const f = fixture();
  const h = harness(f.work);
  const r = await release({ ...h.opts, version: 'v0.13.0', dryRun: true });
  assert.equal(r.dryRun, true);
  assert.ok(h.out.join('\n').includes('- new'));
  assert.ok(!h.calls.some((c) => c.startsWith('git tag -a') || c.startsWith('git push')));
  assert.equal(f.git(f.origin, 'tag', '-l', 'v0.13.0'), '');
  await assert.rejects(release({ ...h.opts, version: 'v0.14.0', dryRun: true }), /package.json says 0.13.0[\s\S]*no "## v0.14.0"/);
});

test('release: tags main, waits for assets, signs; needs a terminal or --yes', async () => {
  const f = fixture();
  const h = harness(f.work, { assetsAfter: 2 });
  await assert.rejects(release({ ...h.opts, version: 'v0.13.0' }), /--yes/);
  assert.equal(await release({ ...h.opts, version: 'v0.13.0', confirm: async () => false }).then((r: { stopped?: boolean }) => r.stopped), true);
  assert.equal(f.git(f.origin, 'tag', '-l', 'v0.13.0'), '');
  const r = await release({ ...h.opts, version: 'v0.13.0', confirm: async () => true });
  assert.equal(r.released, true);
  assert.equal(f.git(f.origin, 'cat-file', '-t', 'v0.13.0'), 'tag'); // annotated
  assert.deepEqual(h.signed, ['v0.13.0']);
});

test('release: accepts an existing lightweight or annotated tag on main, refuses one off main', async () => {
  for (const kind of ['light', 'annotated']) {
    const f = fixture();
    if (kind === 'light') f.git(f.work, 'tag', 'v0.13.0'); else f.git(f.work, 'tag', '-a', 'v0.13.0', '-m', 'x');
    f.git(f.work, 'push', '-q', 'origin', 'v0.13.0');
    f.commit('0.13.0', 'docs after the tag'); f.git(f.work, 'push', '-q', 'origin', 'main');
    const h = harness(f.work);
    const r = await release({ ...h.opts, version: 'v0.13.0', yes: true });
    assert.equal(r.released, true, kind);
    assert.ok(!h.calls.some((c) => c.startsWith('git tag -a')), kind);
  }
  const f = fixture();
  f.git(f.work, 'checkout', '-q', '-b', 'side'); f.commit('0.13.0', 'side'); f.git(f.work, 'tag', 'v0.13.0'); f.git(f.work, 'push', '-q', 'origin', 'v0.13.0'); f.git(f.work, 'checkout', '-q', 'main');
  await assert.rejects(release({ ...harness(f.work).opts, version: 'v0.13.0', yes: true }), /not on main/);
});

test('release: stops early on a failed build; refuses a dirty tree or unpushed commits', async () => {
  const f = fixture();
  const h = harness(f.work, { assetsAfter: 99, runs: [[{ status: 'in_progress' }], [{ status: 'completed', conclusion: 'failure', url: 'https://example.invalid/run' }]] });
  await assert.rejects(release({ ...h.opts, version: 'v0.13.0', yes: true }), /build failure: https:\/\/example.invalid\/run/);
  assert.deepEqual(h.signed, []);

  const g = fixture();
  writeFileSync(join(g.work, 'x.txt'), 'x');
  await assert.rejects(release({ ...harness(g.work).opts, version: 'v0.13.0', yes: true }), /uncommitted/);
  g.git(g.work, 'add', '.'); g.git(g.work, 'commit', '-q', '-m', 'local');
  await assert.rejects(release({ ...harness(g.work).opts, version: 'v0.13.0', yes: true }), /not on GitHub|differs/);
});

test('release: times out after 10 minutes without assets', async () => {
  const f = fixture();
  const h = harness(f.work, { assetsAfter: 1e9 });
  let t = 0;
  await assert.rejects(release({ ...h.opts, version: 'v0.13.0', yes: true, now: () => t, sleep: async (ms: number) => { t += ms; } }), /10 minutes/);
});

test('release: the soft docs prompt when code changed but neither README nor DEPLOY did', async () => {
  // @ts-expect-error plain JS module
  const { docsWarning } = await import('../scripts/release.mjs');
  assert.equal(docsWarning(['src/panel.ts', 'CHANGELOG.md'], 'v0.20.0'), 'README.md and DEPLOY.md unchanged since v0.20.0.');
  assert.ok(docsWarning(['deploy/family_dash_arr.yaml']));
  assert.equal(docsWarning(['src/panel.ts', 'DEPLOY.md']), null);
  assert.equal(docsWarning(['src/arr.ts', 'README.md']), null);
  assert.equal(docsWarning(['CHANGELOG.md', 'package.json', 'test/arr.test.ts']), null);
  assert.equal(docsWarning([]), null);
});

/** A git repo with three tagged releases: v0.34.0 (signed), v0.35.0 (tagged, never signed) and v0.36.0. */
function releases() {
  const dir = fakeRepo('v0.34.0').dir;
  const git = (args: string[]) => execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  git(['init', '-q', '-b', 'main']);
  for (const [k, v] of [['user.email', 't@example.invalid'], ['user.name', 't'], ['commit.gpgsign', 'false'], ['tag.gpgsign', 'false'], ['core.autocrlf', 'false']]) git(['config', k, v]);
  const made = (v: string) => bundle(v, (p: string) => readFileSync(join(dir, p), 'utf8'), () => walk(dir).filter((f) => f.startsWith(`${CHORES}/`))) as string;
  const at: Record<string, string> = {};
  const tag = (v: string, path?: string) => {
    if (path) put(join(dir, path), `${existsSync(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : ''}# ${v}\n`);
    git(['add', '-A']); git(['commit', '-q', '-m', v]); git(['tag', '-a', v, '-m', v]);
    at[v] = made(v); // the ha-files.json this release carries
  };
  tag('v0.34.0');
  tag('v0.35.0', `${CHORES}/const.py`);
  tag('v0.36.0', 'deploy/family_dash_arr.yaml');
  return { dir, git, made, at };
}

const DASHJS = Buffer.from('dash v0.36.0\n');
const released = [
  { tag_name: 'v0.36.0', assets: [{ name: 'dash.js' }] },
  { tag_name: 'v0.35.0', assets: [{ name: 'dash.js' }, { name: 'ha-files.json' }] },
  { tag_name: 'v0.34.0', assets: [{ name: 'dash.js' }, { name: 'dash.js.sig' }] },
];

/**
 * The release page's files. An older release is signed with the owner's key, over `dash <tag>` and the tag's HA files;
 * `junk` names the releases whose dash.js.sig is just a file of that name.
 */
function assets(r: ReturnType<typeof releases>, junk: string[] = []) {
  return async (_repo: string, tag: string, name: string) => {
    const file = name.replace(/\.sig$/, '');
    const data = file === 'dash.js' ? `dash ${tag}\n` : r.at[tag] ?? r.made(tag);
    if (file === name) return Buffer.from(data);
    if (junk.includes(tag)) return Buffer.from('not a signature\n');
    return Buffer.from(`${signRelease(keys.privateKey, tag, sha(data), file === 'dash.js' ? DASH : HA_FILES)}\n`);
  };
}

function signing(o: { files?: string; dash?: Buffer; built?: string; junk?: string[] } = {}) {
  const r = releases();
  const out = mkdtempSync(join(tmpdir(), 'fd-sig-'));
  const log: string[] = [];
  const uploads: string[] = [];
  let asked = 0, built = 0;
  const deps = {
    cfg: { repo: 'o/r', pubkey: keys.publicKey }, git: r.git, log: (l: string) => log.push(l),
    download: async (repo: string, v: string, name: string) => (v !== 'v0.36.0' && v !== 'v0.33.0' ? assets(r, o.junk)(repo, v, name)
      : name === 'dash.js' ? o.dash ?? DASHJS : Buffer.from(o.files ?? r.made('v0.36.0'))),
    build: () => { built++; return o.built ?? sha(DASHJS); },
    releases: () => released,
    ask: async () => { asked++; return 'correct horse battery staple orange lamp'; },
    upload: (file: string) => uploads.push(file.slice(out.length + 1)),
  };
  const sign = (args: string[] = [], version = 'v0.36.0') => signTag(version, ['--out', join(out, 'dash.js.sig'), ...args], deps);
  return { r, out, log, uploads, sign, deps, asked: () => asked, built: () => built };
}

const WARN = /To read the changes: git diff [^\n]*\nIf this shows no change to a file listed above, the tag was moved: don't sign\./;

test('sign: checks both files against the tag, lists what changed since the newest signed release, signs both', async () => {
  const s = signing();
  await s.sign();
  assert.deepEqual(s.uploads, ['ha-files.json.sig', 'dash.js.sig'], 'dash.js.sig last: never a half-signed release');
  assert.equal(s.asked(), 1, 'one passphrase for both');
  const sig = (f: string) => readFileSync(join(s.out, f), 'utf8').trim();
  assert.ok(verifyRelease(keys.publicKey, 'v0.36.0', sha(DASHJS), sig('dash.js.sig')));
  assert.ok(verifyRelease(keys.publicKey, 'v0.36.0', sha(s.r.made('v0.36.0')), sig('ha-files.json.sig'), 'family-dash-ha'));
  const said = s.log.join('\n');
  assert.match(said, /changed since v0\.34\.0, the newest signed release/);
  assert.match(said, /changed  custom_components\/house_chores\/const\.py/, 'what the skipped v0.35.0 brought');
  assert.match(said, /changed  packages\/family_dash_arr\.yaml/);
  assert.doesNotMatch(said, /loader\.js/);
  assert.match(said, WARN);
});

test('sign: stops when GitHub\'s bundle or dash.js is not what the tag builds; no passphrase, nothing uploaded', async () => {
  const whole = releases().made('v0.36.0');
  for (const [o, message] of [
    [{ files: whole.replace('# v0.36.0', '# tampered') }, /HA files are not what this tag builds\. Nothing signed\./],
    [{ built: sha('something else') }, /dash\.js is not what this tag builds\. Nothing signed\./],
  ] as const) {
    const s = signing(o);
    await assert.rejects(s.sign(), message);
    assert.equal(s.asked(), 0);
    assert.deepEqual(s.uploads, []);
    assert.equal(existsSync(join(s.out, 'dash.js.sig')), false);
  }
  // A computer that builds dash.js differently can leave that one check out, and says so.
  const s = signing({ built: sha('something else') });
  await s.sign(['--skip-dash-check']);
  assert.equal(s.built(), 0);
  assert.match(s.log.join('\n'), /Warning: dash\.js was not checked/);
  assert.equal(s.uploads.length, 2);
});

test('sign: without the tag here; an older tag has dash.js only; no signed release lists every file', async () => {
  const s = signing();
  await assert.rejects(s.sign([], 'v0.37.0'), /Run git fetch --tags first/);
  s.r.git(['tag', 'v0.33.0', 'v0.34.0']);
  await s.sign([], 'v0.33.0');
  assert.deepEqual(s.uploads, ['dash.js.sig']);
  s.log.length = 0;
  s.deps.releases = () => [];
  await s.sign();
  assert.match(s.log.join('\n'), /Every file v0\.36\.0 puts in Home Assistant \(no earlier signed release to compare with\)[\s\S]*family_dash\/update\.py/);
  // A signed release from before ha-files.json is read from its tag: when that tag is missing here, that is what it says.
  s.log.length = 0;
  s.r.git(['tag', '-d', 'v0.33.0']);
  s.deps.releases = () => [{ tag_name: 'v0.33.0', assets: [{ name: 'dash.js' }, { name: 'dash.js.sig' }] }];
  s.deps.download = async (repo: string, v: string, name: string) => (v === 'v0.33.0' ? assets(s.r)(repo, v, name)
    : name === 'dash.js' ? DASHJS : Buffer.from(s.r.made('v0.36.0')));
  await s.sign();
  assert.match(s.log.join('\n'), /Every file v0\.36\.0 puts in Home Assistant \(v0\.33\.0's tag isn't here: run git fetch --tags\)[\s\S]*family_dash\/update\.py/);
});

const junked = [
  ...released,
  { tag_name: 'v0.35.0', assets: [{ name: 'dash.js' }, { name: 'dash.js.sig' }] },
];

test('sign: a file named dash.js.sig that doesn\'t check out is named and passed over', async () => {
  const s = signing({ junk: ['v0.35.0'] });
  s.deps.releases = () => junked;
  await s.sign();
  const said = s.log.join('\n');
  assert.match(said, /Warning: v0\.35\.0 has a dash\.js\.sig, but it doesn't check out/);
  assert.match(said, /changed since v0\.34\.0, the newest signed release/);
  assert.match(said, /changed  custom_components\/house_chores\/const\.py/, 'what v0.35.0 brought still shows');

  const quiet = { repo: 'o/r', pubkey: keys.publicKey, download: assets(s.r, ['v0.34.0', 'v0.35.0']), log: () => {} };
  assert.equal(await newestSigned(junked, 'v0.36.0', quiet), null, 'none of them is signed');
  assert.equal((await newestSigned(released, 'v0.36.0', { ...quiet, download: assets(s.r) }))?.tag, 'v0.34.0');
  assert.equal(await newestSigned([{ tag_name: 'v0.35.0', draft: true, assets: [{ name: 'dash.js.sig' }] }], 'v0.36.0', quiet), null);
  // A good dash.js.sig isn't enough from v0.34.0 on: the HA files' signature has to check out too.
  const noHa = async (repo: string, tag: string, name: string) => (name === 'ha-files.json.sig' ? assets(s.r)(repo, tag, 'dash.js.sig') : assets(s.r)(repo, tag, name));
  assert.equal(await newestSigned(released, 'v0.36.0', { ...quiet, download: noHa }), null);
});

test('sign: the list is against the signed HA files, so a tag moved since hides nothing', async () => {
  const s = signing();
  s.r.git(['tag', '-f', '-a', 'v0.34.0', '-m', 'moved', 'v0.36.0']);
  await s.sign();
  assert.match(s.log.join('\n'), /changed  custom_components\/house_chores\/const\.py/);
  // The diff the list points at shows nothing for that file: the line under it says what that means.
  assert.equal(s.r.git(['diff', '--name-only', 'v0.34.0', 'v0.36.0']).toString().trim(), '');
  assert.match(s.log.join('\n'), WARN);
});

test('sign: no moved-tag line where no diff is named', () => {
  const files = { 'family_dash/update.py': 'x' };
  const git = () => { throw new Error('no tag here'); };
  const said = (since: string | undefined, before: Record<string, string> | null) => changeList('v1.1.0', since, files, git, before).join('\n');
  assert.doesNotMatch(said('v1.0.0', files), WARN, 'nothing changed');
  assert.doesNotMatch(said(undefined, null), WARN, 'every file');
  assert.match(said('v1.0.0', {}), WARN);
});

test('sign: the rebuild runs no install scripts and gets neither the passphrase nor a GitHub token', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fd-build-'));
  const record = join(dir, 'record');
  // Stand-ins for npm and vite that write down what they were given.
  const note = `require('fs').appendFileSync(${JSON.stringify(record)}, JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env) }) + '\\n');`;
  put(join(dir, 'npm.js'), note);
  const git = (args: string[]) => {
    const i = args.indexOf('add');
    if (args.includes('worktree') && i >= 0) {
      const tree = args[i + 2];
      put(join(tree, 'node_modules/vite/bin/vite.js'), `${note} require('fs').mkdirSync('dist'); require('fs').writeFileSync('dist/dash.js', 'x');`);
    }
    return Buffer.from('0123456789abcdef0123456789abcdef01234567\n');
  };
  const names = ['npm_execpath', 'FAMILY_DASH_PASSPHRASE', 'GH_TOKEN', 'GITHUB_TOKEN'];
  const kept = names.map((n) => process.env[n]);
  try {
    Object.assign(process.env, { npm_execpath: join(dir, 'npm.js'), FAMILY_DASH_PASSPHRASE: 'p', GH_TOKEN: 't', GITHUB_TOKEN: 't' });
    assert.equal(buildDash('v0.36.0', git), sha('x'));
  } finally {
    names.forEach((n, i) => { if (kept[i] === undefined) delete process.env[n]; else process.env[n] = kept[i]; });
  }
  const runs = readFileSync(record, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { args: string[]; env: string[] });
  assert.deepEqual(runs.map((r) => r.args), [['ci', '--ignore-scripts'], ['build']]);
  for (const r of runs) assert.deepEqual(r.env.filter((n) => names.slice(1).includes(n)), []);
});
