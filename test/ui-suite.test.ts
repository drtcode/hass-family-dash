// Rules for the test:ui suite itself, so it stays honest:
// - fixtures.sample/ (the made-up house test:ui uses when fixtures/ is absent) parses, ties together and names nothing real;
// - every sleep left in scripts/interact.mjs and every .mjs under scripts/ui/ says why (`// wait: <why>`), so a fixed wait never comes back by habit;
// - the block files in scripts/ui/blocks/ are named and titled alike, one per block, and `--only` picks the right ones;
// - scripts/ui-pool.mjs (the worker pool, the block-order merge, `--workers`, `--only`, until) does what test:ui relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { parseSet, parseWorkers, pickBlocks, report, runPool, until } from '../scripts/ui-pool.mjs';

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

test('fixtures.sample: it has what the 51 blocks look for', () => {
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

test('blocks: 53 files, each named NN-slug.mjs, and nothing else in the folder', () => {
  assert.equal(blockFiles.length, 53);
  for (const f of blockFiles) assert.match(f, /^\d{2}[a-z]?-[a-z0-9-]+\.mjs$/, f);
});

test('blocks: each title starts with its file number, unpadded, and a dot; no number repeats', () => {
  const numbers = blockInfo.map((b) => b.file.match(/^(\d{2}[a-z]?)-/)![1].replace(/^0/, ''));
  for (const [i, b] of blockInfo.entries()) {
    assert.ok(b.title, `${b.file} has an \`export const title = '...';\` line`);
    assert.ok(b.title!.startsWith(`${numbers[i]}. `), `${b.file}: the title starts "${numbers[i]}. ", not "${b.title!.slice(0, 6)}"`);
    assert.match(b.text, /^export default async function \(\) \{$/m, `${b.file} has a default function`);
  }
  assert.equal(new Set(numbers).size, numbers.length, 'no number repeats');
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
  assert.deepEqual(files(null), blockFiles, 'no value keeps all 53, in name order');
  assert.equal(files('').length, 53, 'an empty value is no value');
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
