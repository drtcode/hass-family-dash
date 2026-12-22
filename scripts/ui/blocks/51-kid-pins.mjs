// test:ui block 51: PIN login for older kids (I-059). Signing in from Now and from a locked button, what a kid's PIN unlocks (their own
// "Add or preview up to" limit) and what stays locked, how it ends, and that each kid's wrong tries are their own. Add's "For" starts
// on the signed-in kid (I-066), and a kid changes their own PIN from the amber bar (I-067).
// Harness flags: ?kids=1 and ?kids=login, &kid=1 (src/dev/harness.ts). Run alone: npm run test:ui -- --only 51
import { check, blockLogs, settled, open, panel, advance, typePad, postersLoaded, until, PIN } from '../helpers.mjs';
export const title = '51. Kid PINs: sign in, a kid’s own limit, what stays locked, how it ends';
export const parts = 4; // run side by side; each section says its part
export default async function (part) {
  const KID_PIN = '1470', NEW_PIN = '8642', OTHER_PIN = '9753';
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

  if (part(1)) for (const vp of sizes) {
    const at = vp.width;
    const { page } = await kiosk('&sidebar=hidden', vp);
    const p = panel(page);
    check(`Kid (${at}): the name on Now says "Kai: sign in"`, (await p.locator('button.person[aria-label="Kai: sign in"]').count()) === 1);
    await press(page, p.locator('button.person', { hasText: 'Kai' }));
    check(`Kid (${at}): a name goes straight to the digits, in a sheet called PIN`, (await p.locator('dash-modal .key').count()) === 11 && (await sheetLabel(page)) === 'PIN', await sheetLabel(page));
    await typePad(page, KID_PIN);
    const bar = await p.locator('.adultbar').textContent();
    const buttons = (await p.locator('.adultbar .abtn').allTextContents()).map((t) => t.trim());
    check(`Kid (${at}): the bar names Kai, with Change PIN and Lock and no PINs`, /Kai is signed in/.test(bar) && /Ends after 2 min without a touch/.test(bar) && buttons.join() === 'Change PIN,Lock', `${bar} / ${buttons}`);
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

  if (part(1)) for (const vp of sizes) {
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

  if (part(1)) {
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

  if (part(1)) {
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

  if (part(1)) {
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

  if (part(1)) {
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

  if (part(2)) {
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

  if (part(2)) {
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

  // ---------- I-066: Add's "For" starts on the signed-in kid ----------
  if (part(2)) for (const vp of sizes) {
    const at = vp.width;
    const { page } = await kiosk('&arr=1&arrfast=1&adultms=600000&sidebar=hidden', vp);
    const p = panel(page);
    const house = (arr) => page.evaluate((more) => { const s = JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings']; window.dash.sysSet('family-dash-settings', { ...s, arr: { ...s.arr, radarr: { hd: 1, folders: { 'name:kai': '/data/movies-kids' } }, ...more } }); }, arr);
    const pressed = () => p.locator('#addpop .who button[aria-pressed="true"]').getAttribute('title');
    const roots = () => page.evaluate(() => (window.__ARR__?.calls ?? []).filter((c) => c[0] === 'family_dash_radarr_add').map((c) => c[1].root));
    const add = async (name) => { await press(page, row(page, name).locator('.addbtn')); };
    const cancel = () => press(page, p.locator('#addpop button.popcancel'));
    await house({});

    // Opened before sign-in: Family, the add goes there, and the next one starts on Kai
    await addSheet(page);
    await add('Midnight Ferry');
    check(`For (${at}): nobody signed in → Family`, (await pressed()) === 'Family', await pressed());
    await press(page, p.locator('#addpop button.popadd'));
    await press(page, p.locator('dash-modal .adult', { hasText: 'Kai' }));
    await typePad(page, KID_PIN);
    check(`For (${at}): the add that asked for the PIN goes where its popover said (Family)`, await until(async () => (await roots()).length === 1) && (await roots())[0] === '/data/movies', `${await roots()}`);
    await settled(page);
    await add('Owl Post');
    check(`For (${at}): the next popover starts on Kai`, (await pressed()) === 'Kai', await pressed());
    await press(page, p.locator('#addpop button.popadd'));
    check(`For (${at}): the add goes to Kai’s folder`, await until(async () => (await roots()).length === 2) && (await roots())[1] === '/data/movies-kids', `${await roots()}`);

    // Picked by hand: kept for the rest of the sheet
    await add('The Kite Festival');
    await press(page, p.locator('#addpop .who button.fam'));
    await press(page, p.locator('#addpop button.popadd'));
    await until(async () => (await roots()).length === 3);
    await add('Cold Harbor Heist');
    check(`For (${at}): Kai picks Family, and the next popover keeps Family`, (await pressed()) === 'Family', await pressed());
    await cancel();
    await press(page, p.locator('dash-modal button.close, dash-modal [aria-label="Close"]').first());

    // With a house default: the kid wins while signed in, and it is the default again after Lock
    const grown = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings'].people[0].entity);
    await house({ person: grown });
    await addSheet(page);
    await add('Cold Harbor Heist');
    const kidSide = await pressed();
    await cancel();
    await press(page, p.locator('dash-modal button.close, dash-modal [aria-label="Close"]').first());
    await press(page, p.locator('.adultbar .abtn.lock'));
    await addSheet(page);
    await add('Cold Harbor Heist');
    const after = await pressed();
    check(`For (${at}): signed in, Kai wins over the house default; after Lock it starts on the default`, kidSide === 'Kai' && after !== 'Kai' && after !== 'Family', `${kidSide} → ${after}`);
    await page.close();
  }

  // Idle ends the sign-in under an open popover: its untouched preselection is not remembered as a pick
  if (part(2)) for (const vp of sizes) {
    const at = vp.width;
    const { page } = await kiosk('&arr=1&arrfast=1&adultms=600000&sidebar=hidden', vp);
    const p = panel(page);
    const pressed = () => p.locator('#addpop .who button[aria-pressed="true"]').getAttribute('title');
    await signInFromNow(page);
    await addSheet(page);
    await press(page, row(page, 'The Kite Festival').locator('.addbtn'));
    const before = await pressed();
    await page.evaluate(() => { window.__DASH_ADULT_MS__ = 1000; }); // only now: signing in and opening the sheet take longer
    await advance(page, 6000);
    const ended = (await state(page)).kid;
    await press(page, p.locator('#addpop button.popadd'));
    await press(page, row(page, 'Owl Post').locator('.addbtn'));
    check(`For (${at}): idle ends the sign-in under an open popover; the next popover starts on Family, not the kid`, before === 'Kai' && ended === null && (await state(page)).kid === null && (await pressed()) === 'Family', `${before} / ${ended} → ${(await state(page)).kid} / ${await pressed()}`);
    await page.close();
  }

  // ---------- I-067: a kid changes their own PIN ----------
  const kidRecord = (page) => page.evaluate(() => { const r = JSON.parse(sessionStorage.getItem('mock-user-data'))['family-dash-pins']; return { pin: r.kidPins?.['name:kai'] ?? '', lock: r.kidLocks?.['name:kai'] ?? { fails: 0, until: 0 }, adults: r.lock }; });
  const opens = (page, pin) => page.evaluate(async (tried) => {
    const { verifyPin } = await import('/src/pin.ts');
    return verifyPin(tried, JSON.parse(sessionStorage.getItem('mock-user-data'))['family-dash-pins'].kidPins?.['name:kai']);
  }, pin);
  const hint = async (page) => (await panel(page).locator('dash-modal .pinhint').textContent()).trim();
  const prompt = async (page) => (await panel(page).locator('dash-modal .prompt').textContent()).trim();
  const padMsg = async (page) => (await panel(page).locator('dash-modal .msg').textContent()).trim();
  const changeBtn = (page) => panel(page).locator('.adultbar .abtn.own');
  /** Signs Kai in, opens Change PIN and types the current PIN, up to "Choose a new PIN". */
  const toNew = async (page) => {
    if (!(await state(page)).kid) await signInFromNow(page);
    await press(page, changeBtn(page));
    await typePad(page, KID_PIN);
  };
  const closeSheet = async (page) => { await page.keyboard.press('Escape'); await settled(page); };

  if (part(2)) for (const vp of sizes) {
    const at = vp.width;
    const { page } = await kiosk('&adultms=600000&sidebar=hidden', vp);
    const p = panel(page);
    await signInFromNow(page);
    const box = await changeBtn(page).boundingBox();
    check(`Change PIN (${at}): looks 44 px high, like Lock`, Math.round(box.height) === 44, JSON.stringify(box));
    const tap = await changeBtn(page).evaluate((b) => { const s = getComputedStyle(b, '::after'); return b.offsetHeight - parseFloat(s.top) - parseFloat(s.bottom); });
    check(`Change PIN (${at}): its tap area is 56 px`, tap >= 56, `${tap}`);
    check(`Change PIN (${at}): the page still fits`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && (at < 760 || await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)));
    await press(page, changeBtn(page));
    check(`Change PIN (${at}): a sheet called PIN asks for the current one`, (await sheetLabel(page)) === 'PIN' && (await prompt(page)) === 'Enter your current PIN', `${await sheetLabel(page)} / ${await prompt(page)}`);
    await typePad(page, '0000');
    check(`Change PIN (${at}): a wrong current PIN`, (await padMsg(page)) === 'Wrong PIN. Try again.' && (await prompt(page)) === 'Enter your current PIN');
    await typePad(page, KID_PIN);
    check(`Change PIN (${at}): then "Choose a new PIN", and the kid’s count is cleared`, (await prompt(page)) === 'Choose a new PIN' && (await kidRecord(page)).lock.fails === 0, await prompt(page));
    await typePad(page, NEW_PIN);
    check(`Change PIN (${at}): then "Enter it again"`, (await prompt(page)) === 'Enter it again', await prompt(page));
    await typePad(page, OTHER_PIN);
    check(`Change PIN (${at}): two different new PINs start again`, (await padMsg(page)) === 'Those didn’t match. Start again.' && (await prompt(page)) === 'Choose a new PIN', await padMsg(page));
    await typePad(page, NEW_PIN);
    await typePad(page, NEW_PIN);
    check(`Change PIN (${at}): "Your PIN is changed.", in a sheet called PIN`, (await hint(page)) === 'Your PIN is changed.' && (await sheetLabel(page)) === 'PIN', `${await hint(page)} / ${await sheetLabel(page)}`);
    check(`Change PIN (${at}): still signed in, and setup stayed closed`, (await state(page)).kid === 'name:kai' && await page.evaluate(() => window.dash.el.setupWin.until === 0));
    await closeSheet(page);
    await press(page, p.locator('.adultbar .abtn.lock'));
    await signInFromNow(page);
    check(`Change PIN (${at}): after Lock the old PIN fails`, (await state(page)).kid === null && (await padMsg(page)) === 'Wrong PIN. Try again.');
    await typePad(page, NEW_PIN);
    check(`Change PIN (${at}): and the new one works`, (await state(page)).kid === 'name:kai', JSON.stringify(await state(page)));
    await page.close();
  }

  if (part(3)) for (const vp of sizes) {
    const at = vp.width;
    const { page } = await kiosk('&adultms=600000&sidebar=hidden', vp);
    const p = panel(page);
    // Lock, and then idle, at "Choose a new PIN": nothing is saved
    await toNew(page);
    const before = (await kidRecord(page)).pin;
    await page.evaluate(() => window.dash.el.lock()); // the sheet covers the bar's button
    await settled(page);
    check(`Change PIN (${at}): Lock at "Choose a new PIN" closes the pad and saves nothing`, (await p.locator('dash-modal').count()) === 0 && (await kidRecord(page)).pin === before);
    await toNew(page);
    await page.evaluate(() => { window.__DASH_ADULT_MS__ = 1000; });
    await advance(page, 8000);
    check(`Change PIN (${at}): idle at "Choose a new PIN" closes the pad and saves nothing`, (await p.locator('dash-modal').count()) === 0 && (await state(page)).kid === null && (await kidRecord(page)).pin === before);
    await page.evaluate(() => { window.__DASH_ADULT_MS__ = 600000; });

    // An admin resets the PINs at "Enter it again": nothing is saved, and no PIN comes back
    await toNew(page);
    await typePad(page, NEW_PIN);
    await page.evaluate(() => window.dash.sysSet('family-dash-pin-admin', { reset: { id: 'reset-one-1', at: Date.now() } }));
    await until(async () => (await p.locator('dash-modal .key').count()) === 0);
    await settled(page);
    check(`Change PIN (${at}): a reset at "Enter it again" says there is no PIN, and saves nothing`, /^No PINs yet\./.test(await hint(page)) && (await kidRecord(page)).pin === '', await hint(page));
    await closeSheet(page);
    check(`Change PIN (${at}): no PIN, no Change PIN`, (await changeBtn(page).count()) === 0 && (await p.locator('.adultbar .abtn.lock').count()) === 1);
    await page.close();
  }

  if (part(3)) for (const vp of sizes) {
    const at = vp.width;
    // A reset at "Enter your current PIN" while setup is open: an ordinary setup pad, the first four digits count
    const { page } = await kiosk('&adultms=600000', vp);
    const p = panel(page);
    await signInFromNow(page);
    const open = { nonce: 'setup-one-1', at: 0, forMs: 600000 };
    await page.evaluate((w) => window.dash.sysSet('family-dash-pin-admin', { setup: { ...w, at: Date.now() } }), open);
    await press(page, changeBtn(page));
    check(`Change PIN (${at}): with setup open it still asks for the current PIN`, (await prompt(page)) === 'Enter your current PIN', await prompt(page));
    await page.evaluate((w) => window.dash.sysSet('family-dash-pin-admin', { setup: { ...w, at: Date.now() }, reset: { id: 'reset-two-2', at: Date.now() } }), open);
    await until(async () => (await p.locator('dash-modal .prompt').textContent().catch(() => '')) === 'New PIN for Kai');
    await typePad(page, NEW_PIN);
    check(`Change PIN (${at}): a reset at the current PIN with setup open: the first four digits are the new PIN`, (await prompt(page)) === 'Enter it again', await prompt(page));
    await typePad(page, NEW_PIN);
    await until(async () => (await p.locator('dash-modal').count()) === 0);
    check(`Change PIN (${at}): …and it works`, await opens(page, NEW_PIN) && (await state(page)).kid === 'name:kai');
    await page.close();
  }

  if (part(3)) for (const vp of sizes) {
    const at = vp.width;
    const { page } = await kiosk('&adultms=600000', vp);
    const p = panel(page);
    // Another screen of this login changes the PIN while the pad asks for the new one
    await toNew(page);
    await page.evaluate(async (other) => {
      const { hashPin } = await import('/src/pin.ts');
      const data = JSON.parse(sessionStorage.getItem('mock-user-data'));
      data['family-dash-pins'].kidPins['name:kai'] = hashPin(other);
      sessionStorage.setItem('mock-user-data', JSON.stringify(data));
    }, OTHER_PIN);
    await typePad(page, NEW_PIN);
    await typePad(page, NEW_PIN);
    await until(async () => (await p.locator('dash-modal .key').count()) === 0);
    check(`Change PIN (${at}): changed on a second screen → "Your PIN changed. Nothing was saved."`, (await hint(page)) === 'Your PIN changed. Nothing was saved.' && (await sheetLabel(page)) === 'PIN', `${await hint(page)} / ${await sheetLabel(page)}`);
    check(`Change PIN (${at}): the other screen’s PIN works`, await opens(page, OTHER_PIN) && !(await opens(page, NEW_PIN)));
    await closeSheet(page);

    // A save that fails keeps the old PIN, and a retry works
    await press(page, changeBtn(page));
    await typePad(page, OTHER_PIN);
    await page.evaluate(() => {
      const h = window.dash.el.hass, real = h.callWS;
      window.__realWS__ = () => { h.callWS = real; };
      h.callWS = (m) => (m.type === 'frontend/set_user_data' ? Promise.reject(new Error('offline')) : real(m));
    });
    await typePad(page, NEW_PIN);
    await typePad(page, NEW_PIN);
    await until(async () => /Couldn’t save/.test(await padMsg(page)));
    check(`Change PIN (${at}): a failed save says so and asks for a new one again`, (await padMsg(page)) === 'Couldn’t save the PIN. Try again.' && (await prompt(page)) === 'Choose a new PIN', await padMsg(page));
    check(`Change PIN (${at}): …the old PIN still works, in memory too`, await opens(page, OTHER_PIN) && await page.evaluate(() => window.dash.el.pins.kidPins['name:kai'] === JSON.parse(sessionStorage.getItem('mock-user-data'))['family-dash-pins'].kidPins['name:kai']));
    await page.evaluate(() => window.__realWS__());
    await typePad(page, NEW_PIN);
    await typePad(page, NEW_PIN);
    await until(async () => (await p.locator('dash-modal .key').count()) === 0);
    check(`Change PIN (${at}): a retry works`, (await hint(page)) === 'Your PIN is changed.' && await opens(page, NEW_PIN), await hint(page));
    await closeSheet(page);

    // Offline
    await page.evaluate(() => window.dash.socket(false));
    await settled(page);
    check(`Change PIN (${at}): disabled while the socket is down`, await changeBtn(page).isDisabled());
    await page.evaluate(() => window.dash.socket(true));
    await settled(page);
    check(`Change PIN (${at}): back with it`, await changeBtn(page).isEnabled());
    await page.close();
  }

  if (part(4)) for (const vp of sizes) {
    const at = vp.width;
    // Five wrong current PINs pause Kai's pad only
    const { page } = await kiosk('&adultms=600000&pins=1', vp);
    const p = panel(page);
    await signInFromNow(page);
    await press(page, changeBtn(page));
    for (let i = 0; i < 5; i++) await typePad(page, '0000');
    const r = await kidRecord(page);
    check(`Change PIN (${at}): five wrong tries pause Kai’s pad only`, /Too many tries/.test(await padMsg(page)) && await p.locator('dash-modal .key[aria-label="1"]').isDisabled()
      && r.lock.fails === 5 && r.lock.until > 0 && r.adults.fails === 0, JSON.stringify(r));
    await closeSheet(page);
    await press(page, p.locator('.adultbar .abtn.lock'));
    await go(page, 'climate');
    await press(page, p.locator('.grown .gbtn'));
    await press(page, p.locator('dash-modal .adult').first());
    check(`Change PIN (${at}): a grown-up’s pad is not paused`, await p.locator('dash-modal .key[aria-label="1"]').isEnabled());
    await typePad(page, PIN);
    check(`Change PIN (${at}): a grown-up has no Change PIN`, !!(await state(page)).adult && (await changeBtn(page).count()) === 0 && (await p.locator('.adultbar .abtn').allTextContents()).join().includes('PINs'));
    await page.close();
  }

  /** Taps a whole PIN without waiting for the pad to finish with it: for a save that the check holds back. */
  const tapPin = async (page, pin) => { for (const d of pin) await panel(page).locator(`dash-modal .key[aria-label="${d}"]`).click(); };
  /** Holds back the answer to the next PIN write, and to the next PIN read after that one, until the check frees each. */
  const holdPins = (page) => page.evaluate(() => {
    const h = window.dash.el.hass, real = h.callWS, held = (window.__held__ = {});
    h.callWS = (m) => {
      const out = real(m), what = m.type === 'frontend/set_user_data' ? 'write' : m.type === 'frontend/get_user_data' && held.write ? 'read' : '';
      if (!what || held[what]) return out;
      return new Promise((free) => { held[what] = () => free(out); });
    };
  });
  const isHeld = (page, what) => until(() => page.evaluate((w) => !!window.__held__[w], what));
  const free = async (page, what) => { await page.evaluate((w) => window.__held__[w](), what); await settled(page); };
  const reset = (page, id) => page.evaluate((i) => window.dash.sysSet('family-dash-pin-admin', { reset: { id: i, at: Date.now() } }), id);
  const said = async (page) => (await panel(page).locator('dash-modal .pinhint, dash-modal .msg').first().textContent()).trim();

  if (part(4)) for (const vp of sizes) {
    const at = vp.width;
    // The read before the save fails, after another screen changed the PIN: nothing is written over it
    const { page } = await kiosk('&adultms=600000&sidebar=hidden', vp);
    await toNew(page);
    await page.evaluate(async (other) => {
      const { hashPin } = await import('/src/pin.ts');
      const data = JSON.parse(sessionStorage.getItem('mock-user-data'));
      data['family-dash-pins'].kidPins['name:kai'] = hashPin(other);
      sessionStorage.setItem('mock-user-data', JSON.stringify(data));
      const h = window.dash.el.hass, real = h.callWS;
      h.callWS = (m) => (m.type === 'frontend/get_user_data' ? Promise.reject(new Error('offline')) : real(m));
    }, OTHER_PIN);
    await typePad(page, NEW_PIN);
    await typePad(page, NEW_PIN);
    check(`Change PIN (${at}): a failed read before the save says so and saves nothing`, (await said(page)) === 'Couldn’t save the PIN. Try again.' && await opens(page, OTHER_PIN), await said(page));
    await page.close();

    // An admin reset while the save is running, in either order of the answers: the pad never ends on "Your PIN is changed."
    for (const first of ['read', 'write']) {
      const { page } = await kiosk('&adultms=600000&sidebar=hidden', vp);
      await toNew(page);
      await typePad(page, NEW_PIN);
      await holdPins(page);
      await tapPin(page, NEW_PIN);
      await isHeld(page, 'write');
      await reset(page, 'reset-mid-1');
      await isHeld(page, 'read');
      await free(page, first);
      if (first === 'read') await until(async () => (await kidRecord(page)).pin === ''); // the reset is carried out before the save returns
      await free(page, first === 'read' ? 'write' : 'read');
      await until(async () => (await kidRecord(page)).pin === '');
      await settled(page);
      check(`Change PIN (${at}): a reset during the save, ${first === 'read' ? 'carried out before' : 'carried out after'} the save returns, ends on "No PINs yet."`,
        /^No PINs yet\./.test(await said(page)) && (await kidRecord(page)).pin === '', await said(page));
      await page.close();
    }
  }

  // A long name on the phone: the bar shows the name alone, uncut, with both buttons on screen
  if (part(4)) for (const width of [390, 360]) {
    const { page } = await open('?sun=up&user=kiosk&kids=login&kid=1', { width, height: 844 }, { fixtures: 'sample' });
    const p = panel(page);
    await until(async () => (await p.locator('.adultbar .abtn.own').count()) === 1);
    await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings'] ?? {};
      const who = window.dash.el.kidBy;
      window.dash.sysSet('family-dash-settings', { ...data, people: [{ entity: who, name: 'Charlotte' }] });
    });
    await until(async () => /Charlotte/.test(await p.locator('.adultbar b').textContent()));
    await settled(page);
    const name = await p.locator('.adultbar b').evaluate((b) => ({ scroll: b.scrollWidth, client: b.clientWidth, said: b.textContent.replace(/\s+/g, ' ').trim(), hidden: b.querySelector('.si').getBoundingClientRect().width }));
    check(`Bar (${width}): "Charlotte" is not cut`, name.scroll <= name.client, JSON.stringify(name));
    check(`Bar (${width}): " is signed in" is hidden from sight but still read aloud`, name.said === 'Charlotte is signed in' && name.hidden <= 1, JSON.stringify(name));
    const on = async (l) => { const b = await l.boundingBox(); return !!b && b.x >= 0 && b.x + b.width <= width; };
    check(`Bar (${width}): Change PIN and Lock are on screen`, await on(p.locator('.adultbar .abtn.own')) && await on(p.locator('.adultbar .abtn.lock')) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.close();
  }

  check('Kid PIN: never in the console', !blockLogs().some((l) => [KID_PIN, NEW_PIN, OTHER_PIN, PIN].some((x) => l.includes(x))));
}
