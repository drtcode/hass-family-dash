// test:ui block 37: Swipes (real touch): art steps through paintings, sections follow the rail, the browser never goes back
// Run alone: npm run test:ui -- --only 37
import { base, check, settled, panel, firstDimmer, ready, browser } from '../helpers.mjs';
export const title = '37. Swipes (real touch): art steps through paintings, sections follow the rail, the browser never goes back';
export default async function () {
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
}
