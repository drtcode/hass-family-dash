import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chipTags, defaultTier, preselected, tagsToSend, tiersFor, folderFor, namedTags, personKey, ArrError, isDown, listOf, nextHealth, arrMessage as msgOf, addData, arrCanAdd, foundVMs, kidsMayAdd, LIMITS, profileFor, qualityOf, ratingLevel, rootOk, ARR, ARR_INSECURE, SELF_SIGNED, arrCall, arrCmdName, arrMessage, arrSetup, arrStatus, arrTabs, arrUrl, chipOf, movieVMs, posterOf, queueVMs, queueState, queueSummary, records, seasonsVM, seriesVMs, sortShows, timeLeft, notWatchedGap, offGaps, bestState, queueWord, queueStates, type QueueState, type OffGaps, type ShowVM, type Series, fold, sortKey, bucket, filterShows, letters, addDefaults, addNeedsPin, airMeta, movieMeta, ownerOf, itemTags, arrCanWatch, chunks, addOff, addOffNote, replaceData, sameDownload, staleWords, arrCanReplace, REPLACE_CMD, readLibView, LIB_KEY, LIB_DEFAULT, startPerson } from '../src/arr.ts';
import { DELETE_TAG, DEL_CMDS, UNDO_CMD, arrCanUndo, changedSince, markedVMs, undoOffNote, hiddenMatches, unwatchedGap, downloadsOf, arrCanDelete, deleteTagId, deletedIds, hideDeleted, isDeleteTag, newDeleteTag, visibleFound } from '../src/arr.ts';
import { readFileSync } from 'node:fs';

const hass = (reply: unknown, calls: unknown[] = [], services: Record<string, unknown> = {}) => ({
  services: { rest_command: services }, states: {}, config: { time_zone: 'Etc/GMT', unit_system: { temperature: '°C' } },
  async callService(...a: unknown[]) { calls.push(a); return reply; }, callApi: async () => null, callWS: async () => null,
}) as any;

/** An app's address entry, ticked or not. */
const entry = (url: string, ticked = false) => ({ state: 'unknown', attributes: { unit_of_measurement: url, ...(ticked ? { pattern: SELF_SIGNED } : {}) } });

test('setup: installed + a valid address = a tab; admins also see an installed one with no address', () => {
  const h = hass(null, [], { [ARR.series]: {}, [ARR.movies]: {} });
  assert.deepEqual(arrSetup(hass(null, [], {})), { sonarr: 'missing', radarr: 'missing' });
  assert.deepEqual(arrSetup(h), { sonarr: 'noaddress', radarr: 'noaddress' });
  assert.deepEqual(arrTabs(h), { tv: false, mv: false });
  assert.deepEqual(arrTabs(h, true), { tv: true, mv: true });
  h.states['input_text.family_dash_sonarr_address'] = entry('http://nas.local:8989/');
  h.states['input_text.family_dash_radarr_address'] = entry('ftp://nas');
  assert.deepEqual(arrSetup(h), { sonarr: 'ready', radarr: 'noaddress' });
  assert.deepEqual(arrTabs(h), { tv: true, mv: false });
});

test('addresses: http(s)://host[:port][/path] only, trailing slash dropped', () => {
  assert.equal(arrUrl(' http://nas.local:8989/ '), 'http://nas.local:8989');
  assert.equal(arrUrl('https://media.example/sonarr'), 'https://media.example/sonarr');
  assert.equal(arrUrl('http://192.0.2.5:7878'), 'http://192.0.2.5:7878');
  for (const bad of ['', 'nas:8989', 'ftp://nas', 'javascript:alert(1)', 'http://user@nas', 'http://nas/../x', 'http://nas:8989?x=1', 'http://nas/#a', 'http://nas:123456', 'http://n as']) assert.equal(arrUrl(bad), null, bad);
});

test('Test: Connected with the version, Key wrong, Can’t reach', async () => {
  assert.equal(await arrStatus(hass({ response: { status: 200, content: { version: '4.0.11.2680' } } }), 'sonarr'), 'Connected ✓ (v4.0)');
  assert.equal(await arrStatus(hass({ response: { status: 401, content: '' } }), 'radarr'), 'Key wrong (401)');
  assert.equal(await arrStatus(hass({ response: { status: 502 } }), 'radarr'), 'Can’t reach');
  const bad = hass(null); bad.callService = async () => { throw new Error('Client error: Cannot connect to host nas:9898 ssl:True [SSLCertVerificationError: certificate verify failed]'); };
  assert.equal(await arrStatus(bad, 'sonarr'), 'Certificate not trusted');
});

const TWINS = Object.fromEntries([ARR.series, ARR.movies, ARR.sStatus, ARR.mStatus].flatMap((c) => [[c, {}], [`${c}_insecure`, {}]]));

test('self-signed, a new package: the twin only once the admin\'s tick is on the entry', async () => {
  const calls: unknown[][] = [];
  const h = hass({ response: { status: 200, content: [] } }, calls, TWINS);
  h.states['input_text.family_dash_sonarr_address'] = entry('https://nas.local:8989');
  h.states['input_text.family_dash_radarr_address'] = entry('https://nas.local:7878');
  assert.equal(arrCmdName(h, ARR.series), ARR.series); // not ticked
  h.states['input_text.family_dash_sonarr_address'] = entry('https://nas.local:8989', true);
  assert.equal(arrCmdName(h, ARR.series), `${ARR.series}_insecure`);
  assert.equal(arrCmdName(h, ARR.movies), ARR.movies); // per app
  await arrCall(h, ARR.series);
  assert.equal(calls[0][1], `${ARR.series}_insecure`);
  // after the restart Home Assistant keeps a removed helper as unavailable: still a new package
  h.states[ARR_INSECURE.sonarr] = { state: 'unavailable' };
  h.states[ARR_INSECURE.radarr] = { state: 'unavailable' };
  assert.equal(arrCmdName(h, ARR.series), `${ARR.series}_insecure`);
  assert.equal(arrCmdName(h, ARR.movies), ARR.movies);
  const bare = hass(null, [], { [ARR.series]: {} }); bare.states['input_text.family_dash_sonarr_address'] = entry('https://nas', true);
  assert.equal(arrCmdName(bare, ARR.series), ARR.series); // a package without twins
});

test('self-signed, an old package: the calls follow the old switch, not the tick', () => {
  const h = hass(null, [], TWINS);
  h.states['input_text.family_dash_sonarr_address'] = entry('https://nas.local:8989', true);
  h.states[ARR_INSECURE.sonarr] = { state: 'off' };
  assert.equal(arrCmdName(h, ARR.series), ARR.series);
  h.states[ARR_INSECURE.sonarr] = { state: 'on' };
  h.states['input_text.family_dash_sonarr_address'] = entry('https://nas.local:8989');
  assert.equal(arrCmdName(h, ARR.series), `${ARR.series}_insecure`);
  const bare = hass(null, [], { [ARR.series]: {} }); bare.states[ARR_INSECURE.sonarr] = { state: 'on' };
  assert.equal(arrCmdName(bare, ARR.series), ARR.series);
});

