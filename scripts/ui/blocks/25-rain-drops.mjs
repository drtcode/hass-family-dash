// test:ui block 25: Rain drops
// Run alone: npm run test:ui -- --only 25
import { check, settled, open, panel } from '../helpers.mjs';
export const title = '25. Rain drops';
export default async function () {
  {
    const { page } = await open('?sun=up&rain=1');
    const p = panel(page);
    const card = await p.locator('section.card.fc .drops[role="img"]').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.querySelectorAll('svg').length]));
    check('Drops: the card shows filled drops with the amount spoken', card.length >= 4 && card.some(([l, n]) => l === 'Light rain, 0.8 mm' && n === 2), JSON.stringify(card));
    check('Drops: the card has no empty slots', !(await p.locator('section.card.fc .drops svg.off').count()));
    await p.locator('section.card.fc').click();
    await settled(page);
    const slots = await p.locator('dash-modal .hours24 .drops').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.querySelectorAll('svg.on').length, e.querySelectorAll('svg').length]));
    check('Drops: the sheet shows 5 slots, filled by band', slots.length >= 6 && slots.every(([, , n]) => n === 5) && slots.some(([l, on]) => /^Very heavy rain, 55 mm/.test(l) && on === 5), JSON.stringify(slots.slice(0, 8)));
    const days = await p.locator('dash-modal .drow .drops').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    check('Drops: daily totals use daily bands', days.includes('Heavy rain, 32.2 mm') && days.includes('Light rain, 7.1 mm'), days.join(' | '));
    check('Drops: no hard-coded "mm" text left in the week', !/\d mm/.test(await p.locator('dash-modal .days').innerText()));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&rain=1&rainunit=in');
    const p = panel(page);
    await p.locator('section.card.fc').click();
    await settled(page);
    const days = await p.locator('dash-modal .drow .drops').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    check('Drops: inches are read as inches', days.some((l) => / in$/.test(l)) && days.includes('Very heavy rain, 7.1 in'), days.join(' | '));
    await page.close();
  }
  {
    const { page } = await open('?sun=up&rain=1', { width: 1097, height: 617 });
    check('Drops: Now still fits 1097×617', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await page.close();
  }
}
