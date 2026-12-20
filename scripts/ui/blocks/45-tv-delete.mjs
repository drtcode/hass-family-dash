// test:ui block 45: TV & Movies: Delete (v0.24): the title is tagged "delete" in Sonarr or Radarr and hidden everywhere; nothing is deleted
// Run alone: npm run test:ui -- --only 45
import { base, check, settled, panel, typePad, ready, advance, sheetLoaded, postersLoaded, padKeys, hold, PIN, until, browser } from '../helpers.mjs';
export const title = '45. TV & Movies: Delete (v0.24)';
export default async function () {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
  async function lib(qs, tab = 'TV', vp = { width: 1097, height: 617 }, sys = null) {
    const page = await browser.newPage({ viewport: vp });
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
  const open1 = async (page, title) => { await panel(page).locator('button.poster', { hasText: title }).click(); await sheetLoaded(page); };
  const calls = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).map((x) => x[1]), cmd);
  const sheet = (page) => panel(page).locator('dash-modal');
  const posters = (page) => panel(page).locator('button.poster').allTextContents();
  const missing = async (page) => Number(/(\d+) missing/.exec(await panel(page).locator('.missbox b.num').textContent())?.[1] ?? -1);
  const holdDelete = async (page) => { await hold(page, sheet(page).locator('hold-button.delhold button'), 1600); await settled(page); };
  const search = async (page, term = '*') => {
    const p = panel(page);
    await p.locator('button.arradd').click(); await settled(page);
    await p.locator('dash-modal input.arrq').fill(term); await p.locator('dash-modal .addsearch button').click(); await settled(page);
  };
  const tvTab = async (page) => (await panel(page).locator('.mediah [role=tab]', { hasText: 'TV' }).textContent()).replace(/\s+/g, ' ').trim();
  const mvTab = async (page) => (await panel(page).locator('.mediah [role=tab]', { hasText: 'Movies' }).textContent()).replace(/\s+/g, ' ').trim();

  { // 1. a title already tagged "delete" is hidden everywhere
    const base0 = await lib('?sun=up&arr=1');
    const baseMissing = await missing(base0), baseTv = await tvTab(base0);
    check('Delete: without a tagged title, Backyard Rangers is listed', await until(async () => (await posters(base0)).some((t) => /Backyard Rangers/.test(t))));
    await base0.close();
    const page = await lib('?sun=up&arr=1&arrdel=1');
    const p = panel(page);
    check('Delete: a title tagged "delete" is not in the TV list', await until(async () => !(await posters(page)).some((t) => /Backyard Rangers/.test(t)) && (await posters(page)).length === 9)); // 12 shows, 1 deleted, the 2 the app doesn't watch off the default list
    check('Delete: the TV tab count drops by one', await until(async () => baseTv.endsWith('12') && (await tvTab(page)).endsWith('11')), `${baseTv} → ${await tvTab(page)}`);
    check('Delete: Downloading, Missing and the lists name nothing hidden', !(await p.locator('main').innerText()).includes('Backyard Rangers'));
    await p.locator('input.libq').fill('backyard'); await settled(page);
    check('Delete: Find in TV does not find it', (await posters(page)).length === 0);
    await p.locator('input.libq').fill(''); await p.locator('.libsort button', { hasText: 'A–Z' }).click(); await settled(page);
    check('Delete: A–Z does not list it', !(await posters(page)).some((t) => /Backyard Rangers/.test(t)));
    let gone;
    check('Delete: the missing total counts neither the hidden show’s episode nor the hidden movie', await until(async () => { gone = await missing(page); return gone === baseMissing - 1; }), `${baseMissing} → ${gone}`);
    await search(page, '*');
    check('Delete: Add a show’s results drop a hidden title', await until(async () => (await panel(page).locator('dash-modal .frow').count()) === 6 && !/Backyard Rangers/.test(await panel(page).locator('dash-modal').textContent())));
    await page.keyboard.press('Escape'); await settled(page);
    await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
    check('Delete: a movie tagged "delete" is not in the Movies list, its tab count drops', !(await posters(page)).some((t) => /Clockwork Fox/.test(t)) && /7$/.test(await mvTab(page)), await mvTab(page));
    check('Delete: Movies shows nothing of it in Downloading either', !(await p.locator('main').innerText()).includes('Clockwork Fox'));
    await search(page, '*');
    check('Delete: Add a movie’s results drop a hidden title', await until(async () => (await panel(page).locator('dash-modal .frow').count()) === 6 && !/Clockwork Fox/.test(await panel(page).locator('dash-modal').textContent())));
    await page.close();
  }

  { // 2. Delete, Cancel sends nothing; the hold makes the tag, tags the show, hides it
    const page = await lib('?sun=up&arr=1');
    const p = panel(page);
    await open1(page, 'Planet Patrol');
    const del = sheet(page).locator('button.delshow');
    check('Delete: a show’s page has Delete under Find missing', await del.count() === 1 && /^Delete$/.test((await del.textContent()).trim()));
    const above = await sheet(page).locator('button.findshow').boundingBox(), below = await del.boundingBox();
    check('Delete: it sits below Find missing', below.y > above.y);
    await del.click(); await settled(page);
    const row = sheet(page).locator('.delrow');
    check('Delete: the confirm row says what happens, with Cancel and Hold to delete', /Delete “Planet Patrol”\? It leaves the dashboard now\. A grown-up removes it for good later\./.test(await row.textContent())
      && await row.locator('button.delcancel').count() === 1 && await row.locator('hold-button.delhold').count() === 1 && await sheet(page).locator('button.delshow').count() === 0);
    check('Delete: focus moves to Cancel', await until(async () => await page.evaluate(() => window.dash.el.shadowRoot.activeElement?.classList.contains('delcancel'))));
    await row.locator('button.delcancel').click(); await settled(page);
    await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete: Cancel puts the Delete button back and sends nothing', await sheet(page).locator('button.delshow').count() === 1 && !(await calls(page, 'family_dash_sonarr_mark_delete')).length && !(await calls(page, 'family_dash_sonarr_make_delete_tag')).length);
    check('Delete: focus goes back to Delete', await until(async () => await page.evaluate(() => window.dash.el.shadowRoot.activeElement?.classList.contains('delshow'))));
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await hold(page, sheet(page).locator('hold-button.delhold button'), 300);
    await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete: a short press sends nothing', !(await calls(page, 'family_dash_sonarr_make_delete_tag')).length);
    await holdDelete(page);
    let make, mark;
    check('Delete: the hold makes the "delete" tag, then tags the show (series_id and tag_id 9)', await until(async () => { make = await calls(page, 'family_dash_sonarr_make_delete_tag'); mark = await calls(page, 'family_dash_sonarr_mark_delete'); return make.length === 1 && mark.length === 1 && mark[0].series_id === 4 && mark[0].tag_id === 9; }), JSON.stringify(mark));
    check('Delete: the sheet closes and the title is gone', await until(async () => await sheet(page).count() === 0 && !(await posters(page)).some((t) => /Planet Patrol/.test(t))));
    await advance(page, 3500); // page time: the library reloads again
    check('Delete: it stays gone after the library reloads', !(await posters(page)).some((t) => /Planet Patrol/.test(t)) && /11$/.test(await tvTab(page)), await tvTab(page));
    await page.close();
    const mv = await lib('?sun=up&arr=1', 'Movies');
    await open1(mv, 'The Paper Kite');
    await sheet(mv).locator('button.delshow').click(); await settled(mv);
    await holdDelete(mv);
    let mmake, mmark;
    check('Delete: a movie is tagged through Radarr (movie_id and tag_id 9)', await until(async () => { mmake = await calls(mv, 'family_dash_radarr_make_delete_tag'); mmark = await calls(mv, 'family_dash_radarr_mark_delete'); return mmake.length === 1 && mmark.length === 1 && mmark[0].movie_id === 7 && mmark[0].tag_id === 9; }), JSON.stringify(mmark));
    check('Delete: the movie’s sheet closes and it is gone', await until(async () => await sheet(mv).count() === 0 && !(await posters(mv)).some((t) => /The Paper Kite/.test(t))));
    await mv.close();
  }

  { // 3. the tag exists: only mark_delete is sent
    const page = await lib('?sun=up&arr=1&arrdel=1');
    await open1(page, 'Planet Patrol');
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await holdDelete(page);
    check('Delete: with the tag already there, only mark_delete is sent', await until(async () => !(await calls(page, 'family_dash_sonarr_make_delete_tag')).length && (await calls(page, 'family_dash_sonarr_mark_delete')).length === 1), JSON.stringify(await page.evaluate(() => window.__ARR__.calls.map((c) => c[0]).slice(-6))));
    await page.close();
  }

  { // 4. kid-safe: the lock, the PIN, the sheet back on the confirm row, then the hold
    const adult = await lib('?sun=up&arr=1');
    await open1(adult, 'Planet Patrol');
    const adultIcon = await sheet(adult).locator('button.delshow svg path').first().getAttribute('d');
    await adult.close();
    const page = await lib('?sun=up&arr=1&user=kiosk&pins=1');
    const p = panel(page);
    await open1(page, 'Planet Patrol');
    check('Delete (kid): the button shows a lock', (await sheet(page).locator('button.delshow svg path').first().getAttribute('d')) !== adultIcon);
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete (kid): the tap opens the PIN pad, nothing sent', await padKeys(p) === 11 && !(await calls(page, 'family_dash_sonarr_mark_delete')).length);
    await typePad(page, PIN);
    check('Delete (kid): after the PIN the sheet is back with the confirm row open', await sheet(page).locator('.showhead').count() === 1 && await sheet(page).locator('.delrow').count() === 1);
    await holdDelete(page);
    check('Delete (kid): the hold tags it', await until(async () => (await calls(page, 'family_dash_sonarr_mark_delete')).length === 1 && !(await posters(page)).some((t) => /Planet Patrol/.test(t))));
    await page.close();
  }

  { // 4b. kid-safe: the PIN opened the row, then adult mode ends: the locked Delete is back and the hold sends nothing
    const page = await lib('?sun=up&arr=1&user=kiosk&pins=1&adultms=20000'); // a 20 s limit: the fake clock runs on by itself, and a slow machine must not end adult mode before the check reads (see block 22)
    const p = panel(page);
    await open1(page, 'Planet Patrol');
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await padKeys(p); // taps the first adult
    await typePad(page, PIN);
    check('Delete (kid, adult mode ends): after the PIN the confirm row is open', await sheet(page).locator('.delrow').count() === 1);
    await advance(page, 14000); // page time: 6 s before the limit
    check('Delete (kid, adult mode ends): the row is still open just before the limit', await sheet(page).locator('.delrow').count() === 1);
    await advance(page, 6000 + 5000 + 500); // page time: the limit, one 5 s idle tick, and 500 ms
    check('Delete (kid, adult mode ends): untouched, the row is gone and the locked Delete button is back', await sheet(page).locator('.delrow').count() === 0 && await sheet(page).locator('button.delshow').count() === 1);
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete (kid, adult mode ends): the next tap asks for the PIN, nothing sent', await padKeys(p) === 11 && !(await calls(page, 'family_dash_sonarr_mark_delete')).length);
    await page.close();
  }

  { // 5. a failed call: the sheet stays, the row goes, the error says why, the title stays
    const page = await lib('?sun=up&arr=1&arrdel=fail');
    await open1(page, 'Planet Patrol');
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await holdDelete(page);
    check('Delete (fails): the sheet stays open on the Delete button, with the reason', await until(async () => await sheet(page).count() === 1 && await sheet(page).locator('.delrow').count() === 0
      && await sheet(page).locator('button.delshow').count() === 1 && /Sonarr isn’t answering/.test(await sheet(page).locator('.note').textContent())), await sheet(page).locator('.note').textContent().catch(() => ''));
    await page.keyboard.press('Escape'); await settled(page);
    check('Delete (fails): nothing is hidden', (await posters(page)).some((t) => /Planet Patrol/.test(t)));
    await page.close();
  }

  { // 6. an older package: no Delete, and Settings says to run the installer again
    const page = await lib('?sun=up&arr=1&arrold=023');
    await open1(page, 'Planet Patrol');
    check('Delete (v0.23 package): no Delete button', await sheet(page).locator('button.delshow').count() === 0);
    await page.keyboard.press('Escape'); await settled(page);
    await panel(page).locator('button.gear').click(); await settled(page);
    check('Delete (v0.23 package): Settings → Movies & TV shows the installer reminder', /run the installer line again/i.test(await panel(page).locator('dash-modal').textContent()));
    await page.close();
  }

  { // 7. while the app is down: disabled
    const page = await lib('?sun=up&arr=1');
    await open1(page, 'Planet Patrol');
    await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
    await settled(page);
    check('Delete: disabled while Sonarr is down', await sheet(page).locator('button.delshow').isDisabled());
    await page.close();
    // the confirm row is already open when the app goes down: the hold is off too (HA4)
    const row = await lib('?sun=up&arr=1');
    await open1(row, 'Planet Patrol');
    await sheet(row).locator('button.delshow').click(); await settled(row);
    check('Delete: with the confirm row open and Sonarr up, the hold is live', !(await sheet(row).locator('hold-button.delhold button').isDisabled()));
    await row.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
    await settled(row);
    check('Delete: Sonarr goes down with the confirm row open: the hold is disabled, Cancel is not', await sheet(row).locator('hold-button.delhold button').isDisabled() && !(await sheet(row).locator('button.delcancel').isDisabled()));
    await holdDelete(row);
    await advance(row, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Delete: the hold does nothing while Sonarr is down', !(await calls(row, 'family_dash_sonarr_make_delete_tag')).length && !(await calls(row, 'family_dash_sonarr_mark_delete')).length && await sheet(row).locator('.delrow').count() === 1);
    await row.close();
  }

  { // 8. sizes: the confirm row on a phone, and the tap targets on both
    for (const [form, vp, min] of [['phone', { width: 390, height: 844 }, 44], ['1097', { width: 1097, height: 617 }, 56]]) {
      const page = await lib('?sun=up&arr=1', 'TV', vp);
      await open1(page, 'Planet Patrol');
      const dh = await sheet(page).locator('button.delshow').boundingBox();
      await sheet(page).locator('button.delshow').click(); await settled(page);
      const heights = await sheet(page).locator('button.delcancel, hold-button.delhold').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      check(`Delete (${form}): Delete, Cancel and the hold are at least ${min} px`, dh.height >= min - 0.5 && heights.length === 2 && heights.every((h) => h >= min - 0.5), `${dh.height} ${heights.join(',')}`);
      if (form === 'phone') {
        const wide = await page.evaluate(() => { const m = window.dash.el.shadowRoot.querySelector('dash-modal'); const b = m.shadowRoot.querySelector('.body'); return { page: document.documentElement.scrollWidth > innerWidth, body: b.scrollWidth > b.clientWidth + 1 }; });
        check('Delete (phone): the confirm row fits with no sideways scroll', !wide.page && !wide.body, JSON.stringify(wide));
      } else {
        const d = await page.evaluate(() => { const m = window.dash.el.shadowRoot.querySelector('dash-modal'); const dlg = m.shadowRoot.querySelector('dialog').getBoundingClientRect(); return { top: dlg.top, bottom: dlg.bottom }; });
        check('Delete (1097): the sheet still fits the screen', d.top >= 0 && d.bottom <= vp.height + 0.5, JSON.stringify(d));
      }
      await page.close();
    }
  }

  { // 9. the tag can't be named in Settings, so it can't be a chip, an Always tag or sent on an Add
    const sys = { arr: { quality: 'hd', sonarr: { hd: 4, tags: { '9': { name: 'Bin', mode: 'always' }, '1': { name: 'Auto', mode: 'optional' } } }, radarr: { hd: 1 } } };
    const page = await lib('?sun=up&arr=1&arrdel=1', 'TV', { width: 1097, height: 617 }, sys);
    const p = panel(page);
    await p.locator('button.arradd').click(); await settled(page);
    await p.locator('dash-modal input.arrq').fill('Garden'); await p.locator('dash-modal .addsearch button').click(); await settled(page);
    await p.locator('dash-modal .frow', { hasText: 'Garden Gnome' }).locator('button.addbtn').click(); await settled(page);
    check('Delete: its tag is not a chip on Add (the one named "Auto" is)', /Auto/.test(await p.locator('#addpop').textContent()) && !/Bin/.test(await p.locator('#addpop').textContent()));
    await p.locator('#addpop button.popadd').click(); await settled(page);
    let added;
    check('Delete: an Add sends no "delete" tag', await until(async () => { added = await calls(page, 'family_dash_sonarr_add'); return added.length === 1 && !(added[0].tags ?? []).includes(9); }), JSON.stringify(added[0]));
    await page.keyboard.press('Escape'); await settled(page);
    await p.locator('button.gear').click(); await p.locator('dash-modal .setsheet').waitFor(); await settled(page);
    check('Delete: Settings → Tags on Add lists the other tags but not "delete"', await p.locator('dash-modal input.arrtag.sonarr[data-tag="1"]').count() === 1 && await p.locator('dash-modal input.arrtag.sonarr[data-tag="9"]').count() === 0);
    await page.close();
  }
}
