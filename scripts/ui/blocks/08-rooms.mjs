// test:ui block 8: Rooms: lights work for kids, switches wait for a grown-up
// Run alone: npm run test:ui -- --only 8
import { check, settled, open, panel, firstLight, firstToggle } from '../helpers.mjs';
export const title = '8. Rooms: lights work for kids, switches wait for a grown-up';
export default async function () {
  {
    const { page, calls } = await open('?sun=up&user=kiosk');
    const p = panel(page);
    // (A switch on Now → Lights only shows when the house settings list it, which the sample house doesn't; Rooms below has them all.)
    await p.getByRole('button', { name: 'Rooms' }).click();
    // A switch lives on one of the floor tabs; look at each tab until a disabled switch shows
    let sw = null;
    for (let i = 0; i < (await p.getByRole('tab').count()) && !sw; i++) {
      await p.getByRole('tab').nth(i).click();
      await settled(page);
      sw = await firstToggle(p.locator('section.room'));
    }
    check('kid-safe: switch disabled in Rooms', sw !== null);
    // Try each tab in turn until one holds a light that is off (the tabs are the house's, so no names here)
    let light = null;
    for (let i = 0; i < (await p.getByRole('tab').count()) && !light; i++) {
      await p.getByRole('tab').nth(i).click();
      await settled(page);
      light = await firstLight(p.locator('section.room'), { off: true });
    }
    check('kid-safe: a room has a light that is off', light !== null);
    await light.click();
    await settled(page);
    check('kid-safe: room light still toggles', calls.some((c) => c.includes('light turn_on')), calls.at(-1));
    await page.close();
  }
}
