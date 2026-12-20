// test:ui block 12b: Sleep (kid-safe tablet): Night clock at night or with art off, art by day; first tap only wakes
// Run alone: npm run test:ui -- --only 12b
import { check, settled, open, panel, firstLight } from '../helpers.mjs';
export const title = '12b. Sleep (kid-safe tablet): Night clock at night or with art off, art by day; first tap only wakes';
export default async function () {
  {
    const vp = { width: 1097, height: 617 };
    const night = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk&adult=1', vp);
    const np = panel(night.page);
    await night.page.mouse.click(600, 300); await settled(night.page); // a frozen clock starts idle: wake first
    await night.page.evaluate(() => window.dash.adult()); await settled(night.page);
    check('Sleep: awake and in adult mode before the tap', await np.locator('.night').count() === 0 && await np.locator('.adultbar').count() === 1);
    await np.locator('nav.rail button.sleep').click(); await settled(night.page);
    check('Sleep at night → Night clock, adult mode ended', await np.locator('.night').count() === 1 && await np.locator('.adultbar').count() === 0);
    await night.page.mouse.click(600, 300); await settled(night.page);
    check('Sleep: the first tap only wakes', await np.locator('.night').count() === 0 && await np.locator('dash-modal').count() === 0);
    const nightCalls = [];
    night.page.on('console', (m) => { if (m.text().startsWith('[mock] callService')) nightCalls.push(m.text()); });
    const nightLight = await firstLight(np.locator('.lights-grid'));
    check('Sleep: a light is on offer after waking', nightLight !== null);
    await nightLight.click(); await settled(night.page);
    check('After waking, the next tap works (not swallowed)', nightCalls.some((c) => c.includes('light turn_')), nightCalls.join(' | '));
    await night.page.close();
    const day = await open('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk', vp);
    const dp = panel(day.page);
    await dp.locator('nav.rail button.sleep').click(); await settled(day.page);
    check('Sleep by day, art off → Night clock', await dp.locator('.night').count() === 1 && await dp.locator('.artmode').count() === 0);
    await day.page.mouse.click(600, 300); await settled(day.page);
    await dp.locator('header.top button.person').first().click(); await settled(day.page);
    const hadSheet = await dp.locator('dash-modal').count() === 1;
    await day.page.evaluate(() => window.dash.el.sleep()); await settled(day.page);
    check('Sleep closes an open sheet', hadSheet && await dp.locator('dash-modal').count() === 0 && await dp.locator('.night').count() === 1);
    await day.page.close();
    const art = await open('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1', vp);
    const ap = panel(art.page);
    await art.page.mouse.click(600, 500); await settled(art.page); // wake from art first
    check('Sleep: awake before the tap', await ap.locator('.artmode').count() === 0);
    await ap.locator('nav.rail button.sleep').click(); await settled(art.page);
    check('Sleep by day, art on → art', await ap.locator('.artmode').count() === 1 && await ap.locator('.night').count() === 0);
    await art.page.close();
  }
}
