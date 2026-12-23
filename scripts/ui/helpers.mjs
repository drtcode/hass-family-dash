// What the test:ui blocks share (scripts/ui/blocks/*.mjs): the per-block store, check(), the page helpers (open, settled, firstLight, ...)
// and the PIN-pad helpers. scripts/interact.mjs launches the browser and hands it to useBrowser(); this file launches nothing and
// imports no Playwright, so a block can import it without side effects (`--list` does).
// Pages start on a frozen daytime clock and the sample house (house=sample); see track() below.
// Waits: a check waits for what it reads (until(), settled(), a locator). A bare waitForTimeout is only for a real duration or for
// proving that nothing happens, and carries a `// wait: <why>` comment (test/ui-suite.test.ts fails on one without it).
import { AsyncLocalStorage } from 'node:async_hooks';
import { partOf, until } from '../ui-pool.mjs';

export { until };
export const base = 'http://127.0.0.1:5173/';
/** The browser interact.mjs launched (a live binding: it is set by useBrowser before any block runs). */
export let browser = null;
/**
 * Per-block state. Blocks run side by side, so what used to be file-level variables lives in a store that follows each block's own
 * async calls: the pages it opened (so a crash leaks no browser context), its results, its crash flag and its console `logs`.
 * check() and track() read the store, so a block body calls them as before. Call them only from the block's own code, never from a
 * Playwright listener (page.on, page.route): those run outside the block's async context. A listener pushes into an array it closed over.
 */
const store = new AsyncLocalStorage();
const current = () => { const s = store.getStore(); if (!s) throw new Error('test:ui: check() or track() ran outside a block'); return s; };
export const check = (name, ok, extra = '') => { current().results.push([ok ? 'PASS' : 'FAIL', name, extra]); };
/** The fixture set every page asks for (`--house` / `--sample`); '' takes the dev server's default. */
let fixtureSet = '';
export const useFixtures = (set) => { fixtureSet = set; };
/** The route that asks for one fixture set. Only fixture requests get the header. */
const askFor = (page, set, how = 'continue') => page.route(`${base}fixtures/**`, (r) => r[how]({ headers: { ...r.request().headers(), 'x-dash-fixtures': set } }));
/** The console lines of this block's pages. Take it once at the top of the block (or in the helper that opens the page) and let listeners close over it. */
export const blockLogs = () => current().logs;

/** The time every page starts at, so a check never depends on today's date. A `now=` in the query still wins. */
export const DAY = '2026-12-11T14:00:00Z';
/** How long a page may take to load and draw its first view: four pages load at once on a busy machine (I-132). */
const LOAD_MS = 20_000;
/**
 * Registers a page the running block opened, and makes it behave the same everywhere in the suite:
 * a missing element fails in 4 s (not Playwright's 30 s), a page may take 20 s to load, the house is the sample house, and the clock starts at DAY.
 * `page.goto` is wrapped, so pages made with browser.newPage() directly get this too.
 * With `--house` or `--sample` a page on the dev server asks for that set. Its route hands on with fallback(), so a page's own
 * `fixtures` route (older, so asked after it) still wins. Other pages get no route: Playwright turns a routed page's HTTP cache off.
 * A block that needs real timers opens its page with { clock: false }.
 */
export function track(page) {
  current().opened.add(page);
  page.setDefaultTimeout(4000);
  page.setDefaultNavigationTimeout(LOAD_MS); // wins over the line above for goto and reload
  const goto = page.goto.bind(page);
  let clocked = false, routed = !fixtureSet;
  page.goto = async (url, o) => {
    if (typeof url === 'string' && url.startsWith(base)) {
      if (!routed) { routed = true; await askFor(page, fixtureSet, 'fallback'); }
      if (!/[?&]house=/.test(url)) url += (url.includes('?') ? '&' : '?') + 'house=sample';
      if (!clocked && page.__clock !== false && !/[?&]now=/.test(url)) { clocked = true; page.__clocked = true; await page.clock.install({ time: DAY }); }
    }
    return goto(url, o);
  };
  return page;
}
/** interact.mjs calls this once, after it launches the browser: every page and context a block opens is tracked, so a crash leaks none. */
export function useBrowser(b) {
  browser = b;
  const newPage = b.newPage.bind(b);
  b.newPage = async (o) => track(await newPage(o));
  const newContext = b.newContext.bind(b);
  b.newContext = async (o) => {
    const ctx = await newContext(o);
    current().opened.add(ctx);
    const ctxPage = ctx.newPage.bind(ctx);
    ctx.newPage = async () => track(await ctxPage());
    return ctx;
  };
}
/**
 * Runs one job, a block or one part of it, in its own store. A throw becomes a FAIL line and the run goes on; its pages and contexts are
 * closed either way. The block's function gets `part`: see partOf in ui-pool.mjs.
 */
