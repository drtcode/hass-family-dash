import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fitter, TodayFitter, fitKey, fitStep, type FitMeasure, type FitState } from '../src/fit.ts';

// A fake column: other cards take `base`, the two titles `titles`, and each row of tiles its own height (gap included).
interface Fake { sceneRow: number; lightRow: number; titles: number; base: number }
const FULL: FitState = { sceneRows: null, lightRows: null, tight: false };
const rowsFor = (n: number) => Math.ceil(n / 3);

function measure(f: Fake, scenes: number, lights: number, room: number, s: FitState): FitMeasure {
  const sc = scenes === 0 ? 0 : s.sceneRows ?? rowsFor(scenes);
  const li = lights === 0 ? 0 : s.lightRows ?? rowsFor(lights);
  const used = f.base + (s.tight ? 0 : f.titles) + sc * f.sceneRow + li * f.lightRow;
  return { room, limit: room, others: f.base, free: room - used, sceneRowH: scenes ? f.sceneRow : null, lightRowH: lights ? f.lightRow : null, titlesH: f.titles,
    sceneRows: sc, lightRows: li, allSceneRows: rowsFor(scenes), allLightRows: rowsFor(lights) };
}

type Rule = (s: FitState, m: FitMeasure, seen: ReadonlySet<string>) => { state: FitState; overflowed: string | null };
const same = (a: FitState, b: FitState) => a.sceneRows === b.sceneRows && a.lightRows === b.lightRows && a.tight === b.tight;

/** What fitNow does: from the full state, fit until nothing changes (at most 50 steps), keeping the states that overflowed. */
function settle(rule: Rule, f: Fake, scenes: number, lights: number, room: number, start: FitState = FULL) {
  let s = start;
  const seen = new Set<string>();
  const trail: string[] = [];
  for (let i = 0; i < 50; i++) {
    const m = measure(f, scenes, lights, room, s);
    const r = rule(s, m, seen);
    if (r.overflowed) seen.add(r.overflowed);
    if (same(r.state, s)) return { settled: true, state: s, m, steps: i, trail };
    s = r.state;
    trail.push(`${s.sceneRows}/${s.lightRows}/${s.tight ? 't' : ''}`);
  }
  return { settled: false, state: s, m: measure(f, scenes, lights, room, s), steps: 50, trail };
}

/** The rule as it is in main (v0.27.0), one row height for both cards, kept here only to compare with. */
const oldRule: Rule = (s, m) => {
  const rowH = (m.sceneRowH ?? m.lightRowH ?? 0);
  const sc = s.sceneRows ?? m.sceneRows, li = s.lightRows ?? m.lightRows;
  const out: FitState = { ...s };
  if (m.free < -1) {
    if (sc > 1) out.sceneRows = sc - 1;
    else if (li > 1) out.lightRows = li - 1;
    else out.tight = true;
  } else if (s.tight && m.free >= 64) {
    out.tight = false;
  } else if (!s.tight && m.free >= rowH + 2) {
    if (s.lightRows !== null && li < m.allLightRows) out.lightRows = li + 1 >= m.allLightRows ? null : li + 1;
    else if (s.sceneRows !== null && sc < m.allSceneRows) out.sceneRows = sc + 1 >= m.allSceneRows ? null : sc + 1;
  }
  return { state: out, overflowed: null };
};

const FAKE: Fake = { sceneRow: 70, lightRow: 86, titles: 70, base: 120 };
const smallest = (s: FitState, m: FitMeasure) => (m.sceneRows <= 1) && (m.lightRows <= 1) && s.tight;

test('the column settles for every room, scene count and light count', () => {
  let cases = 0;
  for (let room = 300; room <= 560; room += 10) for (let scenes = 0; scenes <= 6; scenes++) for (let lights = 0; lights <= 12; lights++) {
    const r = settle(fitStep, FAKE, scenes, lights, room);
    cases++;
    const label = `room ${room}, ${scenes} scenes, ${lights} lights: ${r.trail.join(' ')}`;
    assert.ok(r.settled, `never settled: ${label}`);
    assert.ok(r.m.free >= -1 || smallest(r.state, r.m), `overflows at the end: ${label}`);
  }
  assert.equal(cases, 27 * 7 * 13);
});

