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
      check('Installer line: no sensor → no block', await p.locator('.instline').count() === 0);
      await page.close();
    }
    {
      const { page } = await open('?sun=up&user=kiosk&adult=1&update=v0.0.1');
      await panel(page).locator('button.gear').click(); await settled(page);
      check('Updates: not for non-admins (the tablet in adult mode)', await panel(page).locator('.setsheet').count() === 1 && await panel(page).locator('.updcheck, .updhint').count() === 0);
      check('Installer line: not for non-admins (the tablet in adult mode)', await panel(page).locator('.instline, .copybtn').count() === 0);
      await page.close();
    }
    // ---------- the installer line (I-021) ----------
    const line = (p) => p.locator('.instline');
    const cmd = (p) => p.locator('.instline .cmdbox').textContent();
    const why = (p) => p.locator('.instline .instwhy').textContent();
    {
      const { page } = await settings('?sun=up&update=v0.0.1&arr=1&chores=1');
      const p = panel(page);
      check('Installer line: right under the Updates row', await page.evaluate(() => document.querySelector('family-dash-panel').shadowRoot.querySelector('.updrow').nextElementSibling?.classList.contains('instline')));
      check('Installer line: a choice of the three installed lines', (await line(p).getByRole('tab').allTextContents()).join('|') === 'Dashboard|TV & Movies|House chores', (await line(p).getByRole('tab').allTextContents()).join('|'));
      check('Installer line: nothing needed → Dashboard, "only when the release notes say so"', /bash -s -- [\w.-]+\//.test(await cmd(p)) && (await why(p)) === 'Only run this when the release notes say so.', await why(p));
      await line(p).getByRole('tab', { name: 'TV & Movies' }).click(); await settled(page);
      check('Installer line: the pick changes the line (--arr)', /bash -s -- --arr /.test(await cmd(p)), await cmd(p));
      await line(p).getByRole('tab', { name: 'House chores' }).click(); await settled(page);
      check('Installer line: the pick changes the line (--chores)', /bash -s -- --chores /.test(await cmd(p)));
      await page.close();
    }
    {
      const { page } = await settings('?sun=up&update=v0.0.1');
      check('Installer line: only the dashboard installed → no choice', await line(panel(page)).getByRole('tab').count() === 0 && await line(panel(page)).locator('.cmdbox').count() === 1);
      await page.close();
    }
    for (const [qs, pick, reason] of [['&arr=1&arrold=031', 'TV & Movies', /latest TV & Movies/], ['&oldloader=1', null, /turn on caching/], ['&chores=old', 'House chores', /update House chores/]]) {
      const { page } = await settings(`?sun=up&update=v0.0.1${qs}`);
      const p = panel(page);
      const chosen = pick ? await line(p).locator('[role=tab][aria-selected=true]').textContent() : 'Dashboard';
      check(`Installer line (${qs}): the needed line is picked, with its reason`, chosen === (pick ?? 'Dashboard') && reason.test(await why(p)), `${chosen}: ${await why(p)}`);
      await page.close();
    }
    {
      const { page } = await settings('?sun=up&update=v0.0.1&checkto=v9.9.9&oldloader=1');
      const p = panel(page);
      await p.locator('.updcheck').click();
      check('Installer line: an update ready → install it first', await until(async () => (await why(p)) === 'Install the update first. This line can change with it.'), await why(p));
      await page.close();
    }
    {
      // Copy: the clipboard, the old way without it (plain http), and neither.
      const ways = [
        ['clipboard', () => { window.__clip = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__clip.push(t); } } }); }],
        ['no clipboard', () => { window.__clip = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }); document.execCommand = () => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; window.__clip.push(a?.value?.slice(a.selectionStart, a.selectionEnd)); return true; }; }],
        ['neither', () => { window.__clip = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }); document.execCommand = () => false; }],
      ];
      for (const [name, stub] of ways) {
        const { page } = await settings('?sun=up&update=v0.0.1');
        const p = panel(page);
        await page.evaluate(stub);
        const text = await cmd(p);
        await line(p).locator('.copybtn').click(); await settled(page);
        const said = async () => line(p).locator('.copymsg').textContent();
        if (name === 'neither') {
          check('Copy: neither way works → press and hold the line', await until(async () => (await said()) === 'Press and hold the line to copy it.'), await said());
          check('Copy: neither way works → the line is selected', (await page.evaluate(() => String(getSelection()))).replace(/\s/g, '') === text.replace(/\s/g, ''));
        } else {
          check(`Copy (${name}): says "Copied."`, await until(async () => (await said()) === 'Copied.'), await said());
          check(`Copy (${name}): the whole line is what was copied`, (await page.evaluate(() => window.__clip)).join('') === text);
          check(`Copy (${name}): no text field is left behind`, await p.locator('.instline textarea').count() === 0);
        }
        await page.close();
      }
    }
    {
      const { page } = await open('?sun=up&update=v0.0.1&arr=1&chores=1', { width: 390, height: 844 });
      await panel(page).locator('button.setlink').click(); await settled(page);
      const wide = await page.evaluate(() => { const d = document.querySelector('family-dash-panel').shadowRoot.querySelector('dash-modal').shadowRoot.querySelector('dialog'); return [d.scrollWidth, d.clientWidth, document.documentElement.scrollWidth, innerWidth]; });
      const sheet = await panel(page).locator('.setsheet').evaluate((e) => [e.scrollWidth, e.clientWidth]);
      check('Installer line (390): no sideways scroll', wide[2] <= wide[3] && wide[0] <= wide[1] + 1 && sheet[0] <= sheet[1] + 1, `${wide} ${sheet}`);
      await page.close();
    }
  }
}
