// Dev harness: a made-up Sonarr and Radarr behind the dashboard's rest_commands (?arr=1, ?arr=tv, ?arr=mv, ?arr=401,
// ?arr=nourl: installed, no addresses yet; ?arrstatus=401|down|selfsigned: what Test finds (selfsigned: https addresses, and
// only the _insecure twin gets through); &arrold=1: a package from
// before v0.19, without add / quality; &arrold=019: v0.19.0, without the tag list; &arrtwins=0: before v0.18.1, without the _insecure twins;
// ?arr=big: about 120 more invented titles on each tab, for search and A–Z, some with a Radarr-style sortTitle;
// &arrold=021: v0.21, without the Watching calls; &arrold=023: v0.23, without the Delete calls).
// &arrold=044: a v0.44 package: every call, and the old self-signed switches (any &arrold= has them).
// As in a real house, a call without a valid address in the app's entry fails ("invalid:…"), and so does a new package's twin
// without the admin's tick.
// &arrold=032 (v0.34): a v0.32 package, everything but the unwatched-missing call (Undo stays). window.__ARR__.failOff = true makes that call fail.
// &arrdel=1: Delete (v0.24) has run before: a show (Backyard Rangers, with a missing episode and a queue item) and a movie
// (Clockwork Fox, with a queue item) already carry the "delete" tag (id 9), which exists in both apps; &arrdel=fail: both
// Delete calls answer 500. Without a flag, make_delete_tag adds {id: 9, label: 'delete'} and mark_delete adds the tag to the item.
// Undo (v0.32): undo_delete takes the tag off the item. &arrdel=undofail: as =1, and both undo calls answer 500.
// &arrold=031 (v0.32): a v0.31 package, everything but Undo. window.__ARR__.hold = 'series', 'movies' or 'episodes' holds the next such call only:
// its answer is a copy taken when the call is made, given when window.__ARR__.release() runs (a load still in flight during an Undo).
// Like Sonarr, a season's flag and its episodes' flags are separate: set_season changes only the season, set_episodes
// only the episodes, and wanted/missing counts monitored episodes of monitored series. A season-only "unwatch" leaves
// the missing episodes missing.
// &arrold=029 (v0.30): v0.29, without the Replace calls (so no Replace button on Downloading rows). &arrreplace=fail: both Replace calls answer 500.
// Replace removes a queue record, like Sonarr's and Radarr's DELETE /queue/{id}?removeFromClient=true&blocklist=true&skipRedownload=false: the
// whole download goes (a season pack is one record per episode, sharing one downloadId), and a second later a "Waiting" record for the same
// title appears with a new id. The Sonarr queue carries one two-episode pack (Rooftop Garden, S1 E1 and E2, downloadId "pack-1").
// window.__ARR__.queue holds the two queue arrays (a test can push an importing row, then call loadArr(false)); window.__ARR__.down = 'radarr' (or
// 'sonarr') takes only that app down, '1' both.
// &arrqueue=states (v0.37): one paused, stuck, failed and offline download, with titles that aren't in the library.
// &arrqueue=library (v0.38): the library's own titles in the queue. Paused: Backyard Rangers, Harbor Lights S2 E4, Clockwork Fox. Stuck: Harbor
// Lights S2 E5. Can't add (`importBlocked`): Planet Patrol's first missing episode and Sea of Lanterns.
// &arrunwatched=1 (v0.28): "Not watching" chips. Sea of Lanterns is not watched and has no file; Tiny Inventors (not watched) has 6 of
// 12 episodes; Kitchen Heroes (watched) has Season 1 not watched, aired, with 2 of its 6 episodes (its episode list agrees).
// &arrunaired=1 (v0.34, with &arrunwatched=1): one more unwatched show, Star Gazers, whose missing episodes haven't aired yet.
// Movies carry made-up youTubeTrailerId values (Sea of Lanterns "aaaaaaaaaa1"; Under the Old Oak "aaaaaaaaaa2" and PG-13; The Long Way Home none;
// Comet Summer a bad id), for the Preview button and its kid-safe lock. Radarr's lookup (Add's results) carries them too (v0.29): The Kite Festival
// "bbbbbbbbbb1" and Midnight Ferry "bbbbbbbbbb2" (PG-13: the kid-safe lock); Backyard Film Club and the rest have none, so their rows show no Preview.
// The Watching switch (v0.29) filters on the monitored flag: Tiny Inventors and Paper Boats are not monitored in every ?arr=1 library; &arrunwatched=1 adds
// one more unmonitored movie that has its file (Quiet Harvest), which has no chip ("All here") but is still in the Watching-off list.
// Titles are invented; posters use https://posters.example/ (tests route it; elsewhere the placeholder shows).
import { arrUrl, SELF_SIGNED } from '../arr';

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString();

