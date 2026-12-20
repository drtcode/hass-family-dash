// test:ui block 17: A newer install on the server: the idle screen reloads itself, once
// Run alone: npm run test:ui -- --only 17
import { base, check, advance, browser } from '../helpers.mjs';
export const title = '17. A newer install on the server: the idle screen reloads itself, once';
export default async function () {
  {
    const logs = [];
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('console', (m) => { if (m.text().startsWith('[mock] reload')) logs.push(m.text()); });
    await page.goto(base + '?sun=up&served=v9.9.9', { waitUntil: 'networkidle' });
    await advance(page, 11_500); // page time: the idle screen checks for a newer install
    check('Idle screen reloads to the newer install', logs.length === 1 && logs[0].includes('v9.9.9'), logs.join(' | '));
    await page.close();
  }
}
