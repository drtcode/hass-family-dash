// test:ui block 13: Air quality and media groups
// Run alone: npm run test:ui -- --only 13
import { check, settled, open, panel } from '../helpers.mjs';
export const title = '13. Air quality and media groups';
export default async function () {
  {
    const { page } = await open('?sun=up&view=rooms&air=1');
    // The harness puts the sample sensors in the first area that has a light; show the floor tab that holds it
    const em = panel(page).locator('section.room em.aq');
    for (let i = 0; i < (await panel(page).getByRole('tab').count()) && !(await em.count()); i++) {
      await panel(page).getByRole('tab').nth(i).click();
      await settled(page);
    }
    check('Air quality shows on the room card', (await em.count()) === 2, String(await em.count()));
    check('VOC over 220 ppb says High', (await em.nth(1).textContent()).includes('High'));
    await page.close();
    const m = await open('?sun=up&view=media');
    const heads = await panel(m.page).locator('h2').allTextContents();
    check('Media split into screens, speakers, groups', ['Screens', 'Speakers', 'Speaker groups'].every((h) => heads.includes(h)), heads.join(', '));
    await m.page.close();
  }
}
