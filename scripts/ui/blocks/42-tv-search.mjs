// test:ui block 42: TV & Movies: search and A–Z (v0.21)
// Run alone: npm run test:ui -- --only 42
import { base, check, settled, panel, ready, postersLoaded, browser } from '../helpers.mjs';
export const title = '42. TV & Movies: search and A–Z (v0.21)';
export default async function () {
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
      check(`Search (${form}): nothing → "Nothing watched matches" with Clear`, /Nothing watched matches “zzzz”/.test(await p.locator('.posters .empty').textContent()) && await p.locator('.posters .empty button.libclear').count() === 1);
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
}