export async function runBlock(job) {
  const title = job.part ? `${job.title} (part ${job.part})` : job.title;
  const s = { opened: new Set(), results: [], crashed: false, logs: [] };
  await store.run(s, async () => {
    try { await job.fn(partOf(job)); }
    catch (e) {
      s.crashed = true;
      s.results.push(['FAIL', `${title} crashed: ${String(e?.message ?? e).split('\n')[0]}`, '']);
    } finally {
      await Promise.all([...s.opened].map((x) => x.close().catch(() => { /* already closed */ })));
    }
  });
  return { results: s.results, crashed: s.crashed };
}
/**
 * Waits for the panel and every element it draws to finish rendering. The panel's own `updateComplete` does not wait for its child
 * elements (dash-modal, the sheets), so this walks the page, shadow roots included, and awaits each Lit element's promise, twice over
 * in case the first round made another update. Use it after a click or `window.dash.set` when the check reads the DOM.
 */
export async function settled(page) {
  await page.evaluate(async () => {
    const walk = (root, out) => { for (const el of root.querySelectorAll('*')) { if (el.updateComplete) out.push(el); if (el.shadowRoot) walk(el.shadowRoot, out); } return out; };
    for (let i = 0; i < 2; i++) await Promise.all(walk(document, []).map((el) => el.updateComplete));
    // A sheet that is still sliding in has no stable size or position: wait for the animations that end (not the looping ones).
    // They only exist from the next frame on, so let two frames pass first.
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const ends = (a) => Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity);
    const roots = [document, ...walk(document, []).filter((el) => el.shadowRoot).map((el) => el.shadowRoot)];
    const running = roots.flatMap((r) => r.getAnimations()).filter(ends);
    await Promise.all(running.map((a) => a.finished.catch(() => { /* cancelled */ })));
  }).catch(() => { /* the page navigated or closed: nothing left to wait for */ });
}

/** `fixtures: 'sample'` makes this page read the made-up house whatever the dev server serves by default (for a block that names the sample's rooms). */
export async function open(qs, viewport = { width: 1280, height: 800 }, { clock = true, fixtures } = {}) {
  const page = await browser.newPage({ viewport });
  page.__clock = clock;
  if (fixtures) await askFor(page, fixtures);
  const calls = [];
  page.on('console', (m) => { if (m.text().startsWith('[mock] callService')) calls.push(m.text()); });
  await page.goto(base + qs, { waitUntil: 'networkidle' });
  await ready(page);
  return { page, calls };
}
export const panel = (page) => page.locator('family-dash-panel');
/**
 * The first light tile that is on offer, found by state and not by name, so the checks run on any house or fixture.
 * An offline or unavailable light renders as a plain div, not a `button.tile.light`, so the selector already skips it.
 * A disabled `button.tile.light` is a switch or fan that the kid-safe login locks, so it is skipped too.
 * `{ off: true }` also needs the light to be off: a check that turns a light on can't use one that is already on.
 * Returns the tile's position, not a filtered locator: a filter would move to the next light as soon as this one changes.
 */
export async function firstLight(scope, { off = false } = {}) {
  const tiles = scope.locator('button.tile.light');
  const states = await tiles.evaluateAll((els) => els.map((el) => (el.disabled ? 'disabled' : el.getAttribute('aria-pressed'))));
  const i = states.findIndex((st) => (off ? st === 'false' : st !== 'disabled'));
  return i < 0 ? null : tiles.nth(i);
}
/**
 * The first light tile that can be slid to dim: it shows its level ("100%") only when it is on and dimmable.
 * Found by what the tile shows, so no light needs a name. Returns the tile's locator (it may match nothing).
 */
export const firstDimmer = (scope) => scope.locator('button.tile.light:has(small.num)').first();
/**
 * The first switch (or fan) tile in the scope, found by state and not by name. The panel draws it as `button.tile.light`, and the
 * kid-safe login disables it, so on a kid-safe page it is the first disabled one. Returns null when there is none.
 */
