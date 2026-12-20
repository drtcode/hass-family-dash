// test:ui block 46: Hide: Settings → Names and hiding lists what is hidden now (I-008); Hide wins over named calendars, scenes and lights (I-039)
// Run alone: npm run test:ui -- --only 46
import { check, settled, open, panel, until } from '../helpers.mjs';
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
}
