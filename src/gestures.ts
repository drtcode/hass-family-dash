// Tile gestures, one model for the whole panel:
//   tap                         toggle (the tile's own click)
//   press and slide sideways    dim (lights that can dim), 8px to start; the level follows the finger
//                               from where it was (no jump); a cancelled touch puts it back
//   press and hold still 0.5 s  details sheet
//   move up or down 8px         it's a scroll: nothing fires
// The grown-up 4 s hold is a separate, labelled button; tiles never unlock anything.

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
