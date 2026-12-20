// test:ui block 5: Night clock: waking tap presses nothing underneath
// Run alone: npm run test:ui -- --only 5
import { check, settled, open, panel } from '../helpers.mjs';
export const title = '5. Night clock: waking tap presses nothing underneath';
export default async function () {
  {
    const { page, calls } = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk');
    check('night clock shows', await panel(page).locator('.night').isVisible());
    await page.mouse.click(1000, 700); // where the lights sit
    await settled(page);
    check('waking tap removes night clock', !(await panel(page).locator('.night').count()));
    check('waking tap pressed nothing', calls.length === 0, calls.join(' | '));
    await page.close();
  }
}
