// test:ui block 54: every button, link, field and hold has a tap area of 48 px or more on a phone and 56 px or more on the wall tablet,
// height and width (D18, I-081, I-096, I-103).
// Tap area: what a finger can hit, the box or its ::after, whichever is larger; a checkbox or a file field counts as its label.
// The exceptions, named here and nothing else:
// - the A–Z strip's letters (27 have to fit the screen's height) and the version number (a bigger tap area would lie over the content);
// - on the short wall tablet, Now's agenda rows are 50 px high (at 56 px the column is cut) and "Today" above them is 48 px high.
// Run alone: npm run test:ui -- --only 54
import { check, settled, browser, base, ready, panel, sheetLoaded, postersLoaded, grownUp, until } from '../helpers.mjs';
import { runPool } from '../../ui-pool.mjs';
export const title = '54. Tap targets';
export const parts = 4; // one size each, side by side

const SKIP = '.azstrip button, button.ver';
/** [selector, least height] on the short tablet only; the width rule stays. */
const SHORT_TABLET = [['main.now .ev', 50], ['.hdlink', 48]];

/** The visible targets under `min` px, how many were measured, and whether the page scrolls sideways. */
const measure = (page, min, low) => page.evaluate(({ skip, min, low }) => {
  const found = [];
  const walk = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches('button, a[href], input:not([type=hidden]), select, textarea, summary')) found.push(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  const bad = [];
  let n = 0;
  for (const el of found) {
    if (el.matches(skip)) continue;
    const t = el.matches('input[type=checkbox], input[type=radio], input[type=file]') ? el.labels?.[0] ?? el : el;
    if (!t.checkVisibility({ visibilityProperty: true })) continue;
    const box = t.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) continue; // read by a screen reader, never tapped
    n++;
    let w = box.width, h = box.height;
    const a = getComputedStyle(t, '::after');
    if (a.content !== 'none' && a.position === 'absolute' && getComputedStyle(t).position !== 'static') {
      w = Math.max(w, parseFloat(a.width) || 0);
      h = Math.max(h, parseFloat(a.height) || 0);
    }
    const least = low.find(([sel]) => t.matches(sel))?.[1] ?? min;
    if (h < least - 0.5 || w < min - 0.5) bad.push(`${el.localName}.${[...t.classList].join('.')} "${(el.getAttribute('aria-label') ?? t.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24)}" ${Math.round(w)}x${Math.round(h)}`);
  }
  return { bad: [...new Set(bad)], n, wide: document.documentElement.scrollWidth - innerWidth };
}, { skip: SKIP, min, low });

/** Like helpers' open(), with more time to load: this block loads many pages at once. */
const open = async (qs, viewport) => {
  const page = await browser.newPage({ viewport });
  page.setDefaultNavigationTimeout(20000);
  await page.goto(base + qs, { waitUntil: 'networkidle' });
  await ready(page);
  return { page };
};

