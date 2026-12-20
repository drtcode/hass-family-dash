// test:ui block 4: Kid-safe: climate locked; grown-up hold unlocks it
// Run alone: npm run test:ui -- --only 4
import { check, open, panel, grownUp, until } from '../helpers.mjs';
export const title = '4. Kid-safe: climate locked; grown-up hold unlocks it';
export default async function () {
  {
    const { page, calls } = await open('?sun=down&view=climate&user=kiosk');
    const plus = panel(page).getByRole('button', { name: /^Raise / }).first();
    check('kid-safe: climate buttons disabled', await plus.isDisabled());
    await grownUp(page);
    check('adult mode enables climate', !(await plus.isDisabled()));
    await plus.click();
    await until(async () => calls.some((c) => c.includes('set_temperature')));
    check('raise sends climate.set_temperature', calls.some((c) => c.includes('set_temperature')), calls.at(-1));
    await page.close();
  }
}
