// test:ui block 42: TV & Movies: search and A–Z (v0.21)
// Run alone: npm run test:ui -- --only 42
import { base, check, settled, panel, ready, postersLoaded, browser, until } from '../helpers.mjs';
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
      check(`Search (${form}): nothing → "Nothing in TV matches" with Search for it and Clear`, /Nothing in TV matches “zzzz”/.test(await p.locator('.posters .empty').textContent()) && await p.locator('.posters .empty button.libclear').count() === 1 && await p.locator('.posters .empty button.libsearchfor').count() === 1);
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
    { // v0.30 (I-003): Find with no match at all → "Search for it" opens Add with the words; Clear stays
      const lookups = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).length, cmd);
      const css = (loc, prop) => loc.evaluate((el, pr) => getComputedStyle(el)[pr], prop);
      for (const [form, vp, touch, min] of [['1097', { width: 1097, height: 617 }, false, 56], ['phone', { width: 390, height: 844 }, true, 44]]) {
        const page = await lib('?sun=up&arr=1', vp, touch);
        const p = panel(page);
        await p.locator('input.libq').fill('zzzz'); await settled(page);
        const e = p.locator('.posters .empty');
        const sf = e.locator('button.libsearchfor'), cl = e.locator('button.libclear');
        check(`Search for it (${form}): the empty state reads "Nothing in TV matches “zzzz”"`, /Nothing in TV matches “zzzz”/.test(await e.locator('b').textContent()));
        const sb = await sf.boundingBox(), cb = await cl.boundingBox();
        check(`Search for it (${form}): "Search for it" sits above "Clear", stacked`, sb.y < cb.y && Math.abs(sb.x - cb.x) < 1, JSON.stringify({ sb, cb }));
        check(`Search for it (${form}): the two fills differ (ink, then card with a line edge)`, await css(sf, 'backgroundColor') !== await css(cl, 'backgroundColor')
          && await css(sf, 'backgroundColor') === await css(p.locator('button.libtoggle[aria-pressed="true"]').first(), 'backgroundColor')
          && /rgb/.test(await css(cl, 'boxShadow')), `${await css(sf, 'backgroundColor')} / ${await css(cl, 'backgroundColor')}`);
        check(`Search for it (${form}): both are full words, ${min} px or taller, inside the card`, sb.height >= min - 0.5 && cb.height >= min - 0.5 && /^Search for it$/.test((await sf.textContent()).trim()) && /^Clear$/.test((await cl.textContent()).trim())
          && await e.evaluate((el) => [...el.querySelectorAll('button')].every((b) => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1)), JSON.stringify({ sb, cb }));
        const n0 = await lookups(page, 'family_dash_sonarr_lookup');
        await sf.click(); await settled(page);
        check(`Search for it (${form}): a tap opens Add with the field filled and one lookup, no Search press`, await p.locator('dash-modal input.arrq').inputValue() === 'zzzz'
          && await until(async () => await lookups(page, 'family_dash_sonarr_lookup') === n0 + 1) && await p.locator('dash-modal .addsheet').count() === 1);
        check(`Search for it (${form}): Add shows "Nothing found" for the lookup`, await until(async () => /Nothing found/.test(await p.locator('dash-modal .addsheet').textContent())));
        await page.close();
      }
      {
        const page = await lib('?sun=up&arr=1', { width: 1097, height: 617 }, false, 'Movies');
        const p = panel(page);
        await p.locator('input.libq').fill('zzzz'); await settled(page);
        check('Search for it (Movies): "Nothing in Movies matches “zzzz”"', /Nothing in Movies matches “zzzz”/.test(await p.locator('.posters .empty b').textContent()));
        await p.locator('.posters .empty button.libsearchfor').click(); await settled(page);
        check('Search for it (Movies): opens Add for a movie, the Radarr lookup', await p.locator('dash-modal input.arrq').getAttribute('aria-label') === 'Find a movie' && await p.locator('dash-modal input.arrq').inputValue() === 'zzzz'
          && await until(async () => await lookups(page, 'family_dash_radarr_lookup') === 1) && await lookups(page, 'family_dash_sonarr_lookup') === 0);
        await page.close();
      }
      {
        const page = await lib('?sun=up&arr=1&arrunwatched=1');
        const p = panel(page);
        await p.locator('input.libq').fill('paper boats'); await settled(page); // in the library, but not watched: Watching hides it
        const e = p.locator('.posters .empty');
        check('Search for it: a term that only Watching hides keeps today’s words, with Clear only', /Nothing watched matches “paper boats”/.test(await e.textContent()) && await e.locator('button.libsearchfor').count() === 0 && await e.locator('button.libclear').count() === 1);
        await page.close();
      }
      {
        const page = await lib('?sun=up&arr=1&user=tablet');
        const p = panel(page);
        await p.locator('input.libq').fill('zzzz'); await settled(page);
        await p.locator('.posters .empty button.libsearchfor').click(); await settled(page);
        check('Search for it (kid-safe tablet): Add opens with no PIN pad', await p.locator('dash-modal .addsheet').count() === 1 && await p.locator('dash-modal .keys').count() === 0 && await p.locator('dash-modal input.arrq').inputValue() === 'zzzz');
        await page.close();
      }
      {
        const page = await lib('?sun=up&arr=1');
        const p = panel(page);
        await p.locator('input.libq').fill('zzzz'); await settled(page);
        await page.evaluate(async () => { window.__ARR__.down = 'sonarr'; await window.dash.el.loadArr(false); await window.dash.el.loadArr(false); }); await settled(page); // &arrdown=1 from the start shows the outage card instead of the library
        check('Search for it: with Sonarr down the button is disabled and Clear still works', await p.locator('.posters .empty button.libsearchfor').isDisabled() && await p.locator('.posters .empty button.libclear').isEnabled());
        await page.close();
      }
    }
    { // v0.32 (I-044): Missing only follows the Watching switch
      const page = await lib('?sun=up&arr=1&arrunwatched=1');
      const p = panel(page);
      const names = async () => (await titles(page)).sort().join('|');
      await p.locator('button.missonly').click(); await settled(page);
      check('Missing only, Watching on: the watched titles with something missing, as before', await names() === 'Harbor Lights|North Ridge|Planet Patrol', await names());
      await p.locator('button.watching').click(); await settled(page);
      check('Missing only, Watching off: the unwatched show with a gap, its chip the count (v0.38)', await names() === 'Tiny Inventors' && await until(async () => (await p.locator('button.poster .pchip').textContent()).trim() === '6 missing'), await names());
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await p.locator('button.missonly').click(); await p.locator('button.watching').click(); await settled(page);
      check('Missing only, Watching off (Movies): the unwatched movie without its file, not the one that has it', await names() === 'Sea of Lanterns', await names());
      await page.close();
      const q = await lib('?sun=up&arr=1');
      await panel(q).locator('button.missonly').click(); await panel(q).locator('button.watching').click(); await settled(q);
      check('Missing only, Watching off, nothing to list: "Everything not watched is here."', /Nothing missing/.test(await panel(q).locator('.posters .empty b').textContent()) && /^Everything not watched is here\.$/.test((await panel(q).locator('.posters .empty span').textContent()).trim()), await panel(q).locator('.posters .empty').textContent());
      await q.close();
    }
    { // v0.34 (I-061): Missing only with Watching off asks Sonarr which unwatched shows have aired episodes missing
      const asked = (page) => page.evaluate(() => window.__ARR__.calls.filter(([c]) => c.startsWith('family_dash_sonarr_missing_off')).length);
      const off = (qs) => lib(`?sun=up&arr=1&arrunwatched=1&arrunaired=1${qs}`);
      const names = async (page) => (await titles(page)).sort().join('|');
      const page = await off('');
      const p = panel(page);
      check('Missing (aired): not asked while Watching is on', await asked(page) === 0);
      await p.locator('button.watching').click(); await settled(page);
      check('Missing (aired): Watching off asks', await until(async () => await asked(page) === 1), String(await asked(page)));
      check('Missing (aired): a show with nothing aired reads "Not watching", not "Not out yet"', await until(async () => (await p.locator('button.poster', { hasText: 'Star Gazers' }).locator('.pchip').textContent()).trim() === 'Not watching'));
      await p.locator('button.missonly').click(); await settled(page);
      check('Missing (aired): Missing only lists Tiny Inventors, not the show whose missing episodes haven’t aired', await until(async () => await names(page) === 'Tiny Inventors'), await names(page));
      const count = async (pg) => (await panel(pg).locator('button.poster', { hasText: 'Tiny Inventors' }).locator('.pchip').textContent()).trim();
      check('Missing (aired): the unwatched show’s chip says how many aired episodes it lacks (v0.38)', await until(async () => await count(page) === '6 missing'), await count(page));
      await page.evaluate(async () => { window.__ARR__.failOff = true; await window.dash.el.loadArr(true); }); await settled(page);
      check('Missing (aired): a failed call keeps the last answer and is no Sonarr outage', await names(page) === 'Tiny Inventors' && await asked(page) === 2 && await p.locator('.arrdown, .arrretry').count() === 0, `${await names(page)} ${await asked(page)}`);
      check('Missing (aired): a failed call keeps the count too', await count(page) === '6 missing', await count(page));
      await page.close();
      const old = await off('&arrold=032');
      await panel(old).locator('button.watching').click(); await panel(old).locator('button.missonly').click(); await settled(old);
      check('Missing (aired): an older package guesses from the counts, and asks nothing', await until(async () => await names(old) === 'Star Gazers|Tiny Inventors') && await asked(old) === 0, await names(old));
      check('Missing (aired): without the call there is no count, the chip stays "Not watching"', await count(old) === 'Not watching', await count(old));
      await old.close();
    }
    { // v0.32 (I-046): the order is remembered per tab, a letter tap included
      const sortOn = async (page) => (await panel(page).locator('.libsort button[aria-pressed="true"]').textContent()).trim();
      const reload = async (page, tab = 'TV') => {
        await page.reload({ waitUntil: 'networkidle' }); await ready(page);
        await page.evaluate(() => window.dash.el.go('media')); await settled(page);
        await panel(page).locator('.mediah [role=tab]', { hasText: tab }).click(); await postersLoaded(page);
      };
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      await p.locator('.libsort button', { hasText: 'A–Z' }).click(); await settled(page);
      await reload(page);
      check('Order: A–Z on TV is kept after a reload', await sortOn(page) === 'A–Z', await sortOn(page));
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      check('Order: Movies keeps its own, To do first', await sortOn(page) === 'To do first');
      await page.close();
      const big1 = await lib(big);
      await panel(big1).locator('.azstrip button[aria-label="Jump to M"]').click(); await settled(big1);
      await reload(big1);
      check('Order: a letter tap is remembered as A–Z', await sortOn(big1) === 'A–Z', await sortOn(big1));
      await big1.close();
    }
    { // v0.32 (I-047): Find says how many more a switch hides
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      const q = p.locator('input.libq'), e = p.locator('.posters .empty');
      const more = async () => ((await e.locator('.libmore').textContent().catch(() => '')) ?? '').trim();
      await q.fill('paper boats'); await settled(page);
      const gap = () => page.evaluate(() => { const r = window.dash.el.shadowRoot; return r.querySelector('.lib .posters').getBoundingClientRect().top - r.querySelector('.libbar').getBoundingClientRect().bottom; });
      check('Find (short list): the words sit right under the bar, not down beside the tall side column', await gap() <= 24, String(await gap()));
      check('N more: "paper boats" says "1 more with Watching off", above Clear', await more() === '1 more with Watching off'
        && (await e.locator('.libmore').boundingBox()).y < (await e.locator('button.libclear').boundingBox()).y && await e.locator('.libmore').evaluate((el) => getComputedStyle(el).fontSize) === '16px', await more());
      await p.locator('button.watching').click(); await settled(page);
      check('N more: turning Watching off shows it, and the line goes', (await titles(page)).join('|') === 'Paper Boats' && await p.locator('.libmore').count() === 0);
      await p.locator('button.watching').click(); await q.fill('zzzz'); await settled(page);
      check('N more: no line when no title matches at all', await p.locator('.libmore').count() === 0 && await e.locator('button.libsearchfor').count() === 1);
      await p.locator('button.missonly').click(); await q.fill('snow day'); await settled(page); // a watched title with nothing missing
      check('N more: with Missing only on, a complete title says "1 more with Missing only off"', await more() === '1 more with Missing only off', await more());
      await page.close();
    }
  }
}
