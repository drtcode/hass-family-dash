// test:ui block 11: The real wall tablet: 1920×1080 at 175% is about 1097×617
// Run alone: npm run test:ui -- --only 11
import { check, open, panel } from '../helpers.mjs';
export const title = '11. The real wall tablet: 1920×1080 at 175% is about 1097×617';
export default async function () {
  {
    const vp = { width: 1097, height: 617 };
    const fits = (page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
    for (const qs of ['?now=2026-12-11T07:42:00Z&sun=up&sample=1', '?now=2026-12-11T19:55:00Z&sun=down']) {
      const { page } = await open(qs, vp);
      check(`1097×617: Now fits without scrolling (${qs.includes('sample') ? 'busy' : 'live'})`, await fits(page));
      await page.close();
    }
    const { page } = await open('?sun=down&sidebar=hidden&user=kiosk&view=climate', vp);
    const banner = await panel(page).locator('.grown').boundingBox();
    check('1097×617: PIN button on screen', !!banner && banner.y + banner.height <= 617);
    await page.close();
    // Worst case: adult mode on the kiosk shows 6 views + Settings + Dim + Sleep + Exit
    const worst = await open('?sun=down&sidebar=hidden&user=kiosk&view=climate&adult=1', vp);
    const wr = panel(worst.page).locator('nav.rail');
    const railFits = await wr.evaluate((n) => n.scrollHeight <= n.clientHeight + 1);
    const items = await wr.locator(':scope > button, :scope > hold-button').count();
    const minH = Math.min(...(await wr.locator(':scope > button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))));
    check('1097×617: rail fits in adult mode (Settings, Dim, Sleep, Exit), taps ≥ 56px', railFits && items >= 9 && minH >= 55.5
      && await wr.locator('button.exit').isVisible() && await wr.locator('button.sleep').isVisible(), `${items} items, min ${minH}`);
    await worst.page.close();
    const night = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk', vp);
    const nb = await panel(night.page).locator('.night .nsub').boundingBox();
    check('1097×617: night clock fits', !!nb && nb.y + nb.height <= 617);
    await night.page.close();
  }
}
