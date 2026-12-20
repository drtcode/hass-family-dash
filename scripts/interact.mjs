// Interaction checks against the dev harness (mock hass). Run `npm run dev` first. The harness serves fixtures/ (the house snapshot)
// when it is there and fixtures.sample/ (a made-up house) when it is not; DASH_FIXTURES=house|sample forces one (see vite.config.ts).
// Every numbered section is a block(): a crash in one is reported as a FAIL and the others still run. Blocks run on a pool of workers
// (4 by default), each in its own browser context; the output is in file order whatever order they finish in (scripts/ui-pool.mjs).
//   npm run test:ui                  all blocks; FAIL lines, a fixtures/workers/time line, then one summary line; exit 1 when anything failed
//   npm run test:ui -- --only 44     the block with that number, or the blocks whose title has the word ("preview")
//   npm run test:ui -- --list        print the block titles and exit (no browser)
//   npm run test:ui -- --verbose     print the PASS lines too
//   npm run test:ui -- --workers 1   run the blocks one at a time
// Pages start on a frozen daytime clock and the sample house (house=sample); see track() below.
// Waits: a check waits for what it reads (until(), settled(), a locator). A bare waitForTimeout is only for a real duration or for
// proving that nothing happens, and carries a `// wait: <why>` comment (test/ui-suite.test.ts fails on one without it).
import { createRequire } from 'node:module';
import { AsyncLocalStorage } from 'node:async_hooks';
import { parseWorkers, until, runPool, report } from './ui-pool.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = 'http://127.0.0.1:5173/';
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const only = flag('--only') ? String(args[args.indexOf('--only') + 1] ?? '').toLowerCase() : null;
const verbose = flag('--verbose');
let workers;
try { workers = parseWorkers(args); } catch (e) { console.error(`test:ui: ${e.message}`); process.exit(2); }
const browser = flag('--list') ? null : await chromium.launch();
/**
 * Per-block state. Blocks run side by side, so what used to be file-level variables lives in a store that follows each block's own
 * async calls: the pages it opened (so a crash leaks no browser context), its results, its crash flag and its console `logs`.
 * check() and track() read the store, so a block body calls them as before. Call them only from the block's own code, never from a
 * Playwright listener (page.on, page.route): those run outside the block's async context. A listener pushes into an array it closed over.
 */
const store = new AsyncLocalStorage();
const current = () => { const s = store.getStore(); if (!s) throw new Error('test:ui: check() or track() ran outside a block'); return s; };
const check = (name, ok, extra = '') => { current().results.push([ok ? 'PASS' : 'FAIL', name, extra]); };
/** The console lines of this block's pages. Take it once at the top of the block (or in the helper that opens the page) and let listeners close over it. */
const blockLogs = () => current().logs;

/** The time every page starts at, so a check never depends on today's date. A `now=` in the query still wins. */
const DAY = '2026-12-11T14:00:00Z';
/**
 * Registers a page the running block opened, and makes it behave the same everywhere in the suite:
 * a missing element fails in 4 s (not Playwright's 30 s), the house is the sample house, and the clock starts at DAY.
 * `page.goto` is wrapped, so pages made with browser.newPage() directly get this too.
 * A block that needs real timers opens its page with { clock: false }.
 */
function track(page) {
  current().opened.add(page);
  page.setDefaultTimeout(4000);
  const goto = page.goto.bind(page);
  let clocked = false;
  page.goto = async (url, o) => {
    if (typeof url === 'string' && url.startsWith(base)) {
      if (!/[?&]house=/.test(url)) url += (url.includes('?') ? '&' : '?') + 'house=sample';
      if (!clocked && page.__clock !== false && !/[?&]now=/.test(url)) { clocked = true; page.__clocked = true; await page.clock.install({ time: DAY }); }
    }
    return goto(url, o);
  };
  return page;
}
if (browser) {
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (o) => track(await newPage(o));
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const ctx = await newContext(o);
    current().opened.add(ctx);
    const ctxPage = ctx.newPage.bind(ctx);
    ctx.newPage = async () => track(await ctxPage());
    return ctx;
  };
}
/** The blocks to run, in file order. block() only registers; the pool at the bottom of the file runs them. */
const blocks = [];
function block(title, fn) {
  if (flag('--list')) { console.log(title); return; }
  const num = title.split('.')[0].toLowerCase();
  if (only && (/^\d+[a-z]?$/.test(only) ? num !== only : !title.toLowerCase().includes(only))) return;
  blocks.push({ title, fn });
}
/** Runs one numbered section in its own store. A throw becomes a FAIL line and the run goes on; its pages and contexts are closed either way. */
async function runBlock({ title, fn }) {
  const s = { opened: new Set(), results: [], crashed: false, logs: [] };
  await store.run(s, async () => {
    try { await fn(); }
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
async function settled(page) {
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

async function open(qs, viewport = { width: 1280, height: 800 }, { clock = true } = {}) {
  const page = await browser.newPage({ viewport });
  page.__clock = clock;
  const calls = [];
  page.on('console', (m) => { if (m.text().startsWith('[mock] callService')) calls.push(m.text()); });
  await page.goto(base + qs, { waitUntil: 'networkidle' });
  await ready(page);
  return { page, calls };
}
const panel = (page) => page.locator('family-dash-panel');
/**
 * The first light tile that is on offer, found by state and not by name, so the checks run on any house or fixture.
 * An offline or unavailable light renders as a plain div, not a `button.tile.light`, so the selector already skips it.
 * A disabled `button.tile.light` is a switch or fan that the kid-safe login locks, so it is skipped too.
 * `{ off: true }` also needs the light to be off: a check that turns a light on can't use one that is already on.
 * Returns the tile's position, not a filtered locator: a filter would move to the next light as soon as this one changes.
 */
async function firstLight(scope, { off = false } = {}) {
  const tiles = scope.locator('button.tile.light');
  const states = await tiles.evaluateAll((els) => els.map((el) => (el.disabled ? 'disabled' : el.getAttribute('aria-pressed'))));
  const i = states.findIndex((st) => (off ? st === 'false' : st !== 'disabled'));
  return i < 0 ? null : tiles.nth(i);
}
/**
 * The first light tile that can be slid to dim: it shows its level ("100%") only when it is on and dimmable.
 * Found by what the tile shows, so no light needs a name. Returns the tile's locator (it may match nothing).
 */
const firstDimmer = (scope) => scope.locator('button.tile.light:has(small.num)').first();
/**
 * The first switch (or fan) tile in the scope, found by state and not by name. The panel draws it as `button.tile.light`, and the
 * kid-safe login disables it, so on a kid-safe page it is the first disabled one. Returns null when there is none.
 */
async function firstToggle(scope) {
  const tiles = scope.locator('button.tile.light');
  const states = await tiles.evaluateAll((els) => els.map((el) => el.disabled));
  const i = states.findIndex(Boolean);
  return i < 0 ? null : tiles.nth(i);
}
/**
 * Taps the digits on the open PIN pad and waits until the pad has dealt with a full PIN: its dots start again (a wrong PIN, a new PIN
 * or a mismatch), or the pad is gone (the right PIN, a saved PIN). A shorter run of digits only waits for the render.
 */
async function typePad(page, digits) {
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
async function ready(page) {
  await page.waitForFunction(() => (document.querySelector('family-dash-panel')?.shadowRoot?.childElementCount ?? 0) > 0);
  await settled(page);
}
/**
 * Moves page time on by `ms`. A page with the fake clock (the default, see track()) jumps there at once, so a timer in the app fires
 * without a real wait. A page opened with `now=` in its URL or with { clock: false } runs on real timers, so this really waits.
 */
async function advance(page, ms) {
  if (page.__clocked) await page.clock.runFor(ms);
  else await page.waitForTimeout(ms); // wait: this page has real timers (it was opened with now= or clock: false)
  await settled(page); // what the timers changed is drawn before the check reads it
}
/** A show or movie sheet is open and has stopped loading its episodes. */
async function sheetLoaded(page) {
  const m = panel(page).locator('dash-modal');
  await m.locator('.showhead').waitFor();
  await until(async () => !/Loading episodes/.test(await m.textContent()));
  await settled(page);
}
/** The TV & Movies list has loaded a poster. A library with no titles has none, so this stops waiting after 1.5 s instead of failing. */
async function postersLoaded(page) {
  await until(async () => (await panel(page).locator('button.poster').count()) > 0, 1500);
  await settled(page);
}
/** Adult mode as if the first adult typed their PIN (the harness helper; the pad itself is tested in 23–27). */
async function grownUp(page) { await page.evaluate(() => window.dash.adult()); await settled(page); }
/**
 * The number of keys on the open PIN pad. When the pad first asks which adult is typing (a house with two or more adults),
 * this taps the first adult, so no check assumes one adult or two.
 */
async function padKeys(p) {
  const adults = p.locator('dash-modal .adult');
  if (await adults.count()) { await adults.first().click(); await settled(p.page()); }
  return p.locator('dash-modal .keys .key').count();
}
/** Locks the front door (the first lock.*), whatever state the snapshot caught it in, so a hold has an unlock to do. */
async function lockDoor(page) {
  await page.evaluate(() => { const id = Object.keys(window.dash.states).find((k) => k.startsWith('lock.')); window.dash.set({ [id]: { state: 'locked' } }); });
  await settled(page);
}
async function hold(page, locator, ms) {
  await settled(page); // a button that is still sliding into place would be missed by the press
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await advance(page, ms); // the press lasts this long in page time
  await page.mouse.up();
  await settled(page);
}

// 1. Light toggle is optimistic and calls HA
await block('1. Light toggle is optimistic and calls HA', async () => {
  {
    const { page, calls } = await open('?sun=up');
    const tile = await firstLight(panel(page), { off: true });
    check('a light that is off is found', tile !== null);
    await tile.click();
    check('light turns on at once', (await tile.getAttribute('aria-pressed')) === 'true');
    await settled(page);
    check('light calls light.turn_on', calls.some((c) => c.includes('light turn_on')), calls.at(-1));
    // 2. Scene
    await panel(page).locator('.scenes .grid3 button.tile').first().click(); // the first scene, whatever it is called
    await settled(page);
    check('scene calls scene.turn_on', calls.some((c) => c.includes('scene turn_on')));
    await page.close();
  }
});


// 3. Hold-to-unlock: a short press does nothing, a long hold unlocks
await block('3. Hold-to-unlock: a short press does nothing, a long hold unlocks', async () => {
  {
    const { page, calls } = await open('?sun=up&view=security');
    await lockDoor(page);
    const btn = panel(page).locator('hold-button').locator('button');
    await hold(page, btn, 300);
    check('short press does not unlock', !calls.some((c) => c.includes('lock unlock')));
    await hold(page, btn, 1500);
    check('long hold unlocks', calls.some((c) => c.includes('lock unlock')));
    const title = await panel(page).locator('#fd').textContent();
    check('door now shows unlocked', /unlocked/.test(title), title);
    await page.close();
  }
});


// 4. Kid-safe: climate locked; grown-up hold unlocks it
await block('4. Kid-safe: climate locked; grown-up hold unlocks it', async () => {
  {
    const { page, calls } = await open('?sun=down&view=climate&user=kiosk');
    const plus = panel(page).getByRole('button', { name: /^Raise / }).first();
    check('kid-safe: climate buttons disabled', await plus.isDisabled());
    await grownUp(page);
    check('adult mode enables climate', !(await plus.isDisabled()));
    await plus.click();
    await until(async () => calls.some((c) => c.includes('set_temperature')));
    check('raise sends climate.set_temperature', calls.some((c) => c.includes('set_temperature')), calls.at(-1));
    await page.close();
  }
});


// 5. Night clock: waking tap presses nothing underneath
await block('5. Night clock: waking tap presses nothing underneath', async () => {
  {
    const { page, calls } = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk');
    check('night clock shows', await panel(page).locator('.night').isVisible());
    await page.mouse.click(1000, 700); // where the lights sit
    await settled(page);
    check('waking tap removes night clock', !(await panel(page).locator('.night').count()));
    check('waking tap pressed nothing', calls.length === 0, calls.join(' | '));
    await page.close();
  }
});


// 6. Keyboard: Tab reaches the nav and a hold works with Space
await block('6. Keyboard: Tab reaches the nav and a hold works with Space', async () => {
  {
    const { page, calls } = await open('?sun=up&view=security');
    await lockDoor(page);
    await panel(page).locator('hold-button button').focus();
    await page.keyboard.down('Space');
    await advance(page, 1500); // page time: the key stays down for the hold
    await page.keyboard.up('Space');
    await settled(page);
    check('keyboard hold (Space) unlocks', calls.some((c) => c.includes('lock unlock')));
    await page.close();
  }
});


// 7. Media: pause and volume
await block('7. Media: pause and volume', async () => {
  {
    const { page, calls } = await open('?sun=up&view=media&playing=1');
    const card = panel(page).locator('section.mcard', { hasText: 'Sample TV' });
    await card.getByRole('button', { name: 'Pause' }).click();
    await settled(page);
    check('media pause calls media_play_pause', calls.some((c) => c.includes('media_play_pause')));
    check('media button flips to Play', await until(async () => await card.getByRole('button', { name: 'Play' }).isVisible()));
    await card.getByRole('button', { name: 'Louder' }).click();
    await settled(page);
    check('louder sets volume 0.37', calls.some((c) => c.includes('volume_set') && c.includes('0.37')), calls.at(-1));
    await page.close();
  }
});


// 8. Rooms: lights work for kids, switches wait for a grown-up
await block('8. Rooms: lights work for kids, switches wait for a grown-up', async () => {
  {
    const { page, calls } = await open('?sun=up&user=kiosk');
    const p = panel(page);
    // (A switch on Now → Lights only shows when the house settings list it, which the sample house doesn't; Rooms below has them all.)
    await p.getByRole('button', { name: 'Rooms' }).click();
    // A switch lives on one of the floor tabs; look at each tab until a disabled switch shows
    let sw = null;
    for (let i = 0; i < (await p.getByRole('tab').count()) && !sw; i++) {
      await p.getByRole('tab').nth(i).click();
      await settled(page);
      sw = await firstToggle(p.locator('section.room'));
    }
    check('kid-safe: switch disabled in Rooms', sw !== null);
    // Try each tab in turn until one holds a light that is off (the tabs are the house's, so no names here)
    let light = null;
    for (let i = 0; i < (await p.getByRole('tab').count()) && !light; i++) {
      await p.getByRole('tab').nth(i).click();
      await settled(page);
      light = await firstLight(p.locator('section.room'), { off: true });
    }
    check('kid-safe: a room has a light that is off', light !== null);
    await light.click();
    await settled(page);
    check('kid-safe: room light still toggles', calls.some((c) => c.includes('light turn_on')), calls.at(-1));
    await page.close();
  }
});


// 9. Generic: no settings at all, and no registries (older HA)
await block('9. Generic: no settings at all, and no registries (older HA)', async () => {
  for (const [qs, label] of [['?sun=up&config=0', 'no settings'], ['?sun=up&rooms=0', 'no registries']]) {
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', (e) => errors.push(String(e)));
    // Chromium logs a failed load as a console error without naming the file, so failed answers are read from the response instead.
    // A missing cal_<id>.json is not one: the harness takes it as an empty calendar (a house snapshot may lack a calendar's file).
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400 && !/\/fixtures\/cal_[^/]*\.json$/.test(r.url())) errors.push(`${r.status()} ${r.url()}`); });
    await page.goto(base + qs, { waitUntil: 'networkidle' });
    await ready(page);
    const p = panel(page);
    const lights = await p.locator('button.tile.light').count();
    const rooms = await p.getByRole('button', { name: 'Rooms' }).count();
    check(`${label}: renders without errors`, errors.length === 0, errors[0] ?? '');
    // With no registries no light is in a room, and Now's Lights card lists only lights in a room (unless the house settings name them)
    check(`${label}: lights found`, label === 'no registries' || lights > 0, `${lights} lights`);
    check(`${label}: Rooms tab ${label === 'no registries' ? 'hidden' : 'shown'}`, label === 'no registries' ? rooms === 0 : rooms === 1);
    if (label === 'no settings') {
      const ppl = await p.locator('.person span').allTextContents();
      check('no settings: people discovered', ppl.length > 0, ppl.join(', '));
    }
    await page.close();
  }
});


// 10. Signed updates: admins see it, the tablet doesn't; a failed check is reported
await block('10. Signed updates: admins see it, the tablet doesn\'t; a failed check is reported', async () => {
  {
    const { page, calls } = await open('?sun=up&update=v9.9.9');
    await lockDoor(page); // an unlocked door is a notice too, and the strip folds extra notices into "+N more"
    const chip = panel(page).locator('.chip', { hasText: 'Update v9.9.9 ready' });
    check('admin sees update ready', await chip.isVisible());
    await hold(page, chip.locator('hold-button button'), 1500);
    await settled(page);
    check('update calls shell_command with the version', calls.some((c) => c.includes('shell_command family_dash_update') && c.includes('v9.9.9')), calls.at(-1));
    check('failed signature is shown', await panel(page).locator('.chip', { hasText: 'Signature check FAILED' }).isVisible());
    await page.close();
    const kid = await open('?sun=up&update=v9.9.9&user=kiosk');
    check('kiosk sees no update', !(await panel(kid.page).locator('.chip', { hasText: 'Update' }).count()));
    await kid.page.close();
    const old = await open('?sun=up&update=v0.0.1');
    check('older release not offered', !(await panel(old.page).locator('.chip', { hasText: 'Update' }).count()));
    await old.page.close();
  }
});


// 11. The real wall tablet: 1920×1080 at 175% is about 1097×617
await block('11. The real wall tablet: 1920×1080 at 175% is about 1097×617', async () => {
  {
    const vp = { width: 1097, height: 617 };
    const fits = (page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
    for (const qs of ['?now=2026-12-11T07:42:00Z&sun=up&sample=1', '?now=2026-12-11T19:55:00Z&sun=down']) {
      const { page } = await open(qs, vp);
      check(`1097×617: Now fits without scrolling (${qs.includes('sample') ? 'busy' : 'live'})`, await fits(page));
      await page.close();
    }
    const { page } = await open('?sun=down&sidebar=hidden&user=kiosk&view=climate', vp);
    const banner = await panel(page).locator('.grown').boundingBox();
    check('1097×617: PIN button on screen', !!banner && banner.y + banner.height <= 617);
    await page.close();
    // Worst case: adult mode on the kiosk shows 6 views + Settings + Dim + Sleep + Exit
    const worst = await open('?sun=down&sidebar=hidden&user=kiosk&view=climate&adult=1', vp);
    const wr = panel(worst.page).locator('nav.rail');
    const railFits = await wr.evaluate((n) => n.scrollHeight <= n.clientHeight + 1);
    const items = await wr.locator(':scope > button, :scope > hold-button').count();
    const minH = Math.min(...(await wr.locator(':scope > button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))));
    check('1097×617: rail fits in adult mode (Settings, Dim, Sleep, Exit), taps ≥ 56px', railFits && items >= 9 && minH >= 55.5
      && await wr.locator('button.exit').isVisible() && await wr.locator('button.sleep').isVisible(), `${items} items, min ${minH}`);
    await worst.page.close();
    const night = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk', vp);
    const nb = await panel(night.page).locator('.night .nsub').boundingBox();
    check('1097×617: night clock fits', !!nb && nb.y + nb.height <= 617);
    await night.page.close();
  }
});


// 12. Exit to Home Assistant: only where HA hides its sidebar. Kid-safe tablet: only in adult mode, a plain tap.
//     Other logins: a 4 s hold.
await block('12. Exit to Home Assistant: only where HA hides its sidebar. Kid-safe tablet: only in adult mode, a plain tap.', async () => {
  {
    const logs = [];
    const { page } = await open('?sun=up&sidebar=hidden', { width: 1097, height: 617 });
    page.on('console', (m) => { if (m.text().startsWith('[mock] hass-toggle-menu')) logs.push(m.text()); });
    const exit = panel(page).locator('hold-button.exit button');
    check('Exit sits at the bottom left', (await exit.boundingBox()).y > 617 - 80);
    await hold(page, exit, 1500);
    check('Exit (other logins): short hold does nothing', logs.length === 0, logs.join(' | '));
    await hold(page, exit, 4400);
    check('Exit (other logins): 4 s hold opens HA sidebar', logs.some((l) => l.includes('{"open":true}')), logs.join(' | '));
    check('Other logins: no Sleep button', !(await panel(page).locator('nav.rail button.sleep').count()));
    await page.close();
    const k = await open('?sun=up&sidebar=hidden&user=kiosk', { width: 1097, height: 617 });
    const klogs = [];
    k.page.on('console', (m) => { if (m.text().startsWith('[mock] hass-toggle-menu')) klogs.push(m.text()); });
    const kp = panel(k.page);
    check('Kid-safe: no Exit', !(await kp.locator('nav.rail .exit').count()));
    await grownUp(k.page);
    check('Adult mode: Exit shows, a plain button', await kp.locator('nav.rail button.exit').count() === 1 && !(await kp.locator('nav.rail hold-button.exit').count()));
    await kp.locator('nav.rail button.exit').click(); await settled(k.page);
    check('Adult mode: a tap on Exit opens HA sidebar', klogs.some((l) => l.includes('{"open":true}')), klogs.join(' | '));
    await kp.locator('.adultbar .abtn.lock').click(); await settled(k.page);
    check('Exit hides again after Lock', !(await kp.locator('nav.rail .exit').count()));
    await grownUp(k.page);
    await k.page.evaluate(() => { window.__DASH_ADULT_MS__ = 1; }); await advance(k.page, 5600); // page time: the 5 s idle tick ends adult mode
    check('Exit hides again when adult mode times out', !(await kp.locator('nav.rail .exit').count()));
    await k.page.close();
    const docked = await open('?sun=up&user=kiosk&adult=1', { width: 1097, height: 617 });
    check('Exit hidden when HA shows its sidebar', !(await panel(docked.page).locator('nav.rail .exit').count()));
    await docked.page.close();
    const phone = await open('?sun=up&sidebar=hidden&user=kiosk&adult=1', { width: 390, height: 844 });
    check('Phone: no Exit or Sleep, keeps the menu button', !(await panel(phone.page).locator('nav.rail .exit').count()) && !(await panel(phone.page).locator('nav.rail .sleep').count()) && await panel(phone.page).locator('button.menu').isVisible());
    await phone.page.close();
  }
});


// 12b. Sleep (kid-safe tablet): Night clock at night or with art off, art by day; first tap only wakes
await block('12b. Sleep (kid-safe tablet): Night clock at night or with art off, art by day; first tap only wakes', async () => {
  {
    const vp = { width: 1097, height: 617 };
    const night = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk&adult=1', vp);
    const np = panel(night.page);
    await night.page.mouse.click(600, 300); await settled(night.page); // a frozen clock starts idle: wake first
    await night.page.evaluate(() => window.dash.adult()); await settled(night.page);
    check('Sleep: awake and in adult mode before the tap', await np.locator('.night').count() === 0 && await np.locator('.adultbar').count() === 1);
    await np.locator('nav.rail button.sleep').click(); await settled(night.page);
    check('Sleep at night → Night clock, adult mode ended', await np.locator('.night').count() === 1 && await np.locator('.adultbar').count() === 0);
    await night.page.mouse.click(600, 300); await settled(night.page);
    check('Sleep: the first tap only wakes', await np.locator('.night').count() === 0 && await np.locator('dash-modal').count() === 0);
    const nightCalls = [];
    night.page.on('console', (m) => { if (m.text().startsWith('[mock] callService')) nightCalls.push(m.text()); });
    const nightLight = await firstLight(np.locator('.lights-grid'));
    check('Sleep: a light is on offer after waking', nightLight !== null);
    await nightLight.click(); await settled(night.page);
    check('After waking, the next tap works (not swallowed)', nightCalls.some((c) => c.includes('light turn_')), nightCalls.join(' | '));
    await night.page.close();
    const day = await open('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk', vp);
    const dp = panel(day.page);
    await dp.locator('nav.rail button.sleep').click(); await settled(day.page);
    check('Sleep by day, art off → Night clock', await dp.locator('.night').count() === 1 && await dp.locator('.artmode').count() === 0);
    await day.page.mouse.click(600, 300); await settled(day.page);
    await dp.locator('header.top button.person').first().click(); await settled(day.page);
    const hadSheet = await dp.locator('dash-modal').count() === 1;
    await day.page.evaluate(() => window.dash.el.sleep()); await settled(day.page);
    check('Sleep closes an open sheet', hadSheet && await dp.locator('dash-modal').count() === 0 && await dp.locator('.night').count() === 1);
    await day.page.close();
    const art = await open('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1', vp);
    const ap = panel(art.page);
    await art.page.mouse.click(600, 500); await settled(art.page); // wake from art first
    check('Sleep: awake before the tap', await ap.locator('.artmode').count() === 0);
    await ap.locator('nav.rail button.sleep').click(); await settled(art.page);
    check('Sleep by day, art on → art', await ap.locator('.artmode').count() === 1 && await ap.locator('.night').count() === 0);
    await art.page.close();
  }
});


// 13. Air quality and media groups
await block('13. Air quality and media groups', async () => {
  {
    const { page } = await open('?sun=up&view=rooms&air=1');
    // The harness puts the sample sensors in the first area that has a light; show the floor tab that holds it
    const em = panel(page).locator('section.room em.aq');
    for (let i = 0; i < (await panel(page).getByRole('tab').count()) && !(await em.count()); i++) {
      await panel(page).getByRole('tab').nth(i).click();
      await settled(page);
    }
    check('Air quality shows on the room card', (await em.count()) === 2, String(await em.count()));
    check('VOC over 220 ppb says High', (await em.nth(1).textContent()).includes('High'));
    await page.close();
    const m = await open('?sun=up&view=media');
    const heads = await panel(m.page).locator('h2').allTextContents();
    check('Media split into screens, speakers, groups', ['Screens', 'Speakers', 'Speaker groups'].every((h) => heads.includes(h)), heads.join(', '));
    await m.page.close();
  }
});


// 14. Gestures on light tiles: slide dims, a still press opens details, a vertical move does nothing
await block('14. Gestures on light tiles: slide dims, a still press opens details, a vertical move does nothing', async () => {
  for (const vp of [{ width: 1280, height: 800 }, { width: 1097, height: 617 }]) {
    const tag = `${vp.width}`;
    const { page, calls } = await open('?sun=up', vp);
    const p = panel(page);
    const lamp = firstDimmer(p.locator('.lights-grid'));
    const b = await lamp.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(b.x + b.width / 2 - i * 10, b.y + b.height / 2); await settled(page); }
    await page.mouse.up();
    await settled(page);
    check(`${tag}: slide dims (brightness_pct)`, calls.some((c) => c.includes('light turn_on') && c.includes('brightness_pct')), calls.at(-1));
    check(`${tag}: slide does not also toggle`, !calls.some((c) => c.includes('light turn_off')), calls.join(' | '));
    calls.length = 0;
    const cab = await firstLight(p.locator('.lights-grid'));
    check(`${tag}: a light is on offer for the press checks`, cab !== null);
    await hold(page, cab, 650);
    check(`${tag}: 0.6 s press opens details`, await p.locator('dash-modal').count() === 1);
    check(`${tag}: long press does not toggle`, calls.length === 0, calls.join(' | '));
    await page.keyboard.press('Escape');
    await settled(page);
    check(`${tag}: Esc closes the sheet`, await p.locator('dash-modal').count() === 0);
    const c2 = await cab.boundingBox();
    await page.mouse.move(c2.x + c2.width / 2, c2.y + c2.height / 2);
    await page.mouse.down();
    await page.mouse.move(c2.x + c2.width / 2, c2.y + c2.height / 2 + 30, { steps: 4 });
    await settled(page);
    await page.mouse.up();
    await settled(page);
    check(`${tag}: vertical move fires nothing`, calls.length === 0 && await p.locator('dash-modal').count() === 0, calls.join(' | '));
    await page.close();
  }
});


// 15. Detail sheets
await block('15. Detail sheets', async () => {
  {
    const { page } = await open('?sun=up&sample=1');
    await lockDoor(page); // an unlocked door is a notice too, and the strip folds extra notices into "+N more"
    const p = panel(page);
    const chip = p.locator('button.chip', { hasText: 'batteries low' });
    await chip.click();
    await settled(page);
    check('Batteries sheet lists the low ones', await p.locator('dash-modal .brow.low').count() >= 2);
    await page.keyboard.press('Escape');
    await settled(page);
    check('Focus returns to the chip', await until(async () => await chip.evaluate((el) => el.getRootNode().activeElement === el)));
    await p.locator('section.card.fc').click();
    await settled(page);
    check('Forecast sheet: 24 hours and the week', await p.locator('dash-modal .hours24 > div').count() >= 12 && await p.locator('dash-modal .drow').count() >= 3);
    await page.mouse.click(5, 5); // the backdrop
    await settled(page);
    check('Backdrop closes the sheet', await p.locator('dash-modal').count() === 0);
    await p.locator('button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    check('Event sheet shows the description', (await p.locator('dash-modal').textContent()).includes('Bring goggles'));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security');
    const p = panel(page);
    await p.locator('button.cam').first().click();
    await settled(page);
    check('Camera sheet opens (live, or a snapshot with a note)', await p.locator('dash-modal .camsheet').count() === 1);
    await p.getByRole('button', { name: 'Close' }).click();
    await settled(page);
    check('Close button closes the sheet', await p.locator('dash-modal').count() === 0);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=rooms', { width: 1097, height: 617 });
    const p = panel(page);
    await p.getByRole('tab').nth(1).click(); // the second floor, whatever it is called
    const heights = await p.locator('section.room').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))]);
    check('Room cards are all one size', heights.length === 1, heights.join(','));
    const card = p.locator('section.room').filter({ has: page.locator('button.tile') }).first();
    const onCard = await card.locator('button.tile, .tile.off-line').count();
    await card.locator('button.rhead').click();
    await settled(page);
    const inSheet = await p.locator('dash-modal .tile').count();
    check('Room header opens the room sheet with every control', inSheet >= onCard && inSheet > 0, `${onCard} → ${inSheet}`);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=rooms&busy=1', { width: 1097, height: 617 });
    const p = panel(page);
    // The harness adds the extra lights to the first area that has a light; find its floor tab
    const more = p.locator('section.room button.rmore');
    for (let i = 0; i < (await p.getByRole('tab').count()) && !(await more.count()); i++) {
      await p.getByRole('tab').nth(i).click();
      await settled(page);
    }
    await more.first().click();
    await settled(page);
    check('"+N more" opens every control in the room', await p.locator('dash-modal button.tile').count() >= 6);
    await page.close();
  }
});


// 16. Heating modes: locked for kids, a grown-up can switch
await block('16. Heating modes: locked for kids, a grown-up can switch', async () => {
  {
    const { page, calls } = await open('?sun=down&view=climate&user=kiosk');
    const p = panel(page);
    const cc = p.locator('section.cc').first(); // the first thermostat, whatever it is called
    const off = cc.getByRole('radio', { name: 'Off' });
    check('kid-safe: modes locked', await off.isDisabled());
    await grownUp(page);
    await off.click();
    await settled(page);
    check('grown-up: Off sends set_hvac_mode', calls.some((c) => c.includes('set_hvac_mode') && c.includes('off')), calls.at(-1));
    check('Off hides the target', !(await cc.getByRole('button', { name: /^Raise / }).count()));
    await page.close();
  }
});


// 17. A newer install on the server: the idle screen reloads itself, once
await block('17. A newer install on the server: the idle screen reloads itself, once', async () => {
  {
    const logs = [];
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('console', (m) => { if (m.text().startsWith('[mock] reload')) logs.push(m.text()); });
    await page.goto(base + '?sun=up&served=v9.9.9', { waitUntil: 'networkidle' });
    await advance(page, 11_500); // page time: the idle screen checks for a newer install
    check('Idle screen reloads to the newer install', logs.length === 1 && logs[0].includes('v9.9.9'), logs.join(' | '));
    await page.close();
  }
});


// 18. Calendar view: ranges, month grid, filters (remembered)
await block('18. Calendar view: ranges, month grid, filters (remembered)', async () => {
  {
    const { page } = await open('?sun=up&sample=1&now=2026-12-11T07:42:00Z');
    const p = panel(page);
    await p.locator('button.hdlink').click();
    await settled(page);
    check('Now → Today opens the Calendar view', await p.locator('h1', { hasText: 'Calendar' }).count() === 1);
    await p.getByRole('tab', { name: 'Today', exact: true }).click();
    await settled(page);
    const today = await p.locator('.calbody button.ev').allTextContents();
    check('Today range: only today', today.length === 5 && !today.some((t) => t.includes('Dentist')), String(today.length)); // 4 sample events and the chore
    await p.getByRole('tab', { name: 'Month' }).click();
    await settled(page);
    check('Month grid: whole weeks', await p.locator('.mday').count() === 35);
    await p.locator('.mday[aria-label^="Sun, Dec 13"]').click();
    await settled(page);
    check('Tapping a day lists it', (await p.locator('.monthwrap .calbody').textContent()).includes('Birthday party'));
    await p.getByRole('tab', { name: 'Week' }).click();
    await settled(page);
    await p.locator('.cchip', { hasText: 'Family' }).click();
    await settled(page);
    const fam = await p.locator('.calbody').textContent();
    check('Filter: only Family shows', fam.includes('Swim lessons') && !fam.includes('Compost'), '');
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(() => { window.dash.el.view = 'calendar'; });
    await settled(page);
    const again = await p.locator('.cchip[aria-pressed="true"]').allTextContents();
    check('Filters are remembered', again.length === 1 && again[0].includes('Family'), again.join(','));
    await page.evaluate(() => localStorage.removeItem('family-dash-calendar'));
    await page.close();
  }
});


// 19. Add and delete events (grown-ups only)
await block('19. Add and delete events (grown-ups only)', async () => {
  {
    const ws = [];
    const { page, calls } = await open('?sun=up&sample=1&view=calendar');
    page.on('console', (m) => { if (m.text().startsWith('[mock] callWS')) ws.push(m.text()); });
    const p = panel(page);
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    await p.locator('dash-modal button.save').click();
    await settled(page);
    check('Add: a name is required', (await p.locator('.ferr').textContent()).includes('name'));
    await p.locator('dash-modal input[type="text"]').first().fill('Test picnic');
    await p.locator('dash-modal input[type="time"]').first().fill('10:00');
    await p.locator('dash-modal input[type="time"]').nth(1).fill('11:30');
    await p.locator('dash-modal button.save').click();
    await settled(page);
    check('Add calls calendar.create_event', calls.some((c) => c.includes('create_event') && c.includes('Test picnic') && c.includes('10:00:00')), calls.at(-1));
    check('New event shows on the calendar', await until(async () => (await p.locator('.calbody').textContent()).includes('Test picnic')));
    await p.locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    await hold(page, p.locator('dash-modal hold-button.del button'), 500);
    check('Delete: a short hold does nothing', ws.length === 0);
    await hold(page, p.locator('dash-modal hold-button.del button'), 1600);
    await settled(page);
    check('Delete calls calendar/event/delete with the uid', await until(async () => ws.some((w) => w.includes('calendar/event/delete') && w.includes('sample-swim'))), ws.join(' | '));
    check('Deleted event is gone', await until(async () => !(await p.locator('.calbody').textContent()).includes('Swim lessons')));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&sample=1&view=calendar&user=kiosk');
    const p = panel(page);
    check('kid-safe: no Add event', !(await p.getByRole('button', { name: 'Add event' }).count()));
    await p.locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    check('kid-safe: no Delete', !(await p.locator('dash-modal hold-button.del').count()));
    await page.keyboard.press('Escape');
    await grownUp(page);
    check('grown-up: Add event appears', await p.getByRole('button', { name: 'Add event' }).count() === 1);
    await page.close();
  }
});


// 20. Version, quietly, bottom right
await block('20. Version, quietly, bottom right', async () => {
  {
    const { page } = await open('?sun=up');
    const v = panel(page).locator('.ver');
    const b = await v.boundingBox();
    check('Version shows bottom right', /^v\d+\.\d+\.\d+/.test(await v.textContent()) && b.x > 1100 && b.y > 760, await v.textContent());
    await page.close();
  }
});


// 21. Long-press: no browser menu on the dashboard; text fields keep theirs
await block('21. Long-press: no browser menu on the dashboard; text fields keep theirs', async () => {
  {
    const { page } = await open('?sun=up&sample=1&view=calendar');
    const p = panel(page);
    const menu = (loc) => loc.first().evaluate((el) => {
      const e = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    });
    const blocked = [];
    for (const sel of ['.calbody button.ev', '.rail button', 'main', '.page-h h1']) blocked.push([sel, await menu(p.locator(sel))]);
    await page.evaluate(() => { window.dash.el.view = 'now'; });
    await settled(page);
    for (const sel of ['button.tile.light', '.card', '.strip, .chip']) if (await p.locator(sel).count()) blocked.push([sel, await menu(p.locator(sel))]);
    await page.evaluate(() => { window.dash.el.view = 'security'; });
    await settled(page);
    if (await p.locator('.cam').count()) blocked.push(['.cam', await menu(p.locator('.cam'))]);
    check('Long-press: no menu on tiles, cards, cameras, rail', blocked.every(([, b]) => b), blocked.filter(([, b]) => !b).map(([s]) => s).join(','));
    await page.evaluate(() => { window.dash.el.view = 'calendar'; });
    await settled(page);
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    const input = p.locator('dash-modal input[type="text"]').first();
    check('Long-press: text fields keep their menu', !(await menu(input)));
    check('Text fields stay selectable', (await input.evaluate((el) => getComputedStyle(el).userSelect)) === 'text');
    await page.close();
  }
});


// 22. Adult PINs on the kid-safe tablet (the harness's test PIN; never logged)
const PIN = '2580', NEW_PIN = '1357';
async function pinPage(qs, viewport) {
  const o = await open(qs, viewport);
  const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
  o.page.on('console', (m) => logs.push(m.text()));
  return o;
}
const p0 = (page) => panel(page);
async function openPad(page, which = 0) {
  await p0(page).locator('.grown .gbtn').first().click();
  await settled(page);
  if (await p0(page).locator('dash-modal .adult').count()) { await p0(page).locator('dash-modal .adult').nth(which).click(); await settled(page); }
}
async function type(page, digits) { await typePad(page, digits); }
await block('22. Adult PINs on the kid-safe tablet (the harness\'s test PIN; never logged)', async () => {
  {
    const { page } = await pinPage('?sun=up&view=climate&user=kiosk&pins=1');
    const p = p0(page);
    const plus = p.getByRole('button', { name: /^Raise / }).first();
    check('PIN: kid-safe shows a PIN button', await p.locator('.grown .gbtn').count() === 1);
    await openPad(page);
    check('PIN: the pad opens', await padKeys(p) === 11);
    await type(page, '1111');
    check('PIN: a wrong PIN says so', (await p.locator('dash-modal .msg').textContent()).includes('Wrong'));
    for (let i = 0; i < 4; i++) await type(page, '1111');
    check('PIN: 5 wrong tries pause the pad', /Try again in \d+ s/.test(await p.locator('dash-modal .msg').textContent()) && await p.locator('dash-modal .key').first().isDisabled());
    check('PIN: still kid-safe', await plus.isDisabled());
    await page.reload({ waitUntil: 'networkidle' });
    await ready(page);
    await openPad(page);
    check('PIN: the pause survives a reload', /Try again in/.test(await p.locator('dash-modal .msg').textContent()));
    await page.keyboard.press('Escape');
    await settled(page);
    await grownUp(page);
    check('PIN: adult mode (another adult) unlocks while the pad is paused', await plus.isEnabled());
    check('Adult bar on Climate too; the PIN row hides', await p.locator('.adultbar').count() === 1 && !(await p.locator('.grown').count()) && /^Adult mode · \S+/.test((await p.locator('.adultbar b').textContent()).trim()));
    await p.locator('.adultbar .abtn', { hasText: 'PINs' }).click();
    await settled(page);
    await p.locator('dash-modal .gbtn', { hasText: 'Reset tries' }).click();
    await settled(page);
    check('PIN: an adult can reset the tries', !(await p.locator('dash-modal .gbtn', { hasText: 'Reset tries' }).count()));
    await page.keyboard.press('Escape');
    await p.locator('.adultbar .abtn.lock').click();
    await settled(page);
    check('PIN: Lock relocks', await plus.isDisabled());
    await openPad(page);
    await type(page, PIN);
    check('PIN: the right PIN unlocks, no hold', await plus.isEnabled() && !(await p.locator('dash-modal').count()));
    check('PIN: the amber bar names the adult', /Adult mode · \S+/.test(await p.locator('.adultbar').textContent()));
    // An adult clears another adult's PIN
    await p.locator('.adultbar .abtn', { hasText: 'PINs' }).click();
    await settled(page);
    const before = await p.locator('dash-modal .pins li', { hasText: /PIN set/ }).count();
    await p.locator('dash-modal .pins li', { hasText: /PIN set/ }).first().locator('.gbtn', { hasText: 'Clear' }).click();
    await settled(page);
    const after = await p.locator('dash-modal .pins li', { hasText: /PIN set/ }).count();
    check('PIN: an adult can clear a PIN', before === 1 && after === 0, `${before} → ${after} ${await p.locator('dash-modal .msg').textContent()} ${await p.locator('dash-modal').count()}`);
    await page.close();
  }
  {
    // First-time set: only inside an admin's setup window (no hold); then enter + confirm unlocks
    const { page } = await pinPage('?sun=up&view=climate&user=kiosk', { width: 1097, height: 617 });
    const p = p0(page);
    const plus = p.getByRole('button', { name: /^Raise / }).first();
    check('L: no hold buttons on the kid-safe pages', !(await p.locator('.grown hold-button').count()));
    await p.locator('.grown .gbtn').first().click(); await settled(page);
    check('PIN: first run says an admin can allow setup', /No PINs yet\. An admin can allow PIN setup/.test(await p.locator('dash-modal').textContent()) && !(await p.locator('dash-modal hold-button').count()));
    await page.keyboard.press('Escape'); await settled(page);
    await openPad(page);
    check('PIN: no PIN and no setup window → no pad, no hold', !(await p.locator('dash-modal .key').count()) && !(await p.locator('dash-modal hold-button').count())
      && /admin can allow PIN setup/.test(await p.locator('dash-modal').textContent()));
    await page.keyboard.press('Escape'); await settled(page);
    const nonce = (n) => `nonce-${n}-${Date.now()}`;
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now(), forMs: 600000 } }), nonce('a'));
    await settled(page);
    check('PIN: setup open shows an amber note with time left', /PIN setup open · \d+:\d\d left/.test(await p.locator('.grown .setupnote').textContent() ?? ''));
    await openPad(page);
    check('PIN: inside the window, straight to a new PIN (no hold)', (await p.locator('dash-modal .prompt').textContent()).startsWith('New PIN'));
    await type(page, NEW_PIN);
    await type(page, '9999');
    check('PIN: a mismatch starts again', (await p.locator('dash-modal .msg').textContent()).includes('match'));
    await type(page, NEW_PIN);
    await type(page, NEW_PIN);
    check('PIN: set + confirm unlocks', await plus.isEnabled());
    await p.locator('.adultbar .abtn.lock').click(); await settled(page);
    const noPins = () => page.evaluate(() => window.dash.el.savePins({ v: 1, pins: {}, lock: { fails: 0, until: 0 } }));
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now(), forMs: 0 } }), nonce('b'));
    await settled(page);
    await noPins();
    await openPad(page);
    check('PIN: after "Close PIN setup now", no new PINs', !(await p.locator('dash-modal .key').count()) && !(await p.locator('.grown .setupnote').count()));
    await page.keyboard.press('Escape'); await settled(page);
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now() - 20 * 60000, forMs: 600000 } }), nonce('c'));
    await settled(page);
    check('PIN: a stale setup record (over 15 min old) is ignored', !(await p.locator('.grown .setupnote').count()));
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now(), forMs: 600000 } }), nonce('d'));
    await settled(page);
    await page.evaluate(() => { const el = window.dash.el; el.setupWin = { ...el.setupWin, until: Date.now() - 1 }; }); // the 10 minutes pass
    await advance(page, 1300); // page time: the setup window's own tick sees it expire
    await openPad(page);
    check('PIN: not offered after the window expires', !(await p.locator('dash-modal .key').count()) && !(await p.locator('.grown .setupnote').count()));
    await page.keyboard.press('Escape'); await settled(page);
    // Reset: clears the PINs and the cool-down once
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now(), forMs: 600000 } }), nonce('e'));
    await settled(page);
    await openPad(page); await type(page, PIN); await type(page, PIN);
    await p.locator('.adultbar .abtn.lock').click(); await settled(page);
    await openPad(page);
    for (let i = 0; i < 5; i++) await type(page, '1111');
    await page.keyboard.press('Escape'); await settled(page);
    const resetRec = { ...JSON.parse(await page.evaluate(() => localStorage.getItem('mock-system-data')))['family-dash-pin-admin'], reset: { id: `reset-${Date.now()}`, at: Date.now() } };
    await page.evaluate((r) => window.dash.sysSet('family-dash-pin-admin', r), resetRec);
    await settled(page);
    const rec = await page.evaluate(() => window.dash.el.pins);
    check('PIN: an admin reset clears the PINs and the cool-down', Object.keys(rec.pins).length === 0 && rec.lock.fails === 0 && !!rec.resetSeen, JSON.stringify({ n: Object.keys(rec.pins).length, f: rec.lock.fails }));
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { ...JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-pin-admin'], setup: { nonce: nn, at: Date.now(), forMs: 600000 } }), nonce('f'));
    await settled(page);
    await openPad(page); await type(page, PIN); await type(page, PIN);
    await p.locator('.adultbar .abtn.lock').click(); await settled(page);
    await page.evaluate((r) => window.dash.sysSet('family-dash-pin-admin', r), { ...resetRec, setup: undefined }); // the same reset again
    await settled(page);
    check('PIN: the same reset does not clear again (one-shot)', Object.keys((await page.evaluate(() => window.dash.el.pins)).pins).length === 1);
    await page.close();
    const { page: pg2 } = await pinPage('?sun=up&view=climate&user=kiosk&pins=1', { width: 1097, height: 617 });
    await openPad(pg2);
    const fit = await p0(pg2).locator('dash-modal').evaluate((m) => {
      const b = m.shadowRoot.querySelector('.body');
      return { inner: b.scrollHeight <= b.clientHeight + 1 };
    });
    check('PIN: pad fits 1097×617, no inner scroll', fit.inner);
    await pg2.close();
  }
  {
    const { page } = await pinPage('?sun=up&view=climate&user=kiosk&pins=1&adultms=1500');
    const plus = p0(page).getByRole('button', { name: /^Raise / }).first();
    await openPad(page);
    await type(page, PIN);
    const was = await plus.isEnabled();
    await advance(page, 6500); // page time: the idle tick ends adult mode
    check('PIN: adult mode ends when idle', was && await plus.isDisabled());
    await page.close();
  }
  {
    const { page } = await pinPage('?sun=up&view=climate');
    check('PIN: an adult user sees no pad', !(await p0(page).locator('.grown').count()) && await p0(page).getByRole('button', { name: /^Raise / }).first().isEnabled());
    await page.close();
  }
  check('PIN: never in the console', !blockLogs().some((l) => l.includes(PIN) || l.includes(NEW_PIN)));
});


