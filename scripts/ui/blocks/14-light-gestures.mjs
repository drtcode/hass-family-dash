// test:ui block 14: Gestures on light tiles: slide dims, a still press opens details, a vertical move does nothing
// Run alone: npm run test:ui -- --only 14
import { check, settled, open, panel, firstLight, firstDimmer, hold } from '../helpers.mjs';
export const title = '14. Gestures on light tiles: slide dims, a still press opens details, a vertical move does nothing';
export default async function () {
  for (const vp of [{ width: 1280, height: 800 }, { width: 1097, height: 617 }]) {
    const tag = `${vp.width}`;
    const { page, calls } = await open('?sun=up', vp);
    const p = panel(page);
    const lamp = firstDimmer(p.locator('.lights-grid'));
    const b = await lamp.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(b.x + b.width / 2 - i * 10, b.y + b.height / 2); await settled(page); }
    await page.mouse.up();
    await settled(page);
    check(`${tag}: slide dims (brightness_pct)`, calls.some((c) => c.includes('light turn_on') && c.includes('brightness_pct')), calls.at(-1));
    check(`${tag}: slide does not also toggle`, !calls.some((c) => c.includes('light turn_off')), calls.join(' | '));
    calls.length = 0;
    const cab = await firstLight(p.locator('.lights-grid'));
    check(`${tag}: a light is on offer for the press checks`, cab !== null);
    await hold(page, cab, 650);
    check(`${tag}: 0.6 s press opens details`, await p.locator('dash-modal').count() === 1);
    check(`${tag}: long press does not toggle`, calls.length === 0, calls.join(' | '));
    await page.keyboard.press('Escape');
    await settled(page);
    check(`${tag}: Esc closes the sheet`, await p.locator('dash-modal').count() === 0);
    const c2 = await cab.boundingBox();
    await page.mouse.move(c2.x + c2.width / 2, c2.y + c2.height / 2);
    await page.mouse.down();
    await page.mouse.move(c2.x + c2.width / 2, c2.y + c2.height / 2 + 30, { steps: 4 });
    await settled(page);
    await page.mouse.up();
    await settled(page);
    check(`${tag}: vertical move fires nothing`, calls.length === 0 && await p.locator('dash-modal').count() === 0, calls.join(' | '));
    await page.close();
  }
}