const ADJ = ['Quiet', 'Golden', 'Little', 'Brave', 'Hidden', 'Silver', 'Windy', 'Lucky', 'Velvet', 'Paper', 'Copper', 'Sunny', 'Misty', 'Hollow', 'Jolly', 'Rusty', 'Yellow', 'Zippy', 'Upside', 'Xtra'];
const NOUN = ['Harbor', 'Meadow', 'Rocket', 'Lantern', 'Orchard', 'Island', 'Kettle', 'Canyon', 'Garden', 'Forest', 'Bridge', 'Comet', 'Village', 'Engine', 'Teapot', 'Wagon', 'Puzzle', 'Night', 'Ocean', 'Detectives'];
/** Invented titles for ?arr=big: articles, digits, accents and ligatures included. */
function bigTitles(n: number, seed = 0): string[] {
  const fixed = ['The Quiet Valley Returns', 'A Rocket for Two', 'An Orchard Year', '9 Lives', '10 Little Lanterns', 'Émile’s Garden', 'Œuvre Club', 'Ægir Bay', 'Straße der Kinder', 'The'];
  const out = [...fixed];
  for (let i = 0; out.length < n; i++) {
    const t = `${ADJ[(i + seed) % ADJ.length]} ${NOUN[(i + Math.floor(i / ADJ.length) * 3) % NOUN.length]}`;
    out.push(i % 9 === 0 ? `The ${t}` : i % 13 === 0 ? `A ${t}` : t);
  }
  return [...new Set(out)];
}
/** Radarr's own sortTitle: lower case, no leading article, no spaces or punctuation (search only; never the order). */
const radarrSort = (t: string) => t.toLowerCase().replace(/^(the|a|an) /, '').replace(/[^a-z0-9]/g, '');

/** Made-up trailer ids for the Preview button: valid shape, not real videos. The rest get "aaaaaaaaaa3" upward. */
const TRAILERS: Record<string, string> = {
  'Sea of Lanterns': 'aaaaaaaaaa1', 'Under the Old Oak': 'aaaaaaaaaa2', 'The Long Way Home': '', 'Comet Summer': 'not-an-id',
};