// 23. Appliances (synthetic: ?appliances=1)
await block('23. Appliances (synthetic: ?appliances=1)', async () => {
  {
    const { page, calls } = await open('?sun=up&appliances=1&view=rooms');
    const p = panel(page);
    const kitchen = p.locator('section.room', { hasText: 'Sample kitchen' });
    check('Appliance: tile in its room card', await kitchen.locator('button.tile.appl', { hasText: 'Dishwasher' }).count() === 1);
    check('Appliance: running shows time left', (await kitchen.locator('button.tile.appl.running').textContent()).includes('38 min'));
    await kitchen.locator('button.tile.appl', { hasText: 'Dishwasher' }).click();
    await settled(page);
    check('Appliance: tap opens its sheet', (await p.locator('dash-modal').getAttribute('label')) === 'Dishwasher');
    check('Appliance: sheet shows status and program', /Running · 38 min left/.test(await p.locator('dash-modal .astat').textContent()) && (await p.locator('dash-modal .facts').first().textContent()).includes('Eco 50'));
    await hold(page, p.locator('dash-modal hold-button button', { hasText: 'stop' }), 1500);
    check('Appliance: adult stop presses the stop button', calls.some((c) => c.includes('button press') && c.includes('sample_dw_stop')), calls.at(-1));
    await page.evaluate(() => window.dash.set({ 'sensor.sample_dw_operation_state': { state: 'ready' } }));
    await settled(page);
    await hold(page, p.locator('dash-modal hold-button button', { hasText: 'start' }), 1500);
    check('Appliance: adult start presses the start button', calls.some((c) => c.includes('button press') && c.includes('sample_dw_start')), calls.at(-1));
    await page.keyboard.press('Escape');
    const laundry = p.locator('section.room', { hasText: 'Sample laundry' });
    await laundry.locator('button.tile.appl', { hasText: 'Dryer' }).click();
    await settled(page);
    check('Appliance: remote start off explains, no start', (await p.locator('dash-modal').textContent()).includes('remote start') && !(await p.locator('dash-modal hold-button').count()));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&appliances=1&view=rooms&user=kiosk');
    const p = panel(page);
    await p.locator('section.room', { hasText: 'Sample kitchen' }).locator('button.tile.appl', { hasText: 'Dishwasher' }).click();
    await settled(page);
    check('Appliance: kid-safe, no start or stop', !(await p.locator('dash-modal hold-button').count()) && (await p.locator('dash-modal').textContent()).includes('need a grown-up'));
    await page.close();
  }
  for (const vp of [{ width: 1280, height: 800 }, { width: 1097, height: 617 }]) {
    const { page } = await open('?sun=up&appliances=1&sidebar=hidden&user=kiosk', vp);
    const p = panel(page);
    const chips = await p.locator('.strip > .chip').count();
    check(`Strip: 3 chips at most (${vp.width})`, chips <= 3, String(chips));
    if (vp.width === 1097) check('Now still fits 1097×617 with appliances', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await page.close();
  }
  {
    // Running and done appliances live in the Now card; the strip overflows here with alerts, the update and batteries.
    const { page } = await open('?sun=up&appliances=1&update=v9.9.9', { width: 1280, height: 800 });
    const p = panel(page);
    check('Strip: "+N more" on overflow', /\+\d+ more/.test(await p.locator('.strip .smore').textContent()));
    await p.locator('.strip .smore').click();
    await settled(page);
    const items = await p.locator('dash-modal .chip b').allTextContents();
    const at = (re) => items.findIndex((t) => re.test(t));
    check('Strip: fridge door alert shows', at(/^Fridge: door open/) >= 0, items.join(' | '));
    check('Strip: no running or done appliance chips (the Now card has them)', at(/^Washer done/) < 0 && at(/^Dishwasher/) < 0, items.join(' | '));
    check('Strip: alerts first, then the update', at(/^Fridge/) < at(/^Update/), items.join(' | '));
    await p.locator('dash-modal .chip', { hasText: 'Fridge: door open' }).click();
    await settled(page);
    check('Strip: a chip opens its appliance', (await p.locator('dash-modal').getAttribute('label')) === 'Fridge');
    await page.close();
  }
});


// 24. Calendar: notes, edit, last calendar
await block('24. Calendar: notes, edit, last calendar', async () => {
  {
    const ws = [];
    const { page, calls } = await open('?sun=up&sample=1&view=calendar&calfeat=7');
    page.on('console', (m) => { if (m.text().startsWith('[mock] callWS')) ws.push(m.text()); });
    const p = panel(page);
    await page.evaluate(() => localStorage.removeItem('family-dash-calendar'));
    await p.locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    check('Edit: shown for a grown-up on an editable calendar', await p.locator('dash-modal button.editbtn').count() === 1);
    await p.locator('dash-modal button.editbtn').click();
    await settled(page);
    const m = p.locator('dash-modal');
    check('Edit: form is prefilled', (await m.getAttribute('label')) === 'Edit event' && (await m.locator('input[type="text"]').first().inputValue()) === 'Swim lessons'
      && (await m.locator('textarea').inputValue()) === 'Bring goggles and a towel.' && (await m.locator('input[type="time"]').first().inputValue()) === '15:30');
    check('Edit: calendar is fixed (no chips)', !(await m.locator('.cchip').count()) && (await m.locator('.calfixed').count()) === 1);
    const ta = m.locator('textarea');
    check('Notes: text field keeps its long-press menu', !(await ta.evaluate((el) => { const e = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; })));
    await m.locator('input[type="text"]').first().fill('Swim lessons (pool B)');
    await m.locator('input[type="time"]').first().fill('16:00');
    await m.locator('input[type="time"]').nth(1).fill('17:00');
    await ta.fill('Bring goggles.');
    await m.locator('button.save').click();
    await until(() => ws.some((w) => w.includes('calendar/event/update')));
    const up = ws.find((w) => w.includes('calendar/event/update')) ?? '';
    check('Edit: sends calendar/event/update with the uid', up.includes('"uid":"sample-swim"') && up.includes('pool B') && up.includes('Bring goggles.'), up.slice(0, 200));
    check('Edit: times carry the UTC offset', /"dtstart":"\d{4}-\d{2}-\d{2}T16:00:00[+-]\d{2}:\d{2}"/.test(up), up.slice(0, 200));
    check('Edit: never rrule or recurrence_range', !up.includes('rrule') && !up.includes('recurrence_range'));
    check('Edit: reopens the event, updated', (await p.locator('dash-modal').getAttribute('label'))?.includes('pool B') && (await p.locator('dash-modal').textContent()).includes('4:00 pm'), await p.locator('dash-modal').getAttribute('label'));
    await page.keyboard.press('Escape');
    check('Edit: calendar shows the change', (await p.locator('.calbody').textContent()).includes('pool B'));
  
    // Notes on a new event, and the last calendar is remembered
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    const chips = await m.locator('.cchip').allTextContents();
    await m.locator('.cchip').nth(1).click();
    const picked = (await m.locator('.cchip[aria-pressed="true"]').textContent()).trim();
    await m.locator('input[type="text"]').first().fill('Noted picnic');
    await m.locator('textarea').fill('Bring the red blanket');
    const foot = await m.locator('button.save').boundingBox();
    await m.locator('button.save').click();
    await settled(page);
    check('Notes: reach create_event as description', calls.some((c) => c.includes('create_event') && c.includes('Bring the red blanket')), calls.at(-1));
    await p.locator('.calbody button.ev', { hasText: 'Noted picnic' }).first().click();
    await settled(page);
    check('Notes: show on the event', (await p.locator('dash-modal .edesc').textContent()).includes('red blanket'));
    await page.keyboard.press('Escape');
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(() => { window.dash.el.view = 'calendar'; });
    await settled(page);
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    check('Last calendar: the next form starts there', (await p.locator('dash-modal .cchip[aria-pressed="true"]').textContent()).trim() === picked && picked !== chips[0].trim(), picked);
    await page.close();
  }
  {
    // Save stays reachable at 1097×617
    const { page } = await open('?sun=up&sample=1&view=calendar&calfeat=7', { width: 1097, height: 617 });
    const p = panel(page);
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    const b = await p.locator('dash-modal button.save').boundingBox();
    check('Add form: Save visible at 1097×617', b && b.y + b.height <= 617, JSON.stringify(b));
    await page.close();
  }
  {
    // Last calendar no longer writable → first writable
    const { page } = await open('?sun=up&sample=1&view=calendar&calfeat=0');
    const p = panel(page);
    await page.evaluate(() => localStorage.setItem('family-dash-calendar', JSON.stringify({ last: 'calendar.family_example' })));
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    const chipsN = await p.locator('dash-modal .cchip').count();
    const on = chipsN ? (await p.locator('dash-modal .cchip[aria-pressed="true"]').textContent()).trim() : 'single';
    check('Last calendar: falls back when it can’t take events', !on.includes('Family'), on);
    await page.evaluate(() => localStorage.removeItem('family-dash-calendar'));
    await page.close();
  }
  {
    // Feature 2 (delete) but not 4 (edit): no Edit; kid-safe: no Edit
    const { page } = await open('?sun=up&sample=1&view=calendar&calfeat=3');
    const p = panel(page);
    await p.locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(page);
    check('Edit: hidden when the calendar can delete but not edit', !(await p.locator('dash-modal button.editbtn').count()) && (await p.locator('dash-modal hold-button.del').count()) === 1);
    await page.close();
    const k = await open('?sun=up&sample=1&view=calendar&calfeat=7&user=kiosk');
    await panel(k.page).locator('.calbody button.ev', { hasText: 'Swim lessons' }).click();
    await settled(k.page);
    check('Edit: hidden on the kid-safe tablet', !(await panel(k.page).locator('dash-modal button.editbtn').count()));
    await k.page.close();
  }
});


// 25. Rain drops
await block('25. Rain drops', async () => {
  {
    const { page } = await open('?sun=up&rain=1');
    const p = panel(page);
    const card = await p.locator('section.card.fc .drops[role="img"]').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.querySelectorAll('svg').length]));
    check('Drops: the card shows filled drops with the amount spoken', card.length >= 4 && card.some(([l, n]) => l === 'Light rain, 0.8 mm' && n === 2), JSON.stringify(card));
    check('Drops: the card has no empty slots', !(await p.locator('section.card.fc .drops svg.off').count()));
    await p.locator('section.card.fc').click();
    await settled(page);
    const slots = await p.locator('dash-modal .hours24 .drops').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.querySelectorAll('svg.on').length, e.querySelectorAll('svg').length]));
    check('Drops: the sheet shows 5 slots, filled by band', slots.length >= 6 && slots.every(([, , n]) => n === 5) && slots.some(([l, on]) => /^Very heavy rain, 55 mm/.test(l) && on === 5), JSON.stringify(slots.slice(0, 8)));
    const days = await p.locator('dash-modal .drow .drops').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    check('Drops: daily totals use daily bands', days.includes('Heavy rain, 32.2 mm') && days.includes('Light rain, 7.1 mm'), days.join(' | '));
    check('Drops: no hard-coded "mm" text left in the week', !/\d mm/.test(await p.locator('dash-modal .days').innerText()));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&rain=1&rainunit=in');
    const p = panel(page);
    await p.locator('section.card.fc').click();
    await settled(page);
    const days = await p.locator('dash-modal .drow .drops').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    check('Drops: inches are read as inches', days.some((l) => / in$/.test(l)) && days.includes('Very heavy rain, 7.1 in'), days.join(' | '));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&rain=1', { width: 1097, height: 617 });
    check('Drops: Now still fits 1097×617', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await page.close();
  }
});