export async function firstToggle(scope) {
  const tiles = scope.locator('button.tile.light');
  const states = await tiles.evaluateAll((els) => els.map((el) => el.disabled));
  const i = states.findIndex(Boolean);
  return i < 0 ? null : tiles.nth(i);
}
/**
 * Taps the digits on the open PIN pad and waits until the pad has dealt with a full PIN: its dots start again (a wrong PIN, a new PIN
 * or a mismatch), or the pad is gone (the right PIN, a saved PIN). A shorter run of digits only waits for the render.
 */
export async function typePad(page, digits) {
  const pad = panel(page).locator('dash-modal');
  for (const d of digits) await pad.locator(`.key[aria-label="${d}"]`).click();
  if (digits.length >= 4) {
    await until(async () => { const dots = pad.locator('.dots'); return (await dots.count()) === 0 || (await dots.getAttribute('aria-label')).startsWith('0 of'); });
  }
  await settled(page);
}
/**
 * A page has loaded when the panel has drawn its first view (the harness reads the fixtures first) and it and its children
 * have finished rendering. Call it after page.goto and page.reload.
 */
export async function ready(page) {
  await page.waitForFunction(() => (document.querySelector('family-dash-panel')?.shadowRoot?.childElementCount ?? 0) > 0, undefined, { timeout: LOAD_MS });
  await settled(page);
}
/**
 * Moves page time on by `ms`. A page with the fake clock (the default, see track()) jumps there at once, so a timer in the app fires
 * without a real wait. A page opened with `now=` in its URL or with { clock: false } runs on real timers, so this really waits.
 */
export async function advance(page, ms) {
  if (page.__clocked) await page.clock.runFor(ms);
  else await page.waitForTimeout(ms); // wait: this page has real timers (it was opened with now= or clock: false)
  await settled(page); // what the timers changed is drawn before the check reads it
}
/** A show or movie sheet is open and has stopped loading its episodes. */
export async function sheetLoaded(page) {
  const m = panel(page).locator('dash-modal');
  await m.locator('.showhead').waitFor();
  await until(async () => !/Loading episodes/.test(await m.textContent()));
  await settled(page);
}
/** The TV & Movies list has loaded a poster. A library with no titles has none, so this stops waiting after 1.5 s instead of failing. */
export async function postersLoaded(page) {
  await until(async () => (await panel(page).locator('button.poster').count()) > 0, 1500);
  await settled(page);
}
/** Adult mode as if the first adult typed their PIN (the harness helper; the pad itself is tested in 23–27). */
export async function grownUp(page) { await page.evaluate(() => window.dash.adult()); await settled(page); }
/**
 * The number of keys on the open PIN pad. When the pad first asks which adult is typing (a house with two or more adults),
 * this taps the first adult, so no check assumes one adult or two.
 */
export async function padKeys(p) {
  const adults = p.locator('dash-modal .adult');
  if (await adults.count()) { await adults.first().click(); await settled(p.page()); }
  return p.locator('dash-modal .keys .key').count();
}
/** Locks the front door (the first lock.*), whatever state the snapshot caught it in, so a hold has an unlock to do. */
export async function lockDoor(page) {
  await page.evaluate(() => { const id = Object.keys(window.dash.states).find((k) => k.startsWith('lock.')); window.dash.set({ [id]: { state: 'locked' } }); });
  await settled(page);
}
export async function hold(page, locator, ms) {
  await settled(page); // a button that is still sliding into place would be missed by the press
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await advance(page, ms); // the press lasts this long in page time
  await page.mouse.up();
  await settled(page);
}

// 22. Adult PINs on the kid-safe tablet: the harness's test PIN (never logged) and the pad helpers block 22 and others use
export const PIN = '2580', NEW_PIN = '1357';
export async function pinPage(qs, viewport) {
  const o = await open(qs, viewport);
  const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
  o.page.on('console', (m) => logs.push(m.text()));
  return o;
}
export const p0 = (page) => panel(page);
export async function openPad(page, which = 0) {
  await p0(page).locator('.grown .gbtn').first().click();
  await settled(page);
  if (await p0(page).locator('dash-modal .adult').count()) { await p0(page).locator('dash-modal .adult').nth(which).click(); await settled(page); }
}
export async function type(page, digits) { await typePad(page, digits); }
