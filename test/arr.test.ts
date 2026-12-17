import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARR, arrCall, arrMessage, arrTabs, chipOf, movieVMs, posterOf, queueVMs, records, seasonsVM, seriesVMs, sortShows, timeLeft, type ShowVM } from '../src/arr.ts';
import { readFileSync } from 'node:fs';

const hass = (reply: unknown, calls: unknown[] = [], services: Record<string, unknown> = {}) => ({
  services: { rest_command: services }, states: {}, config: { time_zone: 'Etc/GMT', unit_system: { temperature: '°C' } },
  async callService(...a: unknown[]) { calls.push(a); return reply; }, callApi: async () => null, callWS: async () => null,
}) as any;

test('tabs show only when their commands are installed', () => {
  assert.deepEqual(arrTabs(hass(null, [], {})), { tv: false, mv: false });
  assert.deepEqual(arrTabs(hass(null, [], { [ARR.series]: {} })), { tv: true, mv: false });
  assert.deepEqual(arrTabs(hass(null, [], { [ARR.movies]: {}, [ARR.series]: {} })), { tv: true, mv: true });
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
  const s = readFileSync('deploy/family_dash_sonarr.yaml', 'utf8');
  const r = readFileSync('deploy/family_dash_radarr.yaml', 'utf8');
  for (const y of [s, r]) {
    assert.ok(!/delete/i.test(y.replace(/^#.*$/gm, '')));
    assert.ok(!/api[_-]?key\s*[:=]\s*[^!\s]/i.test(y.replace(/^#.*$/gm, '').replace(/X-Api-Key: !secret \w+/g, '')));
    for (const m of y.matchAll(/payload: '(.*)'/g)) assert.ok(!/\{\{(?![^}]*\|\s*(int|map\("int"\)))/.test(m[1]) || /map\("int"\)/.test(m[1]), m[1]);
  }
  assert.match(s, /queue\?pageSize=500&includeSeries=true&includeEpisode=true/);
  assert.match(s, /wanted\/missing\?pageSize=500&includeSeries=true/);
  assert.match(r, /queue\?pageSize=500&includeMovie=true/);
  assert.match(s, /seriesId=\{\{ series_id \| int\(0\) \}\}/);
  for (const c of Object.values(ARR)) assert.ok((c.includes('sonarr') ? s : r).includes(`  ${c}:`), c);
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
  assert.deepEqual(v.seasons.map((s) => [s.name, s.have, s.missing.map((m) => m.ep)]), [['Season 1', '2 of 2', []], ['Season 2', '1 of 2 aired', ['E2']]]);
  assert.deepEqual(v.missingIds, [5]);
  assert.equal(v.next, 'Dec 24 · S2 E3');
});

test('a show with nothing typed stays typed', () => {
  const s: ShowVM = { kind: 'tv', id: 1, title: 'x', sub: '', poster: '', mono: 'X', missing: 0, downloading: false, soon: false };
  assert.equal(chipOf(s, true).label, 'All here');
});