// 26. Live cameras
const camOpen = async (page) => { await panel(page).locator('button.cam').first().click(); await advance(page, 1500); await settled(page); }; // page time: the stream connects
const badge = (page) => panel(page).locator('dash-modal .cbadge').textContent();
const camState = (page) => page.evaluate(() => ({ ...window.__cam }));
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
await block('26. Live cameras', async () => {
  {
    const { page } = await open('?sun=up&view=security&cams=webrtc');
    const p = panel(page);
    await camOpen(page);
    let c = await camState(page);
    check('Camera: WebRTC plays, badge Live', (await badge(page)) === 'Live' && await p.locator('dash-modal video').evaluate((v) => !v.paused && v.readyState >= 2), await badge(page));
    check('Camera: early local candidates wait for the session', c.sent.length >= 1 && c.sent.every((s) => s === 'sess-1'), JSON.stringify(c));
    check('Camera: remote candidates added (object and string)', c.remote === 2, String(c.remote));
    check('Camera: video is muted', await p.locator('dash-modal video').evaluate((v) => v.muted));
    const box = await p.locator('dash-modal .camview').boundingBox();
    check('Camera: wide sheet fills the screen', box.width > 1280 * 0.9 && box.height > 800 * 0.85, JSON.stringify(box));
    await page.keyboard.press('Escape');
    await settled(page);
    c = await camState(page);
    check('Camera: close unsubscribes and closes the connection', c.subs === 0 && c.open === 0 && c.closed === 1, JSON.stringify(c));
    await camOpen(page);
    check('Camera: reopening works', (await badge(page)) === 'Live' && (await camState(page)).open === 1);
    await setHidden(page, true);
    await settled(page);
    c = await camState(page);
    check('Camera: hidden page stops the stream', c.subs === 0 && c.open === 0, JSON.stringify(c));
    await setHidden(page, false); await settled(page);
    await setHidden(page, true); await settled(page);
    await setHidden(page, false);
    await advance(page, 2600); // page time: a second stream, if one were going to open, has had its chance
    c = await camState(page);
    check('Camera: flicker → visible gives exactly 1 stream', c.open === 1 && c.subs === 1 && (await badge(page)) === 'Live', JSON.stringify(c));
    await page.evaluate(() => { window.dash.el.go('now'); });
    await settled(page);
    c = await camState(page);
    check('Camera: changing view ends the stream', c.open === 0 && c.subs === 0, JSON.stringify(c));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=hls');
    await camOpen(page); await advance(page, 2500); // page time: the stream connects
    check('Camera: native HLS plays, badge Live', (await badge(page)) === 'Live');
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=mjpeg');
    const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
    await page.route('**/api/camera_proxy_stream/**', (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', body: jpeg }));
    await camOpen(page);
    check('Camera: no video path → MJPEG, badge Live', (await badge(page)) === 'Live' && await panel(page).locator('dash-modal img[src*="camera_proxy_stream"]').count() === 1);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=mjpeg');
    await camOpen(page);
    check('Camera: MJPEG fails → snapshot, badge Snapshot', (await badge(page)) === 'Snapshot' && (await panel(page).locator('dash-modal .cnote').count()) === 1);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=snapshot');
    await camOpen(page);
    check('Camera: no token → snapshot', (await badge(page)) === 'Snapshot');
    await page.close();
  }
  {
    const { page } = await open('?sun=up&view=security&cams=webrtc&user=kiosk');
    await camOpen(page);
    check('Camera: kid-safe can watch live', (await badge(page)) === 'Live');
    await page.close();
  }
  {
    const { page } = await open('?view=security&cams=webrtc', { width: 390, height: 844 });
    await camOpen(page);
    let box;
    check('Camera: phone is full screen', await until(async () => { box = await panel(page).locator('dash-modal .camview').boundingBox(); return box && box.width >= 389 && box.height > 780; }), JSON.stringify(box));
    await page.close();
  }
});


// 27. #28 phone chip stays inside its card; #29 tap your name on Now
await block('27. #28 phone chip stays inside its card; #29 tap your name on Now', async () => {
  {
    const { page } = await open('?sun=up&batteries=long&user=kiosk', { width: 390, height: 844 });
    const r = await panel(page).locator('.strip .chip', { hasText: 'batter' }).first().evaluate((c) => {
      const box = c.getBoundingClientRect();
      const next = c.closest('.strip').nextElementSibling?.getBoundingClientRect();
      return { sh: c.scrollHeight, ch: c.clientHeight, bottom: box.bottom, nextTop: next?.top ?? 1e9 };
    });
    check('#28 phone: the chip holds its detail', r.sh <= r.ch + 1, JSON.stringify(r));
    check('#28 phone: no overlap with the next card', r.bottom <= r.nextTop, JSON.stringify(r));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&user=kiosk&pins=1&nologin=1');
    const p = panel(page);
    check('Every name on Now is a button', await p.locator('header.top button.person').count() === await p.locator('header.top .person').count());
    await p.locator('header.top button.person').nth(1).click();
    await settled(page);
    check('A name without a login: says so, offers the adults (no hold)', (await p.locator('dash-modal .pinhint').textContent()).includes('no Home Assistant login')
      && await p.locator('dash-modal .adult').count() >= 1 && await p.locator('dash-modal hold-button').count() === 0);
    { const nowNames = (await p.locator('header.top .person span').allTextContents()).map((t) => t.trim());
      const padName = (await p.locator('dash-modal .adult').first().textContent()).trim();
      check('The pad uses the name Now shows', nowNames.some((n) => n && padName.includes(n))); }
    await page.keyboard.press('Escape');
    await settled(page);
    check('Kid-safe is quiet: no banner, no "Kid-safe" label on Now', !(await p.locator('.adultbar').count()) && !(await p.locator('main').innerText()).includes('Kid-safe'));
    await p.locator('header.top button.person').first().click();
    await settled(page);
    check('#29: tapping your name opens your PIN pad', await padKeys(p) === 11 && !(await p.locator('dash-modal .adult').count()));
    for (const d of PIN) await p.locator(`dash-modal .key[aria-label="${d}"]`).click();
    await settled(page);
    const bar = await p.locator('.adultbar').boundingBox();
    check('#29: right PIN → amber Adult mode bar at the top', /Adult mode · \S+/.test(await p.locator('.adultbar').textContent()) && bar && bar.y < 10 && !(await p.locator('dash-modal').count()), JSON.stringify(bar));
    check('Adult bar is amber', await p.locator('.adultbar').evaluate((el) => getComputedStyle(el).backgroundColor) === 'rgb(233, 162, 31)');
    await page.evaluate(() => { window.dash.el.go('climate'); });
    await settled(page);
    check('#29: a climate stepper unlocks', await p.getByRole('button', { name: /^Raise / }).first().isEnabled());
    await page.evaluate(() => { window.dash.el.go('now'); });
    await settled(page);
    await p.locator('.adultbar .abtn.lock').click();
    await settled(page);
    check('#29: Lock on Now relocks, bar gone', !(await p.locator('.adultbar').count()) && await p.locator('header.top button.person').count() >= 1);
    await page.close();
  }
  for (const qs of ['?sun=up&user=kiosk&sidebar=hidden', '?sun=up&user=kiosk&sidebar=hidden&adultms=600000&pins=1']) {
    const { page } = await open(qs, { width: 1097, height: 617 });
    const p = panel(page);
    if (qs.includes('pins=1')) {
      await p.locator('header.top button.person').first().click();
      await settled(page);
      for (const d of PIN) await p.locator(`dash-modal .key[aria-label="${d}"]`).click();
      await settled(page);
    }
    const state = (await p.locator('.adultbar').count()) ? 'adult' : 'kid-safe';
    check(`Now fits 1097×617 (${state})`, await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&user=kiosk&noadults=1');
    const p = panel(page);
    await p.locator('header.top button.person').first().click();
    await settled(page);
    check('No adults: tapping a name explains', (await p.locator('dash-modal .pinhint').textContent()).includes('adults'));
    await page.keyboard.press('Escape');
    await settled(page);
    await page.evaluate(() => { window.dash.el.go('climate'); });
    await settled(page);
    await p.locator('.grown .gbtn').click();
    await settled(page);
    check('#29: no adults → the pad explains', (await p.locator('dash-modal .pinhint').textContent()).includes('adults') && await p.locator('dash-modal hold-button').count() === 0);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&user=kiosk&pinsfail=1&view=climate');
    const p = panel(page);
    check('#29: PIN button still shows when PINs can’t load', await p.locator('.grown .gbtn').count() === 1);
    await p.locator('.grown .gbtn').click();
    await settled(page);
    check('#29: PINs unavailable → says so', (await p.locator('dash-modal .pinhint').textContent()).includes('unavailable') && await p.locator('dash-modal hold-button').count() === 0);
    await page.close();
  }
  {
    const { page } = await open('?sun=up');
    check('Non-kiosk users: no adult bar', !(await panel(page).locator('.adultbar').count()));
    await panel(page).locator('header.top button.person').first().click();
    await settled(page);
    check('Non-kiosk users: tapping a name says everything is unlocked', (await panel(page).locator('dash-modal .pinhint').textContent()).includes('already unlocked'));
    await page.close();
  }
});


// 28. Kid-safe matches the person linked to the login, not only the user name
await block('28. Kid-safe matches the person linked to the login, not only the user name', async () => {
  {
    const { page } = await open('?sun=up&user=tablet&view=climate');
    const p = panel(page);
    check('Kid-safe by linked person: the PIN button shows', await p.locator('.grown .gbtn').count() === 1 && await p.locator('.grown hold-button').count() === 0);
    check('Kid-safe by linked person: climate locked', await p.getByRole('button', { name: /^Raise / }).first().isDisabled());
    await page.close();
  }
});


// 29. Caching loader (deploy/loader.js against the built dist/, served with Range support)
await block('29. Caching loader (deploy/loader.js against the built dist/, served with Range support)', async () => {
  {
    const { createServer } = await import('node:http');
    const { readFileSync, existsSync } = await import('node:fs');
    if (!existsSync('dist/dash.js')) check('Loader: dist/ built', false, 'run npm run build first');
    else {
      const dash = readFileSync('dist/dash.js'), loader = readFileSync('deploy/loader.js');
      let mode = 'ok'; const seen = [];
      const srv = createServer((req, res) => {
        const url = new URL(req.url, 'http://x');
        if (url.pathname === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<script type="module" src="/loader.js"></script>'); return; }
        if (url.pathname === '/loader.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(loader); return; }
        if (url.pathname !== '/dash.js') { res.statusCode = 404; res.end(); return; }
        const range = req.headers.range;
        seen.push({ v: url.searchParams.get('v'), range: !!range });
        res.setHeader('Content-Type', 'text/javascript');
        if (range) {
          if (mode === 'fail') { res.statusCode = 500; res.end(); return; }
          if (mode === 'slow') { setTimeout(() => { res.statusCode = 206; res.end(dash.subarray(0, 256)); }, 3000); return; }
          res.statusCode = 206; res.setHeader('Content-Range', `bytes 0-255/${dash.length}`); res.end(dash.subarray(0, 256)); return;
        }
        res.setHeader('Cache-Control', 'max-age=31536000');
        res.end(dash);
      });
      await new Promise((r) => srv.listen(5179, '127.0.0.1', r));
      const want = /family-dash (v[^ ]+) \*\//.exec(dash.subarray(0, 120).toString())[1];
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const fullLoads = () => seen.filter((s) => !s.range).length;
      await page.goto('http://127.0.0.1:5179/'); await settled(page);
      check('Loader: imports dash.js?v=<installed version>', seen.some((s) => !s.range && s.v === want), JSON.stringify(seen));
      check('Loader: marks itself as the caching loader', (await page.evaluate(() => window.__FD_LOADER__)) === 2);
      const before = fullLoads();
      await page.reload(); await settled(page);
      check('Loader: second reload uses the browser cache (only the 256-byte check)', fullLoads() === before, JSON.stringify(seen.slice(-2)));
      mode = 'fail'; seen.length = 0;
      await page.reload(); await settled(page);
      check('Loader: Range fails → 10-minute stamp', seen.some((s) => !s.range && /^t\d+$/.test(s.v ?? '')), JSON.stringify(seen));
      mode = 'slow'; seen.length = 0;
      const t0 = Date.now();
      // The stamped copy is already in the browser cache from the step above, so look for the dashboard, not a request.
      await page.reload({ waitUntil: 'commit' });
      await page.waitForFunction(() => !!customElements.get('family-dash-panel'), null, { timeout: 2900 }).catch(() => {});
      const ms = Date.now() - t0;
      check('Loader: Range hangs → loads anyway after 2 s', (await page.evaluate(() => !!customElements.get('family-dash-panel'))) && ms >= 1900 && ms < 2900, `${ms} ms`);
      await ctx.close();
      srv.close();
    }
  }
  {
    const { page } = await open('?sun=up&oldloader=1');
    // On a busy day the hint may sit behind "+N more": open that first (the date isn't frozen here).
    const chip = panel(page).locator('.chip:not(.smore)', { hasText: 'Re-run the installer' });
    if (!(await chip.count()) && await panel(page).locator('.strip .smore').count()) { await panel(page).locator('.strip .smore').click(); await settled(page); }
    check('Old loader: admins see the reinstall hint', await chip.count() === 1);
    await chip.click(); await settled(page);
    check('Old loader: tap hides it', await chip.count() === 0);
    await page.keyboard.press('Escape'); await settled(page);
    await page.reload({ waitUntil: 'networkidle' }); await settled(page);
    check('Old loader: stays hidden after a reload', await page.evaluate(() => window.dash.el.stripItems().every((a) => !/Re-run the installer/.test(a.title + (a.detail ?? '')))));
    await page.close();
    const k = await open('?sun=up&oldloader=1&user=kiosk');
    check('Old loader: no hint for non-admins', await panel(k.page).locator('.chip', { hasText: 'Re-run the installer' }).count() === 0);
    await k.page.close();
  }
});


// 30. Now: appliances card, scenes and lights that fit, TV play/pause and turn on
await block('30. Now: appliances card, scenes and lights that fit, TV play/pause and turn on', async () => {
  {
    const vp = { width: 1097, height: 617 };
    const fits = (page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
    const colFits = (page) => page.evaluate(() => { const c = document.querySelector('family-dash-panel').shadowRoot.querySelector('.col.right'); return c.scrollHeight <= c.clientHeight + 1; });
    const { page, calls } = await open('?sun=up&appliances=1', vp);
    await lockDoor(page); // an unlocked door is a notice too, and the strip folds extra notices into "+N more"
    const p = panel(page);
    const card = p.locator('.card.appl-now');
    check('Appliances card on Now, above Next hours', await card.count() === 1
      && await page.evaluate(() => { const r = document.querySelector('family-dash-panel').shadowRoot.querySelector('.col.right'); return r.children[0].classList.contains('appl-now') && r.children[1].classList.contains('fc'); }));
    check('Appliances card: running is amber, like a light that is on (no ring)', await card.locator('.acell.running', { hasText: 'Dishwasher' }).count() === 1
      && (await card.locator('.acell.running').first().evaluate((e) => getComputedStyle(e).boxShadow)) === 'none');
    check('Appliances card: a problem is red with its alert icon', await card.locator('.acell.attention', { hasText: 'Door open' }).count() === 1);
    check('Appliances card: done says Done ✓', await card.locator('.acell.done', { hasText: 'Done' }).locator('svg').count() >= 2);
    check('Strip: no running/done chips while the card shows', await p.locator('.strip .chip', { hasText: '38 min' }).count() === 0 && await p.locator('.strip .chip', { hasText: 'done' }).count() === 0);
    check('Strip: appliance alerts still bubble up', await p.locator('.strip .chip.alert', { hasText: 'Fridge' }).count() === 1);
    await card.locator('.acell', { hasText: 'Dishwasher' }).click(); await settled(page);
    check('Appliances card: a tap opens the appliance sheet', (await p.locator('dash-modal').getAttribute('label')) === 'Dishwasher');
    await page.keyboard.press('Escape'); await settled(page);
    check('1097: Now fits with appliances (page and column)', await fits(page) && await colFits(page));
    check('1097: scenes cut to one row with "more"', await p.locator('.card.scenes .tile').count() === 3 && await p.locator('.card.scenes .tile.moret').count() === 1);
    await p.locator('.card.scenes .tile.moret').click(); await settled(page);
    check('Scenes "more" opens every scene', (await p.locator('dash-modal').getAttribute('label')) === 'Scenes' && await p.locator('dash-modal .tile').count() > 3);
    await p.locator('dash-modal .tile').first().click(); await settled(page);
    check('Scenes sheet: a scene still runs', calls.some((c) => c.includes('scene turn_on')));
    check('Scene labels: full name in the tooltip', !!(await p.locator('.card.scenes .tile').first().getAttribute('title')));
    await page.close();
    const k = await open('?sun=up&appliances=1&user=kiosk&view=climate', vp);
    await grownUp(k.page);
    await k.page.evaluate(() => { window.dash.el.go('now'); }); await settled(k.page);
    check('1097: adult mode + appliances still fits', await panel(k.page).locator('.adultbar').count() === 1 && await fits(k.page) && await colFits(k.page));
    await k.page.close();
    const big = await open('?sun=up&appliances=1', { width: 1920, height: 1080 });
    check('1920×1080: every scene shows (no "more")', await panel(big.page).locator('.card.scenes .tile.moret').count() === 0);
    await big.page.close();
    const none = await open('?sun=up&rooms=0', vp); // appliances are found through the device registry, so none without it
    check('No appliances: no card', await panel(none.page).locator('.card.appl-now').count() === 0);
    await none.page.close();
  }
  {
    const on = await open('?sun=up&tv=on&view=media');
    const tv = panel(on.page).locator('.mcard', { hasText: /sample tv/i });
    check('TV on (no app): shows play/pause', await tv.locator('button.pp').count() === 1);
    await tv.locator('button.pp').click(); await settled(on.page);
    check('TV play/pause calls media_play_pause', on.calls.some((c) => c.includes('media_player media_play_pause')));
    await on.page.close();
    const un = await open('?sun=up&tv=unavailable&view=media');
    const ut = panel(un.page).locator('.mrest .tile', { hasText: /sample tv/i });
    check('TV unavailable: a plain Off tile, no button', await ut.count() === 1 && (await ut.textContent()).includes('Off') && await ut.evaluate((e) => e.tagName) === 'DIV');
    await un.page.close();
    const off = await open('?sun=up&tv=off&view=media');
    check('TV off without turn_on: no Turn on button', await panel(off.page).getByRole('button', { name: /turn on sample tv/i }).count() === 0);
    await off.page.close();
    const offon = await open('?sun=up&tv=offon&view=media');
    const b = panel(offon.page).getByRole('button', { name: /turn on sample tv/i });
    check('TV off with turn_on: Turn on button', await b.count() === 1);
    await b.click(); await settled(offon.page);
    check('Turn on calls media_player.turn_on', offon.calls.some((c) => c.includes('media_player turn_on')));
    await offon.page.close();
  }
});


// 31. Settings (⚙): who can edit, house vs tablet layer, live apply, reset
await block('31. Settings (⚙): who can edit, house vs tablet layer, live apply, reset', async () => {
  {
    const batteryChip = (page) => panel(page).locator('.strip .chip', { hasText: 'batteries low' });
    const kid = await open('?sun=up&user=kiosk');
    check('Settings: hidden in kid-safe', await panel(kid.page).locator('nav.rail button.gear').count() === 0);
    await kid.page.close();
  
    // Admin: edits the house layer; a second screen in the same house follows live and after a reload.
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const a = await ctx.newPage(), b = await ctx.newPage();
    for (const pg of [a, b]) { await pg.goto(base + '?sun=up', { waitUntil: 'networkidle' }); await settled(pg); }
    check('Settings: batteries chip before (threshold 40%)', await batteryChip(b).count() === 1);
    await panel(a).locator('nav.rail button.gear').click(); await settled(a);
    check('Settings: admins can edit the house settings', (await panel(a).locator('dash-modal .pinhint').textContent()).includes('every screen') && await panel(a).locator('dash-modal .sbtn').count() >= 5);
    check('Settings: admins get the PIN controls', await panel(a).locator('dash-modal .pinadmin .sbtn', { hasText: 'Allow PIN setup' }).count() === 1);
    await panel(a).locator('dash-modal .pinadmin .sbtn', { hasText: 'Allow PIN setup' }).click(); await settled(a);
    const adminRec = await a.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-pin-admin']);
    check('Settings: "Allow PIN setup" writes a new nonce for 10 min, and offers "Close"', adminRec?.setup?.forMs === 600000 && /^[0-9a-f]{24}$/.test(adminRec.setup.nonce)
      && await panel(a).locator('dash-modal .pinadmin .sbtn', { hasText: 'Close PIN setup now' }).count() === 1);
    await panel(a).locator('dash-modal .pinadmin .sbtn', { hasText: 'Close PIN setup now' }).click(); await settled(a);
    check('Settings: "Close PIN setup now" writes forMs 0', (await a.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-pin-admin'])).setup.forMs === 0);
    const lb = panel(a).locator('dash-modal .fld', { hasText: 'Low battery' }).locator('input');
    await lb.fill('30'); await lb.dispatchEvent('change');
    await panel(a).locator('dash-modal .setsave .sbtn').first().click(); await settled(a);
    check('Settings: save says where it applies', (await panel(a).locator('dash-modal .setmsg').textContent()).includes('every screen'));
    check('Settings: the other screen applies it live', await batteryChip(b).count() === 0);
    await b.reload({ waitUntil: 'networkidle' }); await settled(b);
    check('Settings: still applied after a reload', await batteryChip(b).count() === 0);
    const reset = panel(a).locator('dash-modal hold-button button', { hasText: /^Hold to reset/ });
    await reset.scrollIntoViewIfNeeded();
    await hold(a, reset, 2400);
    await settled(a);
    check('Settings: reset brings the YAML back everywhere', await batteryChip(b).count() === 1);
    await ctx.close();
  
    // Kiosk + a settings adult's PIN: edits the tablet layer; "Use house settings" clears it.
    const { page } = await open('?sun=up&user=kiosk&pins=1&view=climate');
    const p = panel(page);
    await openPad(page); await type(page, PIN);
    check('Settings: gear shows in adult mode', await until(async () => await p.locator('nav.rail button.gear').count() === 1));
    await p.locator('nav.rail button.gear').click(); await settled(page);
    check('Settings: tablet edits say they stay on this login', (await p.locator('dash-modal .pinhint').textContent()).includes('this tablet login'));
    check('Settings: the tablet can’t change how long adult mode lasts', await p.locator('dash-modal .fld', { hasText: 'Adult mode lasts' }).count() === 0);
    check('Settings: no PIN admin buttons in the tablet layer', await p.locator('dash-modal .pinadmin').count() === 0);
    const lbk = p.locator('dash-modal .fld', { hasText: 'Low battery' }).locator('input');
    await lbk.fill('30'); await lbk.dispatchEvent('change');
    await p.locator('dash-modal .setsave .sbtn').first().click(); await settled(page);
    check('Settings: tablet save', (await p.locator('dash-modal .setmsg').textContent()).includes('this tablet login'));
    await page.keyboard.press('Escape'); await page.evaluate(() => window.dash.el.go('now')); await settled(page);
    check('Settings: the tablet layer applies', await batteryChip(page).count() === 0);
    await p.locator('nav.rail button.gear').click(); await settled(page);
    await p.locator('dash-modal .sbtn', { hasText: 'Use house settings' }).click(); await settled(page);
    await page.keyboard.press('Escape'); await settled(page);
    check('Settings: "Use house settings" drops the tablet layer', await batteryChip(page).count() === 1);
    await page.close();
  
    // Kiosk + an adult who isn't in settingsAdults: read-only.
    const h = await open('?sun=up&user=kiosk&view=climate&setadults=0');
    await grownUp(h.page);
    await panel(h.page).locator('nav.rail button.gear').click(); await settled(h.page);
    check('Settings: an adult outside settingsAdults gets read-only settings', await panel(h.page).locator('dash-modal .sbtn').count() === 0
      && await panel(h.page).locator('dash-modal input[type=number]').first().isDisabled());
    await h.page.close();
  
    // Older Home Assistant without system data: read-only, with a hint.
    const old = await open('?sun=up&sysdata=0');
    await panel(old.page).locator('nav.rail button.gear').click(); await settled(old.page);
    check('Settings: no system data → read-only with a hint', (await panel(old.page).locator('dash-modal .pinhint').textContent()).includes('YAML') && await panel(old.page).locator('dash-modal .sbtn:not(.updcheck)').count() === 0); // Check now (Updates) stays: it needs no stored settings
    await old.page.close();
  
    // Phone: a Settings link at the end of Now.
    const ph = await open('?sun=up', { width: 390, height: 844 });
    check('Settings: phone link on Now', await panel(ph.page).locator('button.setlink').count() === 1);
    await ph.page.close();
  }
});


// 32. Art mode (fake provider)
await block('32. Art mode (fake provider)', async () => {
  {
    const day = '?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1';
    const { page, calls } = await open(day, { width: 1097, height: 617 });
    const p = panel(page);
    check('Art: shows in the day after idle', await p.locator('.artmode img.painting').count() === 1);
    check('Art: title, artist and credit', (await p.locator('.artcap').textContent()).includes('Sample museum'));
    const before = await page.evaluate(() => window.dash.el.artPick?.slot);
    await page.evaluate(() => { window.__ART__.lists = 0; });
    await page.reload({ waitUntil: 'networkidle' }); await settled(page);
    const lists = await page.evaluate(() => window.__ART__.lists);
    check('Art: a reload keeps the painting (no new search)', await p.locator('.artmode img.painting').count() === 1 && lists === 0, String(lists));
    await page.mouse.click(600, 500); await settled(page);
    check('Art: the first tap only wakes', await p.locator('.artmode').count() === 0 && !calls.some((c) => c.includes('callService')));
    await page.evaluate(() => { window.__DASH_NOW__ = '2026-12-12T14:00:00Z'; window.dash.el.lastTouch = 0; });
    await advance(page, 5600); // page time: the idle tick picks the new day's painting
    let after;
    check('Art: a new day brings a new painting', await until(async () => { after = await page.evaluate(() => window.dash.el.artPick?.slot); return await p.locator('.artmode img.painting').count() === 1 && !!before && !!after && before !== after; }), `${before} → ${after}`);
    await page.close();
    const night = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk&art=1', { width: 1097, height: 617 });
    check('Art: the Night clock wins at night', await panel(night.page).locator('.night').count() === 1 && await panel(night.page).locator('.artmode').count() === 0);
    await night.page.close();
    const off = await open('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=fail', { width: 1097, height: 617 });
    check('Art: offline before the first painting → dark screen + clock', await panel(off.page).locator('.artmode .artclock.big').count() === 1 && await panel(off.page).locator('.artmode img').count() === 0);
    await off.page.close();
    const adult = await open('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1&view=climate', { width: 1097, height: 617 });
    await adult.page.mouse.click(600, 500); await settled(adult.page); // wake from art first
    await grownUp(adult.page);
    check('Art: not while someone is using the screen', await panel(adult.page).locator('.artmode').count() === 0 && await panel(adult.page).locator('.adultbar').count() === 1);
    await adult.page.evaluate(() => { window.dash.el.lastTouch = 0; });
    await advance(adult.page, 5600); // page time: the idle tick starts art mode
    check('Art: art ends adult mode', await until(async () => await panel(adult.page).locator('.artmode').count() === 1 && await panel(adult.page).locator('.adultbar').count() === 0));
    await adult.page.close();
    const admin = await open('?now=2026-12-11T14:00:00Z&sun=up&art=1');
    check('Art: kid-safe screens only, unless "every screen"', await panel(admin.page).locator('.artmode').count() === 0);
    await admin.page.close();
  }
});


// 33. Art mode through the real AIC provider (museum hosts routed to fixtures)
await block('33. Art mode through the real AIC provider (museum hosts routed to fixtures)', async () => {
  {
    const ctx = await browser.newContext({ viewport: { width: 1097, height: 617 } });
    const hits = { api: 0, img: 0 };
    await ctx.route('https://api.artic.edu/**', (r) => { hits.api++; r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'aic-user-agent' },
      body: JSON.stringify({ data: [{ id: 1, title: 'Fixture painting', artist_display: 'Fixture artist\nAmerican', image_id: 'fix-1' }, { id: 2, title: 'Second', image_id: 'fix-2' }] }) }); });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqLf/DwAD/wH+fT6ujgAAAABJRU5ErkJggg==', 'base64');
    await ctx.route('https://www.artic.edu/iiif/**', (r) => { hits.img++; r.fulfill({ status: 200, contentType: 'image/png', body: png }); });
    const page = await ctx.newPage();
    await page.goto(base + '?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=real', { waitUntil: 'networkidle' });
    await panel(page).locator('.artmode img.painting').waitFor().catch(() => { /* the check below says so */ });
    check('Art (real AIC provider): a painting shows', await panel(page).locator('.artmode img.painting').count() === 1, JSON.stringify(hits));
    check('Art (real AIC provider): IIIF image URL', ((await panel(page).locator('.artmode img.painting').getAttribute('src')) ?? '').startsWith('https://www.artic.edu/iiif/2/fix-'));
    await ctx.close();
  }
  for (const [src, cmaUp, want] of [['cma', true, 'openaccess-cdn.clevelandart.org'], ['auto', true, 'openaccess-cdn.clevelandart.org'], ['auto', false, 'www.artic.edu']]) {
    // Cleveland's open-access API; with Auto, Chicago takes over when Cleveland fails.
    const ctx = await browser.newContext({ viewport: { width: 1097, height: 617 } });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqLf/DwAD/wH+fT6ujgAAAABJRU5ErkJggg==', 'base64');
    const cors = { 'access-control-allow-origin': '*' };
    await ctx.route('https://openaccess-api.clevelandart.org/**', (r) => cmaUp
      ? r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ data: [{ id: 9, title: 'Cleveland fixture', share_license_status: 'CC0', creators: [{ description: 'Fixture painter (Dutch, 1600–1650)' }], images: { print: { url: 'https://openaccess-cdn.clevelandart.org/x/x_print.jpg' } } }] }) })
      : r.fulfill({ status: 503, headers: cors, body: '' }));
    await ctx.route('https://openaccess-cdn.clevelandart.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
    await ctx.route('https://api.artic.edu/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ data: [{ id: 1, title: 'Chicago fixture', image_id: 'fix-1' }] }) }));
    await ctx.route('https://www.artic.edu/iiif/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
    const page = await ctx.newPage();
    await page.goto(base + `?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=real&artsrc=${src}`, { waitUntil: 'networkidle' });
    await panel(page).locator('.artmode img.painting').waitFor().catch(() => { /* the check below says so */ });
    const srcUrl = (await panel(page).locator('.artmode img.painting').getAttribute('src').catch(() => '')) ?? '';
    check(`Art (${src}${cmaUp ? '' : ', Cleveland down'}): painting from ${want}`, srcUrl.includes(want), srcUrl);
    if (src === 'cma') check('Art (Cleveland): artist without the dates', (await panel(page).locator('.artcap').textContent()).includes('Fixture painter ·') || (await panel(page).locator('.artcap').textContent()).includes('Fixture painter'));
    await ctx.close();
  }
});


// 35. Warmth cells open the thermostat sheet; running/paused appliances have no ring
await block('35. Warmth cells open the thermostat sheet; running/paused appliances have no ring', async () => {
  {
    const vp = { width: 1097, height: 617 };
    const { page, calls } = await open('?sun=up&appliances=1', vp);
    const p = panel(page);
    const cell = p.locator('.warm button.wcell').first();
    const label = await cell.getAttribute('aria-label');
    check('Warmth: cells are buttons with a name, temperature and "open"', /^.+: .+°, open$/.test(label ?? ''), label);
    check('Warmth: cells are at least 56px tall', (await cell.boundingBox()).height >= 55.5, String((await cell.boundingBox()).height));
    check('1097: Now still fits with Warmth buttons', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await cell.click(); await settled(page);
    const sheet = p.locator('dash-modal');
    check('Warmth: a tap opens the thermostat sheet', await sheet.count() === 1 && await sheet.locator('.cc .now').count() === 1 && await sheet.locator('.stepper').count() >= 1);
    check('Thermostat sheet: no light-style toggle tile', await sheet.locator('.grid3').count() === 0);
    await sheet.getByRole('button', { name: /^Raise / }).first().click();
    await until(async () => calls.some((c) => c.includes('climate set_temperature')));
    check('Thermostat sheet: adult raise calls set_temperature', calls.some((c) => c.includes('climate set_temperature')), calls.at(-1));
    // heat_cool (auto): a range, both ends sent together
    const cid = /entity_id: (climate\.\w+)/.exec(calls.find((c) => c.includes('set_temperature')) ?? '')?.[1];
    await page.evaluate((id) => { const a = window.dash.states[id].attributes;
      window.dash.set({ [id]: { state: 'heat_cool', attributes: { ...a, temperature: null, target_temp_low: 19, target_temp_high: 24, hvac_modes: ['off', 'heat', 'cool', 'heat_cool'] } } }); }, cid);
    await until(async () => await sheet.locator('.range .stepper').count() === 2);
    calls.length = 0;
    check('Thermostat sheet: heat_cool shows a Heat to / Cool to range', await sheet.locator('.range .stepper').count() === 2 && /Heat to/.test(await sheet.locator('.range').textContent()));
    await sheet.getByRole('button', { name: /^Lower .* heat to$/ }).click();
    await until(async () => calls.some((c) => c.includes('target_temp_low: 18.5')));
    check('Thermostat sheet: a range change sends both ends', calls.some((c) => c.includes('target_temp_low: 18.5') && c.includes('target_temp_high: 24')), calls.at(-1));
    await page.keyboard.press('Escape'); await settled(page);
    // paused appliance: same amber, no ring
    await page.evaluate(() => window.dash.set({ 'sensor.sample_washer_machine_state': { state: 'pause' } }));
    await settled(page);
    const paused = p.locator('.card.appl-now .acell.paused');
    check('Appliances card: paused is amber with no ring, and says Paused', await paused.count() === 1
      && (await paused.first().evaluate((e) => getComputedStyle(e).boxShadow)) === 'none' && /Paused/.test(await paused.first().textContent()));
    await page.evaluate(() => window.dash.el.go('rooms')); await settled(page);
    const tiles = p.locator('.tile.appl.running, .tile.appl.paused');
    const shadows = await tiles.evaluateAll((els) => els.map((e) => getComputedStyle(e).boxShadow));
    check('Rooms: running and paused appliance tiles have no ring', shadows.length >= 2 && shadows.every((x) => x === 'none'), shadows.join(' | '));
    await page.close();
    const k = await open('?sun=up&user=kiosk', vp);
    await panel(k.page).locator('.warm button.wcell').first().click(); await settled(k.page);
    const ks = panel(k.page).locator('dash-modal');
    check('Thermostat sheet: locked in kid-safe mode', await ks.getByRole('button', { name: /^Raise / }).first().isDisabled() && /Locked/.test(await ks.locator('.stepper').first().textContent()));
    await k.page.close();
  }
});


// 36. Art settings: style presets, Surprise, Custom…, picture fit
await block('36. Art settings: style presets, Surprise, Custom…, picture fit', async () => {
  {
    const day = '?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1';
    const { page } = await open(day, { width: 1097, height: 617 });
    const p = panel(page);
    const fit = () => p.locator('.artmode img.painting').evaluate((e) => getComputedStyle(e).objectFit);
    check('Art fit: default shows the whole picture (contain)', await fit() === 'contain');
    await page.evaluate(() => { const all = JSON.parse(localStorage.getItem('mock-system-data')); window.dash.sysSet('family-dash-settings', { ...all['family-dash-settings'], art: { ...all['family-dash-settings'].art, fit: 'cover' } }); });
    await settled(page);
    check('Art fit: "Fill the screen" switches to cover', await fit() === 'cover');
    // The tablet saved art settings before "fit" existed: the house's "Fill the screen" must still apply.
    await page.evaluate(() => sessionStorage.setItem('mock-user-data', JSON.stringify({ ...JSON.parse(sessionStorage.getItem('mock-user-data') ?? '{}'),
      'family-dash-settings': { art: { enabled: true, idleMinutes: 10, rate: 'daily', source: 'auto', style: 'landscape', clock: true, allScreens: false } } })));
    await page.reload({ waitUntil: 'networkidle' }); await settled(page);
    check('Art fit: an older tablet layer doesn\'t undo the house\'s "Fill the screen"', await fit() === 'cover');
    check('Art: clock and details show by default', await p.locator('.artmode .artclock').count() === 1 && await p.locator('.artmode .artcap').count() === 1);
    await page.evaluate(() => { const all = JSON.parse(localStorage.getItem('mock-system-data')); window.dash.sysSet('family-dash-settings', { ...all['family-dash-settings'], art: { ...all['family-dash-settings'].art, clock: false, details: false } }); });
    await settled(page);
    check('Art: "Small clock" off hides the clock, despite an older tablet layer', await p.locator('.artmode .artclock').count() === 0);
    check('Art: "Show art details" off hides the title and credits', await p.locator('.artmode .artcap').count() === 0 && await p.locator('.artmode img.painting').count() === 1);
    await page.close();
  
    const a = await open('?sun=up', { width: 1280, height: 800 });
    const ap = panel(a.page);
    await ap.locator('nav.rail button.gear').click(); await settled(a.page);
    const sel = ap.locator('dash-modal select.artstyle');
    const opts = await sel.locator('option').allTextContents();
    check('Art style: a dropdown of presets, Surprise me and Custom…', opts.length === 14 && opts.includes('Landscapes') && opts.includes('Japanese woodblock prints')
      && opts.some((o) => o.startsWith('Surprise me')) && opts.at(-1) === 'Custom…', opts.join(', '));
    check('Art style: an old "landscape" shows as Landscapes', (await sel.evaluate((e) => e.selectedOptions[0].textContent)) === 'Landscapes');
    check('Art style: no text field until Custom…', await ap.locator('dash-modal input.artcustom').count() === 0);
    await sel.selectOption('custom'); await settled(a.page);
    const field = ap.locator('dash-modal input.artcustom');
    check('Art style: Custom… reveals a text field', await field.count() === 1);
    await field.fill('lighthouses'); await field.dispatchEvent('change');
    await ap.locator('dash-modal .fld', { hasText: 'Picture' }).locator('select').selectOption('cover');
    await ap.locator('dash-modal h3.sh', { hasText: 'Art mode' }).locator('xpath=following-sibling::div[contains(@class,"setsave")][1]//button').click();
    await settled(a.page);
    const saved = await a.page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings'].art);
    check('Art style: saved as custom text, fit saved', saved?.style === 'custom:lighthouses' && saved?.fit === 'cover', JSON.stringify(saved));
    await sel.selectOption('surprise');
    await ap.locator('dash-modal h3.sh', { hasText: 'Art mode' }).locator('xpath=following-sibling::div[contains(@class,"setsave")][1]//button').click();
    await settled(a.page);
    check('Art settings: a "Show art details" checkbox', await ap.locator('dash-modal input.artdetails').count() === 1 && await ap.locator('dash-modal input.artdetails').isChecked());
    check('Art style: Surprise me saves', (await a.page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings'].art.style)) === 'surprise');
    await a.page.close();
  }
});


// 34. Slide-to-dim with real touch (CDP touch events, so the browser's own pan/cancel rules apply)
await block('34. Slide-to-dim with real touch (CDP touch events, so the browser\'s own pan/cancel rules apply)', async () => {
  {
    const ctx = await browser.newContext({ viewport: { width: 1097, height: 617 }, hasTouch: true });
    async function touchPage(qs = '?sun=up') {
      const page = await ctx.newPage();
      const calls = [];
      page.on('console', (m) => { if (m.text().startsWith('[mock] callService')) calls.push(m.text()); });
      await page.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(page);
      const cdp = await ctx.newCDPSession(page);
      const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
      const lamp = firstDimmer(panel(page).locator('.lights-grid'));
      const b = await lamp.boundingBox();
      return { page, calls, t, lamp, b, y: b.y + b.height / 2 };
    }
    const swipe = async (t, page, x0, y0, dx, dy, n, ms = 25, end = 'touchEnd') => {
      await t('touchStart', x0, y0);
      for (let i = 1; i <= n; i++) { await t('touchMove', x0 + (dx * i) / n, y0 + (dy * i) / n); await page.waitForTimeout(ms); } // wait: real touch moves need real spacing, or the gesture sees no speed
      await t(end); await settled(page);
    };
    const lastPct = (calls) => { const m = /brightness_pct: (\d+)/.exec(calls.filter((c) => c.includes('light')).at(-1) ?? ''); return m ? Number(m[1]) : null; };
  
    { // slow 1px steps still dim
      const { page, calls, t, b, y } = await touchPage();
      await swipe(t, page, b.x + b.width * 0.7, y, -24, 0, 24, 30);
      check('touch: a slow 1px-a-step slide dims', calls.some((c) => c.includes('brightness_pct')), calls.at(-1));
      check('touch: the slide does not open details or toggle', await panel(page).locator('dash-modal').count() === 0 && !calls.some((c) => c.includes('turn_off')), calls.join(' | '));
      await page.close();
    }
    { // a tap with 3px jitter still toggles
      const { page, calls, t, b, y } = await touchPage();
      await swipe(t, page, b.x + b.width / 2, y, 3, 2, 3, 15);
      check('touch: a tap with 3px jitter toggles', calls.some((c) => c.includes('light turn_off') || (c.includes('light turn_on') && !c.includes('brightness_pct'))), calls.join(' | '));
      await page.close();
    }
    { // pause, then slide: dims, no details sheet
      const { page, calls, t, b, y } = await touchPage();
      const x0 = b.x + b.width * 0.7;
      await t('touchStart', x0, y); await settled(page);
      for (let i = 1; i <= 10; i++) { await t('touchMove', x0 - i * 5, y); await settled(page); }
      await t('touchEnd'); await settled(page);
      check('touch: a 300 ms pause then a slide dims, no sheet', calls.some((c) => c.includes('brightness_pct')) && await panel(page).locator('dash-modal').count() === 0, calls.join(' | '));
      await page.close();
    }
    { // edges: far right is 100, far left is off; the level follows the finger without a jump
      const { page, calls, t, b, y } = await touchPage();
      await swipe(t, page, b.x + b.width / 2, y, 400, 0, 20);
      check('touch: sliding to the right edge gives 100', lastPct(calls) === 100, calls.at(-1));
      calls.length = 0;
      await advance(page, 1600); // page time: the light's optimistic hold ends
      await swipe(t, page, b.x + b.width / 2, y, -400, 0, 20);
      check('touch: sliding to the left edge turns it off', calls.at(-1)?.includes('light turn_off'), calls.at(-1));
      calls.length = 0;
      await advance(page, 1600); // page time: the light's optimistic hold ends
      await swipe(t, page, b.x + b.width / 2, y, 40, 0, 4); // somewhere in the middle
      const before = lastPct(calls);
      await advance(page, 1600); // page time: the light's optimistic hold ends
      await t('touchStart', b.x + b.width / 2, y);
      await t('touchMove', b.x + b.width / 2 + 10, y); await settled(page);
      await t('touchMove', b.x + b.width / 2 + 11, y); await settled(page);
      const tile = panel(page).locator('.lights-grid button.tile.sliding');
      const live = Number(/--lvl:\s?(\d+)%/.exec((await tile.getAttribute('style')) ?? '')?.[1]);
      const big = await tile.locator('small.num').evaluate((e) => parseFloat(getComputedStyle(e).fontSize) > parseFloat(getComputedStyle(e.parentElement).fontSize));
      await t('touchEnd'); await settled(page);
      check('touch: the slide starts from the current level (no jump)', before != null && Math.abs(live - before) <= 3, `${before} → ${live}`);
      check('touch: the live level shows a big %', big);
      await page.close();
    }
    { // the browser cancels the touch: the slide is undone
      const { page, calls, t, b, y } = await touchPage();
      const startPct = Number.parseInt(await panel(page).locator('.lights-grid').locator('button.tile.light:has(small.num) small.num').first().textContent(), 10); // the level the dimmer shows
      await swipe(t, page, b.x + b.width / 2, y, -60, 0, 8, 40, 'touchCancel');
      const sliding = await panel(page).locator('.lights-grid button.tile.sliding').count();
      const restored = calls.length === 0 || lastPct(calls) === startPct;
      check('touch: a cancelled slide reverts (no live level, old level sent back if anything went out)', sliding === 0 && restored, calls.join(' | '));
      await page.close();
    }
    { // a vertical swipe on a tile calls nothing
      const { page, calls, t, b, y } = await touchPage();
      await swipe(t, page, b.x + b.width / 2, y, 2, -60, 6);
      check('touch: a vertical swipe calls nothing', calls.length === 0 && await panel(page).locator('dash-modal').count() === 0, calls.join(' | '));
      await page.close();
    }
    await ctx.close();
  }
});


// 39. Hidden calendars: Now and the chore chip follow the Calendar filter (this screen); Water card on Security
await block('39. Hidden calendars: Now and the chore chip follow the Calendar filter (this screen); Water card on Security', async () => {
  {
    const { page } = await open('?sun=up&sample=1&now=2026-12-17T07:42:00Z');
    const p = panel(page);
    const chore = () => page.evaluate(() => window.dash.el.stripItems().some((a) => a.id === 'chore'));
    const agenda = () => p.locator('.card.agenda button.ev').count();
    const n0 = await agenda();
    check('Calendars: a chore on a shown calendar → chip', await chore());
    check('Chore chip: the made-up chore reads "Compost, trash and recycling today"', await page.evaluate(() => window.dash.el.stripItems().find((a) => a.id === 'chore')?.title === 'Compost, trash and recycling today'));
    await page.evaluate(() => window.dash.el.go('calendar')); await settled(page);
    await p.locator('.cchip', { hasText: 'Family' }).click(); await settled(page);
    await page.evaluate(() => window.dash.el.go('now')); await settled(page);
    check('Calendars: a chore on a hidden calendar → no chip', !(await chore()));
    const n1 = await agenda();
    const evs = await page.evaluate(() => { const el = window.dash.el; return el.shownEvents.every((e) => !el.calHidden.includes(e.calendar)); });
    check('Calendars: Now shows only the shown calendars', evs && n1 <= n0, `${n0} → ${n1}`);
    await page.evaluate(() => window.dash.el.setCal({ hidden: ['calendar.family_example'] })); await settled(page);
    const n2 = await agenda();
    check('Calendars: hiding Family drops its events from Now', n2 < n0 && /hidden|calendar/i.test(await p.locator('.card.agenda').textContent()), `${n0} → ${n2}`);
    await page.evaluate(() => window.dash.el.go('calendar')); await settled(page);
    await p.locator('.cchip', { hasText: 'All' }).click(); await settled(page);
    await page.evaluate(() => window.dash.el.go('now')); await settled(page);
    check('Calendars: unhide brings them back on Now', await chore() && await agenda() === n0);
    await page.evaluate(() => localStorage.removeItem('family-dash-calendar'));
    await page.close();
  
    for (const vp of [{ width: 1097, height: 617 }, { width: 390, height: 844 }]) {
      const { page: sp } = await open('?sun=up&view=security', vp);
      const q = panel(sp);
      const door = (await q.locator('.card.door').textContent().catch(() => '')) ?? '';
      check(`Water (${vp.width}): no water rows in the door card`, !/water|Dry|Wet/i.test(door), door.replace(/\s+/g, ' ').slice(0, 80));
      const rows = await q.locator('.card.water .facts div').count();
      const leaks = await sp.evaluate(() => Object.values(window.dash.el.hass.states).filter((e) => e.attributes.device_class === 'moisture').length);
      check(`Water (${vp.width}): every leak sensor listed`, rows === leaks && rows > 0, `${rows}/${leaks}`);
      check(`Water (${vp.width}): battery shown where the device has one`, await q.locator('.card.water .bat').count() >= 1);
      const id = await sp.evaluate(() => Object.values(window.dash.el.hass.states).find((e) => e.attributes.device_class === 'moisture').entity_id);
      await sp.evaluate((i) => window.dash.set({ [i]: { state: 'on' } }), id); await settled(sp);
      const wet = q.locator('.card.water dd.bad');
      const red = await wet.first().evaluate((e) => getComputedStyle(e).color !== getComputedStyle(e.previousElementSibling).color).catch(() => false);
      check(`Water (${vp.width}): wet shows red, and the strip still alerts`, await wet.count() === 1 && red && /Wet/.test(await wet.textContent())
        && await sp.evaluate(() => window.dash.el.stripItems().some((a) => a.level === 'alert')));
      await sp.close();
    }
  }
});


// 40. TV & Movies (made-up Sonarr and Radarr behind the rest_commands)
await block('40. TV & Movies (made-up Sonarr and Radarr behind the rest_commands)', async () => {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function media(qs, vp = { width: 1097, height: 617 }) {
      const o = await open(qs, vp);
      await o.page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await o.page.evaluate(() => window.dash.el.go('media'));
      await settled(o.page);
      return o;
    }
    const arrCalls = (page) => page.evaluate(() => window.__ARR__?.calls.map((c) => c[0]) ?? []);
    {
      const { page } = await media('?sun=up');
      check('TV & Movies: no tabs without the rest_commands', await panel(page).locator('.mediah').count() === 0 && await panel(page).locator('.page-h h1', { hasText: 'Media' }).count() === 1);
      await page.close();
    }
    {
      const { page } = await media('?sun=up&arr=tv');
      let tabs = [];
      check('TV & Movies: only the configured tabs (TV only)', await until(async () => { tabs = await panel(page).locator('.mediah [role=tab]').allTextContents(); return tabs.length === 2 && /Playing/.test(tabs[0]) && /TV\s*12/.test(tabs[1]); }), tabs.join('|'));
      await page.close();
    }
    {
      const { page, calls } = await media('?sun=up&arr=1&arrfast=1');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      let ys;
      check('TV & Movies: 5 posters across at 1097', await until(async () => { ys = await p.locator('button.poster').evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().top))); return ys.filter((y) => y === ys[0]).length === 5; }), ys.slice(0, 6).join(','));
      const first = await p.locator('button.poster .pchip').first().textContent();
      check('TV & Movies: downloading sorts first, then missing', /Downloading/.test(first) && /missing/.test(await p.locator('button.poster .pchip').nth(2).textContent()), first);
      const img = p.locator('button.poster img').first();
      check('TV & Movies: posters load lazily with no referrer; no poster → placeholder', await img.getAttribute('referrerpolicy') === 'no-referrer' && await img.getAttribute('loading') === 'lazy'
        && await p.locator('button.poster:not(:has(img)) .pmono').count() > 0);
      await p.locator('button.missonly').click(); await settled(page);
      const chips = await p.locator('button.poster .pchip').allTextContents();
      check('TV & Movies: Missing only', chips.length === 3 && chips.every((c) => /missing/.test(c)), chips.join('|'));
      await p.locator('button.missonly').click(); await settled(page);
      check('TV & Movies: the Downloading queue (active, waiting, time left)', /2 active · 1 waiting/.test(await p.locator('.dlq .hd').textContent()) && /1[23] min/.test(await p.locator('.dlq').textContent()) && /Waiting/.test(await p.locator('.dlq').textContent()));
      await p.locator('button.findall').click(); await settled(page);
      let c1;
      check('TV & Movies: Find all missing asks both apps', await until(async () => { c1 = await arrCalls(page); return c1.includes('family_dash_sonarr_search_missing') && c1.includes('family_dash_radarr_search_missing') && /Searching for/.test(await p.locator('button.findall').textContent()); }));
      await p.locator('button.poster', { hasText: 'Harbor Lights' }).click(); await sheetLoaded(page);
      const m = p.locator('dash-modal');
      const txt = (await m.textContent()).replace(/\s+/g, ' ');
      check('TV & Movies: the sheet shows seasons, the missing episodes with air dates, and what\'s next', /Season 1/.test(txt) && /Season 2/.test(txt) && /E4/.test(txt) && /Missing · aired/.test(txt) && /Coming up/.test(txt) && /Watching/.test(txt) && /2 seasons/.test(txt), txt.slice(0, 160));
      await m.locator('button.findshow').click(); await settled(page);
      check('TV & Movies: Find the missing episodes → Searching…', /Searching/.test(await m.locator('button.findshow').textContent()));
      await until(async () => /Found 1/.test(await m.locator('button.findshow').textContent()));
      const last = await page.evaluate(() => window.__ARR__.calls.filter((c) => c[0] === 'family_dash_sonarr_episode_search').at(-1)?.[1]);
      check('TV & Movies: it searches exactly the missing episode ids', JSON.stringify(last?.episode_ids) === JSON.stringify([1024, 1025]), JSON.stringify(last));
      check('TV & Movies: found → "it’s in Downloading"', /Found 1 · it’s in Downloading/.test(await m.locator('button.findshow').textContent()), await m.locator('button.findshow').textContent());
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      check('TV & Movies: Movies tab with its own chips', await until(async () => await p.locator('button.poster').count() === 8 && await p.locator('button.poster .pchip', { hasText: /^Missing$/ }).count() >= 1));
      await page.evaluate(() => window.dash.el.go('now')); await settled(page);
      const lists = async () => (await arrCalls(page)).filter((c) => !c.endsWith('_status'));
      const n0 = (await lists()).length;
      await advance(page, 6000); // 6 s of page time, so a poll that should have stopped has had its chance to fire
      check('TV & Movies: no library calls while Media is closed (only the light status check)', (await lists()).length === n0, `${n0} → ${(await lists()).length}`);
      await page.close();
    }
    {
      const { page } = await media('?sun=up&arr=1&arrfast=1&user=kiosk');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      await p.locator('button.poster', { hasText: 'Planet Patrol' }).click(); await settled(page);
      const b = p.locator('dash-modal button.findshow');
      check('TV & Movies: a kid can find missing episodes', await until(async () => await b.isEnabled() && /Find the 3 missing/.test(await b.textContent())));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await page.evaluate(() => window.dash.el.sleep()); await settled(page);
      const n0 = (await arrCalls(page)).length;
      await advance(page, 6000); // as above
      check('TV & Movies: no calls while the screen sleeps', await p.locator('.night, .artmode').count() === 1 && (await arrCalls(page)).length === n0, `${n0} → ${(await arrCalls(page)).length}`);
      await page.close();
    }
    { // Settings → Movies & TV (admins): addresses, Test, no key field
      const settings = async (qs) => { const o = await open(qs); await panel(o.page).locator('button.gear').click(); await settled(o.page); return o; };
      {
        const { page, calls } = await settings('?sun=up&arr=1');
        const p = panel(page);
        check('Movies & TV settings: both address fields for an admin', await p.locator('input.arrurl').count() === 2);
        check('Movies & TV settings: no API key field anywhere', await p.locator('dash-modal input').evaluateAll((els) => !els.some((e) => e.type === 'password' || /key/i.test((e.closest('label')?.textContent ?? '') + e.placeholder + e.className))));
        await p.locator('input.arrurl.sonarr').fill('ftp://nope'); await p.locator('button.arrsave').first().click(); await settled(page);
        check('Movies & TV settings: a bad address is refused before saving', !calls.some((c) => c.includes('input_text set_value')) && /http:\/\/host:port/.test(await p.locator('.arrst').first().textContent()));
        await p.locator('input.arrurl.sonarr').fill('http://media.local:8989/'); await p.locator('button.arrsave').first().click(); await until(async () => /Connected ✓/.test(await p.locator('.arrst').first().textContent()));
        check('Movies & TV settings: saving calls input_text.set_value with the clean address', calls.some((c) => c.includes('input_text set_value') && c.includes('family_dash_sonarr_url') && c.includes('http://media.local:8989') && !c.includes('8989/')), calls.filter((c) => c.includes('input_text')).join('|'));
        check('Movies & TV settings: then Test says Connected with the version', /Connected ✓ \(v4\.0\)/.test(await p.locator('.arrst').first().textContent()), await p.locator('.arrst').first().textContent());
        await page.close();
      }
      { // self-signed HTTPS: a per-app switch; on → the _insecure twin of every call
        const { page, calls } = await settings('?sun=up&arr=1&arrstatus=selfsigned');
        const p = panel(page);
        check('Movies & TV settings: a self-signed switch per app, off', await p.locator('input.arrinsecure').count() === 2 && !(await p.locator('input.arrinsecure.sonarr').isChecked()));
        await p.locator('button.arrtest').first().click(); await settled(page);
        check('Movies & TV settings: switch off → Test says Certificate not trusted', await until(async () => /Certificate not trusted/.test(await p.locator('.arrst').first().textContent())));
        await p.locator('input.arrinsecure.sonarr').check(); await until(async () => /Connected ✓/.test(await p.locator('.arrst').first().textContent()));
        check('Movies & TV settings: switch on → input_boolean.turn_on, then the _insecure Test connects', calls.some((c) => c.includes('input_boolean turn_on') && c.includes('family_dash_sonarr_insecure')) && /Connected ✓/.test(await p.locator('.arrst').first().textContent()), await p.locator('.arrst').first().textContent());
        check('Movies & TV settings: Radarr still uses the verified call', !calls.some((c) => c.includes('family_dash_radarr_') && c.includes('_insecure')));
        await page.close();
      }
      {
        const { page } = await open('?sun=up&arr=1&arrtwins=0');
        await page.evaluate(() => window.dash.set({ 'input_text.family_dash_sonarr_url': { state: 'https://nas.local:9898' } }));
        await panel(page).locator('button.gear').click(); await settled(page);
        const p = panel(page);
        check('Movies & TV settings: older package + https → "run the installer again" with the line, no switch', await p.locator('input.arrinsecure').count() === 0 && await p.locator('.arrold').count() === 1 && await p.locator('.arrconn .cmdbox').count() === 1);
        await page.close();
      }
      for (const [st, want] of [['401', /Key wrong \(401\)/], ['down', /Can’t reach/]]) {
        const { page } = await settings(`?sun=up&arr=1&arrstatus=${st}`);
        const p = panel(page);
        await p.locator('button.arrtest').nth(1).click(); await settled(page);
        check(`Movies & TV settings: Test → ${want.source}`, await until(async () => want.test(await p.locator('.arrst').nth(1).textContent())), await p.locator('.arrst').nth(1).textContent());
        await page.close();
      }
      {
        const { page } = await open('?sun=up&arr=1&user=kiosk&adult=1');
        await panel(page).locator('button.gear').click(); await settled(page);
        check('Movies & TV settings: not for non-admins (the tablet in adult mode)', await panel(page).locator('.setsheet').count() === 1 && await panel(page).locator('input.arrurl, .cmdbox').count() === 0);
        await page.close();
      }
      {
        const { page } = await settings('?sun=up');
        const box = (await panel(page).locator('.cmdbox').textContent()) ?? '';
        check('Movies & TV settings: not installed → the --arr installer line to copy', /install\.sh \| bash -s -- --arr \S+\/\S+ \S{43}= v\d+\.\d+\.\d+$/.test(box.trim()), box);
        await page.close();
      }
      {
        const { page } = await media('?sun=up&arr=nourl');
        const p = panel(page);
        await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
        check('Movies & TV: installed but no address → admins see "Not set up" with a way to Settings', /Not set up/.test(await p.locator('.arrsetup').textContent()) && await p.locator('.arrsetup button').count() === 1);
        await page.close();
        const kid = await media('?sun=up&arr=nourl&user=kiosk');
        check('Movies & TV: no address → no tabs for others', await panel(kid.page).locator('.mediah').count() === 0);
        await kid.page.close();
      }
    }
    {
      const { page } = await media('?sun=up&arr=401');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      check('TV & Movies: a wrong key says so', /key is wrong \(see DEPLOY\)/.test(await p.locator('.arrerr').textContent()));
      await page.close();
    }
    {
      const { page } = await media('?sun=up&arr=1', { width: 390, height: 844 });
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      check('TV & Movies (phone): same tabs, 3 across, nothing wider than the screen', await p.locator('.mediah [role=tab]').count() === 3 && w <= 390, String(w));
      await page.close();
    }
  }
});


// 41. TV & Movies: add, the kids' limit, quality (v0.19)
await block('41. TV & Movies: add, the kids\' limit, quality (v0.19)', async () => {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function lib(qs, tab = 'TV', vp = { width: 1097, height: 617 }, sys = null) {
      const o = await open(qs, vp);
      const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
      o.page.on('console', (m) => logs.push(m.text()));
      await o.page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      if (sys) { await o.page.evaluate((v) => window.dash.sysSet('family-dash-settings', v), sys); await settled(o.page); }
      await o.page.evaluate(() => window.dash.el.go('media'));
      await settled(o.page);
      await panel(o.page).locator('.mediah [role=tab]', { hasText: tab }).click();
      await postersLoaded(o.page);
      return o;
    }
    const search = async (page, term = '*') => {
      const p = panel(page);
      await p.locator('button.arradd').click(); await settled(page);
      await p.locator('dash-modal input.arrq').fill(term); await p.locator('dash-modal .addsearch button').click(); await settled(page);
    };
    const row = (page, name) => panel(page).locator('dash-modal .frow', { hasText: name });
    /** v0.21: Add on a result opens its popover; the choices live there. */
    const pop = async (page, name) => { await row(page, name).locator('button.addbtn').click(); await settled(page); };
    /** Taps the popover's Add and waits for what follows: the PIN pad (a kid), or the request to the app (a grown-up). */
    const popAdd = async (page) => {
      const adds = () => page.evaluate(() => window.__ARR__?.calls.filter((c) => /_add$/.test(c[0])).length ?? 0);
      const n0 = await adds();
      await panel(page).locator('#addpop button.popadd').click();
      await settled(page);
      if (await panel(page).locator('dash-modal .keys').count()) return;
      await until(async () => (await adds()) > n0, 1500); // a pick that sends nothing ends after 1.5 s
      await settled(page);
    };
    const add = async (page, name, pick = async () => {}) => { await pop(page, name); await pick(); await popAdd(page); };
    const sent = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).map((x) => x[1]), cmd);
    const kid = '?sun=up&arr=1&user=kiosk&pins=1';
    {
      const { page } = await lib(kid);
      const p = panel(page);
      check('Add: the TV tab has "Add a show"', await p.locator('button.arradd').textContent().then((t) => /Add a show/.test(t)));
      await search(page);
      check('Add: results with ratings; one is already in the library', await until(async () => await p.locator('dash-modal .frow').count() === 6 && /In library/.test(await row(page, 'Harbor Lights').textContent()) && /TV-PG/.test(await row(page, 'Garden Gnome').textContent())));
      const locked = async (n) => (await row(page, n).locator('button.addbtn').getAttribute('class')).includes('locked');
      check('Add (kid, PG limit): TV-Y and TV-PG can be added; TV-14, TV-MA and unrated ask for a grown-up',
        !(await locked('Puddle')) && !(await locked('Garden')) && await locked('Night Shift') && await locked('Iron Coast') && await locked('Pebble'));
      await add(page, 'Garden Gnome');
      const d = (await sent(page, 'family_dash_sonarr_add'))[0] ?? {};
      check('Add (kid): a TV-PG show is added with the first profile, the first folder and the first season', d.tvdb_id === 9002 && d.profile_id === 4 && d.root === '/data/tv' && d.monitor === 'firstSeason' && d.title === 'Garden Gnome Detectives', JSON.stringify(d));
      check('Add: the row says Added ✓', /Added ✓/.test(await row(page, 'Garden Gnome').textContent()));
      await page.keyboard.press('Escape'); await settled(page);
      check('Add: the library has it', await until(async () => /13/.test(await p.locator('.mediah [role=tab]', { hasText: 'TV' }).textContent()) && await p.locator('button.poster', { hasText: 'Garden Gnome' }).count() === 1));
      await page.close();
    }
    {
      const { page } = await lib(kid);
      const p = panel(page);
      await search(page);
      await pop(page, 'Night Shift');
      check('Add (kid): above the limit the popover’s Add says Grown-up', /Grown-up/.test(await p.locator('#addpop button.popadd').textContent()));
      await popAdd(page, 500);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Add (kid): above the limit opens the PIN pad, nothing sent', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_add')).length);
      await type(page, PIN); await settled(page);
      let d;
      check('Add (kid): after a grown-up’s PIN it is added, back on the same results', await until(async () => { d = (await sent(page, 'family_dash_sonarr_add'))[0] ?? {}; return d.tvdb_id === 9003 && /Added ✓/.test(await row(page, 'Night Shift').textContent()); }), JSON.stringify(d));
      check('Add: in adult mode nothing is locked', await p.locator('dash-modal button.addbtn.locked').count() === 0);
      await page.close();
    }
    {
      const { page } = await lib(kid, 'TV', undefined, { kids: { unrated: true } });
      await search(page);
      check('Add (kid): "Kids can add or preview unrated" unlocks unrated, not TV-14', !(await row(page, 'Pebble').locator('button.addbtn').getAttribute('class')).includes('locked') && (await row(page, 'Night Shift').locator('button.addbtn').getAttribute('class')).includes('locked'));
      await page.close();
      const z = await lib(kid, 'TV', undefined, { kids: { limit: 0 } });
      await search(z.page);
      check('Add (kid): limit Nothing locks everything', await panel(z.page).locator('dash-modal button.addbtn:not(.locked)').count() === 0);
      await z.page.close();
    }
    {
      const { page } = await lib('?sun=up&arr=1');
      await search(page);
      const p = panel(page);
      await pop(page, 'Iron Coast');
      check('Add (admin): nothing locked, no HD/4K without a 4K profile', await p.locator('dash-modal button.addbtn.locked').count() === 0 && await p.locator('#addpop .seg.qual').count() === 0);
      await p.locator('#addpop button', { hasText: 'New episodes' }).click();
      await popAdd(page);
      check('Add: "New episodes" sends monitor: future', (await sent(page, 'family_dash_sonarr_add'))[0]?.monitor === 'future');
      await page.close();
    }
    {
      const { page } = await lib('?sun=up&arr=1', 'Movies');
      await search(page);
      const p = panel(page);
      check('Add a movie: the Movies tab has its own button and results', /Add a movie/.test(await p.locator('button.arradd').textContent()) && /PG-13/.test(await row(page, 'Midnight Ferry').textContent()));
      await add(page, 'Owl Post', () => p.locator('#addpop button', { hasText: 'Right away' }).click());
      const d = (await sent(page, 'family_dash_radarr_add'))[0] ?? {};
      check('Add a movie: tmdb id, profile, folder and "right away"', d.tmdb_id === 7002 && d.profile_id === 1 && d.root === '/data/movies' && d.when === 'now', JSON.stringify(d));
      await page.close();
    }
    const q = { arr: { quality: 'hd', sonarr: { hd: 4, uhd: 7 }, radarr: { hd: 1, uhd: 5 } } };
    {
      const { page } = await lib('?sun=up&arr=1', 'TV', undefined, q);
      await search(page);
      const p = panel(page);
      await add(page, 'Puddle', () => p.locator('#addpop .seg.qual button.q4k').click());
      check('Quality: with a 4K profile set, 4K adds with it', (await sent(page, 'family_dash_sonarr_add'))[0]?.profile_id === 7);
      await page.keyboard.press('Escape'); await settled(page);
      await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await settled(page);
      check('Quality: the show sheet shows HD picked', await p.locator('dash-modal .showqual button.qhd').getAttribute('aria-checked') === 'true');
      await p.locator('dash-modal .showqual button.q4k').click(); await settled(page);
      let d;
      check('Quality (admin): 4K changes the show’s profile', await until(async () => { d = (await sent(page, 'family_dash_sonarr_set_profile'))[0] ?? {}; return d.series_id === 2 && d.profile_id === 7 && /Now 4K/.test(await p.locator('dash-modal .showqual').textContent()); }), JSON.stringify(d));
      await page.close();
    }
    {
      const { page } = await lib(kid, 'TV', undefined, q);
      const p = panel(page);
      await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await settled(page);
      await p.locator('dash-modal .showqual button.q4k').click(); await settled(page);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Quality (kid): locked, the PIN pad opens, nothing sent', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_set_profile')).length);
      await type(page, PIN); await settled(page);
      check('Quality (kid): after the PIN it changes, back on the show', await until(async () => (await sent(page, 'family_dash_sonarr_set_profile'))[0]?.profile_id === 7 && await p.locator('dash-modal .showqual').count() === 1));
      await page.close();
    }
    {
      const { page } = await lib(kid, 'TV', undefined, { kids: { find: false } });
      const p = panel(page);
      await p.locator('button.findall').click(); await settled(page);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Find (kid): "Kids can find missing" off → the PIN pad, no search', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_search_missing')).length);
      await type(page, PIN); await settled(page);
      check('Find (kid): after the PIN it searches', await until(async () => (await sent(page, 'family_dash_sonarr_search_missing')).length === 1));
      await page.close();
    }
    { // outages: say so, keep what was there, and a notice on Now
      const { page } = await lib('?sun=up&arr=1&arrdown=1');
      const p = panel(page);
      check('Outage: no data → "Couldn’t reach Sonarr" with Try again, not "Nothing here yet"', /Couldn’t reach Sonarr/.test(await p.locator('.arrdown').textContent()) && await p.locator('.arrdown button.arrretry').count() === 1 && !/Nothing here yet/.test(await p.locator('main').textContent()));
      await page.close();
      const x = await lib('?sun=up&arr=1&arrdown=html');
      check('Outage: a page instead of a list (a proxy’s sign-in) is an error, not an empty library', /isn’t a list/.test(await panel(x.page).locator('.arrdown').textContent()));
      await x.page.close();
    }
    {
      const { page } = await lib('?sun=up&arr=1');
      const p = panel(page);
      await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
      await settled(page);
      check('Outage: with data → a quiet banner, the posters stay', /Couldn’t reach Sonarr\. Showing what was here at/.test(await p.locator('.arrstale').textContent()) && await p.locator('button.poster').count() === 12);
      await lockDoor(page); // an unlocked door is a notice too, and the strip folds extra notices into "+N more"
      await page.evaluate(() => window.dash.el.go('now')); await settled(page);
      check('Outage: a notice on Now', /Couldn’t reach Sonarr/.test(await p.locator('.strip').textContent()) && /TV may be out of date/.test(await p.locator('.strip').textContent()));
      await page.evaluate(async () => { window.__ARR__.down = ''; await window.dash.el.pingArr(); });
      await settled(page);
      check('Outage: back → the notice goes', !/Couldn’t reach Sonarr/.test(await p.locator('.strip').textContent()));
      await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.pingArr(); });
      await settled(page);
      check('Outage: one miss isn’t news', !/Couldn’t reach Sonarr/.test(await p.locator('.strip').textContent()));
      await page.close();
    }
    {
      const { page } = await lib('?sun=up&arr=1');
      const p = panel(page);
      await p.locator('button.poster', { hasText: 'Planet Patrol' }).click(); await settled(page);
      let names;
      check('Show: coming up first, then the newest season down', await until(async () => { names = await p.locator('dash-modal .season .srow b').allTextContents(); return names.join('|') === 'Coming up|Season 3|Season 2|Season 1'; }), names.join('|'));
      await page.close();
    }
    {
      const { page } = await open('?sun=up&arr=1');
      await panel(page).locator('button.gear').click(); await settled(page);
      const hs = await panel(page).locator('dash-modal h3.sh').allTextContents();
      check('Settings: Movies & TV comes after Calendars', hs.indexOf('Movies & TV') === hs.indexOf('Calendars') + 1, hs.join('|'));
      await page.close();
    }
    { // #52 person → folder, #53 named tags
      const { page } = await open('?sun=up&arr=1');
      const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
      page.on('console', (m) => logs.push(m.text()));
      await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      const p = panel(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal .foldtab').first().waitFor(); await settled(page);
      const who = await p.locator('dash-modal .foldtab:not(.qualtab) tbody th').evaluateAll((ts) => ts.map((t) => [...t.querySelector('.who1').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()));
      check('Folders: a row for Family and each person (with their avatar), a column per app', who[0] === 'Family' && await p.locator('dash-modal .foldtab:not(.qualtab) tbody th .av').count() === who.length && who.length >= 3 && await p.locator('dash-modal .foldtab:not(.qualtab) thead th').count() === 4, who.join('|'));
      const g = p.locator('dash-modal select.arrfold.sonarr').nth(2);
      const gKey = await g.getAttribute('data-person');
      const gName = who[2];
      check('Folders: a person row says "Same as Family" until set; the choices are Sonarr’s own folders', await until(async () => /Same as Family/.test(await g.locator('option').first().textContent()) && (await g.locator('option').allTextContents()).includes('/data/tv-kids')));
      await g.selectOption('/data/tv-kids');
      check('Folders: Family is the default until another is made default', await p.locator('dash-modal .arrdefp').first().getAttribute('aria-pressed') === 'true' && await p.locator('dash-modal .arrdefp[aria-pressed="true"]').count() === 1);
      await p.locator('dash-modal button.arrdefp').nth(2).click();
      check('Folders: "Make default" moves the ✓ Default', await p.locator('dash-modal .arrdefp').nth(2).getAttribute('aria-pressed') === 'true' && await p.locator('dash-modal .arrdefp[aria-pressed="true"]').count() === 1);
      check('Tags: Sonarr’s tags listed, each with a name field', await p.locator('dash-modal input.arrtag.sonarr').count() === 3);
      await p.locator('dash-modal input.arrtag.sonarr[data-tag="1"]').fill('Auto Download'); await p.locator('dash-modal input.arrtag.sonarr[data-tag="1"]').dispatchEvent('change');
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const sys = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']?.arr);
      check('Folders + tags saved for the house', sys?.person === gKey && sys?.sonarr?.folders?.[gKey] === '/data/tv-kids' && sys?.sonarr?.tags?.['1']?.name === 'Auto Download', JSON.stringify(sys));
      await page.keyboard.press('Escape'); await settled(page);
      await page.evaluate(() => window.dash.el.go('media')); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      await search(page);
      await pop(page, 'Puddle');
      const bar = await p.locator('#addpop .who button').evaluateAll((bs) => bs.map((b) => b.title));
      check('Add: the person bar is Family + each person’s avatar, the default preselected', bar[0] === 'Family' && bar.length === who.length && (await p.locator('#addpop .who button').first().textContent()).trim() === 'Family'
        && await p.locator('#addpop .who button.wbtn:not(.fam) .av').count() === who.length - 1 && await p.locator('#addpop .who button[aria-pressed="true"]').getAttribute('title') === gName, bar.join('|'));
      check('Add: only named tags show as chips', (await p.locator('#addpop .tagchip').allTextContents()).map((t) => t.trim()).join('|') === 'Auto Download');
      await p.locator('#addpop .tagchip').click();
      await popAdd(page);
      let d = (await sent(page, 'family_dash_sonarr_add'))[0] ?? {};
      check('Add: the person’s folder and the chosen tag ids are sent', d.root === '/data/tv-kids' && JSON.stringify(d.tags) === '[1]', JSON.stringify(d));
      await add(page, 'Garden', () => p.locator('#addpop .who button.fam').click());
      d = (await sent(page, 'family_dash_sonarr_add'))[1] ?? {};
      check('Add: Family → Family’s folder (the first, unset)', d.root === '/data/tv', JSON.stringify(d));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await search(page);
      await pop(page, 'Owl Post');
      check('Add a movie: no tag chips when none of Radarr’s are named', await p.locator('#addpop .tagchip').count() === 0);
      await page.close();
    }
    {
      const { page } = await lib(kid, 'TV', undefined, { arr: { quality: 'hd', sonarr: { tags: { '2': 'Kids' } }, radarr: {} } });
      await search(page);
      const p = panel(page);
      await add(page, 'Puddle', async () => { await p.locator('#addpop .tagchip').click(); await p.locator('#addpop .who button').last().click(); });
      check('Add (kid): picking a person and tags isn’t locked; only the rating gate is', JSON.stringify((await sent(page, 'family_dash_sonarr_add'))[0]?.tags) === '[2]' && await p.locator('dash-modal .keys').count() === 0);
      await page.close();
    }
    { // Refresh (v0.20)
      const { page } = await lib('?sun=up&arr=1');
      const p = panel(page);
      const n0 = (await sent(page, 'family_dash_sonarr_series')).length;
      check('Refresh: a button on TV, next to Add', await p.locator('.mediah button.arrrefresh').count() === 1 && await p.locator('.mediah button.arrrefresh + button.arradd').count() === 1);
      await p.locator('.mediah button.arrrefresh').click(); await settled(page);
      check('Refresh: reads the library and queue again', await until(async () => (await sent(page, 'family_dash_sonarr_series')).length === n0 + 1 && !(await p.locator('.mediah button.arrrefresh').isDisabled())));
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      const m0 = (await sent(page, 'family_dash_radarr_movies')).length;
      await p.locator('.mediah button.arrrefresh').click(); await settled(page);
      check('Refresh: on Movies too', await until(async () => (await sent(page, 'family_dash_radarr_movies')).length === m0 + 1));
      await search(page);
      const a0 = (await sent(page, 'family_dash_radarr_movies')).length;
      await add(page, 'Owl Post');
      const reads = async () => (await sent(page, 'family_dash_radarr_movies')).length;
      await until(async () => await reads() === a0 + 1);
      const a1 = await reads();
      await advance(page, 3000); // the second reload comes a few seconds later (page time)
      const a2 = await reads();
      check('After an add: the library reloads right away and again a few seconds later', a1 === a0 + 1 && a2 === a0 + 2, `${a0} ${a1} ${a2}`);
      await page.close();
    }
    // v0.20: tag modes
    const modes = { arr: { quality: 'hd', sonarr: { tags: { '1': { name: 'Auto', mode: 'optional' }, '2': { name: 'Kids', mode: 'preselect' }, '5': { name: 'Upgrade', mode: 'always' }, '9': { name: 'Gone', mode: 'always' } } }, radarr: {} } };
    for (const who of ['?sun=up&arr=1', kid]) {
      const { page } = await lib(who, 'TV', undefined, modes);
      await search(page);
      const p = panel(page);
      const k = who === kid ? ' (kid)' : '';
      await pop(page, 'Puddle');
      const chips = (await p.locator('#addpop .tagchip').allTextContents()).map((t) => t.trim());
      check(`Tag modes${k}: chips are Optional + Pre-selected only (Always and deleted tags hidden)`, await until(async () => chips.join('|') === 'Auto|Kids'), chips.join('|'));
      check(`Tag modes${k}: Pre-selected starts on, Optional off`, await until(async () => await p.locator('#addpop .tagchip', { hasText: 'Kids' }).getAttribute('aria-pressed') === 'true'
        && await p.locator('#addpop .tagchip', { hasText: 'Auto' }).getAttribute('aria-pressed') === 'false'));
      await popAdd(page);
      check(`Tag modes${k}: Always is sent with the Pre-selected one; never a deleted tag`, JSON.stringify((await sent(page, 'family_dash_sonarr_add'))[0]?.tags) === '[5,2]', JSON.stringify((await sent(page, 'family_dash_sonarr_add'))[0]));
      await add(page, 'Garden', () => p.locator('#addpop .tagchip', { hasText: 'Kids' }).click());
      check(`Tag modes${k}: Pre-selected can be unticked (no PIN); Always still sent`, JSON.stringify((await sent(page, 'family_dash_sonarr_add'))[1]?.tags) === '[5]' && await p.locator('dash-modal .keys').count() === 0);
      await page.close();
    }
    {
      const { page } = await lib('?sun=up&arr=1&arrold=019', 'TV', undefined, modes);
      await search(page);
      const p = panel(page);
      await pop(page, 'Puddle');
      const chips = await p.locator('#addpop .tagchip').count();
      await popAdd(page);
      const d = (await sent(page, 'family_dash_sonarr_add'))[0];
      check('Tag modes, v0.19.0 package (no tag list): no chips, no tags sent, the add goes ahead', d && !('tags' in d) && chips === 0, JSON.stringify(d));
      await page.close();
    }
    { // Settings: the mode bar per tag, only once named
      const { page } = await open('?sun=up&arr=1');
      const p = panel(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal .seg.tagmode.sonarr').first().waitFor(); await settled(page);
      const bar = p.locator('dash-modal .seg.tagmode.sonarr[data-tag="2"]');
      check('Tag modes (Settings): Optional · Pre-selected · Always, off until the tag has a name', (await bar.locator('button').allTextContents()).join('|') === 'Optional|Pre-selected|Always' && await bar.locator('button').first().isDisabled());
      await p.locator('dash-modal input.arrtag.sonarr[data-tag="2"]').fill('Kids'); await p.locator('dash-modal input.arrtag.sonarr[data-tag="2"]').dispatchEvent('change');
      check('Tag modes (Settings): named → Optional', await bar.locator('button.m-optional').getAttribute('aria-pressed') === 'true' && !(await bar.locator('button.m-always').isDisabled()));
      await bar.locator('button.m-always').click();
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const sys = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']?.arr);
      check('Tag modes (Settings): saved as {name, mode}', JSON.stringify(sys?.sonarr?.tags?.['2']) === '{"name":"Kids","mode":"always"}', JSON.stringify(sys?.sonarr?.tags));
      // Quality table: rows 4K / HD / SD, Make default only where a profile is set.
      const rows = (await p.locator('dash-modal .qualtab tbody th').allTextContents()).map((t) => t.trim());
      check('Quality table: rows 4K, HD, SD; HD defaults to "The first profile", SD/4K to "Not offered"', rows.join('|') === '4K|HD|SD'
        && (await p.locator('dash-modal select.arrhd.sonarr option').first().textContent()) === 'The first profile' && (await p.locator('dash-modal select.arrsd.sonarr option').first().textContent()) === 'Not offered', rows.join('|'));
      check('Quality table: ✓ Default on HD; SD and 4K can’t be default until mapped', await p.locator('dash-modal .arrdefq.qhd').getAttribute('aria-pressed') === 'true'
        && await p.locator('dash-modal .arrdefq.qsd').isDisabled() && await p.locator('dash-modal .arrdefq.q4k').isDisabled());
      await p.locator('dash-modal select.arrsd.sonarr').selectOption({ label: 'SD' });
      await p.locator('dash-modal .arrdefq.qsd').click();
      check('Quality table: map SD, Make default moves the ✓', await p.locator('dash-modal .arrdefq.qsd').getAttribute('aria-pressed') === 'true' && await p.locator('dash-modal .arrdefq[aria-pressed="true"]').count() === 1);
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const s2 = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']?.arr);
      check('Quality table: SD profile and SD default saved', s2?.quality === 'sd' && s2?.sonarr?.sd === 8, JSON.stringify(s2));
      await page.close();
    }
    // v0.20: SD; the bar lists only mapped tiers, per app
    const sdq = { arr: { quality: 'sd', sonarr: { sd: 8, hd: 4, uhd: 7 }, radarr: { hd: 1 } } };
    {
      const { page } = await lib('?sun=up&arr=1', 'TV', undefined, sdq);
      await search(page);
      const p = panel(page);
      await pop(page, 'Puddle');
      const bar = (await p.locator('#addpop .seg.qual button').allTextContents()).map((t) => t.trim());
      check('SD: the Add bar lists SD | HD | 4K when all are mapped, SD (the default) picked', bar.join('|') === 'SD|HD|4K' && await p.locator('#addpop .seg.qual button.qsd').getAttribute('aria-pressed') === 'true', bar.join('|'));
      await popAdd(page);
      check('SD: adds with the SD profile', (await sent(page, 'family_dash_sonarr_add'))[0]?.profile_id === 8);
      await page.keyboard.press('Escape'); await settled(page);
      await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await settled(page);
      check('SD: the show sheet lists the mapped tiers, HD picked', (await p.locator('dash-modal .showqual button').allTextContents()).map((t) => t.trim()).join('|') === 'SD|HD|4K'
        && await p.locator('dash-modal .showqual button.qhd').getAttribute('aria-checked') === 'true');
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await search(page);
      await pop(page, 'Owl Post');
      check('SD: Radarr with only HD → just the label, no bar; adds in HD (nearest)', await p.locator('#addpop .seg.qual').count() === 0 && (await p.locator('#addpop .qone').textContent()).trim() === 'HD');
      await page.close();
    }
    {
      const { page } = await lib(kid, 'TV', undefined, sdq);
      await search(page);
      const p = panel(page);
      await pop(page, 'Puddle');
      await p.locator('#addpop .seg.qual button.q4k').click(); await settled(page);
      check('SD (kid): picking another tier is allowed (🔒 on it, no PIN yet)', await p.locator('dash-modal .keys').count() === 0 && await p.locator('#addpop .seg.qual button.q4k svg').count() === 1
        && await p.locator('#addpop .seg.qual button.qsd svg').count() === 0);
      await popAdd(page, 500);
      check('SD (kid): another tier is still locked behind the PIN, at Add', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_add')).length);
      await page.close();
    }
    {
      const { page } = await lib('?sun=up&arr=1&arrold=1');
      const p = panel(page);
      check('Older package: no Add button', await p.locator('button.arradd').count() === 0);
      await page.evaluate(() => window.dash.el.go('now')); await settled(page);
      await p.locator('button.gear').click(); await settled(page);
      check('Older package: Settings says to run the installer line again', await p.locator('dash-modal .arrnew').count() === 1 && /--arr/.test(await p.locator('dash-modal .arrnew + .cmdbox').textContent()) && await p.locator('dash-modal select.arruhd').count() === 0);
      await page.close();
    }
    {
      const { page } = await open('?sun=up&arr=1');
      const p = panel(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal select.arruhd.sonarr').waitFor(); await settled(page);
      let opts;
      check('Settings: the 4K choice lists Sonarr’s own profiles', await until(async () => { opts = await p.locator('dash-modal select.arruhd.sonarr option').allTextContents(); return opts.includes('Ultra-HD') && opts.includes('Not offered'); }), opts.join('|'));
      await p.locator('dash-modal select.kidlimit').selectOption('3');
      await p.locator('dash-modal button.save-kids').click(); await settled(page);
      await p.locator('dash-modal select.arruhd.sonarr').selectOption({ label: 'Ultra-HD' });
      await p.locator('dash-modal select.arrfold.sonarr[data-person="everyone"]').selectOption('/data/tv');
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const sys = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']);
      check('Settings: kids’ limit and 4K profile + folder saved for the house', sys?.kids?.limit === 3 && sys?.arr?.sonarr?.uhd === 7 && sys?.arr?.sonarr?.root === '/data/tv', JSON.stringify(sys));
      await page.close();
    }
  }
});


// 41b. Add popover (v0.21): the choices per result, what it remembers, nothing passes through it, the kid gate at the tap
await block('41b. Add popover (v0.21): the choices per result, what it remembers, nothing passes through it, the kid gate at the tap', async () => {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function lib(qs, tab = 'TV', vp = { width: 1097, height: 617 }, sys = null, touch = false) {
      const page = await browser.newPage({ viewport: vp, hasTouch: touch });
      const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
      page.on('console', (m) => logs.push(m.text()));
      await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await page.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(page);
      if (sys) { await page.evaluate((v) => window.dash.sysSet('family-dash-settings', v), sys); await settled(page); }
      await page.evaluate(() => window.dash.el.go('media'));
      await settled(page);
      await panel(page).locator('.mediah [role=tab]', { hasText: tab }).click();
      await postersLoaded(page);
      return { page };
    }
    const search = async (page, term = '*') => {
      const p = panel(page);
      await p.locator('button.arradd').click(); await settled(page);
      await p.locator('dash-modal input.arrq').fill(term); await p.locator('dash-modal .addsearch button').click(); await settled(page);
    };
    const row = (page, name) => panel(page).locator('dash-modal .frow', { hasText: name });
    const pop = async (page, name) => { await row(page, name).locator('button.addbtn').click(); await settled(page); };
    const open1 = (page) => panel(page).locator('#addpop:popover-open').count();
    const pressed = (page) => panel(page).locator('#addpop [aria-pressed="true"]').evaluateAll((bs) => bs.map((b) => b.title || b.textContent.trim()));
    const sent = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).map((x) => x[1]), cmd);
    const nCalls = (page) => page.evaluate(() => window.__ARR__.calls.length);
    const keys = (page) => page.evaluate(() => window.dash.el.whoList().map((w) => w.key));
    const tagCfg = { '1': { name: 'Auto', mode: 'optional' }, '2': { name: 'Kids', mode: 'preselect' }, '5': { name: 'Up', mode: 'always' } };
    const q4 = (person = undefined) => ({ arr: { quality: 'hd', person, sonarr: { hd: 4, uhd: 7, tags: tagCfg }, radarr: { hd: 1, uhd: 5 } } });
  
    for (const vp of [{ width: 1280, height: 800 }, { width: 1097, height: 617 }]) {
      const at = `${vp.width}×${vp.height}`;
      const { page } = await lib('?sun=up&arr=1&view=media', 'TV', vp);
      const p = panel(page);
      await search(page);
      check(`Add popover ${at}: the sheet is search + results (no options row)`, await until(async () => await p.locator('dash-modal .addopts').count() === 0 && await p.locator('dash-modal .frow').count() === 6));
      const b = await row(page, 'Garden Gnome').locator('button.addbtn').boundingBox();
      await pop(page, 'Garden Gnome');
      const r = await p.locator('#addpop').boundingBox();
      const gap = Math.max(0, r.x - (b.x + b.width), b.x - (r.x + r.width), r.y - (b.y + b.height), b.y - (r.y + r.height));
      check(`Add popover ${at}: Add opens it, by its button (≤ 48 px) and inside the screen`, await until(async () => await open1(page) === 1 && gap <= 48
        && r.x >= 0 && r.y >= 0 && r.x + r.width <= vp.width && r.y + r.height <= vp.height), JSON.stringify({ b, r }));
      check(`Add popover ${at}: the first control has focus`, await until(async () => await page.evaluate(() => window.dash.el.shadowRoot.activeElement === window.dash.el.shadowRoot.querySelector('#addpop button'))));
      await page.close();
    }
    { // the For bar with Family + 4 people stays on one row in the 420 px popover
      const { page } = await lib('?sun=up&arr=1&people=4');
      await search(page);
      await pop(page, 'Garden');
      const tops = await panel(page).locator('#addpop .who button').evaluateAll((bs) => bs.map((x) => x.offsetTop));
      check('Add popover 1097×617: the For bar (Family + 4 people) fits on one row', tops.length === 5 && tops.every((t) => t === tops[0]), tops.join(','));
      await page.close();
    }
    { // defaults, then the memory while the sheet stays open
      const probe = await lib('?sun=up&arr=1');
      const k = await keys(probe.page);
      await probe.page.close();
      const { page } = await lib('?sun=up&arr=1', 'TV', undefined, q4(k[1]));
      const p = panel(page);
      const names = await page.evaluate(() => window.dash.el.whoList().map((w) => w.name));
      await search(page);
      await pop(page, 'Puddle');
      check('Add popover: defaults pressed (the house person, First season, HD, Pre-selected tag); Always has no chip', (await pressed(page)).join('|') === `${names[1]}|First season|HD|Kids`
        && (await p.locator('#addpop .tagchip').allTextContents()).map((t) => t.trim()).join('|') === 'Auto|Kids', (await pressed(page)).join('|'));
      const other = names.length > 2 ? 2 : 0;
      await p.locator('#addpop .who button').nth(other).click();
      await p.locator('#addpop .seg button', { hasText: 'Every episode' }).click();
      await p.locator('#addpop .seg.qual button.q4k').click();
      await p.locator('#addpop .tagchip', { hasText: 'Auto' }).click();
      await p.locator('#addpop button.popadd').click(); await settled(page);
      let d;
      check('Add popover: the add carries the picks', await until(async () => { d = (await sent(page, 'family_dash_sonarr_add'))[0] ?? {}; return d.monitor === 'all' && d.profile_id === 7 && JSON.stringify(d.tags) === '[5,2,1]'; }), JSON.stringify(d));
      const want = `${names[other]}|Every episode|4K|Auto|Kids`;
      await pop(page, 'Garden');
      check('Add popover: the next result’s popover remembers the picks', (await pressed(page)).join('|') === want, (await pressed(page)).join('|'));
      await p.locator('#addpop .seg.qual button.qhd').click();
      await p.locator('#addpop button.popcancel').click(); await settled(page);
      check('Add popover: Cancel closes it and returns focus to the row’s Add', await until(async () => await open1(page) === 0 && await page.evaluate(() => window.dash.el.shadowRoot.activeElement?.classList.contains('addbtn'))));
      await pop(page, 'Garden');
      check('Add popover: Cancel leaves the memory alone', (await pressed(page)).join('|') === want, (await pressed(page)).join('|'));
      await page.keyboard.press('Escape'); await settled(page);
      check('Add popover: Esc closes only the popover', await open1(page) === 0 && await p.locator('dash-modal .addsheet').count() === 1);
      await p.locator('dash-modal input.arrq').fill('a'); await p.locator('dash-modal .addsearch button').click(); await settled(page);
      await pop(page, 'Garden');
      check('Add popover: a new search keeps the memory', (await pressed(page)).join('|') === want, (await pressed(page)).join('|'));
      await page.evaluate(() => { const b = window.dash.el.shadowRoot.querySelector('dash-modal').shadowRoot.querySelector('.body'); b.scrollTop += 40; b.dispatchEvent(new Event('scroll')); });
      await settled(page);
      check('Add popover: a scroll of the sheet closes it', await open1(page) === 0 && await p.locator('dash-modal .addsheet').count() === 1);
      await page.keyboard.press('Escape'); await settled(page);
      await search(page);
      await pop(page, 'Garden');
      check('Add popover: the sheet opened fresh → the house defaults again', (await pressed(page)).join('|') === `${names[1]}|First season|HD|Kids`, (await pressed(page)).join('|'));
      await page.close();
    }
    for (const [form, vp, touch] of [['tablet', { width: 1097, height: 617 }, false], ['phone', { width: 390, height: 844 }, true]]) {
      const { page } = await lib('?sun=up&arr=1', 'TV', vp, null, touch);
      const p = panel(page);
      await search(page);
      const tapAt = async (x, y) => { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await settled(page); };
      const openOn = async (n) => { const l = row(page, n).locator('button.addbtn'); if (touch) await l.tap(); else await l.click(); await settled(page); };
      await openOn('Garden');
      const c0 = await nCalls(page);
      const ob = await row(page, 'Iron Coast').locator('button.addbtn').boundingBox();
      const pr = await p.locator('#addpop').boundingBox();
      const covered = ob.y + 10 >= pr.y && ob.y + 10 <= pr.y + pr.height && ob.x + 10 >= pr.x && ob.x + 10 <= pr.x + pr.width;
      await tapAt(covered ? 8 : ob.x + 10, covered ? 8 : ob.y + 10);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check(`Add popover (${form}): a tap on another row’s Add only closes it (no second popover, nothing sent)`, await until(async () => await open1(page) === 0 && await nCalls(page) === c0 && await p.locator('dash-modal .addsheet').count() === 1));
      await openOn('Garden');
      await tapAt(4, Math.round(vp.height / 2));
      check(`Add popover (${form}): a tap at the dialog’s edge closes the popover, the Add sheet stays`, await until(async () => await open1(page) === 0 && await p.locator('dash-modal .addsheet').count() === 1));
      await openOn('Garden');
      const sb = await p.locator('dash-modal .addsearch button').boundingBox();
      const l0 = (await sent(page, 'family_dash_sonarr_lookup')).length;
      await tapAt(sb.x + sb.width / 2, sb.y + sb.height / 2);
      await advance(page, 500); // longer than the mock's 250 ms service delay, so a lookup that should not happen has been sent
      check(`Add popover (${form}): a tap on Search only closes it (no lookup)`, await until(async () => await open1(page) === 0) && (await sent(page, 'family_dash_sonarr_lookup')).length === l0);
      await openOn('Garden');
      const tap = await page.evaluate(() => parseFloat(getComputedStyle(window.dash.el).getPropertyValue('--tap')));
      let hs;
      check(`Add popover (${form}): every button is at least --tap (${tap}) tall`, await until(async () => { hs = await p.locator('#addpop button').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height)); return hs.length > 3 && hs.every((h) => h >= tap - 0.5) && (form === 'tablet' ? tap === 56 : tap >= 44); }), hs.join(','));
      if (form === 'phone') {
        const r = await p.locator('#addpop').boundingBox();
        check('Add popover (phone): a bottom sheet the width of the screen', Math.abs(r.y + r.height - vp.height) < 1 && Math.abs(r.width - vp.width) < 1, JSON.stringify(r));
      }
      await page.close();
    }
    const kid = '?sun=up&arr=1&user=kiosk&pins=1';
    {
      const { page } = await lib(kid, 'TV', undefined, q4());
      const p = panel(page);
      await search(page);
      await pop(page, 'Puddle');
      check('Add popover (kid): 🔒 only on the tiers other than the default', await p.locator('#addpop .seg.qual button.q4k svg').count() === 1 && await p.locator('#addpop .seg.qual button.qhd svg').count() === 0);
      await p.locator('#addpop .seg.qual button.q4k').click(); await settled(page);
      check('Add popover (kid): a TV-Y with 4K → Add says Grown-up', /Grown-up/.test(await p.locator('#addpop button.popadd').textContent()));
      await p.locator('#addpop button.popadd').click(); await settled(page);
      check('Add popover (kid): the PIN pad, no add sent, the popover gone', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_add')).length && await open1(page) === 0);
      await type(page, PIN); await settled(page);
      let d;
      check('Add popover (kid): after the PIN, back on the results, added with 4K’s profile', await until(async () => { d = (await sent(page, 'family_dash_sonarr_add'))[0] ?? {}; return d.tvdb_id === 9001 && d.profile_id === 7 && await p.locator('dash-modal .frow').count() === 6 && /Added ✓/.test(await row(page, 'Puddle').textContent()); }), JSON.stringify(d));
      await pop(page, 'Garden');
      check('Add popover (kid): the memory survives the PIN (4K still picked)', await p.locator('#addpop .seg.qual button.q4k').getAttribute('aria-pressed') === 'true');
      await page.close();
    }
    {
      const { page } = await lib(kid, 'TV', undefined, q4());
      const p = panel(page);
      await search(page);
      await pop(page, 'Puddle');
      await p.locator('#addpop button.popadd').click(); await settled(page);
      check('Add popover (kid): a TV-Y with the default tier is added with no PIN', await until(async () => (await sent(page, 'family_dash_sonarr_add'))[0]?.profile_id === 4 && await p.locator('dash-modal .keys').count() === 0));
      await pop(page, 'Night Shift');
      await p.locator('#addpop button.popadd').click(); await settled(page);
      check('Add popover (kid): TV-14 → the PIN pad first', await until(async () => await padKeys(p) === 11 && (await sent(page, 'family_dash_sonarr_add')).length === 1));
      await type(page, PIN); await settled(page);
      check('Add popover (kid): TV-14 added after the PIN', await until(async () => (await sent(page, 'family_dash_sonarr_add'))[1]?.tvdb_id === 9003));
      await page.close();
    }
    { // adult mode ends while the popover is open: the lock is worked out at the tap
      const { page } = await lib(`${kid}&adultms=2000`, 'TV', undefined, q4());
      const p = panel(page);
      await grownUp(page);
      await search(page);
      await pop(page, 'Garden');
      await p.locator('#addpop .seg.qual button.q4k').click(); await settled(page);
      check('Add popover (expiry): in adult mode 4K shows no lock', await p.locator('#addpop .seg.qual button svg').count() === 0 && !/Grown-up/.test(await p.locator('#addpop button.popadd').textContent()));
      await advance(page, 2500); // page time: adult mode runs out
      await p.locator('#addpop button.popadd').click(); await settled(page);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Add popover (expiry): adult mode ran out → Add asks for the PIN, nothing sent', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_add')).length);
      await type(page, PIN); await settled(page);
      check('Add popover (expiry): added with 4K after the PIN', await until(async () => (await sent(page, 'family_dash_sonarr_add'))[0]?.profile_id === 7));
      await advance(page, 2500); // page time: adult mode runs out
      await pop(page, 'Puddle');
      check('Add popover (memory + kid): 4K remembered, with its 🔒', await p.locator('#addpop .seg.qual button.q4k').getAttribute('aria-pressed') === 'true' && await p.locator('#addpop .seg.qual button.q4k svg').count() === 1);
      await p.locator('#addpop button.popadd').click(); await settled(page);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Add popover (memory + kid): the PIN again, nothing sent', await padKeys(p) === 11 && (await sent(page, 'family_dash_sonarr_add')).length === 1);
      await page.close();
    }
  }
});


