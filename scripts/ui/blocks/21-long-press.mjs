// test:ui block 21: Long-press: no browser menu on the dashboard; text fields keep theirs
// Run alone: npm run test:ui -- --only 21
import { check, settled, open, panel } from '../helpers.mjs';
export const title = '21. Long-press: no browser menu on the dashboard; text fields keep theirs';
export default async function () {
  {
    const { page } = await open('?sun=up&sample=1&view=calendar');
    const p = panel(page);
    const menu = (loc) => loc.first().evaluate((el) => {
      const e = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    });
    const blocked = [];
    for (const sel of ['.calbody button.ev', '.rail button', 'main', '.page-h h1']) blocked.push([sel, await menu(p.locator(sel))]);
    await page.evaluate(() => { window.dash.el.view = 'now'; });
    await settled(page);
    for (const sel of ['button.tile.light', '.card', '.strip, .chip']) if (await p.locator(sel).count()) blocked.push([sel, await menu(p.locator(sel))]);
    await page.evaluate(() => { window.dash.el.view = 'security'; });
    await settled(page);
    if (await p.locator('.cam').count()) blocked.push(['.cam', await menu(p.locator('.cam'))]);
    check('Long-press: no menu on tiles, cards, cameras, rail', blocked.every(([, b]) => b), blocked.filter(([, b]) => !b).map(([s]) => s).join(','));
    await page.evaluate(() => { window.dash.el.view = 'calendar'; });
    await settled(page);
    await p.getByRole('button', { name: 'Add event' }).first().click();
    await settled(page);
    const input = p.locator('dash-modal input[type="text"]').first();
    check('Long-press: text fields keep their menu', !(await menu(input)));
    check('Text fields stay selectable', (await input.evaluate((el) => getComputedStyle(el).userSelect)) === 'text');
    await page.close();
  }
}
