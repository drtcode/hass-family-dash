// test:ui block 52: Settings → PINs (I-058). The admin's row per person, "Set now" for one person, giving and removing a kid PIN, and
// what the tablet then does. The admin's page and the tablet's share one browser context, as two screens on one house do.
// Adding a person to People (I-065) too.
// Harness flags: ?kids=1|setup|login, &intl=1, ?noadults=1, ?addperson=1|yaml. Run alone: npm run test:ui -- --only 52
import { check, settled, ready, panel, hold, typePad, until, browser, base, PIN } from '../helpers.mjs';
export const title = '52. Settings → PINs: a row per person, Set now, kid PINs';
export default async function () {
  const T = { width: 1280, height: 800 }, PH = { width: 390, height: 844 };
  /** A context with its own house; `page(qs)` opens a screen in it, on the sample house. */
  const house = async () => {
    const ctx = await browser.newContext({ viewport: T });
    let opened = 0;
    const page = async (qs, viewport = T) => {
      const pg = await ctx.newPage();
      pg.__clock = opened++ === 0; // the fake clock belongs to the context: the first screen installs it, a second install would break the first
      await pg.setViewportSize(viewport);
      await pg.route(`${base}fixtures/**`, (r) => r.continue({ headers: { ...r.request().headers(), 'x-dash-fixtures': 'sample' } }));
      await pg.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(pg);
      return pg;
    };
    return { ctx, page };
  };
  const press = async (page, loc) => { await loc.click(); await settled(page); };
  const openSettings = async (page) => {
    await press(page, panel(page).locator('nav.rail button.gear:visible, button.setlink:visible').first());
    await panel(page).locator('dash-modal .pinrows').waitFor();
    await settled(page);
  };
  const rows = (page) => panel(page).locator('dash-modal .pinrow');
  const rowOf = (page, name) => rows(page).filter({ has: page.locator(`.pwho b:text-is("${name}")`) });
  const summary = (page) => rows(page).evaluateAll((els) => els.map((li) => [li.querySelector('b').textContent.trim(), li.querySelector('small').textContent.trim(),
    [...li.querySelectorAll('.pacts button')].map((b) => b.textContent.trim()).join('+')]));
  const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')[k], key);
  /** On the tablet: open the pad from the PIN button and pick `name`. */
  const pick = async (tab, name) => {
    await tab.evaluate(() => window.dash.el.go('climate')); await settled(tab);
    await press(tab, panel(tab).locator('.grown .gbtn'));
    await press(tab, panel(tab).locator('dash-modal .adult', { hasText: name }));
  };
  const padText = (tab) => panel(tab).locator('dash-modal .pad').textContent();
  const close = async (tab) => { await tab.keyboard.press('Escape'); await settled(tab); };

  for (const vp of [T, PH]) {
    const at = vp.width;
    const h = await house();
    const admin = await h.page('?sun=up&kids=1', vp);
    await openSettings(admin);
    const got = await summary(admin);
    const [first, second] = got.map((r) => r[0]);
    check(`PINs (${at}): grown-ups first, then the kids, in Now's order`, got.length === 4 && got[2][0] === 'Kai' && got[3][0] === 'Noor', JSON.stringify(got));
    check(`PINs (${at}): a default-list grown-up: "Grown-up", Set now and Make this a kid PIN`, got[0][1] === 'Grown-up' && got[0][2] === 'Set now+Make this a kid PIN' && got[1][1] === 'Grown-up', JSON.stringify(got));
    check(`PINs (${at}): a PIN kid: "Kid PIN", Set now and Remove kid PIN`, got[2][1] === 'Kid PIN' && got[2][2] === 'Set now+Remove kid PIN', JSON.stringify(got[2]));
    check(`PINs (${at}): says where to see who has a PIN, and claims nothing about it`, /To see who has a PIN: on the tablet/.test(await panel(admin).locator('dash-modal .pinwhere').textContent())
      && !/PIN set|No PIN/.test((await rows(admin).allTextContents()).join(' ')));
    const sizes = await panel(admin).locator('dash-modal .pinrow .pacts button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    check(`PINs (${at}): every row button is ${at < 760 ? '44 px or more' : '56 px'}`, sizes.every((s) => (at < 760 ? s >= 44 : s === 56)), [...new Set(sizes)].join(','));
    check(`PINs (${at}): nothing overflows sideways`, await panel(admin).locator('.setsheet').evaluate((e) => e.scrollWidth <= e.clientWidth + 1) && await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await press(admin, rowOf(admin, 'Noor').locator('.setnow'));
    const setup = (await stored(admin, 'family-dash-pin-admin'))?.setup;
    check(`PINs (${at}): Set now writes the one person`, setup?.person === 'name:noor' && setup?.forMs === 600000, JSON.stringify(setup));
    check(`PINs (${at}): Set now says what to do, and that a PIN is asked for`, /tap Noor on Now and choose a PIN\. If they already have a PIN, the tablet asks for it\./.test(await rowOf(admin, 'Noor').locator('.pinmsg').textContent()),
      await rowOf(admin, 'Noor').textContent());

    const tab = await h.page('?sun=up&user=kiosk&kids=1&pins=1', { width: 1097, height: 617 });
    await until(async () => (await tab.evaluate(() => window.dash.el.setupWin.person)) === 'name:noor');
    await tab.evaluate(() => window.dash.el.go('climate')); await settled(tab);
    check(`Tablet (${at}): the note names who setup is open for`, /PIN setup open for Noor · \d+:\d\d left/.test(await panel(tab).locator('.setupnote').textContent()), await panel(tab).locator('.setupnote').textContent());
    check(`Tablet (${at}): the pad does not open by itself`, (await panel(tab).locator('dash-modal').count()) === 0);
    await pick(tab, second);
    check(`Tablet (${at}): a grown-up with no PIN is not let in: "An admin can allow…"`, /An admin can allow PIN setup/.test(await padText(tab)) && (await panel(tab).locator('dash-modal .key').count()) === 0, await padText(tab));
    await close(tab);
    await pick(tab, 'Noor');
    check(`Tablet (${at}): Noor can set a PIN`, /New PIN for Noor/.test(await padText(tab)), await padText(tab));
    await typePad(tab, '1111'); await typePad(tab, '1111');
    check(`Tablet (${at}): saved, and Noor is signed in`, (await tab.evaluate(() => window.dash.el.kidBy)) === 'name:noor');

    await press(admin, rowOf(admin, first).locator('.setnow'));
    await until(async () => (await tab.evaluate(() => window.dash.el.setupWin.person)) !== 'name:noor');
    await pick(tab, first);
    check(`Tablet (${at}): Set now for a grown-up who has a PIN: the tablet asks for it`, /Enter your PIN/.test(await padText(tab)), await padText(tab));
    await typePad(tab, PIN);
    await press(tab, panel(tab).locator('.adultbar .abtn', { hasText: 'PINs' }));
    const list = (await panel(tab).locator('dash-modal .pins li').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
    check(`Tablet (${at}): PINs says "PIN set" for the new one, kids included`, list.some((t) => /Noor.*PIN set/.test(t)) && list.some((t) => /Kai.*PIN set/.test(t)) && list.some((t) => t.includes(second) && /No PIN/.test(t)), JSON.stringify(list));

    // Setup is still open here (the Close button shows): the reset hold must not move under the finger when its label changes.
    const reset = panel(admin).locator('dash-modal .pinreset hold-button');
    await admin.bringToFront(); // a hold runs on animation frames, which a tab in the back doesn't get
    await reset.scrollIntoViewIfNeeded();
    await hold(admin, reset, 1800);
    check(`Tablet (${at}): after "Reset tablet PINs" its PINs list says "No PIN" for everyone`, await until(async () => {
      const t = await panel(tab).locator('dash-modal .pins li').allTextContents();
      return t.length === 4 && t.every((x) => /No PIN/.test(x));
    }), (await panel(tab).locator('dash-modal .pins li').allTextContents()).join('|'));
    await h.ctx.close();
  }

  {
    // Give a kid PIN saves the kid and opens setup for them; Remove ends it
    const h = await house();
    const admin = await h.page('?sun=up&kids=setup');
    await openSettings(admin);
    check('Give: someone without a grown-up PIN says why, with "Give a kid PIN"', (await summary(admin)).filter((r) => r[2] === 'Give a kid PIN').length === 2
      && /Listed by name only, with no Home Assistant login\./.test(await rowOf(admin, 'Kai').locator('small').textContent()), JSON.stringify(await summary(admin)));
    await press(admin, rowOf(admin, 'Kai').locator('.mkkid'));
    await until(async () => (await stored(admin, 'family-dash-pin-admin'))?.setup?.person === 'name:kai');
    check('Give: saved and opened in one tap', JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids) === '["name:kai"]'
      && (await stored(admin, 'family-dash-pin-admin'))?.setup?.person === 'name:kai', JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids));
    check('Give: the row is now "Kid PIN", with what to do', (await rowOf(admin, 'Kai').locator('small').textContent()) === 'Kid PIN'
      && /tap Kai on Now and choose a PIN\.$/.test((await rowOf(admin, 'Kai').locator('.pinmsg').textContent()).trim()));
    await press(admin, rowOf(admin, 'Kai').locator('.unkid'));
    check('Remove: ends it, and says so', JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids) === '[]' && /Kai’s kid PIN is off\./.test(await rowOf(admin, 'Kai').locator('.pinmsg').textContent()));
    // A grown-up from the default list made a kid, and back
    const [first] = (await summary(admin)).map((r) => r[0]);
    await press(admin, rowOf(admin, first).locator('.mkkid'));
    check('Make this a kid PIN: says they no longer count as a grown-up', (await rowOf(admin, first).locator('.pinmsg').textContent()).trim().endsWith(`${first} no longer counts as a grown-up on the tablet.`),
      await rowOf(admin, first).textContent());
    check('Make this a kid PIN: the grown-up becomes a PIN kid', await until(async () => (await rowOf(admin, first).locator('small').textContent()) === 'Kid PIN'));
    await press(admin, rowOf(admin, first).locator('.unkid'));
    check('Remove kid PIN with a login: "counts as a grown-up again"', /counts as a grown-up again, because they have a Home Assistant login\./.test(await rowOf(admin, first).locator('.pinmsg').textContent()), await rowOf(admin, first).textContent());
    await h.ctx.close();
  }

  // A pad left open while the admin makes its person a PIN kid: it decides their role again, so no grown-up PIN is set or used.
  const open = async (extra = '', kids = 'setup') => {
    const h = await house();
    const admin = await h.page(`?sun=up&kids=${kids}${extra}`);
    await openSettings(admin);
    const [first, second] = (await summary(admin)).map((r) => r[0]);
    const tab = await h.page(`?sun=up&user=kiosk&kids=${kids}${extra}`, { width: 1097, height: 617 });
    const tap = async (name) => {
      await press(tab, panel(tab).locator('button.person', { hasText: name }));
      await panel(tab).locator('dash-modal .pad').waitFor();
    };
    const who = () => tab.evaluate(() => {
      const d = window.dash.el, rec = JSON.parse(sessionStorage.getItem('mock-user-data') ?? '{}')['family-dash-pins'] ?? {};
      return { adult: d.adultBy, kid: d.kidBy, safe: d.kidSafe, pins: Object.keys(rec.pins ?? {}), kidPins: Object.keys(rec.kidPins ?? {}) };
    });
    const shows = (re) => until(async () => re.test(await padText(tab)));
    return { h, admin, tab, tap, who, shows, first, second };
  };

  {
    const { h, admin, tab, tap, who, shows, second } = await open();
    await tap(second);
    check('Pad open: a grown-up with no PIN waits for an admin', /An admin can allow PIN setup/.test(await padText(tab)), await padText(tab));
    await press(admin, rowOf(admin, second).locator('.mkkid'));
    check('Pad open: made a kid, the same pad asks for their new PIN', await shows(new RegExp(`New PIN for ${second}`)), await padText(tab));
    await typePad(tab, '1111'); await typePad(tab, '1111');
    const s = await who();
    check('Pad open: it saves a kid PIN and signs in a kid, never adult mode', !!s.kid && s.adult === null && s.safe && s.kidPins.includes(s.kid) && !s.pins.includes(s.kid), JSON.stringify(s));
    await h.ctx.close();
  }

  {
    const { h, admin, tab, tap, who, shows, first } = await open('&pins=1');
    await tap(first);
    check('Pad at "Enter your PIN": a grown-up with a PIN', /Enter your PIN/.test(await padText(tab)), await padText(tab));
    await press(admin, rowOf(admin, first).locator('.mkkid'));
    check('Pad at "Enter your PIN": made a kid, it asks for a new kid PIN', await shows(new RegExp(`New PIN for ${first}`)), await padText(tab));
    await typePad(tab, PIN);
    const s = await who();
    check('Pad at "Enter your PIN": the old grown-up PIN opens nothing', s.adult === null && s.safe && (await panel(tab).locator('.adultbar').count()) === 0, JSON.stringify(s));
    await h.ctx.close();
  }

  {
    // The role can also change in Home Assistant (no settings change): the pad checks again before it saves
    const { h, admin, tab, tap, who, shows, second } = await open();
    await press(admin, rowOf(admin, second).locator('.setnow'));
    await tap(second);
    check('Pad open: Set now lets a grown-up choose a PIN', await shows(new RegExp(`New PIN for ${second}`)), await padText(tab));
    await typePad(tab, '1111');
    await tab.evaluate((name) => {
      const [id, e] = Object.entries(window.dash.el.hass.states).find(([k, v]) => k.startsWith('person.') && String(v.attributes.friendly_name).startsWith(name));
      const { user_id: _u, ...attributes } = e.attributes;
      window.dash.set({ [id]: { attributes } });
    }, second);
    await settled(tab);
    await typePad(tab, '1111');
    const s = await who();
    check('Pad open: the login is gone before the PIN is done → nothing saved, nobody in', s.adult === null && s.kid === null && !s.pins.length && !s.kidPins.length, JSON.stringify(s));
    check('Pad open: back to the names', /Who’s unlocking\?/.test(await padText(tab)), await padText(tab));
    await h.ctx.close();
  }

  // A pad that already asks for a new PIN saves nothing once setup is closed, or opened for someone else
  const adminSetup = (admin, label) => press(admin, panel(admin).locator('dash-modal .pinadmin button', { hasText: label }));
  const nobody = (s) => s.adult === null && s.kid === null && s.safe && !s.pins.length;

  {
    const { h, admin, tab, tap, who, shows, second } = await open('', '1');
    await adminSetup(admin, 'Allow PIN setup');
    await tap(second);
    check('Setup closed: first the pad asks for a new PIN', await shows(new RegExp(`New PIN for ${second}`)), await padText(tab));
    await typePad(tab, '1111');
    await adminSetup(admin, 'Close PIN setup now');
    check('Setup closed under an open pad: it says so at once, with no keys', await shows(/An admin can allow PIN setup/) && (await panel(tab).locator('dash-modal .key').count()) === 0, await padText(tab));
    if (await panel(tab).locator('dash-modal .key').count()) await typePad(tab, '1111'); // a pad that still takes digits gets the second entry
    check('Setup closed under an open pad: nothing saved, nobody in', nobody(await who()), JSON.stringify(await who()));
    await h.ctx.close();
  }

  {
    const { h, admin, tab, tap, who, shows, second } = await open('', '1');
    await adminSetup(admin, 'Allow PIN setup');
    await tap(second);
    await shows(new RegExp(`New PIN for ${second}`));
    await typePad(tab, '1111');
    await press(admin, rowOf(admin, 'Noor').locator('.setnow'));
    check('Setup narrowed to someone else under an open pad: it says so at once', await shows(/An admin can allow PIN setup/) && (await panel(tab).locator('dash-modal .key').count()) === 0, await padText(tab));
    if (await panel(tab).locator('dash-modal .key').count()) await typePad(tab, '1111'); // a pad that still takes digits gets the second entry
    check('Setup narrowed to someone else under an open pad: nothing saved, nobody in', nobody(await who()), JSON.stringify(await who()));
    await h.ctx.close();
  }

  {
    // The 10 minutes can also run out with no word from the admin: the pad checks before it saves
    const { h, admin, tab, tap, who, shows, second } = await open('', '1');
    await adminSetup(admin, 'Allow PIN setup');
    await tap(second);
    await shows(new RegExp(`New PIN for ${second}`));
    await typePad(tab, '1111');
    await tab.evaluate(() => { const d = window.dash.el; d.setupWin = { ...d.setupWin, until: 0 }; });
    await settled(tab);
    await typePad(tab, '1111');
    check('Setup time over before the PIN is done: nothing saved, nobody in', nobody(await who()) && /An admin can allow PIN setup/.test(await padText(tab)), JSON.stringify(await who()));
    await h.ctx.close();
  }

  {
    // A save that fails opens no setup
    const h = await house();
    const admin = await h.page('?sun=up&kids=setup');
    await openSettings(admin);
    await admin.evaluate(() => { const hass = window.dash.el.hass; const f = hass.callWS.bind(hass); hass.callWS = (m) => (m.type === 'frontend/set_system_data' ? Promise.reject(new Error('refused')) : f(m)); });
    await press(admin, rowOf(admin, 'Kai').locator('.mkkid'));
    check('Give with a refused save: says so and opens nothing', /Not saved/.test(await rowOf(admin, 'Kai').locator('.pinmsg').textContent()) && !(await stored(admin, 'family-dash-pin-admin')));
    await h.ctx.close();
  }

  {
    const h = await house();
    const admin = await h.page('?sun=up&kids=setup&intl=1', PH);
    await openSettings(admin);
    const got = await summary(admin);
    const odd = got.find((r) => r[0] === 'Дарья');
    check('A name with no letter A to Z or digit: no button, and why', !!odd && odd[2] === '' && /no letter A to Z or digit/.test(odd[1]), JSON.stringify(got));
    await h.ctx.close();
  }

  {
    const h = await house();
    const admin = await h.page('?sun=up&kids=login');
    await openSettings(admin);
    const got = await summary(admin);
    check('?kids=login: the second grown-up is a "Kid PIN", the first a grown-up', got[0][1] === 'Grown-up' && got[1][1] === 'Kid PIN', JSON.stringify(got));
    await h.ctx.close();
  }

  {
    const h = await house();
    const admin = await h.page('?sun=up&noadults=1');
    await openSettings(admin);
    const got = await summary(admin);
    check('?noadults=1: every row says why, with "Give a kid PIN"', got.length > 0 && got.every((r) => /No Home Assistant login is linked to them\./.test(r[1]) && r[2] === 'Give a kid PIN'), JSON.stringify(got));
    await h.ctx.close();
  }

  // Add a person to People (I-065): the admin's page and the tablet's share one house
  for (const vp of [T, PH]) {
    const at = vp.width;
    const h = await house();
    const admin = await h.page('?sun=up&addperson=1', vp);
    const tab = await h.page('?sun=up&user=kiosk&addperson=1&pins=1', { width: 1097, height: 617 });
    await admin.bringToFront();
    await openSettings(admin);
    const sheet = panel(admin).locator('.setsheet');
    const people = () => sheet.locator('.personrow .pname').allTextContents().then((l) => l.map((x) => x.replace(/\s+/g, ' ').trim()));
    const row = (name) => sheet.locator('.personrow', { hasText: name });
    check(`Add person (${at}): the list has one adult, and "Add a person (2)" with Kai and Sam`, (await people()).join() === 'Robin'
      && /Add a person \(2\)/.test(await sheet.locator('.padd summary').textContent()), (await people()).join() + ' ' + await sheet.locator('.padd summary').textContent());
    await press(admin, sheet.locator('.padd summary'));
    const tall = await sheet.locator('.paddbtn').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    check(`Add person (${at}): Add is ${at < 760 ? '48 px or more' : '56 px'}`, tall.length === 2 && tall.every((s) => (at < 760 ? s >= 48 : s === 56)), tall.join(','));
    const add = (name) => press(admin, sheet.locator('.addrow', { hasText: name }).locator('.paddbtn'));
    await add('Sam');
    check(`Add person (${at}): a login means "Counts as a grown-up"`, /Counts as a grown-up, because they have a Home Assistant login\./.test(await row('Sam').textContent()), await row('Sam').textContent());
    await press(admin, row('Sam').locator('.premove'));
    check(`Add person (${at}): Remove before Save stores nothing`, (await people()).join() === 'Robin' && !(await stored(admin, 'family-dash-settings'))?.people);
    await add('Sam');
    await add('Kai');
    check(`Add person (${at}): without a login, "no grown-up PIN"`, /No Home Assistant login, so no grown-up PIN\./.test(await row('Kai').textContent()), await row('Kai').textContent());
    check(`Add person (${at}): nobody left to add, no block`, await sheet.locator('.padd').count() === 0);
    check(`Add person (${at}): nothing overflows sideways`, await sheet.evaluate((e) => e.scrollWidth <= e.clientWidth + 1) && await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await press(admin, sheet.locator('.save-people'));
    const saved = (await stored(admin, 'family-dash-settings'))?.people ?? [];
    check(`Add person (${at}): saved at the end of the list, each with a colour`, saved.map((p) => p.entity).join() === 'person.robin_example,person.sam_example,person.kai_example'
      && new Set(saved.slice(1).map((p) => p.color)).size === 2 && saved.slice(1).every((p) => !!p.color), JSON.stringify(saved));
    check(`Add person (${at}): the rows are no longer new`, await sheet.locator('.premove').count() === 0 && await sheet.locator('.addnote').count() === 0);
    const names = () => panel(tab).locator('header.top .person span').allTextContents().then((l) => l.map((x) => x.trim()).join());
    check(`Add person (${at}): both are on the tablet's Now`, await until(async () => (await names()) === 'Robin,Sam,Kai'), await names());
    await tab.bringToFront();
    await tab.evaluate(() => window.dash.el.go('climate')); await settled(tab);
    await press(tab, panel(tab).locator('.grown .gbtn'));
    check(`Add person (${at}): the tablet's pad offers the new grown-up`, /Sam/.test(await padText(tab)), await padText(tab));
    await close(tab);
    await admin.bringToFront();
    check(`Add person (${at}): PINs says "Grown-up" with no reload`, (await rowOf(admin, 'Sam').locator('small').textContent()) === 'Grown-up');
    await press(admin, rowOf(admin, 'Sam').locator('.mkkid'));
    check(`Add person (${at}): Make this a kid PIN works`, await until(async () => (await rowOf(admin, 'Sam').locator('small').textContent()) === 'Kid PIN')
      && JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids) === '["person.sam_example"]');
    await h.ctx.close();
  }

  {
    const h = await house();
    const admin = await h.page('?sun=up&addperson=yaml');
    await openSettings(admin);
    const sheet = panel(admin).locator('.setsheet');
    await press(admin, sheet.locator('.padd summary'));
    await press(admin, sheet.locator('.addrow', { hasText: 'Sam' }).locator('.paddbtn'));
    const note = await sheet.locator('.personrow', { hasText: 'Sam' }).textContent();
    check('Add person with a YAML adults list: "Not a grown-up"', /Not a grown-up: adults in the YAML settings doesn’t name them\./.test(note), note);
    await h.ctx.close();
  }

  {
    const h = await house();
    const tab = await h.page('?sun=up&user=kiosk&addperson=1&adult=1', { width: 1097, height: 617 });
    await until(async () => (await tab.evaluate(() => window.dash.el.adultActive)) === true);
    await press(tab, panel(tab).locator('nav.rail button.gear'));
    const sheet = panel(tab).locator('.setsheet');
    check('Add person, tablet mode: no Add, and who can', await sheet.locator('.padd').count() === 0 && await sheet.locator('.paddbtn').count() === 0
      && /To add someone, an admin does it from their phone\./.test(await sheet.locator('.paddtab').textContent()));
    await h.ctx.close();
  }
}