// 42. TV & Movies: search and A–Z (v0.21)
await block('42. TV & Movies: search and A–Z (v0.21)', async () => {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function lib(qs, vp = { width: 1097, height: 617 }, touch = false, tab = 'TV') {
      const page = await browser.newPage({ viewport: vp, hasTouch: touch });
      await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await page.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(page);
      await page.evaluate(() => window.dash.el.go('media'));
      await settled(page);
      await panel(page).locator('.mediah [role=tab]', { hasText: tab }).click();
      await postersLoaded(page);
      return page;
    }
    const titles = (page) => panel(page).locator('button.poster b').allTextContents();
    const big = '?sun=up&arr=big';
    for (const [form, vp, touch] of [['1280', { width: 1280, height: 800 }, false], ['1097', { width: 1097, height: 617 }, false], ['phone', { width: 390, height: 844 }, true]]) {
      const page = await lib(big, vp, touch);
      const p = panel(page);
      const q = p.locator('input.libq');
      const az0 = await p.locator('.azstrip').boundingBox();
      await q.fill('quiet'); await settled(page);
      const t1 = await titles(page);
      check(`Search (${form}): "quiet" keeps only titles with it`, t1.length >= 3 && t1.every((t) => /quiet/i.test(t)), t1.join('|'));
      const az1 = await p.locator('.azstrip').boundingBox();
      check(`Search (${form}): typing doesn't move or resize the A–Z column`, !!az0 && Math.abs(az0.x - az1.x) < 1 && Math.abs(az0.width - az1.width) < 1);
      check(`Search (${form}): letters missing from the results are dimmed`, await p.locator('.azstrip button[aria-label="Jump to Q"]').getAttribute('aria-disabled') === 'false'
        && await p.locator('.azstrip button[aria-label="Jump to B"]').getAttribute('aria-disabled') === 'true');
      await p.locator('button.libx').click(); await settled(page);
      check(`Search (${form}): × clears and puts the cursor back`, await q.inputValue() === '' && await page.evaluate(() => window.dash.el.shadowRoot.activeElement?.classList.contains('libq')) && (await titles(page)).length > 100);
      await q.fill('emile'); await settled(page);
      check(`Search (${form}): "emile" finds "Émile’s Garden"`, (await titles(page)).join('|') === 'Émile’s Garden');
      await q.fill('zzzz'); await settled(page);
      check(`Search (${form}): nothing → "Nothing matches" with Clear`, /Nothing matches “zzzz”/.test(await p.locator('.posters .empty').textContent()) && await p.locator('.posters .empty button.libclear').count() === 1);
      await p.locator('.posters .empty button.libclear').click(); await settled(page);
      await q.fill('harbor'); await p.locator('button.missonly').click(); await settled(page);
      check(`Search (${form}): search + Missing only = both`, (await titles(page)).join('|') === 'Harbor Lights', (await titles(page)).join('|'));
      await p.locator('button.missonly').click(); await p.locator('button.libx').click(); await settled(page);
      await page.evaluate(() => scrollTo(0, 900)); await settled(page); // the strip stuck at the top (on a phone, clear of the rail)
      const qb = await p.locator('.azstrip button[aria-label="Jump to Q"]').boundingBox();
      if (touch) await page.touchscreen.tap(qb.x + qb.width / 2, qb.y + qb.height / 2); else await page.mouse.click(qb.x + qb.width / 2, qb.y + qb.height / 2);
      await settled(page);
      const qp = p.locator('.poster[data-az="q"]');
      const qr = await qp.boundingBox();
      check(`A–Z (${form}): a tap on Q switches to A–Z and puts the first Q title at the top`, (await p.locator('.libsort button[aria-pressed="true"]').textContent()).trim() === 'A–Z'
        && /^(the |a |an )?q/i.test(await qp.locator('b').textContent()) && Math.abs(qr.y - 12) <= 4, `${await qp.locator('b').textContent()} @${qr?.y}`);
      const w = (await p.locator('.azstrip').boundingBox()).width;
      check(`A–Z (${form}): the strip is wide enough (${touch ? '≥ 44' : '≥ 56'})`, w >= (touch ? 44 : 56) - 0.5, String(w));
      if (touch) {
        const sb = await p.locator('.azstrip').boundingBox();
        const rail = await p.locator('nav.rail').boundingBox();
        check('A–Z (phone): the stuck strip ends above the bottom rail', sb.y + sb.height <= rail.y + 0.5, JSON.stringify({ sb, rail }));
      }
      const a = await p.locator('.azstrip button[aria-label="Jump to A"]').boundingBox();
      const m = await p.locator('.azstrip button[aria-label="Jump to M"]').boundingBox();
      if (touch) {
        const cdp = await page.context().newCDPSession(page);
        const pt = (y) => [{ x: a.x + a.width / 2, y }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(a.y + a.height / 2) });
        await settled(page);
        check('A–Z (phone): the big bubble shows as the finger goes down', (await p.locator('.azbubble').textContent().catch(() => '')).trim() === 'A');
        for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(a.y + a.height / 2 + ((m.y - a.y) * i) / 8) }); await settled(page); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await settled(page);
        check(`A–Z (${form}): the big bubble shows on pointerdown`, (await p.locator('.azbubble').textContent().catch(() => '')).trim() === 'A');
        await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2, { steps: 8 }); await page.mouse.up();
      }
      await settled(page);
      const mr = await p.locator('.poster[data-az="m"]').boundingBox();
      check(`A–Z (${form}): a drag from A to M lands on M; still on Media (no swipe); the bubble goes`, Math.abs(mr.y - 12) <= 4 && await page.evaluate(() => window.dash.el.view) === 'media' && await p.locator('.azbubble').count() === 0, String(mr?.y));
      await p.locator('.libsort button', { hasText: 'To do first' }).click(); await settled(page);
      check(`A–Z (${form}): "To do first" goes back to the old order`, (await titles(page))[0] === 'Backyard Rangers', (await titles(page))[0]);
      if (touch) {
        const y0 = await page.evaluate(() => scrollY);
        const pb = await p.locator('button.poster').nth(4).boundingBox();
        const cdp = await page.context().newCDPSession(page);
        const at = (y) => [{ x: pb.x + pb.width / 2, y }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(pb.y + 100) });
        for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(pb.y + 100 - i * 40) }); await settled(page); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await settled(page);
        check('A–Z (phone): a touch scroll from a poster still scrolls the page', await page.evaluate(() => scrollY) > y0 + 50);
      }
      if (form === '1097') {
        await page.evaluate(() => scrollTo(0, 0));
        await q.focus(); await settled(page);
        const r = await q.boundingBox();
        const vv = await page.evaluate(() => ({ h: visualViewport.height, t: visualViewport.offsetTop }));
        check('Search (1097×617): the search box is in view when focused (above a touch keyboard)', r.y >= vv.t && r.y + r.height <= vv.t + vv.h / 2, JSON.stringify({ r, vv }));
      }
      await page.close();
    }
    {
      const page = await lib(`${big}`, { width: 1097, height: 617 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const p = panel(page);
      const a = await p.locator('.azstrip button[aria-label="Jump to A"]').boundingBox();
      await page.mouse.move(a.x + 20, a.y + 5); await page.mouse.down(); await settled(page);
      const tr = await p.locator('.azbubble').evaluate((el) => [getComputedStyle(el).transitionDuration, getComputedStyle(el).animationName].join(' '));
      await page.mouse.up();
      check('A–Z: the bubble has no transition or animation (reduced motion)', /^0s none$/.test(tr), tr);
      await page.close();
    }
    {
      const page = await lib('?sun=up&arr=1');
      check('A–Z: a library under 20 titles has no strip', await panel(page).locator('.azstrip').count() === 0 && await panel(page).locator('input.libq').count() === 1);
      await page.close();
    }
  }
});