test('a card with no tiles stays as it is and the other card is fitted alone', () => {
  for (let room = 300; room <= 560; room += 10) {
    const noScenes = settle(fitStep, FAKE, 0, 9, room);
    assert.equal(noScenes.state.sceneRows, null, `scenes touched at ${room}`);
    assert.ok(noScenes.settled);
    const noLights = settle(fitStep, FAKE, 5, 0, room);
    assert.equal(noLights.state.lightRows, null, `lights touched at ${room}`);
    assert.ok(noLights.settled);
  }
  // Lights alone shrink to fit and grow back with the room: 9 lights are 3 rows of 86; base 120 + titles 70 leaves 3 rows at 120 + 70 + 258 = 448
  assert.deepEqual(settle(fitStep, FAKE, 0, 9, 448).state, FULL);
  assert.equal(settle(fitStep, FAKE, 0, 9, 340).state.lightRows, 1);
});

test('the review cycle: (1,3) and (2,2) both overflow, (1,2) fits, and the column stays on (1,2)', () => {
  // used(1,2) = 120 + 70 + 70 + 172 = 432. At room 492 there are 60 px spare: a light row (86) and a scene row (70) both overflow.
  const r = settle(fitStep, FAKE, 6, 9, 492);
  assert.ok(r.settled);
  assert.deepEqual([r.m.sceneRows, r.m.lightRows, r.state.tight], [1, 2, false]);
  // 76 px spare at (1,2): the old rule's gate (a scene row, 72) lets lights grow into (1,3), which needs 86. It never settles. The new rule
  // gives the scenes their row instead (70 fits) and settles on (2,2).
  const old = settle(oldRule, FAKE, 6, 9, 508);
  assert.equal(old.settled, false, 'the old rule should loop here (this is the bug)');
  const now = settle(fitStep, FAKE, 6, 9, 508);
  assert.ok(now.settled);
  assert.deepEqual([now.m.sceneRows, now.m.lightRows, now.state.tight], [2, 2, false]);
});

test('the old rule does not settle for some cases in the grid (the hang), and the new one settles for all of them', () => {
  let loops = 0;
  for (let room = 300; room <= 560; room += 10) for (let scenes = 1; scenes <= 6; scenes++) for (let lights = 1; lights <= 12; lights++) {
    if (!settle(oldRule, FAKE, scenes, lights, room).settled) loops++;
  }
  assert.ok(loops > 0, 'the grid must contain the hang');
});

test('the titles come back only when their own height fits', () => {
  const f: Fake = { ...FAKE, titles: 90 };
  // Tight at (1,1): used = 120 + 70 + 86 = 276. Titles of 90 + 4 need 94 spare.
  const tight: FitState = { sceneRows: 1, lightRows: 1, tight: true };
  const m = (room: number) => measure(f, 6, 9, room, tight);
  assert.equal(fitStep(tight, m(276 + 93), new Set()).state.tight, true);
  assert.equal(fitStep(tight, m(276 + 94), new Set()).state.tight, false);
  // ...and never into a state that overflowed
  assert.equal(fitStep(tight, m(276 + 200), new Set([fitKey(1, 1, false)])).state.tight, true);
});

test('with equal rows and titles of 60 px the result is what the old rule gives', () => {
  const f: Fake = { sceneRow: 78, lightRow: 78, titles: 60, base: 120 };
  let cases = 0;
  for (let room = 300; room <= 560; room += 10) for (let scenes = 1; scenes <= 6; scenes++) for (let lights = 1; lights <= 12; lights++) {
    const a = settle(oldRule, f, scenes, lights, room), b = settle(fitStep, f, scenes, lights, room);
    cases++;
    assert.ok(a.settled && b.settled, `room ${room}, ${scenes}/${lights}`);
    assert.ok(same(a.state, b.state), `room ${room}, ${scenes} scenes, ${lights} lights: old ${a.trail.join(' ')} · new ${b.trail.join(' ')}`);
  }
  assert.equal(cases, 27 * 6 * 12);
});

