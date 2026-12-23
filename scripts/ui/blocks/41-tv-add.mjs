// test:ui block 41: TV & Movies: add, the kids' limit, quality (v0.19)
// Run alone: npm run test:ui -- --only 41
import { check, blockLogs, settled, open, panel, advance, ready, postersLoaded, padKeys, lockDoor, PIN, type, until } from '../helpers.mjs';
export const title = '41. TV & Movies: add, the kids\' limit, quality (v0.19)';
export const parts = 3; // run side by side; each section says its part
export default async function (part) {
  {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="#789"/></svg>';
    async function lib(qs, tab = 'TV', vp = { width: 1097, height: 617 }, sys = null) {
      const o = await open(qs, vp);
      const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
      o.page.on('console', (m) => logs.push(m.text()));
      await o.page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      if (sys) { await o.page.evaluate((v) => window.dash.sysSet('family-dash-settings', v), sys); await settled(o.page); }
      await o.page.evaluate(() => window.dash.el.go('media'));
      await settled(o.page);
      await panel(o.page).locator('.mediah [role=tab]', { hasText: tab }).click();
      await postersLoaded(o.page);
      return o;
    }
    const search = async (page, term = '*') => {
      const p = panel(page);
      await p.locator('button.arradd').click(); await settled(page);
      await p.locator('dash-modal input.arrq').fill(term); await p.locator('dash-modal .addsearch button').click(); await settled(page);
    };
    const row = (page, name) => panel(page).locator('dash-modal .frow', { hasText: name });
    /** v0.21: Add on a result opens its popover; the choices live there. */
    const pop = async (page, name) => { await row(page, name).locator('button.addbtn').click(); await settled(page); };
    /** Taps the popover's Add and waits for what follows: the PIN pad (a kid), or the request to the app (a grown-up). */
    const popAdd = async (page) => {
      const adds = () => page.evaluate(() => window.__ARR__?.calls.filter((c) => /_add$/.test(c[0])).length ?? 0);
      const n0 = await adds();
      await panel(page).locator('#addpop button.popadd').click();
      await settled(page);
      if (await panel(page).locator('dash-modal .keys').count()) return;
      await until(async () => (await adds()) > n0, 1500); // a pick that sends nothing ends after 1.5 s
      await settled(page);
    };
    const add = async (page, name, pick = async () => {}) => { await pop(page, name); await pick(); await popAdd(page); };
    const sent = (page, cmd) => page.evaluate((c) => window.__ARR__.calls.filter((x) => x[0] === c).map((x) => x[1]), cmd);
    const kid = '?sun=up&arr=1&user=kiosk&pins=1';
    if (part(1)) {
      const { page } = await lib(kid);
      const p = panel(page);
      check('Add: the TV tab has "Add a show"', await p.locator('button.arradd').textContent().then((t) => /Add a show/.test(t)));
      await search(page);
      check('Add: results with ratings; one is already in the library', await until(async () => await p.locator('dash-modal .frow').count() === 6 && /In library/.test(await row(page, 'Harbor Lights').textContent()) && /TV-PG/.test(await row(page, 'Garden Gnome').textContent())));
      const locked = async (n) => (await row(page, n).locator('button.addbtn').getAttribute('class')).includes('locked');
      check('Add (kid, PG limit): TV-Y and TV-PG can be added; TV-14, TV-MA and unrated ask for a grown-up',
        !(await locked('Puddle')) && !(await locked('Garden')) && await locked('Night Shift') && await locked('Iron Coast') && await locked('Pebble'));
      await add(page, 'Garden Gnome');
      const d = (await sent(page, 'family_dash_sonarr_add'))[0] ?? {};
      check('Add (kid): a TV-PG show is added with the first profile, the first folder and the first season', d.tvdb_id === 9002 && d.profile_id === 4 && d.root === '/data/tv' && d.monitor === 'firstSeason' && d.title === 'Garden Gnome Detectives', JSON.stringify(d));
      check('Add: the row says Added ✓', /Added ✓/.test(await row(page, 'Garden Gnome').textContent()));
      await page.keyboard.press('Escape'); await settled(page);
      check('Add: the library has it', await until(async () => /13/.test(await p.locator('.mediah [role=tab]', { hasText: 'TV' }).textContent()) && await p.locator('button.poster', { hasText: 'Garden Gnome' }).count() === 1));
      await page.close();
    }
    if (part(1)) {
      const { page } = await lib(kid);
      const p = panel(page);
      await search(page);
      await pop(page, 'Night Shift');
      check('Add (kid): above the limit the popover’s Add says Grown-up', /Grown-up/.test(await p.locator('#addpop button.popadd').textContent()));
      await popAdd(page, 500);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Add (kid): above the limit opens the PIN pad, nothing sent', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_add')).length);
      await type(page, PIN); await settled(page);
      let d;
      check('Add (kid): after a grown-up’s PIN it is added, back on the same results', await until(async () => { d = (await sent(page, 'family_dash_sonarr_add'))[0] ?? {}; return d.tvdb_id === 9003 && /Added ✓/.test(await row(page, 'Night Shift').textContent()); }), JSON.stringify(d));
      check('Add: in adult mode nothing is locked', await p.locator('dash-modal button.addbtn.locked').count() === 0);
      await page.close();
    }
    if (part(1)) {
      const { page } = await lib(kid, 'TV', undefined, { kids: { unrated: true } });
      await search(page);
      check('Add (kid): "Kids can add or preview unrated" unlocks unrated, not TV-14', !(await row(page, 'Pebble').locator('button.addbtn').getAttribute('class')).includes('locked') && (await row(page, 'Night Shift').locator('button.addbtn').getAttribute('class')).includes('locked'));
      await page.close();
      const z = await lib(kid, 'TV', undefined, { kids: { limit: 0 } });
      await search(z.page);
      check('Add (kid): limit Nothing locks everything', await panel(z.page).locator('dash-modal button.addbtn:not(.locked)').count() === 0);
      await z.page.close();
    }
    if (part(1)) {
      const { page } = await lib('?sun=up&arr=1');
      await search(page);
      const p = panel(page);
      await pop(page, 'Iron Coast');
      check('Add (admin): nothing locked, no HD/4K without a 4K profile', await p.locator('dash-modal button.addbtn.locked').count() === 0 && await p.locator('#addpop .seg.qual').count() === 0);
      await p.locator('#addpop button', { hasText: 'New episodes' }).click();
      await popAdd(page);
      check('Add: "New episodes" sends monitor: future', (await sent(page, 'family_dash_sonarr_add'))[0]?.monitor === 'future');
      await page.close();
    }
    if (part(1)) {
      const { page } = await lib('?sun=up&arr=1', 'Movies');
      await search(page);
      const p = panel(page);
      check('Add a movie: the Movies tab has its own button and results', /Add a movie/.test(await p.locator('button.arradd').textContent()) && /PG-13/.test(await row(page, 'Midnight Ferry').textContent()));
      await add(page, 'Owl Post', () => p.locator('#addpop button', { hasText: 'Right away' }).click());
      const d = (await sent(page, 'family_dash_radarr_add'))[0] ?? {};
      check('Add a movie: tmdb id, profile, folder and "right away"', d.tmdb_id === 7002 && d.profile_id === 1 && d.root === '/data/movies' && d.when === 'now', JSON.stringify(d));
      await page.close();
    }
    const q = { arr: { quality: 'hd', sonarr: { hd: 4, uhd: 7 }, radarr: { hd: 1, uhd: 5 } } };
    if (part(1)) {
      const { page } = await lib('?sun=up&arr=1', 'TV', undefined, q);
      await search(page);
      const p = panel(page);
      await add(page, 'Puddle', () => p.locator('#addpop .seg.qual button.q4k').click());
      check('Quality: with a 4K profile set, 4K adds with it', (await sent(page, 'family_dash_sonarr_add'))[0]?.profile_id === 7);
      await page.keyboard.press('Escape'); await settled(page);
      await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await settled(page);
      check('Quality: the show sheet shows HD picked', await p.locator('dash-modal .showqual button.qhd').getAttribute('aria-checked') === 'true');
      await p.locator('dash-modal .showqual button.q4k').click(); await settled(page);
      let d;
      check('Quality (admin): 4K changes the show’s profile', await until(async () => { d = (await sent(page, 'family_dash_sonarr_set_profile'))[0] ?? {}; return d.series_id === 2 && d.profile_id === 7 && /Now 4K/.test(await p.locator('dash-modal .showqual').textContent()); }), JSON.stringify(d));
      await page.close();
    }
    if (part(1)) {
      const { page } = await lib(kid, 'TV', undefined, q);
      const p = panel(page);
      await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await settled(page);
      await p.locator('dash-modal .showqual button.q4k').click(); await settled(page);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Quality (kid): locked, the PIN pad opens, nothing sent', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_set_profile')).length);
      await type(page, PIN); await settled(page);
      check('Quality (kid): after the PIN it changes, back on the show', await until(async () => (await sent(page, 'family_dash_sonarr_set_profile'))[0]?.profile_id === 7 && await p.locator('dash-modal .showqual').count() === 1));
      await page.close();
    }
    if (part(1)) {
      const { page } = await lib(kid, 'TV', undefined, { kids: { find: false } });
      const p = panel(page);
      await p.locator('button.findall').click(); await settled(page);
      await advance(page, 300); // longer than the mock's 250 ms service delay: a call that should not happen has been recorded by now
      check('Find (kid): "Kids can find missing" off → the PIN pad, no search', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_search_missing')).length);
      await type(page, PIN); await settled(page);
      check('Find (kid): after the PIN it searches', await until(async () => (await sent(page, 'family_dash_sonarr_search_missing')).length === 1));
      await page.close();
    }
    if (part(1)) { // outages: say so, keep what was there, and a notice on Now
      const { page } = await lib('?sun=up&arr=1&arrdown=1');
      const p = panel(page);
      check('Outage: no data → "Couldn’t reach Sonarr" with Try again, not "Nothing here yet"', /Couldn’t reach Sonarr/.test(await p.locator('.arrdown').textContent()) && await p.locator('.arrdown button.arrretry').count() === 1 && !/Nothing here yet/.test(await p.locator('main').textContent()));
      await page.close();
      const x = await lib('?sun=up&arr=1&arrdown=html');
      check('Outage: a page instead of a list (a proxy’s sign-in) is an error, not an empty library', /isn’t a list/.test(await panel(x.page).locator('.arrdown').textContent()));
      await x.page.close();
    }
    if (part(2)) {
      const { page } = await lib('?sun=up&arr=1');
      const p = panel(page);
      await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.loadArr(true); await window.dash.el.loadArr(true); });
      await settled(page);
      check('Outage: with data → a quiet banner, the posters stay', /Couldn’t reach Sonarr\. Showing what was here at/.test(await p.locator('.arrstale').textContent()) && await p.locator('button.poster').count() === 10); // 12 shows; the two the app doesn't watch are off the default list (v0.29)
      await lockDoor(page); // an unlocked door is a notice too, and the strip folds extra notices into "+N more"
      await page.evaluate(() => window.dash.el.go('now')); await settled(page);
      check('Outage: a notice on Now', /Couldn’t reach Sonarr/.test(await p.locator('.strip').textContent()) && /TV may be out of date/.test(await p.locator('.strip').textContent()));
      await page.evaluate(async () => { window.__ARR__.down = ''; await window.dash.el.pingArr(); });
      await settled(page);
      check('Outage: back → the notice goes', !/Couldn’t reach Sonarr/.test(await p.locator('.strip').textContent()));
      await page.evaluate(async () => { window.__ARR__.down = '1'; await window.dash.el.pingArr(); });
      await settled(page);
      check('Outage: one miss isn’t news', !/Couldn’t reach Sonarr/.test(await p.locator('.strip').textContent()));
      await page.close();
    }
    if (part(2)) {
      const { page } = await lib('?sun=up&arr=1');
      const p = panel(page);
      await p.locator('button.poster', { hasText: 'Planet Patrol' }).click(); await settled(page);
      let names;
      check('Show: coming up first, then the newest season down', await until(async () => { names = await p.locator('dash-modal .season .srow b').allTextContents(); return names.join('|') === 'Coming up|Season 3|Season 2|Season 1'; }), names.join('|'));
      await page.close();
    }
    if (part(2)) {
      const { page } = await open('?sun=up&arr=1');
      await panel(page).locator('button.gear').click(); await settled(page);
      const hs = await panel(page).locator('dash-modal h3.sh').allTextContents();
      check('Settings: Movies & TV comes after Calendars', hs.indexOf('Movies & TV') === hs.indexOf('Calendars') + 1, hs.join('|'));
      await page.close();
    }
    if (part(2)) { // I-043: Folders → "Add or preview up to". A PIN kid picks their own limit; the others are told which rule covers them.
      const { page } = await open('?sun=up&arr=1&kids=1', { width: 1280, height: 800 }, { fixtures: 'sample' });
      const p = panel(page);
      const table = 'dash-modal .foldtab:not(.qualtab)';
      const openSettings = async () => { await p.locator('button.gear').click(); await p.locator(table).waitFor(); await settled(page); };
      await openSettings();
      const heads = (await p.locator(`${table} thead th`).allTextContents()).map((t) => t.trim());
      check('Limits: the column comes first after the name', heads[1] === 'Add or preview up to' && heads.length === 5, heads.join('|'));
      const cells = await p.locator(`${table} tbody tr`).evaluateAll((rows) => rows.map((r) => {
        const td = r.cells[1];
        return [r.cells[0].textContent.trim().replace(/^[A-Z](?=[A-Z])/, ''), td.querySelector('select') ? 'select' : td.textContent.trim()];
      }));
      const family = p.locator(`${table} tbody tr`).first().locator('select.kidlimit');
      check('Limits: Family holds the house limit’s dropdown (I-071), grown-ups no limit, and only PIN kids have their own', cells[0][1] === 'select' && await family.getAttribute('aria-label') === 'Family: add or preview up to'
        && await family.inputValue() === '2' && await p.locator(`${table} select.arrlimit`).count() === 2 && cells.filter((c) => c[1] === 'No limit').length === 2, JSON.stringify(cells));
      const kai = p.locator(`${table} select.arrlimit[data-person="name:kai"]`);
      check('Limits: Kai’s dropdown is named, starts with "Same as the house" and holds Kai’s PG-13', await kai.getAttribute('aria-label') === 'Kai: add or preview up to'
        && (await kai.locator('option').first().textContent()).trim() === 'Same as the house (PG · TV-PG)' && await kai.inputValue() === '3' && await kai.locator('option').count() === 6);
      check('Limits: Family’s limit says it applies when no kid is signed in', /^Family’s limit applies when no kid is signed in\.$/.test((await p.locator('dash-modal .kidnone').textContent()).trim()));
      check('Limits: no hint when everyone is a grown-up or a PIN kid', await p.locator('dash-modal .limhint').count() === 0);
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data'))['family-dash-settings'].arr?.limits);
      await kai.selectOption('1');
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      check('Limits: saved for the house', (await saved())?.['name:kai'] === 1 && (await saved())?.['name:noor'] === 1, JSON.stringify(await saved()));
      await page.reload({ waitUntil: 'networkidle' }); await ready(page);
      await openSettings();
      check('Limits: still there after a reload', await kai.inputValue() === '1');
      await kai.selectOption('');
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      check('Limits: "Same as the house" removes the key', !('name:kai' in ((await saved()) ?? {})) && (await saved())?.['name:noor'] === 1, JSON.stringify(await saved()));
      await page.close();
    }
    if (part(2)) {
      const { page } = await open('?sun=up&arr=1&kids=setup', { width: 390, height: 844 }, { fixtures: 'sample' });
      const p = panel(page);
      await p.locator('button.setlink').click(); await p.locator('dash-modal .foldtab').first().waitFor(); await settled(page);
      check('Limits: a kid without a PIN → "House limit" and a line on how to give one', (await p.locator('dash-modal .foldtab:not(.qualtab) td .limtext', { hasText: 'House limit' }).count()) === 2
        && /give them a kid PIN first \(Settings → People\)/.test(await p.locator('dash-modal .limhint').textContent()) && await p.locator('dash-modal .kidnone').count() === 0);
      const wide = await page.evaluate(() => { const d = document.querySelector('family-dash-panel').shadowRoot.querySelector('dash-modal').shadowRoot.querySelector('dialog'); return [d.scrollWidth, d.clientWidth, document.documentElement.scrollWidth, innerWidth]; });
      check('Limits (390): the table scrolls in its own box, the sheet and the page don’t', wide[0] <= wide[1] + 1 && wide[2] <= wide[3], `${wide}`);
      await page.close();
    }
    if (part(2)) { // #52 person → folder, #53 named tags
      const { page } = await open('?sun=up&arr=1');
      const logs = blockLogs(); // the listener closes over this array: it fires outside the block's async context
      page.on('console', (m) => logs.push(m.text()));
      await page.route('https://posters.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg }));
      const p = panel(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal .foldtab').first().waitFor(); await settled(page);
      const who = await p.locator('dash-modal .foldtab:not(.qualtab) tbody th').evaluateAll((ts) => ts.map((t) => [...t.querySelector('.who1').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()));
      check('Folders: a row for Family and each person (with their avatar), a column per app', who[0] === 'Family' && await p.locator('dash-modal .foldtab:not(.qualtab) tbody th .av').count() === who.length && who.length >= 3 && await p.locator('dash-modal .foldtab:not(.qualtab) thead th').count() === 5, who.join('|'));
      const g = p.locator('dash-modal select.arrfold.sonarr').nth(2);
      const gKey = await g.getAttribute('data-person');
      const gName = who[2];
      check('Folders: a person row says "Same as Family" until set; the choices are Sonarr’s own folders', await until(async () => /Same as Family/.test(await g.locator('option').first().textContent()) && (await g.locator('option').allTextContents()).includes('/data/tv-kids')));
      await g.selectOption('/data/tv-kids');
      check('Folders: Family is the default until another is made default', await p.locator('dash-modal .arrdefp').first().getAttribute('aria-pressed') === 'true' && await p.locator('dash-modal .arrdefp[aria-pressed="true"]').count() === 1);
      await p.locator('dash-modal button.arrdefp').nth(2).click();
      check('Folders: "Make default" moves the ✓ Default', await p.locator('dash-modal .arrdefp').nth(2).getAttribute('aria-pressed') === 'true' && await p.locator('dash-modal .arrdefp[aria-pressed="true"]').count() === 1);
      check('Tags: Sonarr’s tags listed, each with a name field', await p.locator('dash-modal input.arrtag.sonarr').count() === 3);
      await p.locator('dash-modal .tagmore summary').first().click();
      await p.locator('dash-modal input.arrtag.sonarr[data-tag="1"]').fill('Auto Download'); await p.locator('dash-modal input.arrtag.sonarr[data-tag="1"]').dispatchEvent('change');
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const sys = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']?.arr);
      check('Folders + tags saved for the house', sys?.person === gKey && sys?.sonarr?.folders?.[gKey] === '/data/tv-kids' && sys?.sonarr?.tags?.['1']?.name === 'Auto Download', JSON.stringify(sys));
      await page.keyboard.press('Escape'); await settled(page);
      await page.evaluate(() => window.dash.el.go('media')); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'TV' }).click(); await settled(page);
      await search(page);
      await pop(page, 'Puddle');
      const bar = await p.locator('#addpop .who button').evaluateAll((bs) => bs.map((b) => b.title));
      check('Add: the person bar is Family + each person’s avatar, the default preselected', bar[0] === 'Family' && bar.length === who.length && (await p.locator('#addpop .who button').first().textContent()).trim() === 'Family'
        && await p.locator('#addpop .who button.wbtn:not(.fam) .av').count() === who.length - 1 && await p.locator('#addpop .who button[aria-pressed="true"]').getAttribute('title') === gName, bar.join('|'));
      check('Add: only named tags show as chips', (await p.locator('#addpop .tagchip').allTextContents()).map((t) => t.trim()).join('|') === 'Auto Download');
      await p.locator('#addpop .tagchip').click();
      await popAdd(page);
      let d = (await sent(page, 'family_dash_sonarr_add'))[0] ?? {};
      check('Add: the person’s folder and the chosen tag ids are sent', d.root === '/data/tv-kids' && JSON.stringify(d.tags) === '[1]', JSON.stringify(d));
      await add(page, 'Garden', () => p.locator('#addpop .who button.fam').click());
      d = (await sent(page, 'family_dash_sonarr_add'))[1] ?? {};
      check('Add: Family → Family’s folder (the first, unset)', d.root === '/data/tv', JSON.stringify(d));
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await search(page);
      await pop(page, 'Owl Post');
      check('Add a movie: no tag chips when none of Radarr’s are named', await p.locator('#addpop .tagchip').count() === 0);
      await page.close();
    }
    if (part(2)) {
      const { page } = await lib(kid, 'TV', undefined, { arr: { quality: 'hd', sonarr: { tags: { '2': 'Kids' } }, radarr: {} } });
      await search(page);
      const p = panel(page);
      await add(page, 'Puddle', async () => { await p.locator('#addpop .tagchip').click(); await p.locator('#addpop .who button').last().click(); });
      check('Add (kid): picking a person and tags isn’t locked; only the rating gate is', JSON.stringify((await sent(page, 'family_dash_sonarr_add'))[0]?.tags) === '[2]' && await p.locator('dash-modal .keys').count() === 0);
      await page.close();
    }
    if (part(2)) { // Refresh (v0.20)
      const { page } = await lib('?sun=up&arr=1');
      const p = panel(page);
      const n0 = (await sent(page, 'family_dash_sonarr_series')).length;
      check('Refresh: a button on TV, next to Add', await p.locator('.mediah button.arrrefresh').count() === 1 && await p.locator('.mediah button.arrrefresh + button.arradd').count() === 1);
      await p.locator('.mediah button.arrrefresh').click(); await settled(page);
      check('Refresh: reads the library and queue again', await until(async () => (await sent(page, 'family_dash_sonarr_series')).length === n0 + 1 && !(await p.locator('.mediah button.arrrefresh').isDisabled())));
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      const m0 = (await sent(page, 'family_dash_radarr_movies')).length;
      await p.locator('.mediah button.arrrefresh').click(); await settled(page);
      check('Refresh: on Movies too', await until(async () => (await sent(page, 'family_dash_radarr_movies')).length === m0 + 1));
      await search(page);
      const a0 = (await sent(page, 'family_dash_radarr_movies')).length;
      await add(page, 'Owl Post');
      const reads = async () => (await sent(page, 'family_dash_radarr_movies')).length;
      await until(async () => await reads() === a0 + 1);
      const a1 = await reads();
      await advance(page, 3000); // the second reload comes a few seconds later (page time)
      const a2 = await reads();
      check('After an add: the library reloads right away and again a few seconds later', a1 === a0 + 1 && a2 === a0 + 2, `${a0} ${a1} ${a2}`);
      await page.close();
    }
    // v0.20: tag modes
    const modes = { arr: { quality: 'hd', sonarr: { tags: { '1': { name: 'Auto', mode: 'optional' }, '2': { name: 'Kids', mode: 'preselect' }, '5': { name: 'Upgrade', mode: 'always' }, '9': { name: 'Gone', mode: 'always' } } }, radarr: {} } };
    if (part(2)) for (const who of ['?sun=up&arr=1', kid]) {
      const { page } = await lib(who, 'TV', undefined, modes);
      await search(page);
      const p = panel(page);
      const k = who === kid ? ' (kid)' : '';
      await pop(page, 'Puddle');
      const chips = (await p.locator('#addpop .tagchip').allTextContents()).map((t) => t.trim());
      check(`Tag modes${k}: chips are Optional + Pre-selected only (Always and deleted tags hidden)`, await until(async () => chips.join('|') === 'Auto|Kids'), chips.join('|'));
      check(`Tag modes${k}: Pre-selected starts on, Optional off`, await until(async () => await p.locator('#addpop .tagchip', { hasText: 'Kids' }).getAttribute('aria-pressed') === 'true'
        && await p.locator('#addpop .tagchip', { hasText: 'Auto' }).getAttribute('aria-pressed') === 'false'));
      await popAdd(page);
      check(`Tag modes${k}: Always is sent with the Pre-selected one; never a deleted tag`, JSON.stringify((await sent(page, 'family_dash_sonarr_add'))[0]?.tags) === '[5,2]', JSON.stringify((await sent(page, 'family_dash_sonarr_add'))[0]));
      await add(page, 'Garden', () => p.locator('#addpop .tagchip', { hasText: 'Kids' }).click());
      check(`Tag modes${k}: Pre-selected can be unticked (no PIN); Always still sent`, JSON.stringify((await sent(page, 'family_dash_sonarr_add'))[1]?.tags) === '[5]' && await p.locator('dash-modal .keys').count() === 0);
      await page.close();
    }
    if (part(2)) {
      const { page } = await lib('?sun=up&arr=1&arrold=019', 'TV', undefined, modes);
      await search(page);
      const p = panel(page);
      await pop(page, 'Puddle');
      const chips = await p.locator('#addpop .tagchip').count();
      await popAdd(page);
      const d = (await sent(page, 'family_dash_sonarr_add'))[0];
      check('Tag modes, v0.19.0 package (no tag list): no chips, no tags sent, the add goes ahead', d && !('tags' in d) && chips === 0, JSON.stringify(d));
      await page.close();
    }
    if (part(2)) { // Settings: the mode bar per tag, only once named
      const { page } = await open('?sun=up&arr=1');
      const p = panel(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal .seg.tagmode.sonarr').first().waitFor({ state: 'attached' }); await settled(page);
      const bar = p.locator('dash-modal .seg.tagmode.sonarr[data-tag="2"]');
      check('Tag modes (Settings): Optional · Pre-selected · Always, off until the tag has a name', (await bar.locator('button').allTextContents()).join('|') === 'Optional|Pre-selected|Always' && await bar.locator('button').first().isDisabled());
      await p.locator('dash-modal .tagmore summary').first().click();
      await p.locator('dash-modal input.arrtag.sonarr[data-tag="2"]').fill('Kids'); await p.locator('dash-modal input.arrtag.sonarr[data-tag="2"]').dispatchEvent('change');
      check('Tag modes (Settings): named → Optional', await bar.locator('button.m-optional').getAttribute('aria-pressed') === 'true' && !(await bar.locator('button.m-always').isDisabled()));
      await bar.locator('button.m-always').click();
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const sys = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']?.arr);
      check('Tag modes (Settings): saved as {name, mode}', JSON.stringify(sys?.sonarr?.tags?.['2']) === '{"name":"Kids","mode":"always"}', JSON.stringify(sys?.sonarr?.tags));
      // Quality table: rows 4K / HD / SD, Make default only where a profile is set.
      const rows = (await p.locator('dash-modal .qualtab tbody th').allTextContents()).map((t) => t.trim());
      check('Quality table: rows 4K, HD, SD; HD defaults to "The first profile", SD/4K to "Not offered"', rows.join('|') === '4K|HD|SD'
        && (await p.locator('dash-modal select.arrhd.sonarr option').first().textContent()) === 'The first profile' && (await p.locator('dash-modal select.arrsd.sonarr option').first().textContent()) === 'Not offered', rows.join('|'));
      check('Quality table: ✓ Default on HD; SD and 4K can’t be default until mapped', await p.locator('dash-modal .arrdefq.qhd').getAttribute('aria-pressed') === 'true'
        && await p.locator('dash-modal .arrdefq.qsd').isDisabled() && await p.locator('dash-modal .arrdefq.q4k').isDisabled());
      await p.locator('dash-modal select.arrsd.sonarr').selectOption({ label: 'SD' });
      await p.locator('dash-modal .arrdefq.qsd').click();
      check('Quality table: map SD, Make default moves the ✓', await p.locator('dash-modal .arrdefq.qsd').getAttribute('aria-pressed') === 'true' && await p.locator('dash-modal .arrdefq[aria-pressed="true"]').count() === 1);
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const s2 = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']?.arr);
      check('Quality table: SD profile and SD default saved', s2?.quality === 'sd' && s2?.sonarr?.sd === 8, JSON.stringify(s2));
      await page.close();
    }
    // v0.20: SD; the bar lists only mapped tiers, per app
    const sdq = { arr: { quality: 'sd', sonarr: { sd: 8, hd: 4, uhd: 7 }, radarr: { hd: 1 } } };
    if (part(2)) {
      const { page } = await lib('?sun=up&arr=1', 'TV', undefined, sdq);
      await search(page);
      const p = panel(page);
      await pop(page, 'Puddle');
      const bar = (await p.locator('#addpop .seg.qual button').allTextContents()).map((t) => t.trim());
      check('SD: the Add bar lists SD | HD | 4K when all are mapped, SD (the default) picked', bar.join('|') === 'SD|HD|4K' && await p.locator('#addpop .seg.qual button.qsd').getAttribute('aria-pressed') === 'true', bar.join('|'));
      await popAdd(page);
      check('SD: adds with the SD profile', (await sent(page, 'family_dash_sonarr_add'))[0]?.profile_id === 8);
      await page.keyboard.press('Escape'); await settled(page);
      await p.locator('button.poster', { hasText: 'Backyard Rangers' }).click(); await settled(page);
      check('SD: the show sheet lists the mapped tiers, HD picked', (await p.locator('dash-modal .showqual button').allTextContents()).map((t) => t.trim()).join('|') === 'SD|HD|4K'
        && await p.locator('dash-modal .showqual button.qhd').getAttribute('aria-checked') === 'true');
      await page.evaluate(() => window.dash.el.closeSheet()); await settled(page);
      await p.locator('.mediah [role=tab]', { hasText: 'Movies' }).click(); await settled(page);
      await search(page);
      await pop(page, 'Owl Post');
      check('SD: Radarr with only HD → just the label, no bar; adds in HD (nearest)', await p.locator('#addpop .seg.qual').count() === 0 && (await p.locator('#addpop .qone').textContent()).trim() === 'HD');
      await page.close();
    }
    if (part(3)) {
      const { page } = await lib(kid, 'TV', undefined, sdq);
      await search(page);
      const p = panel(page);
      await pop(page, 'Puddle');
      await p.locator('#addpop .seg.qual button.q4k').click(); await settled(page);
      check('SD (kid): picking another tier is allowed (🔒 on it, no PIN yet)', await p.locator('dash-modal .keys').count() === 0 && await p.locator('#addpop .seg.qual button.q4k svg').count() === 1
        && await p.locator('#addpop .seg.qual button.qsd svg').count() === 0);
      await popAdd(page, 500);
      check('SD (kid): another tier is still locked behind the PIN, at Add', await padKeys(p) === 11 && !(await sent(page, 'family_dash_sonarr_add')).length);
      await page.close();
    }
    if (part(3)) {
      const { page } = await lib('?sun=up&arr=1&arrold=1');
      const p = panel(page);
      check('Older package: no Add button', await p.locator('button.arradd').count() === 0);
      await page.evaluate(() => window.dash.el.go('now')); await settled(page);
      await p.locator('button.gear').click(); await settled(page);
      check('Older package: Settings says to run the installer line again', await p.locator('dash-modal .arrnew').count() === 1 && /bash -s -- [\w.-]+\/[\w.-]+ /.test(await p.locator('dash-modal .arrnew + .cmdwrap .cmdbox').textContent()) && await p.locator('dash-modal select.arruhd').count() === 0);
      await page.close();
    }
    if (part(3)) {
      const { page } = await open('?sun=up&arr=1');
      const p = panel(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal select.arruhd.sonarr').waitFor(); await settled(page);
      let opts;
      check('Settings: the 4K choice lists Sonarr’s own profiles', await until(async () => { opts = await p.locator('dash-modal select.arruhd.sonarr option').allTextContents(); return opts.includes('Ultra-HD') && opts.includes('Not offered'); }), opts.join('|'));
      const order = await p.locator('dash-modal .setsheet').evaluate((s) => {
        const all = [...s.querySelectorAll('.foldtab:not(.qualtab), input.kidfind, input.kidunrated, .kidpin, .tagnames')];
        return all.map((e) => e.className.split(' ')[0]).filter((c, i, a) => c !== a[i - 1]).join(',');
      });
      check('Settings (I-071): no "What kids can do" block; the checkboxes come after the Folders table and before the texts', order === 'foldtab,kidfind,kidunrated,muted,tagnames'
        && await p.locator('dash-modal .setgrid .kidlimit').count() === 0 && await p.locator('dash-modal button.save-kids').count() === 0 && !/What kids can do/.test(await p.locator('dash-modal .setsheet').textContent()), order);
      check('Settings (I-071): the Folders table still fits the sheet with the dropdown in it', await p.locator('dash-modal .tabwrap').nth(1).evaluate((t) => t.scrollWidth <= t.clientWidth + 1));
      // Family's folder dropdowns are as wide as the chosen text needs ("The first (/data/movies)"), a limit dropdown as wide as any rating.
      const cut = await p.locator('dash-modal .foldtab select').evaluateAll((ss) => ss.filter((s) => s.matches('.arrfold[data-person=everyone], .kidlimit, .arrlimit')).flatMap((s) => {
        const texts = s.matches('.arrfold') ? [s.selectedOptions[0].textContent] : [...s.options].map((o) => o.textContent).filter((t) => !t.startsWith('Same as the house'));
        return texts.map((text) => {
          const fit = s.cloneNode(false), o = document.createElement('option');
          o.textContent = text; fit.appendChild(o);
          fit.style.cssText = 'width:auto;min-width:0'; s.parentElement.appendChild(fit);
          const need = fit.getBoundingClientRect().width; fit.remove();
          return { text, has: s.getBoundingClientRect().width, need };
        });
      }).filter((x) => x.has + 0.5 < x.need));
      check('Settings (I-071): Family’s folders and the rating limits read in full', cut.length === 0, JSON.stringify(cut));
      check('Settings (I-071): the moved dropdown is at least 48 px high', (await p.locator('dash-modal select.kidlimit').boundingBox()).height >= 47.5);
      await p.locator('dash-modal select.kidlimit').selectOption('3');
      await p.locator('dash-modal select.arruhd.sonarr').selectOption({ label: 'Ultra-HD' });
      await p.locator('dash-modal select.arrfold.sonarr[data-person="everyone"]').selectOption('/data/tv');
      await p.locator('dash-modal button.save-arr').click(); await settled(page);
      const sys = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings']);
      check('Settings (I-071): one Save stores the kids’ limit, 4K profile and folder for the house', sys?.kids?.limit === 3 && sys?.arr?.sonarr?.uhd === 7 && sys?.arr?.sonarr?.root === '/data/tv', JSON.stringify(sys));
      await page.close();
    }
    if (part(3)) { // I-104: a long name in the Folders table (as wider text would draw it) still fits the sheet
      const { page } = await open('?sun=up&arr=1&people=1&names=long', { width: 1097, height: 617 }, { fixtures: 'sample' });
      const p = panel(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal select.arruhd.sonarr').waitFor(); await settled(page);
      const wide = await p.locator('dash-modal .tabwrap').nth(1).evaluate((t) => ({ sw: t.scrollWidth, cw: t.clientWidth, names: t.querySelector('tbody').textContent.includes('Christopher') }));
      check('Settings (I-104): with "Christopher", the Folders table still fits the sheet', wide.names && wide.sw <= wide.cw + 1, JSON.stringify(wide));
      await page.close();
    }
    if (part(3)) { // I-072: tags nobody named wait, closed, under "Hidden tags"; a row moves at Save
      for (const vp of [{ width: 1097, height: 617 }, { width: 390, height: 844 }]) {
        const { page } = await open('?sun=up&arr=1', vp);
        const p = panel(page);
        const sonarr = p.locator('dash-modal .tagnames').first();
        const more = sonarr.locator('details.tagmore');
        const above = () => sonarr.locator('.tagrow:not(.tagmore .tagrow) input').evaluateAll((els) => els.map((e) => e.dataset.tag));
        const save = async () => { await p.locator('dash-modal button.save-arr').click(); await settled(page); };
        const at = `${vp.width}`;
        await p.locator(vp.width > 600 ? 'button.gear' : 'button.setlink').click(); await more.locator('summary').waitFor(); await settled(page);
        check(`Hidden tags (${at}): closed at first, with the count, ${vp.width < 760 ? 48 : 56} px high`, (await more.locator('summary').textContent()).trim() === 'Hidden tags (3)' && !(await more.evaluate((d) => d.open))
          && !(await sonarr.locator('input.arrtag').first().isVisible()) && Math.round((await more.locator('summary').boundingBox()).height) === (vp.width < 760 ? 48 : 56));
        if (vp.width > 600) {
          await more.locator('summary').click();
          const field = sonarr.locator('input.arrtag[data-tag="2"]');
          await field.fill('Kids'); await field.dispatchEvent('change'); await settled(page);
          check('Hidden tags: a tag just named stays put until Save', (await above()).length === 0 && (await more.locator('summary').textContent()).trim() === 'Hidden tags (3)');
          await save();
          check('Hidden tags: Save moves it above, and the count drops by one', (await above()).join() === '2' && (await more.locator('summary').textContent()).trim() === 'Hidden tags (2)' && await field.inputValue() === 'Kids', (await above()).join());
          await field.fill(''); await field.dispatchEvent('change'); await save();
          check('Hidden tags: clear the name and Save, and it is back under Hidden tags', (await above()).length === 0 && (await more.locator('summary').textContent()).trim() === 'Hidden tags (3)');
        }
        await page.close();
      }
    }
    if (part(3)) { // I-071: the Folders Save writes `kids` only for a change made in this sheet, on top of what the house holds by then
      const { page } = await open('?sun=up&arr=1');
      const p = panel(page);
      const house = () => page.evaluate(() => JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings'] ?? {});
      const other = (kids) => page.evaluate((k) => { const s = JSON.parse(localStorage.getItem('mock-system-data') ?? '{}')['family-dash-settings'] ?? {}; window.dash.sysSet('family-dash-settings', { ...s, kids: k }); }, kids);
      const save = async () => { await p.locator('dash-modal button.save-arr').click(); await settled(page); };
      await p.locator('button.gear').click(); await p.locator('dash-modal select.arrfold.sonarr').first().waitFor(); await settled(page);
      await until(async () => (await p.locator('dash-modal select.arrfold.sonarr[data-person="everyone"] option').count()) > 1);
      await p.locator('dash-modal select.arrfold.sonarr[data-person="everyone"]').selectOption('/data/tv');
      await save();
      check('Kids Save: a folder change alone stores arr and no kids', (await house()).arr?.sonarr?.root === '/data/tv' && !('kids' in (await house())), JSON.stringify(await house()));
      await other({ limit: 1, find: true, unrated: false }); await settled(page); // another admin, under this open sheet
      await p.locator('dash-modal select.arrfold.sonarr[data-person="everyone"]').selectOption('/data/tv-kids');
      await save();
      check('Kids Save: a folder Save leaves another admin’s new limit alone', (await house()).kids?.limit === 1 && (await house()).arr?.sonarr?.root === '/data/tv-kids', JSON.stringify(await house()));
      await p.locator('dash-modal input.kidunrated').check();
      await save();
      check('Kids Save: and so does a Save after ticking a checkbox', (await house()).kids?.limit === 1 && (await house()).kids?.unrated === true, JSON.stringify(await house()));
      // a refused Save puts the draft’s kids back, so the retry doesn’t write another admin’s older values over newer ones
      await p.locator('dash-modal input.kidfind').uncheck();
      await page.evaluate(() => {
        const h = window.dash.el.hass, real = h.callWS;
        window.__refuse__ = true;
        h.callWS = (m) => (window.__refuse__ && m.type === 'frontend/set_system_data' ? Promise.reject(new Error('refused')) : real(m));
      });
      await save();
      check('Kids Save: a refused Save says so', /Not saved/.test(await p.locator('dash-modal .setmsg').textContent()) && (await house()).kids?.find === true);
      await other({ limit: 0, find: true, unrated: true }); await settled(page); // the other admin again, after the refusal
      await page.evaluate(() => { window.__refuse__ = false; });
      await save();
      check('Kids Save: the retry writes only what this sheet changed', JSON.stringify((await house()).kids) === JSON.stringify({ limit: 0, find: false, unrated: true }), JSON.stringify((await house()).kids));
      await page.close();
    }
    if (part(3)) { // I-071: on the kid-safe tablet in adult mode there is no Folders table: the block and its own Save stay
      const { page } = await open('?sun=up&user=kiosk&adult=1&arr=1', { width: 1097, height: 617 });
      const p = panel(page);
      await p.locator('button.gear').click(); await p.locator('dash-modal .setsheet').waitFor(); await settled(page);
      check('Settings (tablet, I-071): "What kids can do" with all three controls and its Save', await p.locator('dash-modal .setgrid .kidlimit').count() === 1 && await p.locator('dash-modal .setgrid input.kidfind').count() === 1
        && await p.locator('dash-modal .setgrid input.kidunrated').count() === 1 && await p.locator('dash-modal .foldtab').count() === 0);
      await p.locator('dash-modal select.kidlimit').selectOption('1');
      await p.locator('dash-modal button.save-kids').click(); await settled(page);
      check('Settings (tablet, I-071): save-kids still saves for this tablet login', /Saved for this tablet login/.test(await p.locator('dash-modal .setmsg').textContent()));
      await page.close();
    }
    if (part(3)) { // v0.30 (I-042): Add is off while the app is down or the screen is offline, then back on its own
      const down = (page, which) => page.evaluate(async (w) => { window.__ARR__.down = w; await window.dash.el.loadArr(false); await window.dash.el.loadArr(false); }, which);
      const up = (page) => page.evaluate(async () => { window.__ARR__.down = ''; await window.dash.el.loadArr(false); });
      {
        const { page } = await lib('?sun=up&arr=1&arrdown=1');
        await page.evaluate(() => window.dash.el.loadArr(true)); await settled(page); // the second miss: down
        check('Add off: with Sonarr down (&arrdown=1) the header "Add a show" is disabled', await panel(page).locator('button.arradd').isDisabled());
        await page.close();
      }
      {
        const { page } = await lib('?sun=up&arr=1');
        const p = panel(page);
        check('Add off: with Sonarr answering the header Add is on and Add shows no note', !(await p.locator('button.arradd').isDisabled()));
        await search(page, '*');
        await until(async () => await p.locator('dash-modal .frow').count() > 0);
        check('Add off: no note while the app answers', await p.locator('dash-modal .addoffnote').count() === 0 && !(await p.locator('dash-modal .addsearch button').isDisabled()));
        await pop(page, 'Puddle Jumpers'); // the popover is open when the outage starts
        await down(page, 'sonarr'); await settled(page);
        check('Add off: the popover’s Add is disabled', await p.locator('#addpop button.popadd').isDisabled());
        await p.locator('#addpop button.popcancel').click(); await settled(page);
        check('Add off: Search is disabled', await p.locator('dash-modal .addsearch button').isDisabled());
        check('Add off: every result’s Add is disabled', await p.locator('dash-modal .frow button.addbtn').evaluateAll((bs) => bs.length > 0 && bs.every((b) => b.disabled)));
        const note = (await p.locator('dash-modal .addoffnote').textContent()).trim();
        check('Add off: the note names the app’s trouble and says Adding is off until it’s back', /^Couldn’t reach Sonarr\. Adding is off until it’s back\.$/.test(note), note);
        await up(page); await settled(page);
        check('Add off: when the app answers again, Add comes back by itself', await p.locator('dash-modal .addoffnote').count() === 0 && !(await p.locator('dash-modal .addsearch button').isDisabled())
          && await p.locator('dash-modal .frow button.addbtn').first().isEnabled());
        await page.evaluate(() => { window.__DASH_OFFLINE__ = true; window.dispatchEvent(new Event('offline')); }); await settled(page);
        const off = (await p.locator('dash-modal .addoffnote').textContent()).trim();
        check('Add off: offline says "This screen is offline" and disables Search', off === 'This screen is offline. Adding is off until it’s back.' && await p.locator('dash-modal .addsearch button').isDisabled(), off);
        await page.close();
      }
      {
        const { page } = await lib('?sun=up&arr=1', 'Movies');
        const p = panel(page);
        await down(page, 'radarr'); await settled(page);
        check('Add off: Radarr down disables "Add a movie" too', await p.locator('button.arradd').isDisabled());
        await up(page); await settled(page);
        check('Add off: and it comes back when Radarr answers', await p.locator('button.arradd').isEnabled());
        await down(page, 'sonarr'); await settled(page);
        check('Add off: Sonarr down leaves Movies’ Add on (each tab follows its own app)', await p.locator('button.arradd').isEnabled());
        await page.close();
      }
      {
        // a row's "Adding…" in flight is left alone: the outage starts while the add is being sent
        const { page } = await lib('?sun=up&arr=1');
        const p = panel(page);
        await search(page, '*');
        await add(page, 'Garden Gnome Detectives');
        check('Add off: an add that was sent before the outage still lands ("Added ✓")', await until(async () => /Added/.test(await row(page, 'Garden Gnome Detectives').textContent())));
        await page.close();
      }
    }
  }
}
