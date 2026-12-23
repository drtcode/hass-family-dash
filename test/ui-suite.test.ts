// Rules for the test:ui suite itself, so it stays honest:
// - fixtures.sample/ (the made-up house test:ui uses when fixtures/ is absent) parses, ties together and names nothing real;
// - every sleep left in scripts/interact.mjs and every .mjs under scripts/ui/ says why (`// wait: <why>`), so a fixed wait never comes back by habit;
// - the block files in scripts/ui/blocks/ are named and titled alike, one per block, and `--only` picks the right ones;
// - scripts/ui-pool.mjs (the worker pool, the block-order merge, `--workers`, `--only`, until) does what test:ui relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { runBlock, track } from '../scripts/ui/helpers.mjs';
import { longestFirst, parseSet, parseShard, parseWorkers, partOf, pickBlocks, pickJobs, pickShard, report, runPool, until } from '../scripts/ui-pool.mjs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const json = (p: string) => JSON.parse(read(p));

// ---------- fixtures.sample/ ----------

interface State { entity_id: string; state: string; attributes: Record<string, unknown> }
interface Registry {
  floors: Array<{ floor_id: string; name: string; areas: string[] }>;
  areas: Array<{ area_id: string; name: string }>;
  entities: Record<string, [string | null, string | null]>;
  devices: Record<string, { name: string; area_id: string | null }>;
}
const states: State[] = json('fixtures.sample/states.json');
const registry: Registry = json('fixtures.sample/registry.json');
/** Ids the harness or the panel names on purpose, so they can't carry the `_example` ending. */
const ALLOWED_IDS = new Set(['sun.sun', 'sensor.family_dash_latest']);

test('fixtures.sample: every file parses, and every state has entity_id, state and attributes', () => {
  for (const f of ['states', 'registry', 'forecast_hourly', 'forecast_daily']) assert.doesNotThrow(() => json(`fixtures.sample/${f}.json`), f);
  assert.ok(states.length >= 40, `${states.length} entities`);
  for (const s of states) {
    assert.equal(typeof s.entity_id, 'string');
    assert.equal(typeof s.state, 'string', s.entity_id);
    assert.ok(s.attributes && typeof s.attributes === 'object', s.entity_id);
  }
  assert.equal(new Set(states.map((s) => s.entity_id)).size, states.length, 'entity ids are unique');
});

test('fixtures.sample: every entity id ends in _example, or is one the harness names', () => {
  for (const s of states) assert.ok(s.entity_id.endsWith('_example') || ALLOWED_IDS.has(s.entity_id), s.entity_id);
});

test('fixtures.sample: the registry ties to the states', () => {
  const have = new Set(states.map((s) => s.entity_id));
  const areas = new Set(registry.areas.map((a) => a.area_id));
  for (const [id, [area, device]] of Object.entries(registry.entities)) {
    assert.ok(have.has(id), `${id} has a state`);
    if (area) assert.ok(areas.has(area), `${id}: area ${area} exists`);
    if (device) assert.ok(device in registry.devices, `${id}: device ${device} exists`);
  }
  for (const f of registry.floors) for (const a of f.areas) assert.ok(areas.has(a), `floor ${f.floor_id}: area ${a} exists`);
  for (const [id, d] of Object.entries(registry.devices)) if (d.area_id) assert.ok(areas.has(d.area_id), `${id}: area ${d.area_id} exists`);
});

test('fixtures.sample: each cal_<id>.json matches a calendar in states.json, and each calendar has one', () => {
  const cals = states.filter((s) => s.entity_id.startsWith('calendar.')).map((s) => s.entity_id.slice('calendar.'.length));
  assert.ok(cals.length >= 2, 'two calendars');
  for (const c of cals) assert.ok(existsSync(new URL(`../fixtures.sample/cal_${c}.json`, import.meta.url)), `cal_${c}.json exists`);
  const files = readdirSync(new URL('../fixtures.sample/', import.meta.url)).filter((f) => /^cal_.*\.json$/.test(f));
  assert.ok(files.length >= 2, 'two calendar files');
  for (const f of files) assert.ok(cals.includes(f.slice('cal_'.length, -'.json'.length)), `${f} belongs to a calendar`);
});

