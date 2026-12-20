// test:ui block 3: Hold-to-unlock: a short press does nothing, a long hold unlocks
// Run alone: npm run test:ui -- --only 3
import { check, open, panel, lockDoor, hold } from '../helpers.mjs';
export const title = '3. Hold-to-unlock: a short press does nothing, a long hold unlocks';
export default async function () {
  {
    const { page, calls } = await open('?sun=up&view=security');
    await lockDoor(page);
    const btn = panel(page).locator('hold-button').locator('button');
    await hold(page, btn, 300);
    check('short press does not unlock', !calls.some((c) => c.includes('lock unlock')));
    await hold(page, btn, 1500);
    check('long hold unlocks', calls.some((c) => c.includes('lock unlock')));
    const title = await panel(page).locator('#fd').textContent();
    check('door now shows unlocked', /unlocked/.test(title), title);
    await page.close();
  }
}
