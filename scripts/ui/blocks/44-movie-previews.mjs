// test:ui block 44: Movie previews (v0.23): the Preview button, its modal, the kid-safe gate, idle, and the switch. The local stub stands in for YouTube.
// Run alone: npm run test:ui -- --only 44
import { base, check, blockLogs, settled, panel, typePad, ready, sheetLoaded, postersLoaded, padKeys, until, browser } from '../helpers.mjs';
export const title = '44. Movie previews (v0.23): the Preview button, its modal, the kid-safe gate, idle, and the switch. The local stub stands in for YouTube.';
export default async function () {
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
        check(`Preview: ${t} has no Preview button (no trailer: not even "No preview")`, await btn(page).count() === 0 && await p.locator('dash-modal .showhead').count() === 1);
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
      check('Preview: browser offline → no Preview button (not even "Preview offline")', await btn(page).count() === 0 && await panel(page).locator('dash-modal .showhead').count() === 1);
      await page.close();
      const q = await lib('?sun=up&arr=1');
      await show(q, 'Sea of Lanterns');
      await q.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
      await settled(q);
      check('Preview: Radarr down → the Preview button goes away', await btn(q).count() === 0);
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
      const set = await p.locator('dash-modal .setgrid:has(.kidunrated)').textContent();
      check('Settings: the kids’ labels read "add or preview"', await p.locator('dash-modal select.kidlimit').getAttribute('aria-label') === 'Family: add or preview up to' && /Kids can add or preview unrated/.test(set), set);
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
    { // v0.29: Preview on Add's movie results
      const addOpen = async (page, term = '*') => {
        const p = panel(page);
        await p.locator('button.arradd').click(); await settled(page);
        await p.locator('dash-modal input.arrq').fill(term); await p.locator('dash-modal .addsearch button').click(); await settled(page);
        await until(async () => await p.locator('dash-modal .frow').count() > 0);
      };
      const row = (page, name) => panel(page).locator('dash-modal .frow', { hasText: name });
      const pvBtn = (page, name) => row(page, name).locator('.previewbtn');
      const focusedPv = (page) => page.evaluate(() => window.dash.el.shadowRoot.activeElement?.getAttribute('data-pv') ?? '');
      {
        const page = await lib('?sun=up&arr=1&arrfast=1');
        const p = panel(page);
        await addOpen(page, 'kite');
        check('Add Preview: a result with a trailer shows an enabled "Preview" before Add', await pvBtn(page, 'The Kite Festival').count() === 1 && /^Preview$/.test((await pvBtn(page, 'The Kite Festival').textContent()).trim())
          && await pvBtn(page, 'The Kite Festival').isEnabled() && await row(page, 'The Kite Festival').locator('.fbar > *').evaluateAll((els) => els.map((e) => e.className.split(' ')[0]).join(',')) === 'rating,previewbtn,sbtn');
        check('Add Preview: before a tap there is no frame', await p.locator('dash-preview').count() === 0 && !stub(page));
        await pvBtn(page, 'The Kite Festival').click(); await settled(page);
        const src = await p.locator('dash-preview iframe').getAttribute('src');
        check('Add Preview: a tap opens the window over Add, on the stub with that movie’s trailer', await modals(page) === 2 && src.startsWith('/src/dev/preview-stub.html?mode=ok#bbbbbbbbbb1?autoplay=1') && await p.locator('dash-modal .addsheet').count() === 1, src);
        await page.keyboard.press('Escape'); await settled(page);
        check('Add Preview: Esc closes only the window; Add and its results stay; focus is on that row’s Preview', await until(async () => await p.locator('dash-preview').count() === 0 && await modals(page) === 1 && await row(page, 'The Kite Festival').count() === 1 && await focusedPv(page) === 'addmv7001'), await focusedPv(page));
        await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
        check('Add Preview: closing Add leaves no window and no frame', await modals(page) === 0 && await p.locator('dash-preview').count() === 0 && !stub(page));
        await p.locator('button.arradd').click(); await settled(page);
        check('Add Preview: opening Add again does not restart the trailer', await p.locator('dash-preview').count() === 0 && !stub(page));
        await page.close();
      }
      {
        const page = await lib('?sun=up&arr=1&arrfast=1');
        await addOpen(page);
        check('Add Preview: a result with no trailer has no Preview button (and no "No preview")', await row(page, 'Backyard Film Club').count() === 1 && await pvBtn(page, 'Backyard Film Club').count() === 0 && await panel(page).locator('dash-modal .previewbtn').count() === 2);
        check('Add Preview: only the two results with a trailer have one', await panel(page).locator('dash-modal .previewbtn').count() === 2, String(await panel(page).locator('dash-modal .previewbtn').count()));
        await pvBtn(page, 'The Kite Festival').click(); await settled(page);
        await page.evaluate(() => window.dash.el.openSheet({ kind: 'scenes' })); await settled(page);
        check('Add Preview: a sheet swap drops the preview', await panel(page).locator('dash-preview').count() === 0 && await page.evaluate(() => window.dash.el.preview) === null);
        await page.close();
      }
      {
        const page = await lib('?sun=up&arr=1&arrfast=1', 'TV');
        await addOpen(page);
        check('Add Preview: Sonarr’s results have no Preview button', await panel(page).locator('dash-modal .frow').count() > 0 && await panel(page).locator('dash-modal .previewbtn').count() === 0);
        await page.close();
      }
      {
        const page = await lib('?sun=up&arr=1&arrfast=1&user=kiosk&pins=1');
        const p = panel(page);
        await addOpen(page);
        check('Add Preview (kid): within the limit, no lock', !(await pvBtn(page, 'The Kite Festival').getAttribute('class')).includes('locked'));
        check('Add Preview (kid): PG-13 shows the lock and "Preview"', (await pvBtn(page, 'Midnight Ferry').getAttribute('class')).includes('locked') && /^Preview$/.test((await pvBtn(page, 'Midnight Ferry').textContent()).trim()) && await pvBtn(page, 'Midnight Ferry').locator('svg').count() === 1);
        const rows0 = await p.locator('dash-modal .frow').count();
        await pvBtn(page, 'Midnight Ferry').click(); await pickAdult(page);
        check('Add Preview (kid): a tap asks for the PIN, not the preview', await padKeys(p) === 11 && await p.locator('dash-preview').count() === 0 && !stub(page));
        await typePin(page);
        check('Add Preview (kid): after the PIN, Add is back with its results and the window is open over it', await until(async () => await p.locator('dash-preview iframe').count() === 1 && await modals(page) === 2 && await p.locator('dash-modal .frow').count() === rows0), `${rows0} → ${await p.locator('dash-modal .frow').count()}`);
        await p.locator('dash-preview').getByRole('button', { name: 'Close' }).click(); await settled(page);
        check('Add Preview (kid): closing the window focuses that row’s Preview', await until(async () => await modals(page) === 1 && await focusedPv(page) === 'addmv7003'), await focusedPv(page));
        await page.close();
      }
      { // offline: the browser, and Radarr down (the results stay on screen)
        // v0.30: Add is off while the screen is offline, so search online first, then lose the network with Add open
        const page = await lib('?sun=up&arr=1&arrfast=1');
        await addOpen(page);
        await page.evaluate(() => { window.__DASH_OFFLINE__ = true; window.dispatchEvent(new Event('offline')); }); await settled(page);
        const b = pvBtn(page, 'The Kite Festival');
        check('Add Preview: browser offline → no Preview button on any result', await b.count() === 0 && await panel(page).locator('dash-modal .frow').count() > 0 && await panel(page).locator('dash-modal .previewbtn').count() === 0);
        await page.close();
        const q = await lib('?sun=up&arr=1&arrfast=1');
        await addOpen(q);
        await q.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
        await settled(q);
        check('Add Preview: Radarr down → no Preview button on Add, and the results stay', await pvBtn(q, 'The Kite Festival').count() === 0 && await row(q, 'The Kite Festival').count() === 1);
        await q.evaluate(() => window.dash.el.closeSheet()); await settled(q);
        await show(q, 'Sea of Lanterns');
        check('Movie page: Radarr down → no Preview button', await btn(q).count() === 0);
        await q.close();
      }
      { // the switch: with Movie previews off, Add shows no Preview either
        const page = await lib('?sun=up&arr=1&arrfast=1', 'Movies', { width: 1097, height: 617 }, { arr: { preview: false } });
        await addOpen(page);
        check('Add Preview: with Movie previews off, no result has a Preview button', await panel(page).locator('dash-modal .frow').count() > 0 && await panel(page).locator('dash-modal .previewbtn').count() === 0);
        await page.close();
      }
      { // the phone: every row fits at 390 px
        const page = await lib('?sun=up&arr=1&arrfast=1', 'Movies', { width: 390, height: 844 });
        await addOpen(page);
        const fit = async (pg) => pg.evaluate(() => {
          const sr = window.dash.el.shadowRoot;
          const rows = [...sr.querySelectorAll('dash-modal .frow')];
          const bad = [];
          for (const r of rows) {
            const rb = r.getBoundingClientRect();
            const parts = [...r.querySelectorAll('.pimg, .ftxt b, .rating, .previewbtn, .sbtn, .tag')].map((e) => [e.className.toString().split(' ')[0] || e.tagName, e.getBoundingClientRect()]);
            for (const [n, b] of parts) if (b.left < rb.left - 1 || b.right > rb.right + 1 || b.bottom > rb.bottom + 1 || b.right > innerWidth) bad.push(`${n} outside`);
            for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
              const a = parts[i][1], b = parts[j][1];
              if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`${parts[i][0]} over ${parts[j][0]}`);
            }
          }
          for (const r of rows) { const mids = [...r.querySelectorAll('.fbar > *')].map((e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; }); if (Math.max(...mids) - Math.min(...mids) > 6) bad.push('the row’s bar wraps'); }
          const t = rows.map((r) => r.querySelector('.previewbtn')?.getBoundingClientRect().height ?? 99);
          return { bad, rows: rows.length, w: document.documentElement.scrollWidth, tall: t.every((h) => h >= 44), words: rows.map((r) => (r.querySelector('.previewbtn')?.textContent ?? 'Preview').trim()) };
        });
        let f = await fit(page);
        check('Add Preview (phone): each row shows poster, title, rating, Preview and Add, nothing overlaps or leaves the row, no sideways scroll', f.rows >= 5 && f.bad.length === 0 && f.w <= 390 && f.tall && f.words.every((w) => w === 'Preview'), JSON.stringify(f));
        await page.close();
        const q = await lib('?sun=up&arr=1&arrfast=1', 'Movies', { width: 390, height: 844 });
        await addOpen(q);
        await q.evaluate(() => { window.__DASH_OFFLINE__ = true; window.dispatchEvent(new Event('offline')); }); await settled(q); // Add is off offline (v0.30): lose the network with Add open
        f = await fit(q);
        check('Add Preview (phone): offline, the rows have no Preview button and still fit', f.bad.length === 0 && f.w <= 390 && f.rows >= 5 && await panel(q).locator('dash-modal .previewbtn').count() === 0, JSON.stringify(f));
        await q.close();
      }
      { // reduced motion
        const page = await lib('?sun=up&arr=1&arrfast=1');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await addOpen(page, 'kite');
        await pvBtn(page, 'The Kite Festival').click(); await settled(page);
        const anim = await page.evaluate(() => getComputedStyle(window.dash.el.shadowRoot.querySelector('dash-preview').shadowRoot.querySelector('dash-modal').shadowRoot.querySelector('dialog')).animationName);
        check('Add Preview (reduced motion): no rise animation on the window', anim === 'none', anim);
        await page.close();
      }
    }
  }
}
