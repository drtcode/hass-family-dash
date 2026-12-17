// TV & Movies: Sonarr and Radarr through fixed Home Assistant rest_commands (deploy/family_dash_arr.yaml, added
// by `install.sh --arr`). The keys stay in HA's secrets.yaml; the addresses are two input_text helpers an admin
// sets in Settings. The browser only ever names a command and passes whole-number ids.

import type { Hass } from './types.ts';

export type ArrApp = 'sonarr' | 'radarr';
export type ArrTab = 'tv' | 'mv';

/** The rest_commands this dashboard calls (all fixed paths; the YAML has no free-form URL or body). */
export const ARR = {
  sStatus: 'family_dash_sonarr_status',
  mStatus: 'family_dash_radarr_status',
  series: 'family_dash_sonarr_series',
  episodes: 'family_dash_sonarr_episodes',
  sQueue: 'family_dash_sonarr_queue',
  sMissing: 'family_dash_sonarr_missing',
  sProfiles: 'family_dash_sonarr_profiles',
  sSearchMissing: 'family_dash_sonarr_search_missing',
  seriesSearch: 'family_dash_sonarr_series_search',
  episodeSearch: 'family_dash_sonarr_episode_search',
  movies: 'family_dash_radarr_movies',
  mQueue: 'family_dash_radarr_queue',
  mProfiles: 'family_dash_radarr_profiles',
  mSearchMissing: 'family_dash_radarr_search_missing',
  movieSearch: 'family_dash_radarr_movie_search',
} as const;
export type ArrCmd = (typeof ARR)[keyof typeof ARR];

/** The helpers holding each app's address (set in Settings → Movies & TV). */
export const ARR_URL: Record<ArrApp, string> = { sonarr: 'input_text.family_dash_sonarr_url', radarr: 'input_text.family_dash_radarr_url' };

/** Each app's "Accept self-signed certificate" switch (input_boolean). On → the _insecure twin of every call (verify_ssl: false). */
export const ARR_INSECURE: Record<ArrApp, string> = { sonarr: 'input_boolean.family_dash_sonarr_insecure', radarr: 'input_boolean.family_dash_radarr_insecure' };

/** The rest_command to call: the _insecure twin while that app's switch is on and the package has it. */
export function arrCmdName(h: Hass, cmd: ArrCmd): string {
  const app: ArrApp = cmd.startsWith('family_dash_radarr_') ? 'radarr' : 'sonarr';
  const twin = `${cmd}_insecure`;
  return h.states[ARR_INSECURE[app]]?.state === 'on' && twin in (h.services?.rest_command ?? {}) ? twin : cmd;
}

