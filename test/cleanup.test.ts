import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error plain JS module
import { cleanup, pickBranches } from '../scripts/cleanup.mjs';

test('cleanup picks only merged branches with no open PR, never main or the current branch', () => {
  const pick = pickBranches({
    remote: ['HEAD', 'main', 'build/v1', 'build/v2', 'build/v2-A', 'tidy/x'],
    remoteMerged: ['HEAD', 'main', 'build/v1', 'build/v2-A', 'tidy/x'],
    local: ['main', 'build/v1', 'build/v2', 'tidy/x', 'mine'],
    localMerged: ['main', 'build/v1', 'tidy/x', 'mine'],
    current: 'mine',
    open: ['tidy/x'],
  });
  assert.deepEqual(pick.remote, ['build/v1', 'build/v2-A']);
  assert.deepEqual(pick.local, ['build/v1']);
});

// A real git repo with a bare "origin"; gh is faked.
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'fd-cleanup-'));
  const origin = join(dir, 'origin.git');
  const work = join(dir, 'work');
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dir, 'clone', '-q', origin, work);
  git(work, 'config', 'user.email', 't@example.invalid'); git(work, 'config', 'user.name', 't'); git(work, 'config', 'commit.gpgsign', 'false');
  git(work, 'checkout', '-q', '-b', 'main');
  let n = 0;
  const commit = (file = 'f') => { writeFileSync(join(work, `${file.replace(/\W/g, '_')}.txt`), String(n++)); git(work, 'add', '.'); git(work, 'commit', '-q', '-m', `c${n}`); };
  commit(); git(work, 'push', '-q', 'origin', 'main');
  for (const b of ['build/v1', 'open/pr', 'build/v2']) { git(work, 'checkout', '-q', '-b', b, 'main'); commit(b); git(work, 'push', '-q', 'origin', b); }
  git(work, 'checkout', '-q', 'main');
  git(work, 'merge', '-q', '--no-ff', '-m', 'merge v1', 'build/v1');
  git(work, 'merge', '-q', '--no-ff', '-m', 'merge pr', 'open/pr');
  git(work, 'push', '-q', 'origin', 'main');
  const runner = (calls: string[][]) => (cmd: string, args: string[]) => {
    calls.push([cmd, ...args]);
    if (cmd === 'gh' && args[0] === 'auth') return '';
    if (cmd === 'gh' && args[0] === 'pr') return JSON.stringify([{ headRefName: 'open/pr' }]);
    return execFileSync(cmd, args, { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  };
  return { git, work, runner };
}

test('cleanup --dry-run deletes nothing; a run deletes only merged branches without an open PR', async () => {
  const { git, work, runner } = fixture();
  const out: string[] = [];
  const dry = await cleanup({ dryRun: true, repo: 'o/r', run: runner([]), log: (l: string) => out.push(l) });
  assert.deepEqual(dry.remote, ['build/v1']);
  assert.deepEqual(dry.local, ['build/v1']);
  assert.match(git(work, 'ls-remote', '--heads', 'origin'), /build\/v1/);

  const calls: string[][] = [];
  const done = await cleanup({ yes: true, repo: 'o/r', run: runner(calls), log: () => {} });
  assert.deepEqual(done.deleted, { remote: ['build/v1'], local: ['build/v1'] });
  const heads = git(work, 'ls-remote', '--heads', 'origin');
  assert.doesNotMatch(heads, /build\/v1/);
  assert.match(heads, /open\/pr/, 'a branch with an open PR stays');
  assert.match(heads, /build\/v2/, 'a branch not on main stays');
  assert.match(heads, /refs\/heads\/main/);
  assert.ok(!calls.some((c) => c.includes('tag')), 'tags are never touched');
});

test('cleanup asks first, and stops on no or outside a terminal', async () => {
  const { git, work, runner } = fixture();
  const stopped = await cleanup({ repo: 'o/r', run: runner([]), confirm: async () => false, log: () => {} });
  assert.deepEqual(stopped, { stopped: true });
  assert.match(git(work, 'ls-remote', '--heads', 'origin'), /build\/v1/);
  await assert.rejects(cleanup({ repo: 'o/r', run: runner([]), log: () => {} }), /--yes/);
});