// 43. TV & Movies: the show sheet and Watching (v0.22), against a mock where season and episode flags are separate
await block('43. TV & Movies: the show sheet and Watching (v0.22), against a mock where season and episode flags are separate', async () => {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function lib(qs, tab = 'TV', vp = { width: 1097, height: 617 }, sys = null) {
      const page = await browser.newPage({ viewport: vp });
      const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
      page.on('console', (m) => logs.push(m.text()));
      await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await page.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(page);
      if (sys) { await page.evaluate((v) => window.dash.sysSet('family-dash-settings', v), sys); await settled(page); }
      await page.evaluate(() => window.dash.el.go('media'));
      await settled(page);
      await panel(page).locator('.mediah [role=tab]', { hasText: tab }).click();
      await postersLoaded(page);
      return page;
    }
    const show = async (page, title) => { await panel(page).locator('button.poster', { hasText: title }).click(); await sheetLoaded(page); };
    const sent = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).map((x) => x[1]), cmd);
    const dialog = (page) => page.evaluate(() => { const m = window.dash.el.shadowRoot.querySelector('dash-modal'); const d = m?.shadowRoot.querySelector('dialog'); const b = m?.shadowRoot.querySelector('.body');
      return d ? { ...JSON.parse(JSON.stringify(d.getBoundingClientRect())), bodyScrolls: b.scrollHeight > b.clientHeight + 1, headerShown: getComputedStyle(m.shadowRoot.querySelector('header')).display !== 'none' } : null; });
    const toggle = (page, n) => panel(page).locator(`dash-modal button.watch[aria-label^="Season ${n}:"]`);
    const s2 = [1021, 1022, 1023, 1024, 1025, 1026];
    const tags = { arr: { quality: 'hd', sonarr: { hd: 4, uhd: 7, tags: { '1': { name: 'Auto', mode: 'optional' }, '2': { name: 'Kids', mode: 'always' } } }, radarr: { hd: 1, uhd: 5 } } };
    for (const [form, vp] of [['1280', { width: 1280, height: 800 }], ['1097', { width: 1097, height: 617 }], ['phone', { width: 390, height: 844 }]]) {
      const page = await lib('?sun=up&arr=1', 'TV', vp, tags);
      const p = panel(page);
      await show(page, 'Harbor Lights');
      const head = (await p.locator('dash-modal .showhead').textContent()).replace(/\s+/g, ' ');
      check(`Show sheet (${form}): title, when it airs, the family folder, its named tags`, await until(async () => /Harbor Lights/.test(head) && /2 seasons/.test(head) && /In the family folder/.test(head)
        && (await p.locator('dash-modal .itag').allTextContents()).join('|') === 'Auto|Kids'), head);
      const d = await dialog(page);
      check(`Show sheet (${form}): its own 56 px close, no dialog header`, await until(async () => !d.headerShown && await p.locator('dash-modal .showhead button.x[aria-label="Close"]').count() === 1
        && (await p.locator('dash-modal .showhead button.x').boundingBox()).height >= 56 - 0.5));
      if (form === 'phone') check('Show sheet (phone): full screen', await until(async () => Math.abs(d.width - 390) < 1 && Math.abs(d.height - 844) < 1), JSON.stringify(d));
      else {
        const f = await p.locator('dash-modal button.findshow').boundingBox();
        check(`Show sheet (${form}): fits the screen; only the seasons scroll; the main button shows`, await until(async () => d.y + d.height <= vp.height + 0.5 && !d.bodyScrolls && f.y + f.height <= d.y + d.height + 0.5), JSON.stringify(d));
      }
      const tap = await page.evaluate(() => parseFloat(getComputedStyle(window.dash.el).getPropertyValue('--tap')));
      let hs;
      check(`Show sheet (${form}): taps at least --tap`, await until(async () => { hs = await p.locator('dash-modal button.watch, dash-modal button.findshow, dash-modal .showhead button.x').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height)); return hs.length >= 4 && hs.every((h) => h >= tap - 0.5); }), hs.join(','));
      await page.keyboard.press('Escape'); await settled(page);
      check(`Show sheet (${form}): Esc closes it`, await until(async () => await p.locator('dash-modal').count() === 0));
      if (form === '1097') {
        await show(page, 'Harbor Lights');
        await page.mouse.click(20, 300); await settled(page);
        check('Show sheet: a tap on the backdrop closes it', await p.locator('dash-modal').count() === 0);
        const k = await page.evaluate(() => window.dash.el.whoList()[1]);
        await page.evaluate((key) => window.dash.sysSet('family-dash-settings', { arr: { quality: 'hd', sonarr: { folders: { [key]: '/data/tv' } }, radarr: {} } }), k.key);
        await settled(page);
        await show(page, 'Harbor Lights');
        check('Show sheet: a person’s folder → "In <name>’s folder"', new RegExp(`In ${k.name}’s folder`).test(await p.locator('dash-modal .whochip').textContent()));
      }
      await page.close();
    }
    { // the admin unwatches Season 2: the season flag AND its episodes; the missing ones go
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      check('Watching: Harbor Lights starts with 2 missing', /2 missing/.test(await p.locator('button.poster', { hasText: 'Harbor Lights' }).textContent()));
      await show(page, 'Harbor Lights');
      check('Watching: Season 2 reads Watching', await toggle(page, 2).getAttribute('aria-pressed') === 'true' && /Watching/.test(await toggle(page, 2).textContent()));
      await toggle(page, 2).click(); await until(async () => (await sent(page, 'family_dash_sonarr_set_season')).length > 0 && (await sent(page, 'family_dash_sonarr_set_episodes')).length > 0);
      const ss = (await sent(page, 'family_dash_sonarr_set_season')).at(-1) ?? {};
      const se = (await sent(page, 'family_dash_sonarr_set_episodes')).at(-1) ?? {};
      check('Watching (unwatch): set_season {series 1, season 2, false} and set_episodes with all Season 2 episodes, false', ss.series_id === 1 && ss.season === 2 && ss.monitored === false
        && JSON.stringify([...(se.episode_ids ?? [])].sort()) === JSON.stringify(s2) && se.monitored === false, JSON.stringify({ ss, se }));
      check('Watching (unwatch): the toggle reads Not watching; Season 2’s missing pills and the Find button are gone', await until(async () => await toggle(page, 2).getAttribute('aria-pressed') === 'false'
        && await p.locator('dash-modal .mep').count() === 0 && await p.locator('dash-modal button.findshow').count() === 0));
      await page.keyboard.press('Escape'); await settled(page);
      check('Watching (unwatch): the library no longer counts them missing', await until(async () => !/missing/.test(await p.locator('button.poster', { hasText: 'Harbor Lights' }).textContent())));
      await show(page, 'Harbor Lights');
      await toggle(page, 2).click(); await until(async () => (await sent(page, 'family_dash_sonarr_set_season')).length > 1 && (await sent(page, 'family_dash_sonarr_set_episodes')).length > 1);
      const ss2 = (await sent(page, 'family_dash_sonarr_set_season')).at(-1) ?? {};
      const se2 = (await sent(page, 'family_dash_sonarr_set_episodes')).at(-1) ?? {};
      check('Watching (re-watch): both calls with true; the missing ones come back', await until(async () => ss2.monitored === true && se2.monitored === true && await p.locator('dash-modal .mep').count() === 2
        && /Find the 2 missing/.test(await p.locator('dash-modal button.findshow').textContent())));
      await page.close();
    }
    { // control: a season-only payload must NOT clear the missing ones (the mock isn't lenient)
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      await page.evaluate(async () => { await window.dash.el.hass.callService('rest_command', 'family_dash_sonarr_set_season', { series_id: 1, season: 2, monitored: false }, undefined, false, true); await window.dash.el.loadArr(true); });
      await settled(page);
      await show(page, 'Harbor Lights');
      check('Watching (control): set_season alone leaves the 2 missing episodes missing', await until(async () => /Find the 2 missing/.test(await p.locator('dash-modal button.findshow').textContent()) && await p.locator('dash-modal .mep').count() === 2
        && await toggle(page, 2).getAttribute('aria-pressed') === 'false'));
      await page.close();
    }
    { // the kid-safe tablet: 🔒 both ways, the PIN, the sheet comes back, both calls
      const page = await lib('?sun=up&arr=1&user=kiosk&pins=1', 'TV', undefined, tags);
      const p = panel(page);
      await show(page, 'Backyard Rangers'); // on the HD profile
      check('Quality (kid): 🔒 only on the other tiers', await p.locator('dash-modal .showqual button.q4k svg').count() === 1 && await p.locator('dash-modal .showqual button.qhd svg').count() === 0
        && await p.locator('dash-modal .showqual [role=radiogroup] [role=radio][aria-checked="true"]').count() === 1);
      await page.keyboard.press('Escape'); await settled(page);
      await show(page, 'Harbor Lights');
      check('Watching (kid): the toggles show 🔒', await until(async () => await toggle(page, 2).locator('svg').count() === 1));
      await toggle(page, 2).click(); await settled(page);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Watching (kid): the PIN pad, nothing sent', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_set_season')).length);
      await type(page, PIN); await until(async () => (await sent(page, 'family_dash_sonarr_set_episodes')).length === 1);
      check('Watching (kid): after the PIN the sheet is back and both calls went', await p.locator('dash-modal .showhead').count() === 1
        && (await sent(page, 'family_dash_sonarr_set_season')).length === 1 && (await sent(page, 'family_dash_sonarr_set_episodes')).length === 1);
      await page.close();
    }
    {
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      await show(page, 'Paper Boats');
      check('Watching: a show not watched in Sonarr → no toggles, "Turn it on in Sonarr first"', await p.locator('dash-modal button.watch').count() === 0
        && /Not watching this show\. Turn it on in Sonarr first\./.test(await p.locator('dash-modal .seasons').textContent()));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await show(page, 'The Long Way Home');
      check('Watching (movie): no seasons, one "This movie" row with a toggle', await p.locator('dash-modal .season').count() === 1 && /This movie/.test(await p.locator('dash-modal .season').textContent())
        && await p.locator('dash-modal button.watch').count() === 1);
      await p.locator('dash-modal button.watch').click(); await until(async () => (await sent(page, 'family_dash_radarr_set_monitored')).length > 0);
      const m = (await sent(page, 'family_dash_radarr_set_monitored')).at(-1) ?? {};
      check('Watching (movie): the toggle → radarr_set_monitored {movie 1, false}', await until(async () => m.movie_id === 1 && m.monitored === false && await p.locator('dash-modal button.watch').getAttribute('aria-pressed') === 'false'), JSON.stringify(m));
      await page.close();
    }
    {
      const page = await lib('?sun=up&arr=1&arrold=021');
      const p = panel(page);
      await show(page, 'Harbor Lights');
      check('Watching, v0.21 package: no toggles, a note to run the installer line again', await p.locator('dash-modal button.watch').count() === 0 && /run the installer line again/.test(await p.locator('dash-modal .watchnote').textContent()));
      await page.evaluate(() => { window.dash.el.closeSheet(); window.dash.el.go('now'); }); await settled(page);
      await p.locator('button.gear').click(); await settled(page);
      check('Watching, v0.21 package: Settings says "To get the latest TV & Movies features, run the installer line again"', /To get the latest TV & Movies features, run the installer line again/.test(await p.locator('dash-modal .arrnew').textContent()));
      await page.close();
    }
  }
});


