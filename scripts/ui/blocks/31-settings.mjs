// test:ui block 31: Settings (⚙): who can edit, house vs tablet layer, live apply, reset
// Run alone: npm run test:ui -- --only 31
import { base, check, settled, open, panel, grownUp, hold, PIN, openPad, type, until, browser } from '../helpers.mjs';
export const title = '31. Settings (⚙): who can edit, house vs tablet layer, live apply, reset';
export default async function () {
  // The two ways the house is out of reach, each made (`up` false) and mended, as in block 55.
  const CUTS = [
    ['disconnected', (page, up) => page.evaluate((u) => window.dash.socket(u), up)],
    ['offline', (page, up) => page.evaluate((u) => { window.__DASH_OFFLINE__ = !u; window.dispatchEvent(new Event(u ? 'online' : 'offline')); }, up)],
  ];
  /** [selector, [[disabled, words], ...]] for each control in the open sheet. */
  const controls = async (page, sels) => Promise.all(sels.map(async (s) => [s, await panel(page).locator(`dash-modal ${s}`).evaluateAll((els) => els.map((e) => [e.disabled, e.textContent.trim()]))]));
  const all = (got, disabled) => got.every(([, l]) => l.length > 0 && l.every(([d]) => d === disabled));
  const words = (got) => JSON.stringify(got.map(([s, l]) => [s, l.map(([, t]) => t)]));
  /** Each cut in turn: every control is off with its words unchanged, `more(how)` checks, then each is on again. */
  const cycle = async (page, what, sels, more) => {
    const was = await controls(page, sels);
    check(`${what}: connected, they are on`, all(was, false), JSON.stringify(was));
    for (const [how, set] of CUTS) {
      await set(page, false); await settled(page);
      const got = await controls(page, sels);
      check(`${what} (${how}): off, with the same words`, all(got, true) && words(got) === words(was), JSON.stringify(got));
      if (more) await more(how);
      await set(page, true); await settled(page);
      const back = await controls(page, sels);
      check(`${what} (${how}): on again when the connection is back`, all(back, false), JSON.stringify(back));
    }
  };
  {
    const batteryChip = (page) => panel(page).locator('.strip .chip', { hasText: 'batteries low' });
    const kid = await open('?sun=up&user=kiosk');
    check('Settings: hidden in kid-safe', await panel(kid.page).locator('nav.rail button.gear').count() === 0);
    await kid.page.close();
  
    // Admin: edits the house layer; a second screen in the same house follows live and after a reload.
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const a = await ctx.newPage(), b = await ctx.newPage();
    for (const pg of [a, b]) { await pg.goto(base + '?sun=up', { waitUntil: 'networkidle' }); await settled(pg); }
    check('Settings: batteries chip before (threshold 40%)', await batteryChip(b).count() === 1);
    await panel(a).locator('nav.rail button.gear').click(); await settled(a);
    check('Settings: admins can edit the house settings', (await panel(a).locator('dash-modal .pinhint').textContent()).includes('every screen') && await panel(a).locator('dash-modal .sbtn').count() >= 5);
    check('Settings: admins get the PIN controls', await panel(a).locator('dash-modal .pinadmin .sbtn', { hasText: 'Allow PIN setup' }).count() === 1);
    await panel(a).locator('dash-modal .pinadmin .sbtn', { hasText: 'Allow PIN setup' }).click(); await settled(a);
    const adminRec = await a.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-pin-admin']);
    check('Settings: "Allow PIN setup" writes a new nonce for 10 min, and offers "Close"', adminRec?.setup?.forMs === 600000 && /^[0-9a-f]{24}$/.test(adminRec.setup.nonce)
      && await panel(a).locator('dash-modal .pinadmin .sbtn', { hasText: 'Close PIN setup now' }).count() === 1);
    await panel(a).locator('dash-modal .pinadmin .sbtn', { hasText: 'Close PIN setup now' }).click(); await settled(a);
    check('Settings: "Close PIN setup now" writes forMs 0', (await a.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-pin-admin'])).setup.forMs === 0);
    const lb = panel(a).locator('dash-modal .fld', { hasText: 'Low battery' }).locator('input');
    await lb.fill('30'); await lb.dispatchEvent('change');
    await panel(a).locator('dash-modal .setsave .sbtn').first().click(); await settled(a);
    check('Settings: save says where it applies', (await panel(a).locator('dash-modal .setmsg').textContent()).includes('every screen'));
    check('Settings: the other screen applies it live', await batteryChip(b).count() === 0);
    await b.reload({ waitUntil: 'networkidle' }); await settled(b);
    check('Settings: still applied after a reload', await batteryChip(b).count() === 0);
    const reset = panel(a).locator('dash-modal hold-button button', { hasText: /^Hold to reset/ });
    await reset.scrollIntoViewIfNeeded();
    await hold(a, reset, 2400);
    await settled(a);
    check('Settings: reset brings the YAML back everywhere', await batteryChip(b).count() === 1);
    await ctx.close();
  
    // I-105, I-117: the admin's controls while cut, and what Hold to reset says.
    const adm = await open('?sun=up&arr=1');
    const m = panel(adm.page).locator('dash-modal');
    await panel(adm.page).locator('nav.rail button.gear').click(); await settled(adm.page);
    await m.locator('.pinadmin .sbtn', { hasText: 'Allow PIN setup' }).click(); await settled(adm.page);
    await m.locator('input.arrurl.sonarr').fill('http://nas.local:9000'); // a typed address: Save is on
    await m.locator('input.arrurl.radarr').fill('http://nas.local:9001');
    const low = m.locator('.fld', { hasText: 'Low battery' }).locator('input');
    await low.fill('30'); await low.dispatchEvent('change'); await settled(adm.page);
    await cycle(adm.page, 'Settings, admin', ['.save-night', '.save-art', '.save-calendars', '.save-arr', '.save-people', '.save-names', '.save-fridgeDoorMinutes',
      '.arrsave', '.arrtest', '.arrinsecure', '.updcheck', '.pinadmin .sbtn'], async (how) => {
      check(`Settings, admin (${how}): a draft typed before the cut is still there`, (await low.inputValue()) === '30' && (await m.locator('input.arrurl.sonarr').inputValue()) === 'http://nas.local:9000');
    });
    await m.locator('.save-night').click(); await settled(adm.page);
    check('Settings, admin: Save works after the cut', (await m.locator('.setmsg', { hasText: 'Saved for every screen.' }).count()) === 1
      && (await adm.page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings'].lowBattery)) === 30);
    check('Settings: Reset says what happens to kid PINs (I-117)', (await m.locator('.resetnote').allTextContents()).join() === 'Clears everything saved here; the YAML settings apply again. Kid PINs given here end too: a kid with a Home Assistant login then counts as a grown-up, unless adults in the YAML settings says who is one.'
      && (await m.locator('.resetnote code').allTextContents()).join() === 'adults', (await m.locator('.resetnote').allTextContents()).join());
    await adm.page.close();
  
    // Kiosk + a settings adult's PIN: edits the tablet layer; "Use house settings" clears it.
    const { page } = await open('?sun=up&user=kiosk&pins=1&view=climate');
    const p = panel(page);
    await openPad(page); await type(page, PIN);
    check('Settings: gear shows in adult mode', await until(async () => await p.locator('nav.rail button.gear').count() === 1));
    await p.locator('nav.rail button.gear').click(); await settled(page);
    check('Settings: tablet edits say they stay on this login', (await p.locator('dash-modal .pinhint').textContent()).includes('this tablet login'));
    check('Settings: the tablet can’t change how long adult mode lasts', await p.locator('dash-modal .fld', { hasText: 'Adult mode lasts' }).count() === 0);
    check('Settings: no PIN admin buttons in the tablet layer', await p.locator('dash-modal .pinadmin').count() === 0);
    const lbk = p.locator('dash-modal .fld', { hasText: 'Low battery' }).locator('input');
    await lbk.fill('30'); await lbk.dispatchEvent('change');
    await p.locator('dash-modal .setsave .sbtn').first().click(); await settled(page);
    check('Settings: tablet save', (await p.locator('dash-modal .setmsg').textContent()).includes('this tablet login'));
    await page.keyboard.press('Escape'); await page.evaluate(() => window.dash.el.go('now')); await settled(page);
    check('Settings: the tablet layer applies', await batteryChip(page).count() === 0);
    await p.locator('nav.rail button.gear').click(); await settled(page);
    await cycle(page, 'Settings, tablet', ['.save-night', '.save-people', '.save-names', 'button.sbtn:text-is("Use house settings")']);
    check('Settings: Use house settings says nothing about kid PINs', await p.locator('dash-modal .resetnote').count() === 0 && !/Kid PINs given here/.test(await p.locator('dash-modal .setsheet').textContent()));
    await p.locator('dash-modal .sbtn', { hasText: 'Use house settings' }).click(); await settled(page);
    await page.keyboard.press('Escape'); await settled(page);
    check('Settings: "Use house settings" drops the tablet layer', await batteryChip(page).count() === 1);
    await page.close();
  
    // Kiosk + an adult who isn't in settingsAdults: read-only.
    const h = await open('?sun=up&user=kiosk&view=climate&setadults=0');
    await grownUp(h.page);
    await panel(h.page).locator('nav.rail button.gear').click(); await settled(h.page);
    check('Settings: an adult outside settingsAdults gets read-only settings', await panel(h.page).locator('dash-modal .sbtn').count() === 0
      && await panel(h.page).locator('dash-modal input[type=number]').first().isDisabled());
    await h.page.close();
  
    // Older Home Assistant without system data: read-only, with a hint.
    const old = await open('?sun=up&sysdata=0');
    await panel(old.page).locator('nav.rail button.gear').click(); await settled(old.page);
    check('Settings: no system data → read-only with a hint', (await panel(old.page).locator('dash-modal .pinhint').textContent()).includes('YAML') && await panel(old.page).locator('dash-modal .sbtn:not(.updcheck):not(.copybtn)').count() === 0); // Check now and Copy (Updates) stay: they need no stored settings
    await old.page.close();
  
    // Phone: a Settings link at the end of Now.
    const ph = await open('?sun=up', { width: 390, height: 844 });
    check('Settings: phone link on Now', await panel(ph.page).locator('button.setlink').count() === 1);
    await ph.page.close();
  }
}
