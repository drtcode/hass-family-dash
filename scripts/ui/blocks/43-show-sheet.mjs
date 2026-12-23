// test:ui block 43: TV & Movies: the show sheet and Watching (v0.22), against a mock where season and episode flags are separate
// Run alone: npm run test:ui -- --only 43
import { base, check, blockLogs, settled, panel, ready, advance, sheetLoaded, postersLoaded, padKeys, PIN, type, until, browser } from '../helpers.mjs';
export const title = '43. TV & Movies: the show sheet and Watching (v0.22), against a mock where season and episode flags are separate';
export default async function () {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function lib(qs, tab = 'TV', vp = { width: 1097, height: 617 }, sys = null) {
      const page = await browser.newPage({ viewport: vp });
      const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
      page.on('console', (m) => logs.push(m.text()));
      await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await page.goto(base + qs, { waitUntil: 'networkidle' });
      await ready(page);
      if (sys) { await page.evaluate((v) => window.dash.sysSet('family-dash-settings', v), sys); await settled(page); }
      await page.evaluate(() => window.dash.el.go('media'));
      await settled(page);
      await panel(page).locator('.mediah [role=tab]', { hasText: tab }).click();
      await postersLoaded(page);
      return page;
    }
    const show = async (page, title) => { await panel(page).locator('button.poster', { hasText: title }).click(); await sheetLoaded(page); };
    const sent = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).map((x) => x[1]), cmd);
    const dialog = (page) => page.evaluate(() => { const m = window.dash.el.shadowRoot.querySelector('dash-modal'); const d = m?.shadowRoot.querySelector('dialog'); const b = m?.shadowRoot.querySelector('.body');
      return d ? { ...JSON.parse(JSON.stringify(d.getBoundingClientRect())), bodyScrolls: b.scrollHeight > b.clientHeight + 1, headerShown: getComputedStyle(m.shadowRoot.querySelector('header')).display !== 'none' } : null; });
    const toggle = (page, n) => panel(page).locator(`dash-modal button.watch[aria-label^="Season ${n}:"]`);
    const s2 = [1021, 1022, 1023, 1024, 1025, 1026];
    const tags = { arr: { quality: 'hd', sonarr: { hd: 4, uhd: 7, tags: { '1': { name: 'Auto', mode: 'optional' }, '2': { name: 'Kids', mode: 'always' } } }, radarr: { hd: 1, uhd: 5 } } };
    for (const [form, vp] of [['1280', { width: 1280, height: 800 }], ['1097', { width: 1097, height: 617 }], ['phone', { width: 390, height: 844 }]]) {
      const page = await lib('?sun=up&arr=1', 'TV', vp, tags);
      const p = panel(page);
      await show(page, 'Harbor Lights');
      const head = (await p.locator('dash-modal .showhead').textContent()).replace(/\s+/g, ' ');
      check(`Show sheet (${form}): title, when it airs, the family folder, its named tags`, await until(async () => /Harbor Lights/.test(head) && /2 seasons/.test(head) && /In the family folder/.test(head)
        && (await p.locator('dash-modal .itag').allTextContents()).join('|') === 'Auto|Kids'), head);
      const d = await dialog(page);
      check(`Show sheet (${form}): its own 56 px close, no dialog header`, await until(async () => !d.headerShown && await p.locator('dash-modal .showhead button.x[aria-label="Close"]').count() === 1
        && (await p.locator('dash-modal .showhead button.x').boundingBox()).height >= 56 - 0.5));
      if (form === 'phone') check('Show sheet (phone): full screen', await until(async () => Math.abs(d.width - 390) < 1 && Math.abs(d.height - 844) < 1), JSON.stringify(d));
      else {
        const f = await p.locator('dash-modal button.findshow').boundingBox();
        check(`Show sheet (${form}): fits the screen; only the seasons scroll; the main button shows`, await until(async () => d.y + d.height <= vp.height + 0.5 && !d.bodyScrolls && f.y + f.height <= d.y + d.height + 0.5), JSON.stringify(d));
      }
      const tap = await page.evaluate(() => parseFloat(getComputedStyle(window.dash.el.shadowRoot.querySelector('.shell')).getPropertyValue('--tap')));
      let hs;
      check(`Show sheet (${form}): taps at least --tap`, await until(async () => { hs = await p.locator('dash-modal button.watch, dash-modal button.findshow, dash-modal .showhead button.x').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height)); return hs.length >= 4 && hs.every((h) => h >= tap - 0.5); }), hs.join(','));
      await page.keyboard.press('Escape'); await settled(page);
      check(`Show sheet (${form}): Esc closes it`, await until(async () => await p.locator('dash-modal').count() === 0));
      if (form === '1097') {
        await show(page, 'Harbor Lights');
        await page.mouse.click(20, 300); await settled(page);
        check('Show sheet: a tap on the backdrop closes it', await p.locator('dash-modal').count() === 0);
        const k = await page.evaluate(() => window.dash.el.whoList()[1]);
        await page.evaluate((key) => window.dash.sysSet('family-dash-settings', { arr: { quality: 'hd', sonarr: { folders: { [key]: '/data/tv' } }, radarr: {} } }), k.key);
        await settled(page);
        await show(page, 'Harbor Lights');
        check('Show sheet: a person’s folder → "In <name>’s folder"', new RegExp(`In ${k.name}’s folder`).test(await p.locator('dash-modal .whochip').textContent()));
      }
      await page.close();
    }
    // I-106: a title's sheet says how old it is: only the time while cut (the line on top says why), the app's words and the time when the app is down
    for (const [form, vp] of [['1097', { width: 1097, height: 617 }], ['phone', { width: 390, height: 844 }]]) {
      const page = await lib('?sun=up&arr=1&arrqueue=library', 'TV', vp);
      const p = panel(page);
      await show(page, 'Backyard Rangers'); // Paused
      const row = p.locator('dash-modal .arrstale');
      const words = async () => (await row.count()) ? (await row.textContent()).replace(/\s+/g, ' ').trim() : '';
      const age = /^Showing what was here at \d{1,2}:\d{2}( [AP]M)?\.$/i;
      const offline = async (off) => { await page.evaluate((o) => { window.__DASH_OFFLINE__ = o; window.dispatchEvent(new Event(o ? 'offline' : 'online')); }, off); await settled(page); };
      const away = async (off) => { await page.evaluate((o) => window.dash.socket(!o), off); await settled(page); };
      const appDown = async (down) => { await page.evaluate(async (d) => { window.__ARR__.down = d; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); }, down); await settled(page); };
      check(`Show sheet (age, ${form}): no row while all is well`, await row.count() === 0);
      for (const [what, cut] of [['offline', offline], ['disconnected', away]]) {
        await cut(true);
        check(`Show sheet (age, ${form}, ${what}): only the time, under the title, with no button`, age.test(await words()) && await row.locator('button').count() === 0
          && await row.evaluate((e) => e.previousElementSibling?.classList.contains('showhead') === true && getComputedStyle(e).marginBottom === '0px'), await words());
        await cut(false);
        check(`Show sheet (age, ${form}, ${what}): gone when the connection is back`, await until(async () => await row.count() === 0), await words());
      }
      await appDown('1');
      check(`Show sheet (age, ${form}): after two misses, the app’s words and the time, with no button`, /^.*Sonarr.*\. Showing what was here at \d{1,2}:\d{2}( [AP]M)?\.$/i.test(await words()) && await row.locator('button').count() === 0, await words());
      await appDown('');
      check(`Show sheet (age, ${form}): gone when the app answers again`, await until(async () => await row.count() === 0), await words());
      await page.close();
    }
    { // &arrqueue=library (v0.38): an episode in the queue says what its download does, amber only while it moves
      const page = await lib('?sun=up&arr=1&arrqueue=library');
      const p = panel(page);
      const lines = () => p.locator('dash-modal .mep small').evaluateAll((els) => els.map((e) => `${e.textContent.trim()}${e.classList.contains('busy') ? ' (busy)' : ''}`));
      await show(page, 'Harbor Lights');
      let l = [];
      check('Show sheet (queue): Harbor Lights’ two episodes say Paused and Stuck, not in amber', await until(async () => { l = await lines(); return l.join('|') === 'Paused|Stuck'; }), l.join('|'));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await show(page, 'Planet Patrol');
      check('Show sheet (queue): a download that can’t be added says so on its episode; the others are still missing', await until(async () => { l = await lines(); return l.length === 3 && l[0] === 'Can’t add' && l.slice(1).every((x) => /^Missing · aired /.test(x)); }), l.join('|'));
      await page.close();
    }
    { // the admin unwatches Season 2: the season flag AND its episodes; the missing ones go
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      check('Watching: Harbor Lights starts with 2 missing', /2 missing/.test(await p.locator('button.poster', { hasText: 'Harbor Lights' }).textContent()));
      await show(page, 'Harbor Lights');
      check('Watching: Season 2 reads Watching', await toggle(page, 2).getAttribute('aria-pressed') === 'true' && /Watching/.test(await toggle(page, 2).textContent()));
      await toggle(page, 2).click(); await until(async () => (await sent(page, 'family_dash_sonarr_set_season')).length > 0 && (await sent(page, 'family_dash_sonarr_set_episodes')).length > 0);
      const ss = (await sent(page, 'family_dash_sonarr_set_season')).at(-1) ?? {};
      const se = (await sent(page, 'family_dash_sonarr_set_episodes')).at(-1) ?? {};
      check('Watching (unwatch): set_season {series 1, season 2, false} and set_episodes with all Season 2 episodes, false', ss.series_id === 1 && ss.season === 2 && ss.monitored === false
        && JSON.stringify([...(se.episode_ids ?? [])].sort()) === JSON.stringify(s2) && se.monitored === false, JSON.stringify({ ss, se }));
      check('Watching (unwatch): the toggle reads Not watching; Season 2’s missing pills and the Find button are gone', await until(async () => await toggle(page, 2).getAttribute('aria-pressed') === 'false'
        && await p.locator('dash-modal .mep').count() === 0 && await p.locator('dash-modal button.findshow').count() === 0));
      await page.keyboard.press('Escape'); await settled(page);
      check('Watching (unwatch): the library no longer counts them missing', await until(async () => !/missing/.test(await p.locator('button.poster', { hasText: 'Harbor Lights' }).textContent())));
      await show(page, 'Harbor Lights');
      await toggle(page, 2).click(); await until(async () => (await sent(page, 'family_dash_sonarr_set_season')).length > 1 && (await sent(page, 'family_dash_sonarr_set_episodes')).length > 1);
      const ss2 = (await sent(page, 'family_dash_sonarr_set_season')).at(-1) ?? {};
      const se2 = (await sent(page, 'family_dash_sonarr_set_episodes')).at(-1) ?? {};
      check('Watching (re-watch): both calls with true; the missing ones come back', await until(async () => ss2.monitored === true && se2.monitored === true && await p.locator('dash-modal .mep').count() === 2
        && /Find the 2 missing/.test(await p.locator('dash-modal button.findshow').textContent())));
      await page.close();
    }
    { // control: a season-only payload must NOT clear the missing ones (the mock isn't lenient)
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      await page.evaluate(async () => { await window.dash.el.hass.callService('rest_command', 'family_dash_sonarr_set_season', { series_id: 1, season: 2, monitored: false }, undefined, false, true); await window.dash.el.loadArr(true); });
      await settled(page);
      await show(page, 'Harbor Lights');
      check('Watching (control): set_season alone leaves the 2 missing episodes missing', await until(async () => /Find the 2 missing/.test(await p.locator('dash-modal button.findshow').textContent()) && await p.locator('dash-modal .mep').count() === 2
        && await toggle(page, 2).getAttribute('aria-pressed') === 'false'));
      await page.close();
    }
    { // the kid-safe tablet: 🔒 both ways, the PIN, the sheet comes back, both calls
      const page = await lib('?sun=up&arr=1&user=kiosk&pins=1', 'TV', undefined, tags);
      const p = panel(page);
      await show(page, 'Backyard Rangers'); // on the HD profile
      check('Quality (kid): 🔒 only on the other tiers', await p.locator('dash-modal .showqual button.q4k svg').count() === 1 && await p.locator('dash-modal .showqual button.qhd svg').count() === 0
        && await p.locator('dash-modal .showqual [role=radiogroup] [role=radio][aria-checked="true"]').count() === 1);
      await page.keyboard.press('Escape'); await settled(page);
      await show(page, 'Harbor Lights');
      check('Watching (kid): the toggles show 🔒', await until(async () => await toggle(page, 2).locator('svg').count() === 1));
      await toggle(page, 2).click(); await settled(page);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Watching (kid): the PIN pad, nothing sent', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_set_season')).length);
      await type(page, PIN); await until(async () => (await sent(page, 'family_dash_sonarr_set_episodes')).length === 1);
      check('Watching (kid): after the PIN the sheet is back and both calls went', await p.locator('dash-modal .showhead').count() === 1
        && (await sent(page, 'family_dash_sonarr_set_season')).length === 1 && (await sent(page, 'family_dash_sonarr_set_episodes')).length === 1);
      await page.close();
    }
    {
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      await p.locator('button.watching').click(); await settled(page); // Paper Boats isn't watched: it shows with Watching off (v0.29)
      await show(page, 'Paper Boats');
      check('Watching: a show not watched in Sonarr → no toggles, "Turn it on in Sonarr first"', await p.locator('dash-modal button.watch').count() === 0
        && /Not watching this show\. Turn it on in Sonarr first\./.test(await p.locator('dash-modal .seasons').textContent()));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await p.locator('button.watching').click(); await settled(page); // back on (TV's own switch; Movies has its own, v0.30)
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await show(page, 'The Long Way Home');
      check('Watching (movie): no seasons, one "This movie" row with a toggle', await p.locator('dash-modal .season').count() === 1 && /This movie/.test(await p.locator('dash-modal .season').textContent())
        && await p.locator('dash-modal button.watch').count() === 1);
      await p.locator('dash-modal button.watch').click(); await until(async () => (await sent(page, 'family_dash_radarr_set_monitored')).length > 0);
      const m = (await sent(page, 'family_dash_radarr_set_monitored')).at(-1) ?? {};
      check('Watching (movie): the toggle → radarr_set_monitored {movie 1, false}', await until(async () => m.movie_id === 1 && m.monitored === false && await p.locator('dash-modal button.watch').getAttribute('aria-pressed') === 'false'), JSON.stringify(m));
      await page.close();
    }
    {
      const page = await lib('?sun=up&arr=1&arrold=021');
      const p = panel(page);
      await show(page, 'Harbor Lights');
      check('Watching, v0.21 package: no toggles, a note to run the installer line again', await p.locator('dash-modal button.watch').count() === 0 && /run the installer line again/.test(await p.locator('dash-modal .watchnote').textContent()));
      await page.evaluate(() => { window.dash.el.closeSheet(); window.dash.el.go('now'); }); await settled(page);
      await p.locator('button.gear').click(); await settled(page);
      check('Watching, v0.21 package: Settings says "To get the latest TV & Movies features, run the installer line again"', /To get the latest TV & Movies features, run the installer line again/.test(await p.locator('dash-modal .arrnew').textContent()));
      await page.close();
    }
  }
}