// 44. Movie previews (v0.23): the Preview button, its modal, the kid-safe gate, idle, and the switch. The local stub stands in for YouTube.
await block('44. Movie previews (v0.23): the Preview button, its modal, the kid-safe gate, idle, and the switch. The local stub stands in for YouTube.', async () => {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function lib(qs, tab = 'Movies', vp = { width: 1097, height: 617 }, sys = null) {
      const page = await browser.newPage({ viewport: vp });
      const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
      page.on('console', (m) => logs.push(m.text()));
      await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await page.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(page);
      if (sys) { await page.evaluate((v) => window.dash.sysSet('family-dash-settings', v), sys); await settled(page); }
      await page.evaluate(() => window.dash.el.go('media'));
      await settled(page);
      await panel(page).locator('.mediah [role=tab]', { hasText: tab }).click();
      await postersLoaded(page);
      return page;
    }
    const show = async (page, title) => { await panel(page).locator('button.poster', { hasText: title }).click(); await sheetLoaded(page); };
    const btn = (page) => panel(page).locator('.previewbtn');
    const modals = (page) => panel(page).locator('dash-modal[open]').count();
    const focused = (page) => page.evaluate(() => window.dash.el.shadowRoot.activeElement?.className ?? '');
    const stub = (page) => page.frames().find((f) => f.url().includes('/src/dev/preview-stub.html'));
    /** The stub's frame once it has loaded its page (the iframe is added after the tap, so the frame may not exist yet). */
    const stubReady = async (page) => { await until(async () => (await stub(page)?.locator('#end').count()) > 0); return stub(page); };
    const pin = '2580';
    /** With two adults the pad first asks who: pick the first (the harness gives the first adult the test PIN). */
    const pickAdult = async (page) => { await settled(page); const a = panel(page).locator('dash-modal .adult'); if (await a.count()) { await a.first().click(); await settled(page); } };
    const typePin = async (page) => { await typePad(page, pin); };
  
    { // the happy path, and the three ways out
      const page = await lib('?sun=up&arr=1&arrfast=1');
      const p = panel(page);
      await show(page, 'Sea of Lanterns');
      check('Preview: a movie with a trailer shows an enabled "Preview"', await btn(page).count() === 1 && /^Preview$/.test((await btn(page).textContent()).trim()) && await btn(page).isEnabled());
      check('Preview: before a tap there is no frame (nothing plays by itself)', await p.locator('dash-preview').count() === 0 && !stub(page));
      await btn(page).click(); await settled(page);
      const fr = await p.locator('dash-preview iframe').evaluate((f) => ({ src: f.getAttribute('src'), sandbox: f.getAttribute('sandbox'), allow: f.getAttribute('allow'), rp: f.getAttribute('referrerpolicy'), title: f.title }));
      check('Preview: a second dialog opens with the frame on the stub', await modals(page) === 2 && fr.src.startsWith('/src/dev/preview-stub.html?mode=ok#aaaaaaaaaa1?autoplay=1'), JSON.stringify(fr));
      check('Preview: sandbox has no popups, no top navigation, no Cast (presentation); no picture-in-picture; referrer policy set; frame titled', !/allow-popups|allow-top-navigation|allow-presentation/.test(fr.sandbox) && !/picture-in-picture/.test(fr.allow) && /allow-scripts/.test(fr.sandbox) && fr.rp === 'strict-origin-when-cross-origin' && fr.title === 'Preview: Sea of Lanterns', JSON.stringify(fr));
      check('Preview: "Loading preview…" goes once the player answers', await until(async () => await p.locator('dash-preview .line').count() === 0));
      await page.keyboard.press('Escape'); await settled(page);
      check('Preview: Esc closes only the preview; the sheet stays; focus is on Preview', await until(async () => await p.locator('dash-preview').count() === 0 && await modals(page) === 1 && await p.locator('dash-modal .showhead').count() === 1 && /previewbtn/.test(await focused(page))), await focused(page));
      await btn(page).click(); await settled(page);
      await p.locator('dash-preview').getByRole('button', { name: 'Close' }).click(); await settled(page);
      check('Preview: the close button does the same', await until(async () => await p.locator('dash-preview').count() === 0 && await modals(page) === 1 && /previewbtn/.test(await focused(page))));
      await btn(page).click(); await settled(page);
      await page.mouse.click(4, 300); await settled(page);
      check('Preview: a tap on the dark backdrop does the same', await until(async () => await p.locator('dash-preview').count() === 0 && await modals(page) === 1 && /previewbtn/.test(await focused(page))));
      await btn(page).click(); await settled(page);
      await (await stubReady(page)).click('#end'); await settled(page);
      check('Preview: when the trailer ends the preview closes and the sheet stays', await until(async () => await p.locator('dash-preview').count() === 0 && await modals(page) === 1 && await p.locator('dash-modal .showhead').count() === 1));
      await btn(page).click(); await settled(page);
      await page.evaluate(() => { const el = window.dash.el; el.lastReal -= 600_000; el.preview = { ...el.preview, sinceReal: el.preview.sinceReal - 600_000 }; }); // a long trailer: the old touch is far back
      await (await stubReady(page)).click('#end'); await settled(page);
      await page.evaluate(() => window.dash.el.idleTick()); await settled(page);
      check('Preview: a trailer that ends by itself counts as activity, so the sheet doesn’t close right after', await until(async () => await modals(page) === 1 && await p.locator('dash-modal .showhead').count() === 1));
      await btn(page).click(); await settled(page);
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      check('Preview: closing the sheet leaves no dialog and no frame', await modals(page) === 0 && !stub(page));
      await show(page, 'Sea of Lanterns');
      check('Preview: opening the sheet again does not restart the trailer', await p.locator('dash-preview').count() === 0 && !stub(page));
      await btn(page).click(); await settled(page);
      await page.evaluate(() => window.dash.el.go('now')); await settled(page);
      check('Preview: changing view closes it', await modals(page) === 0 && !stub(page));
      await page.close();
    }
    { // no trailer, a bad id, a show
      const page = await lib('?sun=up&arr=1&arrfast=1');
      const p = panel(page);
      for (const t of ['The Long Way Home', 'Comet Summer']) {
        await show(page, t);
        check(`Preview: ${t} → "No preview", disabled, no icon, no red`, /^No preview$/.test((await btn(page).textContent()).trim()) && await btn(page).isDisabled() && await btn(page).locator('svg').count() === 0);
        await btn(page).click({ force: true }).catch(() => {}); await settled(page);
        check(`Preview: tapping "No preview" on ${t} opens nothing`, await p.locator('dash-preview').count() === 0 && await modals(page) === 1);
        await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      }
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      await show(page, 'Harbor Lights');
      check('Preview: a show’s sheet has no Preview button', await btn(page).count() === 0);
      await page.close();
    }
    { // offline: the browser, and Radarr down
      const page = await lib('?sun=up&arr=1&preview=offline');
      await show(page, 'Sea of Lanterns');
      check('Preview: browser offline → "Preview offline", disabled, the offline icon', /^Preview offline$/.test((await btn(page).textContent()).trim()) && await btn(page).isDisabled() && await btn(page).locator('svg').count() === 1);
      await page.close();
      const q = await lib('?sun=up&arr=1');
      await show(q, 'Sea of Lanterns');
      await q.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
      await settled(q);
      check('Preview: Radarr down → "Preview offline", disabled', /^Preview offline$/.test((await btn(q).textContent()).trim()) && await btn(q).isDisabled());
      await q.close();
    }
    { // the player says no, or says nothing
      for (const mode of ['slow', 'error']) {
        const page = await lib(`?sun=up&arr=1&arrfast=1&preview=${mode}`);
        const p = panel(page);
        await show(page, 'Sea of Lanterns');
        await btn(page).click(); await settled(page);
        check(`Preview (${mode}): "The preview didn’t load" and no frame; Close works`, await until(async () => /The preview didn’t load\. Try again later\./.test(await p.locator('dash-preview .line').textContent()) && await p.locator('dash-preview iframe').count() === 0));
        await p.locator('dash-preview').getByRole('button', { name: 'Close' }).click(); await settled(page);
        check(`Preview (${mode}): closing leaves the sheet`, await modals(page) === 1);
        await page.close();
      }
    }
    { // idle: a playing trailer counts as activity for 10 minutes (night clock, sheet idle), then the usual times count
      const page = await browser.newPage({ viewport: { width: 1097, height: 617 } });
      await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await page.goto(base + '?now=2026-12-11T22:00:00Z&sun=down&user=kiosk&arr=1&arrfast=1', { waitUntil: 'networkidle' });
      const p = panel(page);
      await settled(page);
      await page.mouse.click(600, 300); await settled(page); // a frozen clock starts idle: the first tap only wakes
      await page.evaluate(() => window.dash.el.go('media')); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await show(page, 'Sea of Lanterns');
      await btn(page).click(); await settled(page);
      const back = (min) => page.evaluate((ms) => { const el = window.dash.el; el.lastTouch -= ms; el.lastReal -= ms; el.preview = { ...el.preview, since: el.preview.since - ms, sinceReal: el.preview.sinceReal - ms }; el.idleTick(); }, min * 60_000);
      await back(5); await settled(page);
      check('Preview (idle): 5 min in, the night clock is off and the preview and sheet stay', await p.locator('.night').count() === 0 && await p.locator('dash-preview').count() === 1 && await modals(page) === 2);
      await back(9); await settled(page); // 14 min in: past the 10 minutes it counts
      check('Preview (idle): 14 min in, the night clock is on and no dialog is open', await p.locator('.night').count() === 1 && await modals(page) === 0 && await p.locator('dash-preview').count() === 0);
      await page.close();
    }
    { // the kid-safe tablet
      const page = await lib('?sun=up&arr=1&arrfast=1&user=kiosk&pins=1');
      const p = panel(page);
      await show(page, 'Sea of Lanterns');
      check('Preview (kid): within the limit, no lock', await btn(page).locator('svg').count() === 1 && !(await btn(page).getAttribute('class')).includes('locked'));
      await btn(page).click(); await settled(page);
      check('Preview (kid): within the limit it plays with no PIN pad', await p.locator('dash-preview iframe').count() === 1 && await p.locator('dash-modal .keys .key').count() === 0);
      await page.keyboard.press('Escape'); await settled(page);
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await show(page, 'Under the Old Oak');
      check('Preview (kid): PG-13 shows the lock and "Preview"', (await btn(page).getAttribute('class')).includes('locked') && /^Preview$/.test((await btn(page).textContent()).trim()) && await btn(page).isEnabled());
      await btn(page).click(); await pickAdult(page);
      check('Preview (kid): a tap opens the PIN pad, not the preview', await padKeys(p) === 11 && await p.locator('dash-preview').count() === 0 && !stub(page));
      await page.keyboard.press('Escape'); await settled(page);
      check('Preview (kid): Cancel on the pad opens no preview and closes the movie’s sheet too', await modals(page) === 0 && await p.locator('dash-preview').count() === 0 && await p.locator('button.poster').count() > 0);
      await show(page, 'Under the Old Oak');
      await btn(page).click(); await pickAdult(page);
      await typePin(page);
      check('Preview (kid): after the PIN the movie’s sheet is back with the preview open over it', await p.locator('dash-modal .showhead').count() === 1 && await p.locator('dash-preview iframe').count() === 1 && await modals(page) === 2);
      await p.locator('dash-preview').getByRole('button', { name: 'Close' }).click(); await settled(page);
      check('Preview (kid): closing the preview focuses the Preview button', await modals(page) === 1 && /previewbtn/.test(await focused(page)), await focused(page));
      await btn(page).click(); await settled(page);
      check('Preview (kid): adult mode lasts, so a second preview needs no PIN', await p.locator('dash-preview iframe').count() === 1 && await p.locator('dash-modal .keys .key').count() === 0);
      await page.close();
    }
    { // grown-up login: nothing is locked, whatever the rating
      const page = await lib('?sun=up&arr=1&arrfast=1');
      await show(page, 'Under the Old Oak');
      check('Preview (grown-up): a PG-13 movie has no lock', !(await btn(page).getAttribute('class')).includes('locked'));
      await page.close();
    }
    { // Settings → Movies & TV: the kids' labels, and the switch
      const page = await lib('?sun=up&arr=1&arrfast=1');
      const p = panel(page);
      await page.evaluate(() => window.dash.el.go('now')); await settled(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal .setsheet').waitFor(); await settled(page);
      const set = await p.locator('dash-modal .setgrid:has(.kidlimit)').textContent();
      check('Settings: the kids’ labels read "add or preview"', /Kids can add or preview up to/.test(set) && /Kids can add or preview unrated/.test(set), set);
      check('Settings: Movie previews is on by default', await p.locator('dash-modal input.arrpreview').isChecked());
      await p.locator('dash-modal input.arrpreview').uncheck();
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const sys = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']);
      check('Settings: unticking saves arr.preview = false for the house', sys?.arr?.preview === false, JSON.stringify(sys?.arr));
      await page.keyboard.press('Escape'); await settled(page);
      await page.evaluate(() => window.dash.el.go('media')); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await show(page, 'Sea of Lanterns');
      check('Settings: with Movie previews off, a movie has no Preview button', await btn(page).count() === 0);
      await page.close();
    }
    { // phone: the preview fills the screen; the close button is at least 48 px
      const page = await lib('?sun=up&arr=1&arrfast=1', 'Movies', { width: 390, height: 844 });
      await show(page, 'Sea of Lanterns');
      check('Preview (phone): the button is at least 48 px tall', (await btn(page).boundingBox()).height >= 48);
      await btn(page).click(); await settled(page);
      const m = await page.evaluate(() => {
        const d = window.dash.el.shadowRoot.querySelector('dash-preview').shadowRoot.querySelector('dash-modal').shadowRoot;
        const r = d.querySelector('dialog').getBoundingClientRect(), x = d.querySelector('.x').getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(x.width), xh: Math.round(x.height) };
      });
      check('Preview (phone): the modal fills the screen; Close is at least 48 px', m.w === 390 && m.h === 844 && m.x >= 48 && m.xh >= 48, JSON.stringify(m));
      await page.close();
    }
    { // reduced motion: the preview modal doesn't rise
      const page = await lib('?sun=up&arr=1&arrfast=1');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await show(page, 'Sea of Lanterns');
      await btn(page).click(); await settled(page);
      const anim = await page.evaluate(() => getComputedStyle(window.dash.el.shadowRoot.querySelector('dash-preview').shadowRoot.querySelector('dash-modal').shadowRoot.querySelector('dialog')).animationName);
      check('Preview (reduced motion): no rise animation on the modal', anim === 'none', anim);
      await page.close();
    }
  }
});


