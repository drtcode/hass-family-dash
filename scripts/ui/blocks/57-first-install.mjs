// test:ui block 57: TV & Movies and House chores, installed the first time from Settings (I-078).
// Harness flags: ?addparts=1|folder|other, &partsyaml=1, &partsfail=, &partsstatus=fail, ?user=kioskadmin (src/dev/harness.ts).
// Run alone: npm run test:ui -- --only 57
import { check, settled, ready, open, panel, hold, advance, until } from '../helpers.mjs';
export const title = '57. TV & Movies and House chores, installed from Settings';
export const parts = 4; // the installs, then what goes wrong, each on the tablet and the phone
export default async function (part) {
  const KEYS = 'sonarr_api_key: "paste-the-sonarr-key"\nradarr_api_key: "paste-the-radarr-key"';
  const LINE = '    family_dash_arr: !include packages/family_dash_arr.yaml';
  const ADD_STEP = 'In Home Assistant: Settings → Devices & services → Add integration → House chores. Then reload this page.';

  /** At one size: the installs that work, or what goes wrong. `at` starts each check's name. */
  const run = async (size, at, wrong) => {
    const phone = size.width < 600;
    const ok = (name, cond, extra) => check(`${at}: ${name}`, cond, extra);
    const sheet = (page) => panel(page).locator('dash-modal .setsheet');
    const sec = (page, p) => sheet(page).locator(`.partsec[data-part=${p}]`);
    const view = (page, p) => sec(page, p).evaluateAll((els) => els[0]?.dataset.view ?? '');
    const isView = (page, p, v) => until(async () => await view(page, p) === v);
    const text = async (page, p) => ((await sec(page, p).allTextContents()).join('')).replace(/\s+/g, ' ');
    const says = (page, p, words) => until(async () => (await text(page, p)).includes(words), 6000);
    const holdOf = (page, p) => sec(page, p).locator('hold-button button');
    // The sections sit far down the sheet, and hold() presses where the button is: scroll it into view first.
    const doHold = async (page, p) => { await settled(page); await holdOf(page, p).scrollIntoViewIfNeeded(); await hold(page, holdOf(page, p), 1500); };
    const openSettings = async (page) => { await panel(page).locator(phone ? 'button.setlink' : 'button.gear').click(); await settled(page); };
    const settings = async (qs) => {
      const o = await open(`?sun=up${qs}`, size);
      await openSettings(o.page);
      return o;
    };
    const asked = (calls, word) => calls.filter((c) => c.includes(`{version: ${word}}`)).length;
    const restarts = (calls) => calls.filter((c) => / homeassistant (check_config|restart)/.test(c)).length;
    const socket = async (page, up) => { await page.evaluate((u) => window.dash.socket(u), up); await settled(page); };
    const mark = (page) => page.evaluate(() => { window.__mark = true; });
    const reloaded = async (page) => {
      const done = await until(() => page.evaluate(() => !window.__mark && !!document.querySelector('family-dash-panel')?.shadowRoot?.childElementCount), 8000);
      await ready(page);
      return done;
    };
    const filesMsg = (page) => page.evaluate(() => window.dash.el.filesMsg);
    /** Holds the add back until release(), so what shows meanwhile can be read. */
    const gate = (page) => page.evaluate(() => {
      const h = window.dash.el.hass, real = h.callService.bind(h);
      h.callService = (d, s, data, ...rest) => (String(data?.version).startsWith('add-')
        ? new Promise((done) => { window.__release = () => done(real(d, s, data, ...rest)); }) : real(d, s, data, ...rest));
    });
    const noScroll = (page) => sheet(page).evaluate((e) => [e, e.parentElement, document.documentElement].every((x) => x.scrollWidth <= x.clientWidth + 1));

    if (!wrong) {
      { // TV & Movies, the README's layout: install, the line and keys, a hold too early, the restart, the address rows
        const { page, calls } = await settings('&addparts=1');
        // Parts run side by side in one browser, which has one clipboard: take what Copy hands to it instead.
        await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
        ok('TV: Hold to install, with one sentence', await isView(page, 'arr', 'add') && await says(page, 'arr', 'After this you add one line and two keys') && await holdOf(page, 'arr').isEnabled(), await text(page, 'arr'));
        ok('TV: nothing to type yet in the named layout', await sec(page, 'arr').locator('.cmdbox').count() === 0);
        ok('TV: the hold is a full tap target', (await holdOf(page, 'arr').boundingBox()).height >= (phone ? 48 : 56) - 0.5);
        ok('TV: the heading, then House chores, then People', /Movies & TV.*House chores.*People/.test((await sheet(page).locator('h3.sh').allTextContents()).join(' | ')), (await sheet(page).locator('h3.sh').allTextContents()).join(' | '));
        await gate(page);
        await doHold(page, 'arr');
        ok('TV: "Installing TV & Movies…" where the hold was', await says(page, 'arr', 'Installing TV & Movies…') && await holdOf(page, 'arr').count() === 0, await text(page, 'arr'));
        ok('TV: meanwhile the other hold is off', await holdOf(page, 'chores').isDisabled());
        await page.evaluate(() => window.__release()); await settled(page);
        ok('TV: installed, and the steps show', await isView(page, 'arr', 'steps') && await says(page, 'arr', 'Installed.'), await text(page, 'arr'));
        ok('TV: the sheet stays open and nothing reloads', await sheet(page).count() === 1);
        ok('TV: add-arr, then status', asked(calls, 'add-arr') === 1 && asked(calls, 'status') >= 2, calls.join(' | '));
        const boxes = await sec(page, 'arr').locator('.cmdbox').allTextContents();
        ok('TV: the keys box and the line box', boxes.length === 2 && boxes[0] === KEYS && boxes[1] === LINE, JSON.stringify(boxes));
        ok('TV: the boxes are not read out as an installer command', (await sec(page, 'arr').locator('.cmdbox').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).join() === 'Lines for secrets.yaml,Line for configuration.yaml');
        for (const [i, want, name] of [[0, KEYS, 'keys'], [1, LINE, 'line, with its four spaces']]) {
          await sec(page, 'arr').locator('.copybtn').nth(i).click(); await settled(page);
          const got = await page.evaluate(() => window.__copied);
          ok(`TV: Copy gives the exact ${name}`, got === want, JSON.stringify(got));
        }
        ok('TV: three numbered steps', (await sec(page, 'arr').locator('.partsteps li').evaluateAll((els) => els.map((e) => getComputedStyle(e).display))).join() === 'list-item,list-item,list-item');
        ok('TV: no sideways scroll', await noScroll(page));
        await doHold(page, 'arr');
        ok('TV: too early: "Not there yet", the line and the keys', await says(page, 'arr', 'Not there yet: the line in configuration.yaml and the keys in secrets.yaml'), await text(page, 'arr'));
        ok('TV: too early: nothing checked or restarted', restarts(calls) === 0, calls.join(' | '));
        await page.evaluate(() => window.dash.partsYaml(true, false));
        await doHold(page, 'arr');
        ok('TV: line in, keys not: says the keys, and the line step says it loads', await says(page, 'arr', 'Not there yet: the keys in secrets.yaml') && await says(page, 'arr', 'configuration.yaml loads it already.'), await text(page, 'arr'));
        ok('TV: still nothing restarted', restarts(calls) === 0, calls.join(' | '));
        await page.evaluate(() => window.dash.partsYaml(true, true));
        await mark(page);
        await doHold(page, 'arr');
        ok('TV: then it restarts and reloads', await reloaded(page));
        ok('TV: check_config, then restart', calls.filter((c) => / homeassistant /.test(c)).map((c) => c.split(' homeassistant ')[1].split(' ')[0]).join() === 'check_config,restart', calls.join(' | '));
        await openSettings(page);
        ok('TV: after the restart, the address rows', await until(async () => await sheet(page).locator('input.arrurl').count() === 2) && await sec(page, 'arr').count() === 0);
        await page.close();
      }
      { // The folder layout: the keys come first
        const { page } = await settings('&addparts=folder');
        ok('folder: the keys step shows above the first hold', await isView(page, 'arr', 'add') && await says(page, 'arr', 'Add the keys first, then hold again.') && await sec(page, 'arr').locator('.cmdbox').textContent() === KEYS, await text(page, 'arr'));
        await doHold(page, 'arr');
        await until(async () => await sec(page, 'arr').locator('.setmsg', { hasText: 'Add the keys first' }).count() === 1);
        await advance(page, 1000); // the `status` after the refused add has answered
        ok('folder: a hold without them says the same, once, and adds nothing', (await text(page, 'arr')).split('Add the keys first').length === 2 && await view(page, 'arr') === 'add', await text(page, 'arr'));
        await page.evaluate(() => window.dash.partsYaml(false, true));
        await doHold(page, 'arr');
        ok('folder: with them it installs, and needs no line', await isView(page, 'arr', 'steps') && await says(page, 'arr', 'configuration.yaml loads it already.') && await says(page, 'arr', 'Your keys are in secrets.yaml.') && await sec(page, 'arr').locator('.cmdbox').count() === 0, await text(page, 'arr'));
        await page.close();
      }
      { // Another layout: the updater can't see it, so it doesn't stop the restart
        const { page, calls } = await settings('&addparts=other');
        await page.evaluate(() => window.dash.partsYaml(false, true));
        await isView(page, 'arr', 'add');
        await doHold(page, 'arr');
        ok('other: says to load the file the way the others load', await says(page, 'arr', 'Load packages/family_dash_arr.yaml the way your other packages load.'), await text(page, 'arr'));
        await mark(page);
        await doHold(page, 'arr');
        ok('other: the restart goes ahead', await reloaded(page) && restarts(calls) === 2, calls.join(' | '));
        await page.close();
      }
      for (const qs of ['&update=none', '']) { // No signed updater, or one from before v0.42.0: the installer line, as before
        const { page } = await settings(qs);
        ok(`installer${qs}: the --arr line, no section, no House chores`, await until(async () => /--arr /.test((await sheet(page).locator('.arrnone + .cmdwrap .cmdbox').allTextContents()).join()))
          && await until(async () => await sheet(page).locator('.partsec').count() === 0) && await sheet(page).locator('h3.sh', { hasText: 'House chores' }).count() === 0);
        await page.close();
      }
      { // House chores: install, restart, then the Add integration step
        const { page, calls } = await settings('&addparts=1');
        await isView(page, 'chores', 'add');
        ok('chores: one sentence and Hold to install', await says(page, 'chores', 'A chore list for each room, kept in Home Assistant.'), await text(page, 'chores'));
        await doHold(page, 'chores');
        ok('chores: installed; restart, then add the integration', await isView(page, 'chores', 'steps') && await says(page, 'chores', 'Installed.') && await says(page, 'chores', 'Restart Home Assistant.') && await says(page, 'chores', ADD_STEP), await text(page, 'chores'));
        ok('chores: TV & Movies is untouched', await view(page, 'arr') === 'add' && !(await text(page, 'arr')).includes('Installed.'));
        await mark(page);
        await doHold(page, 'chores');
        ok('chores: restarts and reloads', await reloaded(page) && restarts(calls) === 2, calls.join(' | '));
        await openSettings(page);
        ok('chores: after the restart, the Add integration step', await isView(page, 'chores', 'entry') && await says(page, 'chores', ADD_STEP), await text(page, 'chores'));
        ok('chores: and no Hold to restart', await holdOf(page, 'chores').count() === 0);
        await page.close();
      }
      return;
    }
    { // `status` fails: nothing is guessed; Check again and a reconnect ask again
      const { page, calls } = await settings('&addparts=1&partsstatus=fail');
      ok('status fails: "Couldn’t check", with no box and no hold', await isView(page, 'arr', 'failed') && await says(page, 'arr', 'Couldn’t check what’s installed.') && await sec(page, 'arr').locator('.cmdbox, hold-button').count() === 0 && await sheet(page).locator('.arrnone').count() === 0, await text(page, 'arr'));
      let n = asked(calls, 'status');
      await sec(page, 'arr').locator('.partagain').click(); await settled(page);
      ok('status fails: Check again asks again', await until(() => asked(calls, 'status') === n + 1), calls.join(' | '));
      await isView(page, 'arr', 'failed');
      n = asked(calls, 'status');
      await socket(page, false);
      ok('disconnected: Check again is off', await sec(page, 'arr').locator('.partagain').isDisabled());
      await socket(page, true);
      ok('a reconnect asks again', await until(() => asked(calls, 'status') === n + 1), calls.join(' | '));
      await isView(page, 'arr', 'failed');
      await page.evaluate(() => window.dash.partsStatus(true));
      await sec(page, 'arr').locator('.partagain').click();
      ok('status answers: Hold to install', await isView(page, 'arr', 'add'));
      await doHold(page, 'chores');
      await isView(page, 'chores', 'steps');
      await page.evaluate(() => window.dash.partsStatus(false));
      await doHold(page, 'chores');
      ok('status fails at Hold to restart: says so', await says(page, 'chores', 'Couldn’t check. Nothing was restarted. Try again.'), await text(page, 'chores'));
      ok('status fails at Hold to restart: no check, no restart', restarts(calls) === 0, calls.join(' | '));
      ok('status fails: the last answer stays on screen', await view(page, 'chores') === 'steps');
      await page.close();
    }
    { // I-119: the check after an add fails: the old answer (nothing added) is gone, so no hold offers it again
      const { page } = await settings('&addparts=1&partsyaml=1');
      await isView(page, 'arr', 'add');
      await page.evaluate(() => window.dash.partsStatus(false));
      await doHold(page, 'arr');
      await says(page, 'arr', 'Couldn’t check what’s installed.');
      const t = await text(page, 'arr');
      ok('add, then no check: "Installed." once, "Couldn’t check" and Check again, no hold', await view(page, 'arr') === 'failed' && t.split('Installed.').length === 2 && t.indexOf('Installed.') < t.indexOf('Couldn’t check') && await holdOf(page, 'arr').count() === 0 && await sec(page, 'arr').locator('.partagain').count() === 1, t);
      await page.evaluate(() => window.dash.partsStatus(true));
      await sec(page, 'arr').locator('.partagain').click();
      ok('add, then no check: Check again shows the steps', await isView(page, 'arr', 'steps') && (await text(page, 'arr')).split('Installed.').length === 2, await text(page, 'arr'));
      await page.close();
    }
    for (const [p, more] of [['arr', 'Check the line and the keys, then try again.'], ['chores', 'See its logs.']]) { // The configuration check says no
      const { page, calls } = await settings('&addparts=1&partsyaml=1&checkcfg=fail');
      await isView(page, p, 'add');
      await doHold(page, p);
      await isView(page, p, 'steps');
      await doHold(page, p);
      const words = `Home Assistant can’t restart: its configuration has a problem. ${more}`;
      ok(`bad config (${p}): says so under its hold`, await says(page, p, words), await text(page, p));
      ok(`bad config (${p}): no undo, no restart`, asked(calls, 'undo') === 0 && restarts(calls) === 1, calls.join(' | '));
      ok(`bad config (${p}): only in that section, not on Now`, await filesMsg(page) === '' && !(await text(page, p === 'arr' ? 'chores' : 'arr')).includes('can’t restart'));
      await page.close();
    }
    { // The connection drops during the check: stays, restarts nothing, reloads nothing
      const { page, calls } = await settings('&addparts=1&checkcfg=lost');
      await isView(page, 'chores', 'add');
      await doHold(page, 'chores');
      await isView(page, 'chores', 'steps');
      await mark(page);
      await doHold(page, 'chores');
      ok('lost check: says Home Assistant wasn’t restarted', await says(page, 'chores', 'Lost the connection. Home Assistant wasn’t restarted.'), await text(page, 'chores'));
      await until(async () => await holdOf(page, 'chores').isEnabled(), 6000); // the connection is back
      await advance(page, 2000);
      ok('lost check: no restart, no undo, no reload', restarts(calls) === 1 && asked(calls, 'undo') === 0 && await page.evaluate(() => window.__mark === true), calls.join(' | '));
      await page.close();
    }
    { // Home Assistant goes down for the restart and stays down: the progress, then "isn’t back yet", both in the section
      const { page } = await settings('&addparts=1&restartha=never');
      await isView(page, 'chores', 'add');
      await doHold(page, 'chores');
      await isView(page, 'chores', 'steps');
      await doHold(page, 'chores');
      ok('restarting: the progress is where the hold was', await says(page, 'chores', 'Restarting Home Assistant. Back in about a minute.') && await holdOf(page, 'chores').count() === 0, await text(page, 'chores'));
      // A sheet nobody touches for 2 minutes closes: tap it each minute, as someone waiting by it would.
      for (let i = 0; i < 5; i++) { await advance(page, 61_000); await sheet(page).locator('h3.sh', { hasText: 'House chores' }).click(); }
      ok('not back in 5 minutes: says so in the section, not on Now', await says(page, 'chores', 'Home Assistant isn’t back yet. Check it before you try again.') && await filesMsg(page) === '', await text(page, 'chores'));
      await page.close();
    }
    { // I-120: the same with nobody by the sheet: it closes after 2 minutes, so Now and the top of Settings say it
      const { page } = await settings('&addparts=1&restartha=never');
      const words = 'Home Assistant isn’t back yet. Check it before you try again.';
      await isView(page, 'chores', 'add');
      await doHold(page, 'chores');
      await isView(page, 'chores', 'steps');
      await doHold(page, 'chores');
      await says(page, 'chores', 'Restarting Home Assistant.');
      for (let i = 0; i < 5; i++) await advance(page, 61_000);
      // With enough urgent alerts in the house, Now lists it behind "+N more", which names it.
      const notice = panel(page).locator('button.chip.wide, button.chip.smore').filter({ hasText: words });
      ok('not back, sheet closed: the notice is on Now', await sheet(page).count() === 0 && await until(async () => await notice.count() === 1), `${await filesMsg(page)}`);
      await openSettings(page);
      ok('not back, sheet closed: and at the top of Settings', await until(async () => await sheet(page).locator('.setmsg', { hasText: words }).count() === 1) && await filesMsg(page) === words, (await sheet(page).locator('.setmsg').allTextContents()).join(' | '));
      await page.close();
    }
    for (const [flag, words] of [['6', 'Not installed: Signature check FAILED for v0.0.1.'], ['refuse', 'Not installed: Home Assistant refused the request.']]) {
      const { page } = await settings(`&addparts=1&partsfail=${flag}`);
      await isView(page, 'arr', 'add');
      await doHold(page, 'arr');
      ok(`add fails (${flag}): says why, under its hold`, await says(page, 'arr', words) && await view(page, 'arr') === 'add' && await holdOf(page, 'arr').isEnabled(), await text(page, 'arr'));
      ok(`add fails (${flag}): nothing on Now`, await filesMsg(page) === '' && await page.evaluate(() => window.dash.el.error) === '');
      await page.close();
    }
    { // The connection drops during the add: says so, then checks again once it is back
      const { page, calls } = await settings('&addparts=1&partsfail=lost');
      await isView(page, 'arr', 'add');
      await mark(page);
      await doHold(page, 'arr');
      ok('lost add: "This checks again when it’s back."', await says(page, 'arr', 'Lost the connection. This checks again when it’s back.'), await text(page, 'arr'));
      const n = asked(calls, 'status');
      ok('lost add: asks again when the connection is back', await until(() => asked(calls, 'status') === n + 1, 6000), calls.join(' | '));
      ok('lost add: then the steps, without the old message, and no reload', await isView(page, 'arr', 'steps') && !(await text(page, 'arr')).includes('Lost the connection') && await page.evaluate(() => window.__mark === true), await text(page, 'arr'));
      await page.close();
    }
    { // Disconnected: every hold is off; the lines can still be copied
      const { page } = await settings('&addparts=1');
      await isView(page, 'arr', 'add');
      await doHold(page, 'arr');
      await isView(page, 'arr', 'steps');
      await socket(page, false);
      ok('disconnected: Hold to restart and Hold to install are off', await holdOf(page, 'arr').isDisabled() && await holdOf(page, 'chores').isDisabled());
      ok('disconnected: the steps stay, and Copy stays on', await view(page, 'arr') === 'steps' && await sec(page, 'arr').locator('.copybtn').first().isEnabled());
      await page.close();
    }
    { // An update waits for its restart: no Hold to install
      const { page } = await settings('&addparts=1&hafiles=restart');
      ok('update waits: says to restart first, with no hold', await isView(page, 'arr', 'wait') && await says(page, 'arr', 'Restart Home Assistant to finish the update.') && await holdOf(page, 'arr').count() === 0, await text(page, 'arr'));
      await page.close();
    }
    for (const user of ['kiosk', 'kioskadmin']) { // The kid-safe login in adult mode, also when it is an admin
      const { page, calls } = await settings(`&addparts=1&user=${user}&adult=1`);
      ok(`${user}: no section and no hold to add or restart`, await sheet(page).count() === 1 && await sheet(page).locator('.partsec').count() === 0 && await sheet(page).locator('h3.sh', { hasText: 'House chores' }).count() === 0, calls.join(' | '));
      ok(`${user}: status is never asked for the parts`, asked(calls, 'status') === 0, calls.join(' | '));
      if (user === 'kioskadmin') ok('kioskadmin: the installer line, as before', /--arr /.test((await sheet(page).locator('.arrnone + .cmdwrap .cmdbox').allTextContents()).join()));
      await page.close();
    }
  };

  const TABLET = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };
  if (part(1)) await run(TABLET, 'tablet', false);
  if (part(2)) await run(PHONE, 'phone', false);
  if (part(3)) await run(TABLET, 'tablet', true);
  if (part(4)) await run(PHONE, 'phone', true);
}
