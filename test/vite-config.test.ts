// The dev server's settings and the build's refusals (vite.config.ts), checked without starting a server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

test('the dev server never serves the house snapshot or a secret file through /@fs/', async () => {
  const { default: cfg } = await import('../vite.config.ts');
  const deny = (cfg as { server?: { fs?: { deny?: string[] } } }).server?.fs?.deny ?? [];
  for (const e of ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/fixtures/**', 'house.config.json', '**/deploy/family_dash.yaml']) assert.ok(deny.includes(e), e);
});

test('DASH_COMMIT: a commit id passes, not set is a local build, anything else stops the build', async () => {
  const { dashCommit } = await import('../vite.config.ts');
  const id = '0123456789abcdef0123456789abcdef01234567';
  assert.equal(dashCommit(id), id);
  assert.equal(dashCommit(undefined), '');
  assert.throws(() => dashCommit(''), /DASH_COMMIT/);
  assert.throws(() => dashCommit('v1.2.3'), /DASH_COMMIT/);
});

test('the dev server refuses every path that names the house settings, and serves the example', async () => {
  const { isPrivatePath } = await import('../vite.config.ts');
  for (const url of [
    '/house.config.json', '/house.config.json?import', '/house.config.json?raw', '/house.config.json?url', '/@fs/home/x/repo/house.config.json',
    '/%68ouse.config.json', '/house%2Econfig%2ejson?import', '/HOUSE.CONFIG.JSON', '//house.config.json', '/house.config.json/', '/house.config.json//',
    '/x/../house.config.json', '/./house.config.json', '/%2568ouse.config.json', '/house.config.json.', '/sub%5Chouse.config.json', '/house.config.json%ff',
    '/deploy/family_dash.yaml', '/deploy//family_dash.yaml?raw', '/DEPLOY/Family_Dash.YAML', '/@fs/home/x/repo/deploy/family_dash.yaml',
    '/deploy%2Ffamily_dash.yaml', '/deploy/./family_dash.yaml',
  ]) assert.equal(isPrivatePath(url), true, url);
  for (const url of ['/house.example.json', '/src/dev/house.sample.json?import', '/house.config.json.example', '/deploy/family_dash_arr.yaml', '/deploy/family_dash_updater.yaml', '/', '/src/dev/harness.ts?t=1'])
    assert.equal(isPrivatePath(url), false, url);
});

/** What cutting the indentation would change in a source file: a line break in text that isn't HTML markup. */
function indentProblems(source: string): string[] {
  const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (n: ts.Node) => {
    const template = ts.isTemplateExpression(n) || ts.isNoSubstitutionTemplateLiteral(n);
    if (template || ts.isStringLiteral(n)) {
      // The text of its own: what an expression inside ${} holds is checked as a node of its own.
      const parts = ts.isTemplateExpression(n) ? [n.head, ...n.templateSpans.map((s) => s.literal)] : [n as ts.LiteralLikeNode];
      const raw = parts.map((p) => (template ? p.rawText ?? '' : p.getText(file))).join('\u0000');
      const line = file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1;
      const isHtml = ts.isTaggedTemplateExpression(n.parent) && n.parent.tag.getText(file) === 'html';
      if (/[\r\n]/.test(raw) && !isHtml) found.push(`line ${line}: a multi-line string that isn't html\`\``);
      if (isHtml && [...raw.matchAll(/<(pre|textarea)\b[^>]*>([\s\S]*?)<\/\1>/g)].some((m) => /[\r\n]/.test(m[2]))) found.push(`line ${line}: a <pre> or <textarea> with a line break of its own`);
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return found;
}

test('the indentation cut: line breaks stay, the spaces after them go, and only in the panel and the screens', async () => {
  const { trimIndent } = await import('../vite.config.ts');
  const cut = (id: string) => (trimIndent().transform as (code: string, id: string) => { code: string } | undefined)('html`<p>\n    a\n\t b</p>`', id)?.code;
  for (const id of ['/x/src/panel.ts', '/x/src/screens/now.ts']) assert.equal(cut(id), 'html`<p>\na\nb</p>`', id);
  for (const id of ['/x/src/screens/now.css.ts', '/x/src/styles.ts', '/x/src/updater.ts']) assert.equal(cut(id), undefined, id);
});

test('the indentation cut changes nothing on screen: no multi-line text in those files but html markup', async () => {
  // The guard sees what it is for.
  assert.equal(indentProblems('const a = `one\n  two`;').length, 1);
  assert.equal(indentProblems('const a = html`<p>${x ? `one\n  two` : ""}</p>`;').length, 1);
  assert.equal(indentProblems("const a = 'one\\\n  two';").length, 1);
  assert.equal(indentProblems('const a = html`<pre>one\n  two</pre>`;').length, 1);
  assert.equal(indentProblems('const a = html`<textarea rows="2">${x}\n  </textarea>`;').length, 1);
  assert.equal(indentProblems('const a = html`<p>\n  <pre>${\n  x}</pre>\n</p>`;').length, 0);
  const { AS_WRITTEN } = await import('../vite.config.ts');
  const files = ['src/panel.ts', ...readdirSync('src/screens').map((f) => `src/screens/${f}`)].filter((f) => AS_WRITTEN.test(`/x/${f}`));
  assert.ok(files.length > 8, files.join());
  assert.deepEqual(files.flatMap((f) => indentProblems(readFileSync(f, 'utf8')).map((p) => `${f} ${p}`)), []);
});

test('no template placeholder in any screen stylesheet: the minifier writes `;` after one at the end, and the browser then drops the next rule', () => {
  const files = readdirSync('src/screens').filter((f) => f.endsWith('.css.ts'));
  assert.ok(files.length > 5, files.join());
  assert.deepEqual(files.filter((f) => readFileSync(`src/screens/${f}`, 'utf8').includes('${')), [], 'put the slice in styles.ts instead of a placeholder');
});
