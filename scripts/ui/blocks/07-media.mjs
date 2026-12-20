// test:ui block 7: Media: pause and volume
// Run alone: npm run test:ui -- --only 7
import { check, settled, open, panel, until } from '../helpers.mjs';
export const title = '7. Media: pause and volume';
export default async function () {
  {
    const { page, calls } = await open('?sun=up&view=media&playing=1');
    const card = panel(page).locator('section.mcard', { hasText: 'Sample TV' });
    await card.getByRole('button', { name: 'Pause' }).click();
    await settled(page);
    check('media pause calls media_play_pause', calls.some((c) => c.includes('media_play_pause')));
    check('media button flips to Play', await until(async () => await card.getByRole('button', { name: 'Play' }).isVisible()));
    await card.getByRole('button', { name: 'Louder' }).click();
    await settled(page);
    check('louder sets volume 0.37', calls.some((c) => c.includes('volume_set') && c.includes('0.37')), calls.at(-1));
    await page.close();
  }
}
