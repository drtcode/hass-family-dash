// test:ui block 56: Settings → People, the More line (I-082, I-083, I-084). Part 1 links a name-only person to a Home Assistant person
// and follows their kid PIN to the tablet. Part 2 hides and removes people, and returns a tablet's own lists to the house's. The admin's
// pages and the tablet's share one browser context, as screens on one house do. Part 3: a tablet's own names (I-113), everyone's
// colour through a move (I-114), and an old sheet against another screen's Link or removal (I-116).
// Harness flags: ?kids=1, &haskai=1|login, &chores=people|v40, &ownlists=1, &setadults=0. Run alone: npm run test:ui -- --only 56
import { check, settled, ready, panel, hold, typePad, until, browser, base } from '../helpers.mjs';
export const title = '56. Settings → People: More, Link, Hide, Remove, and a tablet’s own lists';
export const parts = 3;
export default async function (part) {
  const T = { width: 1280, height: 800 }, PH = { width: 390, height: 844 }, TAB = { width: 1097, height: 617 };
  /** A context with its own house; `page(qs)` opens a screen in it, on the sample house. */
  const house = async () => {
    const ctx = await browser.newContext({ viewport: T });
    let opened = 0;
    const page = async (qs, viewport = T) => {
      const pg = await ctx.newPage();
      pg.__clock = opened++ === 0; // the fake clock belongs to the context: only the first screen installs it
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
    await panel(page).locator('dash-modal .setsheet').waitFor();
    await settled(page);
  };
  const sheet = (page) => panel(page).locator('dash-modal .setsheet');
  const rows = (page) => sheet(page).locator('.personrow');
  const rowOf = (page, name) => rows(page).filter({ has: page.locator(`.pname b:text-is("${name}")`) });
  const names = async (page) => (await rows(page).locator('.pname b').allTextContents()).map((t) => t.trim());
  const more = (page, name) => press(page, rowOf(page, name).locator('.pmore'));
  const inMore = async (page, name, cls) => { await more(page, name); await press(page, rowOf(page, name).locator(cls)); };
  const openLink = (page, name) => inMore(page, name, '.mlink');
  const holdLink = async (page, name) => {
    await page.bringToFront(); // a hold runs on animation frames, which a tab in the back doesn't get
    const btn = rowOf(page, name).locator('.linkhold');
    await btn.scrollIntoViewIfNeeded();
    await hold(page, btn, 1600);
  };
  const msg = async (page, name) => (await rowOf(page, name).locator('.pinmsg').textContent()).trim();
  const focused = (page) => page.evaluate(() => { const a = window.dash.el.shadowRoot.activeElement; return `${a?.closest('[data-row]')?.dataset.row ?? ''}|${a?.className ?? ''}`; });
  const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings'] ?? {});
  const kaiRow = async (page) => (await stored(page)).people?.find((p) => p.name === 'Kai');
  const pins = (tab) => tab.evaluate(() => JSON.parse(sessionStorage.getItem('mock-user-data') ?? '{}')['family-dash-pins'] ?? {});
  const userSettings = (tab) => tab.evaluate(() => JSON.parse(sessionStorage.getItem('mock-user-data') ?? '{}')['family-dash-settings'] ?? {});
  const who = (tab) => tab.evaluate(() => ({ kid: window.dash.el.kidBy, adult: window.dash.el.adultBy }));
  /** The names on Now (it goes there first). */
  const nowNames = async (tab) => {
    await tab.evaluate(() => window.dash.el.go('now')); await settled(tab);
    return (await panel(tab).locator('header.top .person span').allTextContents()).map((x) => x.trim()).join();
  };
  /** The pad from the climate view's PIN button. */
  const openPad = async (tab) => {
    await tab.bringToFront();
    await tab.evaluate(() => window.dash.el.go('climate')); await settled(tab);
    await press(tab, panel(tab).locator('.grown .gbtn'));
  };
  const padText = (tab) => panel(tab).locator('dash-modal .pad').textContent();
  const close = async (tab) => { await tab.keyboard.press('Escape'); await settled(tab); };
  /** Kai signs in on the tablet's pad with `pin`; returns who is in. */
  const signIn = async (tab, name, pin) => {
    await openPad(tab);
    await press(tab, panel(tab).locator('dash-modal .adult', { hasText: name }));
    await typePad(tab, pin);
    return who(tab);
  };
  const lock = (tab) => tab.evaluate(() => window.dash.el.lock());
  /** Refuses the house settings write until `restore`. */
  const refuse = (page, type = 'frontend/set_system_data') => page.evaluate((t) => {
    const hass = window.dash.el.hass; window.callWS = hass.callWS.bind(hass);
    hass.callWS = (m) => (m.type === t && m.key === 'family-dash-settings' ? Promise.reject(new Error('refused')) : window.callWS(m));
  }, type);
  const restore = (page) => page.evaluate(() => { window.dash.el.hass.callWS = window.callWS; });
  const adminQs = (extra = '') => `?sun=up&kids=1&haskai=1${extra}`;
  const tabQs = (extra = '') => `?sun=up&user=kiosk&kids=1&haskai=1${extra}`;

  if (part(1)) {
    const h = await house();
    const admin = await h.page(adminQs('&chores=people'));
    await admin.evaluate(() => {
      const k = 'family-dash-settings', s = JSON.parse(localStorage.getItem('mock-system-data'))[k];
      window.dash.sysSet(k, { ...s, arr: { ...s.arr, person: 'name:kai', sonarr: { folders: { 'name:kai': '/tv/kai' } }, radarr: { folders: { 'name:kai': '/movies/kai' } } } });
    });
    const tab = await h.page(tabQs('&chores=people'), TAB);
    const before = (await stored(admin)).people;
    const chores = () => admin.evaluate(() => ({ mine: window.dash.el.chores.chores.filter((c) => c.person === 'name:kai').length,
      theirs: window.dash.el.chores.chores.filter((c) => c.person === 'person.kai_example').length, streaks: window.dash.el.chores.streaks }));
    const had = await chores();
    await openSettings(admin);
    await openLink(admin, 'Kai');
    const select = rowOf(admin, 'Kai').locator('.linkto');
    check('Link: focus goes to the select', await until(async () => (await focused(admin)) === 'name:Kai|linkto'), await focused(admin));
    check('Link: the person with the same first name is picked already', (await select.inputValue()) === 'person.kai_example', await select.inputValue());
    check('Link: says what moves, and that it can’t be undone', (await rowOf(admin, 'Kai').locator('.linkmoves').textContent()) === 'Kai’s chores, streak, kid PIN, limit and folders move to them. This can’t be undone.',
      await rowOf(admin, 'Kai').locator('.linkmoves').textContent());
    const holdBox = await rowOf(admin, 'Kai').locator('.linkhold').evaluate((e) => { const b = e.shadowRoot.querySelector('button'), t = b.querySelector('.t'); return [b.getBoundingClientRect().width, t.getBoundingClientRect().width, b.getBoundingClientRect().height]; });
    check('Link: "Hold to link" reads in full', holdBox[0] > holdBox[1] && holdBox[2] >= 48, JSON.stringify(holdBox));
    check('Link: the role line: they keep the kid PIN', (await rowOf(admin, 'Kai').locator('.linkrole').textContent()) === 'They keep the kid PIN.');
    await select.selectOption('person.robin_example'); await settled(admin);
    await admin.evaluate(() => window.dash.set({})); await settled(admin);
    check('Link: a pick survives a new hass, and the role line follows it', (await select.inputValue()) === 'person.robin_example'
      && (await rowOf(admin, 'Kai').locator('.linkrole').textContent()) === 'They keep the kid PIN. They don’t count as a grown-up on the tablet.', await rowOf(admin, 'Kai').locator('.linkrole').textContent());
    await select.selectOption('person.kai_example'); await settled(admin);
    await admin.evaluate(() => window.dash.socket(false)); await settled(admin);
    check('Link: the hold is off while disconnected', await rowOf(admin, 'Kai').locator('.linkhold button').isDisabled());
    await admin.evaluate(() => window.dash.socket(true)); await settled(admin);
    await holdLink(admin, 'Kai');
    await until(async () => !!(await kaiRow(admin))?.entity);
    const s = await stored(admin);
    check('Link: the row becomes the person, in its place, keeping its name and a colour', s.people.length === before.length && s.people[2].entity === 'person.kai_example' && s.people[2].name === 'Kai' && !!s.people[2].color, JSON.stringify(s.people));
    check('Link: the kid PIN mark, the limit, both folders and the default person move', JSON.stringify(s.pinKids) === '["person.kai_example","name:noor"]'
      && s.arr.limits['person.kai_example'] === 3 && s.arr.limits['name:kai'] === undefined && s.arr.sonarr.folders['person.kai_example'] === '/tv/kai'
      && s.arr.radarr.folders['person.kai_example'] === '/movies/kai' && s.arr.person === 'person.kai_example', JSON.stringify([s.pinKids, s.arr]));
    check('Link: the house keeps the link for the tablet', s.links?.length === 1 && s.links[0].from === 'name:kai' && s.links[0].to === 'person.kai_example' && s.links[0].pin === true, JSON.stringify(s.links));
    const now = await chores();
    check('Link: their chores and streak are under the new key', had.mine > 0 && had.streaks['name:kai'] > 0 && now.mine === 0 && now.theirs === had.mine && now.streaks['person.kai_example'] === had.streaks['name:kai'] && !('name:kai' in now.streaks), JSON.stringify([had, now]));
    check('Link: says Linked, and that the tablet moves the PIN', await until(async () => (await msg(admin, 'Kai')) === 'Linked. The tablet moves their kid PIN when it is online.'), await msg(admin, 'Kai'));
    check('Link: focus goes to the new row’s More', await until(async () => (await focused(admin)) === 'person.kai_example|iconbtn pmore'), await focused(admin));
    check('Tablet: the kid PIN is under the new key, and no grown-up PIN was added', await until(async () => {
      const r = await pins(tab);
      return !!r.kidPins?.['person.kai_example'] && !r.kidPins?.['name:kai'] && !r.pins?.['person.kai_example'] && r.linksSeen?.length === 1;
    }), JSON.stringify(Object.keys((await pins(tab)).kidPins ?? {})));
    const signed = await signIn(tab, 'Kai', '1470');
    check('Tablet: PIN 1470 signs Kai in, as a kid', signed.kid === 'person.kai_example' && signed.adult === null, JSON.stringify(signed));
    await lock(tab);
    const later = await h.page(tabQs(), TAB); // its own copy of the PINs, still under the name
    await until(async () => !!(await pins(later)).kidPins?.['person.kai_example']);
    const signed2 = await signIn(later, 'Kai', '1470');
    check('Tablet opened later: the same PIN signs Kai in', signed2.kid === 'person.kai_example', JSON.stringify(signed2));
    await h.ctx.close();
  }

  if (part(1)) {
    // Someone with a login stays a kid
    const h = await house();
    const admin = await h.page('?sun=up&kids=1&haskai=login');
    const tab = await h.page('?sun=up&user=kiosk&kids=1&haskai=login', TAB);
    await openSettings(admin);
    await openLink(admin, 'Kai');
    check('Link to someone with a login: they won’t count as a grown-up', /They don’t count as a grown-up on the tablet\./.test(await rowOf(admin, 'Kai').locator('.linkrole').textContent()));
    await holdLink(admin, 'Kai');
    await until(async () => !!(await pins(tab)).kidPins?.['person.kai_example']);
    const signed = await signIn(tab, 'Kai', '1470');
    check('Link to someone with a login: they stay a PIN kid', signed.kid === 'person.kai_example' && signed.adult === null, JSON.stringify(signed));
    await h.ctx.close();
  }

  if (part(1)) {
    // A merge after Add a person, then both PIN kids
    const h = await house();
    const admin = await h.page(adminQs());
    await openSettings(admin);
    await press(admin, sheet(admin).locator('.padd summary'));
    await press(admin, sheet(admin).locator('.addrow', { hasText: 'Kai Example' }).locator('.paddbtn'));
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => (await stored(admin)).people?.length === 5);
    await press(admin, rowOf(admin, 'Kai Example').locator('.pinbtn')); // gives a kid PIN and opens setup for them
    await until(async () => (await stored(admin)).pinKids?.includes('person.kai_example'));
    const tab = await h.page(tabQs(), TAB);
    await until(async () => (await tab.evaluate(() => window.dash.el.setupWin.person)) === 'person.kai_example');
    await press(tab, panel(tab).locator('button.person', { hasText: 'Kai Example' }));
    await typePad(tab, '1111'); await typePad(tab, '1111');
    check('Both PIN kids: the added person has their own PIN first', !!(await pins(tab)).kidPins?.['person.kai_example']);
    await lock(tab);
    await openLink(admin, 'Kai');
    const opt = await rowOf(admin, 'Kai').locator('.linkto option:checked').textContent();
    check('Link to someone already on the list: says so', opt === 'Kai Example (on the list)', opt);
    check('Both PIN kids: Kai’s PIN replaces theirs', (await rowOf(admin, 'Kai').locator('.linkrole').textContent()) === 'If Kai has a PIN, it replaces theirs.');
    await holdLink(admin, 'Kai');
    await until(async () => !!(await kaiRow(admin))?.entity);
    check('Link to someone on the list: one row, not two', JSON.stringify(await names(admin)) === '["Robin","Sam","Kai","Noor"]' && (await stored(admin)).people.filter((p) => p.entity === 'person.kai_example').length === 1, JSON.stringify(await names(admin)));
    await until(async () => (await pins(tab)).linksSeen?.length === 1);
    const old = await signIn(tab, 'Kai', '1111');
    check('Both PIN kids: the replaced PIN opens nothing', old.kid === null, JSON.stringify(old));
    await typePad(tab, '1470');
    check('Both PIN kids: 1470 signs Kai in', (await who(tab)).kid === 'person.kai_example', JSON.stringify(await who(tab)));
    await h.ctx.close();
  }

  if (part(1)) {
    // The YAML names the picked person a grown-up: no text says the kid PIN moves
    const h = await house();
    const admin = await h.page(adminQs('&chores=people'));
    await admin.evaluate(() => { window.dash.el.panel = { config: { ...window.dash.el.panel.config, adults: ['person.robin_example', 'person.sam_example', 'person.kai_example'] } }; });
    await settled(admin);
    await openSettings(admin);
    await openLink(admin, 'Kai');
    const line = rowOf(admin, 'Kai');
    check('YAML grown-up: what moves leaves out the kid PIN', (await line.locator('.linkmoves').textContent()) === 'Kai’s chores, streak, limit and folders move to them. This can’t be undone.', await line.locator('.linkmoves').textContent());
    check('YAML grown-up: the role line says the kid PIN ends', /^Grown-up: adults in the YAML settings names them\. Kai’s kid PIN ends\.$/.test(await line.locator('.linkrole').textContent()), await line.locator('.linkrole').textContent());
    await holdLink(admin, 'Kai');
    await until(async () => !!(await kaiRow(admin))?.entity);
    check('YAML grown-up: "Linked." with no word about the PIN, and the kid mark goes', await until(async () => (await msg(admin, 'Kai')) === 'Linked.') && JSON.stringify((await stored(admin)).pinKids) === '["name:noor"]' && (await stored(admin)).links[0].pin === false, await msg(admin, 'Kai'));
    await h.ctx.close();
  }

  if (part(1)) {
    // A PIN saved on the tablet while loadPins reads isn't lost
    const h = await house();
    const admin = await h.page(adminQs());
    const tab = await h.page(tabQs(), TAB);
    await until(async () => (await tab.evaluate(() => !!window.dash.el.pins)));
    await tab.evaluate(() => {
      const hass = window.dash.el.hass, f = hass.callWS.bind(hass);
      window.waiting = [];
      hass.callWS = async (m) => {
        if (m.type !== 'frontend/get_user_data' || m.key !== 'family-dash-pins') return f(m);
        const r = await f(m);
        await new Promise((ok) => window.waiting.push(ok));
        return r;
      };
    });
    await openSettings(admin);
    await openLink(admin, 'Kai');
    await holdLink(admin, 'Kai');
    const reading = await until(async () => (await tab.evaluate(() => window.waiting.length)) > 0);
    await tab.evaluate(() => { const d = window.dash.el; return d.savePins({ ...d.pins, pins: { ...d.pins.pins, 'person.sam_example': 'c2FsdA==.aGFzaA==' } }); });
    await tab.evaluate(() => window.waiting.forEach((ok) => ok()));
    await settled(tab);
    const r = await pins(tab);
    check('Tablet: a PIN saved while it reads for a link is kept, and Kai’s PIN has moved', reading && !!r.pins?.['person.sam_example'] && !!r.kidPins?.['person.kai_example'] && !r.kidPins?.['name:kai'], JSON.stringify([Object.keys(r.pins ?? {}), Object.keys(r.kidPins ?? {})]));
    await h.ctx.close();
  }

  if (part(1)) {
    // A refused settings write: a second hold finishes
    const h = await house();
    const admin = await h.page(adminQs('&chores=people'));
    await openSettings(admin);
    await openLink(admin, 'Kai');
    await refuse(admin);
    await holdLink(admin, 'Kai');
    check('Link refused: says so, and the settings are as they were', await until(async () => (await msg(admin, 'Kai')) === 'Not linked: Home Assistant refused the change. Hold again to finish.')
      && (await kaiRow(admin))?.entity === undefined && !(await stored(admin)).links, await msg(admin, 'Kai'));
    await restore(admin);
    await holdLink(admin, 'Kai');
    check('Link: the second hold finishes it', await until(async () => !!(await kaiRow(admin))?.entity) && (await msg(admin, 'Kai')).startsWith('Linked.'), JSON.stringify(await kaiRow(admin)));
    await h.ctx.close();
  }

  if (part(1)) {
    // An older House chores: says to restart, and changes nothing
    const h = await house();
    const admin = await h.page(adminQs('&chores=v40'));
    await openSettings(admin);
    await openLink(admin, 'Kai');
    await holdLink(admin, 'Kai');
    check('Older House chores: says to restart', await until(async () => (await msg(admin, 'Kai')) === 'Home Assistant still runs the older House chores. Hold to restart in Settings → Updates, then try again.'), await msg(admin, 'Kai'));
    check('Older House chores: nothing changed', (await kaiRow(admin))?.entity === undefined && !(await stored(admin)).links);
    await h.ctx.close();
  }

  if (part(2)) for (const vp of [T, PH]) {
    const at = vp.width;
    const h = await house();
    const admin = await h.page('?sun=up&kids=1', vp);
    const tab = await h.page('?sun=up&user=kiosk&kids=1', TAB);
    await openSettings(admin);
    await more(admin, 'Kai');
    const buttons = () => rowOf(admin, 'Kai').locator('.moreline:popover-open button').allTextContents().then((l) => l.map((t) => t.trim()).join('+'));
    check(`More (${at}): a name-only person has Link, Hide and Remove`, (await buttons()) === 'Link to Home Assistant+Hide+Remove' && (await rowOf(admin, 'Kai').locator('.moreline').evaluate((e) => e.matches(':popover-open'))), await buttons());
    const size = at < 760 ? 48 : 56;
    const tall = await rowOf(admin, 'Kai').locator('.pmore, .moreline:popover-open button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    check(`More (${at}): the buttons are ${size} px`, tall.length === 4 && tall.every((n) => n === size), tall.join(','));
    check(`More (${at}): nothing overflows sideways`, await sheet(admin).evaluate((e) => e.scrollWidth <= e.clientWidth + 1) && await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await more(admin, 'Robin');
    check(`More (${at}): one menu is open at a time, and a grown-up with a person has Remove only`, (await sheet(admin).locator('.moreline:popover-open').count()) === 1
      && (await rowOf(admin, 'Robin').locator('.moreline:popover-open button').allTextContents()).join() === 'Remove');
    await admin.evaluate(() => window.dash.socket(false)); await settled(admin);
    await more(admin, 'Kai');
    check(`More (${at}): disconnected, Link and Hide are off, Remove stays, and the section says nothing of its own`, await rowOf(admin, 'Kai').locator('.mlink').isDisabled() && await rowOf(admin, 'Kai').locator('.mhide').isDisabled()
      && !(await rowOf(admin, 'Kai').locator('.mremove').isDisabled()) && (await sheet(admin).locator('.pinsoff').count()) === 0);
    await admin.evaluate(() => window.dash.socket(true)); await settled(admin);

    await press(admin, rowOf(admin, 'Kai').locator('.mhide'));
    await until(async () => (await stored(admin)).hide?.includes('name:kai'));
    check(`Hide (${at}): the house hides them and keeps the kid PIN mark`, (await stored(admin)).pinKids.includes('name:kai'), JSON.stringify(await stored(admin)));
    check(`Hide (${at}): says so under the row, with Hidden, and focus on More`, await until(async () => (await msg(admin, 'Kai')) === 'Kai is hidden everywhere. Their kid PIN is kept.')
      && (await rowOf(admin, 'Kai').locator('.calhid').count()) === 1 && (await until(async () => (await focused(admin)) === 'name:Kai|iconbtn pmore')), `${await msg(admin, 'Kai')} ${await focused(admin)}`);
    check(`Hide (${at}): off the tablet’s Now`, await until(async () => (await nowNames(tab)) === 'Robin,Sam,Noor'), await nowNames(tab));
    await openPad(tab);
    check(`Hide (${at}): and off the PIN pad`, !/Kai/.test(await padText(tab)), await padText(tab));
    await close(tab);
    const hid = await sheet(admin).locator('.hidrow').allTextContents();
    check(`Hide (${at}): Names and hiding lists them`, hid.some((t) => /Kai.*A person/.test(t.replace(/\s+/g, ' '))), hid.join('|'));
    await admin.bringToFront();
    await more(admin, 'Kai');
    check(`Hide (${at}): a hidden person’s More says Show`, (await buttons()) === 'Link to Home Assistant+Show+Remove', await buttons());
    await press(admin, rowOf(admin, 'Kai').locator('.mhide'));
    await until(async () => !(await stored(admin)).hide?.includes('name:kai'));
    check(`Show (${at}): back on Now`, await until(async () => (await nowNames(tab)) === 'Robin,Sam,Kai,Noor'), await nowNames(tab));
    const signed = await signIn(tab, 'Kai', '1470');
    check(`Show (${at}): 1470 works again`, signed.kid === 'name:kai', JSON.stringify(signed));

    await admin.bringToFront();
    const before = await names(admin);
    await inMore(admin, 'Kai', '.mremove');
    const gone = () => sheet(admin).locator('.goneline');
    check(`Remove (${at}): a line above Save says what it does, and focus is on Put back`, (await gone().count()) === 1
      && (await gone().locator('.pname').textContent()) === 'Kai goes when you save. Their kid PIN is turned off.' && (await until(async () => (await focused(admin)) === 'name:Kai|sbtn putback')),
      `${await gone().allTextContents()} ${await focused(admin)}`);
    check(`Remove (${at}): off the draft, nothing stored, no "not on this list" row`, (await rowOf(admin, 'Kai').count()) === 0 && (await stored(admin)).people.length === 4 && !/not on this list/.test(await sheet(admin).textContent()));
    await press(admin, gone().locator('.putback'));
    check(`Put back (${at}): in its place, with focus on More`, JSON.stringify(await names(admin)) === JSON.stringify(before) && (await gone().count()) === 0 && (await until(async () => (await focused(admin)) === 'name:Kai|iconbtn pmore')), `${await names(admin)} ${await focused(admin)}`);
    await inMore(admin, 'Kai', '.mremove');
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => !(await stored(admin)).people.some((p) => p.name === 'Kai'));
    check(`Remove and Save (${at}): off the list and the kid PIN off`, JSON.stringify((await stored(admin)).pinKids) === '["name:noor"]' && (await gone().count()) === 0, JSON.stringify(await stored(admin)));
    check(`Remove and Save (${at}): a signed-in Kai is signed out`, await until(async () => (await who(tab)).kid === null), JSON.stringify(await who(tab)));
    await inMore(admin, 'Sam', '.mremove');
    check(`Remove (${at}): a default-list grown-up stops counting as one`, (await gone().locator('.pname').textContent()) === 'Sam goes when you save. They no longer count as a grown-up.', await gone().locator('.pname').textContent());
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => (await stored(admin)).people.length === 2);
    await until(async () => (await nowNames(tab)) === 'Robin,Noor');
    await openPad(tab);
    check(`Remove and Save (${at}): a removed grown-up isn’t on the pad`, !/Sam/.test(await padText(tab)), await padText(tab));
    await h.ctx.close();
  }

  if (part(2)) {
    // Another screen changes the list while the sheet is open
    const h = await house();
    const admin = await h.page('?sun=up&kids=1');
    const other = await h.page('?sun=up&kids=1');
    await admin.bringToFront();
    await openSettings(admin);
    await other.evaluate(() => {
      const k = 'family-dash-settings', s = JSON.parse(localStorage.getItem('mock-system-data'))[k];
      window.dash.sysSet(k, { ...s, people: [...s.people, { name: 'Jules' }], pinKids: [...s.pinKids, 'name:jules'] });
    });
    await settled(admin);
    check('Added elsewhere: nobody is listed as going', (await sheet(admin).locator('.goneline').count()) === 0);
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => (await sheet(admin).locator('.setsave .setmsg').allTextContents()).includes('Saved for every screen.'));
    await settled(admin);
    const after = await stored(admin);
    check('Added elsewhere: after Save they are on the list, with their kid PIN', after.people.some((p) => p.name === 'Jules') && after.pinKids.includes('name:jules'), JSON.stringify(after));
    await h.ctx.close();
  }

  if (part(2)) {
    // Another screen removes a PIN kid with a login while the sheet is open: its Save doesn't bring them back
    const h = await house();
    const admin = await h.page('?sun=up&kids=login');
    const other = await h.page('?sun=up&kids=login');
    await admin.bringToFront();
    await openSettings(admin);
    await other.bringToFront();
    await openSettings(other);
    await inMore(other, 'Sam', '.mremove');
    await press(other, sheet(other).locator('.save-people'));
    await until(async () => !(await stored(other)).people.some((p) => p.entity === 'person.sam_example'));
    await admin.bringToFront();
    await settled(admin);
    check('Removed elsewhere: the old sheet’s row doesn’t say what Sam will be once saved', (await rowOf(admin, 'Sam').count()) === 1 && (await rowOf(admin, 'Sam').locator('.addnote').count()) === 0);
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => (await sheet(admin).locator('.setsave .setmsg').allTextContents()).includes('Saved for every screen.'));
    await settled(admin);
    const after = await stored(admin);
    check('Removed elsewhere: after Save they stay off the list, and marked', !after.people.some((p) => p.entity === 'person.sam_example') && JSON.stringify(after.removedKids) === '["person.sam_example"]'
      && (await rowOf(admin, 'Sam').count()) === 0, JSON.stringify(after));
    await h.ctx.close();
  }

  if (part(2)) {
    // A removed PIN kid with a login, on a tablet with its own People list
    const h = await house();
    const admin = await h.page('?sun=up&kids=login&pins=1');
    const tab = await h.page('?sun=up&user=kiosk&kids=login&pins=1', TAB);
    await tab.evaluate(() => window.dash.el.hass.callWS({ type: 'frontend/set_user_data', key: 'family-dash-settings',
      value: { people: [{ entity: 'person.robin_example' }, { entity: 'person.sam_example' }] } }));
    await tab.reload({ waitUntil: 'networkidle' });
    await ready(tab);
    const tapSam = async () => {
      await tab.bringToFront();
      await tab.evaluate(() => window.dash.el.go('now')); await settled(tab);
      await press(tab, panel(tab).locator('header.top button.person', { hasText: 'Sam' }));
      const text = await padText(tab);
      await close(tab);
      return text.replace(/\s+/g, ' ');
    };
    const signed = await signIn(tab, 'Sam', '1470');
    check('Own list: Sam is a PIN kid first', signed.kid === 'person.sam_example', JSON.stringify(signed));
    await admin.bringToFront();
    await openSettings(admin);
    await inMore(admin, 'Sam', '.mremove');
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => (await stored(admin)).removedKids?.length === 1);
    check('Own list, removed: the signed-in kid is signed out', await until(async () => (await who(tab)).kid === null), JSON.stringify(await who(tab)));
    await press(admin, sheet(admin).getByRole('button', { name: 'Allow PIN setup on the tablet for 10 min' }));
    await until(async () => (await tab.evaluate(() => window.dash.el.setupWin.forMs)) > 0);
    const gone = await tapSam();
    check('Own list, removed: Sam isn’t a grown-up, even while PIN setup is open for everyone', /Sam has no PIN here/.test(gone) && !/PIN for Sam/.test(gone), gone);
    await openPad(tab);
    check('Own list, removed: the pad doesn’t offer Sam', !(await panel(tab).locator('dash-modal .adult').allTextContents()).some((t) => /Sam/.test(t)), await padText(tab));
    await close(tab);
    // Added again: what anyone added with a login is
    await admin.bringToFront();
    await press(admin, sheet(admin).locator('.padd summary'));
    await press(admin, sheet(admin).locator('.addrow', { hasText: 'Sam' }).locator('.paddbtn'));
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => (await stored(admin)).people.some((p) => p.entity === 'person.sam_example'));
    check('Added again: the mark goes', JSON.stringify((await stored(admin)).removedKids) === '[]', JSON.stringify(await stored(admin)));
    const back = await until(async () => /PIN for Sam/.test(await tapSam()));
    check('Added again: a grown-up on the tablet, as before', back, await tapSam());
    await h.ctx.close();
  }

  if (part(2)) {
    // Link with nobody to link to: focus goes back to More
    const h = await house();
    const admin = await h.page('?sun=up&kids=1');
    await admin.evaluate(() => {
      const k = 'family-dash-settings', s = JSON.parse(localStorage.getItem('mock-system-data'))[k];
      window.dash.sysSet(k, { ...s, hide: ['person.*'] });
    });
    await settled(admin);
    await openSettings(admin);
    await openLink(admin, 'Kai');
    check('Link with nobody to link to: says so, and focus goes back to More', /Nobody to link to/.test(await rowOf(admin, 'Kai').locator('.linkline').textContent())
      && (await until(async () => (await focused(admin)) === 'name:Kai|iconbtn pmore')), await focused(admin));
    await h.ctx.close();
  }

  if (part(2)) {
    const h = await house();
    const admin = await h.page(adminQs());
    const other = await h.page(adminQs());
    await admin.bringToFront();
    await openSettings(admin);
    await other.evaluate(() => {
      const k = 'family-dash-settings', s = JSON.parse(localStorage.getItem('mock-system-data'))[k];
      window.dash.sysSet(k, { ...s, people: s.people.map((p) => (p.name === 'Kai' ? { entity: 'person.kai_example', name: 'Kai' } : p)),
        pinKids: s.pinKids.map((x) => (x === 'name:kai' ? 'person.kai_example' : x)), links: [{ id: 'linkelse01', from: 'name:kai', to: 'person.kai_example', pin: true }] });
    });
    await settled(admin);
    check('Linked elsewhere: nobody is listed as going', (await sheet(admin).locator('.goneline').count()) === 0);
    await press(admin, sheet(admin).locator('.save-people'));
    await settled(admin);
    check('Linked elsewhere: an old sheet’s Save keeps the kid PIN mark on the person', (await stored(admin)).pinKids.includes('person.kai_example') && !(await stored(admin)).pinKids.includes('name:kai'));
    const people = (await stored(admin)).people;
    check('Linked elsewhere: an old sheet’s Save keeps the link', people.length === 4 && people.filter((p) => p.entity === 'person.kai_example').length === 1 && !people.some((p) => p.name === 'Kai' && !p.entity), JSON.stringify(people));
    // A refused Save changes nothing
    const was = JSON.stringify(await stored(admin));
    await inMore(admin, 'Noor', '.mremove');
    await refuse(admin);
    await press(admin, sheet(admin).locator('.save-people'));
    check('A refused Save: says so, and changes nothing', await until(async () => /Not saved: Home Assistant refused the change\./.test(await sheet(admin).textContent()))
      && JSON.stringify(await stored(admin)) === was && (await sheet(admin).locator('.goneline').count()) === 1);
    await h.ctx.close();
  }

  if (part(2)) {
    // I-130: Remove, then Add, on a sheet older than another screen's Link: the row comes back, linked, with their name and colour
    const h = await house();
    const admin = await h.page(adminQs());
    const other = await h.page(adminQs());
    await admin.bringToFront();
    await openSettings(admin);
    const colourOf = () => rowOf(admin, 'Kai').locator('input[type=color]').inputValue();
    const colour = await colourOf();
    await other.evaluate(() => {
      const k = 'family-dash-settings', s = JSON.parse(localStorage.getItem('mock-system-data'))[k];
      window.dash.sysSet(k, { ...s, people: s.people.map((p) => (p.name === 'Kai' ? { ...p, entity: 'person.kai_example' } : p)),
        pinKids: s.pinKids.map((x) => (x === 'name:kai' ? 'person.kai_example' : x)), links: [{ id: 'linkelse02', from: 'name:kai', to: 'person.kai_example', pin: true }] });
    });
    await settled(admin);
    await inMore(admin, 'Kai', '.mremove');
    await press(admin, sheet(admin).locator('.padd summary'));
    await press(admin, sheet(admin).locator('.addrow', { hasText: 'Kai' }).locator('.paddbtn'));
    const one = async () => (await names(admin)).filter((n) => /Kai/.test(n));
    check('Linked elsewhere, then Remove and Add: one row, with the name and colour Kai had, no "goes when you save" line, and focus on More',
      JSON.stringify(await one()) === '["Kai"]' && (await colourOf()) === colour && (await sheet(admin).locator('.goneline').count()) === 0
      && (await until(async () => (await focused(admin)) === 'person.kai_example|iconbtn pmore')), `${await one()} ${await focused(admin)}`);
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => (await sheet(admin).locator('.setsave .setmsg').allTextContents()).includes('Saved for every screen.'));
    const kai = (await stored(admin)).people.filter((p) => p.entity === 'person.kai_example' || p.name === 'Kai');
    check('Linked elsewhere, then Remove, Add and Save: the one row is stored as it was', kai.length === 1 && kai[0].entity === 'person.kai_example' && kai[0].name === 'Kai', JSON.stringify(kai));
    await h.ctx.close();
  }

  if (part(2)) {
    // I-084: a tablet with its own lists
    const h = await house();
    const tab = await h.page('?sun=up&user=kiosk&ownlists=1&adult=1', TAB);
    await until(async () => (await tab.evaluate(() => window.dash.el.adultActive)) === true);
    await tab.evaluate(async () => {
      const hass = window.dash.el.hass, k = 'family-dash-settings';
      const v = (await hass.callWS({ type: 'frontend/get_user_data', key: k })).value;
      await hass.callWS({ type: 'frontend/set_user_data', key: k, value: { ...v, art: { diff: true, clock: false } } });
    });
    await openSettings(tab);
    const own = (key) => sheet(tab).locator(`.ownlist[data-own="${key}"]`);
    const said = () => sheet(tab).locator('.setsave .setmsg').allTextContents();
    check('Own lists: People says so, with a button', (await own('people').locator('p').textContent()) === 'This tablet has its own People list. Changes made for the house don’t show here.'
      && (await own('people').locator('.ownbtn').textContent()).trim() === 'Use the house’s People list');
    check('Own lists: Names and hiding says so, with a button', (await own('hide').locator('p').textContent()) === 'This tablet has its own hide list. What the house hides doesn’t count here, except people.'
      && (await own('hide').locator('.ownbtn').textContent()).trim() === 'Use the house’s hide list');
    await tab.evaluate(() => window.dash.socket(false)); await settled(tab);
    check('Own lists: the buttons are off while disconnected', await own('people').locator('.ownbtn').isDisabled() && await own('hide').locator('.ownbtn').isDisabled());
    await tab.evaluate(() => window.dash.socket(true)); await settled(tab);
    await refuse(tab, 'frontend/set_user_data');
    await press(tab, own('people').locator('.ownbtn'));
    check('Own lists: a refused write says so, and keeps the line', await until(async () => (await said()).includes('Not changed: Home Assistant refused it.')) && (await own('people').count()) === 1);
    await restore(tab);
    await press(tab, own('people').locator('.ownbtn'));
    await until(async () => (await userSettings(tab)).people === undefined);
    const after = await userSettings(tab);
    check('Own People list: gone, the hide list and art settings stay', JSON.stringify(after.hide?.length) === '1' && after.art?.clock === false, JSON.stringify(after));
    check('Own People list: the line goes and the house’s list shows', (await own('people').count()) === 0 && JSON.stringify(await names(tab)) === '["Robin","Sam"]', JSON.stringify(await names(tab)));
    check('Own People list: says so beside Save, with focus there', (await said()).includes('This tablet follows the house’s People list again.')
      && (await until(async () => /save-people/.test(await focused(tab)))), `${await said()} ${await focused(tab)}`);
    await press(tab, own('hide').locator('.ownbtn'));
    await until(async () => (await userSettings(tab)).hide === undefined);
    check('Own hide list: gone, the art settings stay, and the line goes', (await userSettings(tab)).art?.clock === false && (await own('hide').count()) === 0, JSON.stringify(await userSettings(tab)));
    check('Own hide list: says so beside Save, with focus there', (await said()).includes('This tablet follows the house’s hide list again.') && (await until(async () => /save-names/.test(await focused(tab)))), `${await said()} ${await focused(tab)}`);
    check('Tablet: no More on any row', (await sheet(tab).locator('.pmore').count()) === 0);
    await h.ctx.close();
  }

  if (part(2)) {
    const h = await house();
    const tab = await h.page('?sun=up&user=kiosk&ownlists=1&adult=1&setadults=0', TAB);
    await until(async () => (await tab.evaluate(() => window.dash.el.adultActive)) === true);
    await openSettings(tab);
    check('Own lists, read only: both lines and no button', (await sheet(tab).locator('.ownlist').count()) === 2 && (await sheet(tab).locator('.ownbtn').count()) === 0);
    await h.ctx.close();
  }

  if (part(2)) {
    const h = await house();
    const tab = await h.page('?sun=up&user=kiosk&adult=1', TAB);
    await until(async () => (await tab.evaluate(() => window.dash.el.adultActive)) === true);
    await openSettings(tab);
    check('Without own lists there is no line', (await sheet(tab).locator('.ownlist').count()) === 0 && (await sheet(tab).locator('.personrow').count()) > 0);
    await h.ctx.close();
  }

  if (part(3)) {
    // I-113: a light renamed on the tablet and saved: the tablet says it has its own names, and can follow the house's again
    const h = await house();
    const tab = await h.page('?sun=up&user=kiosk&adult=1', TAB);
    await until(async () => (await tab.evaluate(() => window.dash.el.adultActive)) === true);
    const lights = () => panel(tab).locator('button.tile.light').evaluateAll((els) => els.map((e) => e.title));
    const goNow = async () => { await tab.evaluate(() => window.dash.el.go('now')); await settled(tab); };
    await goNow();
    const was = (await lights())[0];
    const id = await tab.evaluate((n) => Object.keys(window.dash.states).find((k) => k.startsWith('light.') && window.dash.states[k].attributes.friendly_name === n), was);
    const people = () => tab.evaluate(() => window.dash.el.shadowRoot.querySelectorAll('dash-modal .personrow .pname b').length);
    await openSettings(tab);
    const listed = await people();
    const own = () => sheet(tab).locator('.ownlist[data-own="hide"]');
    check('Own names: before the first Save it says that Save makes them', (await sheet(tab).locator('.ownfirst').allTextContents()).join() === 'Saving gives this tablet its own names and hide list.' && (await own().count()) === 0,
      (await sheet(tab).locator('.ownfirst').allTextContents()).join());
    await sheet(tab).locator('.fld input[placeholder^="porch"]').fill(id);
    const name = sheet(tab).locator(`input[aria-label="Name for ${id}"]`);
    await name.fill('Reading nook'); await name.dispatchEvent('change');
    await press(tab, sheet(tab).locator('.save-names'));
    await until(async () => (await userSettings(tab)).names !== undefined);
    check('Own names: after Save the note says names and hide list, with its button, and the first line goes', (await own().locator('p').allTextContents()).join() === 'This tablet has its own names and hide list. What the house names or hides doesn’t count here, except hidden people.'
      && (await own().locator('.ownbtn').allTextContents()).join().trim() === 'Use the house’s names and hide list' && (await sheet(tab).locator('.ownfirst').count()) === 0, (await own().allTextContents()).join());
    await close(tab); await goNow();
    check('Own names: the tablet shows its own name', (await lights()).includes('Reading nook') && !(await lights()).includes(was), (await lights()).join());
    await openSettings(tab);
    await press(tab, own().locator('.ownbtn'));
    await until(async () => (await userSettings(tab)).names === undefined);
    const after = await userSettings(tab);
    check('Own names: both keys are gone from the tablet’s settings', after.names === undefined && after.hide === undefined, JSON.stringify(after));
    check('Own names: says so beside Save, and the line goes', (await sheet(tab).locator('.setsave .setmsg').allTextContents()).includes('This tablet follows the house’s names and hide list again.') && (await own().count()) === 0,
      (await sheet(tab).locator('.setsave .setmsg').allTextContents()).join());
    check('Own names: People on the tablet doesn’t change', (await people()) === listed && after.people === undefined);
    await close(tab); await goNow();
    check('Own names: the house’s name is back on Now', (await lights()).includes(was) && !(await lights()).includes('Reading nook'), (await lights()).join());
    await h.ctx.close();
  }

  if (part(3)) {
    // I-114: nobody has a colour stored. Each swatch is the colour on Now, and moving someone changes nobody's
    const h = await house();
    const admin = await h.page('?sun=up&kids=1');
    const onNow = async () => {
      await admin.evaluate(() => window.dash.el.go('now')); await settled(admin);
      return panel(admin).locator('header.top button.person').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label').split(':')[0], e.style.getPropertyValue('--ring').toLowerCase()]));
    };
    const before = await onNow();
    await openSettings(admin);
    const swatches = async () => Promise.all((await names(admin)).map(async (n) => [n, (await rowOf(admin, n).locator('input[type="color"]').inputValue()).toLowerCase()]));
    const got = await swatches();
    check('Colours: each swatch is the person’s colour on Now', before.length === 4 && JSON.stringify(got) === JSON.stringify(before), JSON.stringify([before, got]));
    const last = (await names(admin)).at(-1);
    await press(admin, rowOf(admin, last).locator('button[aria-label$=" up"]'));
    await press(admin, sheet(admin).locator('.save-people'));
    await until(async () => (await sheet(admin).locator('.setsave .setmsg').allTextContents()).includes('Saved for every screen.'));
    await close(admin);
    const after = await onNow();
    const byName = (l) => JSON.stringify([...l].sort((a, b) => a[0].localeCompare(b[0])));
    check('Colours: after a move and Save everyone keeps theirs', JSON.stringify(after.map((x) => x[0])) !== JSON.stringify(before.map((x) => x[0])) && byName(after) === byName(before), JSON.stringify([before, after]));
    await h.ctx.close();
  }

  if (part(3)) {
    // I-116: this sheet was open before another screen linked Kai: its Remove and Save still removes them
    const h = await house();
    const admin = await h.page(adminQs());
    const old = await h.page(adminQs());
    await old.bringToFront();
    await openSettings(old);
    await admin.bringToFront();
    await openSettings(admin);
    await openLink(admin, 'Kai');
    await holdLink(admin, 'Kai');
    await until(async () => !!(await kaiRow(admin))?.entity);
    await old.bringToFront();
    await settled(old);
    await inMore(old, 'Kai', '.mremove');
    check('Linked elsewhere, removed here: the line says the kid PIN goes', (await sheet(old).locator('.goneline .pname').textContent()) === 'Kai goes when you save. Their kid PIN is turned off.', (await sheet(old).locator('.goneline').allTextContents()).join());
    await press(old, sheet(old).locator('.save-people'));
    await until(async () => (await sheet(old).locator('.setsave .setmsg').allTextContents()).includes('Saved for every screen.'));
    const s = await stored(old);
    check('Linked elsewhere, removed here: Kai is gone, and their kid PIN is off', !s.people.some((p) => p.name === 'Kai' || p.entity === 'person.kai_example') && !s.pinKids.includes('person.kai_example') && !s.pinKids.includes('name:kai'), JSON.stringify(s));
    await h.ctx.close();
  }

  if (part(3)) for (const remove of [false, true]) {
    // I-116: another screen removed Sam: Remove then Add here puts them on; Add then Remove keeps them off
    const h = await house();
    const admin = await h.page('?sun=up&kids=1');
    const other = await h.page('?sun=up&kids=1');
    const onList = async () => (await stored(admin)).people.some((p) => p.entity === 'person.sam_example');
    const removeAndAdd = async () => {
      await inMore(admin, 'Sam', '.mremove');
      await press(admin, sheet(admin).locator('.padd summary'));
      await press(admin, sheet(admin).locator('.addrow', { hasText: 'Sam' }).locator('.paddbtn'));
    };
    const saveHere = async () => {
      await press(admin, sheet(admin).locator('.save-people'));
      await until(async () => (await sheet(admin).locator('.setsave .setmsg').allTextContents()).includes('Saved for every screen.'));
    };
    await admin.bringToFront();
    await openSettings(admin);
    if (remove) {
      await removeAndAdd();
      await inMore(admin, 'Sam', '.mremove');
      await saveHere();
      check('Added back, then removed again, while still on the house’s list: Save removes them', !(await onList()), JSON.stringify((await stored(admin)).people));
    } else {
      await other.bringToFront();
      await openSettings(other);
      await inMore(other, 'Sam', '.mremove');
      await press(other, sheet(other).locator('.save-people'));
      await until(async () => !(await onList()));
      await admin.bringToFront();
      await settled(admin);
      await removeAndAdd();
      await saveHere();
      check('Removed elsewhere, removed and added here: one Save brings them back', await onList(), JSON.stringify((await stored(admin)).people));
    }
    await h.ctx.close();
  }
}
