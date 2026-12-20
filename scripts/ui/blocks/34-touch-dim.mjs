// test:ui block 34: Slide-to-dim with real touch (CDP touch events, so the browser's own pan/cancel rules apply)
// Run alone: npm run test:ui -- --only 34
import { base, check, settled, panel, firstDimmer, ready, advance, browser } from '../helpers.mjs';
export const title = '34. Slide-to-dim with real touch (CDP touch events, so the browser\'s own pan/cancel rules apply)';
export default async function () {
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
}
