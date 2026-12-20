// test:ui block 32: Art mode (fake provider)
// Run alone: npm run test:ui -- --only 32
import { check, settled, open, panel, advance, grownUp, until } from '../helpers.mjs';
export const title = '32. Art mode (fake provider)';
export default async function () {
  {
    const day = '?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1';
    const { page, calls } = await open(day, { width: 1097, height: 617 });
    const p = panel(page);
    check('Art: shows in the day after idle', await p.locator('.artmode img.painting').count() === 1);
    check('Art: title, artist and credit', (await p.locator('.artcap').textContent()).includes('Sample museum'));
    const before = await page.evaluate(() => window.dash.el.artPick?.slot);
    await page.evaluate(() => { window.__ART__.lists = 0; });
    await page.reload({ waitUntil: 'networkidle' }); await settled(page);
    const lists = await page.evaluate(() => window.__ART__.lists);
    check('Art: a reload keeps the painting (no new search)', await p.locator('.artmode img.painting').count() === 1 && lists === 0, String(lists));
    await page.mouse.click(600, 500); await settled(page);
    check('Art: the first tap only wakes', await p.locator('.artmode').count() === 0 && !calls.some((c) => c.includes('callService')));
    await page.evaluate(() => { window.__DASH_NOW__ = '2026-12-12T14:00:00Z'; window.dash.el.lastTouch = 0; });
    await advance(page, 5600); // page time: the idle tick picks the new day's painting
    let after;
    check('Art: a new day brings a new painting', await until(async () => { after = await page.evaluate(() => window.dash.el.artPick?.slot); return await p.locator('.artmode img.painting').count() === 1 && !!before && !!after && before !== after; }), `${before} → ${after}`);
    await page.close();
    const night = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk&art=1', { width: 1097, height: 617 });
    check('Art: the Night clock wins at night', await panel(night.page).locator('.night').count() === 1 && await panel(night.page).locator('.artmode').count() === 0);
    await night.page.close();
    const off = await open('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=fail', { width: 1097, height: 617 });
    check('Art: offline before the first painting → dark screen + clock', await panel(off.page).locator('.artmode .artclock.big').count() === 1 && await panel(off.page).locator('.artmode img').count() === 0);
    await off.page.close();
    const adult = await open('?now=2026-12-11T14:00:00Z&sun=up&user=kiosk&art=1&view=climate', { width: 1097, height: 617 });
    await adult.page.mouse.click(600, 500); await settled(adult.page); // wake from art first
    await grownUp(adult.page);
    check('Art: not while someone is using the screen', await panel(adult.page).locator('.artmode').count() === 0 && await panel(adult.page).locator('.adultbar').count() === 1);
    await adult.page.evaluate(() => { window.dash.el.lastTouch = 0; });
    await advance(adult.page, 5600); // page time: the idle tick starts art mode
    check('Art: art ends adult mode', await until(async () => await panel(adult.page).locator('.artmode').count() === 1 && await panel(adult.page).locator('.adultbar').count() === 0));
    await adult.page.close();
    const admin = await open('?now=2026-12-11T14:00:00Z&sun=up&art=1');
    check('Art: kid-safe screens only, unless "every screen"', await panel(admin.page).locator('.artmode').count() === 0);
    await admin.page.close();
  }
}