test('Test, when the call throws: an https address checked by the plain call may be the certificate', async () => {
  const words = 'Can’t reach, or its certificate isn’t trusted';
  const threw = (url: string, o: { ticked?: boolean; sw?: string } = {}) => {
    const h = hass(null, [], TWINS);
    h.states['input_text.family_dash_sonarr_address'] = entry(url, o.ticked);
    if (o.sw) h.states[ARR_INSECURE.sonarr] = { state: o.sw };
    h.callService = async () => { throw new Error(`Client error occurred when calling resource "${url}/api/v3/system/status"`); };
    return arrStatus(h, 'sonarr');
  };
  assert.equal(await threw('https://nas.local:8989'), words);
  assert.equal(await threw('http://nas.local:8989'), 'Can’t reach');
  assert.equal(await threw('https://nas.local:8989', { ticked: true }), 'Can’t reach'); // the twin checks no certificate
  assert.equal(await threw('https://nas.local:8989', { sw: 'on' }), 'Can’t reach'); // old package, switch on: the twin too
  assert.equal(await threw('https://nas.local:8989', { sw: 'off', ticked: true }), words); // old package: the switch decides
  // an answer keeps its words
  for (const [status, want] of [[401, 'Key wrong (401)'], [502, 'Can’t reach']] as const) {
    const h = hass({ response: { status, content: '' } }, [], TWINS);
    h.states['input_text.family_dash_sonarr_address'] = entry('https://nas.local:8989');
    assert.equal(await arrStatus(h, 'sonarr'), want);
  }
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

/** v0.22 (R3): the only two other non-int JSON shapes, literally: a strict boolean, and set_season's one-season list. */
const WATCH_SHAPES = [
  /^ \(monitored is sameas true\) \| to_json $/,
  /^ \[\{"seasonNumber": season \| int\(0\), "monitored": monitored is sameas true\}\] \| selectattr\("seasonNumber", ">", 0\) \| list \| to_json $/,
];
test('the relay YAML: fixed paths, paging, constant payloads, int ids, keys only from secrets, nothing deletes except Replace\'s one queue call', () => {
  const y0 = readFileSync('deploy/family_dash_arr.yaml', 'utf8');
  const s = y0.split('\n').filter((l, i, a) => !/radarr/.test(l) || /^#/.test(l)).join('\n');
  const r = y0;
  for (const y of [y0]) {
    // v0.24: Delete only tags. The one "delete" outside comments is the fixed payload {"label": "delete"} and the commands' names.
    // v0.30: Replace's four blocks (two apps, each with an _insecure twin) are the only DELETE requests, each with this one url and no body.
    const code = y.replace(/^#.*$/gm, '');
    const REPLACE_URL = '/api/v3/queue/{{ queue_id | int(0) }}?removeFromClient=true&blocklist=true&skipRedownload=false"';
    const parts = [...code.matchAll(/^  (family_dash_\w+):\n((?:    .*\n?)*)/gm)].map((m) => [m[1], m[2]] as const);
    const isReplace = (n: string) => /^family_dash_(sonarr|radarr)_replace(_insecure)?$/.test(n);
    assert.equal(parts.filter(([n]) => isReplace(n)).length, 4, 'Replace: two apps, each with an _insecure twin');
    assert.equal((code.match(/method:\s*delete/gi) ?? []).length, 4, 'DELETE only in the four Replace blocks, counted over the whole file');
    const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let noReplace = code;
    for (const [n, body] of parts) {
      if (isReplace(n)) {
        assert.match(body, /^    method: delete$/m, n);
        const app = n.split('_')[2];
        const tick = n.endsWith('_insecure') ? esc(`state_attr('input_text.family_dash_${app}_address', 'pattern') == '${SELF_SIGNED}' and `) : '';
        assert.match(body, new RegExp(`^    url: "\\{% set u = state_attr\\('input_text\\.family_dash_${app}_address', 'unit_of_measurement'\\)[^%]*%\\}\\{\\{ u if ${tick}u is match\\('[^']+'\\) else 'invalid:' \\}\\}${esc(REPLACE_URL)}$`, 'm'), `${n}: the whole url line is the address entry and the one queue url`);
        assert.doesNotMatch(body, /payload:/, n);
        noReplace = noReplace.replace(body, () => body.replace(/^    method: delete$/m, ''));
      } else assert.ok(!/method:\s*delete/i.test(body), `${n}: no DELETE request`);
    }
    // the command names are exactly the dashboard's, each with its _insecure twin: nothing is added to the file unseen
    const relay = code.slice(code.indexOf('\nrest_command:\n'));
    const names = [...relay.matchAll(/^  (\w+):/gm)].map((m) => m[1]).sort();
    assert.deepEqual(names, [...Object.values(ARR), ...Object.values(ARR).map((c) => `${c}_insecure`)].sort(), 'rest_command names are exactly ARR and their _insecure twins');
    assert.ok(!/^\s*url: .*delete/im.test(code), 'no path that deletes');
    assert.ok(!/delete/i.test(noReplace.replace(/family_dash_\w+_(make_delete_tag|mark_delete|undo_delete)(_insecure)?:/g, '').replace(/"label": "delete"/g, '')), 'no other "delete"');
    for (const m of code.matchAll(/make_delete_tag(?:_insecure)?:\n((?:    .*\n)*)/g)) assert.match(m[1], /payload: '\{"label": "delete"\}'/);
    const marks = [...code.matchAll(/mark_delete(?:_insecure)?:\n((?:    .*\n)*)/g)];
    assert.equal(marks.length, 4, 'two apps, each with an _insecure twin');
    for (const m of marks) assert.match(m[1], /"applyTags": "add"/, 'Delete only adds a tag');
    // v0.32: Undo is the one call that takes a tag off; nothing else in the file removes or replaces
    const undos = parts.filter(([n]) => /_undo_delete(_insecure)?$/.test(n));
    assert.equal(undos.length, 4, 'Undo: two apps, each with an _insecure twin');
    for (const [n, body] of undos) assert.match(body, /"applyTags": "remove"/, n);
    assert.equal((code.match(/"applyTags": "remove"/g) ?? []).length, 4, 'no other "remove"');
    assert.doesNotMatch(code, /"applyTags": "replace"/);
    assert.ok(!/api[_-]?key\s*[:=]\s*[^!\s]/i.test(y.replace(/^#.*$/gm, '').replace(/X-Api-Key: !secret \w+/g, '')));
    // every value in a body is cast: a whole number, or JSON (a quoted string, true/false, or an int list)
    for (const m of y.matchAll(/payload: '(.*)'/g)) for (const [, expr] of m[1].matchAll(/\{\{(.*?)\}\}/g)) assert.match(expr, /\|\s*(int\(0\)|to_json)\s*$/, expr);
    for (const m of y.matchAll(/payload: '(.*)'/g)) for (const [, expr] of m[1].matchAll(/\{\{(.*?)\}\}/g)) if (/to_json/.test(expr) && !/map\("int"\)/.test(expr) && !WATCH_SHAPES.some((r) => r.test(expr))) assert.match(expr, /^\s*\(?(\((title|root) \| string\)\[:\d+\]|\(?"|\(monitor)/, expr);
  }
  assert.match(s, /queue\?pageSize=500&includeSeries=true&includeEpisode=true/);
  assert.match(s, /wanted\/missing\?pageSize=500&includeSeries=true/);
  assert.match(r, /queue\?pageSize=500&includeMovie=true/);
  assert.match(s, /seriesId=\{\{ series_id \| int\(0\) \}\}/);
  for (const c of Object.values(ARR)) assert.ok(y0.includes(`  ${c}:`), c);
  // every URL is built from the validated address, never a free-form value
  for (const m of y0.matchAll(/url: "(.*)"/g)) assert.match(m[1], /^\{% set u = state_attr\('input_text\.family_dash_(sonarr|radarr)_address', 'unit_of_measurement'\)[^%]*%\}\{\{ u if (state_attr\('input_text\.family_dash_\1_address', 'pattern'\) == 'self-signed\|\.\*' and )?u is match\('[^']+'\) else 'invalid:' \}\}\/api\/v3\//, m[1]);
  // v0.43: the address is the address entry's unit, which only an admin can change. Call data named "states" would
  // replace the template's states object, so no url reads a state.
  for (const m of y0.matchAll(/^ *url: (.*)$/gm)) assert.doesNotMatch(m[1], /states\s*[(.[]/, m[1]);
  // v0.45: no helper is left in the package; the empty key only loads input_text for the entries Settings makes
  assert.match(y0, /^input_text:\n\nrest_command:/m);
  assert.doesNotMatch(y0, /^input_boolean:/m);
  assert.doesNotMatch(y0, /family_dash_\w+_url:/);
  assert.doesNotMatch(y0, /initial:/);
  // every call has an _insecure twin, identical but for the admin's tick and verify_ssl: false; the plain ones verify
  const blocks = Object.fromEntries([...y0.matchAll(/^  (family_dash_\w+):\n((?:    .*\n?)*)/gm)].map((m) => [m[1], m[2].trimEnd()]));
  for (const c of Object.values(ARR)) {
    assert.doesNotMatch(blocks[c], /verify_ssl|pattern/, c);
    // the generator and the dashboard write the same text (SELF_SIGNED)
    const tick = `state_attr('input_text.family_dash_${c.split('_')[2]}_address', 'pattern') == '${SELF_SIGNED}' and `;
    assert.equal(blocks[`${c}_insecure`], `${blocks[c].replace('{{ u if u is match(', `{{ u if ${tick}u is match(`)}\n    verify_ssl: false`, c);
  }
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
  assert.deepEqual(mv.map((m) => chipOf(m, false).label), ['All here', 'Missing', 'Not out yet', 'Not watching']);
  assert.equal(mv[0].sub, '2024 · 1 h 41');
  assert.equal(mv[2].sub, '2027 · in cinemas');
});

test('Not watching: a title nobody is fetching that is not all here (v0.28)', () => {
  const chip = (series: Parameters<typeof seriesVMs>[0], missing: Parameters<typeof seriesVMs>[1] = [], queue: Parameters<typeof seriesVMs>[2] = []) =>
    seriesVMs(series, missing, queue, 'Etc/GMT').map((v) => chipOf(v, false).label);
  const season = (n: number, monitored: boolean, have?: number, total?: number, aired = true) =>
    ({ seasonNumber: n, monitored, ...(have === undefined ? {} : { statistics: { ...(aired ? { previousAiring: '2026-01-01T00:00:00Z' } : {}), episodeFileCount: have, totalEpisodeCount: total } }) });
  // movies
  const mv = movieVMs([
    { id: 1, title: 'A', monitored: false, hasFile: true, isAvailable: true },
    { id: 2, title: 'B', monitored: false, hasFile: false, isAvailable: true },
    { id: 3, title: 'C', monitored: false, hasFile: false, isAvailable: false },
    { id: 4, title: 'D', isAvailable: true }, // no flag from an older Radarr: as before
  ], []);
  assert.deepEqual(mv.map((m) => chipOf(m, false).label), ['All here', 'Not watching', 'Not out yet', 'All here']);
  assert.equal(chipOf(mv[1], false).kind, 'off');
  // a show that is not watched: files against the series totals
  assert.deepEqual(chip([
    { id: 1, title: 'Full', monitored: false, statistics: { seasonCount: 1, episodeCount: 6, episodeFileCount: 6 } },
    { id: 2, title: 'Half', monitored: false, statistics: { seasonCount: 1, episodeCount: 6, episodeFileCount: 3 } },
    { id: 3, title: 'NoCounts', monitored: false },
  ]), ['All here', 'Not watching', 'All here']);
  // specials: every regular episode is here but a special is not. Season counts leave season 0 out; the series totals may not.
  const withSpecial = { id: 4, title: 'Special', monitored: false, statistics: { seasonCount: 2, episodeCount: 13, totalEpisodeCount: 13, episodeFileCount: 12 },
    seasons: [season(0, false, 0, 1), season(1, false, 6, 6), season(2, false, 6, 6)] };
  assert.deepEqual(chip([withSpecial]), ['All here']);
  assert.deepEqual(chip([{ ...withSpecial, seasons: [season(1, false), season(2, false)] }]), ['Not watching']); // no season counts: the series totals
  assert.deepEqual(chip([{ ...withSpecial, seasons: [season(0, false, 0, 1), season(1, false, 6, 6), season(2, false, 4, 6)] }]), ['Not watching']);
  // a show that is watched: a season that is not watched, has aired and is incomplete
  const watched = (seasons: Series['seasons']) => ({ id: 5, title: 'Watched', monitored: true, statistics: { seasonCount: 2, episodeCount: 12, episodeFileCount: 12 }, seasons });
  assert.deepEqual(chip([watched([season(1, false, 2, 6), season(2, true, 6, 6)])]), ['Not watching']);
  assert.deepEqual(chip([watched([season(1, false, 6, 6), season(2, true, 6, 6)])]), ['All here']); // complete
  assert.deepEqual(chip([watched([season(1, false, 2, 6, false), season(2, true, 6, 6)])]), ['All here']); // not aired yet
  assert.deepEqual(chip([watched([season(0, false, 0, 3), season(1, true, 6, 6)])]), ['All here']); // specials
  assert.deepEqual(chip([watched([season(1, false), season(2, true)])]), ['All here']); // an older Sonarr: no counts
  assert.deepEqual(chip([watched([season(1, true, 2, 6)])]), ['All here']); // watched season: that is "missing"'s business
  // the others still win over Not watching
  const unw = { id: 6, title: 'Unw', monitored: false, statistics: { seasonCount: 1, episodeCount: 6, episodeFileCount: 1 } };
  assert.deepEqual(chip([unw], [], [{ id: 1, seriesId: 6 }]), ['Downloading']);
  assert.deepEqual(chip([unw], [{ id: 2, seriesId: 6 }]), ['1 missing']);
  assert.deepEqual(chip([{ ...unw, status: 'upcoming' }]), ['Not out yet']);
  assert.equal(notWatchedGap({ id: 7, title: 'x' }), false);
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

test('queueState: what each status of Sonarr and Radarr means', () => {
  const of = (status: string | undefined, more: object = {}) => queueState({ id: 1, status, size: 100, sizeleft: 50, ...more });
  for (const [status, want] of [['paused', 'paused'], ['Paused', 'paused'], ['stopped', 'paused'], ['warning', 'stuck'], ['failed', 'failed'],
    ['downloadClientUnavailable', 'offline'], ['queued', 'waiting'], ['delay', 'waiting'], ['downloading', 'downloading'], ['fallback', 'downloading'], [undefined, 'downloading']] as const) {
    assert.equal(of(status), want, String(status));
  }
  assert.equal(of('paused', { trackedDownloadState: 'importPending' }), 'adding', 'done and being imported');
  assert.equal(of('completed', { sizeleft: 0 }), 'adding', 'nothing left');
});

test('queue: a paused download keeps its percent and says Paused', () => {
  const [row] = queueVMs([{ id: 1, status: 'paused', size: 100, sizeleft: 60, timeleft: '00:12:00', series: { title: 'A' } }], []);
  assert.deepEqual([row.left, row.pct, row.state], ['Paused', 40, 'paused']);
});

test('queueState (v0.38): a download the app can’t add is blocked, not Adding…', () => {
  const of = (trackedDownloadState: string, trackedDownloadStatus?: string, status = 'completed') => queueState({ id: 1, status, size: 100, sizeleft: 0, trackedDownloadState, trackedDownloadStatus });
  assert.equal(of('importBlocked'), 'blocked');
  assert.equal(of('ImportBlocked', 'ok'), 'blocked', 'any letter case');
  assert.equal(of('importPending', 'warning'), 'blocked', 'how a version without importBlocked says it');
  assert.equal(of('IMPORTPENDING', 'Error'), 'blocked');
  assert.equal(of('importPending'), 'adding');
  assert.equal(of('importPending', 'ok'), 'adding');
  assert.equal(of('importing', 'warning'), 'adding', 'a warning while it imports is not a block');
  assert.equal(of('downloading', 'warning', 'downloading'), 'adding', 'nothing left, and not waiting for an import');
});

test('queue (v0.39): the blocked row says Can’t add, has a full bar, keeps Replace, sorts below the active rows and is counted last', () => {
  const q = queueVMs([
    { id: 1, status: 'completed', trackedDownloadState: 'importBlocked', size: 100, sizeleft: 0, series: { title: 'Blocked' } },
    { id: 2, status: 'downloading', size: 100, sizeleft: 80, timeleft: '00:10:00', series: { title: 'Moving' } },
    { id: 3, status: 'downloadClientUnavailable', size: 100, sizeleft: 100, series: { title: 'Offline' } },
  ], []);
  assert.deepEqual(q.map((x) => x.title), ['Moving', 'Blocked', 'Offline']);
  assert.deepEqual([q[1].left, q[1].pct, q[1].importing, q[1].state], ['Can’t add', 100, false, 'blocked']);
  assert.equal(queueSummary(q), '1 active · 1 offline · 1 can’t add');
});

test('queueState (v0.39): a failed download with nothing left says Failed, unless it is being imported', () => {
  const of = (status: string, trackedDownloadState?: string) => queueState({ id: 1, status, size: 100, sizeleft: 0, trackedDownloadState });
  assert.equal(of('failed'), 'failed');
  assert.equal(of('Failed', 'downloading'), 'failed', 'any letter case');
  assert.equal(of('completed', 'failedPending'), 'failed');
  assert.equal(of('completed', 'Failed'), 'failed');
  assert.equal(of('failed', 'importing'), 'adding', 'an import that is running wins');
  assert.equal(of('completed'), 'adding');
  const [row] = queueVMs([{ id: 1, status: 'failed', size: 100, sizeleft: 0, series: { title: 'A' } }], []);
  assert.deepEqual([row.left, row.importing], ['Failed', false], 'so Replace is offered');
});

test('bestState and queueWord (v0.38): a title with several downloads says the one that is nearest to moving', () => {
  const order: QueueState[] = ['downloading', 'adding', 'waiting', 'paused', 'stuck', 'failed', 'offline', 'blocked'];
  order.forEach((a, i) => order.slice(i + 1).forEach((b) => {
    assert.equal(bestState([a, b]), a, `${a} before ${b}`);
    assert.equal(bestState([b, a]), a, `${a} before ${b}, listed last`);
  }));
  assert.equal(bestState([]), '');
  assert.deepEqual(order.map(queueWord), ['Downloading', 'Adding…', 'Waiting', 'Paused', 'Stuck', 'Failed', 'Offline', 'Can’t add']);
});

test('staleWords: while cut only the age; the app’s words and the age after two misses; else nothing', () => {
  const down = nextHealth(nextHealth(undefined, 'Sonarr isn’t answering', 1), 'Sonarr isn’t answering', 2);
  const blip = nextHealth(undefined, 'Sonarr isn’t answering', 1);
  const age = 'Showing what was here at 1:52 PM.';
  assert.equal(staleWords(undefined, false, '1:52 PM'), null);
  assert.equal(staleWords(blip, false, '1:52 PM'), null, 'one miss is not news');
  assert.deepEqual(staleWords(down, false, '1:52 PM'), { why: 'Sonarr isn’t answering', age });
  assert.deepEqual(staleWords(down, false, ''), { why: 'Sonarr isn’t answering', age: '' });
  assert.deepEqual(staleWords(undefined, true, '1:52 PM'), { why: '', age });
  assert.deepEqual(staleWords(down, true, '1:52 PM'), { why: '', age }, 'the cut wins over the app');
  assert.equal(staleWords(down, true, ''), null, 'cut with no good answer yet: nothing to say');
});

test('queueStates: one state per show, movie or episode; a record without the id is left out', () => {
  const queue = [
    { id: 1, seriesId: 1, episodeId: 11, status: 'paused' }, { id: 2, seriesId: 1, episodeId: 12, status: 'warning' },
    { id: 3, seriesId: 2, episodeId: 21, status: 'failed' }, { id: 4, seriesId: 2, episodeId: 21, status: 'queued' }, { id: 5, status: 'downloading' },
  ];
  assert.deepEqual([...queueStates(queue, 'seriesId')], [[1, 'paused'], [2, 'waiting']]);
  assert.deepEqual([...queueStates(queue, 'episodeId')], [[11, 'paused'], [12, 'stuck'], [21, 'waiting']]);
  assert.deepEqual([...queueStates(queue, 'movieId')], []);
});

test('chips (v0.38): a poster in the queue says what the Downloading row says, amber only while something moves', () => {
  const vm = seriesVMs([{ id: 1, title: 'Robin' }], [{ id: 9, seriesId: 1 }], [], 'Etc/GMT')[0];
  for (const [queue, kind] of [['downloading', 'dl'], ['adding', 'dl'], ['waiting', 'held'], ['paused', 'held'], ['stuck', 'held'], ['failed', 'held'], ['offline', 'held'], ['blocked', 'held']] as const) {
    assert.deepEqual(chipOf({ ...vm, queue }, true), { kind, label: queueWord(queue) }, queue);
  }
  const paused = seriesVMs([{ id: 1, title: 'Robin' }], [], [{ id: 1, seriesId: 1, status: 'paused' }], 'Etc/GMT')[0];
  assert.equal(chipOf(paused, false).label, 'Paused');
  const mv = movieVMs([{ id: 2, title: 'Kai', monitored: true, hasFile: false, isAvailable: true }], [{ id: 2, movieId: 2, status: 'completed', trackedDownloadState: 'importBlocked' }])[0];
  assert.deepEqual(chipOf(mv, false), { kind: 'held', label: 'Can’t add' });
  const shows = seriesVMs([{ id: 1, title: 'Alpha' }, { id: 2, title: 'Beta' }], [{ id: 9, seriesId: 1 }], [{ id: 1, seriesId: 2, status: 'paused' }], 'Etc/GMT');
  assert.deepEqual(sortShows(shows).map((v) => v.title), ['Beta', 'Alpha'], 'every title in the queue still sorts first');
});

test('queueSummary and the order: active first, then the rest, each by percent', () => {
  const rec = (id: number, status: string, sizeleft: number) => ({ id, status, size: 100, sizeleft, series: { title: `T${id}` } });
  const q = queueVMs([rec(1, 'paused', 10), rec(2, 'downloading', 80), rec(3, 'queued', 100), rec(4, 'downloading', 30), rec(5, 'completed', 0), rec(6, 'warning', 50),
    rec(7, 'failed', 90), rec(8, 'downloadClientUnavailable', 100)], []);
  assert.deepEqual(q.map((x) => x.id), [5, 4, 2, 1, 6, 7, 3, 8]);
  assert.equal(queueSummary(q), '3 active · 1 paused · 1 waiting · 1 stuck · 1 failed · 1 offline');
  assert.equal(queueSummary(queueVMs([rec(1, 'paused', 10), rec(2, 'stopped', 20)], [])), '2 paused', 'no part with a count of 0');
  assert.equal(queueSummary([]), '');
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
  const s: ShowVM = { kind: 'tv', id: 1, title: 'x', sub: '', poster: '', mono: 'X', missing: 0, queue: '', gapCount: 0, soon: false, unwatched: false, monitored: true, gap: false, key: 'x', fold: 'x', alt: '' };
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

// ---------- v0.22: the show sheet ----------
test('airMeta: weekly, next within 8 days, back later, ended, not out yet; minutes only when not :00', () => {
  const now = new Date('2026-12-16T12:00:00Z'); // a Wednesday
  const s = (o: object) => ({ id: 1, title: 'x', statistics: { seasonCount: 2 }, status: 'continuing', ...o });
  assert.equal(airMeta(s({ nextAiring: '2026-12-20T19:00:00Z', previousAiring: '2026-12-13T19:00:00Z' }), now, 'Etc/GMT'), 'Sundays at 7 pm · 2 seasons');
  assert.equal(airMeta(s({ nextAiring: '2026-12-20T19:30:00Z', previousAiring: '2026-12-13T20:00:00Z' }), now, 'Etc/GMT'), 'Sundays at 7:30 pm · 2 seasons', 'within an hour');
  assert.equal(airMeta(s({ nextAiring: '2026-12-20T19:00:00Z', previousAiring: '2026-12-01T19:00:00Z' }), now, 'Etc/GMT'), 'Next: Sun 7 pm · 2 seasons');
  assert.equal(airMeta(s({ nextAiring: '2026-12-20T19:00:00Z' }), now, 'Etc/GMT'), 'Next: Sun 7 pm · 2 seasons');
  assert.equal(airMeta(s({ nextAiring: '2027-03-04T20:15:00Z' }), now, 'Etc/GMT'), 'Back Mar 4 · 2 seasons');
  assert.equal(airMeta(s({ status: 'ended', statistics: { seasonCount: 1 } }), now, 'Etc/GMT'), 'Ended · 1 season');
  assert.equal(airMeta(s({ status: 'upcoming', statistics: {} }), now, 'Etc/GMT'), 'Not out yet');
  assert.equal(airMeta(s({ nextAiring: '2026-12-20T03:00:00Z' }), now, 'America/New_York'), 'Next: Sat 10 pm · 2 seasons', 'house time zone');
  assert.equal(movieMeta({ id: 1, title: 'm', year: 2026, runtime: 98, certification: 'PG' }), '2026 · 1 h 38 · PG');
});

test('ownerOf: a person’s folder, Family’s, whole path segments only, Windows paths ignore case, unknown → null', () => {
  const cfg = { root: '/data/tv', folders: { 'person.alex': '/data/tv-kids', 'person.kim': '/data/tv-kids', 'name:sam': 'D:\\TV\\Sam' } };
  const roots = [{ path: '/data/tv' }, { path: '/data/tv-kids/' }, { path: 'd:\\tv\\sam' }, { path: '/data/other' }];
  const keys = ['person.alex', 'person.kim', 'name:sam'];
  assert.equal(ownerOf({ rootFolderPath: '/data/tv-kids/' }, cfg, roots, keys), 'person.alex', 'shared: the first person');
  assert.equal(ownerOf({ rootFolderPath: '/data/tv' }, cfg, roots, keys), '');
  assert.equal(ownerOf({ path: '/data/tv-kids/Show (2020)' }, cfg, roots, keys), 'person.alex');
  assert.equal(ownerOf({ path: '/data/tv/Show' }, cfg, roots, keys), '', '/data/tv/Show is Family’s');
  assert.equal(ownerOf({ path: '/data/tv-kidsx/Show' }, cfg, [{ path: '/data/tv-kids' }], keys), null, 'not a whole segment');
  assert.equal(ownerOf({ path: 'D:\\TV\\SAM\\Show' }, cfg, roots, keys), 'name:sam');
  assert.equal(ownerOf({ rootFolderPath: '/data/other' }, cfg, roots, keys), null);
  assert.equal(ownerOf({}, cfg, roots, keys), null);
  assert.equal(ownerOf({ rootFolderPath: '/data/tv-kids' }, cfg, roots, ['person.kim']), 'person.kim', 'only people on the list');
});

test('itemTags: named ones only, in Settings order; seasonsVM.watching from the season flag, else any episode', () => {
  const named = namedTags({ tags: { '2': { name: 'Kids', mode: 'optional' }, '1': { name: 'Auto', mode: 'always' } } }, [{ id: 1, label: 'a' }, { id: 2, label: 'k' }, { id: 3, label: 'x' }]);
  assert.deepEqual(itemTags([3, 2, 1], named), ['Auto', 'Kids']);
  assert.deepEqual(itemTags(undefined, named), []);
  const now = new Date('2026-12-16T12:00:00Z');
  const e = (id: number, se: number, monitored: boolean) => ({ id, seriesId: 1, seasonNumber: se, episodeNumber: id, airDateUtc: '2026-01-01T00:00:00Z', hasFile: true, monitored });
  const eps = [e(1, 1, false), e(2, 1, false), e(3, 2, true), e(4, 2, false)];
  assert.deepEqual(seasonsVM(eps, now, 'Etc/GMT').seasons.map((x) => [x.n, x.watching]), [[2, true], [1, false]]);
  assert.deepEqual(seasonsVM(eps, now, 'Etc/GMT', [{ seasonNumber: 1, monitored: true }, { seasonNumber: 2, monitored: false }]).seasons.map((x) => [x.n, x.watching]), [[2, false], [1, true]]);
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunks([]), []);
});

test('Watching calls: season and monitored are checked before anything is sent; the package has them', async () => {
  const calls: unknown[] = [];
  const h = hass({ response: { status: 202, content: {} } }, calls);
  for (const bad of [{ series_id: 1, season: 0, monitored: true }, { series_id: 1, season: 1.5, monitored: true }, { series_id: 1, season: 2, monitored: 'true' }]) {
    await assert.rejects(arrCall(h, ARR.sSetSeason, bad), ArrError, JSON.stringify(bad));
  }
  await assert.rejects(arrCall(h, ARR.sSetEpisodes, { episode_ids: [], monitored: false }), ArrError);
  await assert.rejects(arrCall(h, ARR.mSetMonitored, { movie_id: 3, monitored: 1 }), ArrError);
  assert.equal(calls.length, 0);
  await arrCall(h, ARR.sSetSeason, { series_id: 1, season: 2, monitored: false });
  assert.equal(calls.length, 1);
  const all = Object.fromEntries(Object.values(ARR).map((c) => [c, {}]));
  assert.ok(arrCanWatch(hass(null, [], all), 'sonarr') && arrCanWatch(hass(null, [], all), 'radarr'));
  const { [ARR.sSetEpisodes]: _gone, ...noEps } = all;
  assert.ok(!arrCanWatch(hass(null, [], noEps), 'sonarr'), 'Sonarr needs both season calls');
  assert.ok(arrCanWatch(hass(null, [], noEps), 'radarr'));
});

test('the Watching relays (R3): exactly 3 new commands + twins, no series flag, no monitoringOptions', () => {
  const y = readFileSync('deploy/family_dash_arr.yaml', 'utf8');
  for (const c of [ARR.sSetSeason, ARR.sSetEpisodes, ARR.mSetMonitored]) { assert.ok(y.includes(`  ${c}:`), c); assert.ok(y.includes(`  ${c}_insecure:`), c); }
  const block = (c: string) => new RegExp(`^  ${c}:\\n((?:    .*\\n?)*)`, 'm').exec(y)![1];
  assert.match(block(ARR.sSetSeason), /url: ".*\/api\/v3\/seasonpass"\n    method: post\n/);
  assert.match(block(ARR.sSetEpisodes), /url: ".*\/api\/v3\/episode\/monitor"\n    method: put\n/);
  assert.match(block(ARR.mSetMonitored), /url: ".*\/api\/v3\/movie\/editor"\n    method: put\n/);
  const season = /payload: '(.*)'/.exec(block(ARR.sSetSeason))![1];
  assert.doesNotMatch(season, /monitoringOptions/i);
  assert.match(season, /^\{"series": \[\{"id": \{\{ series_id \| int\(0\) \}\}, "seasons": \{\{/, 'the series object has only id and seasons');
  assert.equal((season.match(/"monitored"/g) ?? []).length, 1, 'one monitored: the season’s');
});

// ---------- Delete (v0.24): tag the title "delete" and hide it ----------

test('deleteTagId: the id from a loaded list; null when loaded without it; undefined when the list failed', () => {
  assert.equal(deleteTagId([{ id: 1, label: 'kids' }, { id: 9, label: 'delete' }]), 9);
  assert.equal(deleteTagId([{ id: 4, label: ' Delete ' }]), 4, 'trimmed, any case: a tag the PM made by hand');
  assert.equal(deleteTagId([{ id: 1, label: 'kids' }]), null);
  assert.equal(deleteTagId([]), null, 'a loaded, empty list has no delete tag');
  assert.equal(deleteTagId(undefined), undefined, 'the list failed or was never fetched');
  assert.equal(deleteTagId([{ id: 0, label: 'delete' }, { id: -3, label: 'delete' }, { id: 2.5, label: 'delete' }, { id: '7' as unknown as number, label: 'delete' }]), null, 'ids that are not whole numbers above 0 are ignored');
  assert.equal(DELETE_TAG, 'delete');
  assert.ok(isDeleteTag({ id: 1, label: 'DELETE' })); assert.ok(!isDeleteTag({ id: 1, label: 'deleted' })); assert.ok(!isDeleteTag(undefined));
});

test('deletedIds: the tagged ids of a fresh list; a failed or skipped load keeps the last ones; a removed tag shows everything', () => {
  const list = [{ id: 1, tags: [9] }, { id: 2, tags: [3] }, { id: 3 }, { id: 4, tags: [3, 9] }];
  assert.deepEqual(deletedIds(list, 9, [7]), [1, 4], 'a fresh list: its tagged ids, not the old ones');
  assert.deepEqual(deletedIds(undefined, 9, [7]), [7], 'items not fetched this time (queue-only reload) or failed: keep');
  assert.deepEqual(deletedIds(list, undefined, [7]), [7], 'the tag list failed: keep');
  assert.deepEqual(deletedIds(list, null, [7]), [], 'the tag list loaded without the tag: the PM removed it, so everything shows again');
  assert.deepEqual(deletedIds([], 9, [7]), [], 'a loaded, empty library hides nothing');
});

test('namedTags: the delete tag is never named, even when the settings name it', () => {
  const tags = [{ id: 1, label: 'kids' }, { id: 9, label: 'delete' }, { id: 10, label: ' Delete ' }];
  for (const mode of ['optional', 'preselect', 'always'] as const) {
    const cfg = { tags: { '1': { name: 'Kids', mode: 'optional' as const }, '9': { name: 'Bin', mode }, '10': { name: 'Bin 2', mode } } };
    const named = namedTags(cfg, tags);
    assert.deepEqual(named.map((t) => t.id), [1], mode);
    assert.deepEqual(itemTags([1, 9, 10], named), ['Kids'], 'a title tagged delete never shows the tag as a name');
    assert.deepEqual(tagsToSend(named, [1, 9, 10]), [1], 'never sent on an add');
    assert.deepEqual(chipTags(named).map((t) => t.id), [1]);
  }
});

test('changedSince: a library load keeps what a Delete added and an Undo took away while it was in flight', () => {
  assert.deepEqual(changedSince([1], [1], [1, 5]), [1, 5]);
  assert.deepEqual(changedSince([1, 2], [1], [1]), [1, 2]); // nothing changed: the load's own answer
  assert.deepEqual(changedSince([], [1], []), []); // the PM removed the tag: everything shows again
  assert.deepEqual(changedSince([5], [], [5]), [5]); // already in the load's answer: no twin
  assert.deepEqual(changedSince([1, 5], [1, 5], [1]), [1]); // an Undo of 5 while the load ran
}); 

test('hideDeleted: the shows and movies, with their missing episodes and queue items; twice is the same as once', () => {
  const lib = {
    series: [{ id: 1, title: 'A' }, { id: 2, title: 'B' }], missing: [{ id: 11, seriesId: 1 }, { id: 21, seriesId: 2 }],
    sQueue: [{ id: 5, seriesId: 1 }, { id: 6, seriesId: 2 }, { id: 7 }],
    movies: [{ id: 1, title: 'M1' }, { id: 2, title: 'M2' }], mQueue: [{ id: 8, movieId: 2 }, { id: 9, movieId: 1 }], err: '',
  };
  const out = hideDeleted(lib, { tv: [1], mv: [2] });
  assert.deepEqual(out.series?.map((x) => x.id), [2]);
  assert.deepEqual(out.missing?.map((x) => x.id), [21]);
  assert.deepEqual(out.sQueue?.map((x) => x.id), [6, 7], 'a queue item with no series id stays');
  assert.deepEqual(out.movies?.map((x) => x.id), [1]);
  assert.deepEqual(out.mQueue?.map((x) => x.id), [9]);
  assert.deepEqual(hideDeleted(out, { tv: [1], mv: [2] }), out);
  assert.deepEqual(hideDeleted(lib, { tv: [], mv: [] }), lib, 'nothing hidden: everything stays');
  assert.deepEqual(hideDeleted({ movies: lib.movies }, { tv: [1], mv: [] }), { movies: lib.movies }, 'a part not loaded yet stays absent');
});

test('visibleFound: a result in the library that is hidden is dropped; one not in the library stays', () => {
  const list = foundVMs('tv', [{ tvdbId: 1, title: 'In', id: 3 }, { tvdbId: 2, title: 'Out' }, { tvdbId: 3, title: 'Shown', id: 4 }]);
  assert.deepEqual(visibleFound(list, [3]).map((f) => f.title), ['Out', 'Shown']);
  assert.deepEqual(visibleFound(list, []).map((f) => f.title), ['In', 'Out', 'Shown']);
});

test('newDeleteTag: only an object with a whole-number id above 0 and the label "delete"', () => {
  assert.equal(newDeleteTag({ id: 9, label: 'delete' }), 9);
  assert.equal(newDeleteTag({ id: 9, label: ' Delete ' }), 9);
  for (const bad of [{ id: 0, label: 'delete' }, { id: '9', label: 'delete' }, { id: 9, label: 'kids' }, { id: 1.5, label: 'delete' }, { label: 'delete' }, null, undefined, 'delete', []]) assert.equal(newDeleteTag(bad), null, JSON.stringify(bad));
});

test('Delete calls: the package has both; the browser never sends a bad tag id', async () => {
  const both = { [DEL_CMDS.sonarr.make]: {}, [DEL_CMDS.sonarr.mark]: {}, [DEL_CMDS.radarr.make]: {} };
  const h = hass({ response: { status: 200, content: {} } }, [], both);
  assert.equal(arrCanDelete(h, 'sonarr'), true);
  assert.equal(arrCanDelete(h, 'radarr'), false, 'Radarr has only one of its two');
  assert.equal(arrCanDelete(hass(null, [], {}), 'sonarr'), false, 'a v0.23 package');
  const calls: unknown[] = [];
  const h2 = hass({ response: { status: 200, content: {} } }, calls, both);
  for (const bad of [0, -1, 1.5, '9', null]) await assert.rejects(arrCall(h2, DEL_CMDS.sonarr.mark, { series_id: 3, tag_id: bad }));
  assert.equal(calls.length, 0);
  await arrCall(h2, DEL_CMDS.sonarr.mark, { series_id: 3, tag_id: 9 });
  assert.equal(calls.length, 1);
});

// ---------- v0.29: the Watching switch and Preview on Add ----------

test('Watching: monitored comes from the series or movie flag; a missing flag counts as watched', () => {
  const tv = seriesVMs([
    { id: 1, title: 'On', monitored: true }, { id: 2, title: 'Off', monitored: false }, { id: 3, title: 'Unsaid' },
  ] as Series[], [], [], 'Etc/GMT');
  assert.deepEqual(tv.map((v) => v.monitored), [true, false, true]);
  const mv = movieVMs([{ id: 1, title: 'On', monitored: true }, { id: 2, title: 'Off', monitored: false }, { id: 3, title: 'Unsaid' }], []);
  assert.deepEqual(mv.map((v) => v.monitored), [true, false, true]);
});

test('Watching: the filter reads monitored, not the chip’s unwatched flag', () => {
  // an unmonitored movie with its file: no chip ("All here"), but not watched; a monitored show with a season off has the chip, but is watched
  const film = movieVMs([{ id: 1, title: 'Kept', monitored: false, hasFile: true, isAvailable: true }], [])[0];
  assert.equal(film.unwatched, false);
  assert.equal(chipOf(film, false).label, 'All here');
  assert.equal(film.monitored, false);
  const show = seriesVMs([{ id: 2, title: 'Gap', monitored: true, seasons: [
    { seasonNumber: 1, monitored: false, statistics: { previousAiring: '2020-01-01T00:00:00Z', episodeFileCount: 1, totalEpisodeCount: 6 } },
  ] }] as Series[], [], [], 'Etc/GMT')[0];
  assert.equal(show.unwatched, true);
  assert.equal(chipOf(show, false).label, 'Not watching');
  assert.equal(show.monitored, true);
  assert.deepEqual(sortShows([film, show], false, 'todo', true).map((v) => v.title), ['Gap']);
  assert.deepEqual(sortShows([film, show], false, 'todo', false).map((v) => v.title), ['Kept']);
});

test('Watching: true keeps watched titles, false the others; with and without Missing only; before sorting', () => {
  const mk = (title: string, monitored: boolean, missing: number): ShowVM => ({ kind: 'tv', id: 1, title, sub: '', poster: '', mono: 'X', missing, queue: '', gapCount: 0, soon: false, unwatched: !monitored, monitored, gap: false, key: title.toLowerCase(), fold: title.toLowerCase(), alt: '' });
  const list = [mk('Beta', true, 0), mk('Alpha', true, 2), mk('Delta', false, 0), mk('Gamma', false, 3)];
  const names = (v: ShowVM[]) => v.map((x) => x.title);
  assert.deepEqual(names(sortShows(list, false, 'todo', true)), ['Alpha', 'Beta']);
  assert.deepEqual(names(sortShows(list, false, 'todo', false)), ['Gamma', 'Delta']);
  assert.deepEqual(names(sortShows(list, true, 'todo', true)), ['Alpha']);
  assert.deepEqual(names(sortShows(list, true, 'todo', false)), ['Gamma']);
  assert.deepEqual(names(sortShows(list, false, 'az', true)), ['Alpha', 'Beta']);
  assert.deepEqual(names(sortShows(list, false, 'az', false)), ['Delta', 'Gamma']);
  assert.equal(sortShows(list).length, 4, 'no switch given: nothing is filtered');
  assert.equal(list.length, 4, 'the list itself is not changed');
});

test('Preview on Add: a found movie carries its trailer id; a found show never does', () => {
  const mv = foundVMs('mv', [{ tmdbId: 1, title: 'With', youTubeTrailerId: 'aaaaaaaaaa1' }, { tmdbId: 2, title: 'Empty', youTubeTrailerId: '' }, { tmdbId: 3, title: 'Without' }]);
  assert.equal(mv[0].trailer, 'aaaaaaaaaa1');
  assert.equal(mv[1].trailer, '');
  assert.ok(!('trailer' in mv[2]));
  const tv = foundVMs('tv', [{ tvdbId: 1, title: 'Show', youTubeTrailerId: 'aaaaaaaaaa1' }]);
  assert.ok(!('trailer' in tv[0]), 'Sonarr’s lookup has no trailer, so the show row never gets one');
});

// ---------- v0.30: Add off while the app is down, Replace, the library's per-tab switches ----------

test('addOff: down after two misses, or the screen cut off; one blip is not news', () => {
  const h = (fails: number) => ({ fails, since: 1, msg: 'Couldn’t reach Radarr', okAt: 0 });
  assert.equal(addOff(h(0), true), false);
  assert.equal(addOff(h(1), true), false);
  assert.equal(addOff(h(2), true), true);
  assert.equal(addOff(undefined, true), false, 'no health yet: on');
  assert.equal(addOff(h(0), false), true, 'offline: off');
  assert.equal(addOffNote(h(0), true), '');
  assert.equal(addOffNote(h(2), true), 'Couldn’t reach Radarr. Adding is off until it’s back.');
  assert.equal(addOffNote(h(2), false), '', 'cut: the line on top says why');
});

test('replaceData: a whole number above 0 only', () => {
  assert.deepEqual(replaceData(5), { queue_id: 5 });
  for (const bad of [0, -1, 1.5, NaN, '5', null, undefined]) assert.equal(replaceData(bad), null, String(bad));
});

test('queueVMs carries kind, id, importing and downloadId; sameDownload counts the rows of one download', () => {
  const q = queueVMs([
    { id: 1, status: 'downloading', size: 100, sizeleft: 50, downloadId: 'pack', series: { title: 'A' } },
    { id: 2, status: 'downloading', size: 100, sizeleft: 50, downloadId: 'pack', series: { title: 'A' } },
    { id: 3, status: 'downloading', size: 100, sizeleft: 50, downloadId: 'solo', series: { title: 'B' } },
    { id: 4, status: 'completed', trackedDownloadState: 'importPending', size: 100, sizeleft: 0, series: { title: 'C' } },
  ], [{ id: 1, status: 'downloading', size: 100, sizeleft: 50, downloadId: 'pack', movie: { title: 'M' } }]);
  const by = (k: string) => q.find((x) => x.key === k)!;
  assert.deepEqual([by('tv1').kind, by('tv1').id, by('tv1').importing, by('tv1').downloadId], ['tv', 1, false, 'pack']);
  assert.equal(by('tv4').importing, true);
  assert.equal(by('tv4').downloadId, '', 'no downloadId from the app: empty');
  assert.equal(sameDownload(q, by('tv1')), 2, 'a two-row pack');
  assert.equal(sameDownload(q, by('tv3')), 1, 'a lone row');
  assert.equal(sameDownload(q, by('tv4')), 1, 'no downloadId');
  assert.equal(sameDownload(q, by('mv1')), 1, 'the same id on the other app is another download');
});

test('arrCanReplace: only with that app’s call in the package', () => {
  const h = (names: string[]) => ({ services: { rest_command: Object.fromEntries(names.map((n) => [n, {}])) } }) as never;
  assert.equal(REPLACE_CMD.sonarr, ARR.sReplace);
  assert.equal(arrCanReplace(h([ARR.sReplace]), 'sonarr'), true);
  assert.equal(arrCanReplace(h([ARR.sReplace]), 'radarr'), false, 'each app has its own call');
  assert.equal(arrCanReplace(h([ARR.series]), 'sonarr'), false, 'a package from before v0.30');
  assert.equal(arrCanReplace({} as never, 'sonarr'), false);
});

test('Replace never sends a bad queue id', async () => {
  const sent: unknown[] = [];
  const h = { states: {}, services: { rest_command: { [ARR.sReplace]: {} } }, callService: async (_d: string, svc: string, data: unknown) => { sent.push([svc, data]); return { response: { status: 200, content: {} } }; } } as never;
  await assert.rejects(arrCall(h, ARR.sReplace, { queue_id: 0 }), /bad id/);
  await assert.rejects(arrCall(h, ARR.sReplace, { queue_id: 2.5 }), /bad id/);
  assert.equal(sent.length, 0);
  await arrCall(h, ARR.sReplace, { queue_id: 8 });
  assert.deepEqual(sent, [[ARR.sReplace, { queue_id: 8 }]]);
});

test('readLibView: each tab keeps its own switches; bad input falls back field by field', () => {
  const d = LIB_DEFAULT;
  const v = { tv: { watching: false, missOnly: false, sort: 'az' as const }, mv: { watching: true, missOnly: true, sort: 'todo' as const } };
  assert.deepEqual(readLibView(JSON.stringify(v)), v, 'round trip');
  assert.deepEqual(readLibView(null), d);
  assert.deepEqual(readLibView(undefined), d);
  assert.deepEqual(readLibView('{'), d);
  assert.deepEqual(readLibView('[1]'), d);
  assert.deepEqual(readLibView('null'), d);
  assert.deepEqual(readLibView('{"tv":{"watching":false}}'), { tv: { watching: false, missOnly: false, sort: 'todo' }, mv: d.mv }, 'a missing field and a missing tab take their defaults');
  assert.deepEqual(readLibView('{"tv":{"watching":false,"missOnly":true}}').tv, { watching: false, missOnly: true, sort: 'todo' }, 'a value stored by v0.31, without an order');
  for (const bad of ['"za"', '1', 'null', '["az"]']) assert.equal(readLibView(`{"tv":{"sort":${bad}}}`).tv.sort, 'todo', bad);
  assert.equal(readLibView('{"mv":{"sort":"az"}}').mv.sort, 'az');
  assert.deepEqual(readLibView('{"mv":{"missOnly":"yes"}}'), d, 'a string is not a switch');
  assert.deepEqual(readLibView('{"tv":5,"mv":null}'), d);
  assert.equal(LIB_KEY, 'family-dash-library');
});

// ---------- v0.32: Missing only follows Watching, "N more", Undo Delete and its list, Replace on a sheet ----------

type Season = NonNullable<Series['seasons']>[number];
const season = (seasonNumber: number, statistics?: Season['statistics']): Season => ({ seasonNumber, monitored: true, ...(statistics ? { statistics } : {}) });
const one = (s: Partial<Series>) => seriesVMs([{ id: 1, title: 'Robin', monitored: false, status: 'continuing', ...s } as Series], [], [], 'Etc/GMT')[0];

test('gap: an unwatched show with something out and no file; a season that has not started is not one', () => {
  const files = (episodeFileCount: number, totalEpisodeCount: number, episodeCount = totalEpisodeCount, nextAiring?: string) => ({ episodeFileCount, totalEpisodeCount, episodeCount, ...(nextAiring ? { nextAiring } : {}) });
  assert.equal(one({ seasons: [season(1, files(3, 6))] }).gap, true, 'part of the files');
  assert.equal(one({ seasons: [season(1, files(0, 6, 0))] }).gap, true, 'none, episodes off, no dates');
  assert.equal(one({ seasons: [season(1, files(6, 6))] }).gap, false, 'all');
  assert.equal(one({ monitored: true, seasons: [season(1, files(0, 6))] }).gap, false, 'watched: the app counts it itself');
  assert.equal(one({ status: 'upcoming', seasons: [season(1, files(0, 6, 0))] }).gap, false, 'upcoming');
  assert.equal(one({ seasons: [season(1, files(6, 6)), season(2, files(0, 8, 0, '2030-01-01T00:00:00Z'))] }).gap, false, 'every aired episode, and a dated new season');
  assert.equal(one({ seasons: [season(1, files(2, 6, 4, '2030-01-01T00:00:00Z'))] }).gap, true, 'aired episodes missing, even with more to come');
  assert.equal(one({ seasons: [season(0, files(0, 3)), season(1, files(6, 6))] }).gap, false, 'specials never count');
  assert.equal(unwatchedGap({ id: 1, title: 'x', monitored: false, statistics: { episodeFileCount: 6, totalEpisodeCount: 12 } }), true, 'no season counts: the series totals');
  assert.equal(unwatchedGap({ id: 1, title: 'x', monitored: false, statistics: { episodeFileCount: 12, totalEpisodeCount: 12 } }), false);
});

test('gap: an unwatched movie that is out and has no file', () => {
  const mv = (m: Partial<Parameters<typeof movieVMs>[0][number]>) => movieVMs([{ id: 1, title: 'Robin', monitored: false, hasFile: false, isAvailable: true, ...m }], [])[0];
  assert.equal(mv({}).gap, true);
  assert.equal(mv({ isAvailable: false }).gap, false, 'not out');
  assert.equal(mv({ hasFile: true }).gap, false);
  assert.equal(mv({ monitored: true }).gap, false, 'watched: missing says it');
});

test('gap: an unwatched show with no files reads "Not watching", not "Not out yet"', () => {
  const v = one({ statistics: { episodeCount: 0, episodeFileCount: 0, totalEpisodeCount: 6 }, seasons: [season(1, { episodeCount: 0, episodeFileCount: 0, totalEpisodeCount: 6 })] });
  assert.equal(v.soon, false);
  assert.equal(chipOf(v, false).label, 'Not watching');
  const soon = one({ status: 'upcoming', statistics: { episodeCount: 0 } });
  assert.equal(soon.soon, true);
});

test('Missing only follows Watching: watched titles by what the app counts, unwatched by their gap', () => {
  const tv = seriesVMs([
    { id: 1, title: 'Watched gap', monitored: true }, { id: 2, title: 'Watched full', monitored: true },
    { id: 3, title: 'Off gap', monitored: false, statistics: { episodeFileCount: 1, totalEpisodeCount: 6 } },
    { id: 4, title: 'Off full', monitored: false, statistics: { episodeFileCount: 6, totalEpisodeCount: 6 } },
  ] as Series[], [{ id: 11, seriesId: 1 }], [], 'Etc/GMT');
  assert.deepEqual(sortShows(tv, true, 'az', true).map((v) => v.title), ['Watched gap']);
  assert.deepEqual(sortShows(tv, true, 'az', false).map((v) => v.title), ['Off gap']);
});

test('hiddenMatches: the first switch that shows a match, in order; null when there is nothing to say', () => {
  const mk = (title: string, monitored: boolean, missing: number): ShowVM => ({ kind: 'tv', id: title.length, title, sub: '', poster: '', mono: 'X', missing, queue: '', gapCount: 0, soon: false, unwatched: false, monitored, gap: false, key: title.toLowerCase(), fold: title.toLowerCase(), alt: '' });
  const all = [mk('Boats', false, 0), mk('Boats Two', false, 0), mk('Full Harbor', true, 0), mk('Quiet Cove', false, 0), mk('Gap Cove', true, 2)];
  const view = (watching: boolean, missOnly: boolean) => ({ watching, missOnly });
  assert.deepEqual(hiddenMatches(all, 'boats', view(true, false)), { n: 2, words: '2 more with Watching off' });
  assert.deepEqual(hiddenMatches(all, 'harbor', view(false, false)), { n: 1, words: '1 more with Watching on' });
  assert.deepEqual(hiddenMatches(all, 'harbor', view(true, true)), { n: 1, words: '1 more with Missing only off' });
  assert.deepEqual(hiddenMatches(all, 'quiet', view(true, true)), { n: 1, words: '1 more with Watching off and Missing only off' });
  assert.deepEqual(hiddenMatches(all, 'harbor', view(false, true)), { n: 1, words: '1 more with Watching on and Missing only off' });
  assert.equal(hiddenMatches(all, '', view(true, false)), null, 'no words');
  assert.equal(hiddenMatches(all, '   ', view(true, false)), null);
  assert.equal(hiddenMatches(all, 'zzzz', view(true, false)), null, 'no title matches at all');
  assert.equal(hiddenMatches(all, 'harbor', view(true, false)), null, 'the list has titles');
});

test('markedVMs: from the fresh list, else what was there; by id, in A–Z order', () => {
  const vms = (list: Array<[number, string]>) => movieVMs(list.map(([id, title]) => ({ id, title })), []);
  const fresh = vms([[1, 'Zebra'], [2, 'The Apple'], [3, 'Other'], [4, 'Twin'], [5, 'Twin']]);
  const names = (v: ShowVM[]) => v.map((x) => `${x.id}:${x.title}`);
  assert.deepEqual(names(markedVMs([], fresh, [1, 2])), ['2:The Apple', '1:Zebra']);
  const prev = markedVMs([], fresh, [1, 2]);
  assert.deepEqual(names(markedVMs(prev, undefined, [1, 2])), ['2:The Apple', '1:Zebra'], 'no fresh list keeps the last rows');
  assert.deepEqual(names(markedVMs(prev, undefined, [1])), ['1:Zebra'], 'an id gone from the hidden ids leaves');
  assert.deepEqual(names(markedVMs(prev, vms([[2, 'The Apple']]), [1, 2])), ['2:The Apple'], 'a fresh list is the truth');
  assert.deepEqual(names(markedVMs([], [...fresh, ...fresh], [1])), ['1:Zebra'], 'one id twice gives one row');
  assert.deepEqual(names(markedVMs([], fresh, [4, 5])), ['4:Twin', '5:Twin'], 'two ids with one title are two rows');
});

test('undoOffNote: the app’s words and the time while it is down; only the time while cut; nothing when Undo is on', () => {
  const down = { fails: 2, since: 1, msg: 'Couldn’t reach Radarr', okAt: 5 };
  assert.equal(undoOffNote(down, true, '3:12 PM'), 'Couldn’t reach Radarr. Showing what was here at 3:12 PM. Undo is off until it’s back.');
  assert.equal(undoOffNote(down, false, '3:12 PM'), 'Showing what was here at 3:12 PM.');
  assert.equal(undoOffNote(undefined, false, '3:12 PM'), 'Showing what was here at 3:12 PM.');
  assert.equal(undoOffNote(undefined, false, ''), '');
  assert.equal(undoOffNote({ ...down, fails: 1 }, true, '3:12 PM'), '', 'one blip');
  assert.equal(undoOffNote(undefined, true, '3:12 PM'), '');
});

test('arrCanUndo: per app; UNDO_CMD is not one of Delete’s calls', () => {
  const h = (names: string[]) => ({ services: { rest_command: Object.fromEntries(names.map((n) => [n, {}])) } }) as never;
  assert.equal(arrCanUndo(h([ARR.sUndoDelete]), 'sonarr'), true);
  assert.equal(arrCanUndo(h([ARR.sUndoDelete]), 'radarr'), false);
  assert.equal(arrCanUndo({} as never, 'sonarr'), false);
  assert.equal(arrCanDelete(h([ARR.sMakeDelTag, ARR.sMarkDelete]), 'sonarr'), true, 'Delete stays with a package from before Undo');
  for (const app of ['sonarr', 'radarr'] as const) assert.ok(!Object.values(DEL_CMDS[app]).includes(UNDO_CMD[app]));
});

test('Undo never sends a bad id', async () => {
  const sent: unknown[] = [];
  const h = { states: {}, services: { rest_command: {} }, callService: async (_d: string, svc: string, data: unknown) => { sent.push([svc, data]); return { response: { status: 200, content: {} } }; } } as never;
  await assert.rejects(arrCall(h, ARR.sUndoDelete, { series_id: 0, tag_id: 9 }), /bad id/);
  await assert.rejects(arrCall(h, ARR.sUndoDelete, { series_id: 2, tag_id: '9' }), /bad id/);
  await assert.rejects(arrCall(h, ARR.mUndoDelete, { movie_id: 2.5, tag_id: 9 }), /bad id/);
  assert.equal(sent.length, 0);
  await arrCall(h, ARR.sUndoDelete, { series_id: 2, tag_id: 9 });
  assert.deepEqual(sent, [[ARR.sUndoDelete, { series_id: 2, tag_id: 9 }]]);
});

test('downloadsOf: a season pack is one row with its count; other titles and the other app stay out', () => {
  const rec = (id: number, seriesId: number, downloadId?: string) => ({ id, seriesId, status: 'downloading', size: 100, sizeleft: 50, ...(downloadId ? { downloadId } : {}) });
  const q = queueVMs([rec(5, 1, 'pack'), rec(4, 1, 'pack'), rec(6, 1, 'solo'), rec(7, 2, 'other'), rec(8, 1)],
    [{ id: 9, movieId: 1, status: 'downloading', size: 100, sizeleft: 50, downloadId: 'pack' }]);
  const rows = downloadsOf(q, 'tv', 1).map((d) => [d.row.id, d.n]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(rows, [[4, 2], [6, 1], [8, 1]], 'the pack is its lowest queue id; no downloadId is its own row');
  assert.deepEqual(downloadsOf(q, 'mv', 1).map((d) => [d.row.id, d.n]), [[9, 1]]);
  assert.deepEqual(downloadsOf(q, 'tv', 3), []);
  assert.deepEqual(downloadsOf(queueVMs([{ id: 1, status: 'downloading' }], []), 'tv', 0), [], 'a record with no title id belongs to no sheet');
});

// ---------- v0.34: the exact aired gaps of unwatched shows (I-061) ----------

test('offGaps: the shows with an aired episode missing, specials aside; all only when the page held every record', () => {
  const rec = (seriesId: number, seasonNumber: number) => ({ id: seriesId * 100 + seasonNumber, seriesId, seasonNumber });
  const full = offGaps({ totalRecords: 3, records: [rec(1, 1), rec(2, 0), rec(3, 2)] })!;
  assert.deepEqual([...full.counts], [[1, 1], [3, 1]], 'season 0 never counts');
  assert.deepEqual([...offGaps({ totalRecords: 3, records: [rec(1, 1), rec(1, 2), rec(1, 0)] })!.counts], [[1, 2]], 'two episodes of one show, and a special');
  assert.equal(full.all, true);
  assert.equal(offGaps({ totalRecords: 2500, records: [rec(1, 1)] })!.all, false, 'more than one page');
  assert.equal(offGaps({ records: [rec(1, 1)] })!.all, false, 'no total: not known to be all');
  assert.deepEqual([...offGaps({ totalRecords: 0, records: [] })!.counts], []);
  assert.equal(offGaps('<html>'), null);
  assert.equal(offGaps(null), null);
});

test('gap with the exact answer: in it is a gap, outside a full one is none, else the counts guess', () => {
  const show = { id: 1, title: 'Robin', monitored: false, status: 'continuing', statistics: { episodeCount: 0, episodeFileCount: 0, totalEpisodeCount: 6 },
    seasons: [{ seasonNumber: 1, monitored: false, statistics: { episodeCount: 0, episodeFileCount: 0, totalEpisodeCount: 6 } }] } as Series;
  const vm = (off?: OffGaps, s: Series = show) => seriesVMs([s], [], [], 'Etc/GMT', off)[0];
  assert.equal(vm().gap, true, 'no answer yet: the counts, as before');
  // Its off season hasn't aired: the counts say gap, Sonarr says nothing has aired without a file
  assert.equal(vm({ counts: new Map(), all: true }).gap, false);
  assert.equal(chipOf(vm({ counts: new Map(), all: true }), false).label, 'Not watching', 'an exact answer of none never says "Not out yet"');
  assert.equal(vm({ counts: new Map(), all: false }).gap, true, 'a full page: the counts decide');
  // An ended show whose old gap the counts miss (files at least the episode count, a next date)
  const ended = { id: 2, title: 'Kai', monitored: false, status: 'ended', seasons: [{ seasonNumber: 1, monitored: false, statistics: { episodeCount: 0, episodeFileCount: 0, totalEpisodeCount: 6, nextAiring: '2030-01-01T00:00:00Z' } }] } as Series;
  assert.equal(vm(undefined, ended).gap, false);
  assert.equal(vm({ counts: new Map([[2, 1]]), all: true }, ended).gap, true);
  assert.equal(vm({ counts: new Map([[1, 1]]), all: true }, { ...show, monitored: true }).gap, false, 'a watched show ignores it');
  assert.equal(vm({ counts: new Map([[1, 1]]), all: true }, { ...show, status: 'upcoming' }).gap, false, 'upcoming stays upcoming');
});

test('the chip of an unwatched show (v0.38): how many aired episodes it lacks, when the answer is exact', () => {
  const show: Series = { id: 1, title: 'Robin', monitored: false, status: 'ended', statistics: { episodeCount: 0, episodeFileCount: 6, totalEpisodeCount: 12 } };
  const rec = (episode: number, seasonNumber = 2) => ({ id: episode, seriesId: 1, seasonNumber });
  const chip = (off: OffGaps | undefined, s: Series = show) => chipOf(seriesVMs([s], [], [], 'Etc/GMT', off)[0], false);
  const full = offGaps({ totalRecords: 3, records: [rec(1), rec(2), rec(3, 0)] })!;
  assert.deepEqual(chip(full), { kind: 'off', label: '2 missing' }, 'the quiet look, and the special left out');
  assert.equal(chip(undefined).label, 'Not watching', 'no answer yet, or a package from before v0.34');
  assert.equal(chip(offGaps({ totalRecords: 2500, records: [rec(1)] })!).label, 'Not watching', 'more records than one page: the count may be short');
  assert.equal(chip(offGaps({ totalRecords: 0, records: [] })!).label, 'Not watching');
  assert.equal(chip(full, { ...show, monitored: true }).label, 'All here', 'a watched show ignores it');
  const off = seriesVMs([show], [], [{ id: 1, seriesId: 1, status: 'paused' }], 'Etc/GMT', full)[0];
  assert.equal(chipOf(off, false).label, 'Paused', 'the queue comes first');
  assert.equal(movieVMs([{ id: 1, title: 'Kai', monitored: false, hasFile: false, isAvailable: true }], [])[0].gapCount, 0);
});

test('startPerson: the signed-in kid, else the house default, else Family', () => {
  const keys = ['person.kim', 'name:robin'];
  assert.equal(startPerson('person.kim', 'name:robin', keys), 'name:robin', 'the kid is on the list');
  assert.equal(startPerson('person.kim', 'name:ari', keys), 'person.kim', 'the kid is not on the list');
  assert.equal(startPerson('person.kim', null, keys), 'person.kim', 'no kid');
  assert.equal(startPerson(undefined, null, keys), '', 'no default');
  assert.equal(startPerson('person.gone', null, keys), '', 'a default no longer on the list');
  assert.equal(startPerson(undefined, 'name:robin', keys), 'name:robin');
});
