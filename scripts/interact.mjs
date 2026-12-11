// Interaction checks against the dev harness (mock hass). Run `npm run dev` first.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = 'http://127.0.0.1:5173/';
const browser = await chromium.launch();
const results = [];
const check = (name, ok, extra = '') => { results.push([ok ? 'PASS' : 'FAIL', name, extra]); };

async function open(qs, viewport = { width: 1280, height: 800 }) {
  const page = await browser.newPage({ viewport });
  const calls = [];
  page.on('console', (m) => { if (m.text().startsWith('[mock] callService')) calls.push(m.text()); });
  await page.goto(base + qs, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  return { page, calls };
}
const panel = (page) => page.locator('family-dash-panel');
async function hold(page, locator, ms) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
  await page.waitForTimeout(500);
}

// 1. Light toggle is optimistic and calls HA
{
  const { page, calls } = await open('?sun=up');
  const tile = panel(page).locator('button.tile.light', { hasText: 'Laundry cabinets' });
  await tile.click();
  check('light turns on at once', (await tile.getAttribute('aria-pressed')) === 'true');
  await page.waitForTimeout(500);
  check('light calls light.turn_on', calls.some((c) => c.includes('light turn_on')), calls.at(-1));
  // 2. Scene
  await panel(page).locator('button.tile', { hasText: 'Evening' }).first().click();
  await page.waitForTimeout(400);
  check('scene calls scene.turn_on', calls.some((c) => c.includes('scene turn_on')));
  await page.close();
}

// 3. Hold-to-unlock: a short press does nothing, a long hold unlocks
{
  const { page, calls } = await open('?sun=up&view=security');
  const btn = panel(page).locator('hold-button').locator('button');
  await hold(page, btn, 300);
  check('short press does not unlock', !calls.some((c) => c.includes('lock unlock')));
  await hold(page, btn, 1500);
  check('long hold unlocks', calls.some((c) => c.includes('lock unlock')));
  const title = await panel(page).locator('#fd').textContent();
  check('door now shows unlocked', /unlocked/.test(title), title);
  await page.close();
}

// 4. Kid-safe: climate locked; grown-up hold unlocks it
{
  const { page, calls } = await open('?sun=down&view=climate&user=kiosk');
  const plus = panel(page).getByRole('button', { name: 'Raise Main floor' });
  check('kid-safe: climate buttons disabled', await plus.isDisabled());
  await hold(page, panel(page).locator('.grown hold-button button'), 2500);
  check('2.5 s grown-up hold is not enough', await plus.isDisabled());
  await hold(page, panel(page).locator('.grown hold-button button'), 4400);
  check('grown-up hold enables climate', !(await plus.isDisabled()));
  await plus.click();
  await page.waitForTimeout(1400);
  check('raise sends climate.set_temperature', calls.some((c) => c.includes('set_temperature')), calls.at(-1));
  await page.close();
}

// 5. Night clock: waking tap presses nothing underneath
{
  const { page, calls } = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk');
  check('night clock shows', await panel(page).locator('.night').isVisible());
  await page.mouse.click(1000, 700); // where the lights sit
  await page.waitForTimeout(500);
  check('waking tap removes night clock', !(await panel(page).locator('.night').count()));
  check('waking tap pressed nothing', calls.length === 0, calls.join(' | '));
  await page.close();
}

// 6. Keyboard: Tab reaches the nav and a hold works with Space
{
  const { page, calls } = await open('?sun=up&view=security');
  await panel(page).locator('hold-button button').focus();
  await page.keyboard.down('Space');
  await page.waitForTimeout(1500);
  await page.keyboard.up('Space');
  await page.waitForTimeout(400);
  check('keyboard hold (Space) unlocks', calls.some((c) => c.includes('lock unlock')));
  await page.close();
}

// 7. Media: pause and volume
{
  const { page, calls } = await open('?sun=up&view=media&playing=1');
  const card = panel(page).locator('section.mcard', { hasText: 'Living room TV' });
  await card.getByRole('button', { name: 'Pause' }).click();
  await page.waitForTimeout(500);
  check('media pause calls media_play_pause', calls.some((c) => c.includes('media_play_pause')));
  check('media button flips to Play', await card.getByRole('button', { name: 'Play' }).isVisible());
  await card.getByRole('button', { name: 'Louder' }).click();
  await page.waitForTimeout(500);
  check('louder sets volume 0.37', calls.some((c) => c.includes('volume_set') && c.includes('0.37')), calls.at(-1));
  await page.close();
}

// 8. Rooms: lights work for kids, switches wait for a grown-up
{
  const { page, calls } = await open('?sun=up&user=kiosk');
  const p = panel(page);
  const outdoor = p.locator('.lights-grid button.tile', { hasText: 'Outdoor' });
  check('kid-safe: switch on Now → Lights disabled', await outdoor.isDisabled());
  await p.getByRole('button', { name: 'Rooms' }).click();
  await p.getByRole('tab', { name: /Outside/ }).click();
  const sw = p.locator('section.room').locator('button.tile', { hasText: 'Outdoor' });
  check('kid-safe: switch disabled in Rooms', await sw.isDisabled());
  await p.getByRole('tab', { name: /Upstairs/ }).click();
  const light = p.locator('section.room', { hasText: 'Laundry room' }).locator('button.tile.light');
  await light.click();
  await page.waitForTimeout(500);
  check('kid-safe: room light still toggles', calls.some((c) => c.includes('light turn_on') && c.includes('laundry_room_cabinets')), calls.at(-1));
  await page.close();
}

