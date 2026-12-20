// test:ui block 16: Heating modes: locked for kids, a grown-up can switch
// Run alone: npm run test:ui -- --only 16
import { check, settled, open, panel, grownUp } from '../helpers.mjs';
export const title = '16. Heating modes: locked for kids, a grown-up can switch';
export default async function () {
  {
    const { page, calls } = await open('?sun=down&view=climate&user=kiosk');
    const p = panel(page);
    const cc = p.locator('section.cc').first(); // the first thermostat, whatever it is called
    const off = cc.getByRole('radio', { name: 'Off' });
    check('kid-safe: modes locked', await off.isDisabled());
    await grownUp(page);
    await off.click();
    await settled(page);
    check('grown-up: Off sends set_hvac_mode', calls.some((c) => c.includes('set_hvac_mode') && c.includes('off')), calls.at(-1));
    check('Off hides the target', !(await cc.getByRole('button', { name: /^Raise / }).count()));
    await page.close();
  }
}
