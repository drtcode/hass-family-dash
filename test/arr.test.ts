import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipTags, defaultTier, preselected, tagsToSend, tiersFor, folderFor, namedTags, personKey, ArrError, isDown, listOf, nextHealth, arrMessage as msgOf, addData, arrCanAdd, foundVMs, kidsMayAdd, LIMITS, profileFor, qualityOf, ratingLevel, rootOk, ARR, ARR_INSECURE, arrCall, arrCmdName, arrMessage, arrSetup, arrStatus, arrTabs, arrUrl, chipOf, movieVMs, posterOf, queueVMs, records, seasonsVM, seriesVMs, sortShows, timeLeft, type ShowVM, fold, sortKey, bucket, filterShows, letters, addDefaults, addNeedsPin } from '../src/arr.ts';
import { readFileSync } from 'node:fs';

const hass = (reply: unknown, calls: unknown[] = [], services: Record<string, unknown> = {}) => ({
  services: { rest_command: services }, states: {}, config: { time_zone: 'Etc/GMT', unit_system: { temperature: '°C' } },
  async callService(...a: unknown[]) { calls.push(a); return reply; }, callApi: async () => null, callWS: async () => null,
}) as any;

test('setup: installed + a valid address = a tab; admins also see an installed one with no address', () => {
  const h = hass(null, [], { [ARR.series]: {}, [ARR.movies]: {} });
  assert.deepEqual(arrSetup(hass(null, [], {})), { sonarr: 'missing', radarr: 'missing' });
  assert.deepEqual(arrSetup(h), { sonarr: 'noaddress', radarr: 'noaddress' });
  assert.deepEqual(arrTabs(h), { tv: false, mv: false });
  assert.deepEqual(arrTabs(h, true), { tv: true, mv: true });
  h.states['input_text.family_dash_sonarr_url'] = { state: 'http://nas.local:8989/' };
  h.states['input_text.family_dash_radarr_url'] = { state: 'ftp://nas' };
  assert.deepEqual(arrSetup(h), { sonarr: 'ready', radarr: 'noaddress' });
  assert.deepEqual(arrTabs(h), { tv: true, mv: false });
});

test('addresses: http(s)://host[:port][/path] only, trailing slash dropped', () => {
  assert.equal(arrUrl(' http://nas.local:8989/ '), 'http://nas.local:8989');
  assert.equal(arrUrl('https://media.example/sonarr'), 'https://media.example/sonarr');
  assert.equal(arrUrl('http://10.0.0.5:7878'), 'http://10.0.0.5:7878');
  for (const bad of ['', 'nas:8989', 'ftp://nas', 'javascript:alert(1)', 'http://user@nas', 'http://nas/../x', 'http://nas:8989?x=1', 'http://nas/#a', 'http://nas:123456', 'http://n as']) assert.equal(arrUrl(bad), null, bad);
});

test('Test: Connected with the version, Key wrong, Can’t reach', async () => {
  assert.equal(await arrStatus(hass({ response: { status: 200, content: { version: '4.0.11.2680' } } }), 'sonarr'), 'Connected ✓ (v4.0)');
  assert.equal(await arrStatus(hass({ response: { status: 401, content: '' } }), 'radarr'), 'Key wrong (401)');
  assert.equal(await arrStatus(hass({ response: { status: 502 } }), 'radarr'), 'Can’t reach');
  const bad = hass(null); bad.callService = async () => { throw new Error('Client error: Cannot connect to host nas:9898 ssl:True [SSLCertVerificationError: certificate verify failed]'); };
  assert.equal(await arrStatus(bad, 'sonarr'), 'Certificate not trusted');
});

