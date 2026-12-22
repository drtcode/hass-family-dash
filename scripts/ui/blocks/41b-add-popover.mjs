// test:ui block 41b: Add popover (v0.21): the choices per result, what it remembers, nothing passes through it, the kid gate at the tap
// Run alone: npm run test:ui -- --only 41b
import { base, check, blockLogs, settled, panel, ready, advance, postersLoaded, grownUp, padKeys, PIN, type, until, browser } from '../helpers.mjs';
export const title = '41b. Add popover (v0.21): the choices per result, what it remembers, nothing passes through it, the kid gate at the tap';
export default async function () {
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
      const tap = await page.evaluate(() => parseFloat(getComputedStyle(window.dash.el.shadowRoot.querySelector('.shell')).getPropertyValue('--tap')));
      let hs;
      check(`Add popover (${form}): every button is at least --tap (${tap}) tall`, await until(async () => { hs = await p.locator('#addpop button').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height)); return hs.length > 3 && hs.every((h) => h >= tap - 0.5) && tap === (form === 'tablet' ? 56 : 48); }), hs.join(','));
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
}
