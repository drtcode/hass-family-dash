// The command line of scripts/shots.mjs as a pure function (no Playwright), so test/shots-args.test.ts can test it.
//   node scripts/shots.mjs [scale] [--house] [--workers N] [--only text]
// The scale is the first word that is not a flag and not the value after `--workers` or `--only`, so `--only 2` never means 2x PNGs.
import { parseWorkers } from './ui-pool.mjs';

/** Returns { scale, house, workers, only }. Throws on a scale that is not a positive number, a bad `--workers` value or an `--only` with no word. */
export function parseShotArgs(args) {
  const workers = parseWorkers(args);
  const after = (flag) => (args.indexOf(flag) < 0 ? -1 : args.indexOf(flag) + 1); // -1: no such word
  const taken = [after('--workers'), after('--only')];
  const only = taken[1] < 0 ? '' : args[taken[1]] ?? '';
  if (taken[1] >= 0 && (only === '' || only.startsWith('--'))) throw new Error('--only needs a word from a shot name, as in --only rooms');
  const word = args.find((a, i) => !taken.includes(i) && !a.startsWith('--'));
  const scale = word === undefined ? 1 : Number(word);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error(`the scale must be a positive number, not "${word}"`);
  return { scale, house: args.includes('--house'), workers, only };
}

/** The shots (rows whose first cell is the name) that have `only` in their name, in any case, in list order. '' keeps them all. */
export function pickShots(shots, only) {
  const want = only.toLowerCase();
  return shots.filter(([name]) => name.toLowerCase().includes(want));
}
