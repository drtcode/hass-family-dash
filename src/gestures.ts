// Tile gestures, one model for the whole panel:
//   tap                         toggle (the tile's own click)
//   press and slide sideways    dim (lights that can dim), 8px to start; the level follows the finger
//                               from where it was (no jump); a cancelled touch puts it back
//   press and hold still 0.5 s  details sheet
//   move up or down 8px         it's a scroll: nothing fires
//   swipe sideways (not on a dimmable tile)  the next or previous section (SwipeNav, below)
// Tiles never unlock anything.

export interface TileGesture {
  /** Lights that dim: the level when the slide starts (0–100), where each step goes, and how to undo
   *  a slide the browser cancelled (only pointerup commits). */
  slide?: { start: number; change: (pct: number, final: boolean) => void; revert?: () => void };
  long?: () => void;
}

const LONG_MS = 500;
/** Sideways movement that stops a still press becoming "details". */
const LONG_CANCEL_PX = 4;
const SLIDE_PX = 8;
const SCROLL_PX = 8;
/** Dimming gain: how many percentage points one full tile width of finger travel moves. */
export const DIM_POINTS_PER_WIDTH = 100;

interface Active {
  id: number; el: HTMLElement; x: number; y: number; g: TileGesture;
  timer: number; mode: 'press' | 'slide' | 'done'; width: number; last: number;
}

export class Gestures {
  private a?: Active;
  /** Set when a gesture ran, so the click that follows it doesn't also toggle. */
  private ate = false;

  /** Call from the tile's click handler: true means "a gesture already handled this". */
  consumed(): boolean {
    const was = this.ate;
    this.ate = false;
    return was;
  }

  down = (e: PointerEvent, g: TileGesture) => {
    if (e.button !== 0 || this.a) return;
    this.ate = false;
    const el = e.currentTarget as HTMLElement;
    const a: Active = {
      id: e.pointerId, el, x: e.clientX, y: e.clientY, g, mode: 'press', width: el.getBoundingClientRect().width, last: g.slide?.start ?? 0,
      timer: g.long ? window.setTimeout(() => { if (this.a === a && a.mode === 'press') { a.mode = 'done'; this.ate = true; g.long!(); } }, LONG_MS) : 0,
    };
    this.a = a;
    // Capture at once, so a finger that drifts off the tile keeps dimming it (touch already does this; mouse and pen don't).
    try { el.setPointerCapture(e.pointerId); } catch { /* not supported, or a synthetic event */ }
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('lostpointercapture', this.up);
  };

  private move = (e: PointerEvent) => {
    const a = this.a;
    if (!a || e.pointerId !== a.id) return;
    const dx = e.clientX - a.x;
    const dy = e.clientY - a.y;
    if (a.mode === 'press') {
      if (Math.abs(dy) > SCROLL_PX && Math.abs(dy) >= Math.abs(dx)) { this.cancel(); return; }
      if (a.g.slide && Math.abs(dx) > SLIDE_PX) {
        a.mode = 'slide';
        clearTimeout(a.timer);
        this.ate = true;
        a.x = e.clientX; // the level moves from here, so the first step doesn't jump by the 8px
      } else if (Math.abs(dx) > LONG_CANCEL_PX) { clearTimeout(a.timer); }
    }
    if (a.mode === 'slide') {
      const moved = e.clientX - a.x;
      const pct = Math.max(0, Math.min(100, Math.round(a.g.slide!.start + (moved / Math.max(80, a.width)) * DIM_POINTS_PER_WIDTH)));
      if (pct !== a.last) { a.last = pct; a.g.slide!.change(pct, false); }
    }
  };

  private up = (e: Event) => {
    const a = this.a;
    if (!a || ((e as PointerEvent).pointerId !== undefined && (e as PointerEvent).pointerId !== a.id)) return;
    if (a.mode === 'slide') a.g.slide!.change(a.last, true);
    this.end();
  };

