// The docs rule (DEPLOY.md §4 → Release checklist), the parts a machine can hold:
// - package.json's version is the CHANGELOG's top section;
// - on a release branch (build/vX.Y.Z), package.json and the CHANGELOG say that version (part branches skip);
// - deploy/arr.hash records the arr package (scripts/arr-package.mjs writes it), and when the package changed since
//   the previous CHANGELOG version, the top section says "Run the `--arr` installer line again";
// - the same for the House chores package: deploy/chores.hash (scripts/chores-package.mjs) and "Run the `--chores` installer line again";
// - the House chores manifest.json says package.json's version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JS module
import { arrNoteOk, changelogSection, checkFiles } from '../scripts/release.mjs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const num = (v: string) => v.slice(1).split('.').map(Number);
const cmp = (a: string, b: string) => { const x = num(a), y = num(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };

/** The package hash in force at `version`: the last arr.hash line at or below it. */
export function hashAt(lines: Array<[string, string]>, version: string): string | undefined {
  return lines.filter(([v]) => cmp(v, version) <= 0).sort(([a], [b]) => cmp(a, b)).at(-1)?.[1];
}

test('arrNoteOk: a changed package needs the positive phrase; "No need" never counts', () => {
  assert.equal(arrNoteOk('## v0.22.0\n- **Run the `--arr` installer line again** (new calls).', true), true);
  assert.equal(arrNoteOk('## v0.22.0\n- Run the --arr installer line again.', true), true);
  assert.equal(arrNoteOk('## v0.22.0\n- Run `install.sh --arr` again.', true), true);
  assert.equal(arrNoteOk('## v0.22.0\n- **No need to run `--arr` again.**', true), false);
  assert.equal(arrNoteOk('## v0.22.0\n- Nothing about it.', true), false);
  assert.equal(arrNoteOk('## v0.21.0\n- **No need to run `--arr` again.**', false), true);
  assert.equal(arrNoteOk('## v0.21.0\n- anything', false), true);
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

test('docs: a changed arr package says "Run the `--arr` installer line again" (deploy/arr.hash)', () => {
  const yaml = read('deploy/family_dash_arr.yaml');
  const hash = createHash('sha256').update(yaml).digest('hex').slice(0, 12);
  const lines = read('deploy/arr.hash').split('\n').filter(Boolean).map((l) => l.split(' ') as [string, string]);
  assert.ok(lines.some(([, h]) => h === hash), `deploy/arr.hash doesn't list ${hash}: run node scripts/arr-package.mjs (after bumping package.json)`);
  const log = read('CHANGELOG.md');
  const versions = [...log.matchAll(/^## (v\d+\.\d+\.\d+)/gm)].map((m) => m[1]);
  const [top, prev] = versions;
  const changed = !prev || hashAt(lines, prev) !== hash;
  assert.ok(arrNoteOk(changelogSection(log, top), changed),
    `deploy/family_dash_arr.yaml changed since ${prev}: the ${top} CHANGELOG section must say "Run the \`--arr\` installer line again"`);
});

/** The House chores rule, as arrNoteOk is the arr rule. "No need to run `--chores` again" never counts. */
const CHORES_AGAIN = /Run the `?--chores`? installer line again|Run `install\.sh --chores` again/i;
export const choresNoteOk = (section: string | undefined, changed: boolean) => !changed || CHORES_AGAIN.test(section ?? '');

test('choresNoteOk: a changed package needs the positive phrase; "No need" never counts', () => {
  assert.equal(choresNoteOk('## v0.31.0\n- **Run the `--chores` installer line again** (new files).', true), true);
  assert.equal(choresNoteOk('## v0.31.0\n- Run the --chores installer line again.', true), true);
  assert.equal(choresNoteOk('## v0.31.0\n- Run `install.sh --chores` again.', true), true);
  assert.equal(choresNoteOk('## v0.31.0\n- **No need to run `--chores` again.**', true), false);
  assert.equal(choresNoteOk('## v0.31.0\n- Run the `--arr` installer line again.', true), false);
  assert.equal(choresNoteOk('## v0.32.0\n- anything', false), true);
});

test('docs: a changed House chores package says "Run the `--chores` installer line again" (deploy/chores.hash)', () => {
  // The package script's own hash: sha256 of deploy/chores.files, first 12 hex. Its --check (npm test) keeps the file list honest.
  const hash = createHash('sha256').update(read('deploy/chores.files')).digest('hex').slice(0, 12);
  const lines = read('deploy/chores.hash').split('\n').filter(Boolean).map((l) => l.split(' ') as [string, string]);
  assert.ok(lines.some(([, h]) => h === hash), `deploy/chores.hash doesn't list ${hash}: run node scripts/chores-package.mjs (after bumping package.json)`);
  const log = read('CHANGELOG.md');
  const versions = [...log.matchAll(/^## (v\d+\.\d+\.\d+)/gm)].map((m) => m[1]);
  const [top, prev] = versions;
  const changed = !prev || hashAt(lines, prev) !== hash;
  assert.ok(choresNoteOk(changelogSection(log, top), changed),
    `the House chores files changed since ${prev}: the ${top} CHANGELOG section must say "Run the \`--chores\` installer line again"`);
});

test('docs: the House chores manifest.json version is package.json\'s version', () => {
  const manifest = JSON.parse(read('custom_components/house_chores/manifest.json'));
  assert.equal(manifest.version, JSON.parse(read('package.json')).version, 'bump both together (DEPLOY.md > Release checklist)');
});
