// Size report for dist/dash.js: npm run size (also the last step of npm run build).
// Raw and gzip size, the share taken by fonts, icons, Lit and the largest modules,
// and the change since the latest release. test/size.test.ts enforces the budget.
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = 600;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

const code = readFileSync('dist/dash.js');
const raw = code.length, gz = gzipSync(code, { level: 9 }).length;
console.log(`\ndash.js  ${kb(raw)} raw · ${kb(gz)} gzip · budget ${BUDGET_KB} KB (${Math.round((raw / 1024 / BUDGET_KB) * 100)}%)`);

// Module shares are measured before the final minify pass, so they are proportions, not bytes.
if (existsSync('dist/size-modules.json')) {
  const mods = JSON.parse(readFileSync('dist/size-modules.json', 'utf8'));
  const total = Object.values(mods).reduce((a, b) => a + b, 0) || 1;
  const group = (id) =>
    id.includes('.woff2') ? 'fonts'
    : id.includes('@mdi/js') ? 'icons (@mdi/js)'
    : /node_modules\/(lit|lit-html|lit-element|@lit)\//.test(id) ? 'lit'
    : id.includes('node_modules') ? 'other packages'
    : id.replace(/^.*\/src\//, 'src/');
  const groups = {};
  for (const [id, n] of Object.entries(mods)) groups[group(id)] = (groups[group(id)] ?? 0) + n;
  const rows = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 10);
  for (const [name, n] of rows) console.log(`  ${String(Math.round((n / total) * 100)).padStart(3)}%  ${name}`);
}

// Change since the latest release (skipped offline).
try {
  const { repo } = JSON.parse(readFileSync('deploy/updater.json', 'utf8'));
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'family-dash-size' },
    signal: AbortSignal.timeout(4000),
  });
  if (r.ok) {
    const rel = await r.json();
    const asset = rel.assets?.find((a) => a.name === 'dash.js');
    if (asset) {
      const d = raw - asset.size;
      console.log(`  vs ${rel.tag_name}: ${d >= 0 ? '+' : '−'}${kb(Math.abs(d))} (was ${kb(asset.size)})`);
    }
  }
} catch { /* offline: no comparison */ }
console.log('');
