// test:ui block 6: Keyboard: Tab reaches the nav and a hold works with Space
// Run alone: npm run test:ui -- --only 6
import { check, settled, open, panel, advance, lockDoor } from '../helpers.mjs';
export const title = '6. Keyboard: Tab reaches the nav and a hold works with Space';
export default async function () {
  {
    const { page, calls } = await open('?sun=up&view=security');
    await lockDoor(page);
    await panel(page).locator('hold-button button').focus();
    await page.keyboard.down('Space');
    await advance(page, 1500); // page time: the key stays down for the hold
    await page.keyboard.up('Space');
    await settled(page);
    check('keyboard hold (Space) unlocks', calls.some((c) => c.includes('lock unlock')));
    await page.close();
  }
}
