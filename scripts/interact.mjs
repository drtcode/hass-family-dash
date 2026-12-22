// Interaction checks against the dev harness (mock hass). Run `npm run dev` first. The harness serves fixtures/ (the house snapshot)
// when it is there and fixtures.sample/ (a made-up house) when it is not; DASH_FIXTURES=house|sample forces one (see vite.config.ts).
// This file is the entry point: it reads the options, loads the blocks, launches the browser and prints the report. The checks live one
// block per file in scripts/ui/blocks/ (NN-slug.mjs; they load and run in name order, so 12 comes before 12b), and what they share lives
// in scripts/ui/helpers.mjs. A crash in one block is reported as a FAIL and the others still run. Blocks run on a pool of workers
// (4 by default), each in its own browser context; the output is in block order whatever order they finish in (scripts/ui-pool.mjs).
//   npm run test:ui                  all blocks; FAIL lines, a fixtures/workers/time line, then one summary line; exit 1 when anything failed
//   npm run test:ui -- --only 44     the block with that number (unpadded: 3, 12b), or the blocks whose title has the word ("preview")
//   npm run test:ui -- --list        print the block titles and exit (no browser; ignores --only)
//   npm run test:ui -- --verbose     print the PASS lines too
//   npm run test:ui -- --workers 1   run the blocks one at a time
//   npm run test:ui -- --house       every page reads fixtures/ (--sample: fixtures.sample/); neither: what the dev server serves
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { parseWorkers, parseSet, runPool, report, pickBlocks } from './ui-pool.mjs';
import { base, runBlock, useBrowser, useFixtures } from './ui/helpers.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const only = flag('--only') ? String(args[args.indexOf('--only') + 1] ?? '').toLowerCase() : null;
const verbose = flag('--verbose');
let workers, set;
try { workers = parseWorkers(args); set = parseSet(args); } catch (e) { console.error(`test:ui: ${e.message}`); process.exit(2); }

// Load every block file. A file that lacks a title or a default function is a mistake in the suite, not a FAIL line, so it stops the run.
const dir = new URL('./ui/blocks/', import.meta.url);
const loaded = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith('.mjs'))) {
  const m = await import(new URL(file, dir));
  if (typeof m.title !== 'string' || typeof m.default !== 'function') { console.error(`test:ui: scripts/ui/blocks/${file} must export a title and a default function`); process.exit(2); }
  loaded.push({ file, title: m.title, fn: m.default });
}

if (flag('--list')) {
  for (const b of pickBlocks(loaded, null)) console.log(b.title);
} else {
  const blocks = pickBlocks(loaded, only);
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  useBrowser(browser);
  // Which fixtures the dev server answers from (vite.config.ts sets x-dash-fixtures on every answer). Read once, asking for the set
  // that was picked, so a set that isn't there stops the run before the first block, as in shots.mjs.
  let res;
  try { res = await fetch(base + 'fixtures/states.json', set ? { headers: { 'x-dash-fixtures': set } } : undefined); }
  catch { console.error(`test:ui: no dev server at ${base}. Run npm run dev first.`); await browser.close(); process.exit(2); }
  const fixtures = res.headers.get('x-dash-fixtures') ?? 'unknown';
  if (set && (res.status !== 200 || fixtures !== set)) {
    console.error(set === 'house' && fixtures === 'house'
      ? 'test:ui: no house snapshot: copy fixtures/ in from hass-dash-ops (CLAUDE.md)'
      : 'test:ui: restart npm run dev: it predates the fixtures header');
    await browser.close(); process.exit(2);
  }
  useFixtures(set);
  const started = Date.now();
  const slots = await runPool(blocks, workers, runBlock);
  await browser.close();
  const { lines, fail } = report(slots, { verbose, fixtures, workers, seconds: (Date.now() - started) / 1000 });
  for (const l of lines) console.log(l);
  if (fail) process.exitCode = 1;
}
