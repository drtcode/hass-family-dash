// test:ui block 39: Hidden calendars: Now and the chore chip follow the Calendar filter (this screen); Leaks card on Security
// Run alone: npm run test:ui -- --only 39
import { check, settled, open, panel, until } from '../helpers.mjs';
export const title = '39. Hidden calendars: Now and the chore chip follow the Calendar filter (this screen); Leaks card on Security';
export default async function () {
  {
    // A calendar hidden in Settings (Names and hiding) is hidden on Now too, though Now fetched its events before the settings arrived.
    // house=sample is written out (track() adds it too): a local house.config.json that lists `calendars` must not decide this check.
    const { page } = await open('?sun=up&sample=1&hidecal=1&house=sample&now=2026-12-17T07:42:00Z');
    const p = panel(page);
    const fromFamily = () => page.evaluate(() => window.dash.el.shownEvents.filter((e) => e.calendar === 'calendar.family_example').length);
    const loaded = await until(async () => page.evaluate(() => !!window.dash.el.houseLayer && window.dash.el.events.length > 0));
    check('Hidden in Settings: the settings and the events have both arrived', loaded);
    check('Hidden in Settings: Now has no Family events (shownEvents)', await fromFamily() === 0);
    check('Hidden in Settings: the agenda shows none of them', !/Swim lessons/.test(await p.locator('.card.agenda').textContent()));
    await page.evaluate(() => window.dash.el.go('calendar')); await settled(page);
    check('Hidden in Settings: the Calendar view has no Family chip', await p.locator('.cchip', { hasText: 'Family' }).count() === 0);
    await page.evaluate(() => window.dash.el.go('now')); await settled(page);
    await page.evaluate(() => window.dash.sysSet('family-dash-settings', {})); // Settings clears the hide, as an admin's save does
    check('Shown again in Settings: its events are back on Now without a reload', await until(async () => (await fromFamily()) > 0));
    await settled(page);
    check('Shown again in Settings: the agenda has them', /Swim lessons/.test(await p.locator('.card.agenda').textContent()));
    // E9: a reload that fails keeps the events Now already has
    const kept = await page.evaluate(async () => {
      const el = window.dash.el, n = el.events.length;
      el.hass.callApi = async () => { throw new Error('Home Assistant is down'); };
      await (await import('/src/screens/calendar.ts')).loadEvents(el);
      return { n, after: el.events.length };
    });
    check('A failed reload keeps the events Now has', kept.n > 0 && kept.after === kept.n, `${kept.n} → ${kept.after}`);
    await page.close();
  }
  {
    const { page } = await open('?sun=up&sample=1&now=2026-12-17T07:42:00Z');
    const p = panel(page);
    const chore = () => page.evaluate(() => window.dash.el.stripItems().some((a) => a.id === 'chore'));
    const agenda = () => p.locator('.card.agenda button.ev').count();
    const n0 = await agenda();
    check('Calendars: a chore on a shown calendar → chip', await chore());
    check('Chore chip: the made-up chore reads "Compost, trash and recycling today"', await page.evaluate(() => window.dash.el.stripItems().find((a) => a.id === 'chore')?.title === 'Compost, trash and recycling today'));
    await page.evaluate(() => window.dash.el.go('calendar')); await settled(page);
    await p.locator('.cchip', { hasText: 'Family' }).click(); await settled(page);
    await page.evaluate(() => window.dash.el.go('now')); await settled(page);
    check('Calendars: a chore on a hidden calendar → no chip', !(await chore()));
    const n1 = await agenda();
    const evs = await page.evaluate(() => { const el = window.dash.el; return el.shownEvents.every((e) => !el.calHidden.includes(e.calendar)); });
    check('Calendars: Now shows only the shown calendars', evs && n1 <= n0, `${n0} → ${n1}`);
    await page.evaluate(() => window.dash.el.setCal({ hidden: ['calendar.family_example'] })); await settled(page);
    const n2 = await agenda();
    check('Calendars: hiding Family drops its events from Now', n2 < n0 && /hidden|calendar/i.test(await p.locator('.card.agenda').textContent()), `${n0} → ${n2}`);
    await page.evaluate(() => window.dash.el.go('calendar')); await settled(page);
    await p.locator('.cchip', { hasText: 'All' }).click(); await settled(page);
    await page.evaluate(() => window.dash.el.go('now')); await settled(page);
    check('Calendars: unhide brings them back on Now', await chore() && await agenda() === n0);
    await page.evaluate(() => localStorage.removeItem('family-dash-calendar'));
    await page.close();
  
    for (const vp of [{ width: 1097, height: 617 }, { width: 390, height: 844 }]) {
      const { page: sp } = await open('?sun=up&view=security', vp);
      const q = panel(sp);
      const door = (await q.locator('.card.door').textContent().catch(() => '')) ?? '';
      check(`Leaks (${vp.width}): no leak rows in the door card`, !/water|leak|Dry|Wet/i.test(door), door.replace(/\s+/g, ' ').slice(0, 80));
      const rows = await q.locator('.card.leaks .facts div').count();
      const leaks = await sp.evaluate(() => Object.values(window.dash.el.hass.states).filter((e) => e.attributes.device_class === 'moisture').length);
      check(`Leaks (${vp.width}): the card is headed "Leaks"`, (await q.locator('.card.leaks h2').textContent()).trim() === 'Leaks');
      check(`Leaks (${vp.width}): every leak sensor listed`, rows === leaks && rows > 0, `${rows}/${leaks}`);
      check(`Leaks (${vp.width}): battery shown where the device has one`, await q.locator('.card.leaks .bat').count() >= 1);
      const id = await sp.evaluate(() => Object.values(window.dash.el.hass.states).find((e) => e.attributes.device_class === 'moisture').entity_id);
      await sp.evaluate((i) => window.dash.set({ [i]: { state: 'on' } }), id); await settled(sp);
      const wet = q.locator('.card.leaks dd.bad');
      const red = await wet.first().evaluate((e) => getComputedStyle(e).color !== getComputedStyle(e.previousElementSibling).color).catch(() => false);
      check(`Leaks (${vp.width}): wet shows red, and the strip still alerts`, await wet.count() === 1 && red && /Wet/.test(await wet.textContent())
        && await sp.evaluate(() => window.dash.el.stripItems().some((a) => a.level === 'alert')));
      await sp.close();
    }
  }
}
