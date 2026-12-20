// The command line of scripts/shots.mjs as a pure function (no Playwright), so test/shots-args.test.ts can test it.
//   node scripts/shots.mjs [scale] [--house] [--workers N]
// The scale is the first word that is not a flag and not the value after `--workers`, so `--workers 2` never means 2x PNGs.
import { parseWorkers } from './ui-pool.mjs';

/** Returns { scale, house, workers }. Throws on a scale that is not a positive number, or a bad `--workers` value. */
export function parseShotArgs(args) {
  const workers = parseWorkers(args);
  const valueAt = args.indexOf('--workers') < 0 ? -1 : args.indexOf('--workers') + 1; // -1: no such word
  const word = args.find((a, i) => i !== valueAt && !a.startsWith('--'));
  const scale = word === undefined ? 1 : Number(word);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error(`the scale must be a positive number, not "${word}"`);
  return { scale, house: args.includes('--house'), workers };
}
