// test:ui block 55: every hold (part 1, I-097) and every control that changes something (part 2, I-105) turns off while Home
// Assistant is disconnected or this screen is offline; the rail's Exit stays on. Each is disabled after window.dash.socket(false),
// and again after the browser's `offline` event with the socket up; it sends nothing, and it is on again when the connection is back.
// Part 2 sweeps every screen and sheet: a control that stays enabled while cut and is not on the STAYS list fails, so a new one can't
// be forgotten. An appliance's hold is in block 23. Run alone: npm run test:ui -- --only 55
import { check, open, settled, panel, lockDoor, hold, advance, sheetLoaded, postersLoaded, until, PIN, type } from '../helpers.mjs';
export const title = '55. Holds and controls are off while Home Assistant is disconnected or the screen is offline (I-097, I-105)';
export const parts = 2; // 1: the holds; 2: every other control that changes something
export default async function (part) {
  /** Every line a page logs when it asks Home Assistant to do something. */
  const SENT = /^\[mock\] (callService|callWS|set_system_data|set_user_data)/;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
  const watch = async (qs, only = SENT) => {
    const { page } = await open(qs, { width: 1097, height: 617 });
    await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
    const sent = [];
    page.on('console', (m) => { if (SENT.test(m.text()) && only.test(m.text())) sent.push(m.text()); });
    return { page, sent };
  };
  /** The two ways the house is out of reach, each made (`up` false) and mended. */
  const CUTS = [
    ['disconnected', (page, up) => page.evaluate((u) => window.dash.socket(u), up)],
    ['offline', (page, up) => page.evaluate((u) => { window.__DASH_OFFLINE__ = !u; window.dispatchEvent(new Event(u ? 'online' : 'offline')); }, up)],
  ];
  const press = async (page, loc) => { await loc.click(); await settled(page); };
  const button = (hb) => hb.locator('button');
  /** Off: disabled, its label unchanged, and a hold as long as any sends nothing. */
  const off = async (page, sent, what, hb) => {
    await hb.scrollIntoViewIfNeeded();
    const label = await hb.getAttribute('label');
    const disabled = await button(hb).isDisabled();
    const words = (await button(hb).textContent()).trim();
    const n = sent.length;
    await hold(page, button(hb), 2400);
    check(`${what}: off, its label unchanged`, disabled && words === label, `disabled ${disabled}, "${words}"`);
    check(`${what}: holding it sends nothing`, sent.length === n, sent.slice(n).join(' | ').slice(0, 200));
  };
  const on = async (what, hb) => check(`${what}: on again when the connection is back`, await until(async () => await button(hb).isEnabled()));
  /** Each cut in turn: every hold in `holds` (name, hold-button) is off and sends nothing, `more(how)` checks, then each is on again. */
  const cycle = async (page, sent, holds, more) => {
    for (const [how, set] of CUTS) {
      await set(page, false); await settled(page);
      for (const [what, hb] of holds) await off(page, sent, `${what} (${how})`, hb);
      if (more) await more(how);
      await set(page, true); await settled(page);
      for (const [what, hb] of holds) await on(`${what} (${how})`, hb);
    }
  };

  if (part(1)) { // Security: unlock and lock
    const { page, sent } = await watch('?sun=up&view=security');
    const door = () => panel(page).locator('.card.door hold-button');
    for (const [state, label] of [['locked', 'Hold to unlock'], ['unlocked', 'Hold to lock']]) {
      if (state === 'locked') await lockDoor(page);
      else await page.evaluate(() => { const id = Object.keys(window.dash.states).find((k) => k.startsWith('lock.')); window.dash.set({ [id]: { state: 'unlocked' } }); });
      await settled(page);
      await cycle(page, sent, [[`Security, ${label}`, door()]]);
    }
    const n = sent.length;
    await hold(page, button(door()), 1600);
    check('Security: connected, the same hold sends its call (so the count above can see one)', sent.slice(n).some((s) => /callService lock lock/.test(s)), sent.slice(n).join(' | '));
    await page.close();
  }
  if (part(1)) { // Now and Notices: every chip's hold (the door, an update)
    const { page, sent } = await watch('?sun=up&update=v9.9.9');
    await page.evaluate(() => { const id = Object.keys(window.dash.states).find((k) => k.startsWith('lock.')); window.dash.set({ [id]: { state: 'unlocked' } }); });
    await settled(page);
    const chips = () => panel(page).locator('.strip:not(.col) .chip hold-button');
    const more = panel(page).locator('.strip .chip.smore');
    const labels = await chips().evaluateAll((els) => els.map((e) => e.getAttribute('label')));
    check('Now: the strip has at least one hold to check', labels.length > 0, labels.join('|'));
    await cycle(page, sent, labels.map((label, i) => [`Now, ${label}`, chips().nth(i)]), async (how) => {
      if (!(await more.count())) return;
      await press(page, more);
      const all = panel(page).locator('dash-modal .strip.col .chip hold-button');
      const inSheet = await all.evaluateAll((els) => els.map((e) => e.getAttribute('label')));
      for (let i = 0; i < inSheet.length; i++) await off(page, sent, `Notices, ${inSheet[i]} (${how})`, all.nth(i));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
    });
    await page.close();
  }
  if (part(1)) { // Settings: update, reset the tablet PINs, reset
    const { page, sent } = await watch('?sun=up&update=v9.9.9');
    await press(page, panel(page).locator('button.gear'));
    await panel(page).locator('dash-modal .pinadmin').waitFor();
    const holds = () => [
      ['Settings, Hold to update', panel(page).locator('dash-modal .updrow hold-button')],
      ['Settings, Hold: reset tablet PINs', panel(page).locator('dash-modal .pinreset hold-button')],
      ['Settings, Hold to reset', panel(page).locator('dash-modal hold-button[label="Hold to reset"]')],
    ];
    await cycle(page, sent, holds());
    const n = sent.length;
    const reset = holds()[1][1];
    await reset.scrollIntoViewIfNeeded();
    await hold(page, button(reset), 1800);
    check('Settings: connected, a reset writes system data (so the count above can see it)', await until(() => sent.slice(n).some((s) => /set_system_data/.test(s))), sent.slice(n).join(' | '));
    await page.close();
  }
  if (part(1)) { // Calendar: delete an event
    const { page, sent } = await watch('?sun=up&sample=1&view=calendar');
    await press(page, panel(page).locator('.calbody button.ev', { hasText: 'Swim lessons' }));
    const del = panel(page).locator('dash-modal hold-button.del');
    await cycle(page, sent, [['Calendar, Hold to delete', del]]);
    await page.close();
  }
  if (part(1)) { // TV & Movies: Replace and Delete, and the buttons that open them
    // The library polls with rest_commands of its own: count only the calls that change something.
    const { page, sent } = await watch('?sun=up&arr=1', /_(replace|mark_delete|make_delete_tag)/);
    await page.evaluate(() => window.dash.el.go('media'));
    await settled(page);
    await press(page, panel(page).locator('.mediah [role=tab]', { hasText: 'TV' }));
    await postersLoaded(page);
    const openers = panel(page).locator('.dlq button.qrepl');
    await press(page, panel(page).locator('.dlq button.qrepl[data-rep="mv7"]'));
    const rep = panel(page).locator('.dlq hold-button.rephold');
    await cycle(page, sent, [['TV & Movies, Hold to replace', rep]], async (how) => {
      check(`TV & Movies: ${how}, the other rows’ Replace buttons are off and Cancel stays on`, await openers.count() > 0
        && (await openers.evaluateAll((bs) => bs.every((b) => b.disabled))) && await panel(page).locator('.dlq button.repcancel').isEnabled());
    });
    check('TV & Movies: connected again, Replace is on', await openers.first().isEnabled());
    await press(page, panel(page).locator('.dlq button.repcancel'));
    await press(page, panel(page).locator('button.poster', { hasText: 'Planet Patrol' }));
    await sheetLoaded(page);
    const sheet = panel(page).locator('dash-modal');
    for (const [how, set] of CUTS) {
      await set(page, false); await settled(page);
      check(`TV & Movies: ${how}, a sheet’s Delete button is off`, await sheet.locator('button.delshow').isDisabled());
      await set(page, true); await settled(page);
    }
    await press(page, sheet.locator('button.delshow'));
    await cycle(page, sent, [['TV & Movies, Hold to delete', sheet.locator('hold-button.delhold')]], async (how) => {
      check(`TV & Movies: ${how}, Cancel on the delete row stays on`, await sheet.locator('button.delcancel').isEnabled());
    });
    await page.close();
  }
  if (part(1)) { // Restart: the chip on Now and the row in Settings (block 53 has what a restart does)
    const { page, sent } = await watch('?sun=up&hafiles=restart');
    await lockDoor(page); // an unlocked door would push the restart notice behind "+N more" on a busier house
    const chip = panel(page).locator('.strip:not(.col) .chip hold-button[label="Hold to restart"]');
    await chip.waitFor();
    await cycle(page, sent, [['Now, Hold to restart', chip]]);
    await press(page, panel(page).locator('button.gear'));
    const row = panel(page).locator('dash-modal .restartrow hold-button');
    await row.waitFor();
    await cycle(page, sent, [['Settings, Hold to restart', row]]);
    await page.close();
  }
  if (part(1)) { // House chores: Archive, on a chore's form
    const { page, sent } = await watch('?sun=up&view=rooms&chores=1');
    await press(page, panel(page).getByRole('tab', { name: /All chores/ }));
    await press(page, panel(page).locator('[aria-label^="Edit "]').first());
    const archive = panel(page).locator('dash-modal hold-button.ch-arch');
    // The mock logs no chores call: a hold that got through would archive the chore and close its form.
    const toast = async () => (await panel(page).locator('.ch-toast').allTextContents()).join(' ');
    await cycle(page, sent, [['Chores, Archive chore', archive]], async (how) => {
      check(`Chores: ${how}, the chore is not archived`, await archive.count() === 1 && !/archived/.test(await toast()), await toast());
    });
    await archive.scrollIntoViewIfNeeded();
    await hold(page, button(archive), 1600);
    check('Chores: connected, the same hold archives it (so the check above can see one)', await until(async () => /archived/.test(await toast())), await toast());
    await page.close();
  }
  if (part(1)) { // Exit only opens Home Assistant's menu on this screen: it stays on
    const { page } = await watch('?sun=up&sidebar=hidden');
    const exit = panel(page).locator('nav.rail hold-button.exit button');
    for (const [how, set] of CUTS) {
      await set(page, false); await settled(page);
      await advance(page, 300);
      check(`Exit stays on while ${how}`, await exit.isEnabled());
      await set(page, true); await settled(page);
    }
    await page.close();
  }
  if (part(2)) await controls();
}

