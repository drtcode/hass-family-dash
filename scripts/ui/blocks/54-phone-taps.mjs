// test:ui block 54: every button, link, field and hold on a phone has a tap area of 48 px or more (D18, I-081).
// Tap area: the height a finger can hit, the box plus its ::after (as block 51 reads it); a checkbox or a file field counts as its label.
// Two targets stay smaller, named here and nothing else: the A–Z strip's letters (27 have to fit the screen's height) and the version
// number (a bigger tap area would lie over the content under it).
// Run alone: npm run test:ui -- --only 54
import { check, settled, open, panel, sheetLoaded, postersLoaded, grownUp, until } from '../helpers.mjs';
export const title = '54. Phone tap targets are 48 px';
export const parts = 2; // one width each, side by side

const SMALL = '.azstrip button, button.ver';

/** The visible targets under 48 px, how many were measured, and whether the page scrolls sideways. */
const measure = (page) => page.evaluate((small) => {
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
    if (el.matches(small)) continue;
    const t = el.matches('input[type=checkbox], input[type=radio], input[type=file]') ? el.labels?.[0] ?? el : el;
    if (!t.checkVisibility({ visibilityProperty: true })) continue;
    const box = t.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) continue; // read by a screen reader, never tapped
    n++;
    let h = box.height;
    const a = getComputedStyle(t, '::after');
    if (a.content !== 'none' && a.position === 'absolute' && getComputedStyle(t).position !== 'static') h = Math.max(h, t.offsetHeight - parseFloat(a.top) - parseFloat(a.bottom) || 0);
    if (h < 47.5) bad.push(`${el.localName}.${[...t.classList].join('.')} "${(el.getAttribute('aria-label') ?? t.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24)}" ${Math.round(h)}`);
  }
  return { bad: [...new Set(bad)], n, wide: document.documentElement.scrollWidth - innerWidth };
}, SMALL);

export default async function (part) {
  const p = (page) => panel(page);
  const click = async (page, locator) => { await locator.first().click(); await settled(page); };
  const sheet = (page) => p(page).locator('dash-modal');
  const tab = (page, name) => click(page, p(page).getByRole('tab', { name }));
  const settings = (page) => click(page, p(page).locator('button.setlink'));
  const allChores = async (page) => { await tab(page, /All chores/); };
  const media = async (page) => { await page.evaluate(() => window.dash.el.go('media')); await settled(page); await tab(page, /^TV/); await postersLoaded(page); };
  const tvShow = async (page) => { await media(page); await click(page, p(page).locator('button.poster')); await sheetLoaded(page); };

  // Each page: what to call it, its address, how to get there, and something that must be on it, so no page is measured empty.
  const pages = [
    ['Now, kid-safe', '?sun=up&user=kiosk', null, 'button.person'],
    ['Now, an admin with an update', '?sun=up&update=v9.9.9', null, '.chip hold-button'],
    ['Now, an admin with a restart waiting', '?sun=up&hafiles=restart', null, '.chip hold-button'],
    ['Notices', '?sun=up&update=v9.9.9&appliances=1&batteries=long', (page) => click(page, p(page).locator('.strip .smore')), 'dash-modal .strip.col'],
    ['Rooms', '?sun=up&view=rooms&busy=1&chores=1', null, 'section.room .ch-tick'],
    ['a room’s sheet', '?sun=up&view=rooms&busy=1&chores=1', (page) => click(page, p(page).locator('section.room button.rhead')), 'dash-modal .roomsheet'],
    ['All chores', '?sun=up&view=rooms&chores=1', allChores, '.ch-link'],
    ['Manage chores', '?sun=up&view=rooms&chores=1', async (page) => { await allChores(page); await click(page, p(page).getByRole('button', { name: 'Manage chores' })); }, 'dash-modal .ch-ri'],
    ['a chore’s form', '?sun=up&view=rooms&chores=1', async (page) => { await allChores(page); await click(page, p(page).locator('[aria-label^="Edit "]')); }, 'dash-modal .ch-form'],
    ['the Done toast', '?sun=up&view=rooms&chores=1', async (page) => { await allChores(page); await click(page, p(page).locator('.ch-tick')); await p(page).locator('.ch-toast').waitFor(); }, '.ch-toast .ch-un'],
    ['a chore’s Snooze sheet', '?sun=up&view=rooms&chores=1', async (page) => { await allChores(page); await click(page, p(page).locator('[aria-label^="Snooze "]')); }, 'dash-modal .ch-snooze'],
    ['Climate, kid-safe', '?sun=up&view=climate&user=kiosk', null, '.grown .gbtn'],
    ['Calendar', '?sun=up&view=calendar&sample=1', null, '.cchip'],
    ['Media playing', '?sun=up&view=media&playing=1', null, '.mctl button'],
    ['TV & Movies with one app down', '?sun=up&arr=1', async (page) => {
      await media(page);
      await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
      await settled(page);
    }, '.arrstale .sbtn'],
    ['Add', '?sun=up&arr=1', async (page) => {
      await media(page);
      await click(page, p(page).locator('button.arradd'));
      await sheet(page).locator('input.arrq').fill('*');
      await click(page, sheet(page).locator('.addsearch button'));
      await sheet(page).locator('.frow').first().waitFor();
    }, 'dash-modal .frow'],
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

  const at = async (width) => {
    for (const [name, qs, go, need] of pages) {
      const { page } = await open(qs, { width, height: 844 });
      if (go) await go(page);
      const there = await until(async () => (await p(page).locator(need).count()) > 0);
      await settled(page);
      const r = await measure(page);
      check(`Phone (${width}), ${name}: every button, link, field and hold is 48 px or more`, there && r.n > 0 && r.bad.length === 0, there ? r.bad.join('; ') : `no ${need}`);
      check(`Phone (${width}), ${name}: the page doesn’t scroll sideways`, r.wide <= 1, String(r.wide));
      await page.close();
    }

    // The two that reach over their neighbours: a finger on the added part really gets the link, not what is drawn there.
    for (const [name, qs, go, target, dy] of [
      ['Now’s "Today"', '?sun=up', null, '.hdlink', -6],
      ['a chore’s room name', '?sun=up&view=rooms&chores=1', allChores, '.ch-link', -22],
    ]) {
      const { page } = await open(qs, { width, height: 844 });
      if (go) await go(page);
      const hit = await p(page).locator(target).first().evaluate((el, off) => {
        el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect();
        const at = el.getRootNode().elementFromPoint(b.left + b.width / 2, b.top + off);
        return at === el || el.contains(at);
      }, dy);
      check(`Phone (${width}): a tap above ${name} opens it`, hit);
      await page.close();
    }
  };
  if (part(1)) await at(390);
  if (part(2)) await at(360);
}
