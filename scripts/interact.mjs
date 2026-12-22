// Interaction checks against the dev harness (mock hass). Run `npm run dev` first. The harness serves fixtures/ (the house snapshot)
// when it is there and fixtures.sample/ (a made-up house) when it is not; DASH_FIXTURES=house|sample forces one (see vite.config.ts).
// This file is the entry point: it reads the options, loads the blocks, launches the browser and prints the report. The checks live one
// block per file in scripts/ui/blocks/ (NN-slug.mjs; they load and run in name order, so 12 comes before 12b), and what they share lives
// in scripts/ui/helpers.mjs. A crash in one block is reported as a FAIL and the others still run. Blocks run on a pool of workers
// (4 by default), each in its own browser context; the output is in block order whatever order they finish in (scripts/ui-pool.mjs).
// A long block exports `parts`: its parts run side by side as jobs of their own. The longest jobs start first, by the seconds in
// scripts/ui/times.json. An old number there only makes the run a little slower; it never changes what runs.
//   npm run test:ui                  all blocks; FAIL lines, a fixtures/workers/time line, then one summary line; exit 1 when anything failed
//   npm run test:ui -- --only 44     the block with that number (unpadded: 3, 12b), or the blocks whose title has the word ("preview")
//   npm run test:ui -- --only 41,52  several blocks at once; --only 51/2 is part 2 of block 51
//   npm run test:ui -- --shard 1/3   the first of three shares of the suite (the PR check runs one on each of three machines)
//   npm run test:ui -- --save-times  write the seconds each job took to scripts/ui/times.json
//   npm run test:ui -- --list        print the block titles and exit (no browser; ignores --only)
//   npm run test:ui -- --verbose     print the PASS lines too
//   npm run test:ui -- --workers 1   run the blocks one at a time
//   npm run test:ui -- --house       every page reads fixtures/ (--sample: fixtures.sample/); neither: what the dev server serves
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { longestFirst, parseSet, parseShard, parseWorkers, pickBlocks, pickJobs, pickShard, report, runPool } from './ui-pool.mjs';
import { base, runBlock, useBrowser, useFixtures } from './ui/helpers.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const only = flag('--only') ? String(args[args.indexOf('--only') + 1] ?? '').toLowerCase() : null;
const verbose = flag('--verbose');
let workers, set, shard;
try { workers = parseWorkers(args); set = parseSet(args); shard = parseShard(args); } catch (e) { console.error(`test:ui: ${e.message}`); process.exit(2); }

// Load every block file. A file that lacks a title or a default function is a mistake in the suite, not a FAIL line, so it stops the run.
const dir = new URL('./ui/blocks/', import.meta.url);
const loaded = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith('.mjs'))) {
  const m = await import(new URL(file, dir));
  if (typeof m.title !== 'string' || typeof m.default !== 'function') { console.error(`test:ui: scripts/ui/blocks/${file} must export a title and a default function`); process.exit(2); }
  if (m.parts !== undefined && !(Number.isInteger(m.parts) && m.parts > 1)) { console.error(`test:ui: scripts/ui/blocks/${file}: parts must be a whole number from 2 up`); process.exit(2); }
  loaded.push({ file, title: m.title, parts: m.parts, fn: m.default });
}

if (flag('--list')) {
  for (const b of pickBlocks(loaded, null)) console.log(b.title);
} else {
  const timesFile = new URL('./ui/times.json', import.meta.url);
  const times = JSON.parse(readFileSync(timesFile, 'utf8'));
  let jobs;
  try { jobs = pickShard(pickJobs(loaded, only), shard, times); } catch (e) { console.error(`test:ui: ${e.message}`); process.exit(2); }
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright');
  // Chromium takes font hinting from the machine, and GitHub's runners draw text a little wider than a cloud session does: a label could fit
  // here and spill out in the PR check. Full hinting gives the runner's widths on every machine.
  const browser = await chromium.launch({ args: ['--font-render-hinting=full'] });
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
  const slots = await runPool(jobs, workers, async (job) => {
    const t = Date.now();
    try { return await runBlock(job); } finally { times[job.key] = Math.round((Date.now() - t) / 1000); }
  }, longestFirst(jobs, times));
  await browser.close();
  if (flag('--save-times')) {
    const keys = pickJobs(loaded, null).map((j) => j.key).filter((k) => k in times); // no block that is gone
    writeFileSync(timesFile, `${JSON.stringify(Object.fromEntries(keys.map((k) => [k, times[k]])), null, 1)}\n`);
  }
  const { lines, fail } = report(slots, { verbose, fixtures, workers, seconds: (Date.now() - started) / 1000 });
  for (const l of lines) console.log(l);
  if (fail) process.exitCode = 1;
}
