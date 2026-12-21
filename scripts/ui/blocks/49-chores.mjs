// test:ui block 49: House chores in Rooms (v0.31.0): the second bar, the chore line and its tick, Undo, the room sheet's Chores side, snooze, the form,
// Archive's hold, All chores, the report, Manage chores, the Now chip, kid-safe (view only), the socket down, and the integration missing.
// The harness flag ?chores=1 (src/dev/chores-mock.ts) gives about 20 made-up chores; ?chores=offline, empty and 0 are in the harness header.
// Run alone: npm run test:ui -- --only 49
import { check, settled, open, panel, advance, hold, grownUp, until } from '../helpers.mjs';
export const title = '49. House chores in Rooms: lines, sheet, snooze, form, report, kid-safe, offline, missing';
export default async function () {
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

  {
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
  {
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
    check('Form: Add opens with Where set to this room', (await head(m)) === 'Add chore' && /lounge/i.test(await m.locator('select').nth(1).evaluate((s) => s.selectedOptions[0].textContent)));
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    check('Form: an empty name is refused in plain words', /Give the chore a name/.test(await m.textContent()));
    await m.locator('input[type=text]').fill('Wipe the skirting');
    await m.locator('input[type=number]').first().fill('0'); await settled(page);
    await press(page, m.getByRole('button', { name: 'Add chore', exact: true }));
    check('Form: Every 0 is refused', /Every/.test(await m.locator('.ch-err').textContent()));
    await m.locator('input[type=number]').first().fill('7'); await settled(page);
    check('Form: the hint says when it is first due', /First due \w+, \w+ \d+ \(today \+ every\)/.test(await m.textContent()));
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
  {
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
    await p.locator('.ch-sel select').selectOption({ index: 3 }); await settled(page);
    check('All chores: Room narrows the list', (await p.locator('.ch-row').count()) < all);
    await p.locator('.ch-sel select').selectOption('any'); await settled(page);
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
    // Phone: 44 px taps, the icon buttons under the text, nothing sideways; reduced motion rests
    const { page } = await rooms(1, P);
    const p = panel(page);
    const [tw] = await size(p.locator('section.room .ch-line .ch-tick'));
    check('Phone (390): the tick is 44 px (D18)', tw === 44, `${tw}`);
    check('Phone (390): nothing overflows sideways', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await press(page, p.locator('section.room', { hasText: 'Vacuum' }).locator('.ch-open'));
    const m = p.locator('dash-modal');
    const g = await m.locator('.ch-row').first().evaluate((r) => { const a = r.querySelector('.ch-acts').getBoundingClientRect(), t = r.querySelector('.ch-main').getBoundingClientRect(); return { under: a.top >= t.bottom - 1, left: Math.round(a.left - t.left), w: Math.round(a.width / 3) }; });
    check('Phone (390): the icon buttons sit under the text, aligned with it', g.under && Math.abs(g.left) <= 1, JSON.stringify(g));
    check('Phone (390): the icon buttons are 44 px', (await size(m.locator('.ch-ibtn')))[0] === 44);
    await page.keyboard.press('Escape'); await settled(page);
    await press(page, p.getByRole('tab', { name: /All chores/ }));
    check('Phone (390): All chores fits the width', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.close();
    const rm = await open('?sun=up&view=rooms&chores=1', T, { fixtures: 'sample' });
    await rm.page.emulateMedia({ reducedMotion: 'reduce' });
    await press(rm.page, panel(rm.page).getByRole('tab', { name: /All chores/ }));
    check('Reduced motion: a chore row does not fade', await panel(rm.page).locator('.ch-row').first().evaluate((el) => getComputedStyle(el).transitionDuration.split(',').every((d) => parseFloat(d) === 0)));
    await rm.page.close();
  }
}
