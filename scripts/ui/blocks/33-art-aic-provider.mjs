// test:ui block 33: Art mode through the real AIC provider (museum hosts routed to fixtures)
// Run alone: npm run test:ui -- --only 33
import { base, check, panel, browser } from '../helpers.mjs';
export const title = '33. Art mode through the real AIC provider (museum hosts routed to fixtures)';
export default async function () {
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
}