/** What stays on while cut: moving around, looking, filters, typing in an open form, Close, Cancel, the PIN pad. */
const STAYS = [
  '[role=tab]', '.libsort button', '.libtoggle', '.libq', '.libx', '.libclear', '.azstrip button', 'button.poster', '.arrretry',
  '.x', '.previewbtn', '.markedbtn', '.delcancel', '.repcancel', '.popcancel', '.cchip', '.mday', '[aria-label="Previous month"]',
  '[aria-label="Next month"]', 'button.ev', 'button.rhead', '.rmore', 'button.appl', '.showall', 'button.art', '.moret', '.grown button',
  '.ch-open', '.ch-link', '.ch-photo', '.ch-filters .seg button', '.ch-filters select', '.ch-side .seg button', '.ch-hb button:not(.addbtn)',
  '.ch-foot button:not(.ch-go)', 'button[aria-label^="Cancel changes"]', '.ch-catrow input', '.ch-catrow select', '.ch-x',
  '.addform input', '.addform textarea', '.ch-form select', '.arrq', '.addpop .who button', '.addpop .seg button', '.addpop .tagchip',
  '.abtn.lock', '.abtn:not(.own)',
  // Now and the header only open something to look at, or dismiss a note of this screen's own
  '.menu', '.person', 'button.chip', '.hdlink', '.wcell', '.acell', '.gear',
].join(', ');
/** Part B's on this branch: the merge step deletes this list, and the sweep then checks them too. */
const UNTIL_MERGE = ['section.scenes button.tile:not(.moret)'].join(', ');