test('Fitter: a changed row height drops the overflowed states, so a card grows back once the fonts make room', () => {
  const f: Fake = { sceneRow: 70, lightRow: 86, titles: 70, base: 120 };
  const fitter = new Fitter();
  const run = (fake: Fake, room: number, from: FitState) => {
    let s = from;
    for (let i = 0; i < 20; i++) {
      const r = fitter.step(s, measure(fake, 6, 9, room, s));
      if (same(r.state, s)) return s;
      s = r.state;
    }
    throw new Error('did not settle');
  };
  // Room 492: (1,3) needs 86 and overflows, so the column settles on (1,2) with (1,3) remembered.
  const first = run(f, 492, FULL);
  assert.deepEqual([first.sceneRows, first.lightRows], [1, 2]);
  // The fonts load: a light row is 70 px. (1,3) now fits, and the column must be allowed to go there.
  const later = run({ ...f, lightRow: 70 }, 492, first);
  assert.deepEqual([later.sceneRows, later.lightRows], [1, null], 'lights grew back');
});

test('Fitter: stops after too many changes with no input changing, says so once, and resumes when an input changes', () => {
  const fitter = new Fitter();
  // A measure that lies: a column that overflows at an even number of scene rows and has room at an odd one, and light rows that read
  // differently on every call, so no state is ever remembered as overflowed. A rule that never settled would change the column for ever.
  let n = 0;
  const lying = (room: number, s: FitState): FitMeasure => ({ room, limit: room, others: 120, free: (s.sceneRows ?? 6) % 2 === 0 ? -50 : 500, sceneRowH: 70, lightRowH: 86, titlesH: 60,
    sceneRows: 6, lightRows: 100 + n++, allSceneRows: 6, allLightRows: 4 });
  let s: FitState = FULL, stops = 0, changes = 0;
  for (let i = 0; i < 100; i++) {
    const r = fitter.step(s, lying(400, s));
    if (r.stopped) stops++;
    if (!same(r.state, s)) changes++;
    s = r.state;
  }
  assert.equal(stops, 1);
  assert.equal(changes, 12 + 6 + 4, 'the limit: 12 plus a full shrink');
  // Stopped: more calls change nothing, whatever the measure says.
  const frozen = s;
  for (let i = 0; i < 5; i++) assert.ok(same(fitter.step(s, lying(400, s)).state, frozen));
  // A new room starts it again.
  const again = fitter.step(s, lying(420, s));
  assert.equal(again.stopped, false);
  assert.ok(!same(again.state, frozen), 'fitting resumed');
});

/** What the panel does over a run of draws: one column, one Fitter, the state it is left in carried to the next room. */
function column(f: Fake, scenes: number, lights: number) {
  const fitter = new Fitter();
  let s = FULL;
  return (room: number) => {
    for (let i = 0; i < 40; i++) {
      const r = fitter.step(s, measure(f, scenes, lights, room, s));
      assert.equal(r.stopped, false, `stopped at room ${room}, ${scenes}/${lights}`);
      if (same(r.state, s)) return s;
      s = r.state;
    }
    throw new Error(`did not settle at room ${room}, ${scenes}/${lights}`);
  };
}

test('Fitter: room A, then B, then A gives what A gives alone (adult mode, a notice, the line while cut off)', () => {
  for (const [scenes, lights] of [[6, 9], [3, 12], [6, 3], [0, 9], [6, 0]]) {
    const alone = new Map<number, FitState>();
    for (let room = 300; room <= 560; room += 10) alone.set(room, column(FAKE, scenes, lights)(room));
    for (const [a, want] of alone) for (const b of alone.keys()) {
      const run = column(FAKE, scenes, lights);
      assert.deepEqual(run(a), want);
      run(b);
      assert.deepEqual(run(a), want, `${scenes} scenes, ${lights} lights: ${a}, ${b}, ${a}`);
    }
  }
});