  /** The browser took the touch (a scroll, a system gesture): nothing is committed, a slide is undone. */
  private cancel = () => {
    const a = this.a;
    if (a?.mode === 'slide') a.g.slide!.revert?.();
    if (a) this.ate = true; // the tile holds the pointer, so a click may still follow: it mustn't toggle
    this.end();
  };

  private end() {
    const a = this.a;
    if (!a) return;
    clearTimeout(a.timer);
    a.el.removeEventListener('pointermove', this.move);
    a.el.removeEventListener('pointerup', this.up);
    a.el.removeEventListener('pointercancel', this.cancel);
    a.el.removeEventListener('lostpointercapture', this.up);
    this.a = undefined;
  }
}

// ---------- swipes: sections, and art while asleep ----------

/** Movement under this on both axes is a tap (it wakes the asleep screen). */
export const TAP_PX = 10;
/** A swipe: sideways at least a quarter of the width (120 px or more), twice as far as up or down. */
export const SWIPE_MIN_PX = 120;
export const SWIPE_FRACTION = 0.25;
export const SWIPE_MS = 600;

export type Stroke = 'tap' | 'left' | 'right' | null;

/** What a finger did, from where it went down to where it came up. `ms` null: no time limit (art). */
export function classify(dx: number, dy: number, ms: number | null, width: number): Stroke {
  if (Math.abs(dx) < TAP_PX && Math.abs(dy) < TAP_PX) return 'tap';
  const need = Math.max(SWIPE_MIN_PX, width * SWIPE_FRACTION);
  if (Math.abs(dx) >= need && Math.abs(dx) > 2 * Math.abs(dy) && (ms == null || ms <= SWIPE_MS)) return dx < 0 ? 'left' : 'right';
  return null;
}

/** A swipe that starts here belongs to something else: a text field, a hold button, a sideways scroller, or `own(el)`. */
export function swipeBlocked(path: EventTarget[], own: (el: HTMLElement) => boolean): boolean {
  for (const t of path) {
    if (!(t instanceof HTMLElement)) continue;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable) return true;
    if (t.localName === 'hold-button' || own(t)) return true;
    if (t.scrollWidth > t.clientWidth + 1) {
      const o = getComputedStyle(t).overflowX;
      if (o === 'auto' || o === 'scroll') return true;
    }
  }
  return false;
}

/** One-finger sideways swipes on `host` (touch and pen; a mouse drag is ignored). Nothing is prevented: it only listens. */
export class SwipeNav {
  private s?: { id: number; x: number; y: number; t: number };
  private host: HTMLElement;
  private o: { blocked: (e: PointerEvent) => boolean; fire: (dir: 'left' | 'right') => void };
  constructor(host: HTMLElement, o: { blocked: (e: PointerEvent) => boolean; fire: (dir: 'left' | 'right') => void }) { this.host = host; this.o = o; }

  attach() {
    this.host.addEventListener('pointerdown', this.down);
    this.host.addEventListener('pointerup', this.up);
    this.host.addEventListener('pointercancel', this.cancel);
  }

  detach() {
    this.host.removeEventListener('pointerdown', this.down);
    this.host.removeEventListener('pointerup', this.up);
    this.host.removeEventListener('pointercancel', this.cancel);
    this.s = undefined;
  }

  private down = (e: PointerEvent) => {
    if (!e.isPrimary || e.pointerType === 'mouse' || this.o.blocked(e)) { this.s = undefined; return; }
    this.s = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
  };

  private up = (e: PointerEvent) => {
    const s = this.s;
    if (!s || e.pointerId !== s.id) return;
    this.s = undefined;
    const c = classify(e.clientX - s.x, e.clientY - s.y, e.timeStamp - s.t, this.host.getBoundingClientRect().width || window.innerWidth);
    if (c === 'left' || c === 'right') this.o.fire(c);
  };

  private cancel = () => { this.s = undefined; };
}
