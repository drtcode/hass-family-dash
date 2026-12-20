// test:ui block 38: Settings → Updates (admins): what runs, the newest signed, Check now
// Run alone: npm run test:ui -- --only 38
import { check, settled, open, panel, until } from '../helpers.mjs';
export const title = '38. Settings → Updates (admins): what runs, the newest signed, Check now';
export default async function () {
  {
    const settings = async (qs) => {
      const o = await open(qs);
      await panel(o.page).locator('button.gear').click(); await settled(o.page);
      return o;
    };
    {
      const { page, calls } = await settings('?sun=up&update=v0.0.1');
      const p = panel(page);
      check('Updates: admins see it at the top of Settings', (await p.locator('.setsheet h3.sh').first().textContent()) === 'Updates');
      await p.locator('.updcheck').click();
      check('Updates: Check now says Checking…', /Checking/.test(await p.locator('.updcheck').textContent()));
      await settled(page);
      check('Updates: Check now refreshes the sensor', calls.some((c) => c.includes('homeassistant update_entity') && c.includes('sensor.family_dash_latest')), calls.at(-1));
      check('Updates: same version → up to date', await until(async () => /up to date · checked just now/.test(await p.locator('.updrow').textContent())));
      await page.close();
    }
    {
      const { page } = await settings('?sun=up&update=v0.0.1&checkto=v9.9.9');
      const p = panel(page);
      await p.locator('.updcheck').click(); await settled(page);
      check('Updates: newer → "Update ready" and the hold right there', await until(async () => /Update v9\.9\.9 ready/.test(await p.locator('.updrow').textContent()) && await p.locator('.updrow hold-button').count() === 1 && await p.locator('.updcheck').count() === 0));
      await page.close();
    }
    {
      const { page } = await settings('?sun=up&update=v0.0.1&checkfail=1');
      const p = panel(page);
      await p.locator('.updcheck').click(); await settled(page);
      check('Updates: a failed check says try again', await until(async () => /Couldn’t check\. Try again/.test(await p.locator('.updrow').textContent()) && await p.locator('.updcheck').isEnabled()));
      await page.close();
    }
    {
      const { page } = await settings('?sun=up&update=none');
      const p = panel(page);
      check('Updates: no sensor → a hint, no button', /aren’t set up \(see DEPLOY\)/.test(await p.locator('.updhint').textContent()) && await p.locator('.updcheck').count() === 0);
      await page.close();
    }
    {
      const { page } = await open('?sun=up&user=kiosk&adult=1&update=v0.0.1');
      await panel(page).locator('button.gear').click(); await settled(page);
      check('Updates: not for non-admins (the tablet in adult mode)', await panel(page).locator('.setsheet').count() === 1 && await panel(page).locator('.updcheck, .updhint').count() === 0);
      await page.close();
    }
  }
}
