// test:ui block 47: TV & Movies: Replace on a Downloading row (v0.30): the app drops that download from the client, blocklists the copy and looks for another
// Run alone: npm run test:ui -- --only 47
import { base, check, settled, panel, typePad, ready, advance, sheetLoaded, postersLoaded, padKeys, hold, PIN, until, browser } from '../helpers.mjs';
export const title = '47. TV & Movies: Replace on Downloading rows (v0.30)';
export const parts = 2; // run side by side: the card (1), then fit, motion and the title's sheet (2)
export default async function (part) {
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
  const btn = (page, key) => panel(page).locator(`.dlq button.qrepl[data-rep="${key}"]`);
  const rows = (page) => panel(page).locator('.dlq .qrow');
  const rowsOf = async (page, title) => (await rows(page).allTextContents()).filter((t) => t.includes(title)).length;
  const holdReplace = async (page) => { await hold(page, panel(page).locator('.dlq hold-button.rephold button'), 1600); await advance(page, 300); }; // 300: the mock's service delay
  const tap = async (page, key) => { await btn(page, key).click(); await settled(page); };
  const down = (page, which) => page.evaluate(async (w) => { window.__ARR__.down = w; await window.dash.el.loadArr(false); await window.dash.el.loadArr(false); }, which);

  if (part(1)) { // 1. a grown-up: the button, the confirm row, Cancel, the hold
    const page = await lib('?sun=up&arr=1');
    const p = panel(page);
    check('Replace: every Downloading row has a button, named for its title', await btn(page, 'mv7').getAttribute('aria-label') === 'Replace Clockwork Fox' && await p.locator('.dlq button.qrepl').count() === 5);
    await tap(page, 'mv7');
    check('Replace: a tap swaps the row for the confirm row (words, Cancel, Hold to replace); nothing sent', await p.locator('.dlq .reprow').count() === 1
      && /^Drop this download and look for another copy\?$/.test((await p.locator('.dlq .reprow p').textContent()).trim()) && /Hold to replace/.test(await p.locator('.dlq hold-button.rephold').getAttribute('label') ?? '')
      && !(await calls(page, 'family_dash_radarr_replace')).length);
    check('Replace: the confirm row has focus on Cancel', await page.evaluate(() => window.dash.el.shadowRoot.activeElement?.classList.contains('repcancel')));
    const hold0 = await p.locator('.dlq hold-button.rephold').evaluate((el) => { const cs = getComputedStyle(el); return [cs.getPropertyValue('--hold-bg').trim(), cs.getPropertyValue('--alert-bg').trim(), cs.getPropertyValue('--hold-fg').trim(), cs.getPropertyValue('--alert').trim(), el.getAttribute('duration')]; });
    check('Replace: the hold is the destructive red (--alert-bg, --alert) and lasts 1.2 s', !!hold0[0] && hold0[0] === hold0[1] && hold0[2] === hold0[3] && hold0[4] === '1200', hold0.join('|'));
    await p.locator('.dlq button.repcancel').click(); await settled(page);
    check('Replace: Cancel restores the row and puts focus back on its button', await p.locator('.dlq .reprow').count() === 0 && await btn(page, 'mv7').count() === 1
      && await page.evaluate(() => window.dash.el.shadowRoot.activeElement?.getAttribute('data-rep')) === 'mv7');
    await tap(page, 'mv7');
    await tap(page, 'tv1');
    check('Replace: opening another row’s confirm closes the first (one at a time)', await p.locator('.dlq .reprow').count() === 1 && await btn(page, 'mv7').count() === 1 && await btn(page, 'tv1').count() === 0);
    await p.locator('.dlq button.repcancel').click(); await settled(page);
    await tap(page, 'mv7');
    await holdReplace(page);
    check('Replace: the hold sends one call with that queue id', await until(async () => (await calls(page, 'family_dash_radarr_replace')).length === 1) && (await calls(page, 'family_dash_radarr_replace'))[0].queue_id === 7
      && !(await calls(page, 'family_dash_sonarr_replace')).length, JSON.stringify(await calls(page, 'family_dash_radarr_replace')));
    check('Replace: the row goes at the next queue load', await until(async () => await rowsOf(page, 'Clockwork Fox') === 0, 3000));
    check('Replace: the card says "Looking for another copy of Clockwork Fox." (status)', /^Looking for another copy of Clockwork Fox\.$/.test((await p.locator('.dlq .repdone[role="status"]').textContent()).trim()));
    await advance(page, 1100); // the mock: a Waiting copy of the same title appears with a new id
    await advance(page, 3000); // the reload 3 s after the call
    check('Replace: a Waiting copy of the title appears with a new id', await until(async () => await rowsOf(page, 'Clockwork Fox') === 1) && /Waiting/.test((await rows(page).filter({ hasText: 'Clockwork Fox' }).textContent())) && await btn(page, 'mv7').count() === 0);
    await advance(page, 8000);
    check('Replace: the message is gone after 8 s', await p.locator('.dlq .repdone').count() === 0);
    await page.close();
  }
  if (part(1)) { // 2. a season pack is one download: one row per episode, and all of them go
    const page = await lib('?sun=up&arr=1');
    const p = panel(page);
    check('Replace (pack): the two episodes are two rows', await rowsOf(page, 'Rooftop Garden') === 2);
    await tap(page, 'tv3');
    check('Replace (pack): the confirm on one row says "2 episodes"', /^This drops the whole download: 2 episodes\. Look for another copy\?$/.test((await p.locator('.dlq .reprow p').textContent()).trim()), await p.locator('.dlq .reprow p').textContent());
    await holdReplace(page);
    check('Replace (pack): one call with that row’s id', await until(async () => (await calls(page, 'family_dash_sonarr_replace')).length === 1) && (await calls(page, 'family_dash_sonarr_replace'))[0].queue_id === 3);
    check('Replace (pack): after the hold both rows go', await until(async () => await rowsOf(page, 'Rooftop Garden') === 0, 3000), String(await rowsOf(page, 'Rooftop Garden')));
    await page.close();
  }
  if (part(1)) { // 3. a failed call: the words, then the button again
    const page = await lib('?sun=up&arr=1&arrreplace=fail');
    const p = panel(page);
    await tap(page, 'mv7');
    await holdReplace(page);
    check('Replace (failure): the row says what went wrong and the button is back', await until(async () => /isn’t answering \(error 500\)/.test(await p.locator('.dlq .repmsg').textContent().catch(() => ''))) && await btn(page, 'mv7').count() === 1 && await p.locator('.dlq .reprow').count() === 0);
    check('Replace (failure): the row stays in the queue', await rowsOf(page, 'Clockwork Fox') === 1 && await p.locator('.dlq .repdone').count() === 0);
    await page.close();
  }
  if (part(1)) { // 4. a package from before v0.30, and a download that is done
    const page = await lib('?sun=up&arr=1&arrold=029');
    check('Replace (older package): no button on any row', await rows(page).count() === 5 && await panel(page).locator('.dlq button.qrepl').count() === 0);
    await page.close();
    const q = await lib('?sun=up&arr=1');
    await q.evaluate(async () => {
      window.__ARR__.queue.sonarr.push({ id: 9, seriesId: 3, episodeId: 3011, status: 'completed', trackedDownloadState: 'importPending', size: 1000, sizeleft: 0, series: { title: 'Moon Street Bakery' }, episode: { seasonNumber: 1, episodeNumber: 1, title: 'Episode 1' }, downloadId: 'dl-done' });
      await window.dash.el.loadArr(false);
    });
    await settled(q);
    check('Replace (importing): a row that says "Adding…" has no button, the others keep theirs', await rowsOf(q, 'Moon Street Bakery') === 1 && /Adding…/.test(await rows(q).filter({ hasText: 'Moon Street Bakery' }).textContent()) && await btn(q, 'tv9').count() === 0 && await btn(q, 'mv7').count() === 1);
    await q.close();
  }
  if (part(1)) { // 4b. a download that can't be added offers Replace (I-100)
    const page = await lib('?sun=up&arr=1&arrqueue=library');
    const blocked = ['Planet Patrol', 'Sea of Lanterns'].map((t) => rows(page).filter({ hasText: t }));
    const says = await Promise.all(blocked.map((r) => r.textContent()));
    check('Replace (can’t add): both blocked rows have a button', says.every((s) => /Can’t add/.test(s)) && (await Promise.all(blocked.map((r) => r.locator('button.qrepl').count()))).every((n) => n === 1), says.join('|'));
    const sea = blocked[1].locator('button.qrepl');
    if (await sea.count()) {
      await sea.click(); await settled(page);
      await holdReplace(page);
    }
    const sent = async () => [...await calls(page, 'family_dash_radarr_replace'), ...await calls(page, 'family_dash_sonarr_replace')];
    check('Replace (can’t add): the hold on Sea of Lanterns sends the Radarr call with queue id 34', await until(async () => (await sent()).length === 1) && (await calls(page, 'family_dash_radarr_replace'))[0]?.queue_id === 34, JSON.stringify(await sent()));
    await page.close();
    const kid = await lib('?sun=up&arr=1&arrqueue=library&user=kiosk&pins=1');
    const plain = await lib('?sun=up&arr=1&arrqueue=library');
    const shape = (pg) => rows(pg).filter({ hasText: 'Sea of Lanterns' }).locator('button.qrepl svg path').first().getAttribute('d').catch(() => '');
    const [locked, open] = [await shape(kid), await shape(plain)];
    check('Replace (can’t add): kid-safe shows the lock on it', !!locked && !!open && locked !== open);
    await kid.close();
    await plain.close();
  }
  if (part(1)) { // 4c. an open question goes when its download starts being added; one already sent stays
    /** The queue's Radarr row `id` turns "Adding…" (or back to what it was), and the queue is read again. */
    const adding = async (page, id, yes) => {
      await page.evaluate(async ([i, y]) => {
        const q = window.__ARR__.queue.radarr.find((x) => x.id === i);
        q.was ??= q.trackedDownloadState;
        q.trackedDownloadState = y ? 'importing' : q.was;
        await window.dash.el.loadArr(false);
      }, [id, yes]);
      await settled(page);
    };
    const sent = async (page) => (await calls(page, 'family_dash_radarr_replace')).length;
    for (const [from, qs, id] of [['a running download', '?sun=up&arr=1', 7], ['a “Can’t add” row', '?sun=up&arr=1&arrqueue=library', 34]]) {
      const page = await lib(qs);
      const p = panel(page);
      await tap(page, `mv${id}`);
      check(`Replace (from ${from}): the question is open`, await p.locator('.dlq .reprow').count() === 1);
      await adding(page, id, true);
      check(`Replace (from ${from}): it turns "Adding…" and the question closes, nothing sent`, await p.locator('.dlq .reprow').count() === 0 && await p.locator('.dlq hold-button.rephold').count() === 0 && await btn(page, `mv${id}`).count() === 0 && !(await sent(page)));
      await adding(page, id, false);
      check(`Replace (from ${from}): back again, the button returns and the question stays closed`, await btn(page, `mv${id}`).count() === 1 && await p.locator('.dlq .reprow').count() === 0);
      await page.close();
    }
    { // on the title's sheet
      const page = await lib('?sun=up&arr=1', 'Movies');
      await panel(page).locator('button.poster', { hasText: 'Clockwork Fox' }).click(); await sheetLoaded(page);
      const showdl = panel(page).locator('dash-modal .showdl');
      await showdl.locator('button.qrepl').click(); await settled(page);
      const open = await showdl.locator('.reprow').count() === 1;
      await adding(page, 7, true);
      check('Replace (sheet): an open question closes when the download turns "Adding…"', open && await showdl.locator('.reprow').count() === 0 && await showdl.locator('button.qrepl').count() === 0);
      await page.close();
    }
    { // already sent: "Replacing…" stays. The state is set here: the mock answers too soon to change the queue in between.
      const page = await lib('?sun=up&arr=1');
      const p = panel(page);
      await tap(page, 'mv7');
      await page.evaluate(() => { window.dash.el.arrRep = { ...window.dash.el.arrRep, state: 'busy' }; });
      await adding(page, 7, true);
      check('Replace (sent): while busy the row stays "Replacing…" though the download turns "Adding…"', await p.locator('.dlq .reprow').count() === 1 && /Replacing…/.test(await p.locator('.dlq .reprow p').textContent()));
      await page.close();
    }
  }
  if (part(1)) { // 5. each row follows its own app's health
    const page = await lib('?sun=up&arr=1');
    await down(page, 'radarr'); await settled(page);
    check('Replace (health): Radarr down, on the TV tab: the movie row’s Replace is disabled, a show row’s is not', await btn(page, 'mv7').isDisabled() && await btn(page, 'tv1').isEnabled() && await btn(page, 'tv3').isEnabled());
    await page.evaluate(async () => { window.__ARR__.down = ''; await window.dash.el.loadArr(false); }); await settled(page);
    check('Replace (health): Radarr back: the movie row’s Replace is on again, by itself', await btn(page, 'mv7').isEnabled());
    await tap(page, 'mv7'); // an outage while the confirm row is open: the hold goes off with it
    await down(page, 'radarr'); await settled(page);
    check('Replace (health): the hold is disabled while its app is down', await panel(page).locator('.dlq hold-button.rephold').evaluate((el) => el.disabled === true || el.hasAttribute('disabled')));
    await page.close();
    const x = await lib('?sun=up&arr=1');
    await down(x, '1'); await settled(x);
    check('Replace (health): both apps down: every button is disabled', await x.evaluate(() => [...window.dash.el.shadowRoot.querySelectorAll('.dlq button.qrepl')].every((b) => b.disabled)));
    await x.close();
    const y = await lib('?sun=up&arr=1');
    await y.evaluate(() => { window.__DASH_OFFLINE__ = true; window.dispatchEvent(new Event('offline')); }); await settled(y);
    check('Replace (health): the screen offline: every button is disabled', await y.evaluate(() => [...window.dash.el.shadowRoot.querySelectorAll('.dlq button.qrepl')].every((b) => b.disabled)));
    await y.close();
  }
  if (part(1)) { // 6. kid-safe: the lock, the PIN, then the confirm row
    const a = await lib('?sun=up&arr=1');
    const adultIcon = await btn(a, 'mv7').locator('svg path').first().getAttribute('d');
    await a.close();
    const page = await lib('?sun=up&arr=1&user=kiosk&pins=1');
    const p = panel(page);
    check('Replace (kid): the button shows the lock', (await btn(page, 'mv7').locator('svg path').first().getAttribute('d')) !== adultIcon);
    await tap(page, 'mv7');
    await advance(page, 300);
    check('Replace (kid): the tap opens the PIN pad, nothing sent', await padKeys(p) === 11 && !(await calls(page, 'family_dash_radarr_replace')).length);
    await typePad(page, PIN);
    check('Replace (kid): after the PIN the confirm row is open', await p.locator('.dlq .reprow').count() === 1 && !(await calls(page, 'family_dash_radarr_replace')).length);
    await holdReplace(page);
    check('Replace (kid): the hold sends the call', await until(async () => (await calls(page, 'family_dash_radarr_replace')).length === 1));
    await page.close();
  }
  if (part(2)) { // 7. it fits: the row (title, bar, button) and the confirm row (text, Cancel, hold) stay inside the card, at every size
    for (const [name, vp, min] of [['1097 × 617', { width: 1097, height: 617 }, 56], ['1280 × 800', { width: 1280, height: 800 }, 56], ['390 px', { width: 390, height: 844 }, 44]]) {
      const page = await lib('?sun=up&arr=1', 'TV', vp);
      const fit = () => page.evaluate(() => {
        const card = window.dash.el.shadowRoot.querySelector('.dlq');
        const c = card.getBoundingClientRect();
        const bad = [];
        for (const el of card.querySelectorAll('.qrow, .qrow *')) {
          const r = el.getBoundingClientRect();
          if (r.width && (r.left < c.left - 1 || r.right > c.right + 1)) bad.push(`${el.className || el.tagName}:${Math.round(r.left)}-${Math.round(r.right)}`);
        }
        return { bad, card: [Math.round(c.left), Math.round(c.right)], over: document.documentElement.scrollWidth > innerWidth, inner: card.scrollWidth > card.clientWidth };
      });
      let f = await fit();
      const bb = await btn(page, 'tv3').boundingBox();
      check(`Replace (${name}): the rows fit in the card, no sideways scroll, and the button is ${min} px or more`, !f.bad.length && !f.over && !f.inner && bb.width >= min - 0.5 && bb.height >= min - 0.5, JSON.stringify({ f, bb }));
      await tap(page, 'tv3');
      f = await fit();
      const cb = await panel(page).locator('.dlq button.repcancel').boundingBox(), hb = await panel(page).locator('.dlq hold-button.rephold').boundingBox();
      check(`Replace (${name}): the confirm row (text, Cancel, hold) fits and both buttons are ${min} px or more`, !f.bad.length && !f.over && !f.inner && cb.height >= min - 0.5 && hb.height >= min - 0.5, JSON.stringify({ f, cb, hb }));
      await page.close();
    }
  }
  const sheet = (page) => panel(page).locator('dash-modal');
  const open1 = async (page, title) => { await panel(page).locator('button.poster', { hasText: title }).click(); await sheetLoaded(page); };
  const block = (page) => sheet(page).locator('.showdl');
  const sheetTap = async (page) => { await block(page).locator('button.qrepl').click(); await settled(page); };
  const sheetHold = async (page) => { await hold(page, sheet(page).locator('.showdl hold-button.rephold button'), 1600); await advance(page, 300); }; // 300: the mock's service delay
  const active = (page) => page.evaluate(() => { const a = window.dash.el.shadowRoot.activeElement; return `${a?.className ?? ''}|${a?.getAttribute('data-rep') ?? ''}|${!!a?.closest('.showsheet')}`; });

  if (part(2)) { // 9. v0.32: Replace on a show's sheet
    const page = await lib('?sun=up&arr=1');
    const p = panel(page);
    await page.evaluate(() => { window.__ARR__.hold = 'episodes'; });
    await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await settled(page);
    check('Replace (sheet): the Downloading block shows while the episodes load', await block(page).count() === 1 && /Loading episodes…/.test(await sheet(page).locator('.seasons').textContent()));
    await page.evaluate(() => window.__ARR__.release()); await sheetLoaded(page);
    check('Replace (sheet): the block is first in the part that scrolls: heading, episode, bar, button', await sheet(page).locator('.seasons').evaluate((el) => el.firstElementChild?.classList.contains('showdl'))
      && (await block(page).locator('h3').textContent()).trim() === 'Downloading' && (await block(page).locator('.qrow b').textContent()).trim() === 'S4 E9 · The Big Dig'
      && await block(page).locator('.qrow [role=progressbar]').count() === 1 && await block(page).locator('button.qrepl').getAttribute('aria-label') === 'Replace Backyard Rangers, S4 E9 · The Big Dig');
    check('Replace (sheet): D10 sizes: heading 18, first line 16, time left 13', await block(page).evaluate((el) => ['h3', '.qrow b', '.qbar small'].map((s) => getComputedStyle(el.querySelector(s)).fontSize).join()) === '18px,16px,13px');
    await sheetTap(page);
    check('Replace (sheet): the confirm row opens in the sheet only, focus on Cancel', await block(page).locator('.reprow').count() === 1 && await p.locator('.dlq .reprow').count() === 0 && await until(async () => /repcancel\|\|true/.test(await active(page))), await active(page));
    await block(page).locator('button.repcancel').click(); await settled(page);
    check('Replace (sheet): Cancel restores the row, focus back on the sheet’s button', await block(page).locator('.reprow').count() === 0 && await until(async () => /qrepl\|tv1\|true/.test(await active(page))), await active(page));
    await sheet(page).locator('button.delshow').click(); await settled(page);
    await sheetTap(page);
    check('Replace (sheet): opening Replace closes Delete’s row', await block(page).locator('.reprow').count() === 1 && await sheet(page).locator('.delrow').count() === 0);
    await sheet(page).locator('button.delshow').click(); await settled(page);
    check('Replace (sheet): opening Delete closes Replace’s row', await block(page).locator('.reprow').count() === 0 && await sheet(page).locator('.delrow').count() === 1);
    await sheetTap(page);
    await page.keyboard.press('Escape'); await settled(page);
    await open1(page, 'Backyard Rangers');
    check('Replace (sheet): a confirm row left open is gone when the sheet opens again', await block(page).locator('.reprow').count() === 0 && await block(page).locator('button.qrepl').count() === 1);
    await sheetTap(page);
    await sheetHold(page);
    check('Replace (sheet): the hold sends one call with queue id 1', await until(async () => (await calls(page, 'family_dash_sonarr_replace')).length === 1) && (await calls(page, 'family_dash_sonarr_replace'))[0].queue_id === 1, JSON.stringify(await calls(page, 'family_dash_sonarr_replace')));
    check('Replace (sheet): the sheet stays, the block goes, and the message shows in it', await until(async () => await block(page).count() === 0 && (await sheet(page).locator('.repdone[role=status]').textContent().catch(() => ''))?.trim() === 'Looking for another copy of Backyard Rangers.', 3000));
    check('Replace (sheet): after the hold, focus stays on the sheet, on Close', await until(async () => /^x\|\|true$/.test(await active(page)), 3000), await active(page));
    await advance(page, 8500);
    check('Replace (sheet): the message is gone after 8 s', await sheet(page).locator('.repdone').count() === 0 && await sheet(page).count() === 1);
    await page.close();
  }
  if (part(2)) { // 10. a pack is one row; a movie says "This movie"; a title with no download has no block
    const page = await lib('?sun=up&arr=1');
    await open1(page, 'Rooftop Garden');
    check('Replace (sheet, pack): one row, "2 episodes"', await block(page).locator('.qrow').count() === 1 && (await block(page).locator('.qrow b').textContent()).trim() === '2 episodes');
    await sheetTap(page);
    check('Replace (sheet, pack): the question says the whole download', /^This drops the whole download: 2 episodes\. Look for another copy\?$/.test((await block(page).locator('.reprow p').textContent()).trim()));
    await page.keyboard.press('Escape'); await settled(page);
    await open1(page, 'Planet Patrol');
    check('Replace (sheet): a title that isn’t downloading has no block', await block(page).count() === 0);
    await page.close();
    const mv = await lib('?sun=up&arr=1', 'Movies');
    await open1(mv, 'Clockwork Fox');
    check('Replace (sheet, movie): the row says "This movie"', (await block(mv).locator('.qrow b').textContent()).trim() === 'This movie');
    await sheetTap(mv);
    await sheetHold(mv);
    check('Replace (sheet, movie): the hold goes through Radarr with queue id 7', await until(async () => (await calls(mv, 'family_dash_radarr_replace')).length === 1) && (await calls(mv, 'family_dash_radarr_replace'))[0].queue_id === 7 && !(await calls(mv, 'family_dash_sonarr_replace')).length);
    await mv.close();
  }
  if (part(2)) { // 11. an older package, a failed call, an app that is down
    const old = await lib('?sun=up&arr=1&arrold=029');
    await open1(old, 'Backyard Rangers');
    check('Replace (sheet, older package): no block', await block(old).count() === 0);
    await old.close();
    const page = await lib('?sun=up&arr=1&arrreplace=fail');
    await open1(page, 'Backyard Rangers');
    await sheetTap(page);
    await sheetHold(page);
    check('Replace (sheet, failure): the reason shows in the sheet’s row and the button is back', await until(async () => /isn’t answering \(error 500\)/.test(await block(page).locator('.repmsg').textContent().catch(() => ''))) && await block(page).locator('button.qrepl').count() === 1
      && await panel(page).locator('.dlq .repmsg').count() === 0);
    await sheetTap(page);
    await down(page, 'sonarr'); await settled(page);
    check('Replace (sheet, Sonarr down): the hold is off', await sheet(page).locator('.showdl hold-button.rephold button').isDisabled());
    await block(page).locator('button.repcancel').click(); await settled(page);
    check('Replace (sheet, Sonarr down): the button is off', await block(page).locator('button.qrepl').isDisabled());
    await page.close();
  }
  if (part(2)) { // 11b. a call that fails after its sheet was closed is said on the Downloading card
    const page = await lib('?sun=up&arr=1&arrreplace=fail');
    const p = panel(page);
    await open1(page, 'Backyard Rangers');
    await sheetTap(page);
    // Hold the app's call back until the sheet is gone. The page clock also runs in real time, so on a busy machine
    // the mock's 300 ms answer can beat Escape, and the message then lands on the sheet.
    await page.evaluate(() => {
      const h = window.dash.el.hass, real = h.callService.bind(h);
      h.callService = (d, s, ...rest) => (s.endsWith('_replace')
        ? new Promise((done) => { window.__release = () => done(real(d, s, ...rest)); }) : real(d, s, ...rest));
    });
    await hold(page, sheet(page).locator('.showdl hold-button.rephold button'), 1250); // the hold fires at 1.2 s; the call still runs
    await page.keyboard.press('Escape'); await settled(page);
    await until(async () => await sheet(page).count() === 0);
    await page.evaluate(() => window.__release());
    await advance(page, 500);
    check('Replace (sheet closed, failure): the card’s row says what went wrong', await until(async () => /isn’t answering \(error 500\)/.test(await p.locator('.dlq .repmsg').textContent().catch(() => ''))) && await sheet(page).count() === 0, String(await p.locator('.dlq .repmsg').count()));
    await page.close();
  }
  if (part(2)) { // 12. kid-safe: the lock, the PIN, the sheet back on the confirm row
    const page = await lib('?sun=up&arr=1&user=kiosk&pins=1');
    const p = panel(page);
    await open1(page, 'Backyard Rangers');
    await sheetTap(page);
    check('Replace (sheet, kid): the tap opens the PIN pad, nothing sent', await padKeys(p) === 11 && !(await calls(page, 'family_dash_sonarr_replace')).length);
    await typePad(page, PIN);
    check('Replace (sheet, kid): after the PIN the sheet is back on the confirm row', await sheet(page).locator('.showhead').count() === 1 && await block(page).locator('.reprow').count() === 1);
    await sheetHold(page);
    check('Replace (sheet, kid): the hold sends the call', await until(async () => (await calls(page, 'family_dash_sonarr_replace')).length === 1));
    await page.close();
  }
  if (part(2)) { // 13. sizes on a show's sheet
    for (const [name, vp, min] of [['1097 × 617', { width: 1097, height: 617 }, 56], ['390 px', { width: 390, height: 844 }, 44]]) {
      const page = await lib('?sun=up&arr=1', 'TV', vp);
      await open1(page, 'Rooftop Garden');
      const fit = () => page.evaluate(() => { const m = window.dash.el.shadowRoot.querySelector('dash-modal'); const dlg = m.shadowRoot.querySelector('dialog').getBoundingClientRect(); const s = m.querySelector('.seasons'); return { top: dlg.top, bottom: dlg.bottom, vh: innerHeight, wide: document.documentElement.scrollWidth > innerWidth || s.scrollWidth > s.clientWidth + 1 }; });
      const bb = await block(page).locator('button.qrepl').boundingBox();
      let f = await fit();
      check(`Replace (sheet, ${name}): the sheet fits, the button is ${min} px or more`, f.top >= 0 && f.bottom <= f.vh + 0.5 && !f.wide && bb.width >= min - 0.5 && bb.height >= min - 0.5, JSON.stringify({ f, bb }));
      await sheetTap(page);
      f = await fit();
      const cb = await block(page).locator('button.repcancel').boundingBox(), hb = await block(page).locator('hold-button.rephold').boundingBox();
      check(`Replace (sheet, ${name}): the confirm row fits, Cancel and the hold are ${min} px or more`, !f.wide && cb.height >= min - 0.5 && hb.height >= min - 0.5, JSON.stringify({ f, cb, hb }));
      await page.close();
    }
  }
  if (part(2)) { // 8. reduced motion: the hold rests
    const page = await lib('?sun=up&arr=1');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await tap(page, 'mv7');
    const tr = await panel(page).locator('.dlq hold-button.rephold').evaluate((el) => getComputedStyle(el.shadowRoot.querySelector('button')).transitionDuration);
    check('Replace (reduced motion): the hold has no transition', /^0s$/.test(tr), tr);
    await page.close();
  }
}
