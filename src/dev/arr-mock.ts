// Dev harness: a made-up Sonarr and Radarr behind the dashboard's rest_commands (?arr=1, ?arr=tv, ?arr=mv, ?arr=401,
// ?arr=nourl: installed, no addresses yet; ?arrstatus=401|down: what Test finds).
// Titles are invented; posters use https://posters.example/ (tests route it; elsewhere the placeholder shows).

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString();

export function arrMock(mode: string, now: Date) {
  const t0 = now.getTime();
  const poster = (i: number) => (i % 3 === 2 ? [] : [{ coverType: 'poster', remoteUrl: `https://posters.example/${i}.svg` }]);
  const shows: Array<[string, number, string, string]> = [
    ['Harbor Lights', 2, 'continuing', 'Bluewater'], ['Backyard Rangers', 4, 'continuing', 'Kids One'], ['Moon Street Bakery', 1, 'ended', 'Bake TV'],
    ['Planet Patrol', 3, 'continuing', 'Kids One'], ['The Quiet Valley', 5, 'continuing', 'North'], ['Kitchen Heroes', 7, 'continuing', 'Bake TV'],
    ['Paper Boats', 1, 'upcoming', 'Bluewater'], ['North Ridge', 2, 'continuing', 'North'], ['Tiny Inventors', 2, 'ended', 'Kids One'],
    ['Lighthouse Kids', 1, 'continuing', 'Bluewater'], ['Snow Day Club', 3, 'ended', 'North'], ['Rooftop Garden', 1, 'continuing', 'Bake TV'],
  ];
  const series = shows.map(([title, seasons, status, network], i) => ({
    id: i + 1, title, status, network, monitored: i !== 8, qualityProfileId: i % 2 ? 4 : 6, images: poster(i),
    nextAiring: status === 'continuing' ? iso(t0 + (i + 1) * DAY) : undefined,
    statistics: { seasonCount: seasons, episodeCount: status === 'upcoming' ? 0 : seasons * 6, episodeFileCount: seasons * 6 },
  }));
  // Harbor Lights: S2 E5, E6 missing; Planet Patrol: 3 missing; North Ridge: 1.
  const eps = (sid: number) => {
    const s = series[sid - 1];
    const out = [];
    for (let se = 1; se <= s.statistics.seasonCount; se++) for (let e = 1; e <= 6; e++) {
      const last = se === s.statistics.seasonCount;
      const future = last && e === 6 && s.status === 'continuing';
      const missing = (sid === 1 && last && (e === 4 || e === 5)) || (sid === 4 && last && e >= 3 && e <= 5) || (sid === 8 && last && e === 2);
      out.push({ id: sid * 1000 + se * 10 + e, seriesId: sid, seasonNumber: se, episodeNumber: e, title: `Episode ${e}`, monitored: true,
        airDateUtc: iso(future ? t0 + 3 * DAY : t0 - ((s.statistics.seasonCount - se) * 60 + (7 - e) * 7) * DAY), hasFile: !missing && !future });
    }
    return out;
  };
  const missing = [1, 4, 8].flatMap((sid) => eps(sid).filter((e) => !e.hasFile && Date.parse(e.airDateUtc) <= t0))
    .map((e) => ({ id: e.id, seriesId: e.seriesId, seasonNumber: e.seasonNumber, episodeNumber: e.episodeNumber, title: e.title, airDateUtc: e.airDateUtc }));
  const sQueue = [
    { id: 1, seriesId: 2, episodeId: 2049, status: 'downloading', trackedDownloadState: 'downloading', size: 1000, sizeleft: 360, timeleft: '00:12:10', series: { title: 'Backyard Rangers' }, episode: { seasonNumber: 4, episodeNumber: 9, title: 'The Big Dig' } },
    { id: 2, seriesId: 5, episodeId: 5053, status: 'queued', size: 1000, sizeleft: 1000, series: { title: 'The Quiet Valley' }, episode: { seasonNumber: 5, episodeNumber: 3, title: 'Frost' } },
  ];
  const films: Array<[string, number, boolean, boolean, string]> = [
    ['The Long Way Home', 2025, true, true, 'released'], ['Clockwork Fox', 2026, false, true, 'released'], ['Sea of Lanterns', 2026, false, true, 'released'],
    ['Little Big Storm', 2027, false, false, 'inCinemas'], ['Under the Old Oak', 2024, true, true, 'released'], ['Comet Summer', 2025, true, true, 'released'],
    ['The Paper Kite', 2023, true, true, 'released'], ['Ice Road Puppies', 2026, true, true, 'released'],
  ];
  const movies = films.map(([title, year, hasFile, isAvailable, status], i) => ({
    id: i + 1, title, year, hasFile, isAvailable, status, monitored: true, runtime: 88 + i * 4, certification: i % 3 ? 'PG' : 'G', qualityProfileId: 1, images: poster(i + 1),
  }));
  const mQueue = [{ id: 7, movieId: 2, status: 'downloading', trackedDownloadState: 'downloading', size: 1000, sizeleft: 690, timeleft: '00:38:00', movie: { title: 'Clockwork Fox' } }];
  const st = { calls: [] as Array<[string, Record<string, unknown>]> };
  (window as any).__ARR__ = st;

  const tv = mode !== 'mv', mv = mode !== 'tv';
  const names = [
    ...(tv ? ['status', 'series', 'episodes', 'queue', 'missing', 'profiles', 'search_missing', 'series_search', 'episode_search'].map((n) => `family_dash_sonarr_${n}`) : []),
    ...(mv ? ['status', 'movies', 'queue', 'profiles', 'search_missing', 'movie_search'].map((n) => `family_dash_radarr_${n}`) : []),
  ];
  const twins = new URLSearchParams(location.search).get('arrtwins') !== '0'; // &arrtwins=0: an older package without the _insecure calls
  const services = {
    rest_command: Object.fromEntries([...names, ...(twins ? names.map((n) => `${n}_insecure`) : [])].map((n) => [n, {}])),
    input_text: { set_value: {} }, ...(twins ? { input_boolean: { turn_on: {}, turn_off: {} } } : {}),
  };
  const insecure: Record<string, string> = twins ? { 'input_boolean.family_dash_sonarr_insecure': 'off', 'input_boolean.family_dash_radarr_insecure': 'off' } : {};
  const urls: Record<string, string> = mode === 'nourl' ? {} : { 'input_text.family_dash_sonarr_url': 'http://nas.local:8989', 'input_text.family_dash_radarr_url': 'http://nas.local:7878' };
  const status = new URLSearchParams(location.search).get('arrstatus');

  async function call(called: string, data: Record<string, unknown>) {
    st.calls.push([called, data]);
    if (called.endsWith('_insecure') && !twins) throw new Error(`Action rest_command.${called} not found`);
    const service = called.replace(/_insecure$/, '');
    // &arrstatus=selfsigned: only the _insecure twin gets through
    if (status === 'selfsigned' && !called.endsWith('_insecure')) throw new Error('Client error: certificate verify failed: self-signed certificate');
    if (!names.includes(service)) throw new Error(`Action rest_command.${service} not found`);
    if (mode === '401' || (service.endsWith('_status') && status === '401')) return { response: { status: 401, content: 'Unauthorized', headers: {} } };
    if (service.endsWith('_status') && status === 'down') throw new Error('Client error: Cannot connect to host');
    const ok = (content: unknown) => ({ response: { status: 200, content, headers: {} } });
    switch (service) {
      case 'family_dash_sonarr_status': return ok({ appName: 'Sonarr', version: '4.0.11.2680' });
      case 'family_dash_radarr_status': return ok({ appName: 'Radarr', version: '5.14.0.9383' });
      case 'family_dash_sonarr_series': return ok(series);
      case 'family_dash_sonarr_episodes': return ok(eps(Number(data.series_id)));
      case 'family_dash_sonarr_queue': return ok({ page: 1, pageSize: 500, totalRecords: sQueue.length, records: sQueue });
      case 'family_dash_sonarr_missing': return ok({ page: 1, pageSize: 500, totalRecords: missing.length, records: missing });
      case 'family_dash_sonarr_profiles': return ok([{ id: 4, name: 'HD-1080p' }, { id: 6, name: 'HD - 720p/1080p' }]);
      case 'family_dash_radarr_movies': return ok(movies);
      case 'family_dash_radarr_queue': return ok({ page: 1, pageSize: 500, totalRecords: mQueue.length, records: mQueue });
      case 'family_dash_radarr_profiles': return ok([{ id: 1, name: 'HD-1080p' }]);
      case 'family_dash_sonarr_episode_search': {
        // the first missing episode is found and starts downloading
        const id = (data.episode_ids as number[])[0];
        const e = missing.find((m) => m.id === id);
        if (e && !sQueue.some((q) => q.episodeId === id)) sQueue.push({ id: 100 + id, seriesId: e.seriesId, episodeId: id, status: 'downloading', trackedDownloadState: 'downloading', size: 1000, sizeleft: 990, timeleft: '00:30:00', series: { title: series[e.seriesId - 1].title }, episode: { seasonNumber: e.seasonNumber!, episodeNumber: e.episodeNumber!, title: e.title } });
        return ok({ id: 1, name: 'EpisodeSearch', status: 'queued' });
      }
      default: return ok({ id: 1, status: 'queued' });
    }
  }
  return { services, call, urls, insecure };
}