test('Fitter: a new limit, other cards or row count starts again from all rows, and steps at once when all show', () => {
  const at = (s: FitState, change: Partial<FitMeasure> = {}) => ({ ...measure(FAKE, 6, 9, 400, s), ...change });
  const cut: FitState = { sceneRows: 1, lightRows: 1, tight: false };
  for (const change of [{ limit: 399 }, { others: 121 }, { allSceneRows: 3 }, { allLightRows: 4 }]) {
    const fitter = new Fitter();
    fitter.step(cut, at(cut));
    assert.deepEqual(fitter.step(cut, at(cut, change)).state, FULL, JSON.stringify(change));
  }
  const fitter = new Fitter();
  assert.deepEqual(fitter.step(FULL, at(FULL)).state, { ...FULL, sceneRows: 1 }, 'all showing and it overflows: one row goes at once');
});

// ---------- Today on Now's left column (I-108) ----------

test('Today: a new key starts again from all, and steps at once when it was showing all', () => {
  const f = new TodayFitter();
  assert.equal(f.step(null, 4, 'a', 0), null, 'it fits');
  assert.equal(f.step(null, 4, 'b', -40), 3, 'a new key with all showing: measured with all, so it gives one up');
  assert.equal(f.step(3, 3, 'c', -40), null, 'a new key with a cut list: all again, then measure');
  assert.equal(f.step(null, 4, 'c', -40), 3);
});

test('Today: the same key gives up one event while the column overflows, and keeps the answer when it fits', () => {
  const f = new TodayFitter();
  f.step(null, 4, 'k', 0);
  assert.equal(f.step(null, 4, 'k', -2), 3);
  assert.equal(f.step(3, 3, 'k', -30), 2);
  assert.equal(f.step(2, 2, 'k', -1), 2, '1 px short is rounding, not overflow');
  assert.equal(f.step(2, 2, 'k', 0), 2);
  assert.equal(f.step(2, 2, 'k', 80), 2, 'spare room never grows it back under the same key');
});

test('Today: never fewer than one event', () => {
  const f = new TodayFitter();
  f.step(null, 2, 'k', -5);
  assert.equal(f.step(1, 1, 'k', -200), 1);
  assert.equal(f.step(null, 0, 'k', -200), null, 'no events: nothing to give up');
});

test('Today: reset forgets the key, so the next measure starts from all', () => {
  const f = new TodayFitter();
  f.step(null, 4, 'k', -5);
  f.reset();
  assert.equal(f.step(3, 3, 'k', -40), null);
});

test('Today: whatever the heights, one key settles within three steps', () => {
  // Rows of random heights, a day header before each later day's rows, "N more today" and a random room. The panel's rule for what a max draws.
  let seed = 1;
  const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  for (let t = 0; t < 2000; t++) {
    const today = rnd(7), later = rnd(6), heights = Array.from({ length: today + later }, () => 40 + rnd(40)), room = rnd(360);
    const drawn = (max: number) => {
      const shownToday = Math.min(today, max), more = today - shownToday;
      const shownLater = Math.min(later, Math.max(0, max - shownToday - (more ? 1 : 0)));
      const h = heights.slice(0, shownToday).reduce((a, b) => a + b, 0) + heights.slice(today, today + shownLater).reduce((a, b) => a + b, 0)
        + (more ? 24 : 0) + (shownLater ? 24 : 0);
      return { shown: shownToday + shownLater, free: room - h };
    };
    const f = new TodayFitter();
    let rows: number | null = null, steps = 0, settled = false;
    for (let i = 0; i < 10; i++) {
      const d = drawn(rows ?? 4);
      const next: number | null = f.step(rows, d.shown, 'k', d.free);
      if (next === rows) { settled = true; break; }
      assert.ok(next !== null && next < (rows ?? 5), `only down: ${rows} to ${next}`);
      rows = next; steps++;
    }
    assert.ok(settled && steps <= 3, `case ${t}: ${steps} steps`);
  }
});