test('fixtures.sample: it has what the blocks look for', () => {
  const dom = (d: string) => states.filter((s) => s.entity_id.startsWith(`${d}.`));
  assert.ok(dom('person').filter((p) => p.attributes.user_id).length >= 3, 'two adults and the kid-safe person, each with a login');
  assert.ok(dom('person').some((p) => String(p.attributes.friendly_name).toLowerCase() === 'kiosk'), 'the kid-safe person the harness looks for');
  const lights = dom('light');
  assert.ok(lights.some((l) => l.state === 'on') && lights.some((l) => l.state === 'off') && lights.some((l) => l.state === 'unavailable'), 'lights on, off and unavailable');
  assert.ok(lights.some((l) => typeof l.attributes.brightness === 'number'), 'a dimmable light that is on');
  assert.ok(dom('scene').length >= 4 && dom('lock').length >= 1 && dom('climate').length >= 2 && dom('camera').length >= 2 && dom('weather').length === 1, 'scenes, lock, climate, cameras, weather');
  assert.ok(dom('camera').every((c) => c.attributes.access_token), 'cameras carry an access_token');
  assert.ok(dom('media_player').some((m) => m.attributes.device_class === 'tv'), 'a TV');
  assert.ok(dom('binary_sensor').some((b) => b.attributes.device_class === 'moisture'), 'leak sensors');
  assert.ok(states.some((s) => s.entity_id === 'sun.sun') && states.some((s) => s.entity_id === 'sensor.family_dash_latest') && dom('update').length >= 1, 'sun, the dashboard sensor and an update');
});

// ---------- the waits in scripts/interact.mjs, scripts/ui/helpers.mjs and scripts/ui/blocks/ ----------

const BLOCKS_DIR = 'scripts/ui/blocks';
const blockFiles = readdirSync(new URL(`../${BLOCKS_DIR}/`, import.meta.url)).sort();

test('test:ui files: every waitForTimeout( line says why with "// wait:"', () => {
  // Every .mjs under scripts/ui/, so a new helper file can't escape the guard.
  const uiFiles = (readdirSync(new URL('../scripts/ui/', import.meta.url), { recursive: true }) as string[])
    .filter((f) => f.endsWith('.mjs')).sort().map((f) => `scripts/ui/${f}`);
  const files = ['scripts/interact.mjs', ...uiFiles];
  assert.ok(uiFiles.includes('scripts/ui/helpers.mjs') && uiFiles.length > blockFiles.length, 'the scan finds helpers.mjs and the block files');
  const bad = files.flatMap((file) => read(file).split('\n')
    .map((line, i) => ({ line, at: `${file}:${i + 1}` }))
    .filter(({ line }) => line.includes('waitForTimeout(') && !line.includes('// wait:'))
    .map((b) => b.at));
  assert.deepEqual(bad, [], 'add a "// wait: <why>" comment, or wait for the thing the check reads (until, settled, a locator)');
});

// ---------- scripts/ui/blocks/ ----------

/** What each block file says about itself, read as text (a test never imports a block: it would pull in the helpers and the harness). */
const blockInfo = blockFiles.map((file) => {
  const text = read(`${BLOCKS_DIR}/${file}`);
  const m = text.match(/^export const title = '((?:[^'\\]|\\.)*)';$/m);
  return { file, text, title: m ? m[1].replace(/\\(.)/g, '$1') : null };
});

test('blocks: 60 files, each named NN-slug.mjs, and nothing else in the folder', () => {
  assert.equal(blockFiles.length, 60);
  for (const f of blockFiles) assert.match(f, /^\d{2}[a-z]?-[a-z0-9-]+\.mjs$/, f);
});