/** http(s)://host[:port][/path], without a trailing slash; null for anything else (the YAML template agrees). */
export function arrUrl(raw: string | undefined | null): string | null {
  const u = String(raw ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?(\/(?![.]+(\/|$))[A-Za-z0-9._~-]+)*$/.test(u) ? u : null;
}

/** Per app: not installed (no package), no address yet, or ready. */
export type ArrSetup = 'missing' | 'noaddress' | 'ready';
export function arrSetup(h: Hass): Record<ArrApp, ArrSetup> {
  const rc = h.services?.rest_command ?? {};
  const one = (app: ArrApp, cmd: string): ArrSetup => (!(cmd in rc) ? 'missing' : arrUrl(h.states[ARR_URL[app]]?.state) ? 'ready' : 'noaddress');
  return { sonarr: one('sonarr', ARR.series), radarr: one('radarr', ARR.movies) };
}

/** Which tabs this house has: ready, or (admins) installed with no address yet, to say where to set it. */
export function arrTabs(h: Hass, admin = false): { tv: boolean; mv: boolean } {
  const s = arrSetup(h);
  const show = (x: ArrSetup) => x === 'ready' || (admin && x === 'noaddress');
  return { tv: show(s.sonarr), mv: show(s.radarr) };
}

/** The Test button's answer. */
export async function arrStatus(h: Hass, app: ArrApp): Promise<string> {
  try {
    const r = await arrCall<{ version?: string }>(h, app === 'sonarr' ? ARR.sStatus : ARR.mStatus);
    return `Connected ✓${r?.version ? ` (v${String(r.version).split('.').slice(0, 2).join('.')})` : ''}`;
  } catch (e) {
    const m = String((e as Error)?.message);
    return /\b401\b/.test(m) ? 'Key wrong (401)' : /ssl|certificate/i.test(m) ? 'Certificate not trusted' : 'Can’t reach';
  }
}

/** Ids these commands take; every one must be a whole number above 0. */
const ID_KEYS = ['series_id', 'movie_id'] as const;

export class ArrError extends Error {}

/** The words for a failed call: a wrong key says so; anything else is "couldn't reach". */
export function arrMessage(app: ArrApp, e: unknown): string {
  const name = app === 'sonarr' ? 'Sonarr' : 'Radarr';
  const s = String((e as { message?: string })?.message ?? e ?? '');
  if (/\b401\b|unauthori[sz]ed/i.test(s)) return `${name} key is wrong (see DEPLOY)`;
  if (e instanceof ArrError) return s;
  return `Couldn’t reach ${name}`;
}

/** Call one command and return its JSON. Bad ids are never sent; a non-2xx answer is an ArrError. */
export async function arrCall<T = unknown>(h: Hass, cmd: ArrCmd, data: Record<string, unknown> = {}): Promise<T> {
  for (const k of ID_KEYS) if (k in data && !(Number.isInteger(data[k]) && (data[k] as number) > 0)) throw new ArrError('bad id');
  if ('episode_ids' in data) {
    const ids = data.episode_ids;
    if (!Array.isArray(ids) || !ids.length || !ids.every((n) => Number.isInteger(n) && n > 0)) throw new ArrError('bad id');
  }
  const r = await h.callService('rest_command', arrCmdName(h, cmd), data, undefined, false, true);
  const res = (r?.response ?? r) as { status?: number; content?: unknown } | undefined;
  const status = Number(res?.status ?? 0);
  if (status === 401 || status === 403) throw new ArrError('401');
  if (!(status >= 200 && status < 300)) throw new ArrError(`answered ${status || 'nothing'}`);
  return res!.content as T;
}

// ---------- raw shapes (only the fields used) ----------

interface Img { coverType?: string; remoteUrl?: string }
export interface Series {
  id: number; title: string; year?: number; status?: string; network?: string; monitored?: boolean; nextAiring?: string;
  qualityProfileId?: number; images?: Img[]; statistics?: { seasonCount?: number; episodeCount?: number; episodeFileCount?: number };
}
export interface Episode { id: number; seriesId: number; seasonNumber: number; episodeNumber: number; title?: string; airDateUtc?: string; hasFile?: boolean; monitored?: boolean }
export interface Missing { id: number; seriesId: number; seasonNumber?: number; episodeNumber?: number; title?: string; airDateUtc?: string }
export interface Movie {
  id: number; title: string; year?: number; monitored?: boolean; hasFile?: boolean; isAvailable?: boolean; status?: string;
  runtime?: number; certification?: string; qualityProfileId?: number; images?: Img[];
}
export interface QueueItem {
  id: number; seriesId?: number; episodeId?: number; movieId?: number; title?: string; status?: string; trackedDownloadState?: string;
  size?: number; sizeleft?: number; timeleft?: string;
  series?: { title?: string }; episode?: { seasonNumber?: number; episodeNumber?: number; title?: string }; movie?: { title?: string };
}
export interface Profile { id: number; name: string }

/** Paged answers ({records}) or a plain list. */
export const records = <T>(x: unknown): T[] => (Array.isArray(x) ? x : Array.isArray((x as { records?: unknown })?.records) ? (x as { records: T[] }).records : []) as T[];

// ---------- the library ----------

export interface ShowVM {
  kind: ArrTab; id: number; title: string; sub: string; poster: string; mono: string;
  missing: number; downloading: boolean; soon: boolean;
}

/** The poster's address. TMDB "original" files are huge, so ask for a poster-sized copy. Empty: none. */
export function posterOf(images: Img[] | undefined): string {
  const u = images?.find((i) => i.coverType === 'poster')?.remoteUrl ?? '';
  if (!/^https:\/\//.test(u)) return '';
  return u.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)original\//, '$1w342/');
}

/** Two letters for the placeholder: "The Quiet Valley" → "QV". */
export const mono = (t: string) => t.replace(/^the\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');

const shortDay = (iso: string, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric' }).format(new Date(iso));

export function seriesVMs(series: Series[], missing: Missing[], queue: QueueItem[], tz: string): ShowVM[] {
  const miss = new Map<number, number>();
  for (const m of missing) miss.set(m.seriesId, (miss.get(m.seriesId) ?? 0) + 1);
  const dl = new Set(queue.map((q) => q.seriesId).filter(Boolean));
  return series.map((s) => {
    const seasons = s.statistics?.seasonCount ?? 0;
    const ended = s.status === 'ended';
    const sub = [seasons ? `Season ${seasons}` : '', ended ? 'ended' : s.nextAiring ? shortDay(s.nextAiring, tz) : s.network ?? ''].filter(Boolean).join(' · ');
    return {
      kind: 'tv' as const, id: s.id, title: s.title, sub, poster: posterOf(s.images), mono: mono(s.title),
      missing: miss.get(s.id) ?? 0, downloading: dl.has(s.id), soon: s.status === 'upcoming' || (s.statistics?.episodeCount === 0 && !ended),
    };
  });
}

export const movieMissing = (m: Movie) => !!m.monitored && !m.hasFile && !!m.isAvailable;

export function movieVMs(movies: Movie[], queue: QueueItem[]): ShowVM[] {
  const dl = new Set(queue.map((q) => q.movieId).filter(Boolean));
  return movies.map((m) => {
    const soon = !m.hasFile && !m.isAvailable;
    const rt = m.runtime ? `${Math.floor(m.runtime / 60) ? `${Math.floor(m.runtime / 60)} h ` : ''}${String(m.runtime % 60).padStart(2, '0')}` : '';
    const sub = [m.year ? String(m.year) : '', soon ? (m.status === 'inCinemas' ? 'in cinemas' : 'not out yet') : rt].filter(Boolean).join(' · ');
    return { kind: 'mv' as const, id: m.id, title: m.title, sub, poster: posterOf(m.images), mono: mono(m.title), missing: movieMissing(m) ? 1 : 0, downloading: dl.has(m.id), soon };
  });
}

/** Downloading first, then the most missing, then the rest by title. "Missing only" keeps those with something missing. */
export function sortShows(list: ShowVM[], missingOnly = false): ShowVM[] {
  return list.filter((s) => !missingOnly || s.missing > 0)
    .sort((a, b) => Number(b.downloading) - Number(a.downloading) || b.missing - a.missing || a.title.localeCompare(b.title));
}

export type ChipKind = 'dl' | 'search' | 'miss' | 'soon' | 'ok';
export function chipOf(s: ShowVM, searching: boolean): { kind: ChipKind; label: string } {
  if (s.downloading) return { kind: 'dl', label: 'Downloading' };
  if (s.missing && searching) return { kind: 'search', label: 'Searching…' };
  if (s.missing) return { kind: 'miss', label: s.kind === 'mv' ? 'Missing' : `${s.missing} missing` };
  if (s.soon) return { kind: 'soon', label: 'Not out yet' };
  return { kind: 'ok', label: 'All here' };
}

// ---------- the queue ----------

export interface QueueVM { key: string; title: string; what: string; pct: number; left: string; waiting: boolean }

/** "00:12:34" or "1.02:03:04" → "12 min", "1 h 5 min", "26 h". */
export function timeLeft(s: string | undefined): string {
  const m = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)/.exec(s ?? '');
  if (!m) return '';
  const mins = (Number(m[1] ?? 0) * 24 + Number(m[2])) * 60 + Number(m[3]) + (Number(m[4]) > 0 ? 1 : 0);
  return mins < 60 ? `${Math.max(1, mins)} min` : `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}`;
}

export function queueVMs(tv: QueueItem[], mv: QueueItem[]): QueueVM[] {
  const one = (q: QueueItem, kind: ArrTab): QueueVM => {
    const pct = q.size ? Math.max(0, Math.min(100, Math.round((1 - (q.sizeleft ?? q.size) / q.size) * 100))) : 0;
    const importing = /import/i.test(q.trackedDownloadState ?? '') || (q.size && q.sizeleft === 0);
    const waiting = !importing && /queued|delay|paused|warning/i.test(q.status ?? '');
    const e = q.episode;
    return {
      key: `${kind}${q.id}`,
      title: (kind === 'tv' ? q.series?.title : q.movie?.title) ?? q.title ?? '',
      what: kind === 'mv' ? 'Movie' : e ? `S${e.seasonNumber} E${e.episodeNumber}${e.title ? ` · ${e.title}` : ''}` : '',
      pct: importing ? 100 : pct, waiting, left: importing ? 'Adding…' : waiting ? 'Waiting' : timeLeft(q.timeleft) || 'Starting',
    };
  };
  return [...tv.map((q) => one(q, 'tv')), ...mv.map((q) => one(q, 'mv'))]
    .sort((a, b) => Number(a.waiting) - Number(b.waiting) || b.pct - a.pct);
}

// ---------- a show's seasons (its sheet) ----------

export interface SeasonVM { name: string; have: string; pct: number; missing: Array<{ id: number; ep: string; name: string; aired: string }>; next?: string }

export function seasonsVM(eps: Episode[], now: Date, tz: string): { seasons: SeasonVM[]; missingIds: number[]; next: string } {
  const by = new Map<number, Episode[]>();
  for (const e of eps) if (e.seasonNumber > 0) (by.get(e.seasonNumber) ?? by.set(e.seasonNumber, []).get(e.seasonNumber)!).push(e);
  const aired = (e: Episode) => !!e.airDateUtc && Date.parse(e.airDateUtc) <= now.getTime();
  const missingIds: number[] = [];
  const seasons = [...by.entries()].sort(([a], [b]) => a - b).map(([n, list]) => {
    list.sort((a, b) => a.episodeNumber - b.episodeNumber);
    const have = list.filter((e) => e.hasFile).length;
    const out = list.filter(aired).length;
    const missing = list.filter((e) => e.monitored && !e.hasFile && aired(e))
      .map((e) => ({ id: e.id, ep: `E${e.episodeNumber}`, name: e.title ?? '', aired: shortDay(e.airDateUtc!, tz) }));
    missingIds.push(...missing.map((m) => m.id));
    return { name: `Season ${n}`, have: out < list.length ? `${have} of ${out} aired` : `${have} of ${list.length}`, pct: list.length ? Math.round((have / Math.max(1, out || list.length)) * 100) : 0, missing };
  });
  const up = eps.filter((e) => e.seasonNumber > 0 && e.airDateUtc && !aired(e)).sort((a, b) => Date.parse(a.airDateUtc!) - Date.parse(b.airDateUtc!))[0];
  return { seasons, missingIds, next: up ? `${shortDay(up.airDateUtc!, tz)} · S${up.seasonNumber} E${up.episodeNumber}` : '' };
}