// 45. TV & Movies: Delete (v0.24): the title is tagged "delete" in Sonarr or Radarr and hidden everywhere; nothing is deleted
await block('45. TV & Movies: Delete (v0.24)', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
  async function lib(qs, tab = 'TV', vp = { width: 1097, height: 617 }, sys = null) {
    const page = await browser.newPage({ viewport: vp });
    await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
    await page.goto(base + qs, { waitUntil: 'networkidle' });
    await ready(page);
    if (sys) { await page.evaluate((v) => window.dash.sysSet('family-dash-settings', v), sys); await settled(page); }
    await page.evaluate(() => window.dash.el.go('media'));
    await settled(page);
    await panel(page).locator('.mediah [role=tab]', { hasText: tab }).click();
    await postersLoaded(page);
    return page;
  }
  const open1 = async (page, title) => { await panel(page).locator('button.poster', { hasText: title }).click(); await sheetLoaded(page); };
  const calls = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).map((x) => x[1]), cmd);
  const sheet = (page) => panel(page).locator('dash-modal');
  const posters = (page) => panel(page).locator('button.poster').allTextContents();
  const missing = async (page) => Number(/(\d+) missing/.exec(await panel(page).locator('.missbox b.num').textContent())?.[1] ?? -1);
  const holdDelete = async (page) => { await hold(page, sheet(page).locator('hold-button.delhold button'), 1600); await settled(page); };
  const search = async (page, term = '*') => {
    const p = panel(page);
    await p.locator('button.arradd').click(); await settled(page);
    await p.locator('dash-modal input.arrq').fill(term); await p.locator('dash-modal .addsearch button').click(); await settled(page);
  };
  const tvTab = async (page) => (await panel(page).locator('.mediah [role=tab]', { hasText: 'TV' }).textContent()).replace(/\s+/g, ' ').trim();
  const mvTab = async (page) => (await panel(page).locator('.mediah [role=tab]', { hasText: 'Movies' }).textContent()).replace(/\s+/g, ' ').trim();

  { // 1. a title already tagged "delete" is hidden everywhere
    const base0 = await lib('?sun=up&arr=1');
    const baseMissing = await missing(base0), baseTv = await tvTab(base0);
    check('Delete: without a tagged title, Backyard Rangers is listed', await until(async () => (await posters(base0)).some((t) => /Backyard Rangers/.test(t))));
    await base0.close();
    const page = await lib('?sun=up&arr=1&arrdel=1');
    const p = panel(page);
    check('Delete: a title tagged "delete" is not in the TV list', await until(async () => !(await posters(page)).some((t) => /Backyard Rangers/.test(t)) && (await posters(page)).length === 11));
    check('Delete: the TV tab count drops by one', await until(async () => baseTv.endsWith('12') && (await tvTab(page)).endsWith('11')), `${baseTv} → ${await tvTab(page)}`);
    check('Delete: Downloading, Missing and the lists name nothing hidden', !(await p.locator('main').innerText()).includes('Backyard Rangers'));
    await p.locator('input.libq').fill('backyard'); await settled(page);
    check('Delete: Find in TV does not find it', (await posters(page)).length === 0);
    await p.locator('input.libq').fill(''); await p.locator('.libsort button', { hasText: 'A–Z' }).click(); await settled(page);
    check('Delete: A–Z does not list it', !(await posters(page)).some((t) => /Backyard Rangers/.test(t)));
    let gone;
    check('Delete: the missing total counts neither the hidden show’s episode nor the hidden movie', await until(async () => { gone = await missing(page); return gone === baseMissing - 1; }), `${baseMissing} → ${gone}`);
    await search(page, '*');
    check('Delete: Add a show’s results drop a hidden title', await until(async () => (await panel(page).locator('dash-modal .frow').count()) === 6 && !/Backyard Rangers/.test(await panel(page).locator('dash-modal').textContent())));
    await page.keyboard.press('Escape'); await settled(page);
    await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
    check('Delete: a movie tagged "delete" is not in the Movies list, its tab count drops', !(await posters(page)).some((t) => /Clockwork Fox/.test(t)) && /7$/.test(await mvTab(page)), await mvTab(page));
    check('Delete: Movies shows nothing of it in Downloading either', !(await p.locator('main').innerText()).includes('Clockwork Fox'));
    await search(page, '*');
    check('Delete: Add a movie’s results drop a hidden title', await until(async () => (await panel(page).locator('dash-modal .frow').count()) === 6 && !/Clockwork Fox/.test(await panel(page).locator('dash-modal').textContent())));
    await page.close();
  }

  { // 2. Delete, Cancel sends nothing; the hold makes the tag, tags the show, hides it
    const page = await lib('?sun=up&arr=1');
    const p = panel(page);
    await open1(page, 'Planet Patrol');
    const del = sheet(page).locator('button.delshow');
    check('Delete: a show’s page has Delete under Find missing', await del.count() === 1 && /^Delete$/.test((await del.textContent()).trim()));
    const above = await sheet(page).locator('button.findshow').boundingBox(), below = await del.boundingBox();
    check('Delete: it sits below Find missing', below.y > above.y);
    await del.click(); await settled(page);
    const row = sheet(page).locator('.delrow');
    check('Delete: the confirm row says what happens, with Cancel and Hold to delete', /Delete “Planet Patrol”\? It leaves the dashboard now\. A grown-up removes it for good later\./.test(await row.textContent())
      && await row.locator('button.delcancel').count() === 1 && await row.locator('hold-button.delhold').count() === 1 && await sheet(page).locator('button.delshow').count() === 0);
    check('Delete: focus moves to Cancel', await until(async () => await page.evaluate(() => window.dash.el.shadowRoot.activeElement?.classList.contains('delcancel'))));
    await row.locator('button.delcancel').click(); await settled(page);
    await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete: Cancel puts the Delete button back and sends nothing', await sheet(page).locator('button.delshow').count() === 1 && !(await calls(page, 'family_dash_sonarr_mark_delete')).length && !(await calls(page, 'family_dash_sonarr_make_delete_tag')).length);
    check('Delete: focus goes back to Delete', await until(async () => await page.evaluate(() => window.dash.el.shadowRoot.activeElement?.classList.contains('delshow'))));
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await hold(page, sheet(page).locator('hold-button.delhold button'), 300);
    await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete: a short press sends nothing', !(await calls(page, 'family_dash_sonarr_make_delete_tag')).length);
    await holdDelete(page);
    let make, mark;
    check('Delete: the hold makes the "delete" tag, then tags the show (series_id and tag_id 9)', await until(async () => { make = await calls(page, 'family_dash_sonarr_make_delete_tag'); mark = await calls(page, 'family_dash_sonarr_mark_delete'); return make.length === 1 && mark.length === 1 && mark[0].series_id === 4 && mark[0].tag_id === 9; }), JSON.stringify(mark));
    check('Delete: the sheet closes and the title is gone', await until(async () => await sheet(page).count() === 0 && !(await posters(page)).some((t) => /Planet Patrol/.test(t))));
    await advance(page, 3500); // page time: the library reloads again
    check('Delete: it stays gone after the library reloads', !(await posters(page)).some((t) => /Planet Patrol/.test(t)) && /11$/.test(await tvTab(page)), await tvTab(page));
    await page.close();
    const mv = await lib('?sun=up&arr=1', 'Movies');
    await open1(mv, 'The Paper Kite');
    await sheet(mv).locator('button.delshow').click(); await settled(mv);
    await holdDelete(mv);
    let mmake, mmark;
    check('Delete: a movie is tagged through Radarr (movie_id and tag_id 9)', await until(async () => { mmake = await calls(mv, 'family_dash_radarr_make_delete_tag'); mmark = await calls(mv, 'family_dash_radarr_mark_delete'); return mmake.length === 1 && mmark.length === 1 && mmark[0].movie_id === 7 && mmark[0].tag_id === 9; }), JSON.stringify(mmark));
    check('Delete: the movie’s sheet closes and it is gone', await until(async () => await sheet(mv).count() === 0 && !(await posters(mv)).some((t) => /The Paper Kite/.test(t))));
    await mv.close();
  }

  { // 3. the tag exists: only mark_delete is sent
    const page = await lib('?sun=up&arr=1&arrdel=1');
    await open1(page, 'Planet Patrol');
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await holdDelete(page);
    check('Delete: with the tag already there, only mark_delete is sent', await until(async () => !(await calls(page, 'family_dash_sonarr_make_delete_tag')).length && (await calls(page, 'family_dash_sonarr_mark_delete')).length === 1), JSON.stringify(await page.evaluate(() => window.__ARR__.calls.map((c) => c[0]).slice(-6))));
    await page.close();
  }

  { // 4. kid-safe: the lock, the PIN, the sheet back on the confirm row, then the hold
    const adult = await lib('?sun=up&arr=1');
    await open1(adult, 'Planet Patrol');
    const adultIcon = await sheet(adult).locator('button.delshow svg path').first().getAttribute('d');
    await adult.close();
    const page = await lib('?sun=up&arr=1&user=kiosk&pins=1');
    const p = panel(page);
    await open1(page, 'Planet Patrol');
    check('Delete (kid): the button shows a lock', (await sheet(page).locator('button.delshow svg path').first().getAttribute('d')) !== adultIcon);
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete (kid): the tap opens the PIN pad, nothing sent', await padKeys(p) === 11 && !(await calls(page, 'family_dash_sonarr_mark_delete')).length);
    await typePad(page, PIN);
    check('Delete (kid): after the PIN the sheet is back with the confirm row open', await sheet(page).locator('.showhead').count() === 1 && await sheet(page).locator('.delrow').count() === 1);
    await holdDelete(page);
    check('Delete (kid): the hold tags it', await until(async () => (await calls(page, 'family_dash_sonarr_mark_delete')).length === 1 && !(await posters(page)).some((t) => /Planet Patrol/.test(t))));
    await page.close();
  }

  { // 4b. kid-safe: the PIN opened the row, then adult mode ends: the locked Delete is back and the hold sends nothing
    const page = await lib('?sun=up&arr=1&user=kiosk&pins=1&adultms=2000');
    const p = panel(page);
    await open1(page, 'Planet Patrol');
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await padKeys(p); // taps the first adult
    await typePad(page, PIN);
    check('Delete (kid, adult mode ends): after the PIN the confirm row is open', await sheet(page).locator('.delrow').count() === 1);
    await advance(page, 7000); // adultms 2 s, then the 5 s idle tick locks
    check('Delete (kid, adult mode ends): untouched, the row is gone and the locked Delete button is back', await sheet(page).locator('.delrow').count() === 0 && await sheet(page).locator('button.delshow').count() === 1);
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete (kid, adult mode ends): the next tap asks for the PIN, nothing sent', await padKeys(p) === 11 && !(await calls(page, 'family_dash_sonarr_mark_delete')).length);
    await page.close();
  }

  { // 5. a failed call: the sheet stays, the row goes, the error says why, the title stays
    const page = await lib('?sun=up&arr=1&arrdel=fail');
    await open1(page, 'Planet Patrol');
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await holdDelete(page);
    check('Delete (fails): the sheet stays open on the Delete button, with the reason', await until(async () => await sheet(page).count() === 1 && await sheet(page).locator('.delrow').count() === 0
      && await sheet(page).locator('button.delshow').count() === 1 && /Sonarr isn’t answering/.test(await sheet(page).locator('.note').textContent())), await sheet(page).locator('.note').textContent().catch(() => ''));
    await page.keyboard.press('Escape'); await settled(page);
    check('Delete (fails): nothing is hidden', (await posters(page)).some((t) => /Planet Patrol/.test(t)));
    await page.close();
  }

  { // 6. an older package: no Delete, and Settings says to run the installer again
    const page = await lib('?sun=up&arr=1&arrold=023');
    await open1(page, 'Planet Patrol');
    check('Delete (v0.23 package): no Delete button', await sheet(page).locator('button.delshow').count() === 0);
    await page.keyboard.press('Escape'); await settled(page);
    await panel(page).locator('button.gear').click(); await settled(page);
    check('Delete (v0.23 package): Settings → Movies & TV shows the installer reminder', /run the installer line again/i.test(await panel(page).locator('dash-modal').textContent()));
    await page.close();
  }

  { // 7. while the app is down: disabled
    const page = await lib('?sun=up&arr=1');
    await open1(page, 'Planet Patrol');
    await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
    await settled(page);
    check('Delete: disabled while Sonarr is down', await sheet(page).locator('button.delshow').isDisabled());
    await page.close();
    // the confirm row is already open when the app goes down: the hold is off too (HA4)
    const row = await lib('?sun=up&arr=1');
    await open1(row, 'Planet Patrol');
    await sheet(row).locator('button.delshow').click(); await settled(row);
    check('Delete: with the confirm row open and Sonarr up, the hold is live', !(await sheet(row).locator('hold-button.delhold button').isDisabled()));
    await row.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
    await settled(row);
    check('Delete: Sonarr goes down with the confirm row open: the hold is disabled, Cancel is not', await sheet(row).locator('hold-button.delhold button').isDisabled() && !(await sheet(row).locator('button.delcancel').isDisabled()));
    await holdDelete(row);
    await advance(row, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete: the hold does nothing while Sonarr is down', !(await calls(row, 'family_dash_sonarr_make_delete_tag')).length && !(await calls(row, 'family_dash_sonarr_mark_delete')).length && await sheet(row).locator('.delrow').count() === 1);
    await row.close();
  }

  { // 8. sizes: the confirm row on a phone, and the tap targets on both
    for (const [form, vp, min] of [['phone', { width: 390, height: 844 }, 44], ['1097', { width: 1097, height: 617 }, 56]]) {
      const page = await lib('?sun=up&arr=1', 'TV', vp);
      await open1(page, 'Planet Patrol');
      const dh = await sheet(page).locator('button.delshow').boundingBox();
      await sheet(page).locator('button.delshow').click(); await settled(page);
      const heights = await sheet(page).locator('button.delcancel, hold-button.delhold').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      check(`Delete (${form}): Delete, Cancel and the hold are at least ${min} px`, dh.height >= min - 0.5 && heights.length === 2 && heights.every((h) => h >= min - 0.5), `${dh.height} ${heights.join(',')}`);
      if (form === 'phone') {
        const wide = await page.evaluate(() => { const m = window.dash.el.shadowRoot.querySelector('dash-modal'); const b = m.shadowRoot.querySelector('.body'); return { page: document.documentElement.scrollWidth > innerWidth, body: b.scrollWidth > b.clientWidth + 1 }; });
        check('Delete (phone): the confirm row fits with no sideways scroll', !wide.page && !wide.body, JSON.stringify(wide));
      } else {
        const d = await page.evaluate(() => { const m = window.dash.el.shadowRoot.querySelector('dash-modal'); const dlg = m.shadowRoot.querySelector('dialog').getBoundingClientRect(); return { top: dlg.top, bottom: dlg.bottom }; });
        check('Delete (1097): the sheet still fits the screen', d.top >= 0 && d.bottom <= vp.height + 0.5, JSON.stringify(d));
      }
      await page.close();
    }
  }

  { // 9. the tag can't be named in Settings, so it can't be a chip, an Always tag or sent on an Add
    const sys = { arr: { quality: 'hd', sonarr: { hd: 4, tags: { '9': { name: 'Bin', mode: 'always' }, '1': { name: 'Auto', mode: 'optional' } } }, radarr: { hd: 1 } } };
    const page = await lib('?sun=up&arr=1&arrdel=1', 'TV', { width: 1097, height: 617 }, sys);
    const p = panel(page);
    await p.locator('button.arradd').click(); await settled(page);
    await p.locator('dash-modal input.arrq').fill('Garden'); await p.locator('dash-modal .addsearch button').click(); await settled(page);
    await p.locator('dash-modal .frow', { hasText: 'Garden Gnome' }).locator('button.addbtn').click(); await settled(page);
    check('Delete: its tag is not a chip on Add (the one named "Auto" is)', /Auto/.test(await p.locator('#addpop').textContent()) && !/Bin/.test(await p.locator('#addpop').textContent()));
    await p.locator('#addpop button.popadd').click(); await settled(page);
    let added;
    check('Delete: an Add sends no "delete" tag', await until(async () => { added = await calls(page, 'family_dash_sonarr_add'); return added.length === 1 && !(added[0].tags ?? []).includes(9); }), JSON.stringify(added[0]));
    await page.keyboard.press('Escape'); await settled(page);
    await p.locator('button.gear').click(); await p.locator('dash-modal .setsheet').waitFor(); await settled(page);
    check('Delete: Settings → Tags on Add lists the other tags but not "delete"', await p.locator('dash-modal input.arrtag.sonarr[data-tag="1"]').count() === 1 && await p.locator('dash-modal input.arrtag.sonarr[data-tag="9"]').count() === 0);
    await page.close();
  }
});