export default async function (part) {
  const p = (page) => panel(page);
  const click = async (page, locator) => { await locator.first().click(); await settled(page); };
  const sheet = (page) => p(page).locator('dash-modal');
  const tab = (page, name) => click(page, p(page).getByRole('tab', { name }));
  // The rail's gear on a tablet, the Settings link on a phone.
  const settings = (page) => click(page, p(page).locator('button.setlink, nav.rail button.gear').locator('visible=true'));
  const allChores = async (page) => { await tab(page, /All chores/); };
  const media = async (page) => { await page.evaluate(() => window.dash.el.go('media')); await settled(page); await tab(page, /^TV/); await postersLoaded(page); };
  const tvShow = async (page) => { await media(page); await click(page, p(page).locator('button.poster')); await sheetLoaded(page); };
  const results = async (page) => {
    await media(page);
    await click(page, p(page).locator('button.arradd'));
    await sheet(page).locator('input.arrq').fill('*');
    await click(page, sheet(page).locator('.addsearch button'));
    await sheet(page).locator('.frow').first().waitFor();
  };

  // Each page: what to call it, its address, how to get there, something that must be on it (so no page is measured empty), and whether
  // only a tablet has it.
  const pages = [
    ['Now, kid-safe', '?sun=up&user=kiosk', null, 'button.person'],
    ['Now, an admin with an update', '?sun=up&update=v9.9.9', null, '.chip hold-button'],
    ['Now, an admin with a restart waiting', '?sun=up&hafiles=restart', null, '.chip hold-button'],
    ['Notices', '?sun=up&update=v9.9.9&appliances=1&batteries=long', (page) => click(page, p(page).locator('.strip .smore')), 'dash-modal .strip.col'],
    ['Security', '?sun=up&view=security', null, '.door hold-button'],
    ['Rooms', '?sun=up&view=rooms&busy=1&chores=1', null, 'section.room .ch-tick'],
    ['a room’s sheet', '?sun=up&view=rooms&busy=1&chores=1', (page) => click(page, p(page).locator('section.room button.rhead')), 'dash-modal .roomsheet'],
    ['All chores', '?sun=up&view=rooms&chores=1', async (page) => {
      await allChores(page);
      // A short room name: the made-up house has none, and a tap area only as wide as the name would be too narrow for it.
      await p(page).locator('.ch-link').first().evaluate((el) => { el.textContent = 'Den'; });
    }, '.ch-link'],
    ['the Chore report', '?sun=up&view=rooms&chores=1', (page) => tab(page, /Chore report/), '.ch-tile'],
    // One row is changed, so its Save and Cancel are measured too.
    ['Manage chores', '?sun=up&view=rooms&chores=1', async (page) => {
      await allChores(page);
      await click(page, p(page).getByRole('button', { name: 'Manage chores' }));
      await sheet(page).locator('textarea.ch-ri').first().fill('Sample name');
      await settled(page);
    }, 'dash-modal .ch-rowsave button'],
    ['a chore’s form', '?sun=up&view=rooms&chores=1', async (page) => { await allChores(page); await click(page, p(page).locator('[aria-label^="Edit "]')); }, 'dash-modal .ch-form'],
    ['the Done toast', '?sun=up&view=rooms&chores=1', async (page) => { await allChores(page); await click(page, p(page).locator('.ch-tick')); await p(page).locator('.ch-toast').waitFor(); }, '.ch-toast .ch-un'],
    ['a chore’s Snooze sheet', '?sun=up&view=rooms&chores=1', async (page) => { await allChores(page); await click(page, p(page).locator('[aria-label^="Snooze "]')); }, 'dash-modal .ch-snooze'],
    ['Climate, kid-safe', '?sun=up&view=climate&user=kiosk', null, '.grown .gbtn'],
    ['Calendar', '?sun=up&view=calendar&sample=1', null, '.cchip'],
    ['Calendar’s Month', '?sun=up&view=calendar&sample=1', (page) => tab(page, 'Month'), '.mday', true], // a phone shows a list
    ['an event’s sheet', '?sun=up&view=calendar&sample=1', (page) => click(page, p(page).locator('.calbody button.ev', { hasText: 'Swim lessons' })), 'dash-modal .erow'],
    ['the forecast sheet', '?sun=up', (page) => click(page, p(page).locator('section.card.fc')), 'dash-modal .hours24'],
    ['an appliance’s sheet', '?sun=up&view=rooms&appliances=1', async (page) => {
      await page.evaluate(() => window.dash.set({ 'sensor.sample_dw_operation_state': { state: 'ready' } }));
      await settled(page);
      await click(page, p(page).locator('button.tile.appl', { hasText: 'Dishwasher' }));
    }, 'dash-modal .aacts hold-button'],
    ['Media playing', '?sun=up&view=media&playing=1', null, '.mctl button'],
    ['TV & Movies with one app down', '?sun=up&arr=1', async (page) => {
      await media(page);
      await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
      await settled(page);
    }, '.arrstale .sbtn'],
    ['Add', '?sun=up&arr=1', results, 'dash-modal .frow'],
    ['Add’s popover', '?sun=up&arr=1', async (page) => {
      // Tags with short names: the made-up house has none, and a chip only as wide as "TV" would be too narrow.
      await page.evaluate(() => window.dash.sysSet('family-dash-settings', { arr: { sonarr: { tags: { 1: { name: 'TV', mode: 'optional' }, 2: { name: '4K', mode: 'optional' } } } } }));
      await settled(page);
      await results(page);
      await click(page, sheet(page).locator('.frow', { hasText: 'Garden Gnome' }).locator('button.addbtn'));
    }, '#addpop .tagchip'],
    ['a show’s sheet', '?sun=up&arr=1', tvShow, 'dash-modal .showhead'],
    ['the marked-for-delete list', '?sun=up&arr=1&arrdel=1', async (page) => { await media(page); await click(page, p(page).locator('button.markedbtn')); }, 'dash-modal .marked'],
    ['Settings, an admin', '?sun=up&arr=1', async (page) => { await settings(page); await sheet(page).locator('.foldtab').first().waitFor(); }, 'dash-modal .setsheet'],
    ['Settings, tablet mode', '?sun=up&user=kiosk&adult=1', settings, 'dash-modal .setsheet'],
    ['the PIN pad', '?sun=up&view=climate&user=kiosk&pins=1', async (page) => {
      await click(page, p(page).locator('.grown .gbtn'));
      if (await sheet(page).locator('.adult').count()) await click(page, sheet(page).locator('.adult'));
    }, 'dash-modal .key'],
    ['Now in adult mode', '?sun=up&user=kiosk', grownUp, '.adultbar .abtn'],
    ['the PINs sheet', '?sun=up&user=kiosk&pins=1', async (page) => { await grownUp(page); await click(page, p(page).locator('.adultbar .abtn', { hasText: 'PINs' })); }, 'dash-modal .pins .gbtn'],
  ];

  const at = async (width, height) => {
    const phone = width <= 760;
    const min = phone ? 48 : 56;
    const size = phone ? `Phone (${width})` : `Tablet (${width} × ${height})`;
    // Four pages at a time, so a part stays under 45 s. The results are checked in list order.
    const list = pages.filter((x) => !(phone && x[4]));
    const done = await runPool(list, 4, async ([name, qs, go, need]) => {
      try {
        const { page } = await open(qs, { width, height });
        if (go) await go(page);
        const there = await until(async () => (await p(page).locator(need).count()) > 0);
        await settled(page);
        const r = await measure(page, min, !phone && height <= 700 ? SHORT_TABLET : []);
        await page.close();
        return { name, ok: there && r.n > 0 && r.bad.length === 0, why: there ? r.bad.join('; ') : `no ${need}`, wide: r.wide };
      } catch (e) {
        return { name, ok: false, why: String(e?.message ?? e).split('\n')[0], wide: 0 };
      }
    });
    for (const d of done) {
      check(`${size}, ${d.name}: every button, link, field and hold is ${min} px or more`, d.ok, d.why);
      check(`${size}, ${d.name}: the page doesn’t scroll sideways`, d.wide <= 1, String(d.wide));
    }

    // The two that reach over their neighbours: a finger on the added part really gets the link, not what is drawn there.
    for (const [name, qs, go, target, dy] of [
      ['Now’s "Today"', '?sun=up', null, '.hdlink', phone ? -6 : -8],
      ['a chore’s room name', '?sun=up&view=rooms&chores=1', allChores, '.ch-link', phone ? -22 : -30],
    ]) {
      const { page } = await open(qs, { width, height });
      if (go) await go(page);
      const hit = await p(page).locator(target).first().evaluate((el, off) => {
        el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect();
        const at = el.getRootNode().elementFromPoint(b.left + b.width / 2, b.top + off);
        return at === el || el.contains(at);
      }, dy);
      check(`${size}: a tap above ${name} opens it`, hit);
      await page.close();
    }
  };
  if (part(1)) await at(390, 844);
  if (part(2)) await at(360, 844);
  if (part(3)) await at(1097, 617);
  if (part(4)) await at(1280, 800);
}
