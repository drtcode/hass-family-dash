// test:ui block 46: Hide: Settings → Names and hiding lists what is hidden now (I-008); Hide wins over named calendars, scenes and lights (I-039)
// Also Hide for people and the front door (I-045), with ?hidefam=1: an admin's page and the tablet's share one browser context.
// Run alone: npm run test:ui -- --only 46
import { check, settled, open, panel, until, ready, typePad, browser, base, PIN } from '../helpers.mjs';
export const title = '46. Hide: the Hidden now list, and Hide wins over named calendars, scenes and lights';
export default async function () {
  // ?hidelist=1: the house settings name two calendars, two scenes and two lights; the stored settings hide a calendar (Family), a scene
  // (Evening glow), a light (Porch lamp), a room (Garage), a pattern (fan.hl_*_example) and light.gone_example, which does not exist.
  const labels = ['Evening glow', 'Everything matching', 'Family', 'Garage', 'Porch lamp', 'Something removed from Home Assistant'];
  const ID = /\b(?:light|scene|calendar|fan|switch|sensor|binary_sensor|camera|media_player)\.[a-z0-9_]+/;
  const rows = (p) => p.locator('.setsheet .hidrow');
  const text = async (p) => (await p.locator('.setsheet').textContent()).replace(/\s+/g, ' ');
  const openSettings = async (page) => { await panel(page).locator('button.gear').click(); await settled(page); };
  const nowText = (page) => page.evaluate(() => {
    const el = window.dash.el;
    return (el.shadowRoot ?? el).textContent.replace(/\s+/g, ' ');
  });
  const fromFamily = (page) => page.evaluate(() => window.dash.el.shownEvents.filter((e) => e.calendar === 'calendar.family_example').length);

  {
    const { page } = await open('?sun=up&hidelist=1&now=2026-12-17T07:42:00Z');
    const p = panel(page);
    const loaded = await until(async () => page.evaluate(() => !!window.dash.el.houseLayer && window.dash.el.events.length > 0));
    check('Hidden list: the settings and the events have both arrived', loaded);
    // Hide wins over the lists the house names (I-039)
    const T = await nowText(page);
    check('Hide wins: the hidden scene is not on Now, the other one is', !/Evening glow/.test(T) && /Morning bright/.test(T));
    check('Hide wins: the hidden light is not on Now, the other one is', !/Porch lamp/.test(T) && /Den lamp/.test(T));
    check('Hide wins: no events from the hidden calendar on Now', await fromFamily(page) === 0);
    await page.evaluate(() => window.dash.el.go('calendar')); await settled(page);
    // Chips show only while two or more calendars are shown, so with Family hidden there are none.
    check('Hide wins: no chip for the hidden calendar on Calendar', await p.locator('.cchip', { hasText: 'Family' }).count() === 0 && await p.locator('.cchip').count() === 0);
    await page.evaluate(() => window.dash.el.go('now')); await settled(page);

    await openSettings(page);
    const hs = await p.locator('.setsheet .hidhead').textContent();
    check('Hidden now: the heading counts six', /Hidden now \(6\)/.test(hs), hs);
    check('Hidden now: six rows', await rows(p).count() === 6);
    const lbl = await p.locator('.setsheet .hidrow .hidlbl').allTextContents();
    check('Hidden now: the expected labels, sorted', JSON.stringify(lbl) === JSON.stringify(labels), lbl.join(' | '));
    const subs = await p.locator('.setsheet .hidrow .hidsub').allTextContents();
    check('Hidden now: second lines say what each is', JSON.stringify(subs) === JSON.stringify(['No room', 'fan.hl_*_example', 'No room', 'A whole room', 'Hall', 'Not in Home Assistant now']), subs.join(' | '));
    const noId = (await rows(p).evaluateAll((els) => els.filter((e) => e.dataset.kind !== 'pattern').map((e) => e.textContent.replace(/\s+/g, ' '))));
    check('Hidden now: no row shows an entity id (D22)', noId.every((t) => !ID.test(t)) && !/gone_example/.test(noId.join(' ')), noId.join(' | '));
    check('Hidden now: the pattern shows as written, in code', (await p.locator('.setsheet .hidrow[data-kind=pattern] code').textContent()) === 'fan.hl_*_example');
    check('Hidden now: every row has a checked Hide box', await p.locator('.setsheet .hidrow input:checked').count() === 6);
    // Settings → Calendars still lists the hidden calendar, marked Hidden
    const cal = p.locator('.setsheet .setrow:has(input[aria-label="Label of calendar.family_example"])');
    check('Calendars: the hidden calendar is listed and says Hidden', await cal.count() === 1 && /Hidden/.test(await cal.textContent()));
    const other = p.locator('.setsheet .setrow:has(input[aria-label="Label of calendar.chores_trash_example"])');
    check('Calendars: the shown calendar does not say Hidden', await other.count() === 1 && !/Hidden/.test(await other.textContent()));
    check('Calendars: the hidden calendar is still editable', await cal.locator('input[type=text]').isEnabled());

    // Unchecking is a draft until Save: the row stays, unchecked
    const porch = p.locator('.setsheet .hidrow', { hasText: 'Porch lamp' });
    await porch.locator('input').uncheck(); await settled(page);
    check('Draft: unchecked row stays in the list until Save', await rows(p).count() === 6 && !(await porch.locator('input').isChecked()));
    await p.locator('.setsheet .save-names').click(); await settled(page);
    check('Saved: the row leaves the list and the count drops', await until(async () => await rows(p).count() === 5 && /Hidden now \(5\)/.test(await p.locator('.setsheet .hidhead').textContent())));
    check('Saved: no Porch lamp row left', await p.locator('.setsheet .hidrow', { hasText: 'Porch lamp' }).count() === 0);
    // Unhide the calendar the same way: its events come back with no reload
    await p.locator('.setsheet .hidrow', { hasText: 'Family' }).locator('input').uncheck(); await settled(page);
    await p.locator('.setsheet .save-names').click(); await settled(page);
    check('Saved: the hidden calendar row is gone, Calendars no longer says Hidden', await until(async () => await rows(p).count() === 4
      && !/Hidden/.test(await cal.textContent())));
    await page.keyboard.press('Escape'); await settled(page);
    check('Unhidden calendar: its events are back on Now without a reload', await until(async () => (await fromFamily(page)) > 0));
    const T2 = await nowText(page);
    check('Unhidden light: back on Now without a reload', /Porch lamp/.test(T2) && /Den lamp/.test(T2), 'Porch lamp present');
    await page.evaluate(() => window.dash.el.go('calendar')); await settled(page);
    check('Unhidden calendar: its chip is back on Calendar', await p.locator('.cchip', { hasText: 'Family' }).count() === 1);
    await page.close();
  }
  {
    // Nothing hidden
    const { page } = await open('?sun=up&hidelist=1');
    const p = panel(page);
    await until(async () => page.evaluate(() => !!window.dash.el.houseLayer));
    await page.evaluate(() => window.dash.sysSet('family-dash-settings', {})); await settled(page);
    await openSettings(page);
    check('Empty: "Nothing is hidden." and a count of 0', /Nothing is hidden\./.test(await text(p)) && /Hidden now \(0\)/.test(await p.locator('.setsheet .hidhead').textContent()) && await rows(p).count() === 0);
    await page.close();
  }
  {
    // A hidden entity is also hidden in Find: it joins the list after Save
    const { page } = await open('?sun=up&hidelist=1');
    const p = panel(page);
    await until(async () => page.evaluate(() => !!window.dash.el.houseLayer));
    await openSettings(page);
    await p.locator('.setsheet input[placeholder^="porch"]').fill('den lamp'); await settled(page);
    await p.locator('.setsheet .setrow:has(input[aria-label="Name for light.hl_den_example"])').locator('input[type=checkbox]').check(); await settled(page);
    check('Find: a newly checked item is not on the list before Save', await rows(p).count() === 6);
    await p.locator('.setsheet .save-names').click(); await settled(page);
    check('Find: after Save the item joins the list', await until(async () => await rows(p).count() === 7 && (await p.locator('.setsheet .hidrow .hidlbl').allTextContents()).includes('Den lamp')));
    await page.close();
  }
  {
    // Read-only (the kid-safe tablet in adult mode with no settings adult): the boxes are disabled and there is no Save
    const { page } = await open('?sun=up&hidelist=1&user=tablet&adult=1&setadults=0');
    const p = panel(page);
    await until(async () => page.evaluate(() => !!window.dash.el.houseLayer));
    await openSettings(page);
    check('Read-only: six rows, every Hide box disabled, no Save', await rows(p).count() === 6 && await p.locator('.setsheet .hidrow input:enabled').count() === 0 && await p.locator('.setsheet .save-names').count() === 0);
    await page.close();
  }
  {
    // Phone: nothing overflows the sheet
    const { page } = await open('?sun=up&hidelist=1', { width: 390, height: 844 });
    const p = panel(page);
    await until(async () => page.evaluate(() => !!window.dash.el.houseLayer));
    await openSettings(page);
    const fit = await p.locator('.setsheet').evaluate((s) => {
      const w = s.getBoundingClientRect();
      const out = [...s.querySelectorAll('.hidrow, .hidrow *, .setrow')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > w.right + 1 || r.left < w.left - 1); }).length;
      return { out, scroll: s.scrollWidth - s.clientWidth };
    });
    check('Phone (390): the hidden rows and the calendar rows stay inside the sheet', fit.out === 0 && fit.scroll <= 1, JSON.stringify(fit));
    const tall = await rows(p).evaluateAll((els) => els.every((e) => e.getBoundingClientRect().height >= 44));
    check('Phone (390): rows are 44 px or taller', tall);
    await page.close();
  }
  await people();
}