test('blocks: each title starts with its file number, unpadded, and a dot; no number repeats', () => {
  const numbers = blockInfo.map((b) => b.file.match(/^(\d{2}[a-z]?)-/)![1].replace(/^0/, ''));
  for (const [i, b] of blockInfo.entries()) {
    assert.ok(b.title, `${b.file} has an \`export const title = '...';\` line`);
    assert.ok(b.title!.startsWith(`${numbers[i]}. `), `${b.file}: the title starts "${numbers[i]}. ", not "${b.title!.slice(0, 6)}"`);
    assert.match(b.text, /^export default async function \((part)?\) \{$/m, `${b.file} has a default function`);
  }
  assert.equal(new Set(numbers).size, numbers.length, 'no number repeats');
});

test('blocks: a block with parts gives every part a section, and no other block asks for one', () => {
  for (const b of blockInfo) {
    const parts = Number(b.text.match(/^export const parts = (\d+);/m)?.[1] ?? 0);
    const used = [...new Set([...b.text.matchAll(/\bpart\((\d+)\)/g)].map((m) => Number(m[1])))].sort((x, y) => x - y);
    assert.deepEqual(used, Array.from({ length: parts }, (_, i) => i + 1), b.file);
    assert.equal(b.text.includes('function (part)'), parts > 0, `${b.file} takes part when it has parts`);
  }
});

test('blocks: --only picks by the number in the title, not the padded file name', () => {
  const list = blockInfo.map((b) => ({ file: b.file, title: b.title! }));
  const files = (only: string | null) => pickBlocks(list, only).map((b) => b.file);
  assert.deepEqual(files('3'), ['03-hold-to-unlock.mjs']);
  assert.equal(files('12').length, 1);
  assert.match(files('12')[0], /^12-/);
  assert.equal(files('12b').length, 1);
  assert.match(files('12b')[0], /^12b-/);
  assert.equal(files('26').length, 1);
  const preview = files('preview');
  assert.equal(preview.length, 1);
  assert.match(preview[0], /^44-/);
  assert.deepEqual(files(null), blockFiles, 'no value keeps all 60, in name order');
  assert.equal(files('').length, 60, 'an empty value is no value');
  assert.equal(files('99').length, 0);
  const order = files(null);
  assert.ok(order.indexOf(order.find((f) => f.startsWith('12-'))!) < order.indexOf(order.find((f) => f.startsWith('12b-'))!), '12 comes before 12b');
  assert.ok(order.indexOf(order.find((f) => f.startsWith('41-'))!) < order.indexOf(order.find((f) => f.startsWith('41b-'))!), '41 comes before 41b');
});

test('pickBlocks: sorts by file name, matches the title number exactly, and leaves the input alone', () => {
  const b = (file: string, title: string) => ({ file, title });
  const list = [b('12b-x.mjs', '12b. Sleep'), b('30-x.mjs', '30. Now'), b('03-x.mjs', '3. Light'), b('12-x.mjs', '12. Exit')];
  const copy = [...list];
  assert.deepEqual(pickBlocks(list, null).map((x) => x.file), ['03-x.mjs', '12-x.mjs', '12b-x.mjs', '30-x.mjs']);
  assert.deepEqual(pickBlocks(list, '3').map((x) => x.file), ['03-x.mjs'], '3 is not 30');
  assert.deepEqual(pickBlocks(list, '12').map((x) => x.file), ['12-x.mjs'], '12 is not 12b');
  assert.deepEqual(pickBlocks(list, '12B').map((x) => x.file), ['12b-x.mjs'], 'the letter is any case');
  assert.deepEqual(pickBlocks(list, 'LIGHT').map((x) => x.file), ['03-x.mjs'], 'a word matches the title in any case');
  assert.deepEqual(list, copy, 'the input is not reordered');
});

// ---------- scripts/ui-pool.mjs ----------

const SUITE = [{ file: '03-a.mjs', title: '3. Light' }, { file: '41-b.mjs', title: '41. Add', parts: 3 }, { file: '41b-c.mjs', title: '41b. Popover' }, { file: '52-d.mjs', title: '52. Pins', parts: 2 }];
const keys = (jobs: Array<{ key: string }>) => jobs.map((j) => j.key);

test('pickJobs: a block with parts is one job per part, in block order', () => {
  assert.deepEqual(keys(pickJobs(SUITE, null)), ['3', '41/1', '41/2', '41/3', '41b', '52/1', '52/2']);
  assert.deepEqual(pickJobs(SUITE, '52').map((j: { part: number; parts: number }) => [j.part, j.parts]), [[1, 2], [2, 2]]);
});

test('pickJobs: --only takes a list, a word or one part, and a word that matches nothing is an error', () => {
  assert.deepEqual(keys(pickJobs(SUITE, '52,3')), ['3', '52/1', '52/2'], 'block order, whatever order they are asked in');
  assert.deepEqual(keys(pickJobs(SUITE, '41/2, popover')), ['41/2', '41b']);
  assert.deepEqual(keys(pickJobs(SUITE, '41,41/1')), ['41/1', '41/2', '41/3'], 'no job twice');
  for (const bad of ['99', '3,99', '41/4', '3/1', '', ',']) assert.throws(() => pickJobs(SUITE, bad), /--only/, bad);
});

test('partOf: true for its own part only, always true without parts, and a part the block lacks is an error', () => {
  const two = partOf({ part: 2, parts: 3 });
  assert.deepEqual([1, 2, 3].map(two), [false, true, false]);
  assert.equal(partOf({})(1), true);
  for (const n of [0, 4, 1.5]) assert.throws(() => two(n), /of 3/);
});

test('--shard: parses n/of, and the shards share out every job once, evenly', () => {
  assert.equal(parseShard([]), null);
  assert.deepEqual(parseShard(['--shard', '2/3']), { n: 2, of: 3 });
  for (const bad of [['--shard'], ['--shard', '0/3'], ['--shard', '4/3'], ['--shard', '2'], ['--shard', 'x/3']]) assert.throws(() => parseShard(bad), /--shard needs/, bad.join(' '));
  const jobs = pickJobs(SUITE, null), times = { 3: 50, '41/1': 20, '41/2': 20, '41/3': 10, '41b': 30, '52/1': 10, '52/2': 10 };
  const shards = [1, 2, 3].map((n) => pickShard(jobs, { n, of: 3 }, times));
  assert.deepEqual(shards.flat().map((j) => j.key).sort(), keys(jobs).sort());
  assert.deepEqual(shards.map((s) => s.reduce((sum: number, j: { key: string }) => sum + times[j.key as keyof typeof times], 0)), [50, 50, 50]);
  assert.equal(pickShard(jobs, null, times), jobs, 'no --shard keeps every job');
  // The real suite, with the committed times: nothing is lost or run twice.
  const real = pickJobs(blockInfo.map((b) => ({ file: b.file, title: b.title!, parts: Number(b.text.match(/^export const parts = (\d+);/m)?.[1]) || undefined })), null);
  assert.deepEqual([1, 2, 3].flatMap((n) => keys(pickShard(real, { n, of: 3 }, json('scripts/ui/times.json')))).sort(), keys(real).sort());
});

test('longestFirst: the longest job starts first, a new one counts as long, and the output stays in block order', async () => {
  const jobs = pickJobs(SUITE, '3,41b,52');
  const order = longestFirst(jobs, { 3: 1, '41b': 90, '52/1': 5 });
  assert.deepEqual(order.map((i: number) => jobs[i].key), ['41b', '52/2', '52/1', '3']);
  const started: string[] = [];
  const slots = await runPool(jobs, 1, async (j: { key: string }) => { started.push(j.key); return { results: [['PASS', j.key, '']], crashed: false }; }, order);
  assert.deepEqual(started, ['41b', '52/2', '52/1', '3']);
  assert.deepEqual(slots.map((x: { results: string[][] }) => x.results[0][1]), ['3', '41b', '52/1', '52/2']);
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const block = (title: string) => ({ title });

test('ui-pool: blocks that finish out of order print in file order', async () => {
  const blocks = [block('1. slow'), block('2. fast'), block('3. middle')];
  const delay: Record<string, number> = { '1. slow': 60, '2. fast': 1, '3. middle': 25 };
  const finished: string[] = [];
  const slots = await runPool(blocks, 3, async (b: { title: string }) => {
    await sleep(delay[b.title]);
    finished.push(b.title);
    return { results: [['FAIL', `${b.title} failed`, 'x'], ['PASS', `${b.title} ok`, '']], crashed: false };
  });
  assert.deepEqual(finished, ['2. fast', '3. middle', '1. slow'], 'they did finish out of order');
  const { lines, fail } = report(slots, { verbose: false, fixtures: 'sample', workers: 3, seconds: 1.4 });
  assert.deepEqual(lines, ['FAIL  1. slow failed  x', 'FAIL  2. fast failed  x', 'FAIL  3. middle failed  x', 'test:ui: fixtures sample, 3 workers, 1 s', 'test:ui: 3 pass, 3 fail, 0 blocks crashed']);
  assert.equal(fail, true);
  assert.deepEqual(report(slots, { verbose: true }).lines.slice(0, 6).map((l: string) => l.split('  ')[1]), ['1. slow failed', '1. slow ok', '2. fast failed', '2. fast ok', '3. middle failed', '3. middle ok']);
});

test('ui-pool: a crashed block counts once and gives one FAIL line, and the others still run', async () => {
  const slots = await runPool([block('1. ok'), block('2. boom'), block('3. ok')], 2, async (b: { title: string }) => {
    if (b.title === '2. boom') throw new Error('page.goto: timeout\nCall log: ...');
    return { results: [['PASS', `${b.title} fine`, '']], crashed: false };
  });
  const { lines, fail } = report(slots, { workers: 2 });
  assert.equal(lines.filter((l: string) => l.startsWith('FAIL')).length, 1);
  assert.match(lines[0], /^FAIL {2}2\. boom crashed: page\.goto: timeout$/);
  assert.equal(lines.at(-1), 'test:ui: 2 pass, 1 fail, 1 blocks crashed');
  assert.equal(fail, true);
});

test('ui-pool: a block that reports its own crash is counted once, with the checks it made before', async () => {
  const slots = await runPool([block('1. half')], 4, async () => ({ results: [['PASS', 'before', ''], ['FAIL', '1. half crashed: nope', '']], crashed: true }));
  assert.equal(report(slots).lines.at(-1), 'test:ui: 1 pass, 1 fail, 1 blocks crashed');
});

test('ui-pool: no more workers run at once than asked for, and they take blocks in file order', async () => {
  let running = 0, peak = 0;
  const started: string[] = [];
  const blocks = Array.from({ length: 7 }, (_, i) => block(`${i + 1}. b`));
  await runPool(blocks, 3, async (b: { title: string }) => {
    started.push(b.title); running++; peak = Math.max(peak, running);
    await sleep(5);
    running--;
    return { results: [], crashed: false };
  });
  assert.equal(peak, 3);
  assert.deepEqual(started, blocks.map((b) => b.title));
  const one = await runPool(blocks, 1, async () => { running++; peak = Math.max(peak, running); await sleep(1); running--; return { results: [], crashed: false }; });
  assert.equal(one.length, 7);
});

test('ui-pool: --workers parses (default 4, --workers 1, a bad value is an error)', () => {
  assert.equal(parseWorkers([]), 4);
  assert.equal(parseWorkers(['--only', '3']), 4);
  assert.equal(parseWorkers(['--workers', '1']), 1);
  assert.equal(parseWorkers(['--verbose', '--workers', '8']), 8);
  for (const bad of [['--workers'], ['--workers', 'x'], ['--workers', '0'], ['--workers', '-2'], ['--workers', '2.5']]) assert.throws(() => parseWorkers(bad), /--workers needs a whole number/, bad.join(' '));
});

test('ui-pool: --house and --sample pick the fixture set; neither leaves it to the server; both are an error', () => {
  assert.equal(parseSet([]), '');
  assert.equal(parseSet(['--only', '9', '--house']), 'house');
  assert.equal(parseSet(['--sample', '--verbose']), 'sample');
  assert.throws(() => parseSet(['--house', '--sample']), /pick one/);
});

test('ui-pool: until returns true as soon as the condition holds, and false at the timeout without throwing', async () => {
  const t0 = Date.now();
  let n = 0;
  assert.equal(await until(() => ++n >= 3, 2000, 10), true);
  assert.ok(Date.now() - t0 < 500, 'it did not wait out the timeout');
  const t1 = Date.now();
  assert.equal(await until(() => false, 120, 10), false);
  assert.ok(Date.now() - t1 >= 100, 'it waited for the timeout');
  assert.equal(await until(() => { throw new Error('mid-change'); }, 60, 10), false, 'a throw counts as not yet');
  assert.equal(await until(async () => { await sleep(1); throw new Error('rejected'); }, 60, 10), false, 'so does a rejection');
  assert.equal(await until(() => 1, 50, 10), true, 'anything truthy holds');
});

test('ui: a tracked page gets 4 s for an element and 20 s to load', async () => {
  const set: Record<string, number> = {};
  const page = {
    setDefaultTimeout: (ms: number) => { set.element = ms; },
    setDefaultNavigationTimeout: (ms: number) => { set.navigation = ms; },
    goto: async () => null,
    close: async () => {},
  };
  const r = await runBlock({ title: 'fake', fn: async () => { track(page as never); } });
  assert.equal(r.crashed, false, JSON.stringify(r.results));
  assert.deepEqual(set, { element: 4000, navigation: 20_000 });
});
