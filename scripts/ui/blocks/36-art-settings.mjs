// test:ui block 36: Art settings: style presets, Surprise, Custom…, picture fit
// Run alone: npm run test:ui -- --only 36
import { check, settled, open, panel } from '../helpers.mjs';
export const title = '36. Art settings: style presets, Surprise, Custom…, picture fit';
export default async function () {
  {
    const day = '?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1';
    const { page } = await open(day, { width: 1097, height: 617 });
    const p = panel(page);
    const fit = () => p.locator('.artmode img.painting').evaluate((e) => getComputedStyle(e).objectFit);
    check('Art fit: default shows the whole picture (contain)', await fit() === 'contain');
    await page.evaluate(() => { const all = JSON.parse(localStorage.getItem('mock-system-data')); window.dash.sysSet('family-dash-settings', { ...all['family-dash-settings'], art: { ...all['family-dash-settings'].art, fit: 'cover' } }); });
    await settled(page);
    check('Art fit: "Fill the screen" switches to cover', await fit() === 'cover');
    // The tablet saved art settings before "fit" existed: the house's "Fill the screen" must still apply.
    await page.evaluate(() => sessionStorage.setItem('mock-user-data', JSON.stringify({ ...JSON.parse(sessionStorage.getItem('mock-user-data') ?? '{}'),
      'family-dash-settings': { art: { enabled: true, idleMinutes: 10, rate: 'daily', source: 'auto', style: 'landscape', clock: true, allScreens: false } } })));
    await page.reload({ waitUntil: 'networkidle' }); await settled(page);
    check('Art fit: an older tablet layer doesn\'t undo the house\'s "Fill the screen"', await fit() === 'cover');
    check('Art: clock and details show by default', await p.locator('.artmode .artclock').count() === 1 && await p.locator('.artmode .artcap').count() === 1);
    await page.evaluate(() => { const all = JSON.parse(localStorage.getItem('mock-system-data')); window.dash.sysSet('family-dash-settings', { ...all['family-dash-settings'], art: { ...all['family-dash-settings'].art, clock: false, details: false } }); });
    await settled(page);
    check('Art: "Small clock" off hides the clock, despite an older tablet layer', await p.locator('.artmode .artclock').count() === 0);
    check('Art: "Show art details" off hides the title and credits', await p.locator('.artmode .artcap').count() === 0 && await p.locator('.artmode img.painting').count() === 1);
    await page.close();
  
    const a = await open('?sun=up', { width: 1280, height: 800 });
    const ap = panel(a.page);
    await ap.locator('nav.rail button.gear').click(); await settled(a.page);
    const sel = ap.locator('dash-modal select.artstyle');
    const opts = await sel.locator('option').allTextContents();
    check('Art style: a dropdown of presets, Surprise me and Custom…', opts.length === 14 && opts.includes('Landscapes') && opts.includes('Japanese woodblock prints')
      && opts.some((o) => o.startsWith('Surprise me')) && opts.at(-1) === 'Custom…', opts.join(', '));
    check('Art style: an old "landscape" shows as Landscapes', (await sel.evaluate((e) => e.selectedOptions[0].textContent)) === 'Landscapes');
    check('Art style: no text field until Custom…', await ap.locator('dash-modal input.artcustom').count() === 0);
    await sel.selectOption('custom'); await settled(a.page);
    const field = ap.locator('dash-modal input.artcustom');
    check('Art style: Custom… reveals a text field', await field.count() === 1);
    await field.fill('lighthouses'); await field.dispatchEvent('change');
    await ap.locator('dash-modal .fld', { hasText: 'Picture' }).locator('select').selectOption('cover');
    await ap.locator('dash-modal h3.sh', { hasText: 'Art mode' }).locator('xpath=following-sibling::div[contains(@class,"setsave")][1]//button').click();
    await settled(a.page);
    const saved = await a.page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings'].art);
    check('Art style: saved as custom text, fit saved', saved?.style === 'custom:lighthouses' && saved?.fit === 'cover', JSON.stringify(saved));
    await sel.selectOption('surprise');
    await ap.locator('dash-modal h3.sh', { hasText: 'Art mode' }).locator('xpath=following-sibling::div[contains(@class,"setsave")][1]//button').click();
    await settled(a.page);
    check('Art settings: a "Show art details" checkbox', await ap.locator('dash-modal input.artdetails').count() === 1 && await ap.locator('dash-modal input.artdetails').isChecked());
    check('Art style: Surprise me saves', (await a.page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings'].art.style)) === 'surprise');
    await a.page.close();
  }
}