test('self-signed switch: the _insecure twin only while that app\'s switch is on and the package has it', async () => {
  const twins = { [ARR.series]: {}, [`${ARR.series}_insecure`]: {}, [ARR.movies]: {}, [`${ARR.movies}_insecure`]: {} };
  const calls: unknown[][] = [];
  const h = hass({ response: { status: 200, content: [] } }, calls, twins);
  assert.equal(arrCmdName(h, ARR.series), ARR.series);
  h.states[ARR_INSECURE.sonarr] = { state: 'on' };
  assert.equal(arrCmdName(h, ARR.series), `${ARR.series}_insecure`);
  assert.equal(arrCmdName(h, ARR.movies), ARR.movies); // per app
  await arrCall(h, ARR.series);
  assert.equal(calls[0][1], `${ARR.series}_insecure`);
  assert.equal(arrCmdName(hass(null, [], { [ARR.series]: {} }), ARR.series), ARR.series); // older package: no twin
  const old = hass(null, [], { [ARR.series]: {} }); old.states[ARR_INSECURE.sonarr] = { state: 'on' };
  assert.equal(arrCmdName(old, ARR.series), ARR.series);
});

test('calls: a rest_command with return_response; ids must be whole numbers above 0 (never sent otherwise)', async () => {
  const calls: unknown[][] = [];
  const h = hass({ response: { status: 200, content: [1, 2] } }, calls);
  assert.deepEqual(await arrCall(h, ARR.series), [1, 2]);
  assert.deepEqual(calls[0], ['rest_command', ARR.series, {}, undefined, false, true]);
  for (const bad of [0, -3, 1.5, '7', NaN]) await assert.rejects(arrCall(h, ARR.episodes, { series_id: bad }));
  for (const bad of [[], [0], [3, -1], ['4'], 'x']) await assert.rejects(arrCall(h, ARR.episodeSearch, { episode_ids: bad }));
  await assert.rejects(arrCall(h, ARR.movieSearch, { movie_id: 0 }));
  assert.equal(calls.length, 1);
  await arrCall(h, ARR.episodeSearch, { episode_ids: [5, 6] });
  assert.equal(calls.length, 2);
});

test('errors: 401 says the key is wrong; other failures say unreachable', async () => {
  await assert.rejects(arrCall(hass({ response: { status: 401, content: '' } }), ARR.series), (e) => arrMessage('sonarr', e) === 'Sonarr key is wrong (see DEPLOY)');
  await assert.rejects(arrCall(hass({ response: { status: 500 } }), ARR.movies), (e) => /Radarr|answered/.test(arrMessage('radarr', e)));
  assert.equal(arrMessage('radarr', new Error('Client error 401 Unauthorized')), 'Radarr key is wrong (see DEPLOY)');
  assert.equal(arrMessage('radarr', new TypeError('Failed to fetch')), 'Couldn’t reach Radarr');
});

