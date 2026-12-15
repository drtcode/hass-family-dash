// Checks that each art style preset finds enough public-domain images (≥ 30) on at least one Auto source.
//   npm run art-presets            Cleveland only
//   npm run art-presets -- --all   also the Art Institute of Chicago and The Met
// A museum that can't be reached is reported as "not checked", never guessed.
import { STYLE_PRESETS, queryFor } from '../src/art-styles.ts';
import { aicSearchUrl, cmaSearchUrl, metSearchUrl } from '../src/art.ts';

const MIN = 30;
const all = process.argv.includes('--all');
const count = {
  cma: async (q) => { const u = new URL(cmaSearchUrl(q)); u.searchParams.set('limit', '1'); const j = await get(u.href); return j.info?.total; },
  // AIC ranks every public-domain work by relevance, so its total isn't a count of matches: say so.
  aic: async (q) => { await get(aicSearchUrl(q)); return 'ranked'; },
  met: async (q) => (await get(metSearchUrl(q))).total, // has images; public domain is checked per object, so this is an upper bound
};
async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
const sources = all ? ['cma', 'aic', 'met'] : ['cma'];
let weak = 0;
console.log(['Preset'.padEnd(28), ...sources.map((s) => s.padStart(19))].join(''));
for (const p of STYLE_PRESETS) {
  const cells = [];
  let ok = false;
  for (const s of sources) {
    try { const n = await count[s](queryFor(p.id, s)); cells.push(String(n ?? '?')); if (typeof n === 'number' && n >= MIN && s !== 'met') ok = true; }
    catch (e) { cells.push(`not checked (${e.message.slice(0, 3)})`); }
  }
  if (!ok) weak++;
  console.log([`${ok ? ' ' : '!'} ${p.label}`.padEnd(28), ...cells.map((c) => c.padStart(19))].join(''));
}
if (all) console.log('\naic "ranked": AIC returns its best matches first and reports all its public-domain works as the total.\nmet: an upper bound (public domain is checked per painting).');
console.log(weak ? `\n${weak} preset(s) under ${MIN} on every checked source (!).` : `\nEvery preset has ≥ ${MIN} on a checked source.`);
process.exitCode = weak ? 1 : 0;
