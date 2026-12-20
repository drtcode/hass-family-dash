// test:ui block 29: Caching loader (deploy/loader.js against the built dist/, served with Range support)
// Run alone: npm run test:ui -- --only 29
import { check, settled, open, panel, browser } from '../helpers.mjs';
export const title = '29. Caching loader (deploy/loader.js against the built dist/, served with Range support)';
export default async function () {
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
}
