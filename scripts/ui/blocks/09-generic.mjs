// test:ui block 9: Generic: no settings at all, and no registries (older HA)
// Run alone: npm run test:ui -- --only 9
import { base, check, panel, ready, browser } from '../helpers.mjs';
export const title = '9. Generic: no settings at all, and no registries (older HA)';
export default async function () {
  for (const [qs, label] of [['?sun=up&config=0', 'no settings'], ['?sun=up&rooms=0', 'no registries']]) {
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', (e) => errors.push(String(e)));
    // Chromium logs a failed load as a console error without naming the file, so failed answers are read from the response instead.
    // A missing cal_<id>.json is not one: the harness takes it as an empty calendar (a house snapshot may lack a calendar's file).
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400 && !/\/fixtures\/cal_[^/]*\.json$/.test(r.url())) errors.push(`${r.status()} ${r.url()}`); });
    await page.goto(base + qs, { waitUntil: 'networkidle' });
    await ready(page);
    const p = panel(page);
    const lights = await p.locator('button.tile.light').count();
    const rooms = await p.getByRole('button', { name: 'Rooms' }).count();
    check(`${label}: renders without errors`, errors.length === 0, errors[0] ?? '');
    // With no registries no light is in a room, and Now's Lights card lists only lights in a room (unless the house settings name them)
    check(`${label}: lights found`, label === 'no registries' || lights > 0, `${lights} lights`);
    check(`${label}: Rooms tab ${label === 'no registries' ? 'hidden' : 'shown'}`, label === 'no registries' ? rooms === 0 : rooms === 1);
    if (label === 'no settings') {
      const ppl = await p.locator('.person span').allTextContents();
      check('no settings: people discovered', ppl.length > 0, ppl.join(', '));
    }
    await page.close();
  }
}