test('the relay YAML: fixed paths, paging, constant payloads, int ids, keys only from secrets, no delete', () => {
  const y0 = readFileSync('deploy/family_dash_arr.yaml', 'utf8');
  const s = y0.split('\n').filter((l, i, a) => !/radarr/.test(l) || /^#/.test(l)).join('\n');
  const r = y0;
  for (const y of [y0]) {
    assert.ok(!/delete/i.test(y.replace(/^#.*$/gm, '')));
    assert.ok(!/api[_-]?key\s*[:=]\s*[^!\s]/i.test(y.replace(/^#.*$/gm, '').replace(/X-Api-Key: !secret \w+/g, '')));
    // every value in a body is cast: a whole number, or JSON (a quoted string, true/false, or an int list)
    for (const m of y.matchAll(/payload: '(.*)'/g)) for (const [, expr] of m[1].matchAll(/\{\{(.*?)\}\}/g)) assert.match(expr, /\|\s*(int\(0\)|to_json)\s*$/, expr);
    for (const m of y.matchAll(/payload: '(.*)'/g)) for (const [, expr] of m[1].matchAll(/\{\{(.*?)\}\}/g)) if (/to_json/.test(expr) && !/map\("int"\)/.test(expr)) assert.match(expr, /^\s*\(?(\((title|root) \| string\)\[:\d+\]|\(?"|\(monitor)/, expr);
  }
  assert.match(s, /queue\?pageSize=500&includeSeries=true&includeEpisode=true/);
  assert.match(s, /wanted\/missing\?pageSize=500&includeSeries=true/);
  assert.match(r, /queue\?pageSize=500&includeMovie=true/);
  assert.match(s, /seriesId=\{\{ series_id \| int\(0\) \}\}/);
  for (const c of Object.values(ARR)) assert.ok(y0.includes(`  ${c}:`), c);
  // every URL is built from the validated helper, never a free-form value
  for (const m of y0.matchAll(/url: "(.*)"/g)) assert.match(m[1], /^\{% set u = states\('input_text\.family_dash_(sonarr|radarr)_url'\)[^%]*%\}\{\{ u if u is match\('[^']+'\) else 'invalid:' \}\}\/api\/v3\//, m[1]);
  assert.doesNotMatch(y0, /initial:/); // the address and the switches are kept across restarts
  // every call has an _insecure twin, identical but for verify_ssl: false; the plain ones verify
  const blocks = Object.fromEntries([...y0.matchAll(/^  (family_dash_\w+):\n((?:    .*\n?)*)/gm)].map((m) => [m[1], m[2].trimEnd()]));
  for (const c of Object.values(ARR)) {
    assert.doesNotMatch(blocks[c], /verify_ssl/, c);
    assert.equal(blocks[`${c}_insecure`], `${blocks[c]}\n    verify_ssl: false`, c);
  }
  for (const b of Object.values(ARR_INSECURE)) assert.ok(y0.includes(`  ${b.split('.')[1]}:`), b);
});

test('posters: https only, TMDB originals shrunk; placeholder otherwise', () => {
  assert.equal(posterOf([{ coverType: 'poster', remoteUrl: 'https://image.tmdb.org/t/p/original/a.jpg' }]), 'https://image.tmdb.org/t/p/w342/a.jpg');
  assert.equal(posterOf([{ coverType: 'banner', remoteUrl: 'https://x/b.jpg' }]), '');
  assert.equal(posterOf([{ coverType: 'poster', remoteUrl: 'http://x/a.jpg' }]), '');
  assert.equal(posterOf(undefined), '');
});

test('status: missing from wanted, downloading from the queue, not out yet; sorted downloading > missing > rest', () => {
  const series = [
    { id: 1, title: 'Alpha', status: 'continuing', statistics: { seasonCount: 2, episodeCount: 12 } },
    { id: 2, title: 'Beta', status: 'ended', statistics: { seasonCount: 1, episodeCount: 6 } },
    { id: 3, title: 'Gamma', status: 'upcoming', statistics: { seasonCount: 1, episodeCount: 0 } },
    { id: 4, title: 'Delta', status: 'continuing', statistics: { seasonCount: 1, episodeCount: 6 } },
  ];
  const vms = seriesVMs(series, [{ id: 9, seriesId: 1 }, { id: 10, seriesId: 1 }, { id: 11, seriesId: 4 }], records({ records: [{ id: 1, seriesId: 2 }] }), 'Etc/GMT');
  const by = (t: string) => vms.find((v) => v.title === t)!;
  assert.equal(chipOf(by('Alpha'), false).label, '2 missing');
  assert.equal(chipOf(by('Alpha'), true).label, 'Searching…');
  assert.equal(chipOf(by('Beta'), false).label, 'Downloading');
  assert.equal(chipOf(by('Gamma'), false).label, 'Not out yet');
  assert.equal(by('Beta').sub, 'Season 1 · ended');
  assert.deepEqual(sortShows(vms).map((v) => v.title), ['Beta', 'Alpha', 'Delta', 'Gamma']);
  assert.deepEqual(sortShows(vms, true).map((v) => v.title), ['Alpha', 'Delta']);
  const mv = movieVMs([
    { id: 1, title: 'Here', hasFile: true, isAvailable: true, monitored: true, year: 2024, runtime: 101 },
    { id: 2, title: 'Gone', hasFile: false, isAvailable: true, monitored: true },
    { id: 3, title: 'Soon', hasFile: false, isAvailable: false, monitored: true, status: 'inCinemas', year: 2027 },
    { id: 4, title: 'Unwatched', hasFile: false, isAvailable: true, monitored: false },
  ], []);
  assert.deepEqual(mv.map((m) => chipOf(m, false).label), ['All here', 'Missing', 'Not out yet', 'All here']);
  assert.equal(mv[0].sub, '2024 · 1 h 41');
  assert.equal(mv[2].sub, '2027 · in cinemas');
});

test('queue: progress, time left, waiting, adding', () => {
  assert.equal(timeLeft('00:12:34'), '13 min');
  assert.equal(timeLeft('01:05:00'), '1 h 5 min');
  assert.equal(timeLeft('1.02:00:00'), '26 h');
  assert.equal(timeLeft(undefined), '');
  const q = queueVMs([
    { id: 1, status: 'downloading', size: 100, sizeleft: 36, timeleft: '00:12:00', series: { title: 'A' }, episode: { seasonNumber: 4, episodeNumber: 9, title: 'Dig' } },
    { id: 2, status: 'queued', size: 100, sizeleft: 100, series: { title: 'B' } },
    { id: 3, status: 'completed', trackedDownloadState: 'importPending', size: 100, sizeleft: 0, series: { title: 'C' } },
  ], [{ id: 4, status: 'downloading', size: 100, sizeleft: 50, timeleft: '00:38:00', movie: { title: 'M' } }]);
  assert.deepEqual(q.map((x) => [x.title, x.what, x.pct, x.left]), [
    ['C', '', 100, 'Adding…'], ['A', 'S4 E9 · Dig', 64, '12 min'], ['M', 'Movie', 50, '38 min'], ['B', '', 0, 'Waiting']]);
});

test('seasons: have/total, aired only counts as missing, next episode', () => {
  const now = new Date('2026-12-17T12:00:00Z');
  const ep = (id: number, s: number, e: number, air: string, hasFile: boolean) => ({ id, seriesId: 1, seasonNumber: s, episodeNumber: e, airDateUtc: air, hasFile, monitored: true, title: `E${e}` });
  const v = seasonsVM([
    ep(1, 0, 1, '2020-01-01T00:00:00Z', false), // specials are left out
    ep(2, 1, 1, '2026-01-01T00:00:00Z', true), ep(3, 1, 2, '2026-01-08T00:00:00Z', true),
    ep(4, 2, 1, '2026-12-01T00:00:00Z', true), ep(5, 2, 2, '2026-12-08T00:00:00Z', false), ep(6, 2, 3, '2026-12-24T00:00:00Z', false),
  ], now, 'Etc/GMT');
  assert.deepEqual(v.seasons.map((s) => [s.name, s.have, s.missing.map((m) => m.ep)]), [['Season 2', '1 of 2 aired', ['E2']], ['Season 1', '2 of 2', []]]);
  assert.deepEqual(v.missingIds, [5]);
  assert.equal(v.next, 'Dec 24 · S2 E3');
});

test('a show with nothing typed stays typed', () => {
  const s: ShowVM = { kind: 'tv', id: 1, title: 'x', sub: '', poster: '', mono: 'X', missing: 0, downloading: false, soon: false };
  assert.equal(chipOf(s, true).label, 'All here');
});

test('ratings: US film and TV on one ladder; unrated (or unknown) only when allowed; Nothing blocks all', () => {
  assert.equal(ratingLevel('TV-Y'), 1); assert.equal(ratingLevel('g'), 1); assert.equal(ratingLevel('TV-Y7'), 2);
  assert.equal(ratingLevel('PG'), 2); assert.equal(ratingLevel(' PG-13 '), 3); assert.equal(ratingLevel('TV-14'), 3);
  assert.equal(ratingLevel('R'), 4); assert.equal(ratingLevel('TV-MA'), 4);
  for (const nr of ['', 'NR', 'Not Rated', '14A', undefined, null]) assert.equal(ratingLevel(nr), null, String(nr));
  const k = { limit: 2, find: true, unrated: false };
  assert.ok(kidsMayAdd('PG', k)); assert.ok(kidsMayAdd('TV-G', k));
  assert.ok(!kidsMayAdd('PG-13', k)); assert.ok(!kidsMayAdd('TV-14', k)); assert.ok(!kidsMayAdd('', k));
  assert.ok(kidsMayAdd('', { ...k, unrated: true }));
  assert.ok(!kidsMayAdd('G', { ...k, limit: 0 })); assert.ok(!kidsMayAdd('', { limit: 0, find: true, unrated: true }));
  assert.ok(kidsMayAdd('R', { ...k, limit: 4 })); assert.ok(!kidsMayAdd('', { ...k, limit: 4 }));
  assert.equal(LIMITS.length, 5);
});

test('search results: external id, rating, in-library, posters (https only); junk dropped', () => {
  const v = foundVMs('tv', [
    { tvdbId: 9, title: 'A Show', year: 2024, certification: 'TV-PG', network: 'Net', images: [{ coverType: 'poster', remoteUrl: 'https://x/p.jpg' }] },
    { id: 3, tvdbId: 10, title: 'Owned', remotePoster: 'https://image.tmdb.org/t/p/original/z.jpg' },
    { tvdbId: 0, title: 'No id' }, { tvdbId: 11, title: '' },
  ]);
  assert.equal(v.length, 2);
  assert.deepEqual([v[0].ext, v[0].cert, v[0].inLib, v[0].sub, v[0].poster], [9, 'TV-PG', 0, 'Net', 'https://x/p.jpg']);
  assert.deepEqual([v[1].inLib, v[1].poster], [3, 'https://image.tmdb.org/t/p/w342/z.jpg']);
  assert.equal(foundVMs('mv', [{ tmdbId: 5, title: 'M', images: [{ coverType: 'poster', remoteUrl: 'http://x' }] }])[0].poster, '');
});

test('add: a fixed body from checked values; never sent with a bad id, profile or folder', async () => {
  const [f] = foundVMs('tv', [{ tvdbId: 9, title: 'A Show' }]);
  assert.deepEqual(addData('tv', f, { profile: 4, root: '/data/tv', monitor: 'future' }), { tvdb_id: 9, title: 'A Show', profile_id: 4, root: '/data/tv', monitor: 'future' });
  assert.equal(addData('tv', f, { profile: 4, root: '/tv', monitor: 'bogus' as never }).monitor, 'firstSeason');
  const [m] = foundVMs('mv', [{ tmdbId: 7, title: 'A Film' }]);
  assert.deepEqual(addData('mv', m, { profile: 1, root: 'D:\\Movies', when: 'now' }), { tmdb_id: 7, title: 'A Film', profile_id: 1, root: 'D:\\Movies', when: 'now' });
  assert.equal(addData('mv', m, { profile: 1, root: '/m' }).when, 'released');
  assert.throws(() => addData('tv', f, { profile: undefined, root: '/tv' }), /quality profile/);
  assert.throws(() => addData('tv', f, { profile: 4, root: 'tv' }), /library folder/);
  assert.throws(() => addData('tv', f, { profile: 4, root: '/tv\n' }), /library folder/);
  assert.throws(() => addData('tv', { ...f, ext: 0 }, { profile: 4, root: '/tv' }), /bad id/);
  assert.ok(!rootOk(undefined) && rootOk('\\\\nas\\tv') && rootOk('/'));
  // the call itself rejects bad ids and empty searches before HA sees them
  const calls: unknown[] = [];
  const h = hass({ response: { status: 201, content: { id: 1 } } }, calls);
  await assert.rejects(arrCall(h, ARR.sAdd, { tvdb_id: -1, profile_id: 4 }), /bad id/);
  await assert.rejects(arrCall(h, ARR.sAdd, { tvdb_id: 1, profile_id: 0 }), /bad id/);
  await assert.rejects(arrCall(h, ARR.sLookup, { term: '   ' }), /bad search/);
  await assert.rejects(arrCall(h, ARR.sLookup, { term: 'x'.repeat(101) }), /bad search/);
  assert.equal(calls.length, 0);
});

test('quality: HD / 4K by the profiles picked in Settings; HD falls back to the first profile', () => {
  const cfg = { hd: 4, uhd: 7 };
  assert.equal(profileFor('hd', cfg, []), 4); assert.equal(profileFor('4k', cfg, []), 7);
  assert.equal(profileFor('hd', undefined, [{ id: 2, name: 'Any' }]), 2); assert.equal(profileFor('4k', {}, [{ id: 2, name: 'Any' }]), undefined);
  assert.equal(qualityOf(7, cfg), '4k'); assert.equal(qualityOf(4, cfg), 'hd'); assert.equal(qualityOf(6, cfg), null); assert.equal(qualityOf(undefined, cfg), null);
});

test('add needs the v0.19 commands (an older package: run the installer again)', () => {
  const all = Object.fromEntries(Object.values(ARR).map((c) => [c, {}]));
  assert.ok(arrCanAdd(hass(null, [], all), 'sonarr'));
  const { [ARR.mAdd]: _, ...noAdd } = all;
  assert.ok(!arrCanAdd(hass(null, [], noAdd), 'radarr'));
  assert.ok(arrCanAdd(hass(null, [], noAdd), 'sonarr'));
});

test('outages: a non-list answer is an error; down after two misses in a row; one good answer clears it', () => {
  assert.deepEqual(listOf([1]), [1]); assert.deepEqual(listOf({ records: [2] }), [2]);
  assert.equal(listOf('<html>login</html>'), null); assert.equal(listOf({ message: 'x' }), null); assert.equal(listOf(null), null);
  const a = nextHealth(undefined, 'Couldn’t reach Sonarr', 1000);
  assert.ok(!isDown(a));
  const b = nextHealth(a, 'Couldn’t reach Sonarr', 2000);
  assert.ok(isDown(b)); assert.equal(b.since, 1000);
  const c = nextHealth(b, '', 3000);
  assert.ok(!isDown(c)); assert.equal(c.okAt, 3000);
  assert.equal(nextHealth(c, 'x', 4000).okAt, 3000);
  assert.equal(msgOf('sonarr', new ArrError('answered 503')), 'Sonarr isn’t answering (error 503)');
  assert.match(msgOf('radarr', new ArrError('unexpected')), /Radarr sent an answer/);
});

test('person → folder: theirs, else Everyone’s, else the first; only folders the app listed', () => {
  const roots = [{ path: '/tv' }, { path: '/tv-kids' }, { path: '/gone', accessible: false }];
  const cfg = { root: '/tv-kids', folders: { 'person.alex': '/tv', 'person.kim': '/gone', 'name:sam': '/old-path' } };
  assert.equal(folderFor(cfg, 'person.alex', roots), '/tv');
  assert.equal(folderFor(cfg, 'person.lee', roots), '/tv-kids'); // no mapping → Everyone's
  assert.equal(folderFor(cfg, 'person.kim', roots), '/tv-kids'); // not accessible → Everyone's
  assert.equal(folderFor(cfg, 'name:sam', roots), '/tv-kids'); // not in the app's list → Everyone's
  assert.equal(folderFor({}, '', roots), '/tv');
  assert.equal(folderFor({ root: '/nope' }, '', roots), '/tv');
  assert.equal(folderFor(cfg, '', undefined), undefined); // nothing listed yet: never a guess
  assert.equal(personKey({ entity: 'person.robin', name: 'Robin' }), 'person.robin');
  assert.equal(personKey({ name: 'Kim  Jr.' }), 'name:kim-jr');
});

test('tags: only named ones that the app still has; the add body carries their ids', () => {
  const tags = [{ id: 1, label: 'autostart' }, { id: 2, label: 'kids' }, { id: 5, label: 'x' }];
  assert.deepEqual(namedTags({ tags: { '1': { name: 'Auto Download', mode: 'optional' }, '2': { name: ' ', mode: 'always' }, '9': { name: 'Gone', mode: 'always' } } }, tags), [{ id: 1, name: 'Auto Download', mode: 'optional' }]);
  assert.deepEqual(namedTags(undefined, tags), []);
  const [f] = foundVMs('tv', [{ tvdbId: 9, title: 'A' }]);
  assert.deepEqual(addData('tv', f, { profile: 4, root: '/tv', tags: [1, 1, 5, -2, 1.5] }).tags, [1, 5]);
  assert.equal('tags' in addData('tv', f, { profile: 4, root: '/tv', tags: [] }), false);
});

test('tag modes: Optional starts off, Pre-selected starts on, Always has no chip and is always sent; ids only from the app’s list', () => {
  const tags = [{ id: 1, label: 'a' }, { id: 2, label: 'b' }, { id: 3, label: 'c' }, { id: 4, label: 'd' }];
  const cfg = { tags: { '1': { name: 'Opt', mode: 'optional' as const }, '2': { name: 'Pre', mode: 'preselect' as const }, '3': { name: 'Alw', mode: 'always' as const }, '9': { name: 'Deleted', mode: 'always' as const } } };
  const named = namedTags(cfg, tags);
  assert.deepEqual(chipTags(named).map((t) => t.id), [1, 2]);
  assert.deepEqual(preselected(named), [2]);
  assert.deepEqual(tagsToSend(named, preselected(named)), [3, 2]);
  assert.deepEqual(tagsToSend(named, []), [3], 'Pre-selected can be unticked; Always stays');
  assert.deepEqual(tagsToSend(named, [1, 2, 1, 3, 9, 4]), [3, 1, 2], 'once each; never an unnamed or deleted tag');
  // No list (older package, or not loaded): nothing sent for any tag, the add goes ahead.
  assert.deepEqual(tagsToSend(namedTags(cfg, undefined), [1, 2]), []);
  assert.deepEqual(tagsToSend(namedTags({ tags: { '9': { name: 'Deleted', mode: 'always' } } }, tags), []), []);
});

test('quality tiers: SD | HD | 4K, HD always (first profile), SD/4K only when mapped; the default falls back per app', () => {
  assert.deepEqual(tiersFor(undefined), ['hd']);
  assert.deepEqual(tiersFor({ uhd: 7 }), ['hd', '4k']);
  assert.deepEqual(tiersFor({ sd: 8, hd: 4, uhd: 7 }), ['sd', 'hd', '4k']);
  assert.equal(defaultTier('4k', { uhd: 7 }), '4k');
  assert.equal(defaultTier('4k', { sd: 8 }), 'hd', 'Sonarr without 4K → HD');
  assert.equal(defaultTier('sd', {}), 'hd');
  assert.equal(defaultTier(undefined, { sd: 8 }), 'hd');
  assert.equal(profileFor('sd', { sd: 8 }, []), 8); assert.equal(profileFor('sd', {}, [{ id: 2, name: 'Any' }]), undefined);
  // A profile in two tiers: the house default, then HD > SD > 4K.
  const shared = { sd: 4, hd: 4, uhd: 7 };
  assert.equal(qualityOf(4, shared), 'hd'); assert.equal(qualityOf(4, shared, 'sd'), 'sd'); assert.equal(qualityOf(4, shared, '4k'), 'hd');
  assert.equal(qualityOf(8, { sd: 8, hd: 4 }), 'sd'); assert.equal(qualityOf(9, shared), null);
});

// ---------- v0.21: search and A–Z ----------
const vmOf = (title: string, sortTitle?: string, missing = 0): ShowVM => movieVMs([{ id: 1, title, sortTitle, monitored: !!missing, hasFile: !missing, isAvailable: true }], [])[0];

test('A–Z: sortKey drops a leading article and accents; bucket files digits under #', () => {
  assert.equal(fold('  Émile’s  GARDEN! '), 'emile s garden');
  assert.equal(fold('Straße · Œuvre Ærø Łódź Đak'), 'strasse oeuvre aero lodz dak');
  assert.equal(sortKey('The Quiet Valley'), 'quiet valley');
  assert.equal(sortKey('A Long Way'), 'long way');
  assert.equal(sortKey('An Owl'), 'owl');
  assert.equal(sortKey('The'), 'the');
  assert.equal(sortKey('Theory Club'), 'theory club');
  assert.equal(sortKey('Émile'), 'emile');
  assert.equal(vmOf('The Quiet Valley', 'quietvalley').key, 'quiet valley', 'Radarr-style sortTitle is not the order');
  assert.equal(bucket(sortKey('9 Lives')), '#');
  assert.equal(bucket(sortKey('Élan')), 'e');
  assert.equal(bucket(''), '#');
});

test('search: accents, case, every word, the sortTitle haystack; empty keeps all', () => {
  const list = [vmOf('Émile’s Garden'), vmOf('The Quiet Valley'), vmOf('Quiet Harbor', 'harborquiet'), vmOf('Sea of Lanterns', 'lanternssea')];
  const t = (q: string) => filterShows(list, q).map((v) => v.title);
  assert.deepEqual(t('emile'), ['Émile’s Garden']);
  assert.deepEqual(t('QUIET'), ['The Quiet Valley', 'Quiet Harbor']);
  assert.deepEqual(t('quiet valley'), ['The Quiet Valley']);
  assert.deepEqual(t('valley quiet'), ['The Quiet Valley']);
  assert.deepEqual(t('lanternssea'), ['Sea of Lanterns']);
  assert.deepEqual(t('nothing'), []);
  assert.equal(filterShows(list, '  ').length, 4);
});

test('sort A–Z: # first, then by key (numeric, accents ignored); letters present', () => {
  const list = [vmOf('Zebra Days'), vmOf('The Apple Tree'), vmOf('10 Things'), vmOf('9 Lives'), vmOf('Émile'), vmOf('Echo', undefined, 1), vmOf('An Owl')];
  assert.deepEqual(sortShows(list, false, 'az').map((v) => v.title), ['9 Lives', '10 Things', 'The Apple Tree', 'Echo', 'Émile', 'An Owl', 'Zebra Days']);
  assert.deepEqual(sortShows(list, true, 'az').map((v) => v.title), ['Echo']);
  assert.deepEqual(sortShows(list).map((v) => v.title)[0], 'Echo', 'To do first is unchanged');
  assert.deepEqual(letters(list), ['#', 'a', 'e', 'o', 'z']);
});

// ---------- v0.21: Add's popover ----------
test('addDefaults: the house values when nothing is remembered; remembered ones win while still valid', () => {
  const cfg = { sd: 8, hd: 4, uhd: 7, tags: { '1': { name: 'Auto', mode: 'optional' as const }, '2': { name: 'Kids', mode: 'preselect' as const }, '5': { name: 'Up', mode: 'always' as const } } };
  const named = namedTags(cfg, [{ id: 1, label: 'a' }, { id: 2, label: 'k' }, { id: 5, label: 'u' }]);
  const keys = ['person.alex', 'person.kim'];
  const house = { person: 'person.kim', quality: 'hd' as const };
  assert.deepEqual(addDefaults(cfg, named, house, keys), { person: 'person.kim', quality: 'hd', tags: [2], monitor: 'firstSeason', when: 'released' });
  assert.deepEqual(addDefaults(cfg, named, { person: 'person.gone' }, keys).person, '', 'a default person no longer on the list → Family');
  const m = { person: 'person.alex', quality: '4k' as const, tags: [1], monitor: 'all' as const, when: 'now' as const };
  assert.deepEqual(addDefaults(cfg, named, house, keys, m), { person: 'person.alex', quality: '4k', tags: [1], monitor: 'all', when: 'now' });
  assert.equal(addDefaults(cfg, named, house, keys, { person: '' }).person, '', 'Family remembered');
  assert.equal(addDefaults(cfg, named, house, keys, { person: null }).person, 'person.kim', 'nothing remembered');
  assert.equal(addDefaults(cfg, named, house, keys, { person: 'person.gone' }).person, 'person.kim');
  assert.equal(addDefaults({ hd: 4 }, named, house, keys, { quality: '4k' }).quality, 'hd', '4K no longer offered');
  assert.deepEqual(addDefaults(cfg, named, house, keys, { tags: [1, 5, 9] }).tags, [1], 'only chips still named (Always and gone ones dropped)');
  assert.deepEqual(addDefaults(cfg, named, house, keys, { tags: [] }).tags, [], 'all unticked stays unticked');
  assert.equal(addDefaults({ sd: 8, hd: 4 }, [], { quality: 'sd' }, keys).quality, 'sd');
});

test('addNeedsPin: kid-safe and (over the limit or not the default tier); never for grown-ups', () => {
  const kids = { limit: 2, find: true, unrated: false };
  assert.equal(addNeedsPin({ kidSafe: true, cert: 'TV-Y', kids, quality: '4k', dflt: 'hd' }), true, 'a remembered non-default tier');
  assert.equal(addNeedsPin({ kidSafe: true, cert: 'TV-Y', kids, quality: 'hd', dflt: 'hd' }), false);
  assert.equal(addNeedsPin({ kidSafe: true, cert: 'TV-14', kids, quality: 'hd', dflt: 'hd' }), true);
  assert.equal(addNeedsPin({ kidSafe: true, cert: '', kids, quality: 'hd', dflt: 'hd' }), true, 'unrated');
  assert.equal(addNeedsPin({ kidSafe: false, cert: 'TV-MA', kids, quality: '4k', dflt: 'hd' }), false);
});
