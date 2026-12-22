// The docs rule (DEPLOY.md §4 → Release checklist), the parts a machine can hold:
// - package.json's version is the CHANGELOG's top section;
// - on a release branch (build/vX.Y.Z), package.json and the CHANGELOG say that version (part branches skip);
// - deploy/ha.hash records the marker of the files Home Assistant reads only at start (scripts/ha-files.mjs writes it),
//   and when it changed since the previous CHANGELOG version, the top section says "Hold to restart after this update"
//   or "Run the installer line";
// - the House chores manifest.json says the version in which the integration last changed (deploy/chores.hash);
// - README and DEPLOY pin one commit in their installer lines, and its install.sh, deploy/ and custom_components/ are the current ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JS module
import { changelogSection, checkFiles, restartNoteOk } from '../scripts/release.mjs';
// @ts-expect-error plain JS module
import { marker, readDisk } from '../scripts/ha-files.mjs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const num = (v: string) => v.slice(1).split('.').map(Number);
const cmp = (a: string, b: string) => { const x = num(a), y = num(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };

/** The hash in force at `version`: the last ledger line at or below it. */
export function hashAt(lines: Array<[string, string]>, version: string): string | undefined {
  return lines.filter(([v]) => cmp(v, version) <= 0).sort(([a], [b]) => cmp(a, b)).at(-1)?.[1];
}

test('restartNoteOk: changed restart files need the positive phrase; a sentence that says no never counts', () => {
  const ok = (text: string) => restartNoteOk(`## v0.34.0\n- ${text}`, true);
  assert.equal(ok('**Hold to restart** after this update: the House chores package changed.'), true);
  assert.equal(ok('Hold to restart after this update.'), true);
  assert.equal(ok('**Run the installer line one more time** (⚙ Settings → Updates). It restarts Home Assistant.'), true);
  assert.equal(ok('Run the installer line again.'), true);
  assert.equal(ok('Nothing new here. Then Hold to restart after this update.'), true);
  assert.equal(ok('No Hold to restart after this update.'), false);
  assert.equal(ok('**No need to run the installer line.**'), false);
  assert.equal(ok('You don’t have to run the installer line.'), false);
  assert.equal(ok('There is no need to\n  run the installer line.'), false);
  assert.equal(ok('Nothing about it.'), false);
  assert.equal(ok('Run the `--arr` installer line again.'), false);
  assert.equal(restartNoteOk('## v0.34.0\n- No need to run the installer line.', false), true);
  assert.equal(restartNoteOk('## v0.34.0\n- anything', false), true);
});

test('hashAt: the package in force at a version', () => {
  const l: Array<[string, string]> = [['v0.18.0', 'a'], ['v0.19.1', 'b'], ['v0.22.0', 'c']];
  assert.equal(hashAt(l, 'v0.17.9'), undefined);
  assert.equal(hashAt(l, 'v0.19.0'), 'a');
  assert.equal(hashAt(l, 'v0.21.0'), 'b');
  assert.equal(hashAt(l, 'v0.22.0'), 'c');
});

test('docs: package.json version is the top CHANGELOG section', () => {
  const v = `v${JSON.parse(read('package.json')).version}`;
  const top = /^## (v\d+\.\d+\.\d+)/m.exec(read('CHANGELOG.md'))?.[1];
  assert.equal(top, v, `package.json says ${v}; the CHANGELOG's top section is ${top}`);
});

/** Problems with a release branch's version files, or null when `branch` is not a release branch (main, a part branch build/vX.Y.Z-<part>, no git). */
export function releaseBranchProblems(branch: string, pkgText: string, changelogText: string): string[] | null {
  const m = /^build\/(v\d+\.\d+\.\d+)$/.exec(branch);
  return m ? checkFiles(m[1], pkgText, changelogText) : null;
}

/** The branch under test: the pull request's head in CI, else the checked-out branch ('' without git). */
function currentBranch(): string {
  if (process.env.GITHUB_HEAD_REF) return process.env.GITHUB_HEAD_REF;
  try { return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* no git here: not a release branch */ return ''; }
}

test('releaseBranchProblems: a release branch needs its own version in package.json and the CHANGELOG', () => {
  const pkg = (v: string) => JSON.stringify({ version: v });
  const log = (v: string) => `# Changelog\n\n## v${v}\n- something\n\n## v0.28.0\n- older\n`;
  assert.ok(releaseBranchProblems('build/v0.29.0', pkg('0.28.0'), log('0.28.0'))?.length, 'old version fails');
  assert.ok(releaseBranchProblems('build/v0.29.0', pkg('0.29.0'), log('0.28.0'))?.length, 'no heading fails');
  assert.ok(releaseBranchProblems('build/v0.29.0', pkg('0.28.0'), log('0.29.0'))?.length, 'old package.json fails');
  assert.deepEqual(releaseBranchProblems('build/v0.29.0', pkg('0.29.0'), log('0.29.0')), [], 'both match passes');
  for (const b of ['build/v0.29.0-A', 'main', 'HEAD', '']) assert.equal(releaseBranchProblems(b, pkg('0.1.0'), ''), null, `${b || '(none)'} skips`);
});

test('docs: on a release branch, package.json and the CHANGELOG say the branch\'s version', (t) => {
  const branch = currentBranch();
  const problems = releaseBranchProblems(branch, read('package.json'), read('CHANGELOG.md'));
  if (problems === null) return t.skip('not a release branch');
  const v = branch.slice('build/v'.length);
  assert.deepEqual(problems, [], `${problems.join(' ')} Bump package.json to ${v} and add \`## v${v}\` to CHANGELOG.md (DEPLOY.md > Release checklist)`);
});

/** The version and the one before it, from the CHANGELOG, and the lines of a `vX.Y.Z <hash>` ledger. */
function ledger(path: string) {
  const lines = read(path).split(/\r?\n/).filter(Boolean).map((l) => l.split(' ') as [string, string]);
  const log = read('CHANGELOG.md');
  const [top, prev] = [...log.matchAll(/^## (v\d+\.\d+\.\d+)/gm)].map((m) => m[1]);
  return { lines, log, top, prev };
}

test('docs: changed restart files say "Hold to restart after this update" or "Run the installer line" (deploy/ha.hash)', () => {
  const now = marker(readDisk);
  const { lines, log, top, prev } = ledger('deploy/ha.hash');
  assert.ok(lines.some(([, h]) => h === now), `deploy/ha.hash doesn't list ${now}: run node scripts/ha-files.mjs (after bumping package.json)`);
  assert.ok(restartNoteOk(changelogSection(log, top), !prev || hashAt(lines, prev) !== now),
    `a package or House chores changed since ${prev}: the ${top} CHANGELOG section must say "Hold to restart after this update" or "Run the installer line"`);
});

test('docs: the House chores manifest.json version is the one in which the integration last changed (deploy/chores.hash)', () => {
  const manifest = JSON.parse(read('custom_components/house_chores/manifest.json'));
  const { lines } = ledger('deploy/chores.hash');
  assert.equal(`v${manifest.version}`, lines.at(-1)?.[0], 'run node scripts/chores-package.mjs (after bumping package.json)');
});

/** The commit every installer line in the text pins, or why there isn't one. */
function pinned(text: string): string[] {
  return [...text.matchAll(/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/([0-9a-f]{40})\/install\.sh/g)].map((m) => m[1]);
}

test('docs: README and DEPLOY pin one commit, and what an install takes from it is current', (t) => {
  const commits = [...pinned(read('README.md')), ...pinned(read('DEPLOY.md'))];
  assert.ok(pinned(read('README.md')).length && pinned(read('DEPLOY.md')).length, 'both name an installer line with a commit');
  assert.equal(new Set(commits).size, 1, `README and DEPLOY pin different commits: ${[...new Set(commits)].join(', ')}`);
  let changed: string;
  // Against the working tree, so a change not committed yet counts too.
  try { changed = execFileSync('git', ['diff', '--name-only', commits[0], '--', 'install.sh', 'deploy', 'custom_components'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return t.skip('this clone does not have the pinned commit'); }
  assert.equal(changed, '', 'README and DEPLOY pin an older commit than these files: pin the last code commit (DEPLOY.md > Release checklist)');
});
