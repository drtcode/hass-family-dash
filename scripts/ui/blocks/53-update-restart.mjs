// test:ui block 53: Hold to update installs and checks; Home Assistant restarts only on Hold to restart (I-063).
// Harness flags: ?update_ok=1&update_ha=1, ?hafiles=old|restart|other, &checkcfg=, &restartha=, &undo=fail (src/dev/harness.ts).
// Run alone: npm run test:ui -- --only 53
import { base, browser, check, settled, ready, panel, hold, lockDoor, advance, until } from '../helpers.mjs';
export const title = '53. Hold to update installs and checks; only Hold to restart restarts Home Assistant';
export const parts = 3; // run side by side; each section says its part
export default async function (part) {
  const TITLE = 'Restart Home Assistant to finish the update';
  const UPDATE = '?sun=up&update=v9.9.9&update_ok=1&update_ha=1';
  const T = { width: 1280, height: 800 };
  /** One house (a browser context): `page(qs)` opens a screen in it. `calls` lists the service calls of every screen, in order. */
  const house = async () => {
    const ctx = await browser.newContext({ viewport: T });
    const calls = [];
    let opened = 0;
    const page = async (qs, viewport = T) => {
      const pg = await ctx.newPage();
      pg.__clock = opened++ === 0;
      await pg.setViewportSize(viewport);
      pg.on('console', (m) => {
        const t = m.text();
        const hit = /^\[mock\] callService (\S+) (\S+)(?: \{version: ([^}]*)\})?/.exec(t);
        if (!hit) return;
        const [, domain, service, word] = hit;
        if (domain === 'shell_command') { if (word !== 'status') calls.push(`updater ${word}`); }
        else if (domain === 'homeassistant') calls.push(service);
      });
      await pg.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(pg);
      return pg;
    };
    return { page, calls };
  };
  const open1 = async (qs, viewport) => { const h = await house(); const page = await h.page(qs, viewport); await lockDoor(page); return { page, calls: h.calls, house: h }; };
  const chip = (page, text) => panel(page).locator('.strip .chip', { hasText: text });
  const restartChip = (page) => chip(page, TITLE);
  const stripText = async (page) => ((await panel(page).locator('.strip, .allclear').textContent()) ?? '').replace(/\s+/g, ' ');
  const holdChip = async (page, text) => hold(page, chip(page, text).locator('hold-button button'), 1500);
  const openSettings = async (page) => { await panel(page).locator('button.gear').click(); await settled(page); };
  const sheet = (page) => panel(page).locator('dash-modal .setsheet');
  /** Marks this load, so `reloaded` can tell the next one. */
  const mark = (page) => page.evaluate(() => { window.__mark = true; });
  const reloaded = async (page) => {
    const ok = await until(() => page.evaluate(() => !window.__mark && !!document.querySelector('family-dash-panel')?.shadowRoot?.childElementCount), 8000);
    await settled(page);
    await lockDoor(page);
    return ok;
  };
  const order = (calls, want) => calls.join(', ') === want;
  const says = (page, words) => until(async () => (await stripText(page)).includes(words), 6000);

  if (part(1)) { // Hold to update, the check passes: reload, no restart, then the notice on Now and in Settings
    const h = await open1(UPDATE);
    const { page, calls } = h;
    await mark(page);
    await holdChip(page, 'Update v9.9.9 ready');
    check('update: "Installed v9.9.9. Reloading…"', await says(page, 'Installed v9.9.9. Reloading…'), await stripText(page));
    check('update: the page reloads', await reloaded(page));
    check('update: calls the updater and check_config, never restart', order(calls, 'updater v9.9.9, check_config'), calls.join(', '));
    check('update: then the restart notice is on Now, with its hold', await until(async () => await restartChip(page).locator('hold-button').count() === 1), await stripText(page));
    check('update: the notice says what a restart costs', (await restartChip(page).textContent()).includes('Automations stop for about a minute.'));
    await openSettings(page);
    const s = sheet(page);
    check('update: the notice is in Settings → Updates', (await s.locator('.restartrow .setmsg').textContent()).includes(TITLE) && await s.locator('.restartrow hold-button').count() === 1);
    check('update: and takes the place of the installer line', await s.locator('.instline').count() === 0);
    await mark(page); await page.reload({ waitUntil: 'networkidle' }); await ready(page); await lockDoor(page);
    check('notice: still there after a reload', await until(async () => await restartChip(page).count() === 1));
    const second = await h.house.page('?sun=up&update=v0.0.1');
    await lockDoor(second);
    check('notice: and on a second admin screen', await until(async () => await restartChip(second).count() === 1));
    await second.evaluate(() => window.dash.set({ 'sensor.family_dash_latest': { state: 'v99.0.0' } }));
    await settled(second);
    check('newer release while a restart waits: Now shows only Hold to update', await chip(second, 'Update v99.0.0 ready').count() === 1 && await restartChip(second).count() === 0, await stripText(second));
    await openSettings(second);
    check('newer release while a restart waits: Settings shows both', await sheet(second).locator('.updrow:not(.restartrow) hold-button').count() === 1 && await sheet(second).locator('.restartrow hold-button').count() === 1);
  }

  if (part(1)) { // Settings: the muted line under Hold to update
    const { page } = await open1(UPDATE);
    await openSettings(page);
    check('Settings: under Hold to update, "Home Assistant doesn’t restart until you say so."', (await sheet(page).locator('.updnote').textContent()) === 'Home Assistant doesn’t restart until you say so.');
  }

  // The check says no
  if (part(1)) for (const [flag, words, want] of [
    ['&checkcfg=fail', 'Update taken back: Home Assistant found a problem in its configuration. The old version is back.', 'updater v9.9.9, check_config, updater undo, check_config'],
    ['&checkcfg=fail2', 'Home Assistant’s configuration has a problem that isn’t from this update. The old version is back. Fix it, then update again.', 'updater v9.9.9, check_config, updater undo, check_config'],
  ]) {
    const { page, calls } = await open1(UPDATE + flag);
    await mark(page);
    await holdChip(page, 'Update v9.9.9 ready');
    check(`${flag}: the page reloads`, await reloaded(page));
    check(`${flag}: undo, checked again, no restart`, order(calls, want), calls.join(', '));
    check(`${flag}: the message is on the next page`, await says(page, words), await stripText(page));
    check(`${flag}: no Hold to restart`, await restartChip(page).count() === 0);
    await chip(page, words).click(); await settled(page);
    check(`${flag}: a tap hides it`, await chip(page, words).count() === 0);
    await mark(page); await page.reload({ waitUntil: 'networkidle' }); await ready(page);
    check(`${flag}: shown once: gone after another reload`, !(await stripText(page)).includes(words));
  }

  if (part(1)) { // Undo fails
    const { page, calls } = await open1(`${UPDATE}&checkcfg=fail&undo=fail`);
    await holdChip(page, 'Update v9.9.9 ready');
    const words = 'Home Assistant can’t restart: its configuration has a problem. See its logs.';
    check('undo fails: says so', await says(page, words), await stripText(page));
    check('undo fails: nothing more, no restart', order(calls, 'updater v9.9.9, check_config, updater undo'), calls.join(', '));
  }

  if (part(1)) { // The connection drops during the check
    const { page, calls } = await open1(`${UPDATE}&checkcfg=lost`);
    await mark(page);
    await holdChip(page, 'Update v9.9.9 ready');
    check('lost check: "Lost the connection. The update isn’t finished."', await says(page, 'Lost the connection. The update isn’t finished.'), await stripText(page));
    check('lost check: the page reloads when the connection is back', await reloaded(page));
    check('lost check: no undo, no restart', order(calls, 'updater v9.9.9, check_config'), calls.join(', '));
    check('lost check: then the restart notice', await until(async () => await restartChip(page).count() === 1), await stripText(page));
  }

  if (part(1)) { // An install that needs no restart
    const { page, calls } = await open1('?sun=up&update=v9.9.9&update_ok=1');
    await mark(page);
    await holdChip(page, 'Update v9.9.9 ready');
    check('no restart line: reloads', await reloaded(page));
    check('no restart line: no check, no restart', order(calls, 'updater v9.9.9'), calls.join(', '));
    check('no restart line: no Hold to restart', await restartChip(page).count() === 0);
  }

  if (part(1)) { // Hold to restart: the check passes
    const { page, calls } = await open1('?sun=up&hafiles=restart');
    check('restart: the notice', await until(async () => await restartChip(page).count() === 1), await stripText(page));
    await mark(page);
    await holdChip(page, TITLE);
    check('restart: "Restarting Home Assistant. Back in about a minute."', await says(page, 'Restarting Home Assistant. Back in about a minute.'), await stripText(page));
    check('restart: reloads when Home Assistant is back', await reloaded(page));
    check('restart: check_config, then restart', order(calls, 'check_config, restart'), calls.join(', '));
    check('restart: the notice is gone', await restartChip(page).count() === 0);
  }

  if (part(1)) { // Home Assistant says no to the restart
    const { page, calls } = await open1('?sun=up&hafiles=restart&restartha=refuse');
    await until(async () => await restartChip(page).count() === 1);
    await holdChip(page, TITLE);
    check('refused: "can’t restart right now"', await says(page, 'Home Assistant can’t restart right now. Try again in a few minutes.'), await stripText(page));
    check('refused: no undo', order(calls, 'check_config, restart'), calls.join(', '));
    check('refused: the notice stays', await restartChip(page).count() === 1);
  }

  if (part(2)) { // The connection drops as it restarts
    const { page, calls } = await open1('?sun=up&hafiles=restart&restartha=lost');
    await until(async () => await restartChip(page).count() === 1);
    await mark(page);
    await holdChip(page, TITLE);
    check('lost restart: counts as restarting', await says(page, 'Restarting Home Assistant. Back in about a minute.'), await stripText(page));
    check('lost restart: reloads when back', await reloaded(page));
    check('lost restart: no undo', order(calls, 'check_config, restart'), calls.join(', '));
  }

  if (part(2)) { // The connection drops and nothing restarts: Home Assistant's frontend answers as if the restart had worked
    const { page } = await open1('?sun=up&hafiles=restart&restartha=drop');
    await until(async () => await restartChip(page).count() === 1);
    await mark(page);
    await holdChip(page, TITLE);
    await says(page, 'Restarting Home Assistant.');
    await page.evaluate(() => window.dash.socket(true));
    check('dropped, not restarted: reloads when the connection is back', await reloaded(page));
    check('dropped, not restarted: Hold to restart is still there', await until(async () => await restartChip(page).locator('hold-button').count() === 1), await stripText(page));
  }

  if (part(2)) { // The connection drops during the install: the updater goes on, so nothing says it didn't
    const { page } = await open1('?sun=up&update=v9.9.9&update_ok=lost');
    await mark(page);
    await holdChip(page, 'Update v9.9.9 ready');
    check('lost install: "Lost the connection. The update isn’t finished."', await says(page, 'Lost the connection. The update isn’t finished.'), await stripText(page));
    check('lost install: never "Update not installed"', !(await panel(page).textContent()).includes('Update not installed'));
    check('lost install: the page reloads when the connection is back', await reloaded(page));
  }

  if (part(2)) { // It doesn't come back
    const { page } = await open1('?sun=up&hafiles=restart&restartha=never');
    await until(async () => await restartChip(page).count() === 1);
    await holdChip(page, TITLE);
    await says(page, 'Restarting Home Assistant.');
    await advance(page, 5 * 60_000 + 1000);
    check('not back in 5 minutes: says so', await says(page, 'Home Assistant isn’t back yet. Check it before you try again.'), await stripText(page));
  }

  if (part(2)) { // A browser closed before the check, then Hold to restart finds a problem
    const { page, calls } = await open1('?sun=up&hafiles=restart&checkcfg=fail');
    await until(async () => await restartChip(page).count() === 1);
    await mark(page);
    await holdChip(page, TITLE);
    check('unchecked files: reloads', await reloaded(page));
    check('unchecked files: undo, no restart', order(calls, 'check_config, updater undo, check_config'), calls.join(', '));
    check('unchecked files: says the update was taken back', await says(page, 'Update taken back'), await stripText(page));
  }

  if (part(2)) { // A restart that changes nothing: no Hold to restart again, the installer line instead
    const { page } = await open1('?sun=up&hafiles=restart&restartha=same');
    await until(async () => await restartChip(page).count() === 1);
    await mark(page);
    await holdChip(page, TITLE);
    await reloaded(page);
    check('same files after the restart: no Hold to restart', await until(async () => await restartChip(page).count() === 0));
    await openSettings(page);
    check('same files after the restart: the installer line, saying they don’t match', await until(async () => (await sheet(page).locator('.instwhy').textContent()) === 'The dashboard and its files in Home Assistant don’t match. Run this one.') && await sheet(page).locator('.restartrow').count() === 0);
  }

  if (part(2)) { // A restart from elsewhere that loads the files
    const { page } = await open1('?sun=up&hafiles=restart');
    await until(async () => await restartChip(page).count() === 1);
    await page.evaluate(() => window.dash.haRestart());
    await advance(page, 2000);
    check('restarted elsewhere: the notice goes', await until(async () => await restartChip(page).count() === 0), await stripText(page));
  }

  if (part(2)) { // Disconnected: the hold is off; the notice replaces the older-package text in Movies & TV
    const { page } = await open1('?sun=up&hafiles=restart&arr=1&arrold=032');
    await until(async () => await restartChip(page).count() === 1);
    await openSettings(page);
    const s = sheet(page);
    check('arr + restart: Movies & TV says to restart, not to run the installer line', await s.locator('.arrnew').count() === 0 && (await s.locator('.arrwait').textContent()).includes(TITLE) && await s.locator('.instline').count() === 0);
    await page.evaluate(() => window.dash.socket(false)); await settled(page);
    check('disconnected: the notice stays and both holds are off', await s.locator('.restartrow hold-button button').isDisabled() && await restartChip(page).locator('hold-button button').isDisabled());
    await page.evaluate(() => window.dash.socket(true)); await settled(page);
    check('connected again: the hold is back', await until(async () => await s.locator('.restartrow hold-button button').isEnabled()));
  }

  if (part(2)) { // The strip's holds are 56 px high on the wall tablet, in Now and in Notices, and 48 px on a phone (D18)
    for (const [size, want] of [[{ width: 1097, height: 617 }, 56], [{ width: 390, height: 844 }, 48]]) {
      const { page } = await open1('?sun=up&hafiles=restart', size);
      /** Each hold's height; 0 when it sticks out of its chip. */
      const high = async (chips) => Promise.all((await chips.locator('hold-button button').all()).map((b) => b.evaluate((el) => {
        const inner = el.getBoundingClientRect(), chip = el.getRootNode().host.closest('.chip').getBoundingClientRect();
        return inner.top >= chip.top && inner.bottom <= chip.bottom ? Math.round(inner.height) : 0;
      })));
      await until(async () => await panel(page).locator('.chip hold-button').count() > 0);
      const now = await high(panel(page).locator('.strip:not(.col) .chip'));
      const more = panel(page).locator('.strip .chip.smore');
      if (await more.count()) { await more.click(); await settled(page); }
      const sheetHolds = await high(panel(page).locator('dash-modal .strip.col .chip'));
      const all = [...now, ...sheetHolds];
      check(`${size.width} wide: every hold in the strip and in Notices is at least ${want} px high`, all.length > 0 && all.every((h) => h >= want) && (want === 56 || all.every((h) => h < 56)), `Now ${now.join(' ')}; Notices ${sheetHolds.join(' ')}`);
    }
  }

  if (part(3)) for (const grade of ['up', 'down']) for (const [what, flag, label] of [['restart', 'hafiles=restart', 'Hold to restart'], ['update', 'update=v9.9.9', 'Hold to update']]) { // I-075: a hold shows as a button
    const day = grade === 'up' ? 'day' : 'evening';
    /** The hold's own colour, the colour behind it (through slots and shadow roots), and what --well and --card are here. */
    const look = (locator) => locator.evaluate((host) => {
      const token = (name) => { // the token as a computed colour (the build may shorten #FFFFFF to #fff)
        const probe = host.getRootNode().appendChild(document.createElement('i'));
        probe.style.color = getComputedStyle(host).getPropertyValue(name).trim();
        const colour = getComputedStyle(probe).color;
        probe.remove();
        return colour;
      };
      let behind = '';
      for (let el = host; el && !behind; el = el.assignedSlot ?? el.parentElement ?? el.getRootNode().host) {
        const bg = el === host ? 'rgba(0, 0, 0, 0)' : getComputedStyle(el).backgroundColor;
        if (bg !== 'rgba(0, 0, 0, 0)') behind = bg;
      }
      return { own: getComputedStyle(host.shadowRoot.querySelector('button')).backgroundColor, behind, well: token('--well'), card: token('--card') };
    });
    const shaped = async (where, locator) => {
      const there = await until(async () => await locator.count() > 0);
      const l = there ? await look(locator.first()) : {};
      check(`${label}, ${day}, ${where}: the hold is --well and stands out from what is behind it`, there && l.own === l.well && l.own !== l.behind, JSON.stringify(l));
    };
    const holdIn = (chips) => chips.filter({ hasText: what === 'restart' ? TITLE : 'Update v9.9.9 ready' }).locator(`hold-button[label="${label}"]`);
    const { page } = await open1(`?sun=${grade}&${flag}`);
    await shaped('on Now', holdIn(panel(page).locator('.strip:not(.col) .chip')));
    await openSettings(page);
    await shaped('in Settings', sheet(page).locator(`hold-button[label="${label}"]`));
    await page.keyboard.press('Escape'); await settled(page);
    // A red chip is not --card, so its hold keeps --card.
    await page.evaluate(() => { const id = Object.keys(window.dash.states).find((k) => k.startsWith('lock.')); window.dash.set({ [id]: { state: 'unlocked' } }); });
    await settled(page);
    const alert = panel(page).locator('.strip:not(.col) .chip.alert hold-button');
    const there = await until(async () => await alert.count() > 0);
    const a = there ? await look(alert.first()) : {};
    check(`${label}, ${day}: a red chip's hold is still --card`, there && a.own === a.card, JSON.stringify(a));
    // More than three notices: the rest, and every hold, are in Notices.
    const busy = await open1(`?sun=${grade}&${flag}&appliances=1&batteries=long`);
    await panel(busy.page).locator('.strip .chip.smore').click(); await settled(busy.page);
    await shaped('in Notices', holdIn(panel(busy.page).locator('dash-modal .strip.col .chip')));
  }

  if (part(3)) { // The hold's words fit inside it on the wall tablet (the button was narrower than them)
    const { page } = await open1('?sun=up&update=v9.9.9', { width: 1097, height: 617 });
    const button = panel(page).locator('.strip:not(.col) .chip hold-button[label="Hold to update"] button');
    const there = await until(async () => await button.count() > 0);
    const r = there ? await button.evaluate((b) => {
      const words = b.querySelector('.t').getBoundingClientRect(), box = b.getBoundingClientRect();
      const title = b.getRootNode().host.closest('.chip').querySelector('b'), text = document.createRange();
      text.selectNodeContents(title);
      return { left: Math.round(words.left - box.left), right: Math.round(box.right - words.right), spill: Math.round(text.getBoundingClientRect().right - title.getBoundingClientRect().right) };
    }) : {};
    check('1097 wide: the words "Hold to update" fit inside their button on Now', there && r.left >= 0 && r.right >= 0, JSON.stringify(r));
    check('1097 wide: the title beside it stays in its own room', there && r.spill <= 1, JSON.stringify(r));
  }

  if (part(2)) { // Nothing for the kid-safe login
    const { page } = await open1('?sun=up&user=kiosk&adult=1&hafiles=restart&update=v0.0.1');
    await openSettings(page);
    check('kid-safe: no notice on Now or in Settings', await restartChip(page).count() === 0 && await sheet(page).locator('.restartrow, .instline').count() === 0);
  }

  if (part(2)) { // After an undo, a screen on the newer dash.js goes back to the old one
    const logs = [];
    const h = await house();
    const page = await h.page('?sun=up&served=v0.2.0');
    page.on('console', (m) => { if (m.text().startsWith('[mock] reload')) logs.push(m.text()); });
    await advance(page, 11_500);
    check('an older release served (an undo): the idle screen reloads to it', await until(() => logs.length === 1 && logs[0].includes('v0.2.0')), logs.join(' | '));
  }
}
