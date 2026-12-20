// test:ui block 10: Signed updates: admins see it, the tablet doesn't; a failed check is reported
// Run alone: npm run test:ui -- --only 10
import { check, settled, open, panel, lockDoor, hold } from '../helpers.mjs';
export const title = '10. Signed updates: admins see it, the tablet doesn\'t; a failed check is reported';
export default async function () {
  {
    const { page, calls } = await open('?sun=up&update=v9.9.9');
    await lockDoor(page); // an unlocked door is a notice too, and the strip folds extra notices into "+N more"
    const chip = panel(page).locator('.chip', { hasText: 'Update v9.9.9 ready' });
    check('admin sees update ready', await chip.isVisible());
    await hold(page, chip.locator('hold-button button'), 1500);
    await settled(page);
    check('update calls shell_command with the version', calls.some((c) => c.includes('shell_command family_dash_update') && c.includes('v9.9.9')), calls.at(-1));
    check('failed signature is shown', await panel(page).locator('.chip', { hasText: 'Signature check FAILED' }).isVisible());
    await page.close();
    const kid = await open('?sun=up&update=v9.9.9&user=kiosk');
    check('kiosk sees no update', !(await panel(kid.page).locator('.chip', { hasText: 'Update' }).count()));
    await kid.page.close();
    const old = await open('?sun=up&update=v0.0.1');
    check('older release not offered', !(await panel(old.page).locator('.chip', { hasText: 'Update' }).count()));
    await old.page.close();
  }
}
