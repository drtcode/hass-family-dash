// Screenshots of the dev harness (fixtures from the house). Run `npm run dev` first.
// node scripts/shots.mjs [scale] -> shots/*.png
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const scale = Number(process.argv[2] ?? 1);
const base = 'http://127.0.0.1:5173/';
const morning = '2026-12-11T07:42:00Z'; // the harness runs on GMT
const evening = '2026-12-11T19:55:00Z';

const shots = [
  ['tablet-morning-sample', 1280, 800, `?now=${morning}&sun=up&sample=1`],
  ['tablet-evening-live', 1280, 800, `?now=${evening}&sun=down`],
  ['tablet-climate-kiosk', 1280, 800, `?now=${evening}&sun=down&view=climate&user=kiosk`],
  ['tablet-rooms', 1280, 800, `?now=${evening}&sun=down&view=rooms`],
  ['tablet-rooms-kiosk', 1280, 800, `?now=${morning}&sun=up&view=rooms&user=kiosk`],
  ['phone-rooms', 390, 844, `?now=${morning}&sun=up&view=rooms`],
  ['tablet-security', 1280, 800, `?now=${morning}&sun=up&view=security`],
  ['tablet-media', 1280, 800, `?now=${evening}&sun=down&view=media&playing=1`],
  ['phone-media', 390, 844, `?now=${morning}&sun=up&view=media&playing=1`],
  ['tablet-night-kiosk', 1280, 800, `?now=2026-12-11T23:30:00Z&sun=down&user=kiosk`],
  ['phone-morning-sample', 390, 844, `?now=${morning}&sun=up&sample=1`],
  ['phone-evening-live', 390, 844, `?now=${evening}&sun=down`],
];

mkdirSync('shots', { recursive: true });
const browser = await chromium.launch();
const errors = [];
for (const [name, w, h, qs] of shots) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await page.goto(base + qs, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const overflow = await page.evaluate(() => {
    const host = document.querySelector('family-dash-panel');
    return { scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight, host: !!host };
  });
  await page.screenshot({ path: `shots/${name}.png`, fullPage: !name.startsWith('phone') });
  console.log(name, JSON.stringify(overflow));
  await page.close();
}
await browser.close();
if (errors.length) { console.log('ERRORS:\n' + errors.join('\n')); process.exitCode = 1; }
