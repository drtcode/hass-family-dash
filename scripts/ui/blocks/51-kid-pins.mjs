// test:ui block 51: PIN login for older kids (I-059). Signing in from Now and from a locked button, what a kid's PIN unlocks (their own
// "Add or preview up to" limit) and what stays locked, how it ends, and that each kid's wrong tries are their own.
// Harness flags: ?kids=1 and ?kids=login, &kid=1 (src/dev/harness.ts). Run alone: npm run test:ui -- --only 51
import { check, blockLogs, settled, open, panel, advance, typePad, postersLoaded, until, PIN } from '../helpers.mjs';
export const title = '51. Kid PINs: sign in, a kid’s own limit, what stays locked, how it ends';
export default async function () {
  const KID_PIN = '1470';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
  const sizes = [{ width: 1097, height: 617 }, { width: 390, height: 844 }];
  /** A kid-safe page on the sample house, with the console kept for the "no PIN in the console" check. */
  const kiosk = async (more = '', vp = sizes[0]) => {
    const o = await open(`?sun=up&user=kiosk&kids=1${more}`, vp, { fixtures: 'sample' });
    const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
    o.page.on('console', (m) => logs.push(m.text()));
    await o.page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
    await until(async () => (await panel(o.page).locator('button.person[aria-label$="sign in"]').count()) > 0);
    return o;
  };
  const state = (page) => page.evaluate(() => ({ kid: window.dash.el.kidBy, adult: window.dash.el.adultBy, safe: window.dash.el.kidSafe }));
  const press = async (page, loc) => { await loc.click(); await settled(page); };
  const go = async (page, view) => { await page.evaluate((v) => window.dash.el.go(v), view); await settled(page); };
  const signInFromNow = async (page, name = 'Kai') => {
    await go(page, 'now');
    await press(page, panel(page).locator('button.person', { hasText: name }));
    await typePad(page, KID_PIN);
  };
  const padNames = async (page) => (await panel(page).locator('dash-modal .adult').allTextContents()).map((t) => t.trim().replace(/^\S(?=\s*[A-ZА-Я])/, '').trim());
  const sheetLabel = (page) => panel(page).locator('dash-modal').evaluate((m) => m.label);
  const sent = (page) => page.evaluate(() => (window.__ARR__?.calls ?? []).filter((c) => /_add$/.test(c[0])).length);
  const addSheet = async (page) => {
    await go(page, 'media');
    await press(page, panel(page).locator('.mediah [role=tab]', { hasText: 'Movies' }));
    await postersLoaded(page);
    await press(page, panel(page).locator('button.arradd'));
    await panel(page).locator('dash-modal input.arrq').fill('*');
    await press(page, panel(page).locator('dash-modal .addsearch button'));
  };
  const row = (page, name) => panel(page).locator('dash-modal .frow', { hasText: name });
  const words = async (loc) => (await loc.textContent()).trim();

  for (const vp of sizes) {
    const at = vp.width;
    const { page } = await kiosk('&sidebar=hidden', vp);
    const p = panel(page);
    check(`Kid (${at}): the name on Now says "Kai: sign in"`, (await p.locator('button.person[aria-label="Kai: sign in"]').count()) === 1);
    await press(page, p.locator('button.person', { hasText: 'Kai' }));
    check(`Kid (${at}): a name goes straight to the digits, in a sheet called PIN`, (await p.locator('dash-modal .key').count()) === 11 && (await sheetLabel(page)) === 'PIN', await sheetLabel(page));
    await typePad(page, KID_PIN);
    const bar = await p.locator('.adultbar').textContent();
    check(`Kid (${at}): the bar names Kai, with Lock and no PINs`, /Kai is signed in/.test(bar) && /Ends after 2 min without a touch/.test(bar) && (await p.locator('.adultbar .abtn').count()) === 1, bar);
    check(`Kid (${at}): the tablet stays kid-safe`, JSON.stringify(await state(page)) === '{"kid":"name:kai","adult":null,"safe":true}', JSON.stringify(await state(page)));
    check(`Kid (${at}): the page still fits`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && (at < 760 || await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)));
    check(`Kid (${at}): no Settings and no Exit`, (await p.locator('button.gear, button.setlink').count()) === 0 && (await p.locator('nav.rail .exit').count()) === 0);
    await go(page, 'climate');
    check(`Kid (${at}): climate stays locked`, await p.getByRole('button', { name: /^Raise / }).first().isDisabled());
    await go(page, 'security');
    check(`Kid (${at}): unlocking stays locked`, /Unlocking needs a grown-up/.test(await p.locator('main').textContent()) && (await p.locator('main hold-button[label*="nlock"]').count()) === 0);
    await go(page, 'rooms');
    check(`Kid (${at}): switches stay locked`, await p.locator('section.room button.tile.light:disabled').count() > 0 || await (async () => {
      for (let i = 0; i < await p.getByRole('tab').count(); i++) { await press(page, p.getByRole('tab').nth(i)); if (await p.locator('section.room button.tile.light:disabled').count()) return true; }
      return false;
    })());
    check(`Kid (${at}): the PIN button is "Unlock with a PIN"`, (await p.locator('.grown .gbtn[aria-label="Unlock with a PIN"]').count()) === 1);
    await go(page, 'calendar');
    check(`Kid (${at}): no New event`, (await p.getByRole('button', { name: 'Add event' }).count()) === 0);
    await page.close();
  }

  for (const vp of sizes) {
    const at = vp.width;
    const { page } = await kiosk('&arr=1&arrfast=1&adultms=600000', vp);
    const p = panel(page);
    // 4K for movies too, so the popover has a choice of quality
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings']; window.dash.sysSet('family-dash-settings', { ...s, arr: { ...s.arr, radarr: { hd: 1, uhd: 5 } } }); });
    await signInFromNow(page);
    await addSheet(page);
    const ferry = row(page, 'Midnight Ferry'), heist = row(page, 'Cold Harbor Heist');
    check(`Kid Add (${at}): PG-13 is above the house limit and within Kai’s: Add and Preview have no lock`,
      (await words(ferry.locator('.addbtn'))) === 'Add' && (await ferry.locator('.addbtn svg').count()) === 0 && (await ferry.locator('.previewbtn.locked').count()) === 0);
    check(`Kid Add (${at}): R is above Kai’s limit: "Grown-up"`, (await words(heist.locator('.addbtn'))) === 'Grown-up', await words(heist.locator('.addbtn')));
    await press(page, heist.locator('.addbtn'));
    await press(page, p.locator('#addpop button.popadd'));
    check(`Kid Add (${at}): its pad offers no kid`, !(await padNames(page)).some((n) => /Kai|Noor/.test(n)) && (await sheetLabel(page)) === 'Adult mode', `${await padNames(page)}`);
    await press(page, p.locator('dash-modal button.close, dash-modal [aria-label="Close"]').first());
    await addSheet(page);
    await press(page, ferry.locator('.addbtn'));
    check(`Kid Add (${at}): the popover says Add for Kai`, (await words(p.locator('#addpop button.popadd'))) === 'Add');
    const has4k = await p.locator('#addpop .seg.qual button.q4k').count();
    if (has4k) {
      await press(page, p.locator('#addpop .seg.qual button.q4k'));
      check(`Kid Add (${at}): 4K picked → "Grown-up"`, (await words(p.locator('#addpop button.popadd'))) === 'Grown-up');
      await press(page, p.locator('#addpop button.popadd'));
      check(`Kid Add (${at}): 4K’s pad offers no kid`, !(await padNames(page)).some((n) => /Kai|Noor/.test(n)) && (await sent(page)) === 0);
      await press(page, p.locator('dash-modal button.close, dash-modal [aria-label="Close"]').first());
      await addSheet(page);
      await press(page, ferry.locator('.addbtn'));
      await press(page, p.locator('#addpop .seg.qual button.q4k'));
      await press(page, p.locator('#addpop .seg.qual button.qhd'));
      check(`Kid Add (${at}): back on HD → "Add"`, (await words(p.locator('#addpop button.popadd'))) === 'Add');
    } else check(`Kid Add (${at}): the popover offers 4K`, false, 'no 4K button');
    await press(page, p.locator('#addpop button.popadd'));
    check(`Kid Add (${at}): Kai adds it with no PIN`, await until(async () => (await sent(page)) === 1) && (await p.locator('dash-modal .key').count()) === 0);
    await press(page, p.locator('dash-modal button.close, dash-modal [aria-label="Close"]').first());
    if (await p.locator('button.findall').isEnabled()) await press(page, p.locator('button.findall'));
    check(`Kid Add (${at}): Find missing follows the house setting (on: no PIN)`, (await p.locator('dash-modal .key, dash-modal .adult').count()) === 0);
    await page.close();
  }

  {
    // Nobody signed in: the button says "PIN", only the kid who may is offered, and the add goes through once
    const { page } = await kiosk('&arr=1&arrfast=1');
    const p = panel(page);
    await addSheet(page);
    const ferry = row(page, 'Midnight Ferry'), heist = row(page, 'Cold Harbor Heist');
    check('Add, nobody signed in: PG-13 says "PIN", R says "Grown-up"', (await words(ferry.locator('.addbtn'))) === 'PIN' && (await words(heist.locator('.addbtn'))) === 'Grown-up',
      `${await words(ferry.locator('.addbtn'))} / ${await words(heist.locator('.addbtn'))}`);
    await press(page, ferry.locator('.addbtn'));
    check('Add, nobody signed in: the popover says "PIN" too', (await words(p.locator('#addpop button.popadd'))) === 'PIN');
    await press(page, p.locator('#addpop button.popadd'));
    const names = await padNames(page);
    check('Add, nobody signed in: Kai is offered, Noor (limit G) is not', names.some((n) => /Kai/.test(n)) && !names.some((n) => /Noor/.test(n)), `${names}`);
    await press(page, p.locator('dash-modal .adult', { hasText: 'Kai' }));
    await typePad(page, KID_PIN);
    await until(async () => (await sent(page)) === 1);
    await advance(page, 1500);
    check('Add: after Kai’s PIN the add goes through once, and Kai is signed in', (await sent(page)) === 1 && (await state(page)).kid === 'name:kai', `${await sent(page)}`);
    await page.close();
  }

  {
    // Preview of a PG-13 movie through the pad
    const { page } = await kiosk('&arr=1&arrfast=1');
    const p = panel(page);
    await addSheet(page);
    await press(page, row(page, 'Midnight Ferry').locator('.previewbtn'));
    check('Preview, nobody signed in: locked, and Kai is offered', (await padNames(page)).some((n) => /Kai/.test(n)));
    await press(page, p.locator('dash-modal .adult', { hasText: 'Kai' }));
    await typePad(page, KID_PIN);
    check('Preview: after Kai’s PIN the trailer opens', await until(async () => (await p.locator('dash-preview').count()) === 1));
    await page.close();
  }

  {
    // Find missing switched off for the house: a kid's PIN does not open it
    const { page } = await kiosk('&arr=1');
    const p = panel(page);
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings']; window.dash.sysSet('family-dash-settings', { ...s, kids: { find: false } }); });
    await signInFromNow(page);
    await go(page, 'media');
    await press(page, p.locator('.mediah [role=tab]', { hasText: 'Movies' }));
    await postersLoaded(page);
    const find = p.locator('button.findall');
    if (await find.isEnabled()) {
      await press(page, find);
      check('Find off for kids: locked for a signed-in kid, and the pad offers no kid', (await p.locator('dash-modal .key, dash-modal .adult').count()) > 0 && !(await padNames(page)).some((n) => /Kai|Noor/.test(n)));
    } else check('Find off for kids: there is something missing to find', false, await find.textContent());
    await page.close();
  }

  {
    // How it ends: idle, Lock, Sleep, the night clock, a grown-up taking over, and the admin taking the kid off the list
    const idle = await kiosk('&adultms=2000');
    await signInFromNow(idle.page);
    await advance(idle.page, 6000);
    check('Ends: idle', (await state(idle.page)).kid === null && (await panel(idle.page).locator('.adultbar').count()) === 0, JSON.stringify(await state(idle.page)));
    await idle.page.close();

    const { page } = await kiosk('&adultms=99999999&pins=1');
    const p = panel(page);
    await signInFromNow(page);
    await press(page, p.locator('.adultbar .abtn.lock'));
    check('Ends: Lock', (await state(page)).kid === null && (await p.locator('.adultbar').count()) === 0);
    await signInFromNow(page);
    await press(page, p.locator('nav.rail button.sleep'));
    check('Ends: Sleep', (await state(page)).kid === null);
    await page.mouse.click(600, 300); await settled(page);
    await signInFromNow(page);
    await page.clock.setSystemTime(new Date('2026-12-11T23:30:00Z'));
    await advance(page, 6000);
    check('Ends: the night clock', (await p.locator('.night').count()) === 1 && (await state(page)).kid === null, JSON.stringify(await state(page)));
    await page.mouse.click(600, 300); await settled(page);
    await page.clock.setSystemTime(new Date('2026-12-11T14:00:00Z'));
    await advance(page, 6000);
    await signInFromNow(page);
    await go(page, 'climate');
    await press(page, p.locator('.grown .gbtn'));
    await press(page, p.locator('dash-modal .adult').first());
    await typePad(page, PIN);
    const adult = await state(page);
    check('A grown-up’s PIN takes over from a kid', adult.kid === null && !!adult.adult && !adult.safe, JSON.stringify(adult));
    await press(page, p.locator('.adultbar .abtn.lock'));
    check('The end of adult mode leaves nobody signed in', JSON.stringify(await state(page)) === '{"kid":null,"adult":null,"safe":true}', JSON.stringify(await state(page)));
    await signInFromNow(page);
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings']; window.dash.sysSet('family-dash-settings', { ...s, pinKids: [] }); });
    await settled(page);
    check('Ends: the admin takes Kai off the list → the bar goes at once', (await p.locator('.adultbar').count()) === 0 && (await state(page)).kid === null);
    await page.close();
  }

  {
    // Five wrong tries on Kai pause Kai's pad only; adult mode → PINs says so and Reset tries clears it
    const { page } = await kiosk('&pins=1&view=climate');
    const p = panel(page);
    const openPad = async (name) => {
      await press(page, p.locator('.grown .gbtn'));
      await press(page, p.locator('dash-modal .adult', { hasText: name }));
    };
    await openPad('Kai');
    for (let i = 0; i < 5; i++) await typePad(page, '0000');
    check('Tries: five wrong tries pause Kai’s pad', /Too many tries/.test(await p.locator('dash-modal .msg').textContent()) && await p.locator('dash-modal .key[aria-label="1"]').isDisabled());
    await page.keyboard.press('Escape'); await settled(page);
    await press(page, p.locator('.grown .gbtn'));
    await press(page, p.locator('dash-modal .adult').first());
    check('Tries: a grown-up’s pad is not paused', await p.locator('dash-modal .key[aria-label="1"]').isEnabled());
    await typePad(page, PIN);
    await press(page, p.locator('.adultbar .abtn', { hasText: 'PINs' }));
    const list = await p.locator('dash-modal .pins li').allTextContents();
    check('PINs (adult mode): the PIN kids are under the grown-ups, with "PIN set" or "No PIN"', list.length === 4 && /Kai.*PIN set/s.test(list[2]) && /Noor.*No PIN/s.test(list[3]), JSON.stringify(list.map((t) => t.replace(/\s+/g, ' '))));
    check('PINs (adult mode): says whose pad is paused', /Kai’s pad is paused for \d+ s\./.test(await p.locator('dash-modal .manage').textContent()), await p.locator('dash-modal .manage').textContent());
    await press(page, p.locator('dash-modal .gbtn', { hasText: 'Reset tries' }));
    check('PINs (adult mode): Reset tries clears it', (await p.locator('dash-modal .tryline').count()) === 0 && (await p.locator('dash-modal .gbtn', { hasText: 'Reset tries' }).count()) === 0);
    await page.close();
  }

  {
    // A PIN kid who has a login signs in as a kid, never in adult mode
    const { page } = await open('?sun=up&user=kiosk&kids=login', sizes[0], { fixtures: 'sample' });
    const logs = blockLogs();
    page.on('console', (m) => logs.push(m.text()));
    const p = panel(page);
    const who = p.locator('button.person[aria-label$="sign in"]');
    check('A PIN kid with a login: their name says "sign in"', await until(async () => (await who.count()) === 1));
    await press(page, who);
    await typePad(page, KID_PIN);
    const s = await state(page);
    check('A PIN kid with a login signs in as a kid, not in adult mode', !!s.kid && s.adult === null && s.safe && /is signed in/.test(await p.locator('.adultbar').textContent()), JSON.stringify(s));
    await page.close();
  }

  check('Kid PIN: never in the console', !blockLogs().some((l) => l.includes(KID_PIN) || l.includes(PIN)));
}