// 37. Swipes (real touch): art steps through paintings, sections follow the rail, the browser never goes back
await block('37. Swipes (real touch): art steps through paintings, sections follow the rail, the browser never goes back', async () => {
  {
    const ctx = await browser.newContext({ viewport: { width: 1097, height: 617 }, hasTouch: true });
    async function tp(qs) {
      const page = await ctx.newPage();
      const calls = [];
      page.on('console', (m) => { if (m.text().startsWith('[mock] callService')) calls.push(m.text()); });
      await page.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(page);
      const cdp = await ctx.newCDPSession(page);
      const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
      const stroke = async (x0, y0, dx, dy, n = 10, ms = 20) => {
        await t('touchStart', x0, y0);
        for (let i = 1; i <= n; i++) { await t('touchMove', x0 + (dx * i) / n, y0 + (dy * i) / n); await page.waitForTimeout(ms); } // wait: real touch moves need real spacing, or the gesture sees no speed
        await t('touchEnd'); await settled(page);
      };
      return { page, calls, stroke, p: panel(page) };
    }
    const view = (page) => page.evaluate(() => window.dash.el.view);
  
    { // art: left = a new painting, right = back; no wake, no idle reset, no extra storage writes
      const { page, stroke, p } = await tp('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1');
      await page.evaluate(() => {
        window.__artWrites = 0;
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (k === 'family-dash-art') window.__artWrites++; return set.call(this, k, v); };
      });
      const src = () => p.locator('.artmode img.painting').getAttribute('src');
      const title = () => p.locator('.artcap b').textContent();
      const touch0 = await page.evaluate(() => window.dash.el.lastTouch);
      const first = await src();
      await stroke(800, 300, -450, 10);
      const second = await src();
      check('Art swipe: left shows another painting', !!first && second !== first);
      check('Art swipe: the details follow the painting', /Sample painting/.test(await title()) && (await title()) !== '' );
      check('Art swipe: a swipe does not wake or reset idle', await p.locator('.artmode').count() === 1 && await page.evaluate(() => window.dash.el.lastTouch) === touch0);
      await stroke(300, 300, 450, 10);
      check('Art swipe: right goes back to the one before', await src() === first);
      await stroke(300, 300, 450, 10);
      check('Art swipe: right at the start stays (a small nudge)', await src() === first && await p.locator('.artmode.bump1, .artmode.bump0').count() === 1);
      await stroke(800, 300, -450, 10);
      check('Art swipe: left again steps forward in history', await src() === second);
      await stroke(600, 300, 0, -200);
      check('Art swipe: an up/down stroke does nothing', await p.locator('.artmode').count() === 1 && await src() === second);
      check('Art swipe: nothing extra stored', await page.evaluate(() => window.__artWrites) === 0, String(await page.evaluate(() => window.__artWrites)));
      await stroke(600, 300, 2, 1, 1);
      check('Art swipe: a tap still wakes', await p.locator('.artmode').count() === 0);
      await page.close();
    }
    { // the Night clock: a swipe does nothing, a tap wakes
      const { page, stroke, p } = await tp('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk&art=1');
      const touch0 = await page.evaluate(() => window.dash.el.lastTouch);
      await stroke(800, 300, -450, 10);
      check('Night swipe: does nothing (still asleep, same view, idle not reset)', await p.locator('.night').count() === 1 && await view(page) === 'now' && await page.evaluate(() => window.dash.el.lastTouch) === touch0);
      await stroke(600, 300, 1, 1, 1);
      check('Night swipe: a tap wakes', await p.locator('.night').count() === 0);
      await page.close();
    }
    { // sections
      const { page, calls, stroke, p } = await tp('?sun=up');
      const order = await p.locator('nav.rail button[aria-current]').evaluateAll((bs) => bs.map((b) => b.textContent.trim().toLowerCase()));
      await stroke(900, 40, -450, 8);
      check('Section swipe: left goes to the next section', await view(page) === order[1], `${order.join(',')} → ${await view(page)}`);
      await stroke(300, 40, 450, 8);
      check('Section swipe: right goes back', await view(page) === 'now');
      await stroke(300, 40, 450, 8);
      check('Section swipe: right on the first does nothing', await view(page) === 'now');
      const lamp = firstDimmer(p.locator('.lights-grid'));
      const b = await lamp.boundingBox();
      await stroke(b.x + b.width - 10, b.y + b.height / 2, -400, 0, 10);
      check('Section swipe: a swipe on a light dims it, no navigation', await view(page) === 'now' && calls.some((c) => c.includes('light')), calls.at(-1));
      await page.evaluate(() => { window.dash.el.go('media'); });
      await settled(page);
      await stroke(900, 120, -450, 8);
      check('Section swipe: left on the last does nothing (no wrap)', await view(page) === 'media');
      await page.evaluate(() => { window.dash.el.go('climate'); }); await settled(page);
      await page.evaluate(() => { window.dash.el.openSheet({ kind: 'strip' }); }); await settled(page);
      await stroke(700, 300, -450, 8);
      check('Section swipe: inside a sheet does nothing', await view(page) === 'climate' && await p.locator('dash-modal').count() === 1);
      await page.evaluate(() => { window.dash.el.closeSheet(); }); await settled(page);
      await stroke(900, 120, -450, 8, 80);
      check('Section swipe: a slow drag (over 600 ms) does nothing', await view(page) === 'climate');
      await page.mouse.move(900, 120); await page.mouse.down(); await page.mouse.move(300, 120, { steps: 6 }); await page.mouse.up(); await settled(page);
      check('Section swipe: a mouse drag is ignored', await view(page) === 'climate');
      // the browser's own back/forward: a regression guard (the real proof is the tablet)
      await page.evaluate(() => { history.pushState({ n: 1 }, '', '#swipe'); });
      const before = await page.evaluate(() => [history.length, location.href]);
      await stroke(2, 300, 900, 4, 6, 15);
      await stroke(1090, 300, -900, 4, 6, 15);
      const after = await page.evaluate(() => [history.length, location.href]);
      check('Swipe: never the browser back/forward', before[0] === after[0] && before[1] === after[1], `${before} → ${after}`);
      check('Swipe: the page blocks sideways overscroll while open', await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorX === 'none' && getComputedStyle(document.body).overscrollBehaviorX === 'none'));
      await page.close();
    }
    await ctx.close();
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    {
      const page = await phone.newPage();
      await page.goto(base + '?sun=up', { waitUntil: 'networkidle' }); await settled(page);
      const cdp = await phone.newCDPSession(page);
      const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      const stroke = async (x0, y0, dx, dy, n = 10, ms = 20) => {
        await t('touchStart', x0, y0);
        for (let i = 1; i <= n; i++) { await t('touchMove', x0 + (dx * i) / n, y0 + (dy * i) / n); await page.waitForTimeout(ms); } // wait: real touch moves need real spacing, or the gesture sees no speed
        await t('touchEnd'); await settled(page);
      };
      await stroke(300, 60, -200, 4);
      check('Phone swipe: left goes to the next section', await page.evaluate(() => window.dash.el.view) !== 'now', await page.evaluate(() => window.dash.el.view));
      await stroke(60, 60, 200, 4);
      check('Phone swipe: right comes back', await page.evaluate(() => window.dash.el.view) === 'now');
      await stroke(200, 600, 0, -300);
      check('Phone swipe: up/down still scrolls the page', await page.evaluate(() => window.scrollY) > 50 && await page.evaluate(() => window.dash.el.view) === 'now', String(await page.evaluate(() => window.scrollY)));
      await page.close();
    }
    await phone.close();
  }
});


// 38. Settings → Updates (admins): what runs, the newest signed, Check now
await block('38. Settings → Updates (admins): what runs, the newest signed, Check now', async () => {
  {
    const settings = async (qs) => {
      const o = await open(qs);
      await panel(o.page).locator('button.gear').click(); await settled(o.page);
      return o;
    };
    {
      const { page, calls } = await settings('?sun=up&update=v0.0.1');
      const p = panel(page);
      check('Updates: admins see it at the top of Settings', (await p.locator('.setsheet h3.sh').first().textContent()) === 'Updates');
      await p.locator('.updcheck').click();
      check('Updates: Check now says Checking…', /Checking/.test(await p.locator('.updcheck').textContent()));
      await settled(page);
      check('Updates: Check now refreshes the sensor', calls.some((c) => c.includes('homeassistant update_entity') && c.includes('sensor.family_dash_latest')), calls.at(-1));
      check('Updates: same version → up to date', await until(async () => /up to date · checked just now/.test(await p.locator('.updrow').textContent())));
      await page.close();
    }
    {
      const { page } = await settings('?sun=up&update=v0.0.1&checkto=v9.9.9');
      const p = panel(page);
      await p.locator('.updcheck').click(); await settled(page);
      check('Updates: newer → "Update ready" and the hold right there', await until(async () => /Update v9\.9\.9 ready/.test(await p.locator('.updrow').textContent()) && await p.locator('.updrow hold-button').count() === 1 && await p.locator('.updcheck').count() === 0));
      await page.close();
    }
    {
      const { page } = await settings('?sun=up&update=v0.0.1&checkfail=1');
      const p = panel(page);
      await p.locator('.updcheck').click(); await settled(page);
      check('Updates: a failed check says try again', await until(async () => /Couldn’t check\. Try again/.test(await p.locator('.updrow').textContent()) && await p.locator('.updcheck').isEnabled()));
      await page.close();
    }
    {
      const { page } = await settings('?sun=up&update=none');
      const p = panel(page);
      check('Updates: no sensor → a hint, no button', /aren’t set up \(see DEPLOY\)/.test(await p.locator('.updhint').textContent()) && await p.locator('.updcheck').count() === 0);
      await page.close();
    }
    {
      const { page } = await open('?sun=up&user=kiosk&adult=1&update=v0.0.1');
      await panel(page).locator('button.gear').click(); await settled(page);
      check('Updates: not for non-admins (the tablet in adult mode)', await panel(page).locator('.setsheet').count() === 1 && await panel(page).locator('.updcheck, .updhint').count() === 0);
      await page.close();
    }
  }
});


if (browser) {
  // Which fixtures the dev server answers from (vite.config.ts sets x-dash-fixtures on every answer). Read once.
  let fixtures = 'unknown';
  try { fixtures = (await fetch(base + 'fixtures/states.json')).headers.get('x-dash-fixtures') ?? 'unknown'; }
  catch { console.error(`test:ui: no dev server at ${base}. Run npm run dev first.`); await browser.close(); process.exit(2); }
  const started = Date.now();
  const slots = await runPool(blocks, workers, runBlock);
  await browser.close();
  const { lines, fail } = report(slots, { verbose, fixtures, workers, seconds: (Date.now() - started) / 1000 });
  for (const l of lines) console.log(l);
  if (fail) process.exitCode = 1;
}
