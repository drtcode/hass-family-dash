// test:ui block 12: Exit to Home Assistant: only where HA hides its sidebar. Kid-safe tablet: only in adult mode, a plain tap.
//     Other logins: a 4 s hold.
// Run alone: npm run test:ui -- --only 12
import { check, settled, open, panel, advance, grownUp, hold } from '../helpers.mjs';
export const title = '12. Exit to Home Assistant: only where HA hides its sidebar. Kid-safe tablet: only in adult mode, a plain tap.';
export default async function () {
  {
    const logs = [];
    const { page } = await open('?sun=up&sidebar=hidden', { width: 1097, height: 617 });
    page.on('console', (m) => { if (m.text().startsWith('[mock] hass-toggle-menu')) logs.push(m.text()); });
    const exit = panel(page).locator('hold-button.exit button');
    check('Exit sits at the bottom left', (await exit.boundingBox()).y > 617 - 80);
    await hold(page, exit, 1500);
    check('Exit (other logins): short hold does nothing', logs.length === 0, logs.join(' | '));
    await hold(page, exit, 4400);
    check('Exit (other logins): 4 s hold opens HA sidebar', logs.some((l) => l.includes('{"open":true}')), logs.join(' | '));
    check('Other logins: no Sleep button', !(await panel(page).locator('nav.rail button.sleep').count()));
    await page.close();
    const k = await open('?sun=up&sidebar=hidden&user=kiosk', { width: 1097, height: 617 });
    const klogs = [];
    k.page.on('console', (m) => { if (m.text().startsWith('[mock] hass-toggle-menu')) klogs.push(m.text()); });
    const kp = panel(k.page);
    check('Kid-safe: no Exit', !(await kp.locator('nav.rail .exit').count()));
    await grownUp(k.page);
    check('Adult mode: Exit shows, a plain button', await kp.locator('nav.rail button.exit').count() === 1 && !(await kp.locator('nav.rail hold-button.exit').count()));
    await kp.locator('nav.rail button.exit').click(); await settled(k.page);
    check('Adult mode: a tap on Exit opens HA sidebar', klogs.some((l) => l.includes('{"open":true}')), klogs.join(' | '));
    await kp.locator('.adultbar .abtn.lock').click(); await settled(k.page);
    check('Exit hides again after Lock', !(await kp.locator('nav.rail .exit').count()));
    await grownUp(k.page);
    await k.page.evaluate(() => { window.__DASH_ADULT_MS__ = 1; }); await advance(k.page, 5600); // page time: the 5 s idle tick ends adult mode
    check('Exit hides again when adult mode times out', !(await kp.locator('nav.rail .exit').count()));
    await k.page.close();
    const docked = await open('?sun=up&user=kiosk&adult=1', { width: 1097, height: 617 });
    check('Exit hidden when HA shows its sidebar', !(await panel(docked.page).locator('nav.rail .exit').count()));
    await docked.page.close();
    const phone = await open('?sun=up&sidebar=hidden&user=kiosk&adult=1', { width: 390, height: 844 });
    check('Phone: no Exit or Sleep, keeps the menu button', !(await panel(phone.page).locator('nav.rail .exit').count()) && !(await panel(phone.page).locator('nav.rail .sleep').count()) && await panel(phone.page).locator('button.menu').isVisible());
    await phone.page.close();
  }
}
