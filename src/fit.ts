// Now's right column on the wall tablet: how many rows of scenes and lights fit, and whether the card titles stay.
// Pure, so the rule is tested without a browser (test/fit.test.ts). The panel measures the column, calls fitStep and sets the result.
//
// Why it is written this way: the panel fits from updated(), so every change draws again and fits again. A rule that can send the
// column back to a state it just left never settles, and the page freezes. Three things keep that from happening:
//  - each card grows by its own row height, because a light row is often taller than a scene row;
//  - a state that overflowed is remembered (`overflowed`), and the column never grows into it again for the same room, counts and
//    row heights, so every state overflows at most once and the sequence must end;
//  - the titles come back only when there is room for their measured height.
// And so that the same screen always shows the same tiles, whatever came and went (adult mode, a notice, the line while cut off), the
// column starts again from all rows when the screen's limit, the other cards' height or the number of rows changes (Fitter).
// Scenes give up rows first, then lights, then the titles. Spare room gives rows back, lights first, then scenes, then the titles.

/** What the panel keeps in its three states. `null` rows: every row shows. */
export interface FitState { sceneRows: number | null; lightRows: number | null; tight: boolean }

/** What the panel measures, in px unless it says rows. */
export interface FitMeasure {
  /** The column's height, and the room left in it; below -1 free it overflows. */
  room: number;
  free: number;
  /** The height the screen leaves for the column, whatever is in it: less for a bar, a notice or the line above it. */
  limit: number;
  /** The height of the column's cards other than Scenes and Lights (the forecast, appliances). */
  others: number;
  /** One row of each card with its 8 px gap. null: that card has no tile, so it is never grown or shrunk. */
  sceneRowH: number | null;
  lightRowH: number | null;
  /** The two card titles together (their last height from before they went, while they are gone). */
  titlesH: number;
  /** Rows drawn now, and rows with every tile shown. */
  sceneRows: number; lightRows: number;
  allSceneRows: number; allLightRows: number;
}

export interface FitResult {
  state: FitState;
  /** The state that was just measured and overflowed, for the caller to add to its set; null when it fitted. */
  overflowed: string | null;
}

/** Spare room a row needs on top of its own height before it comes back (the old rule's 2 px). */
const GROW_SLACK = 2;
/** Spare room the titles need on top of their height before they come back: the old fixed 64 px, for titles about 60 px tall. */
const TITLES_SLACK = 4;

/** The name of a state, whatever way it is written: `null` rows are the rows drawn. */
export function fitKey(sceneRows: number, lightRows: number, tight: boolean): string {
  return `${sceneRows}|${lightRows}|${tight ? 't' : 'f'}`;
}

/** One step of the rule: from the measured state to the next one (the same object values when nothing changes). */
export function fitStep(state: FitState, m: FitMeasure, overflowed: ReadonlySet<string>): FitResult {
  const sc = state.sceneRows ?? m.sceneRows;
  const li = state.lightRows ?? m.lightRows;
  const here = fitKey(sc, li, state.tight);
  const keep = { state, overflowed: null };

  if (m.free < -1) {
    // Overflows: give up a row, scenes first, then lights, then the titles. A card with no tile has no rows to give up.
    const next: FitState = { ...state };
    if (sc > 1) next.sceneRows = sc - 1;
    else if (li > 1) next.lightRows = li - 1;
    else if (!state.tight) next.tight = true;
    else return { state, overflowed: here }; // the smallest state: nothing left to give up
    return { state: next, overflowed: here };
  }

  if (state.tight) {
    if (m.free >= m.titlesH + TITLES_SLACK && !overflowed.has(fitKey(sc, li, false))) return { state: { ...state, tight: false }, overflowed: null };
    return keep;
  }

  // Spare room: give a row back, lights first, then scenes, each by its own row height. Never into a state that overflowed.
  const grow = (rows: number | null, shown: number, all: number, rowH: number | null, keyOf: (n: number) => string): number | null | undefined => {
    if (rows === null || shown >= all || rowH === null || m.free < rowH + GROW_SLACK) return undefined; // undefined: this card stays
    const n = shown + 1;
    if (overflowed.has(keyOf(n))) return undefined;
    return n >= all ? null : n;
  };
  const lights = grow(state.lightRows, li, m.allLightRows, m.lightRowH, (n) => fitKey(sc, n, false));
  if (lights !== undefined) return { state: { ...state, lightRows: lights }, overflowed: null };
  const scenes = grow(state.sceneRows, sc, m.allSceneRows, m.sceneRowH, (n) => fitKey(n, li, false));
  if (scenes !== undefined) return { state: { ...state, sceneRows: scenes }, overflowed: null };
  return keep;
}

