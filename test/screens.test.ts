// ENGINEERING.md E4: a screen file imports panel.ts for types only. A runtime import would pull the panel
// into the screen and make a cycle (panel.ts already imports every screen). This test scans each
// src/screens/*.ts (the .css.ts files too: the scan is cheap) for any import or re-export of ../panel
// that is not the `import type` / `export type` form.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const panel = (n: number) => String.raw`(['"])\.\./panel(?:\.ts|\.js)?` + '\\' + n; // quote, ../panel with an optional extension, the same quote (backreference n)
// `import ... from '../panel'` and `export ... from '../panel'`: the keyword that starts the statement is the
// last import/export before `from`, and the statement may span lines.
const FROM = new RegExp(String.raw`\b(import|export)\b((?:(?!\b(?:import|export)\b)[^;'"()])*?)\bfrom\s*` + panel(3), 'g');
const BARE = new RegExp(String.raw`\bimport\s*` + panel(1), 'g');
const DYNAMIC = new RegExp(String.raw`\bimport\s*\(\s*` + panel(1), 'g');
// `import type {...}`, `import type X`, `import type * as X`, `export type {...}`. (`import type from '..'` is a default import named type.)
const TYPE_ONLY = /^\s+type\s*(?:[{*]|(?!from\b)[\w$])/;

/** The 1-based lines of every runtime import or re-export of ../panel in `text` (a statement's `import` or `export` keyword; a multi-line statement counts once, at its first line). */
export function panelRuntimeImports(text: string): number[] {
  const lineAt = (i: number) => text.slice(0, i).split('\n').length;
  const hits: number[] = [];
  for (const m of text.matchAll(FROM)) if (!TYPE_ONLY.test(m[2])) hits.push(lineAt(m.index));
  for (const m of text.matchAll(BARE)) hits.push(lineAt(m.index));
  for (const m of text.matchAll(DYNAMIC)) hits.push(lineAt(m.index));
  return hits.sort((a, b) => a - b);
}

test('panelRuntimeImports: type-only imports pass', () => {
  assert.deepEqual(panelRuntimeImports(`import type { DashPanel } from '../panel';`), []);
  assert.deepEqual(panelRuntimeImports(`import type { DashPanel } from "../panel.ts";`), []);
  assert.deepEqual(panelRuntimeImports(`export type { Sheet } from '../panel.js';`), []);
  assert.deepEqual(panelRuntimeImports(`import type {\n  A,\n  B,\n} from '../panel';`), []);
  assert.deepEqual(panelRuntimeImports(`import type X, { y } from '../panel';`), [], 'counts as type-only (tsc rejects the form anyway)');
});

test('panelRuntimeImports: every runtime form is reported', () => {
  assert.deepEqual(panelRuntimeImports(`import { x } from '../panel';`), [1]);
  assert.deepEqual(panelRuntimeImports(`import { type X } from '../panel.ts';`), [1], 'an inline type still counts');
  assert.deepEqual(panelRuntimeImports(`import '../panel';`), [1]);
  assert.deepEqual(panelRuntimeImports(`const p = await import('../panel');`), [1]);
  assert.deepEqual(panelRuntimeImports(`export { x } from '../panel';`), [1]);
  assert.deepEqual(panelRuntimeImports(`export * from '../panel';`), [1]);
  assert.deepEqual(panelRuntimeImports(`import { x } from "../panel.js";`), [1]);
  assert.deepEqual(panelRuntimeImports(`import * as P from '../panel';`), [1]);
});

test('panelRuntimeImports: a multi-line statement is reported at its first line', () => {
  assert.deepEqual(panelRuntimeImports(`import { html } from 'lit';\n\nimport {\n  x,\n} from '../panel';\n`), [3]);
  assert.deepEqual(panelRuntimeImports(`const a = 1;\nexport {\n  x,\n} from '../panel';\n`), [2]);
});

test('panelRuntimeImports: a neighbouring statement never lends its keyword or its type', () => {
  assert.deepEqual(panelRuntimeImports(`import type { A } from '../panel';\nimport { b } from '../panel';\n`), [2]);
  assert.deepEqual(panelRuntimeImports(`export const k = 1\nimport { b } from '../panel'\n`), [2]);
});

test('panelRuntimeImports: other modules are not the panel', () => {
  assert.deepEqual(panelRuntimeImports(`import { x } from '../panels';`), []);
  assert.deepEqual(panelRuntimeImports(`import { x } from '../panel-x';`), []);
  assert.deepEqual(panelRuntimeImports(`import { x } from './panel';`), []);
  assert.deepEqual(panelRuntimeImports(`import { x } from '../panel/x';`), []);
});

test('screens: no src/screens file imports panel.ts at runtime (E4)', () => {
  const dir = new URL('../src/screens/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
  assert.ok(files.length >= 16, `expected the screens' files, found ${files.length}`);
  const bad = files.flatMap((f) => panelRuntimeImports(readFileSync(new URL(f, dir), 'utf8')).map((line) => `src/screens/${f}:${line}`));
  assert.deepEqual(bad, [], `a screen imports ../panel at runtime (use \`import type\`, ENGINEERING.md E4): ${bad.join(', ')}`);
});
