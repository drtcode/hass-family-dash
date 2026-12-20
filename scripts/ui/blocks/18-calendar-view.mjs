// test:ui block 18: Calendar view: ranges, month grid, filters (remembered)
// Run alone: npm run test:ui -- --only 18
import { check, settled, open, panel } from '../helpers.mjs';
export const title = '18. Calendar view: ranges, month grid, filters (remembered)';
export default async function () {
  {
    const { page } = await open('?sun=up&sample=1&now=2026-12-11T07:42:00Z');
    const p = panel(page);
    await p.locator('button.hdlink').click();
    await settled(page);
    check('Now → Today opens the Calendar view', await p.locator('h1', { hasText: 'Calendar' }).count() === 1);
    await p.getByRole('tab', { name: 'Today', exact: true }).click();
    await settled(page);
    const today = await p.locator('.calbody button.ev').allTextContents();
    check('Today range: only today', today.length === 5 && !today.some((t) => t.includes('Dentist')), String(today.length)); // 4 sample events and the chore
    await p.getByRole('tab', { name: 'Month' }).click();
    await settled(page);
    check('Month grid: whole weeks', await p.locator('.mday').count() === 35);
    await p.locator('.mday[aria-label^="Sun, Dec 13"]').click();
    await settled(page);
    check('Tapping a day lists it', (await p.locator('.monthwrap .calbody').textContent()).includes('Birthday party'));
    await p.getByRole('tab', { name: 'Week' }).click();
    await settled(page);
    await p.locator('.cchip', { hasText: 'Family' }).click();
    await settled(page);
    const fam = await p.locator('.calbody').textContent();
    check('Filter: only Family shows', fam.includes('Swim lessons') && !fam.includes('Compost'), '');
    await page.reload({ waitUntil: 'networkidle' });
    await page.evaluate(() => { window.dash.el.view = 'calendar'; });
    await settled(page);
    const again = await p.locator('.cchip[aria-pressed="true"]').allTextContents();
    check('Filters are remembered', again.length === 1 && again[0].includes('Family'), again.join(','));
    await page.evaluate(() => localStorage.removeItem('family-dash-calendar'));
    await page.close();
  }
}
