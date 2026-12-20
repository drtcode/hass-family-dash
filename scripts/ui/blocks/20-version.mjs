// test:ui block 20: Version, quietly, bottom right
// Run alone: npm run test:ui -- --only 20
import { check, open, panel } from '../helpers.mjs';
export const title = '20. Version, quietly, bottom right';
export default async function () {
  {
    const { page } = await open('?sun=up');
    const v = panel(page).locator('.ver');
    const b = await v.boundingBox();
    check('Version shows bottom right', /^v\d+\.\d+\.\d+/.test(await v.textContent()) && b.x > 1100 && b.y > 760, await v.textContent());
    await page.close();
  }
}
