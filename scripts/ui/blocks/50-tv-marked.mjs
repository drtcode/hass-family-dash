// test:ui block 50: TV & Movies: the Marked for delete list and Undo (v0.32): the titles Delete hid, and Undo takes the "delete" tag off again
// Run alone: npm run test:ui -- --only 50
import { base, check, settled, panel, typePad, ready, advance, sheetLoaded, postersLoaded, padKeys, hold, PIN, until, browser } from '../helpers.mjs';
export const title = '50. TV & Movies: Marked for delete and Undo (v0.32)';
export default async function () {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
  async function lib(qs, tab = 'TV', vp = { width: 1097, height: 617 }) {
    const page = await browser.newPage({ viewport: vp });
    await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
    await page.goto(base + qs, { waitUntil: 'networkidle' });
    await ready(page);
    await page.evaluate(() => window.dash.el.go('media'));
    await settled(page);
    await panel(page).locator('.mediah [role=tab]', { hasText: tab }).click();
    await postersLoaded(page);
    return page;
  }
  const calls = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).map((x) => x[1]), cmd);
  const sheet = (page) => panel(page).locator('dash-modal');
  const marked = (page) => panel(page).locator('button.markedbtn');
  const undo = (page, title) => sheet(page).locator(`.marked button.undo[aria-label="Undo delete of ${title}"]`);
  const section = (page, name) => sheet(page).locator(`.marked section[aria-label="${name}"]`);
  const posters = (page) => panel(page).locator('button.poster').allTextContents();
  const listed = async (page, title) => (await posters(page)).some((t) => t.includes(title));
  const openList = async (page) => { await marked(page).click(); await settled(page); };
  const focused = (page) => page.evaluate(() => { const a = window.dash.el.shadowRoot.activeElement; return `${a?.className ?? ''}|${a?.getAttribute('aria-label') ?? ''}|${a?.getAttribute('role') ?? ''}|${(a?.textContent ?? '').trim()}`; });
  const down = (page, which) => page.evaluate(async (w) => { window.__ARR__.down = w; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); }, which);
  const anyTitle = (page) => page.evaluate(() => /Backyard Rangers|Clockwork Fox/.test(window.dash.el.shadowRoot.textContent));

  { // 1. a grown-up: the button, the list, Delete adds to it at once
    const none = await lib('?sun=up&arr=1');
    check('Marked: no button without a tagged title', await marked(none).count() === 0);
    await none.close();
    const page = await lib('?sun=up&arr=1&arrdel=1');
    check('Marked: the button says "2 marked for delete" (both apps together), last in the side column, under Find all missing', await until(async () => (await marked(page).textContent())?.trim() === '2 marked for delete')
      && await page.evaluate(() => { const b = window.dash.el.shadowRoot.querySelector('.libside').lastElementChild; return b.classList.contains('markedbtn') && b.previousElementSibling.classList.contains('missbox'); }));
    await openList(page);
    check('Marked: the sheet lists Backyard Rangers under TV shows and Clockwork Fox under Movies', (await section(page, 'TV shows').locator('.frow b').allTextContents()).join('|') === 'Backyard Rangers'
      && (await section(page, 'Movies').locator('.frow b').allTextContents()).join('|') === 'Clockwork Fox');
    check('Marked: the top line says where to remove them', /^These are hidden here\. Remove them for good in Sonarr or Radarr\.$/.test((await sheet(page).locator('.markedtop').textContent()).trim()));
    check('Marked: each row has its line under the title and an Undo', await sheet(page).locator('.frow small').first().textContent().then((t) => /Season 4/.test(t)) && await sheet(page).locator('.marked button.undo').count() === 2);
    await page.keyboard.press('Escape'); await settled(page);
    check('Marked: closing puts focus back on the button', /markedbtn/.test(await focused(page)), await focused(page));
    await panel(page).locator('button.poster', { hasText: 'Planet Patrol' }).click(); await sheetLoaded(page);
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await page.evaluate(() => { window.__ARR__.hold = 'series'; }); // the library load after Delete doesn't answer: the count is the dashboard's own
    await hold(page, sheet(page).locator('hold-button.delhold button'), 1600);
    check('Marked: deleting Planet Patrol makes it 3, before any library load answers', await until(async () => (await marked(page).textContent())?.trim() === '3 marked for delete'), await marked(page).textContent());
    await openList(page);
    check('Marked: the list is in A–Z order under each heading', (await section(page, 'TV shows').locator('.frow b').allTextContents()).join('|') === 'Backyard Rangers|Planet Patrol');
    await page.close();
  }

  { // 2. Undo: a show through Sonarr, then a movie through Radarr
    const page = await lib('?sun=up&arr=1&arrdel=1');
    await openList(page);
    await undo(page, 'Backyard Rangers').click(); await settled(page);
    check('Marked (Undo): the row says "Bringing it back…" and every Undo is off while it runs', /Bringing it back…/.test(await sheet(page).locator('.marked').textContent())
      && await sheet(page).locator('.marked button.undo').evaluateAll((els) => els.every((b) => b.disabled)));
    check('Marked (Undo): one call, series_id 2 and tag_id 9', await until(async () => (await calls(page, 'family_dash_sonarr_undo_delete')).length === 1)
      && JSON.stringify((await calls(page, 'family_dash_sonarr_undo_delete'))[0]) === '{"series_id":2,"tag_id":9}' && !(await calls(page, 'family_dash_radarr_undo_delete')).length, JSON.stringify(await calls(page, 'family_dash_sonarr_undo_delete')));
    check('Marked (Undo): the row goes and "Backyard Rangers is back." shows', await until(async () => await undo(page, 'Backyard Rangers').count() === 0 && (await sheet(page).locator('.backline[role="status"]').textContent())?.trim() === 'Backyard Rangers is back.'));
    check('Marked (Undo): focus moves to the next Undo', await until(async () => /Undo delete of Clockwork Fox/.test(await focused(page))), await focused(page));
    check('Marked (Undo): the title is in the TV list again', await until(async () => await listed(page, 'Backyard Rangers')));
    await advance(page, 3500);
    check('Marked (Undo): it stays after the 3 s reload', await listed(page, 'Backyard Rangers'));
    await advance(page, 7500);
    check('Marked (Undo): it stays after the 10 s reload, and the button says 1', await listed(page, 'Backyard Rangers') && (await marked(page).textContent()).trim() === '1 marked for delete');
    await undo(page, 'Clockwork Fox').click();
    check('Marked (Undo): the movie goes through Radarr (movie_id 2, tag_id 9)', await until(async () => (await calls(page, 'family_dash_radarr_undo_delete')).length === 1)
      && JSON.stringify((await calls(page, 'family_dash_radarr_undo_delete'))[0]) === '{"movie_id":2,"tag_id":9}', JSON.stringify(await calls(page, 'family_dash_radarr_undo_delete')));
    check('Marked (Undo): the empty sheet says so, with focus on the status line', await until(async () => /Nothing is marked for delete\./.test(await sheet(page).locator('.marked').textContent()) && /backline.*Clockwork Fox is back\./.test(await focused(page))), await focused(page));
    check('Marked (Undo): the button is gone', await marked(page).count() === 0);
    await page.keyboard.press('Escape'); await settled(page);
    check('Marked (Undo): closing then puts focus on the selected Media tab', await until(async () => /\|tab\|TV/.test(await focused(page))), await focused(page));
    await panel(page).locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
    check('Marked (Undo): the movie is in the Movies list again', await until(async () => await listed(page, 'Clockwork Fox')));
    await page.close();
  }

  { // 2b. closing the list and opening it again while an Undo runs keeps every Undo off
    const page = await lib('?sun=up&arr=1&arrdel=1');
    await openList(page);
    await undo(page, 'Backyard Rangers').click(); await settled(page);
    // close and open again in one go: page time keeps moving, and the Undo takes about half a second
    await page.evaluate(async () => { const el = window.dash.el; el.closeSheet(); await el.updateComplete; el.shadowRoot.querySelector('button.markedbtn').click(); await el.updateComplete; });
    await settled(page);
    check('Marked (reopened mid-Undo): the row still says "Bringing it back…" and every Undo is off', /Bringing it back…/.test(await sheet(page).locator('.marked').textContent())
      && await sheet(page).locator('.marked button.undo').count() === 2 && await sheet(page).locator('.marked button.undo').evaluateAll((els) => els.every((b) => b.disabled)));
    await advance(page, 700);
    check('Marked (reopened mid-Undo): it ends as usual, and the other Undo is on again', await until(async () => await undo(page, 'Backyard Rangers').count() === 0 && await undo(page, 'Clockwork Fox').isEnabled()));
    await page.close();
  }

  { // 3. a library load that began before the Undo does not hide the title again
    const page = await lib('?sun=up&arr=1&arrdel=1');
    await openList(page);
    await page.evaluate(() => { window.__ARR__.hold = 'series'; window.__FLIGHT__ = window.dash.el.loadArr(true); });
    await advance(page, 400); // longer than the mock's 250 ms: the other lists answer, the series list is held
    await undo(page, 'Backyard Rangers').click();
    check('Marked (load in flight): the Undo is done while the old load waits', await until(async () => /Backyard Rangers is back\./.test(await sheet(page).locator('.marked').textContent())));
    await advance(page, 700); // the load the Undo started answers; the 3 s reload has not run
    const after = await page.evaluate(async () => { window.__ARR__.release(); await window.__FLIGHT__; const el = window.dash.el; return { shown: el.arr.series.some((x) => x.id === 2), hidden: el.arrHidden.tv, marked: el.arrMarked.tv.map((x) => x.id) }; });
    check('Marked (load in flight): the old answer does not hide the show again', after.shown && !after.hidden.includes(2) && !after.marked.includes(2), JSON.stringify(after));
    await page.close();
  }

  { // 4. a failed call keeps the row and says why
    const page = await lib('?sun=up&arr=1&arrdel=undofail');
    await openList(page);
    await undo(page, 'Backyard Rangers').click();
    check('Marked (fails): the reason shows on the row, the row stays', await until(async () => /Sonarr isn’t answering \(error 500\)/.test(await sheet(page).locator('.marked .repmsg').textContent().catch(() => ''))) && await undo(page, 'Backyard Rangers').isEnabled()
      && !/is back/.test(await sheet(page).locator('.marked').textContent()));
    check('Marked (fails): the reason is in ink, not red', await sheet(page).locator('.marked .repmsg').evaluate((el) => getComputedStyle(el).color === getComputedStyle(el.closest('.frow').querySelector('b')).color));
    await page.close();
  }

  { // 5. a package from before v0.32: the list, no Undo, the installer note
    const page = await lib('?sun=up&arr=1&arrdel=1&arrold=031');
    await openList(page);
    check('Marked (v0.31 package): the list shows without Undo, with the installer note', await sheet(page).locator('.marked .frow').count() === 2 && await sheet(page).locator('.marked button.undo').count() === 0
      && /To undo here, run the installer line again \(Settings → Movies & TV\)\./.test(await sheet(page).locator('.marked').textContent()));
    await page.keyboard.press('Escape'); await settled(page);
    await panel(page).locator('button.gear').click(); await settled(page);
    check('Marked (v0.31 package): Settings → Movies & TV shows the installer reminder', /run the installer line again/i.test(await sheet(page).textContent()));
    await page.close();
  }

  { // 6. HA4: each row follows its own app; offline turns both off; each section says why and how old
    const page = await lib('?sun=up&arr=1&arrdel=1');
    await down(page, 'radarr'); await settled(page);
    await openList(page);
    check('Marked (Radarr down): the movie’s Undo is off, the show’s is on', await undo(page, 'Clockwork Fox').isDisabled() && await undo(page, 'Backyard Rangers').isEnabled());
    const why = (await section(page, 'Movies').locator('.markednote[role="status"]').textContent().catch(() => '')).trim();
    check('Marked (Radarr down): the Movies section says why and the time of the rows, TV shows has no note', /^Couldn’t reach Radarr\. Showing what was here at \d{1,2}:\d{2}( [ap]m)?\. Undo is off until it’s back\.$/.test(why) && await section(page, 'TV shows').locator('.markednote').count() === 0, why);
    await page.evaluate(() => { window.__ARR__.down = ''; window.__DASH_OFFLINE__ = true; window.dispatchEvent(new Event('offline')); }); await settled(page);
    const notes = (await sheet(page).locator('.marked section .markednote').allTextContents()).map((t) => t.trim());
    check('Marked (offline): both Undos are off and both sections say the screen is offline', await undo(page, 'Clockwork Fox').isDisabled() && await undo(page, 'Backyard Rangers').isDisabled()
      && notes.length === 2 && notes.every((t) => /^This screen is offline\. Showing what was here at .+ Undo is off until it’s back\.$/.test(t)), notes.join(' | '));
    await page.close();
  }

  { // 7. kid-safe: the lock, the PIN, then the list; no title before it
    const adult = await lib('?sun=up&arr=1&arrdel=1');
    const adultIcon = await marked(adult).locator('svg path').first().getAttribute('d');
    await adult.close();
    const page = await lib('?sun=up&arr=1&arrdel=1&user=kiosk&pins=1');
    const p = panel(page);
    check('Marked (kid): the button shows the count and a lock', (await marked(page).textContent()).trim() === '2 marked for delete' && (await marked(page).locator('svg path').first().getAttribute('d')) !== adultIcon);
    check('Marked (kid): no hidden title is anywhere in the page', !(await anyTitle(page)));
    await openList(page);
    check('Marked (kid): the tap opens the PIN pad, still with no title', await padKeys(p) === 11 && !(await anyTitle(page)));
    await typePad(page, PIN);
    check('Marked (kid): after the PIN the list is open', await sheet(page).locator('.marked .frow').count() === 2);
    await undo(page, 'Backyard Rangers').click();
    check('Marked (kid): Undo works after the one PIN, with no second lock', await until(async () => (await calls(page, 'family_dash_sonarr_undo_delete')).length === 1) && await sheet(page).locator('.keys').count() === 0);
    check('Marked (kid): a sheet’s Undo button has no lock', await sheet(page).locator('.marked button.undo svg').count() === 0);
    await page.keyboard.press('Escape'); await settled(page);
    check('Marked (kid): closing puts focus on the selected Media tab', await until(async () => /\|tab\|TV/.test(await focused(page))), await focused(page));
    await page.close();
  }

  { // 8. kid-safe: adult mode ends; the sheet closes by itself, and a tap or Enter on Undo sends nothing
    const openKid = async () => {
      const page = await lib('?sun=up&arr=1&arrdel=1&user=kiosk&pins=1&adultms=20000');
      await openList(page);
      await padKeys(panel(page));
      await typePad(page, PIN);
      return page;
    };
    const idle = await openKid();
    check('Marked (kid, adult mode ends): the list is open after the PIN', await sheet(idle).locator('.marked .frow').count() === 2);
    await advance(idle, 20000 + 5000 + 500); // page time: the limit, one 5 s idle tick, and 500 ms
    check('Marked (kid, adult mode ends): untouched, the sheet closes', await sheet(idle).count() === 0 && !(await anyTitle(idle)));
    await idle.close();
    const tap = await openKid();
    const box = await undo(tap, 'Backyard Rangers').boundingBox();
    await tap.evaluate(() => { window.dash.el.lastReal -= 60_000; }); // adult mode is over; the idle tick has not run yet
    await tap.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await advance(tap, 600); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Marked (kid, adult mode over): a tap on Undo closes the sheet and sends nothing', await sheet(tap).count() === 0 && !(await calls(tap, 'family_dash_sonarr_undo_delete')).length);
    await openList(tap);
    check('Marked (kid, adult mode over): the button asks for the PIN again', await padKeys(panel(tap)) === 11);
    await tap.close();
    const key = await openKid();
    await undo(key, 'Backyard Rangers').focus();
    await key.evaluate(() => { window.dash.el.lastReal -= 60_000; });
    await key.keyboard.press('Enter');
    await advance(key, 600); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
    check('Marked (kid, adult mode over): Enter on Undo closes the sheet and sends nothing', await sheet(key).count() === 0 && !(await calls(key, 'family_dash_sonarr_undo_delete')).length);
    await key.close();
  }

  { // 9. sizes: tap targets on both, no sideways scroll on the phone
    for (const [form, vp, min] of [['1097', { width: 1097, height: 617 }, 56], ['phone', { width: 390, height: 844 }, 44]]) {
      const page = await lib('?sun=up&arr=1&arrdel=1', 'TV', vp);
      await marked(page).scrollIntoViewIfNeeded();
      const b = await marked(page).boundingBox();
      await openList(page);
      const heights = await sheet(page).locator('.marked button.undo').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      check(`Marked (${form}): the button and every Undo are at least ${min} px`, b.height >= min - 0.5 && heights.length === 2 && heights.every((h) => h >= min - 0.5), `${b.height} ${heights.join(',')}`);
      const wide = await page.evaluate(() => { const m = window.dash.el.shadowRoot.querySelector('dash-modal'); const body = m.shadowRoot.querySelector('.body'); return { page: document.documentElement.scrollWidth > innerWidth, body: body.scrollWidth > body.clientWidth + 1 }; });
      check(`Marked (${form}): the sheet fits with no sideways scroll`, !wide.page && !wide.body, JSON.stringify(wide));
      await page.close();
    }
  }

  { // 10. a full Downloading card: Find all missing and the button under it are reached by scrolling the column
    const page = await lib('?sun=up&arr=big&arrdel=1');
    await page.evaluate(async () => {
      for (let i = 0; i < 8; i++) window.__ARR__.queue.sonarr.push({ id: 60 + i, seriesId: 13 + i, status: 'downloading', size: 1000, sizeleft: 500, series: { title: `Extra show ${i}` }, episode: { seasonNumber: 1, episodeNumber: i + 1, title: 'Episode' }, downloadId: `x${i}` });
      await window.dash.el.loadArr(false);
    });
    await settled(page);
    const reach = () => page.evaluate(() => {
      const side = window.dash.el.shadowRoot.querySelector('.libside');
      side.scrollTop = side.scrollHeight;
      const s = side.getBoundingClientRect();
      const at = ['.findall', '.markedbtn'].map((sel) => { const r = side.querySelector(sel).getBoundingClientRect(); return { inColumn: r.top >= s.top - 1 && r.bottom <= s.bottom + 1, onScreen: r.top >= -1 && r.bottom <= innerHeight + 1, at: [r.top, r.bottom] }; });
      return { scrolls: side.scrollHeight > side.clientHeight, inColumn: at.every((x) => x.inColumn), onScreen: at.every((x) => x.onScreen), s: [s.top, s.bottom], at: at.map((x) => x.at) };
    });
    const top = await reach();
    check('Marked (1097 × 617, a full queue): the column scrolls by itself to Find all missing and the button under it', top.scrolls && top.inColumn, JSON.stringify(top));
    await page.evaluate(() => scrollTo(0, 400)); await settled(page);
    const stuck = await reach();
    check('Marked (1097 × 617, a full queue): with the column stuck at the top, both are on screen', stuck.inColumn && stuck.onScreen, JSON.stringify(stuck));
    await page.close();
  }
}
