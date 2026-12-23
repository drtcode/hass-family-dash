// test:ui block 49: House chores in Rooms (v0.31.0): the second bar, the chore line and its tick, Undo, the room sheet's Chores side, snooze, the form,
// Archive's hold, All chores, the report, Manage chores, the Now chip, kid-safe (view only), the socket down, and the integration missing.
// The harness flag ?chores=1 (src/dev/chores-mock.ts) gives about 20 made-up chores; ?chores=offline, empty and 0 are in the harness header.
// v0.31.1 adds: the 30 s poll (quiet is not stale), First due on, several places at once, rows edited in place, export and import.
// v0.36.0 adds (?chores=people, v35; &me=1): an assigned person, "Who did it?", what a signed-in kid may tick, streaks and photos, and the CSV template and import.
// v0.40.0 adds: Manage chores as a narrow table (faces over the selects, names that wrap, Save and Cancel under the row), the Who filter on
// All chores, and photos in the export and the import.
// Run alone: npm run test:ui -- --only 49
import { readFileSync } from 'node:fs';
import { check, settled, open, panel, advance, hold, grownUp, until } from '../helpers.mjs';
export const title = '49. House chores in Rooms: lines, sheet, snooze, form, report, kid-safe, offline, missing';
export const parts = 3; // run side by side; each section says its part
export default async function (part) {
  const T = { width: 1097, height: 617 }, P = { width: 390, height: 844 };
  // The checks name the sample house's rooms (Lounge, Kitchen), so every page reads fixtures.sample/ even in a house run.
  const rooms = (flag, vp = T, more = '') => open(`?sun=up&view=rooms&chores=${flag}${more}`, vp, { fixtures: 'sample' });
  const toastText = (p) => p.locator('.ch-toast span').first().textContent().catch(() => '');
  /** The sheet's title (dash-modal draws it in its own shadow root, so textContent can't see it). */
  const head = (m) => m.evaluate((el) => el.label);
  const gone = async (loc) => (await loc.count()) === 0;
  const press = async (page, loc) => { await loc.click(); await settled(page); };
  /** The panel's own geometry for a locator: width and height of its first match. */
  const size = (loc) => loc.first().evaluate((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  /** Keeps every websocket message the page sends from now on; `sent(p, type)` reads those of one kind, oldest first. */
  const spy = (p) => p.evaluate((el) => { const h = el.hass; const f = h.callWS.bind(h); window.__ws = []; h.callWS = (m) => { window.__ws.push(m); return f(m); }; });
  const sent = (p, type) => p.evaluate((_el, t) => window.__ws.filter((m) => m.type === t), type);
  const ROBIN = 'person.robin_example', SAM = 'person.sam_example';
  /** All chores' Who filter. Someone signed in starts on their own chores, so a check of the whole list picks Everyone. */
  const whoSel = (p) => p.locator('label.ch-sel', { hasText: /^\s*Who/ }).locator('select');
  const everyone = async (page, p) => { await whoSel(p).selectOption('all'); await settled(page); };

  if (part(1)) {
    // The second bar, the chore line, Done with Undo
    const { page } = await rooms(1);
    const p = panel(page);
    check('Rooms: a second bar has All chores and Chore report', (await p.getByRole('tab', { name: /All chores/ }).count()) === 1 && (await p.getByRole('tab', { name: /Chore report/ }).count()) === 1);
    check('Rooms: All chores shows how many are late', /\d+ (late|today)/.test(await p.getByRole('tab', { name: /All chores/ }).textContent()));
    const ticks = p.locator('section.room .ch-line .ch-tick');
    check('Rooms: room cards have a chore line with a tick', (await ticks.count()) > 0);
    const [tw, th] = await size(ticks);
    check('Rooms (1097): the tick is 56 px (D18)', tw === 56 && th === 56, `${tw}x${th}`);
    const rows = await p.locator('section.room').evaluateAll((els) => els.filter((e) => e.querySelector('.ch-line')).map((e) => Math.round(e.getBoundingClientRect().height)));
    check('Rooms: cards that carry a chore line are one height', new Set(rows).size === 1, rows.join(','));
    check('Rooms: a Whole house or Whole floor card shows chores with "Chores only."', (await p.locator('section.ch-only').count()) > 0 && /Chores only/.test(await p.locator('section.ch-only').first().textContent()));
    const card = p.locator('section.room', { hasText: 'Vacuum' });
    check('Rooms: the lounge card names its top chore, due today', /Vacuum/.test(await card.locator('.ch-line').textContent()) && /Due today/.test(await card.locator('.ch-line').textContent()));
    await press(page, card.locator('.ch-tick'));
    await advance(page, 400); // the row fades for 200 ms, then the answer lands
    await until(async () => /Vacuum done\. Next due/.test(await toastText(p)));
    check('Done: the toast says what is next and offers Undo', /Vacuum done\. Next due \w+, \w+ \d+\./.test(await toastText(p)) && (await p.locator('.ch-toast .ch-un').count()) === 1, await toastText(p));
    check('Done: the lounge card no longer offers Vacuum as due', !/Due today/.test(await p.locator('section.room', { has: page.locator('h2:text-is("Lounge")') }).locator('.ch-line').textContent()));
    await press(page, p.locator('.ch-toast .ch-un'));
    await until(async () => (await toastText(p)) === 'Undone.');
    check('Undo: the chore is back on the card', /Vacuum/.test(await p.locator('section.room', { has: page.locator('h2:text-is("Lounge")') }).locator('.ch-line').textContent()));
    await advance(page, 8100);
    check('Toast: it goes by itself after 8 seconds', await gone(p.locator('.ch-toast')));
    await page.close();
  }
  if (part(1)) {
    // Room sheet: switch, rows, snooze prompt, category fallback after an edit, the form
    const { page } = await rooms(1);
    const p = panel(page);
    const m = p.locator('dash-modal');
    await press(page, p.locator('section.room', { hasText: 'Vacuum' }).locator('.ch-open'));
    check('Sheet: it opens on Chores, with a Controls · Chores switch and a count', (await m.getByRole('tab', { name: 'Chores' }).getAttribute('aria-selected')) === 'true' && (await m.getByRole('tab', { name: /^Controls/ }).count()) === 1 && /\d/.test(await m.getByRole('tab', { name: /^Chores/ }).textContent()));
    check('Sheet: + Add and a category bar with All', (await m.getByRole('button', { name: 'Add a chore here' }).count()) === 1 && (await m.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'All' }).count()) === 1);
    check('Sheet: a row has Snooze, Skip and Edit with labels', (await m.locator('.ch-row').first().locator('button[aria-label^="Snooze "], button[aria-label^="Skip "], button[aria-label^="Edit "]').count()) === 3);
    await press(page, m.getByRole('tab', { name: /^Controls/ }));
    check('Sheet: Controls shows the room again, with no chore rows', (await m.locator('.ch-row').count()) === 0 && (await m.getByRole('tab', { name: /^Controls/ }).getAttribute('aria-selected')) === 'true');
    await press(page, m.getByRole('tab', { name: /^Chores/ }));
    // Snooze prompt
    await press(page, m.getByRole('button', { name: 'Snooze Vacuum' }));
    check('Snooze: the prompt names the chore and starts at the chore\'s snooze period', (await head(m)) === 'Snooze Vacuum' && (await m.locator('input[type=number]').inputValue()) === '1');
    check('Snooze: it says when the chore comes back', /Hidden until \w+, \w+ \d+/.test(await m.textContent()));
    await press(page, m.getByRole('button', { name: '3 days' }));
    const until3 = /Hidden until (\w+, \w+ \d+)/.exec(await m.textContent())?.[1];
    await press(page, m.getByRole('button', { name: 'One day more' }));
    check('Snooze: the date moves with the number of days', /Hidden until/.test(await m.textContent()) && !(await m.textContent()).includes(`Hidden until ${until3}`));
    await m.locator('input[type=number]').fill('0'); await settled(page);
    check('Snooze: 0 days is refused in plain words and Snooze is off', /1 to 365/.test(await m.textContent()) && (await m.getByRole('button', { name: 'Snooze', exact: true }).isDisabled()));
    await press(page, m.getByRole('button', { name: '1 day' }));
    await press(page, m.getByRole('button', { name: 'Snooze', exact: true }));
    await until(async () => /snoozed until/.test(await toastText(p)));
    check('Snooze: the toast says "snoozed until" and the sheet is back on the room', /Vacuum snoozed until \w+, \w+ \d+/.test(await toastText(p)) && (await m.getByRole('tab', { name: /^Chores/ }).count()) === 1);
    const dim = m.locator('.ch-row.dim', { hasText: 'Vacuum' });
    check('Snooze: the row is dimmed with its "Snoozed until" badge', (await dim.count()) === 1 && /Snoozed until/.test(await dim.textContent()));
    await press(page, p.locator('.ch-toast .ch-un'));
    await until(async () => (await toastText(p)) === 'Undone.');
    check('Snooze: Undo brings it back', (await m.locator('.ch-row.dim', { hasText: 'Vacuum' }).count()) === 0);
    // The form: validate, save, category fallback
    await press(page, m.getByRole('button', { name: 'Add a chore here' }));
    check('Form: Add opens with this room ticked in the Where list, and First due on empty (optional)', (await head(m)) === 'Add chore' && (await m.locator('.ch-places input:checked').count()) === 1
      && /lounge/i.test(await m.locator('.ch-places input:checked + span').textContent()) && (await m.locator('input[type=date]').inputValue()) === '');
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    check('Form: an empty name is refused in plain words', /Give the chore a name/.test(await m.textContent()));
    await m.locator('input[type=text]').fill('Wipe the skirting');
    await m.locator('input[type=number]').first().fill('0'); await settled(page);
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    check('Form: Every 0 is refused', /Every/.test(await m.locator('.ch-err').textContent()));
    await m.locator('input[type=number]').first().fill('7'); await settled(page);
    check('Form: the hint says when it is first due, and what comes after', /Leave the date empty: first due Fri, Dec 18 \(today \+ every 7 days\)\./.test(await m.textContent()));
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    await until(async () => /Added Wipe the skirting/.test(await toastText(p)));
    check('Form: Save adds it, shows the due day and returns to the room sheet', /Added Wipe the skirting\. Due \w+, \w+ \d+\./.test(await toastText(p)) && (await m.getByRole('tab', { name: /^Chores/ }).count()) === 1 && (await m.locator('.ch-row', { hasText: 'Wipe the skirting' }).count()) === 1);
    // Archive needs a hold
    await press(page, m.getByRole('button', { name: 'Edit Wipe the skirting' }));
    check('Form: Edit has Restart schedule and a hold-to-confirm Archive', (await m.getByRole('button', { name: 'Restart schedule' }).count()) === 1 && (await m.locator('hold-button.ch-arch').count()) === 1);
    await m.locator('hold-button.ch-arch').click(); await settled(page);
    check('Archive: a tap does not archive', (await head(m)) === 'Edit Wipe the skirting');
    await hold(page, m.locator('hold-button.ch-arch'), 1400);
    await until(async () => /archived/.test(await toastText(p)));
    check('Archive: a hold archives it and returns to the room', /Wipe the skirting archived/.test(await toastText(p)) && (await m.locator('.ch-row', { hasText: 'Wipe the skirting' }).count()) === 0);
    // Category fallback: pick Cleaning, move its only chore away, the bar falls back to All
    await press(page, m.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Cleaning' }));
    check('Sheet: a category narrows the rows', (await m.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Cleaning' }).getAttribute('aria-pressed')) === 'true');
    await press(page, m.getByRole('button', { name: 'Edit Vacuum' }));
    await m.locator('select').nth(1).selectOption('house'); await settled(page);
    await press(page, m.getByRole('button', { name: 'Save changes' }));
    await until(async () => /Vacuum saved/.test(await toastText(p)));
    const bar = m.getByRole('group', { name: 'Category' });
    check('Sheet: when the chosen category is gone from the room the bar falls back to All', (await bar.getByRole('button', { name: 'Cleaning' }).count()) === 0 && (await bar.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')) === 'true');
    await page.close();
  }
  if (part(1)) {
    // All chores, Manage chores
    const { page } = await rooms(1);
    const p = panel(page);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    check('All chores: it replaces the room grid, with Overdue first and a count', (await p.locator('section.room').count()) === 0 && /Overdue/.test(await p.locator('section[aria-label="Overdue"] h2').textContent()) && (await p.locator('section[aria-label="Overdue"] .ch-gh .num').count()) === 1);
    check('All chores: a row names its room and opens it', (await p.locator('section[aria-label="Overdue"] .ch-link').count()) > 0);
    const before = await p.locator('.ch-row').count();
    await press(page, p.getByRole('button', { name: 'Include snoozed' }));
    check('All chores: Include snoozed adds a Snoozed group', (await p.locator('section[aria-label="Snoozed"]').count()) === 1 && (await p.locator('.ch-row').count()) > before);
    await press(page, p.getByRole('button', { name: 'Next 30 days' }));
    check('All chores: Next 30 days adds that group', (await p.locator('section[aria-label="Next 30 days"]').count()) === 1);
    await press(page, p.getByRole('button', { name: 'Include snoozed' })); await press(page, p.getByRole('button', { name: 'Next 30 days' }));
    const all = await p.locator('.ch-row').count();
    await press(page, p.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Yard' }));
    check('All chores: a category narrows the list', (await p.locator('.ch-row').count()) < all);
    await press(page, p.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'All' }));
    const roomSel = p.locator('label.ch-sel', { hasText: /^\s*Room/ }).locator('select');
    await roomSel.selectOption({ index: 3 }); await settled(page);
    check('All chores: Room narrows the list', (await p.locator('.ch-row').count()) < all);
    await roomSel.selectOption('any'); await settled(page);
    await press(page, p.locator('.ch-link').first());
    check('All chores: a room name opens that room\'s sheet', (await p.locator('dash-modal .ch-side').count()) === 1);
    await page.keyboard.press('Escape'); await settled(page);
    await press(page, p.getByRole('button', { name: 'Manage chores' }));
    const m = p.locator('dash-modal');
    check('Manage: a table of every chore, categories and settings', (await m.locator('tbody tr').count()) >= 18 && /Categories/.test(await m.textContent()) && /Whole-house chores show in/.test(await m.textContent()));
    check('Manage: the house-area select has a None choice, and the summary switch is there', /None: show a Whole house card/.test(await m.locator('#ch-ha').textContent()) && (await m.getByRole('button', { name: /^(On|Off)$/ }).count()) === 1);
    // The house setting: whole-house chores move onto a room's card, and the Whole house card goes
    await m.locator('#ch-ha').selectOption({ label: 'Lounge' }); await settled(page);
    await page.keyboard.press('Escape'); await settled(page);
    await press(page, p.getByRole('tab').first());
    check('Manage: choosing a room for whole-house chores moves them there and drops the Whole house card', (await p.locator('section.ch-only h2:text-is("Whole house")').count()) === 0 && /smoke alarms|planters|gutters/i.test(await p.locator('section.room', { has: page.locator('h2:text-is("Lounge")') }).textContent() + await p.locator('section.room', { has: page.locator('h2:text-is("Lounge")') }).locator('.ch-line').textContent()));
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await press(page, p.getByRole('button', { name: 'Manage chores' }));
    await press(page, m.getByRole('button', { name: 'Edit Gutters' }));
    check('Manage: Edit opens the form, and Cancel (close) returns to Manage', (await head(m)) === 'Edit Gutters');
    await page.keyboard.press('Escape'); await settled(page);
    check('Manage: closing the form returns to Manage chores', /Categories/.test(await p.locator('dash-modal').textContent()));
    await page.close();
  }
  if (part(1)) {
    // Chore report
    const { page } = await rooms(1, { width: 1097, height: 900 });
    const p = panel(page);
    await press(page, p.getByRole('tab', { name: /Chore report/ }));
    await until(async () => (await p.locator('.ch-tile').count()) === 6);
    check('Report: six tiles', (await p.locator('.ch-tile').count()) === 6);
    check('Report: a room by category grid with a text-and-icon band', (await p.locator('.ch-table').first().locator('tbody tr').count()) > 3 && (await p.locator('.ch-b svg').count()) > 0);
    check('Report: Overdue now, Most snoozed, Recently skipped, Who did it', (await p.locator('.ch-lists section').count()) === 4);
    const rowsBefore = await p.locator('section[aria-labelledby="ch-hist-h"] tbody tr').count();
    check('Report: History shows the newest 12', rowsBefore === 12, `${rowsBefore}`);
    await press(page, p.getByRole('button', { name: 'Show all' }));
    await until(async () => (await p.locator('section[aria-labelledby="ch-hist-h"] tbody tr').count()) > 12);
    check('Report: Show all loads the rest', (await p.locator('section[aria-labelledby="ch-hist-h"] tbody tr').count()) > rowsBefore);
    const dl = page.waitForEvent('download');
    await p.getByRole('button', { name: 'Download CSV' }).click();
    check('Report: Download CSV saves a file in the browser', (await dl).suggestedFilename() === 'chore-history.csv');
    const doneNow = await p.locator('.ch-tile .ch-tv').first().textContent();
    await press(page, p.getByRole('group', { name: 'Period' }).getByRole('button', { name: '30 days' }));
    await until(async () => (await p.getByRole('group', { name: 'Period' }).getByRole('button', { name: '30 days' }).getAttribute('aria-pressed')) === 'true' && (await p.locator('.ch-tile').count()) === 6);
    check('Report: the period changes the numbers', (await p.locator('.ch-tile .ch-tv').first().textContent()) !== doneNow);
    await page.close();
  }
  if (part(1)) {
    // Now: the chip, never red, opens All chores
    const { page } = await open('?sun=up&chores=1', T, { fixtures: 'sample' });
    const p = panel(page);
    const chip = p.locator('.strip .chip', { hasText: 'Chores' });
    check('Now: a Chores chip says how many are overdue and due today', (await chip.count()) === 1 && /\d+ chores? overdue/.test(await chip.textContent()));
    check('Now: the chip is never the red alert tone', !(await chip.evaluate((el) => el.classList.contains('alert'))));
    await press(page, chip);
    check('Now: a tap opens Rooms on All chores', (await p.getByRole('tab', { name: /All chores/ }).getAttribute('aria-selected')) === 'true' && (await p.locator('section[aria-label="Overdue"]').count()) === 1);
    await page.close();
  }
  if (part(1)) {
    // Kid-safe: view only; a grown-up's PIN unlocks it, and the adult's name is sent as `by`
    const { page } = await rooms(1, T, '&user=kiosk');
    const p = panel(page);
    check('Kid-safe: the line still shows the chore, with no tick', (await p.locator('.ch-line .ch-open').count()) > 0 && (await p.locator('.ch-tick').count()) === 0);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    check('Kid-safe: All chores has no tick, no icon buttons, no Manage', (await p.locator('.ch-row').count()) > 0 && (await p.locator('.ch-tick, .ch-ibtn').count()) === 0 && (await p.getByRole('button', { name: 'Manage chores' }).count()) === 0);
    await press(page, p.getByRole('tab').first());
    await press(page, p.locator('section.room', { hasText: 'Vacuum' }).locator('.ch-open'));
    check('Kid-safe: the sheet has no + Add and says it is view only', (await p.locator('dash-modal .ch-add').count()) === 0 && /View only/.test(await p.locator('dash-modal').textContent()));
    await page.keyboard.press('Escape'); await settled(page);
    await grownUp(page);
    check('Kid-safe: after a grown-up unlocks, the ticks are back', (await p.locator('.ch-line .ch-tick').count()) > 0);
    const who = (await p.locator('.adultbar b').textContent()).replace(/^Adult mode · /, '');
    await press(page, p.locator('section.room', { hasText: 'Vacuum' }).locator('.ch-tick'));
    await advance(page, 400);
    await until(async () => /Vacuum done/.test(await toastText(p)));
    await press(page, p.getByRole('tab', { name: /Chore report/ }));
    await until(async () => (await p.locator('.ch-tile').count()) === 6);
    check('Kid-safe: the report names the grown-up who ticked it', !who || (await p.locator('.ch-lists section[aria-label="Who did it"]').textContent()).includes(who), who);
    await page.close();
  }
  if (part(1)) {
    // I-059: a signed-in PIN kid ticks chores done, with Undo, and nothing else
    const { page } = await rooms(1, T, '&user=kiosk&kids=1&kid=1');
    const p = panel(page);
    await until(async () => (await p.locator('.adultbar').count()) === 1);
    check('Kid signed in: the cards have ticks', (await p.locator('.ch-line .ch-tick').count()) > 0);
    await page.evaluate(() => { const h = window.dash.el.hass; const f = h.callWS.bind(h); window.__ws = []; h.callWS = (m) => { window.__ws.push(m); return f(m); }; });
    await press(page, p.locator('section.room', { hasText: 'Vacuum' }).locator('.ch-tick'));
    await advance(page, 400);
    await until(async () => /Vacuum done/.test(await toastText(p)));
    const sentBy = await page.evaluate(() => window.__ws.find((m) => m.type === 'house_chores/act'));
    check('Kid signed in: Done is sent with the kid’s name as `by`', sentBy?.action === 'done' && sentBy?.by === 'Kai', JSON.stringify(sentBy));
    await press(page, p.locator('.ch-toast .ch-un'));
    await until(async () => (await toastText(p)) === 'Undone.');
    check('Kid signed in: Undo works', /Vacuum/.test(await p.locator('section.room', { has: page.locator('h2:text-is("Lounge")') }).locator('.ch-line').textContent()));
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await everyone(page, p); // it starts on Kai, and ?chores=1 assigns nothing
    check('Kid signed in: All chores has ticks and no Snooze, Skip, Edit or Manage', (await p.locator('.ch-row .ch-tick').count()) > 0 && (await p.locator('.ch-row.ro').count()) === 0
      && (await p.locator('.ch-ibtn').count()) === 0 && (await p.getByRole('button', { name: 'Manage chores' }).count()) === 0);
    check('Kid signed in: the words say what a kid may do', /You can tick chores done\. Changing them needs a grown-up’s PIN\./.test(await p.locator('.ch-stale').first().textContent()));
    await press(page, p.getByRole('tab').first());
    await press(page, p.locator('section.room .ch-open').first());
    check('Kid signed in: the sheet has ticks and no + Add or icon buttons', (await p.locator('dash-modal .ch-tick').count()) > 0 && (await p.locator('dash-modal .ch-add, dash-modal .ch-ibtn').count()) === 0);
    const hass = (connected) => p.evaluate((el, c) => { el.__h ??= el.hass; el.hass = { ...el.__h, connected: c }; }, connected);
    await hass(false); await settled(page);
    check('Kid signed in: the ticks are off while the list is stale', await p.locator('dash-modal .ch-tick').evaluateAll((els) => els.length > 0 && els.every((e) => e.disabled)));
    await page.close();
  }
  if (part(1)) {
    // The toast outlives Lock: its Undo goes with the permission for what it takes back
    const { page } = await rooms(1, T, '&user=kiosk&kids=1');
    const p = panel(page);
    await page.evaluate(() => window.dash.adult()); await settled(page);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await everyone(page, p);
    await press(page, p.getByRole('button', { name: /^Skip .+ this time$/ }).first());
    await until(async () => /skipped this time/.test(await toastText(p)));
    check('Grown-up Skip: the toast offers Undo', (await p.locator('.ch-toast .ch-un').count()) === 1, await toastText(p));
    await press(page, p.locator('.adultbar .lock'));
    check('After Lock: the toast has no Undo for a Skip', /skipped this time/.test(await toastText(p)) && (await p.locator('.ch-toast .ch-un').count()) === 0);
    await page.evaluate(() => window.dash.kid()); await settled(page);
    check('A kid signs in: still no Undo for a grown-up’s Skip', (await p.locator('.adultbar').count()) === 1 && (await p.locator('.ch-toast .ch-un').count()) === 0);
    await page.close();
  }
  if (part(1)) {
    // Nobody signed in, with PIN kids: the words say how to tick
    const { page } = await rooms(1, T, '&user=kiosk&kids=1');
    const p = panel(page);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    check('Kid-safe with PIN kids: no tick, and "Enter your PIN to tick chores done."', (await p.locator('.ch-tick').count()) === 0 && /View only\. Enter your PIN to tick chores done\./.test(await p.locator('.ch-stale').first().textContent()));
    await page.close();
  }
  if (part(1)) {
    // The socket drops: rows stay, actions are off, the stale line says so
    const { page } = await rooms('offline');
    const p = panel(page);
    await advance(page, 2500);
    const tick = p.locator('section.room .ch-line .ch-tick').first();
    check('Offline: the chore line is still there, with its tick off', (await p.locator('.ch-line').count()) > 0 && (await tick.isDisabled()));
    await press(page, p.locator('section.room .ch-open').first());
    const m = p.locator('dash-modal');
    check('Offline: the sheet says it can\'t reach Home Assistant and when it last checked', /Can't reach Home Assistant · last checked/.test(await m.locator('.ch-stale').textContent()));
    check('Offline: Add, Snooze, Skip, Edit and the tick are off', await m.locator('.ch-add, .ch-ibtn, .ch-tick').evaluateAll((els) => els.length >= 4 && els.every((e) => e.disabled)));
    check('Offline: no raw state or code shows', !/unavailable|unknown|house_chores|undo_expired/.test(await m.textContent()));
    await page.close();
  }
  if (part(1)) {
    // The integration missing, or no chores: nothing about chores shows
    for (const flag of ['0', null]) {
      const { page } = await open(`?sun=up&view=rooms${flag === null ? '' : '&chores=0'}`, T, { fixtures: 'sample' });
      const p = panel(page);
      const html = await p.evaluate((el) => el.shadowRoot.innerHTML);
      check(`Missing (${flag === null ? 'no flag' : 'chores=0'}): no chore line, bar, chip or sheet side`, !/ch-line|ch-bars|All chores|Chore report/.test(html));
      await page.close();
      const now = await open(`?sun=up${flag === null ? '' : '&chores=0'}`, T, { fixtures: 'sample' });
      check(`Missing (${flag === null ? 'no flag' : 'chores=0'}): no Chores chip on Now`, (await panel(now.page).locator('.strip .chip', { hasText: 'Chores' }).count()) === 0);
      await now.page.close();
    }
    const { page } = await rooms('empty');
    const p = panel(page);
    check('Empty: the integration is there but no card has a chore line', (await p.locator('.ch-line').count()) === 0 && (await p.getByRole('tab', { name: /All chores/ }).count()) === 1);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    check('Empty: All chores says there are none yet', /No chores yet/.test(await p.locator('section.card').first().textContent()));
    await page.close();
  }
  if (part(1)) {
    // Phone: 48 px taps, the icon buttons under the text, nothing sideways; reduced motion rests
    const { page } = await rooms(1, P);
    const p = panel(page);
    const [tw] = await size(p.locator('section.room .ch-line .ch-tick'));
    check('Phone (390): the tick is 48 px (D18)', tw === 48, `${tw}`);
    check('Phone (390): nothing overflows sideways', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await press(page, p.locator('section.room', { hasText: 'Vacuum' }).locator('.ch-open'));
    const m = p.locator('dash-modal');
    const g = await m.locator('.ch-row').first().evaluate((r) => { const a = r.querySelector('.ch-acts').getBoundingClientRect(), t = r.querySelector('.ch-main').getBoundingClientRect(); return { under: a.top >= t.bottom - 1, left: Math.round(a.left - t.left), w: Math.round(a.width / 3) }; });
    check('Phone (390): the icon buttons sit under the text, aligned with it', g.under && Math.abs(g.left) <= 1, JSON.stringify(g));
    check('Phone (390): the icon buttons are 48 px', (await size(m.locator('.ch-ibtn')))[0] === 48);
    await page.keyboard.press('Escape'); await settled(page);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    check('Phone (390): All chores fits the width', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await press(page, p.getByRole('button', { name: 'Manage chores' }));
    check('Phone (390): Manage chores scrolls its table sideways, the fields are 48 px, and the page does not move', await p.locator('dash-modal .ch-scroll').first().evaluate((el) => el.scrollWidth > el.clientWidth)
      && (await size(p.locator('dash-modal .ch-ri')))[1] === 48 && await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.close();
    const rm = await open('?sun=up&view=rooms&chores=1', T, { fixtures: 'sample' });
    await rm.page.emulateMedia({ reducedMotion: 'reduce' });
    await press(rm.page, panel(rm.page).getByRole('tab', { name: /All chores/ }));
    check('Reduced motion: a chore row does not fade', await panel(rm.page).locator('.ch-row').first().evaluate((el) => getComputedStyle(el).transitionDuration.split(',').every((d) => parseFloat(d) === 0)));
    await rm.page.close();
  }
  if (part(1)) {
    // v0.31.1: a quiet list is not a stale one. The integration only pushes when something changes, so the dash asks every 30 s.
    const { page } = await rooms(1);
    const p = panel(page);
    await advance(page, 10 * 60_000);
    const tick = p.locator('section.room', { hasText: 'Vacuum' }).locator('.ch-tick');
    check('Quiet for 10 minutes: the chore line\'s tick is still enabled', await tick.isEnabled());
    await press(page, p.locator('section.room', { hasText: 'Vacuum' }).locator('.ch-open'));
    const m = p.locator('dash-modal');
    check('Quiet for 10 minutes: the sheet\'s tick, Add and icon buttons are enabled, with no stale line', (await m.locator('.ch-stale').count()) === 0
      && await m.locator('.ch-add, .ch-ibtn, .ch-tick').evaluateAll((els) => els.length >= 4 && els.every((e) => !e.disabled)));
    // The socket (hass.connected) drops and comes back: stale at once, then a fresh ask puts it right
    const hass = (connected) => p.evaluate((el, c) => { el.__h ??= el.hass; el.hass = { ...el.__h, connected: c }; }, connected);
    await hass(false); await settled(page);
    check('Socket down: the sheet says it can\'t reach Home Assistant and the buttons are off', /Can't reach Home Assistant/.test(await m.locator('.ch-stale').textContent())
      && await m.locator('.ch-add, .ch-ibtn, .ch-tick').evaluateAll((els) => els.every((e) => e.disabled)));
    await hass(true); await advance(page, 300); await settled(page);
    check('Socket back: it asks at once, and the buttons and the stale line are right again', (await m.locator('.ch-stale').count()) === 0
      && await m.locator('.ch-add, .ch-ibtn, .ch-tick').evaluateAll((els) => els.every((e) => !e.disabled)));
    await page.close();
    const off = await rooms('offline');
    const q = panel(off.page);
    await advance(off.page, 10 * 60_000);
    await press(off.page, q.locator('section.room .ch-open').first());
    const om = q.locator('dash-modal');
    check('Offline for 10 minutes: the buttons are off and the line says when it last got an answer', /Can't reach Home Assistant · last checked \d+ min ago/.test(await om.locator('.ch-stale').textContent())
      && await om.locator('.ch-add, .ch-ibtn, .ch-tick').evaluateAll((els) => els.length >= 4 && els.every((e) => e.disabled)));
    await off.page.close();
  }
  if (part(2)) {
    // v0.31.1: Add chore: First due on, and one chore for each ticked place
    const { page } = await rooms(1);
    const p = panel(page);
    const m = p.locator('dash-modal');
    const toAdd = async () => { await press(page, p.getByRole('tab', { name: /All chores/ })); await press(page, p.getByRole('button', { name: 'Manage chores' })); await press(page, m.getByRole('button', { name: 'Add chore' })); };
    const pick = (name) => m.locator('.ch-places label', { hasText: name }).locator('input');
    await toAdd();
    const list = await m.locator('.ch-places label').allTextContents();
    check('Add: Where is a list of tick boxes: Whole house, floors, rooms (with the floors marked)', list[0] === 'Whole house' && list.some((t) => /Ground floor · whole floor/.test(t)) && list.some((t) => t.trim() === 'Kitchen'));
    check('Add: from Manage, Whole house is ticked and First due on is empty', (await m.locator('.ch-places input:checked').count()) === 1 && (await pick('Whole house').isChecked()) && (await m.locator('input[type=date]').inputValue()) === '');
    await m.locator('input[type=text]').fill('Sample sweep');
    await pick('Whole house').uncheck(); await settled(page);
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    check('Add: with no place ticked it says so in plain words', /Tick at least one place/.test(await m.locator('.ch-err').textContent()));
    await m.locator('input[type=date]').fill('2040-01-01'); await pick('Kitchen').check(); await settled(page);
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    check('Add: a day more than 10 years away is refused in plain words', /within 10 years/.test(await m.locator('.ch-err').textContent()));
    await m.locator('input[type=date]').fill('2026-12-08');
    await pick('Lounge').check(); await pick('Study').check(); await settled(page);
    check('Add: the button says how many places, and the hint says the first due day is 3 days ago', (await m.getByRole('button', { name: 'Add to 3 places' }).count()) === 1 && /First due Tue, Dec 8 \(3 days ago\)\./.test(await m.textContent()));
    // The second save fails: stop, say where, keep the form open with the place already made unticked
    await p.evaluate((el) => { const h = el.hass; let n = 0; el.__ok = h; el.hass = { ...h, callWS: (msg) => (msg.type === 'house_chores/chore/save' && ++n === 2 ? Promise.reject(new Error('Connection lost')) : h.callWS(msg)) }; });
    await press(page, m.getByRole('button', { name: 'Add to 3 places' }));
    await until(async () => (await m.locator('.ch-err').count()) === 1);
    const err = await m.locator('.ch-err').textContent();
    check('Add: when one fails it stops, names the place and says how many were done', /^1 place done\. Couldn't add it to \w+: /.test(err) && !/Connection lost/.test(err), err);
    check('Add: the form stays open, the place made is unticked and the other two stay ticked', (await head(m)) === 'Add chore' && (await m.locator('.ch-places input:checked').count()) === 2 && (await m.getByRole('button', { name: 'Add to 2 places' }).count()) === 1);
    await p.evaluate((el) => { el.hass = el.__ok; });
    await press(page, m.getByRole('button', { name: 'Add to 2 places' }));
    await until(async () => /added to 2 places/.test(await toastText(p)));
    check('Add: the rest go in and the toast says how many places', (await toastText(p)) === 'Sample sweep added to 2 places.');
    const made = m.locator('tr', { has: page.locator('textarea[aria-label="Name of Sample sweep"]') });
    check('Add: three independent chores now exist, each overdue since the day picked', (await made.count()) === 3 && (await made.locator('input[type=date]').evaluateAll((els) => els.map((e) => e.value))).every((t) => t === '2026-12-08'));
    await page.close();
  }
  if (part(2)) {
    // v0.31.1: Manage chores: every cell is a field; a changed row has Save and Cancel; the error shows under the row
    const { page } = await rooms(1);
    const p = panel(page);
    const m = p.locator('dash-modal');
    await press(page, p.getByRole('tab', { name: /All chores/ })); await press(page, p.getByRole('button', { name: 'Manage chores' }));
    const nm = m.locator('textarea[aria-label="Name of Gutters"]');
    check('Manage: the name, room, category, who, every, show early and Next due cells are fields (no Snooze column), and nothing offers Save yet', (await nm.count()) === 1 && (await m.locator('tr:has(textarea[aria-label="Name of Gutters"]) select, tr:has(textarea[aria-label="Name of Gutters"]) input[type=number]').count()) === 5 && (await m.locator('input[aria-label="Next due, Gutters"]').count()) === 1 && (await m.locator('th', { hasText: 'Snooze' }).count()) === 0 && (await m.locator('button[aria-label^="Save "]').count()) === 0);
    const [, ih] = await size(nm);
    check('Manage (1097): the fields are 56 px tall (D18)', ih === 56, `${ih}`);
    await nm.fill('Gutters and downspouts'); await settled(page);
    check('Manage: only the changed row gets Save and Cancel, and Edit stays', (await m.locator('button[aria-label^="Save "]').count()) === 1 && (await m.locator('button[aria-label^="Cancel changes"]').count()) === 1 && (await m.getByRole('button', { name: 'Edit Gutters' }).count()) === 1);
    await nm.focus(); await page.keyboard.press('Tab');
    check('Manage: Tab goes across the row to the next field', /^Room of /.test(await p.evaluate((el) => el.shadowRoot.activeElement?.getAttribute('aria-label') ?? '')));
    await press(page, m.getByRole('button', { name: 'Cancel changes to Gutters' }));
    check('Manage: Cancel puts the cells back and takes Save away', (await nm.inputValue()) === 'Gutters' && (await m.locator('button[aria-label^="Save "]').count()) === 0);
    await m.locator('input[aria-label="Every (days), Gutters"]').fill('0'); await settled(page);
    await press(page, m.getByRole('button', { name: 'Save Gutters' }));
    check('Manage: a bad cell shows its plain-words error under the row, and nothing is written', /Every/.test(await m.locator('.ch-rowerr .ch-err').textContent()) && (await m.locator('button[aria-label="Save Gutters"]').count()) === 1);
    await m.locator('input[aria-label="Every (days), Gutters"]').fill('120');
    await m.locator('select[aria-label="Category of Gutters"]').selectOption({ label: 'Cleaning' });
    check('Manage: typing clears the error', (await m.locator('.ch-rowerr').count()) === 0);
    await press(page, m.getByRole('button', { name: 'Save Gutters' }));
    await until(async () => /Gutters saved/.test(await toastText(p)));
    check('Manage: Save writes just that row and the cells show the saved values', (await m.locator('button[aria-label^="Save "]').count()) === 0 && (await m.locator('input[aria-label="Every (days), Gutters"]').inputValue()) === '120'
      && (await m.locator('select[aria-label="Category of Gutters"]').evaluate((s) => s.selectedOptions[0].textContent)) === 'Cleaning');
    // Next due is a date field: an override of the open occurrence's due day
    const nd = m.locator('input[aria-label="Next due, Gutters"]');
    check('Manage: Next due shows the open due day as a date', /^\d{4}-\d{2}-\d{2}$/.test(await nd.inputValue()));
    await nd.fill(''); await settled(page);
    await press(page, m.getByRole('button', { name: 'Save Gutters' }));
    check('Manage: an empty Next due is refused in plain words', /Pick the day it is next due/.test(await m.locator('.ch-rowerr .ch-err').textContent()));
    await nd.fill('2026-12-01'); await settled(page);
    check('Manage: moving the day alone makes the row savable', (await m.locator('button[aria-label="Save Gutters"]').count()) === 1);
    await press(page, m.getByRole('button', { name: 'Save Gutters' }));
    await until(async () => /Gutters saved\. Next due Tue, Dec 1\./.test(await toastText(p)));
    check('Manage: Save moves the due day and the row shows it', (await nd.inputValue()) === '2026-12-01' && (await m.locator('button[aria-label^="Save "]').count()) === 0, await toastText(p));
    await page.close();
  }
  if (part(3)) {
    // v0.31.1: Export and import (client side; the file is untrusted)
    const { page } = await rooms(1);
    const p = panel(page);
    const m = p.locator('dash-modal');
    await press(page, p.getByRole('tab', { name: /All chores/ })); await press(page, p.getByRole('button', { name: 'Manage chores' }));
    const dl = page.waitForEvent('download');
    await m.getByRole('button', { name: 'Import / Export' }).click();
    await m.getByRole('button', { name: 'Export', exact: true }).click();
    const d = await dl;
    const out = JSON.parse(readFileSync(await d.path(), 'utf8'));
    check('Export: the file is house-chores-<today>.json', d.suggestedFilename() === 'house-chores-2026-12-11.json');
    check('Export: format, categories, every chore with its place by id and by name, and no history', out.format === 'house-chores' && out.version === 1 && out.categories.length === 3 && out.chores.length >= 18
      && out.chores.every((c) => c.name && c.category && typeof c.where_name === 'string' && 'next_due' in c) && !('history' in out) && out.chores.some((c) => c.where_kind === 'area' && c.where_id && c.where_name));
    const send = async (text) => { await m.locator('input[type=file]').setInputFiles({ name: 'chores.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await settled(page); await until(async () => (await m.locator('.ch-imp').count()) === 1); };
    const row = (o) => ({ name: 'Sample duster', description: '', category: 'Cleaning', where_kind: 'area', where_name: 'Kitchen', where_id: 'gone_example', reset_days: 14, show_before_days: 0, snooze_days: 0, fixed_schedule: false, next_due: '2026-12-01', ...o });
    await send('not json at all');
    check('Import: a file that is not JSON is refused in plain words', /not a chores file/.test(await m.locator('.ch-imp').textContent()) && (await m.getByRole('button', { name: /^Import \d/ }).count()) === 0);
    await press(page, m.locator('.ch-imp').getByRole('button', { name: 'Close' }));
    await send(' '.repeat(201 * 1024));
    check('Import: a CSV over 200 KB is refused', /too big/.test(await m.locator('.ch-imp').textContent()));
    await press(page, m.locator('.ch-imp').getByRole('button', { name: 'Close' }));
    const file = { format: 'house-chores', version: 1, categories: [{ name: 'Sample pets', icon: 'paw' }], chores: [
      row({}), row({ name: 'Vacuum', where_id: 'lounge', where_name: 'Lounge' }), row({ name: 'Garage sweep', where_id: 'x', where_name: 'Garage' }), row({ name: 'Zero days', reset_days: 0 }),
      row({ name: '<b>Bold</b> test', where_id: 'study', where_name: 'Study' }), row({ name: 'Pet bowl', category: 'Sample pets', where_id: 'x', where_name: 'hallway' })] };
    await send(JSON.stringify(file));
    check('Import: the preview says what would happen before anything is written', (await m.locator('.ch-imp p').first().textContent()) === "6 chores: 3 new, 1 already there, 1 need a place, 1 can't be read" && /Row 4: /.test(await m.locator('.ch-imp li').textContent()));
    check('Import: nothing is written yet', (await m.locator('textarea[aria-label="Name of Sample duster"]').count()) === 0);
    await press(page, m.getByRole('button', { name: 'Import 3 chores' }));
    await until(async () => /^Added 3 chores\./.test(await m.locator('.ch-imp p').first().textContent()));
    check('Import: it adds them and says what was left out', /Left out: 1 already there, 1 need a place, 1 can't be read\./.test(await m.locator('.ch-imp p').first().textContent()));
    check('Import: the new chores and category are there; next_due became the first due day', (await m.locator('textarea[aria-label="Name of Sample duster"]').count()) === 1
      && (await m.locator('tr', { has: page.locator('textarea[aria-label="Name of Sample duster"]') }).locator('input[type=date]').inputValue()) === '2026-12-01' && (await m.locator('textarea[aria-label="Name of <b>Bold</b> test"]').count()) === 1
      && (await m.locator('textarea[aria-label="Name of Pet bowl"]').count()) === 1 && /Sample pets/.test(await m.locator('select[aria-label="Category of Pet bowl"]').textContent()));
    check('Import: a name with markup stays text', (await m.locator('tbody b, tbody img').count()) === 0 && (await m.locator('textarea[aria-label="Name of <b>Bold</b> test"]').inputValue()) === '<b>Bold</b> test');
    check('Import: running it again finds everything already there', await (async () => { await press(page, m.locator('.ch-imp').getByRole('button', { name: 'Close' })); await send(JSON.stringify(file)); return /^6 chores: 0 new, 4 already there/.test(await m.locator('.ch-imp p').first().textContent()); })());
    await page.close();
  }
  if (part(2)) {
    // v0.36.0: an assigned person: names on the card and the rows, Who in the form and in Manage chores
    const { page } = await rooms('people', T, '&kids=1');
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    const lounge = p.locator('section.room', { has: page.locator('h2:text-is("Lounge")') });
    check('People: a card\u2019s chore line names the person after the badge', (await lounge.locator('.ch-pn').textContent()) === 'Kai');
    const heights = await p.locator('section.room').evaluateAll((els) => els.filter((e) => e.querySelector('.ch-line')).map((e) => Math.round(e.getBoundingClientRect().height)));
    check('People: cards with a name keep one height', new Set(heights).size === 1, heights.join(','));
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    const rowOf = (name) => p.locator('.ch-row', { has: page.locator(`.ch-t b:text-is("${name}")`) });
    check('People: a row starts its second line with the name; a chore for anyone shows nothing extra', /^Robin · /.test((await rowOf('Fridge clean-out').locator('.ch-meta').textContent()).trim())
      && /^Cleaning|^Maintenance|^Yard/.test((await rowOf('Test smoke alarms').locator('.ch-meta').textContent()).trim()));
    await spy(p);
    await press(page, p.getByRole('button', { name: 'Manage chores' }));
    await press(page, m.getByRole('button', { name: 'Add chore' }));
    const who = m.locator('label.fld', { hasText: /^\s*Who(?!le)/ }).locator('select');
    check('People: the Add form has Who: Anyone, then the people', (await who.locator('option').allTextContents()).join('|') === 'Anyone|Robin|Sam|Kai|Noor' && (await who.inputValue()) === '');
    await m.locator('input[type=text]').fill('Sample shoes');
    await who.selectOption({ label: 'Noor' });
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    await until(async () => (await sent(p, 'house_chores/chore/save')).length === 1);
    check('People: the new chore is saved with its person', (await sent(p, 'house_chores/chore/save'))[0].person === 'name:noor');
    await until(async () => (await m.locator('thead').count()) === 1);
    const heads = (await m.locator('thead th').allTextContents()).map((t) => t.trim());
    check('People: Manage chores has a Who column after Category', heads.indexOf('Who') === heads.indexOf('Category') + 1, JSON.stringify(heads));
    const cell = m.locator('select[aria-label="Who does Gutters"]');
    /** Every Edit, Save and Cancel inside the table's box, so nobody has to scroll sideways for them. */
    const inView = () => m.locator('.ch-scroll').first().evaluate((el) => {
      const right = el.getBoundingClientRect().right;
      const cut = [...el.querySelectorAll('.ch-rowsave button, button[aria-label^="Edit "]')].filter((b) => b.getBoundingClientRect().right > right + 0.5).length;
      return { cut, scroll: el.scrollWidth - el.clientWidth };
    });
    const clean = await inView();
    check('People (1097): with the Who column, Edit is in view', clean.cut === 0 && clean.scroll <= 0, JSON.stringify(clean));
    await cell.selectOption({ label: 'Sam' }); await settled(page);
    const changed = await inView();
    check('People (1097): after a change, Edit, Save and Cancel are in view', changed.cut === 0 && changed.scroll <= 0 && (await m.getByRole('button', { name: 'Save Gutters' }).count()) === 1, JSON.stringify(changed));
    await press(page, m.getByRole('button', { name: 'Save Gutters' }));
    await until(async () => (await sent(p, 'house_chores/chore/save')).length === 2);
    check('People: the Who cell is saved in place', (await sent(p, 'house_chores/chore/save'))[1].person === SAM && (await cell.inputValue()) === SAM);
    // The message is kept when it is sent; wait for the answer too (the row drops its Save), or Edit opens on the chore as it was.
    await until(async () => (await m.getByRole('button', { name: 'Save Gutters' }).count()) === 0);
    await press(page, m.getByRole('button', { name: 'Edit Gutters' }));
    check('People: Edit shows the stored person', (await who.inputValue()) === SAM);
    await who.selectOption({ label: 'Anyone' });
    await press(page, m.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await sent(p, 'house_chores/chore/save')).length === 3);
    check('People: Anyone clears it', (await sent(p, 'house_chores/chore/save'))[2].person === null);
    await page.close();
  }
  if (part(2)) {
    // v0.36.0: "Who did it?" for someone else's chore; the report names the person
    const { page } = await rooms('people', T, '&kids=1');
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await spy(p);
    const ask = (name) => press(page, p.getByRole('button', { name: `Mark ${name} done` }));
    await ask('Fridge clean-out');
    check('Who did it: a tick on someone\u2019s chore asks, the assigned person first, Someone else last', (await head(m)) === 'Who did it?'
      && (await m.locator('.ch-wholist button').allTextContents()).map((t) => t.trim().replace(/^[A-Z](?=[A-Z])/, '')).join('|') === 'Robin|Sam|Kai|Noor|Someone else');
    check('Who did it: the buttons are 56 px on the tablet, and there is no tick in the sheet', (await size(m.locator('.ch-wholist button')))[1] === 56);
    await page.keyboard.press('Escape'); await settled(page);
    check('Who did it: closing it sends nothing', (await sent(p, 'house_chores/act')).length === 0 && (await p.locator('dash-modal').count()) === 0);
    await ask('Fridge clean-out');
    await press(page, m.locator('.ch-wholist button', { hasText: 'Sam' }));
    await until(async () => /Fridge clean-out done/.test(await toastText(p)));
    const first = (await sent(p, 'house_chores/act'))[0];
    check('Who did it: the picked person is credited and named', first.person === SAM && first.by === 'Sam', JSON.stringify(first));
    await ask('Dishwasher filter');
    check('Who did it: it asks every time', (await head(m)) === 'Who did it?');
    await press(page, m.getByRole('button', { name: 'Someone else' }));
    await until(async () => /Dishwasher filter done/.test(await toastText(p)));
    const second = (await sent(p, 'house_chores/act'))[1];
    check('Who did it: Someone else credits nobody', second.by === 'Someone else' && !('person' in second), JSON.stringify(second));
    await ask('Wipe the doormat');
    const up = (connected) => p.evaluate((el, c) => { el.__h ??= el.hass; el.hass = { ...el.__h, connected: c }; }, connected);
    await up(false); await settled(page);
    check('Who did it: the buttons are off while the list is stale', await m.locator('.ch-wholist button').evaluateAll((els) => els.length === 5 && els.every((e) => e.disabled)));
    await up(true); await settled(page);
    await page.keyboard.press('Escape'); await settled(page);
    await press(page, p.getByRole('tab', { name: /Chore report/ }));
    await until(async () => (await p.locator('.ch-tile').count()) === 6);
    check('People: Overdue now names the person after the room', /Robin/.test(await p.locator('section[aria-label="Overdue now"] .ch-li', { hasText: 'Toilet' }).textContent()));
    await page.close();
  }
  if (part(2)) {
    // v0.36.0: ?me=1, my own chore does not ask; a hidden person's chore keeps them
    const { page } = await rooms('people', T, '&me=1');
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await everyone(page, p);
    await spy(p);
    await press(page, p.getByRole('button', { name: 'Mark Fridge clean-out done' }));
    await until(async () => /Fridge clean-out done/.test(await toastText(p)));
    await press(page, p.getByRole('button', { name: 'Mark Test smoke alarms done' }));
    await until(async () => /smoke alarms done/.test(await toastText(p)));
    const acts = await sent(p, 'house_chores/act');
    check('Me: my own chore and one for anyone are credited to me without a question', acts.length === 2 && acts.every((a) => a.person === ROBIN && a.by === 'Robin') && (await p.locator('dash-modal').count()) === 0, JSON.stringify(acts));
    await page.evaluate(() => window.dash.sysSet('family-dash-settings', { hide: ['person.sam_example'] })); await settled(page);
    const meta = p.locator('.ch-row', { has: page.locator('.ch-t b:text-is("Range hood filter")') });
    await press(page, p.getByRole('button', { name: 'Next 30 days' }));
    await until(async () => /Someone not on the dashboard/.test(await meta.locator('.ch-meta').textContent()));
    check('People: someone hidden leaves their chore saying so, never a key', /^Someone not on the dashboard · /.test((await meta.locator('.ch-meta').textContent()).trim()) && !/person\./.test(await p.textContent()));
    await press(page, meta.getByRole('button', { name: 'Edit Range hood filter' }));
    const who = m.locator('label.fld', { hasText: /^\s*Who(?!le)/ }).locator('select');
    check('People: the form keeps them in that one select', (await who.inputValue()) === SAM && /Someone not on the dashboard/.test(await who.textContent()));
    await m.locator('textarea').fill('Soak it'); await settled(page);
    await press(page, m.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await sent(p, 'house_chores/chore/save')).length === 1);
    check('People: saving something else keeps the person', (await sent(p, 'house_chores/chore/save'))[0].person === SAM);
    await page.close();
  }
  if (part(2)) {
    // v0.36.0: a signed-in PIN kid ticks their own chores and the ones for anyone
    const { page } = await rooms('people', T, '&user=kiosk&kids=1&kid=1');
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.adultbar').count()) === 1 && (await p.locator('.ch-pn').count()) > 0);
    const card = (room) => p.locator('section.room', { has: page.locator(`h2:text-is("${room}")`) }).locator('.ch-line');
    check('Kid: their own chore on a card has a tick, someone else\u2019s has an empty place', (await card('Lounge').locator('.ch-tick').count()) === 1
      && (await card('Kitchen').locator('.ch-tick').count()) === 0 && (await card('Kitchen').locator('.ch-notick').count()) === 1);
    await press(page, card('Kitchen').locator('.ch-open'));
    check('Kid: the sheet ticks only what is theirs or anyone\u2019s', (await m.getByRole('button', { name: 'Mark Dishwasher filter done' }).count()) === 0 && (await m.getByRole('button', { name: 'Mark Fridge clean-out done' }).count()) === 0
      && (await m.getByRole('button', { name: 'Mark Range hood filter done' }).count()) === 0 && (await m.locator('.ch-notick').count()) > 0);
    await page.keyboard.press('Escape'); await settled(page);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await everyone(page, p);
    check('Kid: the words say which chores are theirs', /You can tick your own chores and the ones for anyone\. Changing them needs a grown-up’s PIN\./.test(await p.locator('.ch-stale').first().textContent()));
    const lefts = await p.locator('.ch-row .ch-main').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().left)))]);
    check('Kid: the words stay in line with or without a tick', lefts.length === 1 && (await p.locator('.ch-row .ch-notick').count()) > 0, lefts.join(','));
    check('Kid: All chores ticks Kai\u2019s and anyone\u2019s, not Robin\u2019s or Sam\u2019s', (await p.getByRole('button', { name: 'Mark Wipe the doormat done' }).count()) === 1
      && (await p.getByRole('button', { name: 'Mark Test smoke alarms done' }).count()) === 1 && (await p.getByRole('button', { name: /^Mark (Toilet|Dishwasher filter) done$/ }).count()) === 0);
    await spy(p);
    await press(page, p.getByRole('button', { name: 'Mark Vacuum done' }));
    await until(async () => /Vacuum done/.test(await toastText(p)));
    const done = (await sent(p, 'house_chores/act'))[0];
    check('Kid: their Done credits them, with no question', done.person === 'name:kai' && done.by === 'Kai' && (await p.locator('dash-modal').count()) === 0 && (await p.locator('.ch-toast .ch-un').count()) === 1, JSON.stringify(done));
    await press(page, p.locator('.adultbar .lock'));
    await page.evaluate(() => window.dash.kid(1)); await settled(page);
    check('Kid: after Lock another kid can\u2019t undo it', (await p.locator('.adultbar').count()) === 1 && /Vacuum done/.test(await toastText(p)) && (await p.locator('.ch-toast .ch-un').count()) === 0);
    await press(page, p.locator('.adultbar .lock'));
    await page.evaluate(() => window.dash.adult(1)); await settled(page); // Sam: Toilet is Robin's
    await everyone(page, p);
    await press(page, p.getByRole('button', { name: 'Mark Toilet done' }));
    check('Kid-safe: a grown-up is asked too', (await head(m)) === 'Who did it?');
    await p.evaluate((el) => el.lock()); await settled(page);
    check('Kid-safe: Lock closes the question and sends nothing', (await p.locator('dash-modal').count()) === 0 && (await sent(p, 'house_chores/act')).length === 1);
    await page.close();
  }
  if (part(2)) {
    // v0.36.0 dash on the integration from before it: nothing about people, and Done still works
    const { page } = await rooms('v35', T, '&kids=1');
    const p = panel(page);
    const m = p.locator('dash-modal');
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await spy(p);
    await press(page, p.getByRole('button', { name: 'Mark Fridge clean-out done' }));
    await until(async () => /Fridge clean-out done/.test(await toastText(p)));
    check('Old integration: Done works, asks nothing and sends no person', !('person' in (await sent(p, 'house_chores/act'))[0]) && (await p.locator('dash-modal').count()) === 0 && (await p.locator('.ch-pn').count()) === 0);
    await press(page, p.getByRole('button', { name: 'Manage chores' }));
    check('Old integration: no Who column', !(await m.locator('thead th').allTextContents()).includes('Who'));
    check('Old integration: one export button, with no photos to offer', (await m.getByRole('button', { name: 'Export', exact: true, includeHidden: true }).count()) === 1 && (await m.getByRole('button', { name: 'Export with photos', includeHidden: true }).count()) === 0);
    await press(page, m.getByRole('button', { name: 'Add chore' }));
    check('Old integration: no Who field', (await m.locator('label.fld', { hasText: /^\s*Who(?!le)/ }).count()) === 0);
    await m.locator('input[type=text]').fill('Sample wipe');
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    await until(async () => /Added Sample wipe/.test(await toastText(p)));
    check('Old integration: the save sends no person', !('person' in (await sent(p, 'house_chores/chore/save'))[0]));
    await page.close();
  }
  if (part(2)) {
    // v0.36.0: streaks on All chores and the report, never on Now
    const { page } = await rooms('people', { width: 1097, height: 900 }, '&me=1&kids=1');
    const p = panel(page);
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    const lines = async () => (await p.locator('.ch-streaks li').allTextContents()).map((t) => t.trim()).join('|');
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await everyone(page, p);
    check('Streaks: one line per person on All chores', (await lines()) === 'Robin · 5 on time in a row|Sam · none in a row yet|Kai · 12 on time in a row|Noor · none in a row yet'
      || (await lines()) === 'Robin · 5 on time in a row|Sam · none in a row yet|Kai · 12 on time in a row', await lines());
    await press(page, p.getByRole('button', { name: 'Mark Fridge clean-out done' }));
    await until(async () => /Robin · 6 /.test(await lines()));
    check('Streaks: a tick on time raises my line by one', /Robin · 6 on time in a row/.test(await lines()), await lines());
    await press(page, p.locator('.ch-toast .ch-un'));
    await until(async () => /Robin · 5 /.test(await lines()));
    check('Streaks: Undo lowers it again', /Robin · 5 on time in a row/.test(await lines()));
    await press(page, p.getByRole('button', { name: 'Mark Toilet done' }));
    await until(async () => /Robin · none/.test(await lines()));
    check('Streaks: ticking an overdue one sets it to none', /Robin · none in a row yet/.test(await lines()), await lines());
    await press(page, p.getByRole('button', { name: 'Mark Vacuum done' }));
    await press(page, p.locator('dash-modal .ch-wholist button', { hasText: 'Kai' }));
    await until(async () => /Kai · 13/.test(await lines()));
    check('Streaks: crediting Kai raises Kai\u2019s line, not mine', /Robin · none in a row yet/.test(await lines()) && /Kai · 13 on time in a row/.test(await lines()), await lines());
    await press(page, p.getByRole('tab', { name: /Chore report/ }));
    await until(async () => (await p.locator('.ch-tile').count()) === 6);
    const card = p.locator('section[aria-label="On time in a row"]');
    check('Streaks: the report has the same list, and says it is not only this period', /Kai13 on time in a row/.test((await card.textContent()).replace(/\s*\n\s*/g, '')) && /Now, not only this period\./.test(await card.textContent()));
    await press(page, p.getByRole('tab').first());
    await page.close();
    const now = await open('?sun=up&chores=people', T, { fixtures: 'sample' });
    check('Streaks: Now shows none', !/in a row/.test(await panel(now.page).textContent()));
    await now.page.close();
    for (const flag of ['1', 'v35']) {
      const old = await rooms(flag);
      await press(old.page, panel(old.page).getByRole('tab', { name: /All chores/ }));
      check(`Streaks (chores=${flag}): no streak lines`, (await panel(old.page).locator('.ch-streaks').count()) === 0);
      await old.page.close();
    }
  }
  if (part(2)) {
    // v0.36.0: photos: add in the form, open from the row, change, remove; what is sent has no metadata and is small
    const { page } = await rooms('people', T);
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await spy(p);
    const rowOf = (name) => p.locator('.ch-row', { has: page.locator(`.ch-t b:text-is("${name}")`) });
    const see = (name) => p.getByRole('button', { name: `See how ${name} should look` });
    check('Photo: a row with a photo has the button first, at 56 px; a row without has none', (await rowOf('Toilet').locator('.ch-acts button').first().getAttribute('aria-label')) === 'See how Toilet should look'
      && (await size(see('Toilet')))[0] === 56 && (await rowOf('Vacuum').locator('.ch-photo').count()) === 0);
    await press(page, see('Toilet'));
    await until(async () => (await m.locator('img.ch-pic').count()) === 1);
    check('Photo: the sheet shows the picture and the description', (await head(m)) === 'How Toilet should look' && /^data:image\/jpeg;base64,\/9j\//.test(await m.locator('img.ch-pic').getAttribute('src')) && /Clean toilet inside and out/.test(await m.textContent()));
    check('Photo: the picture is at most 60 % of the screen', (await size(m.locator('img.ch-pic')))[1] <= 617 * 0.6 + 1);
    await page.keyboard.press('Escape'); await settled(page);
    // A JPEG with a made-up EXIF block, 3000 x 2000, drawn here
    const big = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const g = c.getContext('2d'); g.fillStyle = '#888'; g.fillRect(0, 0, 3000, 2000); g.fillStyle = '#222'; g.fillRect(400, 300, 900, 700); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; }), 'base64');
    const note = Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\0made-up', 'latin1');
    const exif = Buffer.concat([big.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, note.length + 2]), note, big.subarray(2)]);
    const pick = (buffer, name = 'picture.jpg') => m.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/jpeg', buffer });
    await press(page, p.getByRole('button', { name: 'Edit Vacuum' }));
    check('Photo: the form offers Add photo, and takes JPEG, PNG and WebP with no capture', (await m.locator('input[type=file]').getAttribute('accept')) === 'image/jpeg,image/png,image/webp' && (await m.locator('input[type=file]').getAttribute('capture')) === null && /Add photo/.test(await m.locator('.ch-photof').textContent()));
    await pick(Buffer.from('not a picture'), 'notes.jpg');
    await until(async () => (await m.locator('.ch-err').count()) === 1);
    check('Photo: a text file named .jpg is refused in plain words', /This device can’t read that picture\. Try a JPEG or PNG\./.test(await m.locator('.ch-err').textContent()) && (await m.locator('img.ch-thumb').count()) === 0);
    await pick(exif);
    await until(async () => (await m.locator('img.ch-thumb').count()) === 1);
    check('Photo: a small preview with Change and Remove, and nothing sent before Save', (await m.locator('.ch-photof').textContent()).includes('Change') && (await m.getByRole('button', { name: 'Remove' }).count()) === 1 && (await sent(p, 'house_chores/photo/save')).length === 0);
    await press(page, m.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await sent(p, 'house_chores/photo/save')).length === 1);
    const [{ data }] = await sent(p, 'house_chores/photo/save');
    const dims = await page.evaluate((d) => new Promise((res) => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.src = `data:image/jpeg;base64,${d}`; }), data);
    check('Photo: 3000 x 2000 is sent at 1280 x 853, 300 KB at most, with no Exif', dims.join('x') === '1280x853' && Buffer.from(data, 'base64').length <= 300 * 1024 && !Buffer.from(data, 'base64').includes('Exif') && exif.includes('Exif'), dims.join('x'));
    await until(async () => (await see('Vacuum').count()) === 1);
    await press(page, see('Vacuum'));
    await until(async () => (await m.locator('img.ch-pic').count()) === 1);
    check('Photo: it opens from the row', (await m.locator('img.ch-pic').evaluate((i) => i.decode().then(() => i.naturalWidth))) === 1280);
    await page.keyboard.press('Escape'); await settled(page);
    // Change, then Remove
    await press(page, p.getByRole('button', { name: 'Edit Vacuum' }));
    await until(async () => (await m.locator('img.ch-thumb').count()) === 1);
    await pick(big);
    await until(async () => (await m.locator('img.ch-thumb[alt="The new photo"]').count()) === 1);
    await press(page, m.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await sent(p, 'house_chores/photo/save')).length === 2);
    await until(async () => (await m.count()) === 0);
    await press(page, p.getByRole('button', { name: 'Edit Vacuum' }));
    await press(page, m.getByRole('button', { name: 'Remove' }));
    check('Photo: after Remove the form offers Add photo, and nothing is sent yet', /Add photo/.test(await m.locator('.ch-photof').textContent()) && (await sent(p, 'house_chores/photo/save')).length === 2);
    await press(page, m.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await sent(p, 'house_chores/photo/save')).length === 3);
    check('Photo: Remove sends no picture and the row loses its button', (await sent(p, 'house_chores/photo/save'))[2].data === null && await until(async () => (await see('Vacuum').count()) === 0).then(() => true));
    await page.close();
  }
  if (part(2)) {
    // v0.36.0: an untouched photo is never sent, loading or failed; a failed photo/save says so and can be done again
    const { page } = await rooms('people', T);
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await spy(p);
    /** The next calls of one kind hang or fail; `null` puts the mock back. */
    const trouble = (type, how) => p.evaluate((el, o) => { const h = el.hass; h.__real ??= h.callWS; h.callWS = o.how ? (msg) => { if (msg.type !== o.type) return h.__real(msg); window.__ws.push(msg); return o.how === 'hang' ? new Promise(() => {}) : Promise.reject(new Error('Connection lost')); } : h.__real; }, { type, how });
    await trouble('house_chores/photo', 'hang');
    await press(page, p.getByRole('button', { name: 'Edit Toilet' }));
    check('Photo: Change and Remove show while the preview is loading', /Loading the photo…/.test(await m.locator('.ch-photof').textContent()) && (await m.getByRole('button', { name: 'Remove' }).count()) === 1);
    await press(page, m.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await m.count()) === 0);
    check('Photo: saving an edit untouched while it loads sends no photo/save', (await sent(p, 'house_chores/photo/save')).length === 0);
    await page.close();
    const two = await rooms('people', T);
    const q = panel(two.page);
    const n = q.locator('dash-modal');
    await until(async () => (await q.locator('.ch-pn').count()) > 0);
    await press(two.page, q.getByRole('tab', { name: /All chores/ }));
    await spy(q);
    const bad = (type, how, nth = 0) => q.evaluate((el, o) => { const h = el.hass; h.__real ??= h.callWS; let i = 0; h.callWS = o.how ? (msg) => (msg.type === o.type && (!o.nth || ++i === o.nth) ? (window.__ws.push(msg), Promise.reject(new Error('Connection lost'))) : h.__real(msg)) : h.__real; }, { type, how, nth });
    await bad('house_chores/photo', 'fail');
    await press(two.page, q.getByRole('button', { name: 'Edit Toilet' }));
    await until(async () => /Couldn’t load the photo\./.test(await n.locator('.ch-photof').textContent()));
    check('Photo: a failed preview says so, with Try again, Change and Remove', (await n.getByRole('button', { name: 'Try again' }).count()) === 1 && (await n.getByRole('button', { name: 'Remove' }).count()) === 1);
    await press(two.page, n.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await n.count()) === 0);
    check('Photo: saving after it failed sends no photo/save, and the photo stays', (await sent(q, 'house_chores/photo/save')).length === 0 && (await q.getByRole('button', { name: 'See how Toilet should look' }).count()) === 1);
    await bad('house_chores/photo', null);
    const small = Buffer.from(await two.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; return c.toDataURL('image/jpeg', 0.8).split(',')[1]; }), 'base64');
    const pick = async () => { await n.locator('input[type=file]').setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: small }); await until(async () => (await n.locator('img.ch-thumb[alt="The new photo"]').count()) === 1); };
    // On an edit
    await press(two.page, q.getByRole('button', { name: 'Edit Fridge clean-out' }));
    await pick();
    await bad('house_chores/photo/save', 'fail');
    await press(two.page, n.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await n.locator('.ch-err').count()) === 1);
    check('Photo: only the photo failed on an edit: the form stays, says so and keeps the picture', /^Saved, but not the photo: .*Try again/.test(await n.locator('.ch-err').textContent()) && (await n.locator('img.ch-thumb').count()) === 1);
    await bad('house_chores/photo/save', null);
    await press(two.page, n.getByRole('button', { name: 'Save changes' }));
    await until(async () => (await n.count()) === 0);
    check('Photo: Save again sends it', (await q.getByRole('button', { name: 'See how Fridge clean-out should look' }).count()) === 1);
    // On a new chore
    const add = async (name, places) => {
      await press(two.page, q.getByRole('button', { name: 'Manage chores' })); await press(two.page, n.getByRole('button', { name: 'Add chore' }));
      await n.locator('input[type=text]').fill(name);
      for (const place of places) await n.locator('.ch-places label', { hasText: place }).locator('input').check();
      await pick();
    };
    await add('Sample polish', []);
    await bad('house_chores/photo/save', 'fail');
    await press(two.page, n.getByRole('button', { name: 'Add chore', exact: true }));
    await until(async () => /not the photo/.test(await toastText(q)));
    check('Photo: on a new chore the form closes and the toast says to use Edit', (await toastText(q)) === 'Added Sample polish, but not the photo. Use Edit to add it.' && (await head(n)) === 'Manage chores', await toastText(q));
    await bad('house_chores/photo/save', null);
    await two.page.keyboard.press('Escape'); await settled(two.page);
    await add('Sample buff', ['Kitchen', 'Lounge']);
    await bad('house_chores/photo/save', 'fail', 2);
    await press(two.page, n.getByRole('button', { name: 'Add to 3 places' }));
    await until(async () => /3 places/.test(await toastText(q)));
    check('Photo: with several places all chores are made, and the toast says how many lack it', (await toastText(q)) === 'Added Sample buff to 3 places. The photo is missing in 1: use Edit to add it.'
      && (await n.locator('textarea[aria-label="Name of Sample buff"]').count()) === 3, await toastText(q));
    await two.page.close();
  }
  if (part(2)) {
    // v0.36.0: photos on the view-only wall tablet and on a phone
    const { page } = await rooms('people', T, '&user=kiosk');
    const p = panel(page);
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    await press(page, p.getByRole('button', { name: 'See how Toilet should look' }));
    await until(async () => (await p.locator('dash-modal img.ch-pic').count()) === 1);
    check('Photo: the view-only tablet has the button and opens it, with nothing to change', (await p.locator('.ch-ibtn:not(.ch-photo)').count()) === 0 && (await p.locator('dash-modal .ch-btn, dash-modal input').count()) === 0);
    await page.close();
    const phone = await rooms('people', P);
    const q = panel(phone.page);
    await until(async () => (await q.locator('.ch-pn').count()) > 0);
    await press(phone.page, q.getByRole('tab', { name: /All chores/ }));
    const fits = () => phone.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check('Phone (390): the Photo button is 48 px and nothing overflows', (await size(q.locator('.ch-photo'))).join('x') === '48x48' && await fits());
    await press(phone.page, q.getByRole('button', { name: 'Edit Toilet' }));
    const n = q.locator('dash-modal');
    await until(async () => (await n.locator('img.ch-thumb').count()) === 1);
    check('Phone (390): the form’s new controls are 48 px at least', (await size(n.locator('.ch-photof .ch-file')))[1] >= 48 && (await size(n.getByRole('button', { name: 'Remove' })))[1] >= 48
      && (await size(n.locator('label.fld', { hasText: /^\s*Who(?!le)/ }).locator('select')))[1] >= 48 && await fits());
    await phone.page.close();
  }
  if (part(3)) {
    // v0.36.0: the CSV template, and importing a CSV
    const { page } = await rooms('people', T, '&kids=1');
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ })); await press(page, p.getByRole('button', { name: 'Manage chores' }));
    const dl = page.waitForEvent('download');
    await m.getByRole('button', { name: 'Import / Export' }).click();
    await m.getByRole('button', { name: 'CSV template' }).click();
    const d = await dl;
    const header = 'Chore,Description,Category,Where,Who,Every (days),Show early (days),Snooze (days),Fixed schedule (yes or no),First due (YYYY-MM-DD)';
    check('CSV: the template is house-chores-template.csv, the header line with a BOM and CRLF', d.suggestedFilename() === 'house-chores-template.csv' && readFileSync(await d.path(), 'utf8') === `\uFEFF${header}\r\n`);
    check('CSV: Import takes .json and .csv, and a line says what goes in the cells', /\.json,\.csv/.test(await m.locator('input[type=file]').getAttribute('accept')) && /CSV: one chore per row\. Where is a room or floor by name/.test(await m.textContent()));
    const send = async (text) => { await m.locator('input[type=file]').setInputFiles({ name: 'chores.csv', mimeType: 'text/csv', buffer: Buffer.from(text) }); await settled(page); await until(async () => (await m.locator('.ch-imp').count()) === 1); };
    const line = () => m.locator('.ch-imp p').first().textContent();
    const rows = [header, 'Sample rake,,Sample garden,Kitchen,Kai,7,,,,2026-12-01', 'Sample sweep,,Cleaning,Ground floor (whole floor),Zed,14,,,no,', 'Sample wash,,Cleaning,,,30,1,1,yes,', 'Sample broken,,Cleaning,,,x,,,,'];
    await send(rows.join('\r\n'));
    check('CSV: the preview counts, lists the bad row and says who comes in for anyone', (await line()) === "4 chores: 3 new, 0 already there, 1 can't be read. 1 comes in for anyone (Who isn’t on the dashboard)" && /Row 5: Every/.test(await m.locator('.ch-imp li').textContent()), await line());
    await spy(p);
    await press(page, m.getByRole('button', { name: 'Import 3 chores' }));
    await until(async () => /^Added 3 chores\./.test(await line()));
    const saves = await sent(p, 'house_chores/chore/save');
    check('CSV: the room, the floor, the person, the date and the new category go in', saves[0].where_kind === 'area' && saves[0].person === 'name:kai' && saves[0].first_due === '2026-12-01' && saves[1].where_kind === 'floor' && !('person' in saves[1]) && saves[2].where_kind === 'house'
      && (await sent(p, 'house_chores/category/save'))[0].name === 'Sample garden');
    await press(page, m.locator('.ch-imp').getByRole('button', { name: 'Close' }));
    await send(rows.join('\n'));
    check('CSV: a second import finds everything there', /^4 chores: 0 new, 3 already there/.test(await line()), await line());
    await press(page, m.locator('.ch-imp').getByRole('button', { name: 'Cancel' }).or(m.locator('.ch-imp').getByRole('button', { name: 'Close' })));
    await send('Chore;Category;Every\nSample semi;Cleaning;7');
    check('CSV: a semicolon file works', (await line()) === '1 chore: 1 new, 0 already there', await line());
    await press(page, m.locator('.ch-imp').getByRole('button', { name: 'Cancel' }));
    await send(`Chore,Category,Every\n${Array.from({ length: 8 }, (_, i) => `Bad ${i},Cleaning,x`).join('\n')}`);
    check('CSV: the preview lists five bad rows, then how many more', (await m.locator('.ch-imp li').count()) === 6 && (await m.locator('.ch-imp li').last().textContent()) === 'and 3 more');
    await page.close();
    const phone = await rooms('people', P);
    const q = panel(phone.page);
    await press(phone.page, q.getByRole('tab', { name: /All chores/ })); await press(phone.page, q.getByRole('button', { name: 'Manage chores' }));
    const n = q.locator('dash-modal');
    await press(phone.page, n.getByRole('button', { name: 'Import / Export' }));
    check('Phone (390): the buttons wrap, the template button is 48 px and nothing overflows', (await size(n.getByRole('button', { name: 'CSV template' })))[1] === 48 && await n.locator('.ch-hb').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
      && await phone.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await phone.page.close();
  }
  if (part(3)) {
    // v0.40.0 (I-092): Manage chores draws the room, the category and the person as faces over their selects
    const { page } = await rooms('people', T, '&kids=1&areaicons=1');
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ })); await press(page, p.getByRole('button', { name: 'Manage chores' }));
    const sel = (what, chore) => m.locator(`select[aria-label="${what} ${chore}"]`);
    /** A face: its letters, its title and what draws its icon (Home Assistant's element, by name, or one of the dash's). */
    const face = (what, chore) => sel(what, chore).evaluate((s) => {
      const f = s.parentElement;
      const av = f.querySelector('.av');
      return { ab: f.querySelector('.ch-ab')?.textContent ?? '', title: f.title, ha: f.querySelector('ha-icon')?.getAttribute('icon') ?? '', svg: f.querySelector(':scope > svg path')?.getAttribute('d') ?? '',
        av: av?.textContent ?? '', color: av ? getComputedStyle(av).backgroundColor : '' };
    });
    const room = await face('Room of', 'Vacuum');
    check('Faces: a room shows its icon from Home Assistant and two letters, with the full name in the title', room.ab === 'LO' && room.title === 'Lounge' && room.ha === 'mdi:sofa', JSON.stringify(room));
    const bare = await face('Room of', 'Clear the attic vent');
    check('Faces: a room with no icon draws the plain one', bare.ab === 'AT' && bare.ha === '' && bare.svg.length > 0, JSON.stringify(bare));
    const house = await face('Room of', 'Gutters');
    check('Faces: the whole house reads WH', house.ab === 'WH' && house.title === 'Whole house' && house.svg.length > 0, JSON.stringify(house));
    const who = await face('Who does', 'Vacuum'), none = await face('Who does', 'Gutters'), cat = await face('Category of', 'Vacuum');
    check('Faces: a person shows their initial in their colour; Anyone a group icon; a category the icon alone', who.av === 'K' && who.ab === '' && who.title === 'Kai' && !/rgba\(0, 0, 0, 0\)|^$/.test(who.color)
      && none.av === '' && none.ab === '' && none.title === 'Anyone' && none.svg.length > 0 && cat.ab === '' && cat.title === 'Cleaning', JSON.stringify({ who, none, cat }));
    const [fw, fh] = await size(m.locator('.ch-face'));
    const [sw, sh] = await size(m.locator('.ch-face select'));
    check('Faces (1097): 56 px at least, and the select covers the whole face', fw >= 56 && fh === 56 && sw === fw && sh === fh, `${fw}x${fh} ${sw}x${sh}`);
    await sel('Room of', 'Vacuum').selectOption({ label: '\u00a0\u00a0\u00a0\u00a0Kitchen' });
    await sel('Category of', 'Vacuum').selectOption({ label: 'Yard' });
    await sel('Who does', 'Vacuum').selectOption({ label: 'Noor' }); await settled(page);
    const [room2, cat2, who2] = [await face('Room of', 'Vacuum'), await face('Category of', 'Vacuum'), await face('Who does', 'Vacuum')];
    check('Faces: another room, category and person change the face', room2.ab === 'KI' && room2.title === 'Kitchen' && cat2.title === 'Yard' && cat2.svg !== cat.svg && who2.av === 'N' && who2.title === 'Noor', JSON.stringify({ room2, cat2, who2 }));
    check('Faces: Save and Cancel have their own row under the changed one', await m.locator('tr:has(textarea[aria-label="Name of Vacuum"]) + tr.ch-rowsave button').count() === 2 && (await m.locator('tr.ch-rowsave').count()) === 1);
    await sel('Who does', 'Vacuum').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    check('Faces: a face with the keyboard\u2019s focus has the 2 px lamp outline', await sel('Who does', 'Vacuum').evaluate((s) => getComputedStyle(s.parentElement).outlineStyle === 'solid' && getComputedStyle(s.parentElement).outlineWidth === '2px'));
    const field = m.locator('[aria-label="Name of Toilet"]');
    await field.click(); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await settled(page);
    check('Name: Enter adds no line break', (await field.inputValue()) === 'Toilet');
    await field.fill('Toilet\nand floor'); await settled(page);
    check('Name: a pasted line break becomes a space', (await field.inputValue()) === 'Toilet and floor', await field.inputValue());
    await page.evaluate(() => window.dash.sysSet('family-dash-settings', { hide: ['person.sam_example'] })); await settled(page);
    const gone = await face('Who does', 'Dishwasher filter');
    check('Faces: someone no longer listed shows a person and a question mark, never a key', gone.ab === '?' && gone.av === '' && gone.svg.length > 0 && gone.title === 'Someone not on the dashboard', JSON.stringify(gone));
    const long = 'Toilet, floor, base and hinges, then the mirror and the sink';
    const fits = () => field.evaluate((el) => ({ w: [el.scrollWidth, el.clientWidth], h: [el.scrollHeight, el.clientHeight] }));
    await field.fill(long); await settled(page);
    const t = await fits();
    check('Name (1097): a 60-character name is not cut', long.length === 60 && t.w[0] <= t.w[1] && t.h[0] <= t.h[1], JSON.stringify(t));
    const up = (connected) => p.evaluate((el, c) => { el.__h ??= el.hass; el.hass = { ...el.__h, connected: c }; }, connected);
    await up(false); await settled(page);
    check('Faces: every face and name field is off while the list is stale', await m.locator('.ch-face select, textarea.ch-ri').evaluateAll((els) => els.length > 40 && els.every((e) => e.disabled))
      && await m.locator('.ch-face').first().evaluate((el) => getComputedStyle(el).opacity) === '0.45');
    await page.close();
    const plain = await rooms('people', T, '&kids=1');
    const q = panel(plain.page);
    await press(plain.page, q.getByRole('tab', { name: /All chores/ })); await press(plain.page, q.getByRole('button', { name: 'Manage chores' }));
    check('Faces: with no icons from Home Assistant, none is blank', await q.locator('dash-modal .ch-face').evaluateAll((els) => els.length > 40 && els.every((e) => !e.querySelector('ha-icon') && (e.querySelector('.av')?.textContent || e.querySelector(':scope > svg path')?.getAttribute('d')))));
    await plain.page.close();
    const phone = await rooms('people', P, '&areaicons=1');
    const r = panel(phone.page);
    const n = r.locator('dash-modal');
    await press(phone.page, r.getByRole('tab', { name: /All chores/ })); await press(phone.page, r.getByRole('button', { name: 'Manage chores' }));
    const narrow = n.locator('[aria-label="Name of Toilet"]');
    await narrow.fill(long); await settled(phone.page);
    const u = await narrow.evaluate((el) => ({ w: [el.scrollWidth, el.clientWidth], h: [el.scrollHeight, el.clientHeight] }));
    check('Name (390): a 60-character name is not cut', u.w[0] <= u.w[1] && u.h[0] <= u.h[1], JSON.stringify(u));
    check('Phone (390): a face is 48 px', (await size(n.locator('.ch-face')))[1] === 48);
    check('Phone (390): no category name is cut', await n.locator('.ch-catrow input').evaluateAll((els) => els.length === 4 && els.every((e) => e.scrollWidth <= e.clientWidth && e.clientWidth >= 150)));
    check('Phone (390): a category is one row, name, icon and button', await n.locator('.ch-catrow').evaluateAll((els) => els.every((e) => new Set([...e.querySelectorAll(":scope > input, :scope > button")].map((x) => Math.round(x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2))).size === 1)));
    const seen = () => n.locator('.ch-scroll').first().evaluate((el) => {
      const box = el.getBoundingClientRect(), b = el.querySelector('.ch-rowsave button').getBoundingClientRect();
      return b.left >= box.left - 0.5 && b.right <= box.right + 0.5;
    });
    const left = await seen();
    await n.locator('.ch-scroll').first().evaluate((el) => { el.scrollLeft = el.scrollWidth; }); await settled(phone.page);
    check('Phone (390): Save stays in view while the table scrolls sideways', left && await seen());
    await phone.page.close();
  }
  if (part(3)) {
    // v0.40.0 (I-087): All chores by person
    const { page } = await rooms('people', T, '&kids=1');
    const p = panel(page);
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    const who = p.locator('label.ch-sel', { hasText: /^\s*Who/ }).locator('select');
    check('Who filter: Everyone, each person, then For anyone', (await who.locator('option').allTextContents()).join('|') === 'Everyone|Robin|Sam|Kai|Noor|For anyone' && (await who.inputValue()) === 'all');
    const metas = () => p.locator('.ch-row .ch-meta').allTextContents().then((l) => l.map((t) => t.trim()));
    const all = await metas();
    const counts = {};
    for (const name of ['Robin', 'Sam', 'Kai']) {
      await who.selectOption({ label: name }); await settled(page);
      const rows = await metas();
      counts[name] = rows.length;
      check(`Who filter: ${name} shows only their own chores`, rows.length > 0 && rows.every((t) => t.startsWith(`${name} \u00b7 `)), rows.join(' / ').slice(0, 160));
    }
    await who.selectOption({ label: 'For anyone' }); await settled(page);
    const anyone = await metas();
    check('Who filter: For anyone shows the chores with no person, and the rest add up to Everyone', anyone.length > 0 && anyone.every((t) => !/^(Robin|Sam|Kai|Noor) /.test(t))
      && anyone.length + counts.Robin + counts.Sam + counts.Kai === all.length, `${anyone.length} ${JSON.stringify(counts)} of ${all.length}`);
    await who.selectOption({ label: 'Noor' }); await settled(page);
    check('Who filter: with nothing to show it says to try another filter', (await p.locator('.ch-row').count()) === 0 && /Nothing due here\. Try another filter or turn on Next 30 days\./.test(await p.locator('section.card').last().textContent()));
    const up = (connected) => p.evaluate((el, c) => { el.__h ??= el.hass; el.hass = { ...el.__h, connected: c }; }, connected);
    await up(false); await settled(page);
    check('Who filter: it stays on while the list is stale', await who.isEnabled());
    await page.close();
    const kid = await rooms('people', T, '&user=kiosk&kids=1');
    const k = panel(kid.page);
    await until(async () => (await k.locator('.ch-pn').count()) > 0);
    await press(kid.page, k.getByRole('tab', { name: /All chores/ }));
    await k.locator('label.ch-sel', { hasText: /^\s*Who/ }).locator('select').selectOption({ label: 'Kai' }); await settled(kid.page);
    check('Who filter: the view-only tablet has it with no PIN, and no Manage', (await k.locator('.ch-row').count()) > 0 && (await k.getByRole('button', { name: 'Manage chores' }).count()) === 0 && (await k.locator('.ch-tick').count()) === 0);
    await kid.page.close();
    const old = await rooms('v35');
    await press(old.page, panel(old.page).getByRole('tab', { name: /All chores/ }));
    check('Who filter: an integration from before people has none', (await panel(old.page).locator('label.ch-sel').count()) === 1);
    await old.page.close();
    const mine = await rooms('people', T, '&me=1');
    const q = panel(mine.page);
    await until(async () => (await q.locator('.ch-pn').count()) > 0);
    await press(mine.page, q.getByRole('tab', { name: /All chores/ }));
    const own = () => q.locator('.ch-row .ch-meta').allTextContents().then((l) => l.length > 0 && l.every((t) => t.trim().startsWith('Robin \u00b7 ')));
    check('Who filter: a login linked to a person starts on their own chores', (await whoSel(q).inputValue()) === ROBIN && await own());
    await everyone(mine.page, q);
    await press(mine.page, q.getByRole('tab', { name: /Chore report/ })); await press(mine.page, q.getByRole('tab', { name: /All chores/ }));
    check('Who filter: a pick holds while the same person is at the screen', (await whoSel(q).inputValue()) === 'all');
    await mine.page.close();
    const wall = await rooms('people', T, '&user=kiosk&kids=1');
    const w = panel(wall.page);
    await until(async () => (await w.locator('.ch-pn').count()) > 0);
    await press(wall.page, w.getByRole('tab', { name: /All chores/ }));
    check('Who filter: the wall tablet with nobody in shows everyone', (await whoSel(w).inputValue()) === 'all');
    await wall.page.evaluate(() => window.dash.kid()); await settled(wall.page);
    check('Who filter: a kid who enters their PIN starts on their own', (await whoSel(w).inputValue()) === 'name:kai');
    await whoSel(w).selectOption('none'); await settled(wall.page);
    await press(wall.page, w.locator('.adultbar .lock'));
    check('Who filter: after Lock the tablet shows everyone again', (await whoSel(w).inputValue()) === 'all');
    await whoSel(w).selectOption(SAM); await settled(wall.page);
    await wall.page.evaluate(() => window.dash.adult()); await settled(wall.page);
    check('Who filter: a grown-up who unlocks starts on their own, not the last pick', (await whoSel(w).inputValue()) === ROBIN, await whoSel(w).inputValue());
    await press(wall.page, w.locator('.adultbar .lock'));
    check('Who filter: and after Lock, everyone', (await whoSel(w).inputValue()) === 'all');
    await wall.page.close();
  }
  if (part(3)) {
    // v0.40.0 (I-088): photos go out with the export and come back with the import
    const { page } = await rooms('people', T);
    const p = panel(page);
    const m = p.locator('dash-modal');
    await until(async () => (await p.locator('.ch-pn').count()) > 0);
    await press(page, p.getByRole('tab', { name: /All chores/ })); await press(page, p.getByRole('button', { name: 'Manage chores' }));
    const exportFile = async (button = 'Export with photos') => {
      const dl = page.waitForEvent('download');
      await m.getByRole('button', { name: 'Import / Export' }).click();
      await m.getByRole('button', { name: button, exact: true }).click();
      return JSON.parse(readFileSync(await (await dl).path(), 'utf8'));
    };
    await spy(p);
    const bare = await exportFile('Export');
    check('Export chores: no photos in the file, and none asked for', bare.chores.length > 0 && !bare.chores.some((c) => 'photo' in c) && (await sent(p, 'house_chores/photo')).length === 0);
    const out = await exportFile();
    const photo = out.chores.find((c) => c.name === 'Toilet')?.photo;
    check('Export: a chore with a photo carries it, the others none', /^\/9j\//.test(photo ?? '') && out.chores.filter((c) => 'photo' in c).length === 1);
    await settled(page);
    check('Export: nothing is missing, so no toast', (await p.locator('.ch-toast').count()) === 0);
    /** The next photo commands hang or fail; `null` puts the mock back. */
    const trouble = (type, how) => p.evaluate((el, o) => { const h = el.hass; h.__real ??= h.callWS; h.callWS = o.how ? (msg) => (msg.type !== o.type ? h.__real(msg) : o.how === 'hang' ? new Promise((res, rej) => { window.__fail = () => rej(new Error('Connection lost')); }) : Promise.reject(new Error('Connection lost'))) : h.__real; }, { type, how });
    await trouble('house_chores/photo', 'hang');
    const held = page.waitForEvent('download');
    await m.getByRole('button', { name: 'Import / Export' }).click();
    await m.getByRole('button', { name: 'Export with photos' }).click(); await settled(page);
    const busy = m.getByRole('button', { name: 'Getting photo 1 of 1\u2026' });
    check('Export: while it gets the photos the button says which and is off', (await busy.count()) === 1 && await busy.isDisabled());
    await page.evaluate(() => window.__fail());
    const lacking = JSON.parse(readFileSync(await (await held).path(), 'utf8'));
    await until(async () => /missing/.test(await toastText(p)));
    check('Export: a photo that fails still leaves the download, and the toast counts it', lacking.chores.length === out.chores.length && !lacking.chores.some((c) => 'photo' in c)
      && (await toastText(p)) === `Exported ${out.chores.length} chores. 1 photo is missing.`, await toastText(p));
    await trouble('house_chores/photo', null);
    await page.evaluate(() => { window.__ws = []; });
    await p.evaluate((el) => { el.hass = { ...el.hass, connected: false }; }); await settled(page);
    const down = await exportFile();
    check('Export: with the connection down it downloads without photos and asks for none', down.chores.length === out.chores.length && !down.chores.some((c) => 'photo' in c)
      && (await sent(p, 'house_chores/photo')).length === 0);
    await page.close();

    const two = await rooms('empty', T);
    const q = panel(two.page);
    const n = q.locator('dash-modal');
    const manage = async () => { await press(two.page, q.getByRole('tab', { name: /All chores/ })); await press(two.page, q.getByRole('button', { name: 'Manage chores' })); };
    const send = async (file) => { await n.locator('input[type=file]').setInputFiles({ name: 'chores.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) }); await settled(two.page); await until(async () => (await n.locator('.ch-imp').count()) === 1); };
    const line = () => n.locator('.ch-imp p').first().textContent();
    const close = () => press(two.page, n.locator('.ch-imp').getByRole('button', { name: /^(Close|Cancel)$/ }));
    await manage();
    await spy(q);
    await send(out);
    check('Import: the preview says how many come with a photo, in words only', /1 comes with a photo/.test(await line()) && (await n.locator('.ch-imp img').count()) === 0, await line());
    await press(two.page, n.getByRole('button', { name: /^Import \d+ chores$/ }));
    await until(async () => /^Added /.test(await line()), 20000);
    check('Import: the last line counts the chores and the photos', /^Added \d+ chores, 1 with a photo\./.test(await line()), await line());
    const stored = await sent(q, 'house_chores/photo/save');
    check('Import: the photo is drawn again and sent for the new chore', stored.length === 1 && /^\/9j\//.test(stored[0].data), String(stored.length));
    await two.page.keyboard.press('Escape'); await settled(two.page);
    await press(two.page, q.getByRole('button', { name: 'See how Toilet should look' }));
    await until(async () => (await n.locator('img.ch-pic').count()) === 1);
    check('Import: the chore\u2019s Photo button shows the picture', await n.locator('img.ch-pic').evaluate((i) => i.decode().then(() => i.naturalWidth > 0)));
    await two.page.keyboard.press('Escape'); await settled(two.page);

    const one = (name, extra = {}) => ({ name, description: '', category: 'Cleaning', where_kind: 'house', where_name: 'Whole house', where_id: null, reset_days: 7, show_before_days: 0, snooze_days: 0, fixed_schedule: false, next_due: null, ...extra });
    const file = (...chores) => ({ format: 'house-chores', version: 1, categories: [], chores });
    await press(two.page, q.getByRole('button', { name: 'Manage chores' }));
    const bad = (type, how) => q.evaluate((el, o) => { const h = el.hass; h.__real ??= h.callWS; h.callWS = o.how ? (msg) => (msg.type === o.type ? Promise.reject(new Error('Connection lost')) : h.__real(msg)) : h.__real; }, { type, how });
    await bad('house_chores/photo/save', 'fail');
    await send(file(one('Sample brush', { photo }), one('Sample dust', { photo: 'not a photo' })));
    check('Import: a photo that can\u2019t be read is said in the preview', (await line()) === '2 chores: 2 new, 0 already there. 1 comes with a photo. 1 photo can\u2019t be read', await line());
    await press(two.page, n.getByRole('button', { name: 'Import 2 chores' }));
    await until(async () => /^Added /.test(await line()));
    check('Import: a photo the integration refuses doesn\u2019t stop it, and the line says so', (await line()) === 'Added 2 chores. 1 photo is missing: use Edit to add it.'
      && (await n.locator('textarea[aria-label="Name of Sample dust"]').count()) === 1, await line());
    await bad('house_chores/photo/save', null);
    await close();
    await send(file(one('Sample mop', { photo }), one('Sample rinse')));
    // The list goes stale as soon as the first chore is saved
    await q.evaluate((el) => {
      const h = el.hass; window.__ws = [];
      el.hass = { ...h, callWS: (msg) => { const r = h.callWS(msg); return msg.type === 'house_chores/chore/save' ? r.then((x) => { el.hass = { ...el.hass, connected: false }; return x; }) : r; } };
    });
    await press(two.page, n.getByRole('button', { name: 'Import 2 chores' }));
    await until(async () => /^Stopped/.test(await line()));
    check('Import: when the list goes stale after a chore is saved, no photo is sent and it stops', (await line()) === 'Stopped at Sample mop (1 of 2 done, its photo is missing): Home Assistant stopped answering.'
      && (await sent(q, 'house_chores/photo/save')).length === 0 && (await sent(q, 'house_chores/chore/save')).length === 1, await line());
    await two.page.close();
  }
}
