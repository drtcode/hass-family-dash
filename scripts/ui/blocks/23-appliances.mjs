// test:ui block 23: Appliances (synthetic: ?appliances=1)
// Run alone: npm run test:ui -- --only 23
import { check, settled, open, panel, hold } from '../helpers.mjs';
export const title = '23. Appliances (synthetic: ?appliances=1)';
export default async function () {
  {
    const { page, calls } = await open('?sun=up&appliances=1&view=rooms');
    const p = panel(page);
    const kitchen = p.locator('section.room', { hasText: 'Sample kitchen' });
    check('Appliance: tile in its room card', await kitchen.locator('button.tile.appl', { hasText: 'Dishwasher' }).count() === 1);
    check('Appliance: running shows time left', (await kitchen.locator('button.tile.appl.running').textContent()).includes('38 min'));
    await kitchen.locator('button.tile.appl', { hasText: 'Dishwasher' }).click();
    await settled(page);
    check('Appliance: tap opens its sheet', (await p.locator('dash-modal').getAttribute('label')) === 'Dishwasher');
    check('Appliance: sheet shows status and program', /Running · 38 min left/.test(await p.locator('dash-modal .astat').textContent()) && (await p.locator('dash-modal .facts').first().textContent()).includes('Eco 50'));
    await hold(page, p.locator('dash-modal hold-button button', { hasText: 'stop' }), 1500);
    check('Appliance: adult stop presses the stop button', calls.some((c) => c.includes('button press') && c.includes('sample_dw_stop')), calls.at(-1));
    await page.evaluate(() => window.dash.set({ 'sensor.sample_dw_operation_state': { state: 'ready' } }));
    await settled(page);
    await hold(page, p.locator('dash-modal hold-button button', { hasText: 'start' }), 1500);
    check('Appliance: adult start presses the start button', calls.some((c) => c.includes('button press') && c.includes('sample_dw_start')), calls.at(-1));
    await page.keyboard.press('Escape');
    // I-097: while Home Assistant is disconnected, or this screen is offline, the hold is off, and holding it sends nothing.
    const sent = [];
    page.on('console', (m) => { if (/^\[mock\] (callService|callWS|set_system_data|set_user_data)/.test(m.text())) sent.push(m.text()); });
    await page.evaluate(() => window.dash.set({ 'sensor.sample_dw_operation_state': { state: 'run' } }));
    await kitchen.locator('button.tile.appl', { hasText: 'Dishwasher' }).click();
    await settled(page);
    const stop = p.locator('dash-modal hold-button button', { hasText: 'stop' });
    for (const [how, set] of [
      ['disconnected', (up) => page.evaluate((u) => window.dash.socket(u), up)],
      ['offline', (up) => page.evaluate((u) => { window.__DASH_OFFLINE__ = !u; window.dispatchEvent(new Event(u ? 'online' : 'offline')); }, up)],
    ]) {
      await set(false);
      await settled(page);
      check(`Appliance: ${how}, the hold is off`, await stop.isDisabled());
      const before = sent.length;
      await hold(page, stop, 1500);
      check(`Appliance: ${how}, holding it sends nothing`, sent.length === before, sent.slice(before).join(' | '));
      await set(true);
      await settled(page);
      check(`Appliance: ${how} then back, the hold is on`, await stop.isEnabled());
    }
    await page.keyboard.press('Escape');
    const laundry = p.locator('section.room', { hasText: 'Sample laundry' });
    await laundry.locator('button.tile.appl', { hasText: 'Dryer' }).click();
    await settled(page);
    check('Appliance: remote start off explains, no start', (await p.locator('dash-modal').textContent()).includes('remote start') && !(await p.locator('dash-modal hold-button').count()));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&appliances=1&view=rooms&user=kiosk');
    const p = panel(page);
    await p.locator('section.room', { hasText: 'Sample kitchen' }).locator('button.tile.appl', { hasText: 'Dishwasher' }).click();
    await settled(page);
    check('Appliance: kid-safe, no start or stop', !(await p.locator('dash-modal hold-button').count()) && (await p.locator('dash-modal').textContent()).includes('need a grown-up'));
    await page.close();
  }
  for (const vp of [{ width: 1280, height: 800 }, { width: 1097, height: 617 }]) {
    const { page } = await open('?sun=up&appliances=1&sidebar=hidden&user=kiosk', vp);
    const p = panel(page);
    const chips = await p.locator('.strip > .chip').count();
    check(`Strip: 3 chips at most (${vp.width})`, chips <= 3, String(chips));
    if (vp.width === 1097) check('Now still fits 1097×617 with appliances', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await page.close();
  }
  {
    // Running and done appliances live in the Now card; the strip overflows here with alerts, the update and batteries.
    const { page } = await open('?sun=up&appliances=1&update=v9.9.9', { width: 1280, height: 800 });
    const p = panel(page);
    check('Strip: "+N more" on overflow', /\+\d+ more/.test(await p.locator('.strip .smore').textContent()));
    await p.locator('.strip .smore').click();
    await settled(page);
    const items = await p.locator('dash-modal .chip b').allTextContents();
    const at = (re) => items.findIndex((t) => re.test(t));
    check('Strip: fridge door alert shows', at(/^Fridge: door open/) >= 0, items.join(' | '));
    check('Strip: no running or done appliance chips (the Now card has them)', at(/^Washer done/) < 0 && at(/^Dishwasher/) < 0, items.join(' | '));
    check('Strip: alerts first, then the update', at(/^Fridge/) < at(/^Update/), items.join(' | '));
    await p.locator('dash-modal .chip', { hasText: 'Fridge: door open' }).click();
    await settled(page);
    check('Strip: a chip opens its appliance', (await p.locator('dash-modal').getAttribute('label')) === 'Fridge');
    await page.close();
  }
}
