// The wall tablet's way out to Home Assistant, and back.
//
// When a user's sidebar is hidden ("Always hide the sidebar", or HA kiosk
// mode), Home Assistant shows it as an overlay drawer. `hass-toggle-menu`
// with {open: true|false} opens or closes that drawer. In that mode it changes
// no stored setting (home-assistant-main only writes `dockedSidebar` when the
// sidebar is NOT hidden), so closing it puts things back exactly as they were.
//
// One guard per page, however many times the panel connects: it may need to
// act after the panel itself is gone (a grown-up went to another HA page).

const IDLE_MS = 60_000;
const CHECK_MS = 5_000;

type Clock = () => number;

interface Guard {
  armed: boolean;
  kid: boolean;
  home: string;
  last: number;
  timer: number;
}

let g: Guard | undefined;
let now: Clock = () => Date.now();
let listeners = 0;

/** For tests: a fake clock. */
export function setClock(c: Clock) { now = c; }
/** For tests: how many listener sets are attached (0 or 1). */
export const listenerCount = () => listeners;

const touch = () => { if (g) g.last = now(); };

/** The element Home Assistant listens on for `hass-toggle-menu`. */
function haMain(): EventTarget | null {
  const root = document.querySelector('home-assistant') as HTMLElement | null;
  return (root?.shadowRoot?.querySelector('home-assistant-main') as EventTarget | null) ?? null;
}

export function toggleMenu(open: boolean, from?: EventTarget) {
  const ev = new CustomEvent('hass-toggle-menu', { detail: { open }, bubbles: true, composed: true });
  (from ?? haMain() ?? window).dispatchEvent(ev);
}

function ensure(): Guard {
  if (g) return g;
  g = { armed: false, kid: false, home: location.pathname, last: now(), timer: 0 };
  window.addEventListener('pointerdown', touch, { capture: true, passive: true });
  window.addEventListener('keydown', touch, { capture: true });
  listeners = 1;
  return g;
}

/** Check once: after a minute idle, close the drawer and (kid-safe users) go home. */
export function check(): void {
  if (!g?.armed || now() - g.last < IDLE_MS) return;
  toggleMenu(false);
  if (g.kid && location.pathname !== g.home) {
    history.replaceState(null, '', g.home);
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: true } }));
  }
  disarm();
}

/** The exit hold confirmed: open HA's sidebar, and close it again after a minute idle. */
export function arm(opts: { kid: boolean; from?: EventTarget }): void {
  const s = ensure();
  s.kid = opts.kid;
  s.home = location.pathname;
  s.last = now();
  s.armed = true;
  if (!s.timer) s.timer = window.setInterval(check, CHECK_MS);
  toggleMenu(true, opts.from);
}

export function disarm(): void {
  if (!g) return;
  g.armed = false;
  clearInterval(g.timer);
  g.timer = 0;
}

/** For tests: drop the guard and its listeners. */
export function reset(): void {
  disarm();
  if (g) {
    window.removeEventListener('pointerdown', touch, { capture: true });
    window.removeEventListener('keydown', touch, { capture: true });
  }
  g = undefined;
  listeners = 0;
}

export const isArmed = () => !!g?.armed;
