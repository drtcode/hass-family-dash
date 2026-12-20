// test:ui block 1: Light toggle is optimistic and calls HA
// Run alone: npm run test:ui -- --only 1
import { check, settled, open, panel, firstLight } from '../helpers.mjs';
export const title = '1. Light toggle is optimistic and calls HA';
export default async function () {
  {
    const { page, calls } = await open('?sun=up');
    const tile = await firstLight(panel(page), { off: true });
    check('a light that is off is found', tile !== null);
    await tile.click();
    check('light turns on at once', (await tile.getAttribute('aria-pressed')) === 'true');
    await settled(page);
    check('light calls light.turn_on', calls.some((c) => c.includes('light turn_on')), calls.at(-1));
    // 2. Scene
    await panel(page).locator('.scenes .grid3 button.tile').first().click(); // the first scene, whatever it is called
    await settled(page);
    check('scene calls scene.turn_on', calls.some((c) => c.includes('scene turn_on')));
    await page.close();
  }
}