/** A fit that changes this many times more than a full shrink needs, with no input changing, is not settling. */
const SPARE_CHANGES = 12;

export interface FitterResult { state: FitState; /** True on the one call that stopped the fitting: the caller warns once. */ stopped: boolean }

/**
 * Keeps what a run of fitStep calls must remember, for the panel: the states that overflowed, the inputs they were found for, and how
 * many changes this run has made. When `limit`, `others` or the rows there are change, it starts again from all rows: a column grown
 * back from where it was can settle on other tiles than one fitted from all. `room`, the row heights and the titles' height are not in
 * that list on purpose: they change with the rows shown, so the column could start again for ever. The set is dropped when an input changes (the room, a row count, a measured row or titles height:
 * the fonts load after the first draw and change those, and a set made before that would keep a card a row short for good).
 * After SPARE_CHANGES changes plus a full shrink with no input changing, it stops fitting until one does: a wrong rule would
 * otherwise change the column every frame for ever (nothing moves by itself), and a wall tablet frozen is worse than a column one row off.
 */
export class Fitter {
  private seen = new Set<string>();
  private inputs = '';
  private start = '';
  private changes = 0;
  private halted = false;

  step(state: FitState, m: FitMeasure): FitterResult {
    const start = [m.limit, Math.round(m.others), m.allSceneRows, m.allLightRows].join(',');
    if (start !== this.start) {
      this.start = start; this.inputs = ''; // the next inputs differ, which drops the overflowed states and the count
      // Already showing all: this measure is the one to step from (answering with the same state would draw nothing new).
      if (state.sceneRows !== null || state.lightRows !== null || state.tight) return { state: { sceneRows: null, lightRows: null, tight: false }, stopped: false };
    }
    const inputs = [Math.round(m.room), m.allSceneRows, m.allLightRows, m.sceneRowH === null ? '-' : Math.round(m.sceneRowH), m.lightRowH === null ? '-' : Math.round(m.lightRowH), Math.round(m.titlesH)].join(',');
    if (inputs !== this.inputs) { this.inputs = inputs; this.seen.clear(); this.changes = 0; this.halted = false; }
    if (this.halted) return { state, stopped: false };
    const r = fitStep(state, m, this.seen);
    if (r.overflowed !== null) this.seen.add(r.overflowed);
    const same = r.state.sceneRows === state.sceneRows && r.state.lightRows === state.lightRows && r.state.tight === state.tight;
    if (same) return { state, stopped: false };
    if (++this.changes > SPARE_CHANGES + m.allSceneRows + m.allLightRows) { this.halted = true; return { state, stopped: true }; }
    return { state: r.state, stopped: false };
  }
}

/**
 * Today on Now's left column, where the column scrolls by itself (I-108): the most events Today may show; null is all of them.
 * It only goes down for one `key`, so it ends after three steps at most: growing back happens only through a new key.
 */
export class TodayFitter {
  private key: string | null = null;

  /**
   * `rows` is the last answer, `shown` the event rows drawn now (today's and the later days'), `free` the column's room (below -1: it overflows),
   * and `key` what changes the column's height but not the events shown. A new key starts again from all: with `rows` already null the column was
   * measured with all of them, so it steps at once (answering null would draw nothing new, and nothing would call again until the clock ticked).
   */
  step(rows: number | null, shown: number, key: string, free: number): number | null {
    if (key !== this.key) {
      this.key = key;
      if (rows !== null) return null;
    }
    return free < -1 && shown > 1 ? shown - 1 : rows;
  }

  /** The column no longer scrolls by itself, or is gone: the next one starts from all. */
  reset() { this.key = null; }
}