// 9. Generic: no settings at all, and no registries (older HA)
for (const [qs, label] of [['?sun=up&config=0', 'no settings'], ['?sun=up&rooms=0', 'no registries']]) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + qs, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const p = panel(page);
  const lights = await p.locator('button.tile.light').count();
  const rooms = await p.getByRole('button', { name: 'Rooms' }).count();
  check(`${label}: renders without errors`, errors.length === 0, errors[0] ?? '');
  check(`${label}: lights found`, lights > 0, `${lights} lights`);
  check(`${label}: Rooms tab ${label === 'no registries' ? 'hidden' : 'shown'}`, label === 'no registries' ? rooms === 0 : rooms === 1);
  if (label === 'no settings') {
    const ppl = await p.locator('.person span').allTextContents();
    check('no settings: people discovered', ppl.length > 0, ppl.join(', '));
  }
  await page.close();
}

// 10. Signed updates: admins see it, the tablet doesn't; a failed check is reported
{
  const { page, calls } = await open('?sun=up&update=v9.9.9');
  const chip = panel(page).locator('.chip', { hasText: 'Update v9.9.9 ready' });
  check('admin sees update ready', await chip.isVisible());
  await hold(page, chip.locator('hold-button button'), 1500);
  await page.waitForTimeout(500);
  check('update calls shell_command with the version', calls.some((c) => c.includes('shell_command family_dash_update') && c.includes('v9.9.9')), calls.at(-1));
  check('failed signature is shown', await panel(page).locator('.chip', { hasText: 'Signature check FAILED' }).isVisible());
  await page.close();
  const kid = await open('?sun=up&update=v9.9.9&user=kiosk');
  check('kiosk sees no update', !(await panel(kid.page).locator('.chip', { hasText: 'Update' }).count()));
  await kid.page.close();
  const old = await open('?sun=up&update=v0.0.1');
  check('older release not offered', !(await panel(old.page).locator('.chip', { hasText: 'Update' }).count()));
  await old.page.close();
}

// 11. The real wall tablet: 1920×1080 at 175% is about 1097×617
{
  const vp = { width: 1097, height: 617 };
  const fits = (page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
  for (const qs of ['?now=2026-12-11T07:42:00Z&sun=up&sample=1', '?now=2026-12-11T19:55:00Z&sun=down']) {
    const { page } = await open(qs, vp);
    check(`1097×617: Now fits without scrolling (${qs.includes('sample') ? 'busy' : 'live'})`, await fits(page));
    await page.close();
  }
  const { page } = await open('?sun=down&sidebar=hidden&user=kiosk&view=climate', vp);
  const rail = await panel(page).locator('nav.rail').evaluate((n) => n.scrollHeight <= n.clientHeight + 1);
  check('1097×617: rail fits, with Exit', rail && await panel(page).locator('hold-button.exit').isVisible());
  const banner = await panel(page).locator('.grown').boundingBox();
  check('1097×617: grown-up banner on screen', !!banner && banner.y + banner.height <= 617);
  await page.close();
  const night = await open('?now=2026-12-11T23:30:00Z&sun=down&user=kiosk', vp);
  const nb = await panel(night.page).locator('.night .nsub').boundingBox();
  check('1097×617: night clock fits', !!nb && nb.y + nb.height <= 617);
  await night.page.close();
}

// 12. Exit to Home Assistant: only where HA hides its sidebar; a 4 s hold
{
  const logs = [];
  const { page } = await open('?sun=up&sidebar=hidden&user=kiosk', { width: 1097, height: 617 });
  page.on('console', (m) => { if (m.text().startsWith('[mock] hass-toggle-menu')) logs.push(m.text()); });
  const exit = panel(page).locator('hold-button.exit button');
  check('Exit sits at the bottom left', (await exit.boundingBox()).y > 617 - 80);
  await hold(page, exit, 1500);
  check('Exit: short hold does nothing', logs.length === 0, logs.join(' | '));
  await hold(page, exit, 4400);
  check('Exit: 4 s hold opens HA sidebar', logs.some((l) => l.includes('{"open":true}')), logs.join(' | '));
  await page.close();
  const docked = await open('?sun=up&user=kiosk', { width: 1097, height: 617 });
  check('Exit hidden when HA shows its sidebar', !(await panel(docked.page).locator('hold-button.exit').count()));
  await docked.page.close();
  const phone = await open('?sun=up&sidebar=hidden&user=kiosk', { width: 390, height: 844 });
  check('Phone: no Exit, keeps the menu button', !(await panel(phone.page).locator('hold-button.exit').count()) && await panel(phone.page).locator('button.menu').isVisible());
  await phone.page.close();
}

// 13. Air quality and media groups
{
  const { page } = await open('?sun=up&view=rooms&air=1');
  const em = panel(page).locator('section.room', { hasText: 'Living room' }).locator('em.aq');
  check('Air quality shows on the room card', (await em.count()) === 2, String(await em.count()));
  check('VOC over 220 ppb says High', (await em.nth(1).textContent()).includes('High'));
  await page.close();
  const m = await open('?sun=up&view=media');
  const heads = await panel(m.page).locator('h2').allTextContents();
  check('Media split into screens, speakers, groups', ['Screens', 'Speakers', 'Speaker groups'].every((h) => heads.includes(h)), heads.join(', '));
  await m.page.close();
}

await browser.close();
for (const r of results) console.log(r.join('  '));
if (results.some((r) => r[0] === 'FAIL')) process.exitCode = 1;
