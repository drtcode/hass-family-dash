// test:ui block 58: while this screen is offline or Home Assistant is disconnected, a line at the top of every screen and open sheet says why
// (I-105), the scene tiles are off and dimmed, and nothing that was under way goes out. Harness flags: window.dash.socket(false) and the
// browser's `offline` event (as in block 55), ?cut= is what the shots use. Run alone: npm run test:ui -- --only 58
import { check, open, settled, panel, advance, sheetLoaded, postersLoaded, until, ready, grownUp } from '../helpers.mjs';
export const title = '58. A line says why controls are off while cut off, and the scenes dim (I-105)';
export default async function () {
  const WORDS = {
    disconnected: 'Can’t reach Home Assistant. Controls are off until it’s back.',
    offline: 'This screen is offline. Controls are off until it’s back.',
  };
  const cut = async (page, how, on) => {
    await page.evaluate(([h, c]) => {
      if (h === 'disconnected') window.dash.socket(!c);
      else { window.__DASH_OFFLINE__ = c; window.dispatchEvent(new Event(c ? 'offline' : 'online')); }
    }, [how, on]);
    await settled(page);
  };
  const lineIn = (page, where) => panel(page).locator(where);
  /** The line as drawn: its words, and whether it is on screen (its box inside the window and not under something else). */
  const read = async (loc) => loc.evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect(), root = el.getRootNode();
    const hit = root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { words: el.textContent.trim(), role: el.getAttribute('role'), top: Math.round(r.top), shown: r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && (hit === el || el.contains(hit)) };
  }));
  const says = async (page, where, how, name) => {
    const all = await read(lineIn(page, where));
    check(`${name}: one line with the ${how} words, on screen`, all.length === 1 && all[0].words === WORDS[how] && all[0].role === 'status' && all[0].shown, JSON.stringify(all));
  };

  for (const [width, height, size] of [[1097, 617, 'tablet'], [390, 844, 'phone']]) {
    const { page } = await open('?sun=up&sample=1&arr=1&arrfast=1&chores=1&appliances=1', { width, height });
    await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>' }));
    const go = async (v) => { await page.evaluate((x) => window.dash.el.go(x), v); await settled(page); };
    const main = 'main > .cutline';

    for (const how of ['disconnected', 'offline']) {
      await cut(page, how, true);
      for (const v of ['now', 'rooms', 'climate', 'calendar', 'security', 'media']) {
        await go(v);
        await says(page, main, how, `${size}, ${v}`);
      }
      await cut(page, how, false);
      check(`${size}: ${how} mended, no line on a screen`, await panel(page).locator('.cutline').count() === 0);
    }

    // A normal sheet: scenes. Scene tiles are off in it too, and on Now.
    await go('now');
    for (const how of ['disconnected', 'offline']) {
      await cut(page, how, true);
      await page.evaluate(() => window.dash.el.openSheet({ kind: 'scenes' }));
      await settled(page);
      await says(page, 'dash-modal > .cutline', how, `${size}, a sheet`);
      check(`${size}: ${how}, the scene tiles in the Scenes sheet are off`, await panel(page).locator('dash-modal button.tile').evaluateAll((els) => els.length > 0 && els.every((e) => e.disabled)));
      await page.evaluate(() => window.dash.el.closeSheet());
      await cut(page, how, false);
      check(`${size}: ${how} mended, no line on a sheet`, await panel(page).locator('.cutline').count() === 0);
    }

    // It stays put while a long sheet scrolls (Settings), under the header.
    await go('now');
    await panel(page).locator(size === 'phone' ? 'button.setlink' : 'button.gear').click();
    await settled(page);
    await cut(page, 'disconnected', true);
    const before = await read(lineIn(page, 'dash-modal > .cutline'));
    const scrolled = await panel(page).locator('dash-modal .body').evaluate((el) => { el.scrollTop = el.scrollHeight; return el.scrollTop; });
    await settled(page);
    const after = await read(lineIn(page, 'dash-modal > .cutline'));
    check(`${size}: a scrolled sheet keeps the line in view`, scrolled > 0 && after[0]?.shown && after[0].top === before[0]?.top, JSON.stringify({ scrolled, before, after }));
    await page.evaluate(() => window.dash.el.closeSheet());
    await cut(page, 'disconnected', false);

    // A bare sheet (a title's) and a wide one (a camera).
    await go('media');
    await panel(page).locator('.mediah [role=tab]', { hasText: 'TV' }).click();
    await postersLoaded(page);
    await panel(page).locator('button.poster', { hasText: 'Planet Patrol' }).click();
    await sheetLoaded(page);
    for (const how of ['disconnected', 'offline']) {
      await cut(page, how, true);
      await says(page, 'dash-modal[bare] > .cutline', how, `${size}, a title’s sheet`);
      await cut(page, how, false);
    }
    await page.evaluate(() => window.dash.el.closeSheet());
    await go('security');
    await panel(page).locator('button.cam').first().click();
    await settled(page);
    for (const how of ['disconnected', 'offline']) {
      await cut(page, how, true);
      await says(page, 'dash-modal[wide] > .cutline', how, `${size}, a camera`);
      const [x, line] = await Promise.all([panel(page).locator('dash-modal .x').boundingBox(), panel(page).locator('dash-modal > .cutline').boundingBox()]);
      check(`${size}: ${how}, the camera’s line is under Close`, line.y >= x.y + x.height - 1, JSON.stringify({ x, line }));
      await cut(page, how, false);
    }
    await page.close();
  }

  { // Now: scene tiles off, dimmed and silent. Connected first, so the check can see a scene go out.
    const { page, calls } = await open('?sun=up', { width: 1097, height: 617 });
    const scenes = panel(page).locator('.card.scenes button.tile:not(.moret)');
    const sceneCalls = () => calls.filter((c) => c.includes('scene turn_on')).length;
    await scenes.first().click();
    check('Now: connected, a scene tap sends its call', await until(() => sceneCalls() === 1), String(sceneCalls()));
    for (const how of ['disconnected', 'offline']) {
      await cut(page, how, true);
      const n = sceneCalls();
      const all = await scenes.evaluateAll((els) => els.map((e) => ({ off: e.disabled, opacity: getComputedStyle(e).opacity, label: e.getAttribute('aria-label') })));
      check(`Now: ${how}, every scene tile is off, dimmed and keeps its label`, all.length > 0 && all.every((a) => a.off && a.opacity === '0.6' && a.label), JSON.stringify(all));
      await scenes.first().click({ force: true });
      await advance(page, 500);
      check(`Now: ${how}, a tap sends nothing`, sceneCalls() === n, calls.slice(-2).join(' | '));
      await cut(page, how, false);
      check(`Now: ${how} mended, the scene tiles are on again`, await scenes.evaluateAll((els) => els.every((e) => !e.disabled)));
    }
    await page.close();
  }

  { // Something already under way when the cut comes: a stepper's wait, and a slide.
    const { page, calls } = await open('?sun=up', { width: 1097, height: 617 });
    const step = () => page.evaluate(() => {
      const id = Object.keys(window.dash.states).find((k) => k.startsWith('climate.'));
      const a = window.dash.states[id].attributes;
      window.dash.el.nudge({ entity: id, target: a.temperature, low: null, high: null, step: a.target_temp_step ?? 0.5, min: a.min_temp ?? 5, max: a.max_temp ?? 30 }, 1);
    });
    const sent = () => calls.filter((c) => c.includes('set_temperature')).length;
    await step();
    await advance(page, 1500);
    check('Stepper: connected, a tap sends the temperature after 0.9 s', await until(() => sent() === 1), String(sent()));
    await advance(page, 5000);
    for (const how of ['disconnected', 'offline']) {
      const n = sent();
      await step();
      await cut(page, how, true);
      await advance(page, 1500);
      const said = () => page.evaluate(() => ({ error: window.dash.el.error, chips: window.dash.el.stripItems().filter((a) => a.id === 'err').length }));
      const during = await said();
      check(`Stepper: ${how} just after the tap: nothing is sent, and no "Couldn’t reach" notice`, sent() === n && !during.error && !during.chips, JSON.stringify({ n: sent() - n, during }));
      await cut(page, how, false);
      await advance(page, 1500);
      const later = await said();
      check(`Stepper: ${how} mended, still nothing sent and no notice`, sent() === n && !later.error && !later.chips, JSON.stringify(later));
    }

    // A light in mid-slide at the cut: the second step is inside the 250 ms throttle, so only the first one was sent.
    const id = await page.evaluate(() => Object.keys(window.dash.states).find((k) => k.startsWith('light.') && window.dash.states[k].state === 'on' && window.dash.states[k].attributes.brightness));
    await page.evaluate((i) => window.dash.el.openSheet({ kind: 'device', id: i, name: 'A light' }), id);
    await settled(page);
    const range = panel(page).locator('dash-modal .slider:not(.warmth) input[type=range]').first();
    const real = () => page.evaluate((i) => Math.round(window.dash.states[i].attributes.brightness / 2.55), id);
    for (const how of ['disconnected', 'offline']) {
      await page.evaluate((i) => { window.dash.el.dim(i, 40, false, 100); window.dash.el.dim(i, 90, false, 100); }, id);
      await settled(page);
      check(`Slide (${how}): the level follows the finger`, await range.inputValue() === '90', await range.inputValue());
      await cut(page, how, true);
      await advance(page, 500);
      const [shown, level] = [Number(await range.inputValue()), await real()];
      check(`Slide: ${how} in mid-slide, the sheet shows the light’s real level`, shown === level && shown !== 90, `${shown} vs ${level}`);
      await cut(page, how, false);
    }
    await page.close();
  }

  { // A stepper's unsent value at the cut (I-129): the card shows the thermostat's own target at once, and a short drop sends nothing late.
    const { page, calls } = await open('?sun=up&view=climate', { width: 1097, height: 617 });
    const stepper = panel(page).locator('.card.cc .stepper').first();
    const face = () => stepper.locator('b').textContent().then((t) => t.replace(/\s+/g, ' ').trim());
    const raise = async () => { await stepper.locator('button').last().click(); await settled(page); };
    const sent = () => calls.filter((c) => c.includes('set_temperature')).length;
    const real = await face();
    for (const how of ['disconnected', 'offline']) {
      await raise();
      const up = await face();
      await cut(page, how, true);
      const shown = await face();
      check(`Climate: ${how} right after a tap, the card shows the old target and not “Setting…”`, up.includes('Setting…') && shown === real, `${real} | ${up} | ${shown}`);
      await cut(page, how, false);
      await advance(page, 1500);
      const n = sent();
      await raise();
      await cut(page, how, true);
      await advance(page, 300);
      await cut(page, how, false);
      await advance(page, 1500);
      check(`Climate: after a ${how} cut of 0.3 s, nothing is sent`, sent() === n && await face() === real, `${sent() - n} sent, ${await face()}`);
      await advance(page, 5000); // a value that did go out has left the card before the next round
    }
    await page.close();
  }

  for (const height of [644, 740]) { // I-131: the same tiles as the first load, whatever came and went. The made-up house: these heights are its.
    const { page } = await open('?sun=up&user=kiosk&pins=1', { width: 1097, height }, { fixtures: 'sample' });
    const tiles = () => panel(page).locator('main.now .col.right button.tile').allTextContents().then((l) => l.map((t) => t.replace(/\s+/g, ' ').trim()).join(' | '));
    await settled(page);
    const first = await tiles();
    const same = async (after) => check(`Now at ${height}: after ${after}, the same scenes and lights as the first load`, await until(async () => await tiles() === first), `${first} -> ${await tiles()}`);
    await grownUp(page);
    await panel(page).locator('.adultbar .abtn.lock').click();
    await settled(page);
    await same('adult mode and Lock');
    for (const how of ['disconnected', 'offline']) {
      await cut(page, how, true);
      await cut(page, how, false);
      await same(how);
    }
    await page.close();
  }

  { // Now fits its scenes and lights to the room left, and the line takes some: once the line goes, the same tiles are back.
    const { page } = await open('?sun=up&user=kiosk&kids=1&kid=1', { width: 1097, height: 617 });
    const tiles = () => panel(page).locator('main.now .col.right button.tile').allTextContents().then((l) => l.map((t) => t.replace(/\s+/g, ' ').trim()).join(' | '));
    await settled(page);
    const before = await tiles();
    for (const how of ['disconnected', 'offline']) {
      await cut(page, how, true);
      await cut(page, how, false);
      check(`Now: after ${how}, the same scenes and lights as before`, await until(async () => await tiles() === before), `${before} -> ${await tiles()}`);
    }
    await page.close();
  }

  { // Manage chores: the invisible select over a room stays invisible, and the menu's Import dims with its file field.
    const { page } = await open('?sun=up&view=rooms&chores=people', { width: 1097, height: 617 });
    await panel(page).getByRole('tab', { name: /All chores/ }).click();
    await panel(page).getByRole('button', { name: 'Manage chores' }).click();
    await settled(page);
    await cut(page, 'disconnected', true);
    const faces = await panel(page).locator('dash-modal .ch-face > select').evaluateAll((els) => els.map((e) => [e.disabled, getComputedStyle(e).opacity]));
    check('Manage chores: cut, the selects over a face are off and still invisible', faces.length > 0 && faces.every(([off, o]) => off && o === '0'), JSON.stringify(faces.slice(0, 3)));
    const imp = await panel(page).locator('dash-modal .ch-file').evaluate((el) => getComputedStyle(el).opacity);
    check('Manage chores: cut, Import is dimmed', imp === '0.6', imp);
    await page.close();
  }

  { // The Night clock has no control that changes the house: it covers the screen, line and all.
    const { page } = await open('?user=kiosk&sun=down&now=2026-12-11T23:30:00Z', { width: 1097, height: 617 });
    await ready(page);
    await cut(page, 'disconnected', true);
    const night = panel(page).locator('.night');
    const covered = await panel(page).evaluate((host) => {
      const root = host.shadowRoot;
      const line = root.querySelector('main > .cutline');
      if (!line) return 'no line in main';
      const r = line.getBoundingClientRect();
      return root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.night') ? 'covered' : 'seen';
    });
    check('Night clock: up while cut, and no line shows over it', await night.count() === 1 && covered !== 'seen' && await night.locator('.cutline').count() === 0, covered);
    await page.close();
  }
}