/** I-045: the second adult of the sample house (Sam) and the front door, hidden in the stored house settings (?hidefam=1). */
async function people() {
  const T = { width: 1097, height: 617 };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  let opened = 0;
  const screen = async (qs, viewport) => {
    const pg = await ctx.newPage();
    pg.__clock = opened++ === 0; // the fake clock belongs to the context
    if (viewport) await pg.setViewportSize(viewport);
    await pg.route(`${base}fixtures/**`, (r) => r.continue({ headers: { ...r.request().headers(), 'x-dash-fixtures': 'sample' } }));
    await pg.goto(base + qs, { waitUntil: 'networkidle' });
    await ready(pg);
    return pg;
  };
  const admin = await screen('?sun=up&hidefam=1');
  const tab = await screen('?sun=up&hidefam=1&user=kiosk&adultms=600000', T);
  const t = panel(tab), a = panel(admin);
  const names = () => t.locator('header.top .person span').allTextContents().then((l) => l.map((x) => x.trim()));
  const go = async (view) => { await tab.evaluate((v) => window.dash.el.go(v), view); await settled(tab); };
  const padText = async () => {
    await go('climate');
    await t.locator('.grown .gbtn').click(); await settled(tab);
    const text = await t.locator('dash-modal').textContent();
    await tab.keyboard.press('Escape'); await settled(tab);
    return text;
  };
  const chips = async () => (await t.locator('.strip').textContent()).replace(/\s+/g, ' ');

  await until(async () => (await names()).length === 1);
  check('Hide a person: not on Now', JSON.stringify(await names()) === '["Robin"]', JSON.stringify(await names()));
  check('Hide the front door: no unlocked chip on Now', !/Front door/.test(await chips()), await chips());
  const pad = await padText();
  check('Hide a person: not on the PIN pad', !/Sam/.test(pad) && /Robin/.test(pad), pad);
  await go('security');
  check('Hide the front door: no card on Security', await t.locator('.card.door').count() === 0 && await t.locator('.card.leaks').count() === 1);

  await a.locator('nav.rail button.gear:visible, button.setlink:visible').first().click(); await settled(admin);
  const hid = a.locator('.setsheet .hidrow');
  const rowsNow = (await hid.locator('.hidlbl').allTextContents()).join('|');
  check('Hidden now: the person and the door', rowsNow === 'Front door|Sam', rowsNow);
  check('Hidden now: a person’s second line says "A person"', (await hid.filter({ hasText: 'Sam' }).locator('.hidsub').textContent()) === 'A person');
  check('Hidden now: says what hiding a person does', /Hiding a person removes them everywhere, also from the PIN pad\./.test(await a.locator('.setsheet .hidpeople').textContent()));
  const samRow = a.locator('.setsheet .personrow', { hasText: 'Sam' });
  check('People: the hidden person is listed and says Hidden', await samRow.count() === 1 && /Hidden/.test(await samRow.textContent()));
  await admin.locator('family-dash-panel .setsheet input[placeholder^="porch"]').fill('sam'); await settled(admin);
  const find = a.locator('.setsheet .setrow:has(input[aria-label="Name for person.sam_example"]) input[type=checkbox]');
  check('Find: the hidden person is checked and can be changed by an admin', await find.isChecked() && await find.isEnabled());

  // A tablet in tablet mode can neither hide nor show people
  await tab.evaluate(() => window.dash.adult(0)); await settled(tab);
  await go('now');
  await t.locator('nav.rail button.gear').click(); await settled(tab);
  const tbox = t.locator('.setsheet .hidrow', { hasText: 'Sam' }).locator('input');
  check('Tablet mode: the person’s Hide box is checked and disabled', await tbox.isChecked() && await tbox.isDisabled());
  check('Tablet mode: says people are hidden for the whole house', /People are hidden for the whole house\. An admin does that from their phone\./.test(await t.locator('.setsheet .hidpeople').textContent()));
  check('Tablet mode: the door’s box can still be changed', await t.locator('.setsheet .hidrow', { hasText: 'Front door' }).locator('input').isEnabled());
  await tab.keyboard.press('Escape'); await settled(tab);
  await t.locator('.adultbar .abtn.lock').click(); await settled(tab);

  // Unhide both and Save: back without a reload, and the old PIN works
  await admin.bringToFront();
  await hid.filter({ hasText: 'Sam' }).locator('input').uncheck(); await settled(admin);
  await hid.filter({ hasText: 'Front door' }).locator('input').uncheck(); await settled(admin);
  await a.locator('.setsheet .save-names').click(); await settled(admin);
  check('Unhidden: the person is back on the tablet without a reload', await until(async () => (await names()).includes('Sam')), JSON.stringify(await names()));
  await go('now');
  check('Unhidden: the unlocked chip is back', /Front door unlocked/.test(await chips()), await chips());
  await go('security');
  check('Unhidden: the door card is back', await t.locator('.card.door').count() === 1);
  await go('now');
  await t.locator('header.top button.person', { hasText: 'Sam' }).click(); await settled(tab);
  await typePad(tab, PIN);
  check('Unhidden: the old PIN still works', /Adult mode · Sam/.test(await t.locator('.adultbar').textContent()));

  // Hidden from the admin's side while signed in: signed out at once
  await admin.evaluate(() => window.dash.sysSet('family-dash-settings', { hide: ['person.sam_example'] }));
  check('Hidden while signed in: adult mode ends', await until(async () => (await tab.evaluate(() => window.dash.el.adultBy)) === null && (await t.locator('.adultbar').count()) === 0));

  // A tablet with its own hide list still doesn't offer the hidden adult
  await tab.evaluate(() => window.dash.el.hass.callWS({ type: 'frontend/set_user_data', key: 'family-dash-settings', value: { hide: ['light.gone_example'] } }));
  await until(async () => tab.evaluate(() => window.dash.el.tabletLayer?.hide?.length === 1));
  await settled(tab);
  const own = await padText();
  check('A tablet with its own hide list still doesn’t offer the hidden adult', !/Sam/.test(own) && /Robin/.test(own), own);
  await go('now');
  check('A tablet with its own hide list: still not on Now', !(await names()).includes('Sam'), JSON.stringify(await names()));

  // No door and no leak sensor: no left column, the cameras fill the width
  await tab.evaluate(() => window.dash.el.hass.callWS({ type: 'frontend/set_user_data', key: 'family-dash-settings', value: {} }));
  await admin.evaluate(() => window.dash.sysSet('family-dash-settings', { hide: ['lock.front_door_example', 'binary_sensor.kitchen_sink_leak_example', 'binary_sensor.bathroom_floor_leak_example'] }));
  await go('security');
  await until(async () => (await t.locator('.sgrid.one').count()) === 1);
  const fill = await t.locator('.sgrid').evaluate((g) => ({ cols: g.querySelectorAll(':scope > .col').length, grid: g.getBoundingClientRect().width, cams: g.querySelector('section[aria-labelledby="cm"]').getBoundingClientRect().width }));
  check('No door, no leaks: one column and the cameras fill the width', fill.cols === 0 && Math.abs(fill.grid - fill.cams) <= 1, JSON.stringify(fill));

  // A house pattern that reaches a person: the tablet's box for it is disabled, as a person's own row is
  await admin.evaluate(() => window.dash.sysSet('family-dash-settings', { hide: ['*.sam_*'] }));
  await tab.evaluate(() => window.dash.adult(0)); await settled(tab);
  await go('now');
  await t.locator('nav.rail button.gear').click(); await settled(tab);
  const pbox = t.locator('.setsheet .hidrow[data-kind=pattern] input');
  check('Tablet mode: a house pattern that matches a person has a checked, disabled Hide box', await pbox.isChecked() && await pbox.isDisabled());
  check('Tablet mode: the pattern row says people are hidden for the whole house', /People are hidden for the whole house\./.test(await t.locator('.setsheet').textContent()));
  await ctx.close();
}
