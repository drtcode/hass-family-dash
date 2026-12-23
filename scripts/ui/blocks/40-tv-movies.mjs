// test:ui block 40: TV & Movies (made-up Sonarr and Radarr behind the rest_commands)
// Run alone: npm run test:ui -- --only 40
import { check, settled, open, panel, advance, sheetLoaded, until } from '../helpers.mjs';
export const title = '40. TV & Movies (made-up Sonarr and Radarr behind the rest_commands)';
export const parts = 2; // 1: the library screens; 2: Settings, the Watching switch and the rest
export default async function (part) {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function media(qs, vp = { width: 1097, height: 617 }) {
      const o = await open(qs, vp);
      await o.page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await o.page.evaluate(() => window.dash.el.go('media'));
      await settled(o.page);
      return o;
    }
    const arrCalls = (page) => page.evaluate(() => window.__ARR__?.calls.map((c) => c[0]) ?? []);
    if (part(1)) {
      const { page } = await media('?sun=up');
      check('TV & Movies: no tabs without the rest_commands', await panel(page).locator('.mediah').count() === 0 && await panel(page).locator('.page-h h1', { hasText: 'Media' }).count() === 1);
      await page.close();
    }
    if (part(1)) {
      const { page } = await media('?sun=up&arr=tv');
      let tabs = [];
      check('TV & Movies: only the configured tabs (TV only)', await until(async () => { tabs = await panel(page).locator('.mediah [role=tab]').allTextContents(); return tabs.length === 2 && /Playing/.test(tabs[0]) && /TV\s*12/.test(tabs[1]); }), tabs.join('|'));
      await page.close();
    }
    if (part(1)) {
      const { page, calls } = await media('?sun=up&arr=1&arrfast=1');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      let ys;
      check('TV & Movies: 5 posters across at 1097', await until(async () => { ys = await p.locator('button.poster').evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().top))); return ys.filter((y) => y === ys[0]).length === 5; }), ys.slice(0, 6).join(','));
      const first = await p.locator('button.poster .pchip').first().textContent();
      check('TV & Movies: downloading sorts first, then missing', /Downloading/.test(first) && /missing/.test(await p.locator('button.poster .pchip').nth(3).textContent()), first); // three in the queue: two Downloading (one the two-episode pack's) and one Waiting
      const valley = p.locator('button.poster', { hasText: 'The Quiet Valley' }).locator('.pchip');
      check('TV & Movies: a queued show’s chip says Waiting, as its Downloading row does', (await valley.textContent()).trim() === 'Waiting' && !/\bdl\b/.test(await valley.getAttribute('class')), await valley.textContent());
      const img = p.locator('button.poster img').first();
      check('TV & Movies: posters load lazily with no referrer; no poster → placeholder', await img.getAttribute('referrerpolicy') === 'no-referrer' && await img.getAttribute('loading') === 'lazy'
        && await p.locator('button.poster:not(:has(img)) .pmono').count() > 0);
      await p.locator('button.missonly').click(); await settled(page);
      const chips = await p.locator('button.poster .pchip').allTextContents();
      check('TV & Movies: Missing only', chips.length === 3 && chips.every((c) => /missing/.test(c)), chips.join('|'));
      await p.locator('button.missonly').click(); await settled(page);
      check('TV & Movies: the Downloading queue (active, waiting, time left)', /4 active · 1 waiting/.test(await p.locator('.dlq .hd').textContent()) && /1[23] min/.test(await p.locator('.dlq').textContent()) && /Waiting/.test(await p.locator('.dlq').textContent()));
      await p.locator('button.findall').click(); await settled(page);
      let c1;
      check('TV & Movies: Find all missing asks both apps', await until(async () => { c1 = await arrCalls(page); return c1.includes('family_dash_sonarr_search_missing') && c1.includes('family_dash_radarr_search_missing') && /Searching for/.test(await p.locator('button.findall').textContent()); }));
      await p.locator('button.poster', { hasText: 'Harbor Lights' }).click(); await sheetLoaded(page);
      const m = p.locator('dash-modal');
      const txt = (await m.textContent()).replace(/\s+/g, ' ');
      check('TV & Movies: the sheet shows seasons, the missing episodes with air dates, and what\'s next', /Season 1/.test(txt) && /Season 2/.test(txt) && /E4/.test(txt) && /Missing · aired/.test(txt) && /Coming up/.test(txt) && /Watching/.test(txt) && /2 seasons/.test(txt), txt.slice(0, 160));
      await m.locator('button.findshow').click(); await settled(page);
      check('TV & Movies: Find the missing episodes → Searching…', /Searching/.test(await m.locator('button.findshow').textContent()));
      await until(async () => /Found 1/.test(await m.locator('button.findshow').textContent()));
      const last = await page.evaluate(() => window.__ARR__.calls.filter((c) => c[0] === 'family_dash_sonarr_episode_search').at(-1)?.[1]);
      check('TV & Movies: it searches exactly the missing episode ids', JSON.stringify(last?.episode_ids) === JSON.stringify([1024, 1025]), JSON.stringify(last));
      check('TV & Movies: found → "it’s in Downloading"', /Found 1 · it’s in Downloading/.test(await m.locator('button.findshow').textContent()), await m.locator('button.findshow').textContent());
      const found = m.locator('.mep small').first();
      check('TV & Movies: the found episode’s line says Downloading, in amber', await until(async () => (await found.textContent()).trim() === 'Downloading' && await found.getAttribute('class') === 'busy'), await found.textContent());
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      check('TV & Movies: Movies tab with its own chips', await until(async () => await p.locator('button.poster').count() === 8 && await p.locator('button.poster .pchip', { hasText: /^Missing$/ }).count() >= 1));
      await page.evaluate(() => window.dash.el.go('now')); await settled(page);
      const lists = async () => (await arrCalls(page)).filter((c) => !c.endsWith('_status'));
      const n0 = (await lists()).length;
      await advance(page, 6000); // 6 s of page time, so a poll that should have stopped has had its chance to fire
      check('TV & Movies: no library calls while Media is closed (only the light status check)', (await lists()).length === n0, `${n0} → ${(await lists()).length}`);
      await page.close();
    }
    if (part(1)) {
      const { page } = await media('?sun=up&arr=1&arrfast=1&user=kiosk');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      await p.locator('button.poster', { hasText: 'Planet Patrol' }).click(); await settled(page);
      const b = p.locator('dash-modal button.findshow');
      check('TV & Movies: a kid can find missing episodes', await until(async () => await b.isEnabled() && /Find the 3 missing/.test(await b.textContent())));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await page.evaluate(() => window.dash.el.sleep()); await settled(page);
      const n0 = (await arrCalls(page)).length;
      await advance(page, 6000); // as above
      check('TV & Movies: no calls while the screen sleeps', await p.locator('.night, .artmode').count() === 1 && (await arrCalls(page)).length === n0, `${n0} → ${(await arrCalls(page)).length}`);
      await page.close();
    }
    if (part(1)) { // &arrqueue=states (v0.37): each download says what it is doing
      const { page } = await media('?sun=up&arr=1&arrqueue=states');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      let count = '';
      check('TV & Movies (queue states): the card counts each state', await until(async () => { count = (await p.locator('.dlq .hd .num').textContent()).trim(); return count === '4 active · 1 paused · 1 waiting · 1 stuck · 1 failed · 1 offline'; }), count);
      const rows = await p.locator('.dlq .qrow').evaluateAll((els) => els.map((e) => ({ title: e.querySelector('b').textContent, says: e.querySelector('.qbar small').textContent.trim(), muted: e.querySelector('.prog i').classList.contains('done') })));
      const says = Object.fromEntries(rows.map((r) => [r.title, r.says]));
      check('TV & Movies (queue states): Paused, Stuck, Failed, Offline and Waiting', says['Lantern Lane'] === 'Paused' && says['Copper Kettle Club'] === 'Stuck' && says['The Tin Whistle'] === 'Failed'
        && says['Moss and Button'] === 'Offline' && says['The Quiet Valley'] === 'Waiting', JSON.stringify(says));
      check('TV & Movies (queue states): a row that isn’t moving has a muted bar, a moving one the lamp', rows.every((r) => r.muted === ['Paused', 'Stuck', 'Failed', 'Offline', 'Waiting'].includes(r.says)), JSON.stringify(rows));
      check('TV & Movies (queue states): a failed download with nothing left has a Replace button', await p.locator('.dlq .qrow', { hasText: 'The Tin Whistle' }).locator('button.qrepl').count() === 1);
      check('TV & Movies (queue states): the long count stays inside the card', await p.locator('.dlq').evaluate((c) => c.scrollWidth <= c.clientWidth + 1));
      await page.close();
    }
    // I-098, I-105: the library says how old it is while the screen is offline or Home Assistant is disconnected, with no Try again; the
    // reason is the line on top of the screen (block 58), so the row doesn't repeat it
    if (part(1)) for (const [form, vp] of [['1097', { width: 1097, height: 617 }], ['phone', { width: 390, height: 844 }]]) {
      const { page } = await media('?sun=up&arr=1&arrqueue=library', vp);
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      await until(async () => await p.locator('button.poster').count() > 0);
      const line = p.locator('.arrstale');
      const words = async () => (await line.count()) ? (await line.locator('span').textContent()).replace(/\s+/g, ' ').trim() : '';
      const retry = () => line.locator('.arrretry').count();
      const paused = () => p.locator('button.poster .pchip', { hasText: /^Paused$/ }).count();
      const offline = async (off) => { await page.evaluate((o) => { window.__DASH_OFFLINE__ = o; window.dispatchEvent(new Event(o ? 'offline' : 'online')); }, off); await settled(page); };
      const away = async (off) => { await page.evaluate((o) => window.dash.socket(!o), off); await settled(page); };
      const appDown = async (down) => { await page.evaluate(async (d) => { window.__ARR__.down = d; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); }, down); await settled(page); };
      check(`TV & Movies (stale, ${form}): no line while all is well`, await line.count() === 0);
      for (const [what, cut] of [['offline', offline], ['disconnected', away]]) {
        const shows = /^Showing what was here at \d{1,2}:\d{2}( [AP]M)?\.$/i;
        await cut(true);
        check(`TV & Movies (stale, ${form}, ${what}): the row says only when, with no Try again`, shows.test(await words()) && await retry() === 0, await words());
        check(`TV & Movies (stale, ${form}, ${what}): the Paused chip stays`, await paused() > 0);
        await cut(false);
        check(`TV & Movies (stale, ${form}, ${what}): the line goes when the connection is back`, await until(async () => await line.count() === 0), await words());
        await cut(true);
        await appDown('1');
        check(`TV & Movies (stale, ${form}, ${what}, app down too): still only the time, with no Try again`, shows.test(await words()) && await retry() === 0, await words());
        await cut(false);
        check(`TV & Movies (stale, ${form}, ${what}, app down too): connected again, the app’s reason with Try again`, await until(async () => /Sonarr/.test(await words()) && await retry() === 1), await words());
        await appDown('');
        await until(async () => await line.count() === 0);
      }
      await page.close();
    }
    if (part(1)) { // &arrqueue=library (v0.38): posters and a movie's line say what the Downloading card says
      for (const [form, vp] of [['1097', { width: 1097, height: 617 }], ['phone', { width: 390, height: 844 }]]) {
        const { page } = await media('?sun=up&arr=1&arrqueue=library', vp);
        const p = panel(page);
        const tab = async (t) => { await p.locator('.mediah [role=tab]', { hasText: t }).click(); await settled(page); await until(async () => await p.locator('button.poster').count() > 0); };
        const posters = () => p.locator('button.poster').evaluateAll((bs) => bs.map((b) => {
          const c = b.querySelector('.pchip');
          return { title: b.querySelector('b').textContent, chip: c.textContent.trim(), bg: getComputedStyle(c).backgroundColor, fits: c.getBoundingClientRect().right <= b.getBoundingClientRect().right + 0.5 };
        }));
        const want = (list, chips) => Object.entries(chips).every(([t, c]) => list.find((x) => x.title === t)?.chip === c);
        await tab('TV');
        const tv = await posters();
        check(`TV & Movies (queue, ${form}): each show’s chip says what its downloads do`, want(tv, { 'Backyard Rangers': 'Paused', 'Harbor Lights': 'Paused', 'Planet Patrol': 'Can’t add', 'Rooftop Garden': 'Downloading', 'The Quiet Valley': 'Waiting' }), JSON.stringify(tv.slice(0, 6).map((x) => [x.title, x.chip])));
        const amber = tv.find((x) => x.chip === 'Downloading')?.bg;
        check(`TV & Movies (queue, ${form}): a chip that isn’t moving isn’t amber`, !!amber && tv.filter((x) => ['Paused', 'Can’t add', 'Waiting'].includes(x.chip)).every((x) => x.bg !== amber), JSON.stringify(tv.slice(0, 6).map((x) => [x.chip, x.bg])));
        check(`TV & Movies (queue, ${form}): every chip stays inside its poster`, tv.every((x) => x.fits), JSON.stringify(tv.filter((x) => !x.fits).map((x) => x.title)));
        let count = '';
        check(`TV & Movies (queue, ${form}): the card counts the can’t add ones last`, await until(async () => { count = (await p.locator('.dlq .hd .num').textContent()).trim(); return count === '2 active · 3 paused · 1 waiting · 1 stuck · 2 can’t add'; }), count);
        const row = p.locator('.dlq .qrow', { hasText: 'Planet Patrol' });
        check(`TV & Movies (queue, ${form}): the blocked row says Can’t add, with a full muted bar`, (await row.locator('.qbar small').textContent()).trim() === 'Can’t add'
          && await row.locator('.prog i').evaluate((i) => i.classList.contains('done') && i.style.width === '100%'));
        await tab('Movies');
        const mv = await posters();
        check(`TV & Movies (queue, ${form}): each movie’s chip too`, want(mv, { 'Clockwork Fox': 'Paused', 'Sea of Lanterns': 'Can’t add' }) && mv.every((x) => x.fits), JSON.stringify(mv.slice(0, 3).map((x) => [x.title, x.chip])));
        for (const [title, word] of [['Clockwork Fox', 'Paused'], ['Sea of Lanterns', 'Can’t add']]) {
          await p.locator('button.poster', { hasText: title }).click(); await sheetLoaded(page);
          const line = (await p.locator('dash-modal .mstatus').textContent()).trim();
          check(`TV & Movies (queue, ${form}): ${title}’s sheet says ${word}`, line === word, line);
          await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
        }
        await page.close();
      }
    }
    if (part(2)) { // Settings → Movies & TV (admins): addresses, Test, no key field
      const settings = async (qs, vp) => {
        const o = await open(qs, vp);
        const ws = [];
        o.page.on('console', (m) => { if (m.text().startsWith('[mock] callWS') && m.text().includes('input_text/')) ws.push(JSON.parse(m.text().slice(m.text().indexOf('{')))); });
        await panel(o.page).locator('button.gear').click(); await settled(o.page);
        return { ...o, ws };
      };
      /** The status line of one app's address row: its words and whether it is coloured (ok or bad). */
      const line = async (page, i = 0) => panel(page).locator('.arrst').nth(i).evaluate((e) => ({ text: e.textContent.trim(), ok: e.classList.contains('ok'), bad: e.classList.contains('bad') }));
      const says = (page, re, i = 0) => until(async () => re.test((await line(page, i)).text));
      const SONARR = 'input_text.family_dash_sonarr_address';
      const attr = (page, name, id = SONARR) => page.evaluate(([e, a]) => window.dash.el.hass.states[e]?.attributes[a] ?? null, [id, name]);
      const entry = (page, id) => attr(page, 'unit_of_measurement', id);
      const statusCalls = (page, app = 'sonarr') => page.evaluate((a) => (window.__ARR__?.calls ?? []).map((c) => c[0]).filter((n) => n.startsWith(`family_dash_${a}_status`)), app);
      /** A status call as hass.callService makes it: true when Home Assistant refuses it for its url. */
      const refused = (page) => page.evaluate(async () => { try { await window.dash.el.hass.callService('rest_command', 'family_dash_sonarr_status', {}, undefined, false, true); return false; } catch (e) { return /resource "invalid:/.test(String(e?.message)); } });
      /** Replaces the WebSocket answer for one message type: 'refuse' throws, 'ignore' answers and writes nothing. */
      const wsAnswer = (page, type, how) => page.evaluate(([t, h]) => {
        const hass = window.dash.el.hass, real = hass.callWS.bind(hass);
        hass.callWS = async (m) => { if (m.type !== t) return real(m); if (h === 'refuse') throw { code: 'unauthorized' }; return {}; };
      }, [type, how]);
      {
        const { page, calls, ws } = await settings('?sun=up&arr=1');
        const p = panel(page);
        check('Movies & TV settings: both address fields for an admin', await p.locator('input.arrurl').count() === 2);
        check('Movies & TV settings: no API key field anywhere', await p.locator('dash-modal input').evaluateAll((els) => !els.some((e) => e.type === 'password' || /key/i.test((e.closest('label')?.textContent ?? '') + e.placeholder + e.className))));
        await p.locator('input.arrurl.sonarr').fill('ftp://nope'); await p.locator('button.arrsave').first().click(); await settled(page);
        check('Movies & TV settings: a bad address is refused before saving', !ws.length && /http:\/\/host:port/.test(await p.locator('.arrst').first().textContent()));
        await p.locator('input.arrurl.sonarr').fill('http://media.local:8989/'); await p.locator('button.arrsave').first().click(); await until(async () => /Connected ✓/.test(await p.locator('.arrst').first().textContent()));
        const sent = ws.find((m) => m.type === 'input_text/update');
        check('Movies & TV settings: saving writes the address entry with the clean address, and never calls set_value', sent?.input_text_id === 'family_dash_sonarr_address' && sent?.unit_of_measurement === 'http://media.local:8989' && !calls.some((c) => c.includes('input_text set_value')), JSON.stringify(ws));
        check('Movies & TV settings: then Test says Connected with the version', /Connected ✓ \(v4\.0\)/.test(await p.locator('.arrst').first().textContent()), await p.locator('.arrst').first().textContent());
        await page.close();
      }
      { // after Save, while the state doesn't yet carry the new address, the progress line is muted, not alert red
        const { page } = await settings('?sun=up&arr=1');
        await wsAnswer(page, 'input_text/update', 'ignore');
        await panel(page).locator('input.arrurl.sonarr').fill('http://other.example:8989');
        await panel(page).locator('button.arrsave').first().click();
        await says(page, /Testing…/);
        const l = await line(page);
        check('Movies & TV address: "Saved. Testing…" is muted', l.text === 'Saved. Testing…' && !l.ok && !l.bad, JSON.stringify(l));
        await page.close();
      }
      { // Home Assistant refuses the save
        const { page } = await settings('?sun=up&arr=1');
        await wsAnswer(page, 'input_text/update', 'refuse');
        await panel(page).locator('input.arrurl.sonarr').fill('http://other.example:8989');
        await panel(page).locator('button.arrsave').first().click();
        const said = await says(page, /^Couldn’t save$/);
        check('Movies & TV address: a refused save says "Couldn’t save" in alert, and the address stays', said && (await line(page)).bad && await entry(page) === 'http://nas.local:8989', JSON.stringify(await line(page)));
        await page.close();
      }
      { // clearing a saved address takes the tick with it
        const { page, ws } = await settings('?sun=up&arr=1');
        const p = panel(page);
        const field = p.locator('input.arrurl.sonarr');
        await p.locator('input.arrinsecure.sonarr').check();
        await until(async () => await attr(page, 'pattern') !== null && (await line(page)).ok);
        const n = (await statusCalls(page)).length;
        await field.fill(''); await p.locator('button.arrsave').first().click();
        await until(async () => await entry(page) === null && (await line(page)).text === 'Not set up');
        await advance(page, 1500);
        const sent = ws.filter((m) => m.type === 'input_text/update').at(-1);
        check('Movies & TV address: cleared: the field stays empty, "Not set up", no box and no test, and neither address nor tick is sent',
          await entry(page) === null && await attr(page, 'pattern') === null && await field.inputValue() === '' && (await line(page)).text === 'Not set up' && (await statusCalls(page)).length === n
          && await p.locator('input.arrinsecure.sonarr').count() === 0 && !('unit_of_measurement' in sent) && !('pattern' in sent), JSON.stringify(ws));
        check('Movies & TV address: cleared: a status call is refused, as in a real house (I-126)', await refused(page));
        await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
        await p.locator('button.gear').click(); await settled(page);
        check('Movies & TV address: cleared: still empty after Settings is opened again', await field.inputValue() === '' && await p.locator('button.arrsave').first().isDisabled(), await field.inputValue());
        await page.close();
      }
      { // ?arr=nourl: installed, no address entries: a call goes nowhere
        const { page } = await settings('?sun=up&arr=nourl');
        check('Movies & TV address (?arr=nourl): a status call is refused, as in a real house (I-126)', await refused(page));
        check('Movies & TV address (?arr=nourl): no box without an address', await panel(page).locator('input.arrinsecure').count() === 0);
        await page.close();
      }
      { // I-127: the self-signed tick, kept by the address entry
        const { page, calls, ws } = await settings('?sun=up&arr=1&arrstatus=selfsigned');
        const p = panel(page);
        const box = p.locator('input.arrinsecure.sonarr');
        check('Movies & TV settings: a self-signed box per app, unticked', await p.locator('input.arrinsecure').count() === 2 && !(await box.isChecked()));
        await p.locator('button.arrtest').first().click();
        check('Movies & TV settings: unticked → Test says it may be the certificate', await says(page, /^Can’t reach, or its certificate isn’t trusted$/) && (await line(page)).bad, JSON.stringify(await line(page)));
        await box.check();
        const ok = await says(page, /Connected ✓/);
        const sent = ws.find((m) => m.type === 'input_text/update');
        check('Movies & TV settings: ticking sends the address and the pattern to the entry, never input_boolean, and the Test connects through the twin',
          ok && sent?.input_text_id === 'family_dash_sonarr_address' && sent?.unit_of_measurement === 'https://nas.local:8989' && sent?.pattern === 'self-signed|.*'
          && !calls.some((c) => c.includes('input_boolean')) && (await statusCalls(page)).at(-1) === 'family_dash_sonarr_status_insecure' && await box.isChecked(), JSON.stringify(ws));
        await p.locator('button.arrtest').nth(1).click();
        await says(page, /certificate/, 1);
        check('Movies & TV settings: Radarr still uses the verified call', (await statusCalls(page, 'radarr')).join() === 'family_dash_radarr_status');
        await p.locator('input.arrurl.sonarr').fill('https://other.example:8989'); await p.locator('button.arrsave').first().click();
        await until(async () => await entry(page) === 'https://other.example:8989' && (await line(page)).ok);
        check('Movies & TV settings: a new address keeps the tick', ws.filter((m) => m.type === 'input_text/update').at(-1)?.pattern === 'self-signed|.*' && await box.isChecked(), JSON.stringify(ws));
        await box.uncheck();
        await says(page, /certificate/);
        check('Movies & TV settings: an untick takes the pattern off and keeps the address', !('pattern' in ws.filter((m) => m.type === 'input_text/update').at(-1)) && await entry(page) === 'https://other.example:8989' && await attr(page, 'pattern') === null, JSON.stringify(ws));
        await page.evaluate(() => window.dash.socket(false)); await settled(page);
        check('Movies & TV settings: Home Assistant disconnected: the box and Save are off', await box.isDisabled() && await p.locator('button.arrsave').first().isDisabled());
        await page.close();
      }
      { // Home Assistant refuses the tick
        const { page } = await settings('?sun=up&arr=1');
        await wsAnswer(page, 'input_text/update', 'refuse');
        const box = panel(page).locator('input.arrinsecure.sonarr');
        await box.click();
        const said = await says(page, /^Couldn’t save$/);
        await settled(page);
        check('Movies & TV settings: a refused tick goes back and says "Couldn’t save"', said && !(await box.isChecked()) && await attr(page, 'pattern') === null && (await line(page)).bad);
        await page.close();
      }
      { // a package from before the twins: no box, the installer line instead
        const { page } = await settings('?sun=up&arr=1&arrtwins=0');
        const p = panel(page);
        check('Movies & TV settings: a package without twins → no box, and the installer line', await p.locator('input.arrinsecure').count() === 0 && await p.locator('.arrnew + .cmdwrap .cmdbox').count() === 1);
        await page.close();
      }
      { // the handover: the new dashboard with a v0.44 package until the restart, the calls still follow its old switch
        const { page, calls } = await settings('?sun=up&arr=1&arrold=044');
        const p = panel(page);
        const box = p.locator('input.arrinsecure.sonarr');
        const tick = p.locator('.arrtick');
        check('Movies & TV settings (old package): no line while the old switch is off, and the installer line shows', await tick.count() === 0 && await p.locator('.arrnew').count() === 1);
        await page.evaluate(() => window.dash.set({ 'input_boolean.family_dash_sonarr_insecure': { state: 'on' } })); await settled(page);
        check('Movies & TV settings (old package): old switch on, unticked → the muted line under the box', await tick.count() === 1
          && (await tick.textContent()).trim() === 'Tick this again before the restart. Only an admin can turn it on now.' && !(await box.isChecked()));
        await p.locator('button.arrtest').first().click();
        await says(page, /Connected ✓/);
        check('Movies & TV settings (old package): the calls follow the old switch', (await statusCalls(page)).at(-1) === 'family_dash_sonarr_status_insecure');
        const n = (await statusCalls(page)).length;
        await box.check();
        await says(page, /Used after the restart/);
        await advance(page, 1500);
        const l = await line(page);
        check('Movies & TV settings (old package): the tick says "Saved. Used after the restart.", muted, with no test, and the line goes',
          l.text === 'Saved. Used after the restart.' && !l.ok && !l.bad && (await statusCalls(page)).length === n && await attr(page, 'pattern') === 'self-signed|.*' && await tick.count() === 0 && !calls.some((c) => c.includes('input_boolean')), JSON.stringify(l));
        await page.evaluate(() => window.dash.set({ 'input_boolean.family_dash_sonarr_insecure': { state: 'off' } })); await settled(page);
        await p.locator('button.arrtest').first().click();
        await until(async () => (await statusCalls(page)).length > n);
        check('Movies & TV settings (old package): ticked, but the old switch off → still the verified call', (await statusCalls(page)).at(-1) === 'family_dash_sonarr_status');
        await page.close();
      }
      for (const [st, want] of [['401', /Key wrong \(401\)/], ['down', /Can’t reach/]]) {
        const { page } = await settings(`?sun=up&arr=1&arrstatus=${st}`);
        const p = panel(page);
        await p.locator('button.arrtest').nth(1).click(); await settled(page);
        check(`Movies & TV settings: Test → ${want.source}`, await until(async () => want.test(await p.locator('.arrst').nth(1).textContent())), await p.locator('.arrst').nth(1).textContent());
        await page.close();
      }
      {
        const { page } = await open('?sun=up&arr=1&user=kiosk&adult=1');
        await panel(page).locator('button.gear').click(); await settled(page);
        check('Movies & TV settings: not for non-admins (the tablet in adult mode)', await panel(page).locator('.setsheet').count() === 1 && await panel(page).locator('input.arrurl, .cmdbox').count() === 0);
        await page.close();
      }
      {
        const { page } = await settings('?sun=up');
        const box = (await panel(page).locator('.arrnone + .cmdwrap .cmdbox').textContent()) ?? '';
        check('Movies & TV settings: not installed → the --arr installer line to copy', /install\.sh \| bash -s -- --arr \S+\/\S+ \S{43}= v\d+\.\d+\.\d+$/.test(box.trim()), box);
        await page.close();
      }
      {
        const { page } = await media('?sun=up&arr=nourl');
        const p = panel(page);
        await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
        check('Movies & TV: installed but no address → admins see "Not set up" with a way to Settings', /Not set up/.test(await p.locator('.arrsetup').textContent()) && await p.locator('.arrsetup button').count() === 1);
        await page.close();
        const kid = await media('?sun=up&arr=nourl&user=kiosk');
        check('Movies & TV: no address → no tabs for others', await panel(kid.page).locator('.mediah').count() === 0);
        await kid.page.close();
      }
    }
    if (part(2)) {
      const { page } = await media('?sun=up&arr=401');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      check('TV & Movies: a wrong key says so', /key is wrong \(see DEPLOY\)/.test(await p.locator('.arrerr').textContent()));
      await page.close();
    }
    if (part(2)) { // v0.28 "Not watching" chips, v0.29 the Watching switch. The filter reads Sonarr's and Radarr's `monitored` flag, never the chip's flag (&arrunwatched=1)
      const { page } = await media('?sun=up&arr=1&arrfast=1&arrunwatched=1');
      const p = panel(page);
      const tab = async (t) => { await p.locator('.mediah [role=tab]', { hasText: t }).click(); await settled(page); await until(async () => await p.locator('button.poster').count() > 0 || await p.locator('.posters .empty').count() > 0); };
      const titles = () => p.locator('button.poster b').allTextContents();
      const chipOfTitle = async (t) => (await p.locator('button.poster', { hasText: t }).locator('.pchip').textContent()).trim();
      const watching = p.locator('button.watching');
      await tab('TV');
      const order = await p.locator('.libbar > *').evaluateAll((els) => els.map((e) => (e.className || '').split(' ').filter((c) => ['libfind', 'libsort', 'watching', 'missonly'].includes(c)).join('')));
      check('Watching: the bar is Find, the sort pair, Watching, Missing only', order.join(',') === 'libfind,libsort,watching,missonly', order.join(','));
      check('Watching: it starts pressed (the library opens on what the house watches)', await watching.getAttribute('aria-pressed') === 'true');
      let t = await titles();
      check('Watching (TV): on lists every watched show, the one with a "Not watching" chip too, and no unwatched one', t.length === 10 && t.includes('Kitchen Heroes') && !t.includes('Tiny Inventors') && !t.includes('Paper Boats') && await chipOfTitle('Kitchen Heroes') === 'Not watching', t.join('|'));
      await watching.click(); await settled(page);
      t = await titles();
      check('Watching (TV): off lists only the shows the app does not watch, with their chips', t.length === 2 && t.includes('Tiny Inventors') && t.includes('Paper Boats') && await watching.getAttribute('aria-pressed') === 'false' && await until(async () => await chipOfTitle('Tiny Inventors') === '6 missing'), t.join('|'));
      await tab('Movies');
      t = await titles();
      check('Watching (Movies): has its own switch (v0.30), still on while TV’s is off, and lists the watched movies', await watching.getAttribute('aria-pressed') === 'true' && t.length === 7 && !t.includes('Sea of Lanterns') && !t.includes('Quiet Harvest'), t.join('|'));
      await watching.click(); await settled(page);
      t = await titles();
      check('Watching (Movies): off lists the unwatched movies, one with its file and no chip ("All here")', await watching.getAttribute('aria-pressed') === 'false' && t.length === 2 && t.includes('Sea of Lanterns') && t.includes('Quiet Harvest')
        && await chipOfTitle('Quiet Harvest') === 'All here' && await chipOfTitle('Sea of Lanterns') === 'Not watching', t.join('|'));
      await watching.click(); await settled(page);
      t = await titles();
      check('Watching (Movies): on lists the watched movies and neither unwatched one', t.length === 7 && !t.includes('Sea of Lanterns') && !t.includes('Quiet Harvest'), t.join('|'));
      await watching.click(); await p.locator('button.missonly').click(); await settled(page);
      t = await titles();
      check('Watching: off with Missing only lists the unwatched movie that is out without its file (v0.32)', t.join('|') === 'Sea of Lanterns', t.join('|'));
      await p.locator('button.missonly').click(); await settled(page);
      await p.locator('input.libq').fill('clockwork'); await settled(page);
      check('Watching: off with Find matching only a watched title → "Nothing unwatched matches", Clear only (the title is in the library)', /Nothing unwatched matches “clockwork”/.test(await p.locator('.posters .empty').textContent())
        && await p.locator('.posters .empty button.libclear').count() === 1 && await p.locator('.posters .empty button.libsearchfor').count() === 0);
      await p.locator('input.libq').fill('zzzz'); await settled(page);
      check('Watching: Find with no title at all → "Nothing in Movies matches" (v0.30)', /Nothing in Movies matches “zzzz”/.test(await p.locator('.posters .empty').textContent()));
      await p.locator('button.libx').click(); await settled(page);
      await watching.click(); await p.locator('button.missonly').click(); await settled(page);
      check('Watching: on with Missing only lists what is missing among the watched', await p.locator('button.poster .pchip').count() > 0 && (await p.locator('button.poster .pchip').allTextContents()).every((c) => /^(Missing|Downloading)$/.test(c.trim())) && !(await titles()).includes('Sea of Lanterns'));
      await page.close();
    }
    if (part(2)) { // v0.30 (I-040): each tab remembers Watching and Missing only on this screen (localStorage "family-dash-library")
      const { page } = await media('?sun=up&arr=1&arrfast=1');
      const p = panel(page);
      const tab = async (t) => { await p.locator('.mediah [role=tab]', { hasText: t }).click(); await settled(page); };
      const pressed = async (c) => await p.locator(`button.${c}`).getAttribute('aria-pressed');
      await tab('TV');
      check('Library memory: both tabs start on Watching, Missing only off', await pressed('watching') === 'true' && await pressed('missonly') === 'false');
      await p.locator('button.watching').click(); await settled(page); // TV: Watching off
      await tab('Movies');
      check('Library memory: Movies keeps its own switches while TV’s Watching is off', await pressed('watching') === 'true' && await pressed('missonly') === 'false');
      await p.locator('button.missonly').click(); await settled(page); // Movies: Missing only on
      await tab('TV');
      check('Library memory: TV shows its own: Watching off, Missing only off', await pressed('watching') === 'false' && await pressed('missonly') === 'false');
      await tab('Movies');
      check('Library memory: Movies shows its own: Watching on, Missing only on', await pressed('watching') === 'true' && await pressed('missonly') === 'true');
      const stored = await page.evaluate(() => localStorage.getItem('family-dash-library'));
      check('Library memory: the key holds both tabs', stored === JSON.stringify({ tv: { watching: false, missOnly: false, sort: 'todo' }, mv: { watching: true, missOnly: true, sort: 'todo' } }), String(stored));
      await page.reload({ waitUntil: 'networkidle' }); await settled(page);
      await page.evaluate(() => window.dash.el.go('media')); await settled(page);
      await tab('TV');
      check('Library memory: after a reload TV is still Watching off', await pressed('watching') === 'false' && await pressed('missonly') === 'false');
      await tab('Movies');
      check('Library memory: after a reload Movies is still Missing only on', await pressed('watching') === 'true' && await pressed('missonly') === 'true');
      await page.evaluate(() => localStorage.setItem('family-dash-library', '{"tv":'));
      await page.reload({ waitUntil: 'networkidle' }); await settled(page);
      await page.evaluate(() => window.dash.el.go('media')); await settled(page);
      await tab('TV');
      check('Library memory: a broken stored value gives the defaults', await pressed('watching') === 'true' && await pressed('missonly') === 'false');
      await page.close();
    }
    if (part(2)) {
      const { page } = await media('?sun=up&arr=1&arrfast=1');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await until(async () => await p.locator('button.poster').count() > 0);
      await p.locator('button.watching').click(); await settled(page);
      check('Watching (Movies): off with every movie watched → "Everything is watched"', /^Everything is watched$/.test((await p.locator('.posters .empty b').textContent()).trim()));
      await page.close();
    }
    if (part(2)) {
      const { page } = await media('?sun=up&arr=1&arrfast=1');
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      await until(async () => await p.locator('button.poster').count() > 0);
      check('TV & Movies: without the flag no "Not watching" chip (shows)', await p.locator('.pchip', { hasText: 'Not watching' }).count() === 0);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await until(async () => await p.locator('button.poster').count() > 0);
      check('TV & Movies: without the flag no "Not watching" chip (movies)', await p.locator('.pchip', { hasText: 'Not watching' }).count() === 0);
      await page.close();
    }
    if (part(2)) {
      const { page } = await media('?sun=up&arr=1', { width: 390, height: 844 });
      const p = panel(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      check('TV & Movies (phone): same tabs, 3 across, nothing wider than the screen', await p.locator('.mediah [role=tab]').count() === 3 && w <= 390, String(w));
      const bar = await p.locator('.libbar > *').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { c: e.className, l: r.left, r: r.right, t: r.top, b: r.bottom, h: r.height }; }));
      const [find, sort, watch, miss] = bar;
      const after = (x, y) => y.l >= x.r - 1 || y.t >= x.b - 1; // right of it, or below it
      check('TV & Movies (phone): Find takes the first row alone', bar.length === 4 && sort.t >= find.b - 1 && watch.t >= find.b - 1 && miss.t >= find.b - 1 && find.r - find.l > 300, JSON.stringify(bar.map((x) => [x.c, Math.round(x.t)])));
      check('TV & Movies (phone): the bar reads sort, Watching, Missing only', after(sort, watch) && after(watch, miss) && sort.t <= watch.t + 1, JSON.stringify(bar.map((x) => [x.c, Math.round(x.l), Math.round(x.t)])));
      const sortBtns = await p.locator('.libsort button').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
      check('TV & Movies (phone): every bar control is at least 44 px tall', watch.h >= 44 && miss.h >= 44 && find.h >= 44 && sortBtns.every((h) => h >= 44), JSON.stringify([watch.h, miss.h, find.h, sortBtns]));
      await page.close();
    }
  }
}
