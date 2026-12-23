// test:ui block 52: Settings → People, the PIN side (I-058, I-073). A state and buttons on each person's row, "Set PIN" for one person,
// giving and removing a kid PIN, and what the tablet then does. The admin's page and the tablet's share one browser context, as two
// screens on one house do. Adding a person to People (I-065) too.
// Harness flags: ?kids=1|setup|login, &intl=1, ?noadults=1, ?addperson=1|yaml|away. Run alone: npm run test:ui -- --only 52
import { check, settled, ready, panel, hold, typePad, until, browser, base, PIN } from '../helpers.mjs';
export const title = '52. Settings → People: PIN states and buttons per person, Set PIN, kid PINs';
export const parts = 2; // run side by side; each section says its part
export default async function (part) {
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
    await panel(page).locator('dash-modal .pinadmin').waitFor();
    await settled(page);
  };
  const rows = (page) => panel(page).locator('dash-modal .personrow');
  const rowOf = (page, name) => rows(page).filter({ has: page.locator(`.pname b:text-is("${name}")`) });
  const stateOf = (page, name) => rowOf(page, name).locator('.pstate').textContent();
  /** [name, state, what the row's PIN buttons offer]: "PIN options", "Set PIN", "Give a kid PIN", "+Remove". */
  const summary = (page) => rows(page).evaluateAll((els) => els.map((li) => [li.querySelector('.pname b').textContent.trim(), li.querySelector('.pstate')?.textContent.trim() ?? '',
    [li.querySelector('.pinbtn')?.getAttribute('aria-label').split(':')[0], li.querySelector('hold-button.unkid') ? 'Remove' : ''].filter(Boolean).join('+')]));
  /** Set PIN: the key button, or "Set PIN" in the choice a grown-up's key button opens. */
  const setPin = async (page, name) => {
    const key = rowOf(page, name).locator('.pinbtn');
    const choice = (await key.getAttribute('aria-expanded')) !== null;
    await press(page, key);
    if (choice) await press(page, rowOf(page, name).locator('.setnow'));
  };
  /** A kid PIN: the key button gives one, or (for a grown-up) opens the choice with "Make kid PIN". */
  const mkKid = async (page, name) => {
    const key = rowOf(page, name).locator('.pinbtn');
    const choice = (await key.getAttribute('aria-expanded')) !== null;
    await press(page, key);
    if (choice) await press(page, rowOf(page, name).locator('.mkkid'));
  };
  /** Hold Remove PIN until it fires. */
  const removePin = async (page, name) => {
    await page.bringToFront(); // a hold runs on animation frames, which a tab in the back doesn't get
    const btn = rowOf(page, name).locator('hold-button.unkid');
    await btn.scrollIntoViewIfNeeded();
    await hold(page, btn, 1600);
  };
  const focused = (page) => page.evaluate(() => { const a = window.dash.el.shadowRoot.activeElement; return `${a?.closest('.personrow')?.dataset.person ?? ''}|${a?.className ?? ''}`; });
  const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')[k], key);
  /** On the tablet: open the pad from the PIN button and pick `name`. */
  const pick = async (tab, name) => {
    await tab.evaluate(() => window.dash.el.go('climate')); await settled(tab);
    await press(tab, panel(tab).locator('.grown .gbtn'));
    await press(tab, panel(tab).locator('dash-modal .adult', { hasText: name }));
  };
  const padText = (tab) => panel(tab).locator('dash-modal .pad').textContent();
  const close = async (tab) => { await tab.keyboard.press('Escape'); await settled(tab); };

  if (part(1)) for (const vp of [T, PH]) {
    const at = vp.width;
    const h = await house();
    const admin = await h.page('?sun=up&kids=1', vp);
    await openSettings(admin);
    const got = await summary(admin);
    const [first, second] = got.map((r) => r[0]);
    check(`PINs (${at}): grown-ups first, then the kids, in Now's order`, got.length === 4 && got[2][0] === 'Kai' && got[3][0] === 'Noor', JSON.stringify(got));
    const heads = await panel(admin).locator('.setsheet h3.sh').allTextContents();
    check(`PINs (${at}): one People section, no PINs section; PINs is a sub-heading in it`, heads.filter((t) => t === 'People').length === 1 && !heads.includes('PINs')
      && (await panel(admin).locator('.setsheet h4.sub', { hasText: /^PINs$/ }).count()) === 1, heads.join('|'));
    const weights = await rows(admin).locator('.pname b').evaluateAll((bs) => bs.map((b) => getComputedStyle(b).fontWeight));
    check(`PINs (${at}): names are weight 600, not the browser’s bolder`, weights.length === 4 && weights.every((w) => w === '600'), weights.join(' '));
    check(`PINs (${at}): a default-list grown-up: "Grown-up", one key button with the choice`, got[0][1] === 'Grown-up' && got[0][2] === 'PIN options' && got[1][1] === 'Grown-up', JSON.stringify(got));
    check(`PINs (${at}): a PIN kid: "Kid PIN", Set PIN and Remove PIN`, got[2][1] === 'Kid PIN' && got[2][2] === 'Set PIN+Remove', JSON.stringify(got[2]));
    check(`PINs (${at}): no Remove PIN on a grown-up`, (await rowOf(admin, first).locator('hold-button.unkid').count()) === 0 && (await rowOf(admin, second).locator('hold-button.unkid').count()) === 0);
    check(`PINs (${at}): the line says PIN changes save at once`, /PIN changes, Link and Hide save at once\. Order, colours, new and removed people wait for Save\./.test(await panel(admin).locator('.setsheet .pinsaves').textContent()));
    await press(admin, rowOf(admin, first).locator('.pinbtn'));
    check(`PINs (${at}): one tap on a grown-up’s PIN button only asks: Set PIN or Make kid PIN`, (await rowOf(admin, first).locator('.pinchoice button').allTextContents()).join('+') === 'Set PIN+Make kid PIN'
      && new RegExp(`With a kid PIN, ${first} no longer counts as a grown-up on the tablet\\.`).test(await rowOf(admin, first).locator('.pinchoice').textContent())
      && (await rowOf(admin, first).locator('.pinbtn').getAttribute('aria-expanded')) === 'true'
      && !(await stored(admin, 'family-dash-pin-admin')) && !(await stored(admin, 'family-dash-settings'))?.pinKids?.includes('person.robin_example'));
    await press(admin, rowOf(admin, second).locator('.pinbtn'));
    check(`PINs (${at}): one choice line is open at a time`, (await panel(admin).locator('dash-modal .pinchoice').count()) === 1 && (await rowOf(admin, second).locator('.pinchoice').count()) === 1);
    await press(admin, rowOf(admin, second).locator('.pinbtn'));
    check(`PINs (${at}): a second tap closes it`, (await panel(admin).locator('dash-modal .pinchoice').count()) === 0 && !(await stored(admin, 'family-dash-pin-admin')));
    check(`PINs (${at}): says where to see who has a PIN, and claims nothing about it`, /To see who has a PIN: on the tablet/.test(await panel(admin).locator('dash-modal .pinwhere').textContent())
      && !/PIN set|No PIN/.test((await rows(admin).allTextContents()).join(' ')));
    const sizes = await panel(admin).locator('dash-modal .personrow .pbtns > *').evaluateAll((els) => els.flatMap((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
    check(`PINs (${at}): every row button is ${at < 760 ? 48 : 56} px square`, sizes.length >= 24 && sizes.every((s) => s === (at < 760 ? 48 : 56)), [...new Set(sizes)].join(','));
    const order = await rows(admin).evaluateAll((els) => els.map((li) => [...li.querySelectorAll('.pbtns > *')].map((e) => (e.matches('hold-button') ? 'remove' : e.classList.contains('pinbtn') ? 'pin' : e.classList.contains('pmore') ? 'more' : e.getAttribute('aria-label').split(' ').pop())).join(' ')));
    check(`PINs (${at}): up and down are furthest right, after Remove PIN, the PIN button and More`, order.join('|') === 'pin more up down|pin more up down|remove pin more up down|remove pin more up down', order.join('|'));
    const lefts = await rows(admin).evaluateAll((els) => ['.pinbtn', '.pmore', 'button[aria-label$=" up"]', 'button[aria-label$=" down"]'].map((s) => new Set(els.map((li) => Math.round(li.querySelector(s).getBoundingClientRect().left))).size));
    check(`PINs (${at}): the PIN, More, up and down buttons each line up in a column`, lefts.every((n) => n === 1), lefts.join(','));
    check(`PINs (${at}): nothing overflows sideways`, await panel(admin).locator('.setsheet').evaluate((e) => e.scrollWidth <= e.clientWidth + 1) && await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await setPin(admin, 'Noor');
    const setup = (await stored(admin, 'family-dash-pin-admin'))?.setup;
    check(`PINs (${at}): Set PIN writes the one person`, setup?.person === 'name:noor' && setup?.forMs === 600000, JSON.stringify(setup));
    check(`PINs (${at}): Set PIN says what to do, and that a PIN is asked for`, /tap Noor on Now and choose a PIN\. If they already have a PIN, the tablet asks for it\./.test(await rowOf(admin, 'Noor').locator('.pinmsg').textContent()),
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

    await setPin(admin, first);
    check(`PINs (${at}): a choice closes the line and focuses that row’s PIN button`, (await panel(admin).locator('dash-modal .pinchoice').count()) === 0 && /^person\.[a-z_]+\|iconbtn pinbtn/.test(await focused(admin)), await focused(admin));
    await until(async () => (await tab.evaluate(() => window.dash.el.setupWin.person)) !== 'name:noor');
    await pick(tab, first);
    check(`Tablet (${at}): Set PIN for a grown-up who has a PIN: the tablet asks for it`, /Enter your PIN/.test(await padText(tab)), await padText(tab));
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

  if (part(1)) {
    // Give a kid PIN saves the kid and opens setup for them; Remove ends it
    const h = await house();
    const admin = await h.page('?sun=up&kids=setup');
    await openSettings(admin);
    check('Give: someone without a grown-up PIN says why, with "Give a kid PIN"', (await summary(admin)).filter((r) => r[2] === 'Give a kid PIN').length === 2
      && /Listed by name only, with no Home Assistant login\./.test(await stateOf(admin, 'Kai')), JSON.stringify(await summary(admin)));
    await press(admin, rowOf(admin, 'Kai').locator('.pinbtn')); // one tap, not mkKid, which would also tap through a choice line
    await until(async () => (await stored(admin, 'family-dash-pin-admin'))?.setup?.person === 'name:kai');
    check('Give: saved and opened in one tap', await panel(admin).locator('dash-modal .pinchoice').count() === 0 && JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids) === '["name:kai"]'
      && (await stored(admin, 'family-dash-pin-admin'))?.setup?.person === 'name:kai', JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids));
    check('Give: the row is now "Kid PIN", with what to do', (await stateOf(admin, 'Kai')) === 'Kid PIN'
      && /tap Kai on Now and choose a PIN\.$/.test((await rowOf(admin, 'Kai').locator('.pinmsg').textContent()).trim()));
    const kids = async () => JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids);
    const remove = rowOf(admin, 'Kai').locator('hold-button.unkid');
    check('Remove PIN: spoken with the name, the word Hold under the key', (await remove.locator('button').getAttribute('aria-label')) === 'Remove Kai’s kid PIN (press and hold)' && (await remove.locator('.t').textContent()) === 'Hold');
    await press(admin, remove);
    check('Remove PIN: a tap stores nothing', (await kids()) === '["name:kai"]', await kids());
    await remove.scrollIntoViewIfNeeded();
    await hold(admin, remove, 400);
    check('Remove PIN: a 0.4 s press stores nothing', (await kids()) === '["name:kai"]', await kids());
    await removePin(admin, 'Kai');
    check('Remove PIN: focus goes to the row’s PIN button', await until(async () => (await focused(admin)) === 'name:kai|iconbtn pinbtn'), await focused(admin));
    check('Remove: ends it, and says so', JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids) === '[]' && /Kai’s kid PIN is off\./.test(await rowOf(admin, 'Kai').locator('.pinmsg').textContent()));
    // A grown-up from the default list made a kid, and back
    const [first] = (await summary(admin)).map((r) => r[0]);
    await mkKid(admin, first);
    check('Make kid PIN: opens setup for them', await until(async () => (await stored(admin, 'family-dash-pin-admin'))?.setup?.person === 'person.robin_example'), JSON.stringify(await stored(admin, 'family-dash-pin-admin')));
    check('Make this a kid PIN: says they no longer count as a grown-up', (await rowOf(admin, first).locator('.pinmsg').textContent()).trim().endsWith(`${first} no longer counts as a grown-up on the tablet.`),
      await rowOf(admin, first).textContent());
    check('Make this a kid PIN: the grown-up becomes a PIN kid', await until(async () => (await stateOf(admin, first)) === 'Kid PIN'));
    await removePin(admin, first);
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

  if (part(1)) {
    const { h, admin, tab, tap, who, shows, second } = await open();
    await tap(second);
    check('Pad open: a grown-up with no PIN waits for an admin', /An admin can allow PIN setup/.test(await padText(tab)), await padText(tab));
    await mkKid(admin, second);
    check('Pad open: made a kid, the same pad asks for their new PIN', await shows(new RegExp(`New PIN for ${second}`)), await padText(tab));
    await typePad(tab, '1111'); await typePad(tab, '1111');
    const s = await who();
    check('Pad open: it saves a kid PIN and signs in a kid, never adult mode', !!s.kid && s.adult === null && s.safe && s.kidPins.includes(s.kid) && !s.pins.includes(s.kid), JSON.stringify(s));
    await h.ctx.close();
  }

  if (part(1)) {
    const { h, admin, tab, tap, who, shows, first } = await open('&pins=1');
    await tap(first);
    check('Pad at "Enter your PIN": a grown-up with a PIN', /Enter your PIN/.test(await padText(tab)), await padText(tab));
    await mkKid(admin, first);
    check('Pad at "Enter your PIN": made a kid, it asks for a new kid PIN', await shows(new RegExp(`New PIN for ${first}`)), await padText(tab));
    await typePad(tab, PIN);
    const s = await who();
    check('Pad at "Enter your PIN": the old grown-up PIN opens nothing', s.adult === null && s.safe && (await panel(tab).locator('.adultbar').count()) === 0, JSON.stringify(s));
    await h.ctx.close();
  }

  if (part(1)) {
    // The role can also change in Home Assistant (no settings change): the pad checks again before it saves
    const { h, admin, tab, tap, who, shows, second } = await open();
    await setPin(admin, second);
    await tap(second);
    check('Pad open: Set PIN lets a grown-up choose a PIN', await shows(new RegExp(`New PIN for ${second}`)), await padText(tab));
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

  if (part(1)) {
    // Remove PIN closes a setup open for that person: they count as a grown-up again, and the tablet must not offer them that PIN
    const { h, admin, tab, tap, who, shows, second } = await open();
    const win = () => tab.evaluate(() => window.dash.el.setupWin);
    await mkKid(admin, second);
    await until(async () => /^person\./.test((await win()).person ?? ''));
    await removePin(admin, second);
    await until(async () => (await stateOf(admin, second)) === 'Grown-up' && (await win()).until === 0);
    await tap(second);
    check('Remove PIN: setup open for them is closed: "An admin can allow…", and no digits', await shows(/An admin can allow PIN setup/) && (await panel(tab).locator('dash-modal .key').count()) === 0
      && (await win()).until === 0 && !(await who()).pins.length, `${await padText(tab)} ${JSON.stringify(await win())}`);
    await h.ctx.close();
  }

  if (part(1)) {
    // A close that is refused removes nothing; a setup for everyone is left open
    const { h, admin } = await open();
    const setupNow = async () => (await stored(admin, 'family-dash-pin-admin'))?.setup;
    const kids = async () => JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids);
    await mkKid(admin, 'Kai');
    await until(async () => (await setupNow())?.person === 'name:kai');
    await admin.evaluate(() => {
      const hass = window.dash.el.hass; window.callWS = hass.callWS.bind(hass);
      hass.callWS = (m) => (m.type === 'frontend/set_system_data' && m.key === 'family-dash-pin-admin' ? Promise.reject(new Error('refused')) : window.callWS(m));
    });
    await removePin(admin, 'Kai');
    const said = async () => (await rowOf(admin, 'Kai').locator('.pinmsg').textContent()).trim();
    check('Remove PIN: setup that can’t be closed: says so under the row, removes nothing', await until(async () => (await said()) === 'Not changed: Home Assistant refused it.')
      && (await kids()) === '["name:kai"]' && (await stateOf(admin, 'Kai')) === 'Kid PIN', `${await said()} ${await kids()}`);
    await admin.evaluate(() => { window.dash.el.hass.callWS = window.callWS; });
    await adminSetup(admin, 'Allow PIN setup');
    const all = await setupNow();
    await removePin(admin, 'Kai');
    await until(async () => (await kids()) === '[]');
    check('Remove PIN: setup open for everyone stays open', (await kids()) === '[]' && all.forMs > 0 && all.person === undefined && JSON.stringify(await setupNow()) === JSON.stringify(all), JSON.stringify(await setupNow()));
    await h.ctx.close();
  }

  if (part(1)) {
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

  if (part(1)) {
    const { h, admin, tab, tap, who, shows, second } = await open('', '1');
    await adminSetup(admin, 'Allow PIN setup');
    await tap(second);
    await shows(new RegExp(`New PIN for ${second}`));
    await typePad(tab, '1111');
    await setPin(admin, 'Noor');
    check('Setup narrowed to someone else under an open pad: it says so at once', await shows(/An admin can allow PIN setup/) && (await panel(tab).locator('dash-modal .key').count()) === 0, await padText(tab));
    if (await panel(tab).locator('dash-modal .key').count()) await typePad(tab, '1111'); // a pad that still takes digits gets the second entry
    check('Setup narrowed to someone else under an open pad: nothing saved, nobody in', nobody(await who()), JSON.stringify(await who()));
    await h.ctx.close();
  }

  if (part(1)) {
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

  if (part(2)) {
    // The tablet keeps its own 10 minutes over a reload (the version number): a reload opens no setup again
    const { h, admin, tab, tap, who, second } = await open('', '1');
    const win = () => tab.evaluate(() => window.dash.el.setupWin);
    const reload = async () => {
      await tab.reload({ waitUntil: 'networkidle' });
      await ready(tab);
      await until(() => tab.evaluate(() => !!window.dash.el.pinAdmin.setup)); // the tablet has seen the admin's setup again
      await settled(tab);
    };
    await adminSetup(admin, 'Allow PIN setup');
    await until(async () => (await win()).until > 0);
    const was = (await win()).until;
    await tab.clock.fastForward('05:00');
    await reload();
    check('Reload during setup: the time left stays, no new 10 minutes', (await win()).until === was, `${was} ${JSON.stringify(await win())}`);
    await tab.clock.fastForward('06:00');
    await reload();
    await tap(second);
    check('Reload after setup is over: "An admin can allow…", and no digits', /An admin can allow PIN setup/.test(await padText(tab))
      && (await panel(tab).locator('dash-modal .key').count()) === 0 && !(await who()).pins.length, `${await padText(tab)} ${JSON.stringify(await win())}`);
    await h.ctx.close();
  }

  // Reset (the house settings) clears the kid PINs: it closes a setup open for one person, as Remove PIN does
  const resetHouse = async (admin) => {
    await admin.bringToFront(); // a hold runs on animation frames, which a tab in the back doesn't get
    const btn = panel(admin).locator('dash-modal hold-button[label="Hold to reset"]');
    await btn.scrollIntoViewIfNeeded();
    await hold(admin, btn, 2400);
  };

  if (part(2)) {
    const { h, admin, tab, tap, who, shows, second } = await open();
    const win = () => tab.evaluate(() => window.dash.el.setupWin);
    await mkKid(admin, second);
    await until(async () => /^person\./.test((await win()).person ?? ''));
    await resetHouse(admin);
    await until(async () => !(await stored(admin, 'family-dash-settings'))?.pinKids && (await win()).until === 0);
    await tap(second);
    check('Hold to reset: setup open for one person is closed: "An admin can allow…", and no digits', await shows(/An admin can allow PIN setup/)
      && (await panel(tab).locator('dash-modal .key').count()) === 0 && (await win()).until === 0 && !(await who()).pins.length, `${await padText(tab)} ${JSON.stringify(await win())}`);
    await h.ctx.close();
  }

  if (part(2)) {
    // A close that is refused resets nothing; a setup for everyone is left open
    const { h, admin } = await open();
    const setupNow = async () => (await stored(admin, 'family-dash-pin-admin'))?.setup;
    const kids = async () => JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids);
    await mkKid(admin, 'Kai');
    await until(async () => (await setupNow())?.person === 'name:kai');
    await admin.evaluate(() => {
      const hass = window.dash.el.hass; window.callWS = hass.callWS.bind(hass);
      hass.callWS = (m) => (m.type === 'frontend/set_system_data' && m.key === 'family-dash-pin-admin' ? Promise.reject(new Error('refused')) : window.callWS(m));
    });
    await resetHouse(admin);
    const said = panel(admin).locator('dash-modal .setmsg', { hasText: 'Not reset: Home Assistant refused the change.' });
    check('Hold to reset: setup that can’t be closed: says so, resets nothing', await until(async () => (await said.count()) === 1) && (await kids()) === '["name:kai"]', await kids());
    await admin.evaluate(() => { window.dash.el.hass.callWS = window.callWS; });
    await adminSetup(admin, 'Allow PIN setup');
    const all = await setupNow();
    await resetHouse(admin);
    await until(async () => (await kids()) === undefined);
    check('Hold to reset: setup open for everyone stays open', (await kids()) === undefined && all.forMs > 0 && all.person === undefined && JSON.stringify(await setupNow()) === JSON.stringify(all), JSON.stringify(await setupNow()));
    await h.ctx.close();
  }

  if (part(2)) {
    // A save that fails opens no setup
    const h = await house();
    const admin = await h.page('?sun=up&kids=setup');
    await openSettings(admin);
    await admin.evaluate(() => { const hass = window.dash.el.hass; const f = hass.callWS.bind(hass); hass.callWS = (m) => (m.type === 'frontend/set_system_data' ? Promise.reject(new Error('refused')) : f(m)); });
    await mkKid(admin, 'Kai');
    check('Give with a refused save: says so and opens nothing', /Not saved/.test(await rowOf(admin, 'Kai').locator('.pinmsg').textContent()) && !(await stored(admin, 'family-dash-pin-admin')));
    await h.ctx.close();
  }

  if (part(2)) {
    const h = await house();
    const admin = await h.page('?sun=up&kids=setup&intl=1', PH);
    await openSettings(admin);
    const got = await summary(admin);
    const odd = got.find((r) => r[0] === 'Дарья');
    check('A name with no letter A to Z or digit: no button, and why', !!odd && odd[2] === '' && /no letter A to Z or digit/.test(odd[1]), JSON.stringify(got));
    await h.ctx.close();
  }

  if (part(2)) {
    const h = await house();
    const admin = await h.page('?sun=up&kids=login');
    await openSettings(admin);
    const got = await summary(admin);
    check('?kids=login: the second grown-up is a "Kid PIN", the first a grown-up', got[0][1] === 'Grown-up' && got[1][1] === 'Kid PIN', JSON.stringify(got));
    await h.ctx.close();
  }

  if (part(2)) {
    const h = await house();
    const admin = await h.page('?sun=up&noadults=1');
    await openSettings(admin);
    const got = await summary(admin);
    check('?noadults=1: every row says why, with "Give a kid PIN"', got.length > 0 && got.every((r) => /No Home Assistant login is linked to them\./.test(r[1]) && r[2] === 'Give a kid PIN'), JSON.stringify(got));
    await h.ctx.close();
  }

  // Add a person to People (I-065): the admin's page and the tablet's share one house
  if (part(2)) for (const vp of [T, PH]) {
    const at = vp.width;
    const h = await house();
    const admin = await h.page('?sun=up&addperson=1', vp);
    const tab = await h.page('?sun=up&user=kiosk&addperson=1&pins=1', { width: 1097, height: 617 });
    await admin.bringToFront();
    await openSettings(admin);
    const sheet = panel(admin).locator('.setsheet');
    const people = () => sheet.locator('.personrow .pname b').allTextContents().then((l) => l.map((x) => x.replace(/\s+/g, ' ').trim()));
    const row = (name) => sheet.locator('.personrow', { hasText: name });
    check(`Add person (${at}): the list has one adult, and "Add a person (2)" with Kai and Sam`, (await people()).join() === 'Robin'
      && /Add a person \(2\)/.test(await sheet.locator('.padd summary').textContent()), (await people()).join() + ' ' + await sheet.locator('.padd summary').textContent());
    await press(admin, sheet.locator('.padd summary'));
    check(`Add person (${at}): "Add a person" says kids need to be on the list`, /Kids need to be on the list to get a PIN\./.test(await sheet.locator('.padd').textContent()));
    const tall = await sheet.locator('.paddbtn').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    check(`Add person (${at}): Add is ${at < 760 ? '48 px or more' : '56 px'}`, tall.length === 2 && tall.every((s) => (at < 760 ? s >= 48 : s === 56)), tall.join(','));
    const add = (name) => press(admin, sheet.locator('.addrow', { hasText: name }).locator('.paddbtn'));
    await add('Sam');
    check(`Add person (${at}): a login means "Counts as a grown-up"`, /Counts as a grown-up, because they have a Home Assistant login\./.test(await row('Sam').textContent()), await row('Sam').textContent());
    await press(admin, row('Sam').locator('.premove'));
    check(`Add person (${at}): Remove before Save stores nothing`, (await people()).join() === 'Robin' && !(await stored(admin, 'family-dash-settings'))?.people);
    await add('Sam');
    await add('Kai');
    check(`Add person (${at}): someone added and not saved has Remove and no PIN button`, (await row('Sam').locator('.premove').count()) === 1 && (await row('Sam').locator('.pinbtn, .pstate').count()) === 0);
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
    check(`Add person (${at}): the row says "Grown-up" after Save, with no reload`, (await stateOf(admin, 'Sam')) === 'Grown-up');
    await mkKid(admin, 'Sam');
    check(`Add person (${at}): Make this a kid PIN works`, await until(async () => (await stateOf(admin, 'Sam')) === 'Kid PIN')
      && JSON.stringify((await stored(admin, 'family-dash-settings'))?.pinKids) === '["person.sam_example"]');
    await h.ctx.close();
  }

  if (part(2)) {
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

  if (part(2)) {
    const h = await house();
    const tab = await h.page('?sun=up&user=kiosk&addperson=1&adult=1', { width: 1097, height: 617 });
    await until(async () => (await tab.evaluate(() => window.dash.el.adultActive)) === true);
    await press(tab, panel(tab).locator('nav.rail button.gear'));
    const sheet = panel(tab).locator('.setsheet');
    check('Settings, tablet mode: no state and no PIN button on any row, and no PINs', (await sheet.locator('.personrow').count()) > 0 && (await sheet.locator('.pstate, .pinbtn, hold-button.unkid, .pinadmin').count()) === 0);
    check('Add person, tablet mode: no Add, and who can', await sheet.locator('.padd').count() === 0 && await sheet.locator('.paddbtn').count() === 0
      && /To add, link, hide or remove someone, an admin does it from their phone\./.test(await sheet.locator('.paddtab').textContent()));
    await h.ctx.close();
  }

  // I-073: a changed order survives a PIN action and is not saved by it
  if (part(2)) {
    const h = await house();
    const admin = await h.page('?sun=up&kids=setup');
    await openSettings(admin);
    const names = async () => (await rows(admin).locator('.pname b').allTextContents()).join();
    const before = await names();
    await press(admin, rows(admin).first().locator('button[aria-label$=" down"]'));
    const moved = await names();
    const saved = JSON.stringify((await stored(admin, 'family-dash-settings'))?.people);
    await mkKid(admin, 'Kai');
    await until(async () => (await stateOf(admin, 'Kai')) === 'Kid PIN');
    check('People: a changed order survives Give a kid PIN and is not stored by it', moved !== before && (await names()) === moved && JSON.stringify((await stored(admin, 'family-dash-settings'))?.people) === saved, `${before} → ${await names()}`);
    await h.ctx.close();
  }

  // I-073: a grown-up the YAML names who isn't on the list still has Set PIN
  if (part(2)) for (const vp of [T, PH]) {
    const h = await house();
    const admin = await h.page('?sun=up&addperson=away', vp);
    await openSettings(admin);
    const extra = rows(admin).filter({ hasText: 'not on this list' });
    check(`People (${vp.width}): a grown-up not on the list: "Grown-up (YAML)", a PIN button, no colour or order`, (await extra.count()) === 1
      && (await extra.locator('.pstate').textContent()) === 'Grown-up (YAML) · not on this list' && (await extra.locator('.pinbtn').count()) === 1
      && (await extra.locator('input[type=color], button[aria-label^="Move"]').count()) === 0 && (await extra.locator('.av').count()) === 1, (await rows(admin).allTextContents()).join('|'));
    const x = async (loc) => Math.round((await loc.boundingBox()).x);
    check(`People (${vp.width}): its PIN button lines up with the others`, (await x(extra.locator('.pinbtn'))) === (await x(rows(admin).first().locator('.pinbtn'))), `${await x(extra.locator('.pinbtn'))} ${await x(rows(admin).first().locator('.pinbtn'))}`);
    await press(admin, extra.locator('.pinbtn'));
    check(`People (${vp.width}): its Set PIN opens setup for them`, (await stored(admin, 'family-dash-pin-admin'))?.setup?.person === 'person.sam_example'
      && /tap PIN, then Sam, and choose a PIN\./.test(await extra.locator('.pinmsg').textContent()), await extra.textContent());
    await h.ctx.close();
  }

  // I-073: with the connection down the PIN buttons are off (HA4)
  if (part(2)) {
    const h = await house();
    const admin = await h.page('?sun=up&kids=1', PH);
    await openSettings(admin);
    const [first] = (await summary(admin)).map((r) => r[0]);
    await press(admin, rowOf(admin, first).locator('.pinbtn')); // the choice line is open as the connection drops
    await press(admin, panel(admin).locator('dash-modal .pinadmin button', { hasText: 'Allow PIN setup' })); // Close PIN setup now shows
    const off = () => panel(admin).locator('dash-modal .pinbtn, dash-modal .pinchoice button, dash-modal hold-button.unkid button, dash-modal .pinadmin button').evaluateAll((els) => els.map((e) => e.disabled));
    const pinsoff = () => panel(admin).locator('dash-modal .pinsoff').count();
    check('People: the PIN buttons are on while connected', (await off()).every((d) => !d) && (await pinsoff()) === 0);
    for (const [how, set] of [['disconnected', (up) => admin.evaluate((u) => window.dash.socket(u), up)],
      ['offline', (up) => admin.evaluate((u) => { window.__DASH_OFFLINE__ = !u; window.dispatchEvent(new Event(u ? 'online' : 'offline')); }, up)]]) {
      await set(false); await settled(admin);
      check(`People (${how}): the PIN buttons, the choice, Remove PIN and PIN setup are off`, await until(async () => { const d = await off(); return d.length >= 8 && d.every(Boolean); }), JSON.stringify(await off()));
      check(`People (${how}): the section says nothing of its own`, (await pinsoff()) === 0);
      await set(true); await settled(admin);
      check(`People (${how}): and back on when it returns`, await until(async () => (await off()).every((d) => !d)), JSON.stringify(await off()));
    }
    await h.ctx.close();
  }

  // I-073: a long reason at 390 wraps above the buttons
  if (part(2)) {
    const h = await house();
    const admin = await h.page('?sun=up&kids=setup&intl=1', PH);
    await openSettings(admin);
    check('People (390, long names): nothing overflows sideways', await panel(admin).locator('.setsheet').evaluate((e) => e.scrollWidth <= e.clientWidth + 1) && await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const widths = await panel(admin).locator('dash-modal .personrow .pbtns').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(), row = e.closest('.personrow'); return [Math.round(row.getBoundingClientRect().right - r.right), Math.round(r.top - row.querySelector('.pname').getBoundingClientRect().bottom)]; }));
    check('People (390): each row’s buttons take their own line, to the right', widths.length > 0 && widths.every(([right, below]) => right <= 1 && below >= 0), JSON.stringify(widths));
    await h.ctx.close();
  }
}
