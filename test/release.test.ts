import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error plain JS module
import { changelogSection, checkFiles, previousTag, release, runState, hasAssets } from '../scripts/release.mjs';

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
  assert.ok(hasAssets([{ name: 'dash.js' }, { name: 'dash.js.sha256' }, { name: 'loader.js' }]));
  assert.ok(!hasAssets([{ name: 'dash.js' }]));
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
