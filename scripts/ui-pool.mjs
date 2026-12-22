// The pure parts of test:ui (scripts/interact.mjs and scripts/ui/), kept apart so test/ui-suite.test.ts can test them: no Playwright, no browser.
//   parseWorkers   reads `--workers N` (default 4; a bad value is an error, never a silent fallback)
//   parseSet       reads `--house` / `--sample`
//   pickBlocks     sorts the block files by name and keeps the ones `--only` asks for
//   until          polls a condition and returns true as soon as it holds, false at the timeout (it never throws)
//   pickJobs       turns the picked blocks into jobs: a block with `parts` is one job per part; reads `--only 41,52` and `--only 51/2`
//   partOf         the part(n) function a block with parts gets, to guard its sections
//   parseShard     reads `--shard 1/3`
//   pickShard      the jobs one machine takes when the suite is spread over several
//   longestFirst   the order to start the jobs in, from the seconds each took last time (scripts/ui/times.json)
//   runPool        runs the jobs on N workers, taking them from the list in order (or in the order it is given)
//   report         turns the finished blocks into output lines in block order, whatever order they finished in, and the exit code
// Why a module: a wrong merge would reorder or drop FAIL lines without anyone noticing, and a reviewer reads those lines.

export const DEFAULT_WORKERS = 4;

/** The worker count from the command line words: `--workers N`, or the default. Throws on anything but a whole number from 1 up. */
export function parseWorkers(args) {
  const i = args.indexOf('--workers');
  if (i < 0) return DEFAULT_WORKERS;
  const raw = args[i + 1];
  if (raw === undefined || !/^\d+$/.test(raw) || Number(raw) < 1) throw new Error(`--workers needs a whole number from 1 up, not "${raw ?? ''}"`);
  return Number(raw);
}

/** The fixture set the command line asks for: `--house`, `--sample`, or neither ('' = what the dev server serves). Throws on both. */
export function parseSet(args) {
  const house = args.includes('--house'), sample = args.includes('--sample');
  if (house && sample) throw new Error('--house and --sample together: pick one');
  return house ? 'house' : sample ? 'sample' : '';
}

/**
 * The blocks to run, in name order. `blocks` is [{ file, title }, ...] (any other field rides along); the file name is the sort key, as a
 * plain string sort, so 12 comes before 12b and 41 before 41b. `only` is the `--only` value, and no value keeps every block:
 *   a number with an optional letter ("3", "12b") matches the number in the title ("3. ...") exactly, so "3" never picks 30 and
 *   "12" does not pick 12b (the file name's zero padding plays no part);
 *   anything else ("preview") keeps the blocks whose title has that word, in any case.
 */
export function pickBlocks(blocks, only) {
  const want = only ? String(only).toLowerCase() : '';
  const sorted = [...blocks].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  if (!want) return sorted;
  const byNumber = /^\d+[a-z]?$/.test(want);
  return sorted.filter((b) => (byNumber ? b.title.split('.')[0].toLowerCase() === want : b.title.toLowerCase().includes(want)));
}

/**
 * The jobs to run, in block order. A block whose file exports `parts` (a whole number from 2 up) is that many jobs, { ...block, part, parts };
 * any other block is one job. Every job gets a `key` ("44", "51/2"), its name in times.json. `only` is a list with commas; each word is what
 * pickBlocks takes, or "51/2" for one part. Throws when a word matches nothing, so a typo never reads as a run with no failures.
 */
export function pickJobs(blocks, only) {
  const jobs = pickBlocks(blocks, null).flatMap((b) => {
    const number = b.title.split('.')[0];
    return b.parts ? Array.from({ length: b.parts }, (_, i) => ({ ...b, part: i + 1, key: `${number}/${i + 1}` })) : [{ ...b, key: number }];
  });
  if (only === null || only === undefined) return jobs;
  const words = String(only).toLowerCase().split(',').map((w) => w.trim()).filter(Boolean);
  if (!words.length) throw new Error('--only needs a block number or a word from its title');
  const keep = new Set();
  for (const w of words) {
    const files = new Set(pickBlocks(blocks, w).map((b) => b.file));
    const hits = jobs.filter((j) => (/^\d+[a-z]?\/\d+$/.test(w) ? j.key === w : files.has(j.file)));
    if (!hits.length) throw new Error(`--only ${w} matches no block (-- --list shows them)`);
    for (const j of hits) keep.add(j);
  }
  return jobs.filter((j) => keep.has(j));
}

/**
 * The `part` function a block's default function gets. In a block with parts each section starts `if (part(2))`, and it answers true in
 * that part's job only. A number the block doesn't have throws: its checks would run in no job.
 */
