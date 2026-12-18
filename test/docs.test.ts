// The docs rule (DEPLOY.md §4 → Release checklist), the parts a machine can hold:
// - package.json's version is the CHANGELOG's top section;
// - deploy/arr.hash records the arr package (scripts/arr-package.mjs writes it), and when the package changed since
//   the previous CHANGELOG version, the top section says "Run the `--arr` installer line again".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
// @ts-expect-error plain JS module
import { arrNoteOk, changelogSection } from '../scripts/release.mjs';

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
