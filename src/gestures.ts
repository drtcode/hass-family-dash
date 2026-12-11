// Tile gestures, one model for the whole panel:
//   tap                         toggle (the tile's own click)
//   press and slide sideways    dim (lights that can dim), 12px to start
//   press and hold still 0.5 s  details sheet
//   move up or down 8px         it's a scroll: nothing fires
// The grown-up 4 s hold is a separate, labelled button; tiles never unlock anything.

export interface TileGesture {
  /** Lights that dim: the level when the slide starts (0–100) and where each step goes. */
  slide?: { start: number; change: (pct: number, final: boolean) => void };
  long?: () => void;
}

const LONG_MS = 500;
const SLIDE_PX = 12;
const SCROLL_PX = 8;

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
        try { a.el.setPointerCapture(a.id); } catch { /* not supported */ }
      } else if (Math.abs(dx) > SCROLL_PX) { clearTimeout(a.timer); }
    }
    if (a.mode === 'slide') {
      // A full tile width covers the whole range.
      const pct = Math.max(0, Math.min(100, Math.round(a.g.slide!.start + (dx / Math.max(80, a.width)) * 100)));
      if (pct !== a.last) { a.last = pct; a.g.slide!.change(pct, false); }
    }
  };

  private up = (e: Event) => {
    const a = this.a;
    if (!a || ((e as PointerEvent).pointerId !== undefined && (e as PointerEvent).pointerId !== a.id)) return;
    if (a.mode === 'slide') a.g.slide!.change(a.last, true);
    this.end();
  };

  private cancel = () => {
    const a = this.a;
    if (a?.mode === 'slide') a.g.slide!.change(a.last, true);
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