export function partOf({ part, parts, title = '' }) {
  return (n) => {
    if (!parts) return true;
    if (!Number.isInteger(n) || n < 1 || n > parts) throw new Error(`${title}: part(${n}) of ${parts}`);
    return n === part;
  };
}

/** `--shard 2/3` as { n: 2, of: 3 }, or null without it. Throws on anything else. */
export function parseShard(args) {
  const i = args.indexOf('--shard');
  if (i < 0) return null;
  const m = /^(\d+)\/(\d+)$/.exec(args[i + 1] ?? '');
  const n = Number(m?.[1]), of = Number(m?.[2]);
  if (!m || n < 1 || n > of) throw new Error(`--shard needs a number of a total, like 1/3, not "${args[i + 1] ?? ''}"`);
  return { n, of };
}

/** Seconds a job is taken to need when times.json has no entry for it (a new block): on the long side, so it starts early. */
const UNKNOWN_SECONDS = 30;
const cost = (job, times) => times[job.key] ?? UNKNOWN_SECONDS;

/** The indexes of `jobs`, the longest job first (a tie keeps block order): a long job that starts last would run on alone at the end. */
export function longestFirst(jobs, times = {}) {
  return jobs.map((_, i) => i).sort((a, b) => cost(jobs[b], times) - cost(jobs[a], times) || a - b);
}

/** Shard `n` of `of`: the longest jobs are dealt first, each to the shard with the least to do. Every job lands in exactly one shard. */
export function pickShard(jobs, shard, times = {}) {
  if (!shard) return jobs;
  const load = new Array(shard.of).fill(0), mine = new Set();
  for (const i of longestFirst(jobs, times)) {
    const to = load.indexOf(Math.min(...load));
    load[to] += cost(jobs[i], times);
    if (to === shard.n - 1) mine.add(i);
  }
  return jobs.filter((_, i) => mine.has(i));
}

/**
 * Polls `fn` every `step` ms and returns true as soon as it holds, false at the timeout. It never throws: a throw or a rejection
 * from `fn` counts as "not yet", so `check(name, await until(() => ...))` always yields one PASS or FAIL line.
 * `fn` runs once more at the very end, so a condition that turns true just before the timeout is not missed.
 */
export async function until(fn, ms = 3000, step = 50) {
  const holds = async () => { try { return Boolean(await fn()); } catch { return false; /* the page is mid-change: try again */ } };
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await holds()) return true;
    await new Promise((r) => setTimeout(r, step));
  }
  return holds();
}

/**
 * Runs `run(block)` for every block on `workers` workers. A worker takes the next block from the list when it is free, so
 * the blocks start in list order, or in `order` (indexes into `blocks`, from longestFirst). Each answer lands in the slot of its block, so the order they finish in does not matter.
 * `run` answers { results: [[status, name, extra], ...], crashed: boolean }. If `run` itself throws, the block still gets
 * exactly one FAIL line and counts once as crashed.
 */
export async function runPool(blocks, workers, run, order = blocks.map((_, i) => i)) {
  const slots = new Array(blocks.length);
  let next = 0;
  const worker = async () => {
    while (next < order.length) {
      const i = order[next++];
      try { slots[i] = await run(blocks[i]); }
      catch (e) { slots[i] = { results: [['FAIL', `${blocks[i].title} crashed: ${String(e?.message ?? e).split('\n')[0]}`, '']], crashed: true }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, blocks.length) }, worker));
  return slots;
}

/**
 * The output of a run: FAIL lines (PASS too with `verbose`) in block order, a line saying which fixtures and how many workers,
 * then the summary line, unchanged from before the pool: `test:ui: <n> pass, <m> fail, <k> blocks crashed`.
 * Returns { lines, fail } where `fail` means the exit code is 1.
 */
export function report(slots, { verbose = false, fixtures = 'sample', workers = 1, seconds = 0 } = {}) {
  const all = slots.flatMap((s) => s?.results ?? []);
  const crashed = slots.filter((s) => s?.crashed).length;
  const fails = all.filter((r) => r[0] === 'FAIL').length;
  const lines = all.filter((r) => verbose || r[0] === 'FAIL').map((r) => r.join('  ').trimEnd());
  lines.push(`test:ui: fixtures ${fixtures}, ${workers} workers, ${Math.round(seconds)} s`);
  lines.push(`test:ui: ${all.length - fails} pass, ${fails} fail, ${crashed} blocks crashed`);
  return { lines, fail: fails > 0 };
}
