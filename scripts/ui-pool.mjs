// The pure parts of scripts/interact.mjs (test:ui), kept apart so test/ui-suite.test.ts can test them: no Playwright, no browser.
//   parseWorkers   reads `--workers N` (default 4; a bad value is an error, never a silent fallback)
//   until          polls a condition and returns true as soon as it holds, false at the timeout (it never throws)
//   runPool        runs the blocks on N workers, taking them from the list in file order
//   report         turns the finished blocks into output lines in file order, whatever order they finished in, and the exit code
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
 * the blocks start in file order. Each answer lands in the slot of its block, so the order they finish in does not matter.
 * `run` answers { results: [[status, name, extra], ...], crashed: boolean }. If `run` itself throws, the block still gets
 * exactly one FAIL line and counts once as crashed.
 */
export async function runPool(blocks, workers, run) {
  const slots = new Array(blocks.length);
  let next = 0;
  const worker = async () => {
    while (next < blocks.length) {
      const i = next++;
      try { slots[i] = await run(blocks[i]); }
      catch (e) { slots[i] = { results: [['FAIL', `${blocks[i].title} crashed: ${String(e?.message ?? e).split('\n')[0]}`, '']], crashed: true }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, blocks.length) }, worker));
  return slots;
}

/**
 * The output of a run: FAIL lines (PASS too with `verbose`) in file order, a line saying which fixtures and how many workers,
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
