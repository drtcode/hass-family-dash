// test:ui block 28: Kid-safe matches the person linked to the login, not only the user name
// Run alone: npm run test:ui -- --only 28
import { check, open, panel } from '../helpers.mjs';
export const title = '28. Kid-safe matches the person linked to the login, not only the user name';
export default async function () {
  {
    const { page } = await open('?sun=up&user=tablet&view=climate');
    const p = panel(page);
    check('Kid-safe by linked person: the PIN button shows', await p.locator('.grown .gbtn').count() === 1 && await p.locator('.grown hold-button').count() === 0);
    check('Kid-safe by linked person: climate locked', await p.getByRole('button', { name: /^Raise / }).first().isDisabled());
    await page.close();
  }
}
