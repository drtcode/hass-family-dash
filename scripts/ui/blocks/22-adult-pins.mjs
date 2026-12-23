// test:ui block 22: Adult PINs on the kid-safe tablet (the harness's test PIN; never logged)
// Run alone: npm run test:ui -- --only 22
import { check, blockLogs, settled, ready, advance, until, grownUp, padKeys, PIN, NEW_PIN, pinPage, p0, openPad, type } from '../helpers.mjs';
export const title = '22. Adult PINs on the kid-safe tablet (the harness\'s test PIN; never logged)';
export default async function () {
  {
    const { page } = await pinPage('?sun=up&view=climate&user=kiosk&pins=1');
    const p = p0(page);
    const plus = p.getByRole('button', { name: /^Raise / }).first();
    check('PIN: kid-safe shows a PIN button', await p.locator('.grown .gbtn').count() === 1);
    await openPad(page);
    check('PIN: the pad opens', await padKeys(p) === 11);
    await type(page, '1111');
    check('PIN: a wrong PIN says so', (await p.locator('dash-modal .msg').textContent()).includes('Wrong'));
    for (let i = 0; i < 4; i++) await type(page, '1111');
    check('PIN: 5 wrong tries pause the pad', /Try again in \d+ s/.test(await p.locator('dash-modal .msg').textContent()) && await p.locator('dash-modal .key').first().isDisabled());
    check('PIN: still kid-safe', await plus.isDisabled());
    await page.reload({ waitUntil: 'networkidle' });
    await ready(page);
    await openPad(page);
    check('PIN: the pause survives a reload', /Try again in/.test(await p.locator('dash-modal .msg').textContent()));
    await page.keyboard.press('Escape');
    await settled(page);
    await grownUp(page);
    check('PIN: adult mode (another adult) unlocks while the pad is paused', await plus.isEnabled());
    check('Adult bar on Climate too; the PIN row hides', await p.locator('.adultbar').count() === 1 && !(await p.locator('.grown').count()) && /^Adult mode · \S+/.test((await p.locator('.adultbar b').textContent()).trim()));
    await p.locator('.adultbar .abtn', { hasText: 'PINs' }).click();
    await settled(page);
    await p.locator('dash-modal .gbtn', { hasText: 'Reset tries' }).click();
    await settled(page);
    check('PIN: an adult can reset the tries', !(await p.locator('dash-modal .gbtn', { hasText: 'Reset tries' }).count()));
    await page.keyboard.press('Escape');
    await p.locator('.adultbar .abtn.lock').click();
    await settled(page);
    check('PIN: Lock relocks', await plus.isDisabled());
    await openPad(page);
    await type(page, PIN);
    check('PIN: the right PIN unlocks, no hold', await plus.isEnabled() && !(await p.locator('dash-modal').count()));
    check('PIN: the amber bar names the adult', /Adult mode · \S+/.test(await p.locator('.adultbar').textContent()));
    // An adult clears another adult's PIN
    await p.locator('.adultbar .abtn', { hasText: 'PINs' }).click();
    await settled(page);
    const before = await p.locator('dash-modal .pins li', { hasText: /PIN set/ }).count();
    await p.locator('dash-modal .pins li', { hasText: /PIN set/ }).first().locator('.gbtn', { hasText: 'Clear' }).click();
    await settled(page);
    const after = await p.locator('dash-modal .pins li', { hasText: /PIN set/ }).count();
    check('PIN: an adult can clear a PIN', before === 1 && after === 0, `${before} → ${after} ${await p.locator('dash-modal .msg').textContent()} ${await p.locator('dash-modal').count()}`);
    await page.close();
  }
  {
    // First-time set: only inside an admin's setup window (no hold); then enter + confirm unlocks
    const { page } = await pinPage('?sun=up&view=climate&user=kiosk', { width: 1097, height: 617 });
    const p = p0(page);
    const plus = p.getByRole('button', { name: /^Raise / }).first();
    check('L: no hold buttons on the kid-safe pages', !(await p.locator('.grown hold-button').count()));
    await p.locator('.grown .gbtn').first().click(); await settled(page);
    check('PIN: first run says an admin can allow setup', /No PINs yet\. An admin can allow PIN setup/.test(await p.locator('dash-modal').textContent()) && !(await p.locator('dash-modal hold-button').count()));
    await page.keyboard.press('Escape'); await settled(page);
    await openPad(page);
    check('PIN: no PIN and no setup window → no pad, no hold', !(await p.locator('dash-modal .key').count()) && !(await p.locator('dash-modal hold-button').count())
      && /admin can allow PIN setup/.test(await p.locator('dash-modal').textContent()));
    await page.keyboard.press('Escape'); await settled(page);
    const nonce = (n) => `nonce-${n}-${Date.now()}`;
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now(), forMs: 600000 } }), nonce('a'));
    await settled(page);
    check('PIN: setup open shows an amber note with time left', /PIN setup open · \d+:\d\d left/.test(await p.locator('.grown .setupnote').textContent() ?? ''));
    await openPad(page);
    check('PIN: inside the window, straight to a new PIN (no hold)', (await p.locator('dash-modal .prompt').textContent()).startsWith('New PIN'));
    await type(page, NEW_PIN);
    await type(page, '9999');
    check('PIN: a mismatch starts again', (await p.locator('dash-modal .msg').textContent()).includes('match'));
    await type(page, NEW_PIN);
    await type(page, NEW_PIN);
    check('PIN: set + confirm unlocks', await plus.isEnabled());
    await p.locator('.adultbar .abtn.lock').click(); await settled(page);
    const noPins = () => page.evaluate(() => window.dash.el.savePins({ v: 1, pins: {}, lock: { fails: 0, until: 0 } }));
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now(), forMs: 0 } }), nonce('b'));
    await settled(page);
    await noPins();
    await openPad(page);
    check('PIN: after "Close PIN setup now", no new PINs', !(await p.locator('dash-modal .key').count()) && !(await p.locator('.grown .setupnote').count()));
    await page.keyboard.press('Escape'); await settled(page);
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now() - 20 * 60000, forMs: 600000 } }), nonce('c'));
    await settled(page);
    check('PIN: a stale setup record (over 15 min old) is ignored', !(await p.locator('.grown .setupnote').count()));
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now(), forMs: 600000 } }), nonce('d'));
    await settled(page);
    await page.evaluate(() => { const el = window.dash.el; el.setupWin = { ...el.setupWin, until: Date.now() - 1 }; }); // the 10 minutes pass
    await advance(page, 1300); // page time: the setup window's own tick sees it expire
    await openPad(page);
    check('PIN: not offered after the window expires', !(await p.locator('dash-modal .key').count()) && !(await p.locator('.grown .setupnote').count()));
    await page.keyboard.press('Escape'); await settled(page);
    // Reset: clears the PINs and the cool-down once
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { setup: { nonce: nn, at: Date.now(), forMs: 600000 } }), nonce('e'));
    await settled(page);
    await openPad(page); await type(page, PIN); await type(page, PIN);
    await p.locator('.adultbar .abtn.lock').click(); await settled(page);
    await openPad(page);
    for (let i = 0; i < 5; i++) await type(page, '1111');
    await page.keyboard.press('Escape'); await settled(page);
    const resetRec = { ...JSON.parse(await page.evaluate(() => localStorage.getItem('mock-system-data')))['family-dash-pin-admin'], reset: { id: `reset-${Date.now()}`, at: Date.now() } };
    await page.evaluate((r) => window.dash.sysSet('family-dash-pin-admin', r), resetRec);
    await settled(page);
    const rec = await page.evaluate(() => window.dash.el.pins);
    check('PIN: an admin reset clears the PINs and the cool-down', Object.keys(rec.pins).length === 0 && rec.lock.fails === 0 && !!rec.resetSeen, JSON.stringify({ n: Object.keys(rec.pins).length, f: rec.lock.fails }));
    await page.evaluate((nn) => window.dash.sysSet('family-dash-pin-admin', { ...JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-pin-admin'], setup: { nonce: nn, at: Date.now(), forMs: 600000 } }), nonce('f'));
    await settled(page);
    await openPad(page); await type(page, PIN); await type(page, PIN);
    await p.locator('.adultbar .abtn.lock').click(); await settled(page);
    await page.evaluate((r) => window.dash.sysSet('family-dash-pin-admin', r), { ...resetRec, setup: undefined }); // the same reset again
    await settled(page);
    check('PIN: the same reset does not clear again (one-shot)', Object.keys((await page.evaluate(() => window.dash.el.pins)).pins).length === 1);
    await page.close();
    const { page: pg2 } = await pinPage('?sun=up&view=climate&user=kiosk&pins=1', { width: 1097, height: 617 });
    await openPad(pg2);
    const fit = await p0(pg2).locator('dash-modal').evaluate((m) => {
      const b = m.shadowRoot.querySelector('.body');
      return { inner: b.scrollHeight <= b.clientHeight + 1 };
    });
    check('PIN: pad fits 1097×617, no inner scroll', fit.inner);
    await pg2.close();
  }
  {
    // The fake clock runs on by itself, so a slow machine spends page time between the PIN and the checks. A 20 s limit leaves room for that:
    // 6 s of drift is still before the limit when the first check reads, and any drift after it only ends adult mode sooner.
    const { page } = await pinPage('?sun=up&view=climate&user=kiosk&pins=1&adultms=20000');
    const plus = p0(page).getByRole('button', { name: /^Raise / }).first();
    await openPad(page);
    await type(page, PIN);
    const was = await plus.isEnabled();
    await advance(page, 14000); // page time: 6 s before the limit
    const before = await page.evaluate(() => window.dash.el.adultActive);
    check('PIN: adult mode is still on just before the limit', was && before && await plus.isEnabled());
    await advance(page, 6000 + 5000 + 500); // page time: the limit, one 5 s idle tick, and 500 ms
    check('PIN: adult mode ends when idle', await page.evaluate(() => window.dash.el.adultBy === null) && await plus.isDisabled());
    await page.close();
  }
  // I-085: PINs and Lock in the amber bar have a 56 px tap area, without a taller bar (D18)
  for (const vp of [{ width: 1097, height: 617 }, { width: 390, height: 844 }]) {
    const { page } = await pinPage('?sun=up&user=kiosk&sidebar=hidden', vp);
    const p = p0(page);
    await grownUp(page);
    const taps = await p.locator('.adultbar .abtn').evaluateAll((bs) => bs.map((b) => { const s = getComputedStyle(b, '::after'); return b.offsetHeight - parseFloat(s.top) - parseFloat(s.bottom); }));
    check(`PIN (${vp.width}): PINs and Lock have a 56 px tap area`, taps.length === 2 && taps.every((t) => t === 56), taps.join(' '));
    if (vp.width > 760) check(`PIN (${vp.width}): Now doesn't scroll`, await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    const bar = await p.locator('.adultbar').boundingBox(), lock = await p.locator('.adultbar .abtn.lock').boundingBox();
    await page.mouse.click(lock.x + lock.width / 2, bar.y + bar.height + 5);
    await settled(page);
    check(`PIN (${vp.width}): a tap 5 px below the bar, under Lock, locks`, !(await p.locator('.adultbar').count()), JSON.stringify({ bar, lock }));
    await page.close();
  }
  {
    const { page } = await pinPage('?sun=up&view=climate');
    check('PIN: an adult user sees no pad', !(await p0(page).locator('.grown').count()) && await p0(page).getByRole('button', { name: /^Raise / }).first().isEnabled());
    await page.close();
  }
  { // I-128: wrong tries made while disconnected are kept and stored, and nothing kept outlives a "Reset tries" made elsewhere.
    const { page } = await pinPage('?sun=up&view=climate&user=kiosk&pins=1', { width: 1097, height: 617 });
    const p = p0(page);
    const stored = () => page.evaluate(async () => (await window.dash.el.hass.callWS({ type: 'frontend/get_user_data', key: 'family-dash-pins' })).value);
    const socket = async (up) => { await page.evaluate((u) => window.dash.socket(u), up); await settled(page); };
    const drop = async () => { // the harness's socket(false) alone doesn't refuse a write; socket(true) replaces el.hass, which ends this
      await socket(false);
      await page.evaluate(() => { window.dash.el.hass.callWS = () => Promise.reject(new Error('Connection lost')); });
    };
    const lock = async () => { await p.locator('.adultbar .abtn.lock').click(); await settled(page); };

    await drop();
    await openPad(page);
    for (let i = 0; i < 5; i++) await type(page, '1111');
    await page.keyboard.press('Escape'); await settled(page);
    await socket(true);
    check('PIN: 5 wrong tries while disconnected are stored once the connection is back', await until(async () => (await stored())?.lock.fails === 5) && (await stored()).lock.until > 0, JSON.stringify((await stored())?.lock));
    await openPad(page);
    check('PIN: and the pad is paused', /Too many tries/.test(await p.locator('dash-modal .msg').textContent()));
    await page.keyboard.press('Escape'); await settled(page);

    // A count of 2 stored, then the right PIN while writes are refused: the count is 0 here and the save fails.
    await page.evaluate(async () => { const el = window.dash.el; await el.savePins({ ...el.pins, lock: { fails: 2, until: 0 } }); });
    await drop();
    await openPad(page); await type(page, PIN);
    await lock();
    await socket(true);
    check('PIN: once the stored tries cover this screen’s, nothing is left to keep', await until(() => page.evaluate(() => window.dash.el.pinsUnsaved === false)), await page.evaluate(() => String(window.dash.el.pinsUnsaved)));
    await page.evaluate(async () => { // "Reset tries" on another screen: written past this one's panel
      const h = window.dash.el.hass;
      const { value } = await h.callWS({ type: 'frontend/get_user_data', key: 'family-dash-pins' });
      await h.callWS({ type: 'frontend/set_user_data', key: 'family-dash-pins', value: { ...value, lock: { fails: 0, until: 0 } } });
    });
    await openPad(page);
    check('PIN: a reset made elsewhere stands, here and stored', await until(() => page.evaluate(() => window.dash.el.pins.lock.fails === 0)) && (await stored()).lock.fails === 0, JSON.stringify([await page.evaluate(() => window.dash.el.pins.lock), (await stored()).lock]));
    await page.close();
  }
  check('PIN: never in the console', !blockLogs().some((l) => l.includes(PIN) || l.includes(NEW_PIN)));
}