export function arrMock(mode: string, now: Date) {
  const t0 = now.getTime();
  const poster = (i: number) => (i % 3 === 2 ? [] : [{ coverType: 'poster', remoteUrl: `https://posters.example/${i}.svg` }]);
  const shows: Array<[string, number, string, string]> = [
    ['Harbor Lights', 2, 'continuing', 'Bluewater'], ['Backyard Rangers', 4, 'continuing', 'Kids One'], ['Moon Street Bakery', 1, 'ended', 'Bake TV'],
    ['Planet Patrol', 3, 'continuing', 'Kids One'], ['The Quiet Valley', 5, 'continuing', 'North'], ['Kitchen Heroes', 7, 'continuing', 'Bake TV'],
    ['Paper Boats', 1, 'upcoming', 'Bluewater'], ['North Ridge', 2, 'continuing', 'North'], ['Tiny Inventors', 2, 'ended', 'Kids One'],
    ['Lighthouse Kids', 1, 'continuing', 'Bluewater'], ['Snow Day Club', 3, 'ended', 'North'], ['Rooftop Garden', 1, 'continuing', 'Bake TV'],
  ];
  const unw = new URLSearchParams(location.search).get('arrunwatched') === '1';
  const unaired = unw && new URLSearchParams(location.search).get('arrunaired') === '1';
  if (unaired) shows.push(['Star Gazers', 1, 'continuing', 'North']);
  if (mode === 'big') shows.push(...bigTitles(110).map((t, i): [string, number, string, string] => [t, 1 + (i % 4), i % 5 ? 'continuing' : 'ended', 'Bluewater']));
  const series = shows.map(([title, seasons, status, network], i) => {
    const root = i % 3 === 1 ? '/data/tv-kids' : '/data/tv';
    const none = title === 'Star Gazers'; // not watched, nothing aired: no files, no nextAiring (Sonarr skips unwatched episodes)
    return {
      id: i + 1, title, ...(mode === 'big' && i % 4 === 1 ? { sortTitle: radarrSort(title) } : {}), status, network,
      monitored: i !== 8 && i !== 6 && !none, qualityProfileId: i % 2 ? 4 : 6, images: poster(i), // Tiny Inventors and Paper Boats: not watched
      nextAiring: status === 'continuing' && !none ? iso(t0 + (i + 1) * DAY + 19 * 3_600_000) : undefined,
      previousAiring: status === 'continuing' && i % 2 === 0 ? iso(t0 + (i + 1) * DAY + 19 * 3_600_000 - 7 * DAY) : undefined, // every other one weekly
      statistics: { seasonCount: seasons, episodeCount: status === 'upcoming' || none ? 0 : seasons * 6, episodeFileCount: none ? 0 : unw && i === 8 ? 6 : seasons * 6 },
      seasons: Array.from({ length: seasons }, (_, k) => ({
        seasonNumber: k + 1, monitored: !(unw && i === 5 && k === 0),
        // Sonarr's per-season counts (Kitchen Heroes only): Season 1 aired with 2 of 6, the rest complete but for the one not out yet
        ...(none ? { statistics: { episodeCount: 0, episodeFileCount: 0, totalEpisodeCount: 6 } } : {}),
        ...(unw && i === 5 ? { statistics: { previousAiring: iso(t0 - 60 * DAY), episodeFileCount: k === 0 ? 2 : k === seasons - 1 ? 5 : 6, totalEpisodeCount: 6 } } : {}),
      })),
      rootFolderPath: root, path: `${root}/${title}`, tags: i % 4 === 0 ? [1, 2] : i % 4 === 3 ? [2] : [],
    };
  });
  // Harbor Lights: S2 E4, E5 missing; Planet Patrol: 3 missing; North Ridge: 1. Built once per show, then kept (the flags change).
  type Ep = { id: number; seriesId: number; seasonNumber: number; episodeNumber: number; title: string; monitored: boolean; airDateUtc: string; hasFile: boolean };
  const delFlag = new URLSearchParams(location.search).get('arrdel');
  const marked = delFlag === '1' || delFlag === 'undofail'; // Delete has run before
  const epStore = new Map<number, Ep[]>();
  const eps = (sid: number): Ep[] => {
    if (!epStore.has(sid)) epStore.set(sid, makeEps(sid));
    return epStore.get(sid)!;
  };
  const makeEps = (sid: number): Ep[] => {
    const s = series[sid - 1];
    if (!s) return [];
    const out: Ep[] = [];
    for (let se = 1; se <= s.statistics.seasonCount; se++) for (let e = 1; e <= 6; e++) {
      const last = se === s.statistics.seasonCount;
      const future = (last && e === 6 && s.status === 'continuing') || s.title === 'Star Gazers';
      const missing = (sid === 1 && last && (e === 4 || e === 5)) || (sid === 4 && last && e >= 3 && e <= 5) || (sid === 8 && last && e === 2) || (marked && sid === 2 && last && e === 2);
      const kh = unw && sid === 6 && se === 1; // Kitchen Heroes, Season 1: not watched, 2 of 6 (the other 4 have no file)
      const ti = unw && sid === 9 && (se - 1) * 6 + e > 6; // Tiny Inventors: 6 of 12
      out.push({ id: sid * 1000 + se * 10 + e, seriesId: sid, seasonNumber: se, episodeNumber: e, title: `Episode ${e}`, monitored: !kh,
        airDateUtc: iso(future ? t0 + 3 * DAY : t0 - ((s.statistics.seasonCount - se) * 60 + (7 - e) * 7) * DAY), hasFile: !missing && !future && !ti && !(kh && e > 2) });
    }
    return out;
  };
  // wanted/missing (monitored=true): monitored episodes, aired, no file, of a monitored series. The season flag doesn't count.
  const missingNow = () => series.filter((s) => s.monitored).flatMap((s) => eps(s.id).filter((e) => e.monitored && !e.hasFile && Date.parse(e.airDateUtc) <= t0))
    .map((e) => ({ id: e.id, seriesId: e.seriesId, seasonNumber: e.seasonNumber, episodeNumber: e.episodeNumber, title: e.title, airDateUtc: e.airDateUtc }));
  // wanted/missing (monitored=false): aired, no file, and the episode or its show not watched.
  const missingOffNow = () => series.flatMap((s) => eps(s.id).filter((e) => !(s.monitored && e.monitored) && !e.hasFile && Date.parse(e.airDateUtc) <= t0))
    .map((e) => ({ id: e.id, seriesId: e.seriesId, seasonNumber: e.seasonNumber, episodeNumber: e.episodeNumber, airDateUtc: e.airDateUtc }));
  type QRec = { id: number; downloadId?: string; size: number; [k: string]: unknown };
  const sQueue: QRec[] = [
    { id: 1, seriesId: 2, episodeId: 2049, status: 'downloading', trackedDownloadState: 'downloading', size: 1000, sizeleft: 360, timeleft: '00:12:10', series: { title: 'Backyard Rangers' }, episode: { seasonNumber: 4, episodeNumber: 9, title: 'The Big Dig' }, downloadId: 'dl-sa' },
    { id: 2, seriesId: 5, episodeId: 5053, status: 'queued', size: 1000, sizeleft: 1000, series: { title: 'The Quiet Valley' }, episode: { seasonNumber: 5, episodeNumber: 3, title: 'Frost' }, downloadId: 'dl-sb' },
    // one season pack: a record per episode, one download (Replace drops them all)
    { id: 3, seriesId: 12, episodeId: 12011, status: 'downloading', trackedDownloadState: 'downloading', size: 1000, sizeleft: 500, timeleft: '00:20:00', series: { title: 'Rooftop Garden' }, episode: { seasonNumber: 1, episodeNumber: 1, title: 'Episode 1' }, downloadId: 'pack-1' },
    { id: 4, seriesId: 12, episodeId: 12012, status: 'downloading', trackedDownloadState: 'downloading', size: 1000, sizeleft: 500, timeleft: '00:20:00', series: { title: 'Rooftop Garden' }, episode: { seasonNumber: 1, episodeNumber: 2, title: 'Episode 2' }, downloadId: 'pack-1' },
  ];
  const films: Array<[string, number, boolean, boolean, string]> = [
    ['The Long Way Home', 2025, true, true, 'released'], ['Clockwork Fox', 2026, false, true, 'released'], ['Sea of Lanterns', 2026, false, true, 'released'],
    ['Little Big Storm', 2027, false, false, 'inCinemas'], ['Under the Old Oak', 2024, true, true, 'released'], ['Comet Summer', 2025, true, true, 'released'],
    ['The Paper Kite', 2023, true, true, 'released'], ['Ice Road Puppies', 2026, true, true, 'released'],
  ];
  if (unw) films.push(['Quiet Harvest', 2022, true, true, 'released']); // not watched, with its file: no chip, but off the Watching list
  if (mode === 'big') films.push(...bigTitles(115, 7).map((t, i): [string, number, boolean, boolean, string] => [t, 2000 + (i % 27), true, true, 'released']));
  const movies = films.map(([title, year, hasFile, isAvailable, status], i) => ({
    rootFolderPath: i % 3 === 2 ? '/data/movies-kids' : '/data/movies', path: `${i % 3 === 2 ? '/data/movies-kids' : '/data/movies'}/${title} (${year})`, tags: i % 2 ? [1] : [],
    id: i + 1, title, ...(mode === 'big' && i % 3 === 0 ? { sortTitle: radarrSort(title) } : {}), year, hasFile, isAvailable, status, monitored: !(unw && (title === 'Sea of Lanterns' || title === 'Quiet Harvest')), runtime: 88 + i * 4, certification: i % 3 ? 'PG' : 'G', qualityProfileId: 1, images: poster(i + 1),
    youTubeTrailerId: TRAILERS[title] ?? `aaaaaaaaaa${(i + 3) % 10}`,
    ...(title === 'Under the Old Oak' ? { certification: 'PG-13' } : {}), // above the kids' default limit: the kid-safe lock on Preview
  }));
  const mQueue: QRec[] = [{ id: 7, movieId: 2, status: 'downloading', trackedDownloadState: 'downloading', size: 1000, sizeleft: 690, timeleft: '00:38:00', movie: { title: 'Clockwork Fox' }, downloadId: 'dl-ma' }];
  // &arrqueue=states: one download of each kind that isn't moving, with titles of their own (no show or movie in the library).
  if (new URLSearchParams(location.search).get('arrqueue') === 'states') {
    const rec = (id: number, status: string, sizeleft: number, title: string) => ({ id, status, size: 1000, sizeleft, downloadId: `dl-st${id}`, trackedDownloadState: 'downloading', title });
    sQueue.push({ ...rec(21, 'paused', 600, 'Lantern Lane'), series: { title: 'Lantern Lane' }, episode: { seasonNumber: 2, episodeNumber: 4, title: 'Low Tide' } },
      { ...rec(22, 'warning', 750, 'Copper Kettle Club'), series: { title: 'Copper Kettle Club' }, episode: { seasonNumber: 1, episodeNumber: 6, title: 'Steam' } });
    mQueue.push({ ...rec(23, 'failed', 0, 'The Tin Whistle'), movie: { title: 'The Tin Whistle' } }, { ...rec(24, 'downloadClientUnavailable', 1000, 'Moss and Button'), movie: { title: 'Moss and Button' } });
  }
  // &arrqueue=library: the library's own titles in states that aren't moving, so posters and sheets have something to say.
  if (new URLSearchParams(location.search).get('arrqueue') === 'library') {
    const done = { status: 'completed', trackedDownloadState: 'importBlocked', trackedDownloadStatus: 'warning', size: 1000, sizeleft: 0 };
    const ep = (id: number, seriesId: number, episodeId: number, seasonNumber: number, episodeNumber: number) =>
      ({ id, seriesId, episodeId, series: { title: series[seriesId - 1].title }, episode: { seasonNumber, episodeNumber, title: `Episode ${episodeNumber}` }, downloadId: `dl-lib${id}` });
    const half = { size: 1000, sizeleft: 600, trackedDownloadState: 'downloading' };
    sQueue[0].status = 'paused'; // Backyard Rangers
    mQueue[0].status = 'paused'; // Clockwork Fox
    sQueue.push({ ...ep(31, 1, 1024, 2, 4), ...half, status: 'paused' }, { ...ep(32, 1, 1025, 2, 5), ...half, status: 'warning' }, { ...ep(33, 4, 4033, 3, 3), ...done });
    mQueue.push({ id: 34, movieId: 3, movie: { title: 'Sea of Lanterns' }, downloadId: 'dl-lib34', ...done });
  }
  // Tag lists per app, so make_delete_tag can add to them. &arrdel=1: the "delete" tag exists and Backyard Rangers and Clockwork Fox carry it.
  const sTags: Array<{ id: number; label: string }> = [{ id: 1, label: 'autostart' }, { id: 2, label: 'kids' }, { id: 5, label: 'upgrade-4k' }];
  const mTags: Array<{ id: number; label: string }> = [{ id: 1, label: 'autostart' }, { id: 3, label: 'kids' }];
  if (marked) {
    sTags.push({ id: 9, label: 'delete' }); mTags.push({ id: 9, label: 'delete' });
    series.find((x) => x.title === 'Backyard Rangers')!.tags.push(9);
    movies.find((x) => x.title === 'Clockwork Fox')!.tags.push(9);
  }
  let nextQueueId = 200;
  const st = { calls: [] as Array<[string, Record<string, unknown>]>, down: '' as string, failOff: false, queue: { sonarr: sQueue, radarr: mQueue }, hold: '' as '' | 'series' | 'movies' | 'episodes', release: () => {} };
  (window as any).__ARR__ = st;

  const tv = mode !== 'mv', mv = mode !== 'tv';
  const names = [
    ...(tv ? ['status', 'series', 'episodes', 'queue', 'missing', 'profiles', 'search_missing', 'series_search', 'episode_search'].map((n) => `family_dash_sonarr_${n}`) : []),
    ...(mv ? ['status', 'movies', 'queue', 'profiles', 'search_missing', 'movie_search'].map((n) => `family_dash_radarr_${n}`) : []),
  ];
  const version = new URLSearchParams(location.search).get('arrold');
  const old = version === '044' ? null : version; // v0.44 had every call
  const v19 = ['lookup', 'rootfolders', 'add', 'set_profile', ...(old === '019' ? [] : ['tags'])];
  if (old !== '1') names.push(
    ...(tv ? v19.map((n) => `family_dash_sonarr_${n}`) : []),
    ...(mv ? v19.map((n) => `family_dash_radarr_${n}`) : []),
  );
  if (!old || old === '023' || old === '029' || old === '031' || old === '032') names.push(...(tv ? ['family_dash_sonarr_set_season', 'family_dash_sonarr_set_episodes'] : []), ...(mv ? ['family_dash_radarr_set_monitored'] : [])); // v0.22
  if (!old || old === '029' || old === '031' || old === '032') names.push(...(tv ? ['family_dash_sonarr_make_delete_tag', 'family_dash_sonarr_mark_delete'] : []), ...(mv ? ['family_dash_radarr_make_delete_tag', 'family_dash_radarr_mark_delete'] : [])); // v0.24
  if (!old || old === '031' || old === '032') names.push(...(tv ? ['family_dash_sonarr_replace'] : []), ...(mv ? ['family_dash_radarr_replace'] : [])); // v0.30
  if (!old || old === '032') names.push(...(tv ? ['family_dash_sonarr_undo_delete'] : []), ...(mv ? ['family_dash_radarr_undo_delete'] : [])); // v0.32
  if (!old && tv) names.push('family_dash_sonarr_missing_off'); // v0.34
  // Search results: invented titles across the ratings, one already in the library.
  const img = (n: number) => [{ coverType: 'poster', remoteUrl: `https://posters.example/${n}.svg` }];
  const sFound = [
    { tvdbId: 9001, title: 'Puddle Jumpers', year: 2024, certification: 'TV-Y', network: 'Kids One', images: img(20) },
    { tvdbId: 9002, title: 'Garden Gnome Detectives', year: 2025, certification: 'TV-PG', network: 'Bluewater', images: img(21) },
    { tvdbId: 9003, title: 'Night Shift Harbor', year: 2023, certification: 'TV-14', network: 'North', images: img(22) },
    { tvdbId: 9004, title: 'Iron Coast', year: 2022, certification: 'TV-MA', network: 'North', images: [] },
    { tvdbId: 9005, title: 'The Pebble Report', year: 2026, certification: '', network: 'Web', images: [] },
    { id: 1, tvdbId: 8001, title: 'Harbor Lights', year: 2021, certification: 'TV-G', network: 'Bluewater', images: poster(0) },
  ];
  const mFound = [
    { tmdbId: 7001, title: 'The Kite Festival', year: 2025, certification: 'G', studio: 'Paper Moon', images: img(30), youTubeTrailerId: 'bbbbbbbbbb1' },
    { tmdbId: 7002, title: 'Owl Post', year: 2024, certification: 'PG', studio: 'Paper Moon', images: img(31) },
    { tmdbId: 7003, title: 'Midnight Ferry', year: 2026, certification: 'PG-13', studio: 'Northlight', images: img(32), youTubeTrailerId: 'bbbbbbbbbb2' },
    { tmdbId: 7004, title: 'Cold Harbor Heist', year: 2023, certification: 'R', studio: 'Northlight', images: [] },
    { tmdbId: 7005, title: 'Backyard Film Club', year: 2025, certification: '', studio: 'Indie', images: [] },
    { id: 1, tmdbId: 6001, title: 'The Long Way Home', year: 2025, certification: 'G', studio: 'Paper Moon', images: poster(1) },
  ];
  if (marked) { // the hidden titles also turn up in a search of the library (inLib), for the check that Add's results drop them
    sFound.push({ id: 2, tvdbId: 8002, title: 'Backyard Rangers', year: 2020, certification: 'TV-Y', network: 'Kids One', images: poster(1) });
    mFound.push({ id: 2, tmdbId: 6002, title: 'Clockwork Fox', year: 2026, certification: 'G', studio: 'Paper Moon', images: poster(2) });
  }
  const match = (list: Array<{ title: string }>, term: unknown) => {
    const t = String(term ?? '').toLowerCase().trim();
    return list.filter((x) => t === '*' || x.title.toLowerCase().includes(t));
  };
  const twins = new URLSearchParams(location.search).get('arrtwins') !== '0'; // &arrtwins=0: an older package without the _insecure calls
  const switches = !!version && twins; // the self-signed switches of a package from before v0.45
  const services = {
    rest_command: Object.fromEntries([...names, ...(twins ? names.map((n) => `${n}_insecure`) : [])].map((n) => [n, {}])),
    input_text: { set_value: {} }, ...(switches ? { input_boolean: { turn_on: {}, turn_off: {} } } : {}),
  };
  const insecure: Record<string, string> = switches ? { 'input_boolean.family_dash_sonarr_insecure': 'off', 'input_boolean.family_dash_radarr_insecure': 'off' } : {};
  // The address entries, saved unless ?arr=nourl. https under &arrstatus=selfsigned, so there's a certificate to check.
  const status = new URLSearchParams(location.search).get('arrstatus');
  const scheme = status === 'selfsigned' ? 'https' : 'http';
  const ADDRESS = { sonarr: `${scheme}://nas.local:8989`, radarr: `${scheme}://nas.local:7878` };
  const helpers: Record<string, { state: string; attributes: Record<string, unknown> }> = {};
  if (mode !== 'nourl') for (const app of ['sonarr', 'radarr'] as const) helpers[`input_text.family_dash_${app}_address`] = { state: 'unknown', attributes: { max: 255, unit_of_measurement: ADDRESS[app] } };
  type Entries = Record<string, { attributes: Record<string, unknown> }>;
  /** Home Assistant's input_text/list, create and update. The entry's state follows a moment after the answer, as there. */
  const ws = async (msg: Record<string, unknown>, admin: boolean, states: Entries, write: (id: string, p: Record<string, unknown>) => void) => {
    const items = Object.entries(states).flatMap(([entity, e]) => {
      const id = /^input_text\.(family_dash_\w+_address)$/.exec(entity)?.[1];
      return id ? [{ id, unit_of_measurement: e.attributes.unit_of_measurement, pattern: e.attributes.pattern }] : [];
    });
    if (msg.type === 'input_text/list') return items;
    if (!admin) throw { code: 'unauthorized', message: 'Unauthorized' };
    const { type, input_text_id, name, ...attributes } = msg;
    let id = String(input_text_id);
    if (type === 'input_text/create') id = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_');
    else if (type !== 'input_text/update' || !items.some((i) => i.id === id)) throw { code: 'not_found', message: `Unable to find input_text_id ${id}` };
    setTimeout(() => write(`input_text.${id}`, { entity_id: `input_text.${id}`, state: 'unknown', attributes: { ...attributes, friendly_name: name } }), 150);
    return { id, name, ...attributes };
  };

  /** A held call (window.__ARR__.hold): a copy of the answer as it was when the call was made, given at release(). */
  const held = <T>(which: 'series' | 'movies' | 'episodes', answer: T): T | Promise<T> => {
    if (st.hold !== which) return answer;
    st.hold = '';
    const copy = structuredClone(answer);
    return new Promise<T>((done) => { st.release = () => done(copy); });
  };

  async function call(called: string, data: Record<string, unknown>, states: Entries) {
    st.calls.push([called, data]);
    const twin = called.endsWith('_insecure');
    if (twin && !twins) throw new Error(`Action rest_command.${called} not found`);
    const service = called.replace(/_insecure$/, '');
    // where the package sends it: the app's entry, or nowhere (a new package's twin also needs the admin's tick)
    const entry = states[`input_text.family_dash_${service.includes('radarr') ? 'radarr' : 'sonarr'}_address`]?.attributes;
    const address = arrUrl(entry?.unit_of_measurement as string | undefined);
    const resource = (url: string) => new Error(`Client error occurred when calling resource "${url}/api/v3/"`);
    if (!address || (twin && !version && entry?.pattern !== SELF_SIGNED)) throw resource('invalid:');
    // an outage: &arrdown=1 (can't connect) or =html (a proxy's page with 200), or window.__ARR__.down at any time
    // 'sonarr' or 'radarr': only that app is down
    const down = st.down || new URLSearchParams(location.search).get('arrdown');
    const appDown = down === 'sonarr' || down === 'radarr' ? service.includes(down) : !!down;
    if (down === 'html') return { response: { status: 200, content: '<html><body>Sign in</body></html>', headers: {} } };
    if (down && appDown) throw new Error('Client error: Cannot connect to host nas.local:8989');
    // &arrstatus=selfsigned: only the _insecure twin gets through, and Home Assistant doesn't say it's the certificate
    if (status === 'selfsigned' && !twin) throw resource(address);
    if (!names.includes(service)) throw new Error(`Action rest_command.${service} not found`);
    if (mode === '401' || (service.endsWith('_status') && status === '401')) return { response: { status: 401, content: 'Unauthorized', headers: {} } };
    if (service.endsWith('_status') && status === 'down') throw new Error('Client error: Cannot connect to host');
    const ok = (content: unknown) => ({ response: { status: 200, content, headers: {} } });
    switch (service) {
      case 'family_dash_sonarr_status': return ok({ appName: 'Sonarr', version: '4.0.11.2680' });
      case 'family_dash_radarr_status': return ok({ appName: 'Radarr', version: '5.14.0.9383' });
      case 'family_dash_sonarr_series': return held('series', ok(series));
      case 'family_dash_sonarr_episodes': return held('episodes', ok(eps(Number(data.series_id))));
      case 'family_dash_sonarr_queue': return ok({ page: 1, pageSize: 500, totalRecords: sQueue.length, records: sQueue });
      case 'family_dash_sonarr_missing': { const missing = missingNow(); return ok({ page: 1, pageSize: 500, totalRecords: missing.length, records: missing }); }
      case 'family_dash_sonarr_missing_off': {
        if (st.failOff) return { response: { status: 500, content: 'error', headers: {} } };
        const off = missingOffNow();
        return ok({ page: 1, pageSize: 2000, totalRecords: off.length, records: off });
      }
      case 'family_dash_sonarr_profiles': return ok([{ id: 4, name: 'HD-1080p' }, { id: 6, name: 'HD - 720p/1080p' }, { id: 7, name: 'Ultra-HD' }, { id: 8, name: 'SD' }]);
      case 'family_dash_radarr_movies': return held('movies', ok(movies));
      case 'family_dash_radarr_queue': return ok({ page: 1, pageSize: 500, totalRecords: mQueue.length, records: mQueue });
      case 'family_dash_radarr_profiles': return ok([{ id: 1, name: 'HD-1080p' }, { id: 5, name: 'Ultra-HD' }, { id: 3, name: 'SD' }]);
      case 'family_dash_sonarr_lookup': return ok(match(sFound, data.term));
      case 'family_dash_radarr_lookup': return ok(match(mFound, data.term));
      case 'family_dash_sonarr_rootfolders': return ok([{ id: 1, path: '/data/tv', accessible: true }, { id: 2, path: '/data/tv-kids', accessible: true }, { id: 3, path: '/data/tv-grownups', accessible: true }]);
      case 'family_dash_radarr_rootfolders': return ok([{ id: 1, path: '/data/movies', accessible: true }, { id: 2, path: '/data/movies-kids', accessible: true }]);
      case 'family_dash_sonarr_tags': return ok(sTags);
      case 'family_dash_radarr_tags': return ok(mTags);
      // v0.24 Delete, as Sonarr and Radarr do it: POST /tag returns the tag that has the label, or makes it; the editor adds a tag to one item
      case 'family_dash_sonarr_make_delete_tag': case 'family_dash_radarr_make_delete_tag': {
        if (delFlag === 'fail') return { response: { status: 500, content: 'error', headers: {} } };
        const list = service.includes('sonarr') ? sTags : mTags;
        const have = list.find((x) => x.label === 'delete');
        if (have) return ok(have);
        const made = { id: 9, label: 'delete' };
        list.push(made);
        return { response: { status: 201, content: made, headers: {} } };
      }
      case 'family_dash_sonarr_mark_delete': case 'family_dash_radarr_mark_delete': {
        if (delFlag === 'fail') return { response: { status: 500, content: 'error', headers: {} } };
        const x = service.includes('sonarr') ? series.find((v) => v.id === data.series_id) : movies.find((v) => v.id === data.movie_id);
        if (!x || !(data.tag_id as number > 0)) return { response: { status: 400, content: 'bad', headers: {} } };
        if (!x.tags.includes(data.tag_id as number)) x.tags.push(data.tag_id as number);
        return ok([x]);
      }
      // v0.32 Undo: the editor takes a tag off one item
      case 'family_dash_sonarr_undo_delete': case 'family_dash_radarr_undo_delete': {
        if (delFlag === 'undofail') return { response: { status: 500, content: 'error', headers: {} } };
        const x = service.includes('sonarr') ? series.find((v) => v.id === data.series_id) : movies.find((v) => v.id === data.movie_id);
        if (!x || !(data.tag_id as number > 0)) return { response: { status: 400, content: 'bad', headers: {} } };
        x.tags = x.tags.filter((t) => t !== data.tag_id);
        return ok([x]);
      }
      case 'family_dash_sonarr_add': {
        const f = sFound.find((x) => x.tvdbId === data.tvdb_id);
        if (!f || series.some((x) => x.title === f.title)) return { response: { status: 400, content: [{ errorMessage: 'This series has already been added' }], headers: {} } };
        const id = series.length + 1;
        series.push({ id, title: f.title, status: 'continuing', network: f.network, monitored: true, qualityProfileId: Number(data.profile_id), images: f.images,
          nextAiring: undefined, previousAiring: undefined, statistics: { seasonCount: 1, episodeCount: 6, episodeFileCount: 0 },
          seasons: [{ seasonNumber: 1, monitored: true }], rootFolderPath: String(data.root), path: `${data.root}/${f.title}`, tags: (data.tags as number[] | undefined) ?? [] });
        return { response: { status: 201, content: { id, title: f.title }, headers: {} } };
      }
      case 'family_dash_radarr_add': {
        const f = mFound.find((x) => x.tmdbId === data.tmdb_id);
        if (!f || movies.some((x) => x.title === f.title)) return { response: { status: 400, content: [{ errorMessage: 'This movie has already been added' }], headers: {} } };
        const id = movies.length + 1;
        movies.push({ rootFolderPath: String(data.root), path: `${data.root}/${f.title}`, tags: (data.tags as number[] | undefined) ?? [], id, title: f.title, year: f.year, hasFile: false, isAvailable: true, status: 'released', monitored: true, runtime: 90, certification: f.certification, qualityProfileId: Number(data.profile_id), images: f.images, youTubeTrailerId: '' });
        return { response: { status: 201, content: { id, title: f.title }, headers: {} } };
      }
      case 'family_dash_sonarr_set_profile': { const x = series.find((v) => v.id === data.series_id); if (x) x.qualityProfileId = Number(data.profile_id); return ok([x]); }
      case 'family_dash_radarr_set_profile': { const x = movies.find((v) => v.id === data.movie_id); if (x) x.qualityProfileId = Number(data.profile_id); return ok([x]); }
      // v0.22 Watching, as Sonarr does it: the season flag alone, or the listed episodes alone; a movie's flag
      case 'family_dash_sonarr_set_season': {
        const x = series.find((v) => v.id === data.series_id);
        const se = x?.seasons.find((v) => v.seasonNumber === data.season);
        if (!x || !se || typeof data.monitored !== 'boolean') return { response: { status: 400, content: 'bad', headers: {} } };
        se.monitored = data.monitored;
        return { response: { status: 202, content: {}, headers: {} } };
      }
      case 'family_dash_sonarr_set_episodes': {
        const ids = new Set(data.episode_ids as number[]);
        const hit = series.flatMap((v) => eps(v.id)).filter((e) => ids.has(e.id));
        hit.forEach((e) => { e.monitored = data.monitored === true; });
        return { response: { status: 202, content: hit, headers: {} } };
      }
      case 'family_dash_radarr_set_monitored': { const x = movies.find((v) => v.id === data.movie_id); if (x) x.monitored = data.monitored === true; return ok([x]); }
      // v0.30 Replace, as the apps do it: the queue record and every record of the same download go; a "Waiting" copy comes back a second later
      case 'family_dash_sonarr_replace': case 'family_dash_radarr_replace': {
        if (new URLSearchParams(location.search).get('arrreplace') === 'fail') return { response: { status: 500, content: 'error', headers: {} } };
        const q = service.includes('sonarr') ? sQueue : mQueue;
        const hit = q.find((x) => x.id === data.queue_id);
        if (!hit) return { response: { status: 404, content: 'not found', headers: {} } };
        const gone = q.filter((x) => x === hit || x.downloadId === hit.downloadId);
        for (const x of gone) q.splice(q.indexOf(x), 1);
        window.setTimeout(() => {
          for (const x of gone) q.push({ ...x, id: nextQueueId++, status: 'queued', trackedDownloadState: undefined, sizeleft: x.size, timeleft: undefined, downloadId: `dl-new${nextQueueId}` });
        }, 1000);
        return ok({});
      }
      case 'family_dash_sonarr_episode_search': {
        // the first missing episode is found and starts downloading
        const id = (data.episode_ids as number[])[0];
        const e = missingNow().find((m) => m.id === id);
        if (e && !sQueue.some((q) => q.episodeId === id)) sQueue.push({ id: 100 + id, seriesId: e.seriesId, episodeId: id, status: 'downloading', trackedDownloadState: 'downloading', size: 1000, sizeleft: 990, timeleft: '00:30:00', series: { title: series[e.seriesId - 1].title }, episode: { seasonNumber: e.seasonNumber!, episodeNumber: e.episodeNumber!, title: e.title } });
        return ok({ id: 1, name: 'EpisodeSearch', status: 'queued' });
      }
      default: return ok({ id: 1, status: 'queued' });
    }
  }
  return { services, call, helpers, ws, insecure };
}
