// scripts/audit.mjs: what an advisory does to the PR check, on made-up reports, and that shipped code is in `dependencies`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-ignore plain JS module
import { judge } from '../scripts/audit.mjs';

const advisory = (name: string, id: string, severity = 'high') => ({ name, severity, url: `https://example.test/${id}`, title: id });
/** `npm audit --json` for these packages: each with its advisories, or the name of the package it gets one through. */
const report = (packages: Record<string, Array<string | ReturnType<typeof advisory>>> = {}) => ({
  auditReportVersion: 2,
  vulnerabilities: Object.fromEntries(Object.entries(packages).map(([name, via]) => [name, { name, severity: 'high', via }])),
});
const down = { message: 'request failed', error: { code: 'ECONNREFUSED' } };
const NO_ANSWER = "::warning::Couldn't check for advisories: npm gave no answer.";

test('audit: nothing found passes and says nothing', () => {
  assert.deepEqual(judge(report(), report()), { lines: [], code: 0 });
});

test('audit: an advisory in shipped code fails, whatever its severity, with the package and its address', () => {
  const found = report({ lit: ['lit-html'], 'lit-html': [advisory('lit-html', 'A1', 'low')] });
  assert.deepEqual(judge(found, found), { code: 1, lines: ['::error::Advisory in shipped code: lit-html (low) https://example.test/A1'] });
  // A list that names no advisory still fails.
  assert.equal(judge(report({ lit: ['gone'] }), report()).code, 1);
});

test('audit: one in a build tool only warns, once, and passes', () => {
  const all = report({
    bundler: ['dom-thing'], 'dom-thing': [advisory('dom-thing', 'B1'), advisory('dom-thing', 'B2')], minifier: [advisory('minifier', 'B3')],
  });
  assert.deepEqual(judge(report(), all), {
    code: 0,
    lines: ['::warning::Advisories in build tools: bundler, dom-thing, minifier%0Ahttps://example.test/B1%0Ahttps://example.test/B2%0A'
      + 'https://example.test/B3%0ANot in shipped code: file an idea.'],
  });
});

test('audit: both kinds: the error and the warning; a package in both reports is shipped', () => {
  const shipped = report({ 'lit-html': [advisory('lit-html', 'A1')] });
  const all = report({ 'lit-html': [advisory('lit-html', 'A1')], tool: [advisory('tool', 'B%1')] });
  assert.deepEqual(judge(shipped, all), {
    code: 1,
    lines: [
      '::error::Advisory in shipped code: lit-html (high) https://example.test/A1',
      '::warning::Advisories in build tools: tool%0Ahttps://example.test/B%251%0ANot in shipped code: file an idea.',
    ],
  });
});

test('audit: no answer warns and passes; a shipped advisory still fails when only the second call got none', () => {
  for (const none of [down, {}, null]) {
    assert.deepEqual(judge(none, none), { lines: [NO_ANSWER], code: 0 });
    assert.deepEqual(judge(report(), none), { lines: [NO_ANSWER], code: 0 });
  }
  const r = judge(report({ lit: [advisory('lit', 'A2')] }), down);
  assert.equal(r.code, 1);
  assert.equal(r.lines[1], NO_ANSWER);
});

test('audit: every package the app imports is in `dependencies`, so shipped code can\'t pass as a build tool', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.ts') && !f.startsWith('dev/'));
  const used = new Set<string>();
  for (const f of files) {
    const text = readFileSync(join('src', f), 'utf8');
    for (const re of [/^\s*(?:import|export)\b(?!\s+type\b)(?:[^'"`;=]*?\bfrom)?\s*['"]([^'"]+)['"]/gm, /\bimport\(\s*['"]([^'"]+)['"]/g]) {
      for (const [, from] of text.matchAll(re)) {
        if (!/^[./]/.test(from)) used.add(from.split('/').slice(0, from.startsWith('@') ? 2 : 1).join('/'));
      }
    }
  }
  assert.ok(used.has('lit') && used.has('@mdi/js'), 'the search finds the imports');
  const shipped = Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies);
  assert.deepEqual([...used].filter((name) => !shipped.includes(name)), []);
});