/** Every button, field and hold in `main`, or in the open sheet: what it says, and whether it is off. */
const sweep = (page) => page.evaluate(([stays, until]) => {
  const root = window.dash.el.shadowRoot;
  const scope = root.querySelector('dash-modal') ?? root.querySelector('main');
  return [...scope.querySelectorAll('button, select, input, textarea, hold-button')].map((el) => {
    const hb = el.tagName === 'HOLD-BUTTON';
    const words = hb ? el.getAttribute('label') : (el.getAttribute('aria-label') ?? (el.value || el.textContent)).replace(/\s+/g, ' ').trim().slice(0, 60);
    return { what: `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''} "${words}"`, words,
      said: `${el.getAttribute('aria-pressed') ?? ''}|${el.getAttribute('aria-checked') ?? ''}`,
      disabled: hb ? el.shadowRoot.querySelector('button').disabled : el.disabled, stays: el.matches(stays), until: el.matches(until) };
  });
}, [STAYS, UNTIL_MERGE]);

async function controls() {
  const T = { width: 1097, height: 617 };
  const SENT = /^\[mock\] (callService|callWS|set_system_data|set_user_data)/;
  const offline = (page, up) => page.evaluate((u) => { window.__DASH_OFFLINE__ = !u; window.dispatchEvent(new Event(u ? 'online' : 'offline')); }, up);
  const CUTS = [['disconnected', (page, up) => page.evaluate((u) => window.dash.socket(u), up)], ['offline', offline]];
  const press = async (page, loc) => { await loc.click(); await settled(page); };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
  const start = async (qs, only = SENT) => {
    const { page } = await open(qs, T);
    await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
    const sent = [];
    page.on('console', (m) => { if (SENT.test(m.text()) && only.test(m.text())) sent.push(m.text()); });
    return { page, sent };
  };
  const mediaTab = async (page, name) => {
    await page.evaluate(() => window.dash.el.go('media')); await settled(page);
    if (name) { await press(page, panel(page).locator('.mediah [role=tab]', { hasText: name })); await postersLoaded(page); }
  };
  const same = (a, b) => a.length === b.length && a.every((x, i) => x.words === b[i].words && x.said === b[i].said && x.disabled === b[i].disabled);
  const diff = (a, b) => a.length !== b.length ? `${a.length} then ${b.length}` : a.map((x, i) => (x.words === b[i].words && x.said === b[i].said && x.disabled === b[i].disabled ? '' : `${x.what} ${x.disabled} -> ${b[i].what} ${b[i].disabled}`)).filter(Boolean).join(' | ').slice(0, 300);

  /**
   * One screen or sheet, cut each way. `must` are controls that have to be there and on (so the sweep can't pass on an empty screen).
   */
  const check1 = async (page, name, must) => {
    await settled(page);
    const before = await sweep(page);
    for (const m of must) {
      const loc = panel(page).locator(m).first();
      check(`${name}: ${m} is there and on`, await until(async () => await loc.count() > 0 && await loc.isEnabled().catch(() => false)));
    }
    for (const [how, set] of CUTS) {
      await set(page, false); await settled(page);
      const during = await sweep(page);
      const on = during.filter((x) => !x.disabled && !x.stays && !x.until).map((x) => x.what);
      check(`${name}, ${how}: nothing that changes something is left on`, on.length === 0, on.join(' | ').slice(0, 400));
      const words = (l) => l.filter((x) => !x.stays).map((x) => `${x.words}|${x.said}`).join(';');
      check(`${name}, ${how}: each keeps its label and its on or off state`, words(during) === words(before), diff(before, during));
      for (const m of must) check(`${name}, ${how}: ${m} is off`, await panel(page).locator(m).first().evaluate((el) => (el.shadowRoot?.querySelector('button') ?? el).disabled).catch(() => false));
      await set(page, true); await settled(page);
      check(`${name}, ${how}: as before when the connection is back`, await until(async () => same(before, await sweep(page))), diff(before, await sweep(page)));
    }
  };
  /** Connected: this tap sends its call, so the count the cut checks can see one. */
  const sends = async (page, sent, name, tap, what) => {
    const n = sent.length;
    await tap();
    check(`${name}: connected, a tap sends its call`, await until(() => sent.slice(n).some((s) => what.test(s))), sent.slice(n).join(' | ').slice(0, 200));
  };

  { // Now: the light tiles (the scene tiles wait for the merge)
    const { page, sent } = await start('?sun=up&sample=1&appliances=1');
    await check1(page, 'Now', ['button.tile.light']);
    await sends(page, sent, 'Now', () => panel(page).locator('button.tile.light').first().click(), /callService light/);
    await page.close();
  }
  { // Rooms and Climate
    const { page, sent } = await start('?sun=up&appliances=1&view=rooms');
    await check1(page, 'Rooms', ['button.tile.light']);
    await sends(page, sent, 'Rooms', () => panel(page).locator('section.room button.tile.light').first().click(), /callService light/);
    await page.evaluate(() => window.dash.el.go('climate')); await settled(page);
    await check1(page, 'Climate', ['.modes button', '.stepper button']);
    await sends(page, sent, 'Climate', () => panel(page).locator('.modes button[aria-checked="false"]').first().click(), /callService climate set_hvac_mode/);
    await page.close();
  }
  { // a light's sheet: brightness, colour temperature, presets and swatches
    const { page, sent } = await start('?sun=up&view=rooms');
    const id = await page.evaluate(() => Object.keys(window.dash.states).find((k) => k.startsWith('light.') && window.dash.states[k].state !== 'unavailable'));
    await page.evaluate((i) => window.dash.set({ [i]: { state: 'on', attributes: { ...window.dash.states[i].attributes, supported_color_modes: ['color_temp', 'hs'], brightness: 128,
      min_color_temp_kelvin: 2700, max_color_temp_kelvin: 6500, color_temp_kelvin: 3500 } } }), id);
    await page.evaluate((i) => window.dash.el.openSheet({ kind: 'device', id: i, name: 'Lamp' }), id); await settled(page);
    await check1(page, 'Light sheet', ['dash-modal .slider input', 'dash-modal .warmth input', 'dash-modal .presets button', 'dash-modal .swatches button']);
    await sends(page, sent, 'Light sheet', () => panel(page).locator('dash-modal .swatches button').first().click(), /callService light turn_on/);
    await page.close();
  }
  { // an appliance's sheet: Program, a button and a hold
    const { page, sent } = await start('?sun=up&appliances=1&view=rooms');
    // The washer gets a power switch (a plain button), the dishwasher is idle (a Program and Hold to start).
    await page.evaluate(() => {
      window.dash.el.hass.entities['switch.sample_washer_power'] = { entity_id: 'switch.sample_washer_power', device_id: 'sample_washer', area_id: null, platform: 'whirlpool', translation_key: null };
      window.dash.set({ 'switch.sample_washer_power': { entity_id: 'switch.sample_washer_power', state: 'on', attributes: { friendly_name: 'Washer power' } },
        'sensor.sample_dw_operation_state': { state: 'ready' } });
    });
    await page.evaluate(() => window.dash.el.openSheet({ kind: 'appliance', id: 'sample_washer' })); await settled(page);
    await check1(page, 'Appliance sheet, washer', ['dash-modal .gbtn.big']);
    await sends(page, sent, 'Appliance sheet', () => panel(page).locator('dash-modal .gbtn.big').first().click(), /callService switch/);
    await page.evaluate(() => { window.dash.el.closeSheet(); window.dash.el.openSheet({ kind: 'appliance', id: 'sample_dw' }); }); await settled(page);
    await check1(page, 'Appliance sheet, dishwasher', ['dash-modal select', 'dash-modal .aacts hold-button']);
    await page.close();
  }
  { // Media: playing now, a player's sheet (Source) and the Turn on tiles
    const { page, sent } = await start('?sun=up&playing=1&tv=offon');
    await mediaTab(page);
    await check1(page, 'Media, Playing', ['.mctl button', '.mrest button.tile']);
    await sends(page, sent, 'Media, Playing', () => panel(page).locator('.mctl .pp').first().click(), /callService media_player/);
    const id = await page.evaluate(() => {
      const i = Object.keys(window.dash.states).find((k) => k.startsWith('media_player.'));
      window.dash.set({ [i]: { state: 'playing', attributes: { ...window.dash.states[i].attributes, source_list: ['Radio', 'Line in'], source: 'Radio' } } });
      return i;
    });
    await page.evaluate((i) => window.dash.el.openSheet({ kind: 'device', id: i, name: 'Player' }), id); await settled(page);
    await check1(page, 'Player sheet', ['dash-modal .presets button']);
    await page.close();
  }
  { // TV: Refresh, Add a show, Find all missing, Search for it; a title's Watching, quality, Find, Replace and Delete
    const { page, sent } = await start('?sun=up&arr=1&arrdel=1&arrqueue=library&arrfast=1', /_(set_|search|lookup|add|replace|mark|unmark|make)/);
    await page.evaluate((v) => window.dash.sysSet('family-dash-settings', v), { arr: { quality: 'hd', sonarr: { hd: 4, uhd: 7 }, radarr: { hd: 1, uhd: 5 } } });
    await mediaTab(page, 'TV');
    await check1(page, 'TV', ['.arrrefresh', '.arradd', '.findall', '.dlq button.qrepl']);
    await panel(page).locator('.libq').fill('zzzz'); await settled(page);
    await check1(page, 'TV, nothing found', ['.libsearchfor']);
    await panel(page).locator('.libq').fill(''); await settled(page);
    await press(page, panel(page).locator('button.poster', { hasText: 'Harbor Lights' }));
    await sheetLoaded(page);
    await check1(page, 'Title sheet', ['dash-modal button.watch', 'dash-modal .showqual button', 'dash-modal button.findshow', 'dash-modal button.delshow']);
    await sends(page, sent, 'Title sheet', () => panel(page).locator('dash-modal button.watch').first().click(), /_set_season/);
    await page.close();
  }
  { // the Add sheet: Search, each result's Add and the popover's Add
    const { page, sent } = await start('?sun=up&arr=1&arrfast=1', /_(lookup|add)/);
    await mediaTab(page, 'TV');
    await press(page, panel(page).locator('.mediah .arradd'));
    await panel(page).locator('dash-modal .arrq').fill('pud');
    await sends(page, sent, 'Add sheet, Search', () => panel(page).locator('dash-modal .addsearch button').click(), /_lookup/);
    await panel(page).locator('dash-modal .frow button.addbtn').first().waitFor();
    await settled(page);
    await check1(page, 'Add sheet', ['dash-modal .addsearch button', 'dash-modal .frow button.addbtn']);
    await press(page, panel(page).locator('dash-modal .frow button.addbtn').first());
    await check1(page, 'Add popover', ['dash-modal #addpop button.popadd']);
    await sends(page, sent, 'Add popover', () => panel(page).locator('dash-modal #addpop button.popadd').click(), /_add/);
    await page.close();
  }
  { // Marked for delete: Undo
    const { page, sent } = await start('?sun=up&arr=1&arrdel=1', /_undo_delete/);
    await mediaTab(page, 'TV');
    await press(page, panel(page).locator('.markedbtn'));
    await panel(page).locator('dash-modal .marked .undo').first().waitFor(); await settled(page);
    await check1(page, 'Marked for delete', ['dash-modal .marked .undo']);
    await sends(page, sent, 'Marked for delete', () => panel(page).locator('dash-modal .marked .undo').first().click(), /_undo_delete/);
    await page.close();
  }
  { // House chores: All chores, Manage chores (rows, categories, import, the house area), the toast's Undo
    const { page } = await start('?sun=up&view=rooms&chores=1');
    await press(page, panel(page).getByRole('tab', { name: /All chores/ }));
    await check1(page, 'All chores', ['.ch-tick', '.ch-manage']);
    await press(page, panel(page).locator('button.ch-manage'));
    await panel(page).locator('dash-modal .ch-table').waitFor(); await settled(page);
    await check1(page, 'Manage chores', ['dash-modal .ch-hb .addbtn', 'dash-modal .ch-catrow button', 'dash-modal #ch-ha', 'dash-modal .ch-file input', 'dash-modal td button.ch-ibtn']);
    await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
    // The toast goes after 8 s, so its Undo is checked on its own, not by the sweep.
    await press(page, panel(page).locator('.ch-tick').first());
    if (await panel(page).locator('dash-modal .ch-whodid').count()) await press(page, panel(page).locator('dash-modal .ch-whodid button').first());
    const undo = panel(page).locator('.ch-toast .ch-un');
    for (const [how, set] of CUTS) {
      check(`Chores, ${how}: the toast’s Undo is there and on`, await until(async () => await undo.count() > 0 && await undo.isEnabled()));
      await set(page, false); await settled(page);
      check(`Chores, ${how}: the toast’s Undo is off`, await undo.isDisabled());
      await set(page, true); await settled(page);
    }
    await page.close();
  }
  { // Calendar: Add event, Edit and the form's Save
    const { page, sent } = await start('?sun=up&sample=1&view=calendar&calfeat=7');
    await check1(page, 'Calendar', ['.pgr .addbtn']);
    await press(page, panel(page).locator('.calbody button.ev', { hasText: 'Swim lessons' }));
    await check1(page, 'Event sheet', ['dash-modal .editbtn']);
    await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
    await press(page, panel(page).locator('.pgr .addbtn'));
    await panel(page).locator('dash-modal .addform input').first().fill('Dentist');
    await check1(page, 'New event', ['dash-modal .save']);
    await sends(page, sent, 'New event', () => panel(page).locator('dash-modal .save').click(), /callService calendar create_event/);
    await page.close();
  }
  { // the kid's Change PIN, and the grown-ups' PINs sheet (Set, Change, Clear, Reset tries)
    const kid = await start('?sun=up&user=kiosk&kids=1&kid=1');
    await check1(kid.page, 'Kid signed in', ['.abtn.own']);
    await kid.page.close();
    const { page, sent } = await start('?sun=up&user=kiosk&pins=1&adult=1');
    await press(page, panel(page).locator('.adultbar .abtn', { hasText: 'PINs' }));
    await page.evaluate(() => { const el = window.dash.el; el.pins = { ...el.pins, lock: { fails: 2, until: 0 } }; }); await settled(page); // after the pad read the record
    await check1(page, 'PINs', ['dash-modal .pins button', 'dash-modal .pad.manage > .gbtn']);
    await sends(page, sent, 'PINs', () => panel(page).locator('dash-modal .pins button', { hasText: 'Clear' }).first().click(), /set_user_data/);
    await page.close();
  }
  { // a long press on a light opens its sheet while cut; a slide sends nothing and shows no level
    const { page, sent } = await start('?sun=up&view=rooms');
    // Every light on and dimmable, so the first tile can be slid on either house.
    await page.evaluate(() => window.dash.set(Object.fromEntries(Object.keys(window.dash.states).filter((k) => k.startsWith('light.') && window.dash.states[k].state !== 'unavailable')
      .map((k) => [k, { state: 'on', attributes: { ...window.dash.states[k].attributes, brightness: 128, supported_color_modes: ['brightness'] } }]))));
    await settled(page);
    const tile = panel(page).locator('section.room button.tile.light').first(); // an adult's page: no light is locked
    const slide = async () => {
      const b = await tile.boundingBox();
      await page.mouse.move(b.x + b.width / 4, b.y + b.height / 2); await page.mouse.down();
      await page.mouse.move(b.x + b.width / 4 + 12, b.y + b.height / 2); await page.mouse.move(b.x + b.width / 4 + 80, b.y + b.height / 2, { steps: 5 });
      await settled(page);
      const level = await panel(page).locator('button.tile.light.sliding').count();
      await page.mouse.up(); await settled(page);
      return level;
    };
    for (const [how, set] of CUTS) {
      await set(page, false); await settled(page);
      const n = sent.length;
      await hold(page, tile, 700);
      check(`Light tile, ${how}: a long press opens its sheet`, await panel(page).locator('dash-modal .devsheet').count() === 1);
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await page.evaluate(() => window.dash.el.go('rooms')); await settled(page);
      const level = await slide();
      await advance(page, 1200);
      check(`Light tile, ${how}: a slide sends nothing and shows no level`, level === 0 && sent.length === n, `level ${level}, ${sent.slice(n).join(' | ').slice(0, 200)}`);
      await page.evaluate(() => { window.dash.el.closeSheet(); window.dash.el.go('rooms'); }); await settled(page);
      await set(page, true); await settled(page);
    }
    const n = sent.length;
    const level = await slide();
    check('Light tile: connected, the same slide shows a level and sends (so the check above can see one)', level === 1 && await until(() => sent.length > n), `level ${level}`);
    await page.close();
  }
  { // kid-safe: tap Watching, cut, then type the PIN: signed in, and nothing is sent
    for (const [how, set] of CUTS) {
      const { page, sent } = await start('?sun=up&arr=1&user=kiosk&pins=1', /_set_/);
      await mediaTab(page, 'TV');
      await press(page, panel(page).locator('button.poster', { hasText: 'Backyard Rangers' }));
      await sheetLoaded(page);
      await press(page, panel(page).locator('dash-modal button.watch').first());
      if (await panel(page).locator('dash-modal .adult').count()) await press(page, panel(page).locator('dash-modal .adult').first());
      await set(page, false); await settled(page);
      await type(page, PIN);
      await advance(page, 1000);
      const signed = await page.evaluate(() => !window.dash.el.kidSafe);
      check(`Kid-safe, ${how} at the PIN: signed in, and nothing is sent`, signed && sent.length === 0, `signed ${signed}, ${sent.join(' | ')}`);
      await set(page, true); await settled(page);
      await advance(page, 1000);
      check(`Kid-safe, ${how}: nothing is sent when the connection is back either`, sent.length === 0, sent.join(' | '));
      await page.close();
    }
  }
}
