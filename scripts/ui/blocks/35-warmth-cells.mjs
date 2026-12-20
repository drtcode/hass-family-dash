// test:ui block 35: Warmth cells open the thermostat sheet; running/paused appliances have no ring
// Run alone: npm run test:ui -- --only 35
import { check, settled, open, panel, until } from '../helpers.mjs';
export const title = '35. Warmth cells open the thermostat sheet; running/paused appliances have no ring';
export default async function () {
  {
    const vp = { width: 1097, height: 617 };
    const { page, calls } = await open('?sun=up&appliances=1', vp);
    const p = panel(page);
    const cell = p.locator('.warm button.wcell').first();
    const label = await cell.getAttribute('aria-label');
    check('Warmth: cells are buttons with a name, temperature and "open"', /^.+: .+°, open$/.test(label ?? ''), label);
    check('Warmth: cells are at least 56px tall', (await cell.boundingBox()).height >= 55.5, String((await cell.boundingBox()).height));
    check('1097: Now still fits with Warmth buttons', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await cell.click(); await settled(page);
    const sheet = p.locator('dash-modal');
    check('Warmth: a tap opens the thermostat sheet', await sheet.count() === 1 && await sheet.locator('.cc .now').count() === 1 && await sheet.locator('.stepper').count() >= 1);
    check('Thermostat sheet: no light-style toggle tile', await sheet.locator('.grid3').count() === 0);
    await sheet.getByRole('button', { name: /^Raise / }).first().click();
    await until(async () => calls.some((c) => c.includes('climate set_temperature')));
    check('Thermostat sheet: adult raise calls set_temperature', calls.some((c) => c.includes('climate set_temperature')), calls.at(-1));
    // heat_cool (auto): a range, both ends sent together
    const cid = /entity_id: (climate\.\w+)/.exec(calls.find((c) => c.includes('set_temperature')) ?? '')?.[1];
    await page.evaluate((id) => { const a = window.dash.states[id].attributes;
      window.dash.set({ [id]: { state: 'heat_cool', attributes: { ...a, temperature: null, target_temp_low: 19, target_temp_high: 24, hvac_modes: ['off', 'heat', 'cool', 'heat_cool'] } } }); }, cid);
    await until(async () => await sheet.locator('.range .stepper').count() === 2);
    calls.length = 0;
    check('Thermostat sheet: heat_cool shows a Heat to / Cool to range', await sheet.locator('.range .stepper').count() === 2 && /Heat to/.test(await sheet.locator('.range').textContent()));
    await sheet.getByRole('button', { name: /^Lower .* heat to$/ }).click();
    await until(async () => calls.some((c) => c.includes('target_temp_low: 18.5')));
    check('Thermostat sheet: a range change sends both ends', calls.some((c) => c.includes('target_temp_low: 18.5') && c.includes('target_temp_high: 24')), calls.at(-1));
    await page.keyboard.press('Escape'); await settled(page);
    // paused appliance: same amber, no ring
    await page.evaluate(() => window.dash.set({ 'sensor.sample_washer_machine_state': { state: 'pause' } }));
    await settled(page);
    const paused = p.locator('.card.appl-now .acell.paused');
    check('Appliances card: paused is amber with no ring, and says Paused', await paused.count() === 1
      && (await paused.first().evaluate((e) => getComputedStyle(e).boxShadow)) === 'none' && /Paused/.test(await paused.first().textContent()));
    await page.evaluate(() => window.dash.el.go('rooms')); await settled(page);
    const tiles = p.locator('.tile.appl.running, .tile.appl.paused');
    const shadows = await tiles.evaluateAll((els) => els.map((e) => getComputedStyle(e).boxShadow));
    check('Rooms: running and paused appliance tiles have no ring', shadows.length >= 2 && shadows.every((x) => x === 'none'), shadows.join(' | '));
    await page.close();
    const k = await open('?sun=up&user=kiosk', vp);
    await panel(k.page).locator('.warm button.wcell').first().click(); await settled(k.page);
    const ks = panel(k.page).locator('dash-modal');
    check('Thermostat sheet: locked in kid-safe mode', await ks.getByRole('button', { name: /^Raise / }).first().isDisabled() && /Locked/.test(await ks.locator('.stepper').first().textContent()));
    await k.page.close();
  }
}
