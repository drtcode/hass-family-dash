// TV & Movies: Sonarr and Radarr through fixed Home Assistant rest_commands (deploy/family_dash_arr.yaml, added
// by `install.sh --arr`). The keys stay in HA's secrets.yaml; the addresses are two input_text helpers an admin
// makes in Settings, the address in `unit_of_measurement` and "Accept self-signed certificate" in `pattern`, which
// only an admin can write (any signed-in user can set a helper's state). The browser only ever names a command and
// passes whole-number ids.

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
  sMissingOff: 'family_dash_sonarr_missing_off', // v0.34: aired episodes without a file that aren't watched
  sProfiles: 'family_dash_sonarr_profiles',
  sSearchMissing: 'family_dash_sonarr_search_missing',
  seriesSearch: 'family_dash_sonarr_series_search',
  episodeSearch: 'family_dash_sonarr_episode_search',
  movies: 'family_dash_radarr_movies',
  mQueue: 'family_dash_radarr_queue',
  mProfiles: 'family_dash_radarr_profiles',
  mSearchMissing: 'family_dash_radarr_search_missing',
  movieSearch: 'family_dash_radarr_movie_search',
  // v0.19: add, quality, library folders (re-run `install.sh --arr` to get these)
  sLookup: 'family_dash_sonarr_lookup',
  sRoots: 'family_dash_sonarr_rootfolders',
  sAdd: 'family_dash_sonarr_add',
  sSetProfile: 'family_dash_sonarr_set_profile',
  sTags: 'family_dash_sonarr_tags',
  mLookup: 'family_dash_radarr_lookup',
  mRoots: 'family_dash_radarr_rootfolders',
  mAdd: 'family_dash_radarr_add',
  mSetProfile: 'family_dash_radarr_set_profile',
  mTags: 'family_dash_radarr_tags',
  // v0.22: Watching (re-run `install.sh --arr`): a season's flag + its episodes; a movie's flag
  sSetSeason: 'family_dash_sonarr_set_season',
  sSetEpisodes: 'family_dash_sonarr_set_episodes',
  mSetMonitored: 'family_dash_radarr_set_monitored',
  // v0.24: Delete = mark for delete (re-run `install.sh --arr`): make the "delete" tag, add it to one show or movie
  sMakeDelTag: 'family_dash_sonarr_make_delete_tag',
  sMarkDelete: 'family_dash_sonarr_mark_delete',
  mMakeDelTag: 'family_dash_radarr_make_delete_tag',
  mMarkDelete: 'family_dash_radarr_mark_delete',
  // v0.32: Undo Delete (re-run `install.sh --arr`): take the "delete" tag off one show or movie
  sUndoDelete: 'family_dash_sonarr_undo_delete',
  mUndoDelete: 'family_dash_radarr_undo_delete',
  // v0.30: Replace (re-run `install.sh --arr`): drop one download from the client, blocklist that copy and search for another
  sReplace: 'family_dash_sonarr_replace',
  mReplace: 'family_dash_radarr_replace',
} as const;

/** Tags to pick from on Add (v0.19.1 package): only those an admin gave a display name. */
export const TAG_CMD: Record<ArrApp, ArrCmd> = { sonarr: ARR.sTags, radarr: ARR.mTags };

/** Per app: the two commands behind Delete. The title gets a tag and the dashboard hides it; no show or movie is removed from the library. */
export const DEL_CMDS: Record<ArrApp, { make: ArrCmd; mark: ArrCmd }> = {
  sonarr: { make: ARR.sMakeDelTag, mark: ARR.sMarkDelete },
  radarr: { make: ARR.mMakeDelTag, mark: ARR.mMarkDelete },
};

/** Per app: the one call behind Undo. Not part of DEL_CMDS, or Delete would vanish with a package from before v0.32. */
export const UNDO_CMD: Record<ArrApp, ArrCmd> = { sonarr: ARR.sUndoDelete, radarr: ARR.mUndoDelete };

/** Per app: the one call behind Replace on a Downloading row. It removes that download from the download client and blocklists the copy; nothing in the library is deleted. */
export const REPLACE_CMD: Record<ArrApp, ArrCmd> = { sonarr: ARR.sReplace, radarr: ARR.mReplace };

/** Per app: the commands behind Add and the quality switch. */
export const ADD_CMDS: Record<ArrApp, { lookup: ArrCmd; roots: ArrCmd; add: ArrCmd; setProfile: ArrCmd; profiles: ArrCmd }> = {
  sonarr: { lookup: ARR.sLookup, roots: ARR.sRoots, add: ARR.sAdd, setProfile: ARR.sSetProfile, profiles: ARR.sProfiles },
  radarr: { lookup: ARR.mLookup, roots: ARR.mRoots, add: ARR.mAdd, setProfile: ARR.mSetProfile, profiles: ARR.mProfiles },
};
export const appOf = (tab: ArrTab): ArrApp => (tab === 'tv' ? 'sonarr' : 'radarr');
export type ArrCmd = (typeof ARR)[keyof typeof ARR];

/** The address entries (v0.43.0), made by Settings: the address is their `unit_of_measurement`. */
export const ARR_ADDRESS: Record<ArrApp, string> = { sonarr: 'input_text.family_dash_sonarr_address', radarr: 'input_text.family_dash_radarr_address' };

const ADDRESS_ITEM: Record<ArrApp, { name: string; icon: string }> = {
  sonarr: { name: 'Family dash Sonarr address', icon: 'mdi:television-classic' },
  radarr: { name: 'Family dash Radarr address', icon: 'mdi:movie-open-outline' },
};

/** The address entry's `pattern` once an admin ticks "Accept self-signed certificate" (the package checks the same text). */
export const SELF_SIGNED = 'self-signed|.*';
export const arrSelfSigned = (h: Hass, app: ArrApp): boolean => h.states[ARR_ADDRESS[app]]?.attributes?.pattern === SELF_SIGNED;

/** The switch of a package from before v0.45.0, which any signed-in user could turn on. */
export const ARR_INSECURE: Record<ArrApp, string> = { sonarr: 'input_boolean.family_dash_sonarr_insecure', radarr: 'input_boolean.family_dash_radarr_insecure' };

/** A package from before v0.45.0 is loaded. After the restart Home Assistant keeps a removed helper as `unavailable`. */
export function arrOldPackage(h: Hass, app: ArrApp): boolean {
  const state = h.states[ARR_INSECURE[app]]?.state;
  return state === 'on' || state === 'off';
}

/** The package has the `_insecure` twins (v0.18.1). */
export const arrHasTwins = (h: Hass, app: ArrApp): boolean =>
  `${app === 'sonarr' ? ARR.series : ARR.movies}_insecure` in (h.services?.rest_command ?? {});

/** The rest_command to call: the _insecure twin when the certificate isn't to be checked. An old package still follows its switch. */
export function arrCmdName(h: Hass, cmd: ArrCmd): string {
  const app: ArrApp = cmd.startsWith('family_dash_radarr_') ? 'radarr' : 'sonarr';
  const twin = `${cmd}_insecure`;
  const skip = arrOldPackage(h, app) ? h.states[ARR_INSECURE[app]].state === 'on' : arrSelfSigned(h, app);
  return skip && twin in (h.services?.rest_command ?? {}) ? twin : cmd;
}

/** http(s)://host[:port][/path], without a trailing slash; null for anything else (the YAML template agrees). */
export function arrUrl(raw: string | undefined | null): string | null {
  const u = String(raw ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?(\/(?![.]+(\/|$))[A-Za-z0-9._~-]+)*$/.test(u) ? u : null;
}

/** The saved address, which the package calls; null when there's none or it isn't one. */
export function arrAddress(h: Hass, app: ArrApp): string | null {
  return arrUrl(h.states[ARR_ADDRESS[app]]?.attributes?.unit_of_measurement as string | undefined);
}

/**
 * Make, change or clear an app's address entry: the address and the self-signed tick. An update replaces every field,
 * so it reads the entry first and sends both, the changed one and the one that was there. Without an address there is
 * no tick, and the tick alone never makes an entry. Admins only in Home Assistant; errors go to the caller.
 */
export async function saveArrEntry(h: Hass, app: ArrApp, change: { url?: string; selfSigned?: boolean }): Promise<void> {
  const id = `family_dash_${app}_address`;
  const items = await h.callWS<Array<{ id: string; unit_of_measurement?: string; pattern?: string }>>({ type: 'input_text/list' });
  const was = items.find((i) => i.id === id);
  const url = change.url ?? was?.unit_of_measurement ?? '';
  const selfSigned = change.selfSigned ?? was?.pattern === SELF_SIGNED;
  const fields = { ...ADDRESS_ITEM[app], max: 255, ...(url ? { unit_of_measurement: url, ...(selfSigned ? { pattern: SELF_SIGNED } : {}) } : {}) };
  if (was) await h.callWS({ type: 'input_text/update', input_text_id: id, ...fields });
  else if (change.url) await h.callWS({ type: 'input_text/create', ...fields });
}

/** Per app: not installed (no package), no address yet, or ready. */
export type ArrSetup = 'missing' | 'noaddress' | 'ready';
export function arrSetup(h: Hass): Record<ArrApp, ArrSetup> {
  const rc = h.services?.rest_command ?? {};
  const one = (app: ArrApp, cmd: string): ArrSetup => (!(cmd in rc) ? 'missing' : arrAddress(h, app) ? 'ready' : 'noaddress');
  return { sonarr: one('sonarr', ARR.series), radarr: one('radarr', ARR.movies) };
}

/** An installed app whose package is from before v0.45.0 or lacks calls this dashboard makes: Settings (and its installer lines) ask for a new run. */
export function arrOld(h: Hass): boolean {
  const setup = arrSetup(h);
  return (['sonarr', 'radarr'] as ArrApp[]).some((a) => setup[a] !== 'missing' && (arrOldPackage(h, a) || !arrHasTwins(h, a) || !arrCanAdd(h, a) || !arrCanWatch(h, a) || !arrCanDelete(h, a) || !arrCanUndo(h, a) || (a === 'sonarr' && !arrCanMissOff(h))));
}

/** Which tabs this house has: ready, or (admins) installed with no address yet, to say where to set it. */
export function arrTabs(h: Hass, admin = false): { tv: boolean; mv: boolean } {
  const s = arrSetup(h);
  const show = (x: ArrSetup) => x === 'ready' || (admin && x === 'noaddress');
  return { tv: show(s.sonarr), mv: show(s.radarr) };
}

/** The Test button's answer. */
export async function arrStatus(h: Hass, app: ArrApp): Promise<string> {
  const cmd = app === 'sonarr' ? ARR.sStatus : ARR.mStatus;
  try {
    const r = await arrCall<{ version?: string }>(h, cmd);
    return `Connected ✓${r?.version ? ` (v${String(r.version).split('.').slice(0, 2).join('.')})` : ''}`;
  } catch (e) {
    const m = String((e as Error)?.message);
    if (/\b401\b/.test(m)) return 'Key wrong (401)';
    if (/ssl|certificate/i.test(m)) return 'Certificate not trusted';
    // Home Assistant doesn't say when a certificate is why. Only when the call threw (no answer) and checked it.
    const checked = !(e instanceof ArrError) && /^https:/i.test(arrAddress(h, app) ?? '') && arrCmdName(h, cmd) === cmd;
    return checked ? 'Can’t reach, or its certificate isn’t trusted' : 'Can’t reach';
  }
}

/** Ids these commands take; every one must be a whole number above 0. */
const ID_KEYS = ['series_id', 'movie_id', 'tvdb_id', 'tmdb_id', 'profile_id', 'season', 'tag_id', 'queue_id'] as const;

export class ArrError extends Error {}

/** The words for a failed call: a wrong key says so; anything else is "couldn't reach". */
export function arrMessage(app: ArrApp, e: unknown): string {
  const name = app === 'sonarr' ? 'Sonarr' : 'Radarr';
  const s = String((e as { message?: string })?.message ?? e ?? '');
  if (/\b401\b|unauthori[sz]ed/i.test(s)) return `${name} key is wrong (see DEPLOY)`;
  if (s === 'unexpected') return `${name} sent an answer that isn’t a list`;
  if (/^answered \d+/.test(s)) return `${name} isn’t answering (${s.replace('answered ', 'error ')})`;
  if (e instanceof ArrError) return s;
  return `Couldn’t reach ${name}`;
}

/** A list answer ([…] or {records: […]}); null when it isn't one (a proxy's login page, an error text). */
export function listOf<T>(x: unknown): T[] | null {
  if (Array.isArray(x)) return x as T[];
  const r = (x as { records?: unknown } | null)?.records;
  return Array.isArray(r) ? (r as T[]) : null;
}

/** How an app has been answering: misses in a row, since when, the last words, the last good answer. */
export interface ArrHealth { fails: number; since: number; msg: string; okAt: number }
export function nextHealth(prev: ArrHealth | undefined, err: string, now: number): ArrHealth {
  if (!err) return { fails: 0, since: 0, msg: '', okAt: now };
  return { fails: (prev?.fails ?? 0) + 1, since: prev?.fails ? prev.since : now, msg: err, okAt: prev?.okAt ?? 0 };
}
/** Down: two misses in a row (one blip isn't news). */
export const isDown = (x: ArrHealth | undefined): boolean => !!x && x.fails >= 2;
/** Add, Search for it, Delete and Replace are off while this app is down or the screen or Home Assistant is cut off (HA4): one rule, `health` being that app's own; `online` is false while cut. */
export const addOff = (health: ArrHealth | undefined, online: boolean): boolean => isDown(health) || !online;
/**
 * Why the list on screen is old, null when it isn't (HA4). `at` is `health.okAt` as the house's clock shows it, '' when there is none.
 * While the screen or Home Assistant is cut off the line on top says why, so only the age is left; else the app's own words and the age.
 */
export function staleWords(health: ArrHealth | undefined, cut: boolean, at: string): { why: string; age: string } | null {
  const age = at ? `Showing what was here at ${at}.` : '';
  if (cut) return age ? { why: '', age } : null;
  return isDown(health) ? { why: health!.msg, age } : null;
}
/** The Add sheet's note while adding is off: the app's own words (as the stale banner uses). '' while `online` is false: the line on top says why. */
export function addOffNote(health: ArrHealth | undefined, online: boolean): string {
  if (!online) return '';
  return isDown(health) ? `${(health!.msg || 'This app isn’t answering').replace(/[.\s]+$/, '')}. Adding is off until it’s back.` : '';
}

/** Call one command and return its JSON. Bad ids are never sent; a non-2xx answer is an ArrError. */
export async function arrCall<T = unknown>(h: Hass, cmd: ArrCmd, data: Record<string, unknown> = {}): Promise<T> {
  for (const k of ID_KEYS) if (k in data && !(Number.isInteger(data[k]) && (data[k] as number) > 0)) throw new ArrError('bad id');
  if ('episode_ids' in data) {
    const ids = data.episode_ids;
    if (!Array.isArray(ids) || !ids.length || !ids.every((n) => Number.isInteger(n) && n > 0)) throw new ArrError('bad id');
  }
  if ('tags' in data && !(Array.isArray(data.tags) && data.tags.every((n) => Number.isInteger(n) && n > 0))) throw new ArrError('bad id');
  if ('monitored' in data && typeof data.monitored !== 'boolean') throw new ArrError('bad value');
  if ('term' in data && !(typeof data.term === 'string' && data.term.trim() && data.term.length <= 100)) throw new ArrError('bad search');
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
  id: number; title: string; sortTitle?: string; year?: number; status?: string; network?: string; monitored?: boolean; nextAiring?: string;
  previousAiring?: string; qualityProfileId?: number; images?: Img[]; statistics?: { seasonCount?: number; episodeCount?: number; episodeFileCount?: number; totalEpisodeCount?: number };
  seasons?: Array<{ seasonNumber: number; monitored?: boolean; statistics?: { previousAiring?: string; nextAiring?: string; episodeCount?: number; episodeFileCount?: number; totalEpisodeCount?: number } }>; rootFolderPath?: string; path?: string; tags?: number[];
}
export interface Episode { id: number; seriesId: number; seasonNumber: number; episodeNumber: number; title?: string; airDateUtc?: string; hasFile?: boolean; monitored?: boolean }
export interface Missing { id: number; seriesId: number; seasonNumber?: number; episodeNumber?: number; title?: string; airDateUtc?: string }
export interface Movie {
  id: number; title: string; sortTitle?: string; year?: number; monitored?: boolean; hasFile?: boolean; isAvailable?: boolean; status?: string;
  runtime?: number; certification?: string; qualityProfileId?: number; images?: Img[]; rootFolderPath?: string; path?: string; tags?: number[];
  /** An 11-character YouTube video id, or empty. */
  youTubeTrailerId?: string;
}
export interface QueueItem {
  id: number; seriesId?: number; episodeId?: number; movieId?: number; title?: string; status?: string; trackedDownloadState?: string;
  size?: number; sizeleft?: number; timeleft?: string;
  /** `ok`, `warning` or `error`: with `importPending`, how a version without `importBlocked` says it can't add the download. */
  trackedDownloadStatus?: string;
  /** The download client's id for the download: a season pack is one queue record per episode, all with this one id. */
  downloadId?: string;
  series?: { title?: string }; episode?: { seasonNumber?: number; episodeNumber?: number; title?: string }; movie?: { title?: string };
}
export interface Profile { id: number; name: string }
export interface Tag { id: number; label: string }
export interface RootFolder { id?: number; path: string; accessible?: boolean; freeSpace?: number }
/** A search result (series/lookup, movie/lookup): id > 0 means it's already in the library. */
export interface Lookup {
  id?: number; tvdbId?: number; tmdbId?: number; title: string; year?: number; certification?: string;
  images?: Img[]; remotePoster?: string; overview?: string; network?: string; studio?: string; runtime?: number;
  /** Radarr's lookup only: an 11-character YouTube video id, or empty. */
  youTubeTrailerId?: string;
}

/** Paged answers ({records}) or a plain list. */
export const records = <T>(x: unknown): T[] => (Array.isArray(x) ? x : Array.isArray((x as { records?: unknown })?.records) ? (x as { records: T[] }).records : []) as T[];

// ---------- the library ----------

export interface ShowVM {
  kind: ArrTab; id: number; title: string; sub: string; poster: string; mono: string;
  missing: number; soon: boolean;
  /** What its downloads are doing, as one state (bestState); '' when nothing of it is in the queue. */
  queue: QueueState | '';
  /** An unwatched show's aired episodes without a file, when the unwatched-missing call answered in full (v0.38); else 0. Movies: 0. */
  gapCount: number;
  /** Not watched by Sonarr or Radarr, and not everything is here (v0.28): the chip says "Not watching", not "All here". */
  unwatched: boolean;
  /** Sonarr's series flag or Radarr's movie flag (a reply without one counts as watched). The Watching filter reads this, never `unwatched`. */
  monitored: boolean;
  /** Not watched, and something that is out has no file (v0.32): Missing only with Watching off lists these. */
  gap: boolean;
  /** A–Z: the sort key (sortKey(title)); search: the folded title and the app's own sortTitle. */
  key: string; fold: string; alt: string;
}

// ---------- finding a title: search and A–Z (v0.21) ----------

const LIGATURES: Record<string, string> = { 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'ł': 'l', 'đ': 'd' };
/** For matching and sorting: no accents, lower case, ß → ss (and the like), punctuation as spaces. */
export function fold(s: string | undefined | null): string {
  return String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[ßæœøłđ]/g, (c) => LIGATURES[c])
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
/** The A–Z key: the folded title without a leading "the", "a" or "an" (kept when nothing else would be left). */
export function sortKey(title: string): string {
  const f = fold(title);
  const rest = f.replace(/^(the|a|an) /, '');
  return rest || f;
}
/** The letter a key files under; anything else (a digit, another script) is '#'. */
export const bucket = (key: string): string => (/^[a-z]/.test(key) ? key[0] : '#');
/** Every word typed is in the title (or the app's sortTitle), ignoring accents and case. Empty: everything. */
export function filterShows(list: ShowVM[], q: string): ShowVM[] {
  const words = fold(q).split(' ').filter(Boolean);
  if (!words.length) return list;
  return list.filter((s) => words.every((w) => s.fold.includes(w) || s.alt.includes(w)));
}
/** The letters with at least one title, '#' first. */
export function letters(list: ShowVM[]): string[] {
  const have = new Set(list.map((s) => bucket(s.key)));
  return AZ.filter((l) => have.has(l));
}
export const AZ = ['#', ...'abcdefghijklmnopqrstuvwxyz'];
const vmText = (title: string, sortTitle?: string) => ({ key: sortKey(title), fold: fold(title), alt: fold(sortTitle) });

/** The poster's address. TMDB "original" files are huge, so ask for a poster-sized copy. Empty: none. */
export function posterOf(images: Img[] | undefined): string {
  const u = images?.find((i) => i.coverType === 'poster')?.remoteUrl ?? '';
  if (!/^https:\/\//.test(u)) return '';
  return u.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)original\//, '$1w342/');
}

/** Two letters for the placeholder: "The Quiet Valley" → "QV". */
export const mono = (t: string) => t.replace(/^the\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');

const shortDay = (iso: string, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric' }).format(new Date(iso));

/**
 * True when a show has a gap that Sonarr isn't filling because it isn't watched. "Missing" counts only watched
 * episodes, so without this a show with holes reads "All here" (v0.28).
 * - Show not watched: some regular episode has no file. Season 0 (specials) never counts. Sums the per-season counts
 *   when Sonarr sends them; else the series totals.
 * - Show watched: a regular season is not watched, has aired and lacks files.
 * A reply without these fields (older Sonarr) gives false, so the chip stays as before.
 */
export function notWatchedGap(s: Series): boolean {
  const regular = (s.seasons ?? []).filter((x) => x.seasonNumber >= 1);
  if (s.monitored === false) {
    const withStats = regular.filter((x) => x.statistics);
    if (withStats.length) {
      let have = 0, total = 0;
      for (const x of withStats) { have += x.statistics!.episodeFileCount ?? 0; total += x.statistics!.totalEpisodeCount ?? 0; }
      return have < total;
    }
    const st = s.statistics;
    const total = st?.totalEpisodeCount ?? st?.episodeCount;
    return st?.episodeFileCount !== undefined && total !== undefined && st.episodeFileCount < total;
  }
  return regular.some((x) => {
    const t = x.statistics;
    return x.monitored === false && !!t?.previousAiring && t.episodeFileCount !== undefined && t.totalEpisodeCount !== undefined && t.episodeFileCount < t.totalEpisodeCount;
  });
}

/**
 * True when an unwatched show has something out without its file (v0.32). Per regular season with counts: fewer files than
 * episodes, and either fewer files than the season's `episodeCount` or no `nextAiring`, so a season that has not started is not a
 * gap. Sonarr leaves episodes that aren't monitored out of `previousAiring` and `nextAiring`, so `previousAiring` can't say
 * whether an old season aired. Without season counts it falls back to notWatchedGap's answer.
 */
export function unwatchedGap(s: Series): boolean {
  const withStats = (s.seasons ?? []).filter((x) => x.seasonNumber >= 1 && x.statistics);
  if (!withStats.length) return notWatchedGap(s);
  return withStats.some((x) => {
    const t = x.statistics!;
    const files = t.episodeFileCount ?? 0;
    return files < (t.totalEpisodeCount ?? 0) && (files < (t.episodeCount ?? 0) || !t.nextAiring);
  });
}

/** What the unwatched-missing call says (v0.34): per show, how many aired episodes have no file. `all`: the page held every record. */
export interface OffGaps { counts: Map<number, number>; all: boolean }

/** Season 0 (specials) never counts, as in unwatchedGap: the call lists them too. null: not a paged or plain list. */
export function offGaps(answer: unknown): OffGaps | null {
  const list = listOf<Missing>(answer);
  if (!list) return null;
  const total = (answer as { totalRecords?: unknown }).totalRecords;
  const counts = new Map<number, number>();
  for (const m of list) if ((m?.seasonNumber ?? 0) >= 1 && Number.isInteger(m.seriesId)) counts.set(m.seriesId, (counts.get(m.seriesId) ?? 0) + 1);
  return { counts, all: typeof total === 'number' && list.length >= total };
}

/** The package has the unwatched-missing call (it came from v0.34). */
export function arrCanMissOff(h: Hass): boolean {
  return ARR.sMissingOff in (h.services?.rest_command ?? {});
}

/**
 * `off`: the exact answer for unwatched shows (offGaps). A show in it has a gap; one that isn't, in a full answer, has none;
 * with no answer yet, an older package or more records than one page, unwatchedGap guesses from the counts, as before v0.34.
 */
export function seriesVMs(series: Series[], missing: Missing[], queue: QueueItem[], tz: string, off?: OffGaps): ShowVM[] {
  const miss = new Map<number, number>();
  for (const m of missing) miss.set(m.seriesId, (miss.get(m.seriesId) ?? 0) + 1);
  const dl = queueStates(queue, 'seriesId');
  return series.map((s) => {
    const seasons = s.statistics?.seasonCount ?? 0;
    const ended = s.status === 'ended';
    const sub = [seasons ? `Season ${seasons}` : '', ended ? 'ended' : s.nextAiring ? shortDay(s.nextAiring, tz) : s.network ?? ''].filter(Boolean).join(' · ');
    const unwatched = s.monitored === false && s.status !== 'upcoming';
    const counted = unwatched && unwatchedGap(s); // from the counts: it also says which titles aren't "Not out yet"
    const gap = unwatched && (off?.counts.has(s.id) ? true : off?.all ? false : counted);
    const gapCount = s.monitored === false && off?.all ? off.counts.get(s.id) ?? 0 : 0; // a count that may be short is never shown
    return {
      kind: 'tv' as const, id: s.id, title: s.title, sub, poster: posterOf(s.images), mono: mono(s.title), ...vmText(s.title, s.sortTitle),
      missing: miss.get(s.id) ?? 0, queue: dl.get(s.id) ?? '', gapCount, soon: s.status === 'upcoming' || (s.statistics?.episodeCount === 0 && !ended && !counted && !gap), unwatched: notWatchedGap(s), monitored: s.monitored !== false, gap,
    };
  });
}

export const movieMissing = (m: Movie) => !!m.monitored && !m.hasFile && !!m.isAvailable;

export function movieVMs(movies: Movie[], queue: QueueItem[]): ShowVM[] {
  const dl = queueStates(queue, 'movieId');
  return movies.map((m) => {
    const soon = !m.hasFile && !m.isAvailable;
    const rt = m.runtime ? `${Math.floor(m.runtime / 60) ? `${Math.floor(m.runtime / 60)} h ` : ''}${String(m.runtime % 60).padStart(2, '0')}` : '';
    const sub = [m.year ? String(m.year) : '', soon ? (m.status === 'inCinemas' ? 'in cinemas' : 'not out yet') : rt].filter(Boolean).join(' · ');
    return { kind: 'mv' as const, id: m.id, title: m.title, sub, poster: posterOf(m.images), mono: mono(m.title), ...vmText(m.title, m.sortTitle), missing: movieMissing(m) ? 1 : 0, queue: dl.get(m.id) ?? '', gapCount: 0, soon, unwatched: m.monitored === false && !m.hasFile, monitored: m.monitored !== false, gap: m.monitored === false && !m.hasFile && !!m.isAvailable };
  });
}

export type SortMode = 'todo' | 'az';
const byKey = (a: ShowVM, b: ShowVM) => Number(bucket(b.key) === '#') - Number(bucket(a.key) === '#')
  || a.key.localeCompare(b.key, 'en', { sensitivity: 'base', numeric: true }) || a.title.localeCompare(b.title);
/**
 * To do first: in the queue, then the most missing, then the rest by title. A–Z: by sortKey, '#' first.
 * "Missing only" keeps those with something missing: what the app counts, or for an unwatched title its `gap`. `watching` (v0.29) is the Watching switch: true keeps the titles
 * the app watches (`monitored`), false keeps the others; undefined keeps all. It reads `monitored` only, never the
 * chip's `unwatched` flag, which also needs a missing file. The filters run before the sort.
 */
export function sortShows(list: ShowVM[], missingOnly = false, mode: SortMode = 'todo', watching?: boolean): ShowVM[] {
  return list.filter((s) => (!missingOnly || s.missing > 0 || s.gap) && (watching === undefined || s.monitored === watching))
    .sort(mode === 'az' ? byKey : (a, b) => Number(!!b.queue) - Number(!!a.queue) || b.missing - a.missing || a.title.localeCompare(b.title));
}

/**
 * Find's "N more with Watching off" (v0.32): the list is empty but the words match a title on the tab, hidden by a switch.
 * The first change that finds something wins: Watching the other way; Missing only off; both. null: no words, no title
 * matches at all, or the list has titles.
 */
export function hiddenMatches(all: ShowVM[], term: string, view: { watching: boolean; missOnly: boolean }): { n: number; words: string } | null {
  if (!fold(term)) return null;
  const hits = filterShows(all, term);
  const count = (missOnly: boolean, watching: boolean) => sortShows(hits, missOnly, 'todo', watching).length;
  if (!hits.length || count(view.missOnly, view.watching)) return null;
  const other = view.watching ? 'Watching off' : 'Watching on';
  const tries: Array<[boolean, boolean, string]> = [[view.missOnly, !view.watching, other]];
  if (view.missOnly) tries.push([false, view.watching, 'Missing only off'], [false, !view.watching, `${other} and Missing only off`]);
  for (const [missOnly, watching, how] of tries) {
    const n = count(missOnly, watching);
    if (n) return { n, words: `${n} more with ${how}` };
  }
  return null;
}

/** `dl`: a download that is moving (amber). `held`: one in the queue that isn't (the plain chip). */
export type ChipKind = 'dl' | 'held' | 'search' | 'miss' | 'soon' | 'off' | 'ok';
export function chipOf(s: ShowVM, searching: boolean): { kind: ChipKind; label: string } {
  if (s.queue) return { kind: queueActive(s.queue) ? 'dl' : 'held', label: queueWord(s.queue) };
  if (s.missing && searching) return { kind: 'search', label: 'Searching…' };
  if (s.missing) return { kind: 'miss', label: s.kind === 'mv' ? 'Missing' : `${s.missing} missing` };
  if (s.gapCount) return { kind: 'off', label: `${s.gapCount} missing` }; // the quiet look: Sonarr isn't looking for these
  if (s.soon) return { kind: 'soon', label: 'Not out yet' };
  if (s.unwatched) return { kind: 'off', label: 'Not watching' };
  return { kind: 'ok', label: 'All here' };
}

// ---------- the queue ----------

/** What one download is doing. Only `downloading` and `adding` move (see queueActive). `blocked`: done, but the app can't add it. */
export type QueueState = 'adding' | 'paused' | 'stuck' | 'failed' | 'offline' | 'waiting' | 'downloading' | 'blocked';
export interface QueueVM {
  key: string; title: string; what: string; pct: number; left: string; state: QueueState;
  /** The row's app, the app's queue id (for Replace), whether the download is being imported (no Replace then), and the client's id for it. */
  kind: ArrTab; id: number; importing: boolean; downloadId: string;
  /** The show's or movie's id (0 when the app didn't say). */
  item: number;
}

/** "00:12:34" or "1.02:03:04" → "12 min", "1 h 5 min", "26 h". */
export function timeLeft(s: string | undefined): string {
  const m = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)/.exec(s ?? '');
  if (!m) return '';
  const mins = (Number(m[1] ?? 0) * 24 + Number(m[2])) * 60 + Number(m[3]) + (Number(m[4]) > 0 ? 1 : 0);
  return mins < 60 ? `${Math.max(1, mins)} min` : `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}`;
}

/** The app's status, in any letter case, to what the row says. A status that isn't listed counts as downloading. */
const QUEUE_STATUS: Record<string, QueueState> = {
  paused: 'paused', stopped: 'paused', warning: 'stuck', failed: 'failed', downloadclientunavailable: 'offline', queued: 'waiting', delay: 'waiting',
};
/**
 * A download being imported is `adding`, whatever its status says; `blocked` when the app says it can't import it. A failed one
 * is `failed` even with nothing left to download.
 */
export function queueState(q: QueueItem): QueueState {
  const tracked = (q.trackedDownloadState ?? '').toLowerCase();
  if (tracked === 'importblocked' || (tracked === 'importpending' && /^(warning|error)$/i.test(q.trackedDownloadStatus ?? ''))) return 'blocked';
  if (tracked.includes('import')) return 'adding';
  if ((q.status ?? '').toLowerCase() === 'failed' || tracked.startsWith('failed')) return 'failed';
  if (q.size && q.sizeleft === 0) return 'adding';
  return QUEUE_STATUS[(q.status ?? '').toLowerCase()] ?? 'downloading';
}
export const queueActive = (state: QueueState) => state === 'downloading' || state === 'adding';
const QUEUE_WORDS = { adding: 'Adding…', paused: 'Paused', stuck: 'Stuck', failed: 'Failed', offline: 'Offline', waiting: 'Waiting', blocked: 'Can’t add' };
/** The word for a state outside the row, where `downloading` has no time left to show. */
export const queueWord = (state: QueueState): string => (state === 'downloading' ? 'Downloading' : QUEUE_WORDS[state]);

/** For a title or an episode with several downloads: the first of these wins, so it says "Paused" only when nothing is moving or about to. */
const BEST: QueueState[] = ['downloading', 'adding', 'waiting', 'paused', 'stuck', 'failed', 'offline', 'blocked'];
export const bestState = (states: QueueState[]): QueueState | '' => BEST.find((s) => states.includes(s)) ?? '';

/** The one state per show, movie or episode id (`by`) of the queue's records. A record without that id is left out. */
export function queueStates(queue: QueueItem[], by: 'seriesId' | 'movieId' | 'episodeId'): Map<number, QueueState> {
  const all = new Map<number, QueueState[]>();
  for (const q of queue) {
    const id = q[by];
    if (id) (all.get(id) ?? all.set(id, []).get(id)!).push(queueState(q));
  }
  return new Map([...all].map(([id, states]) => [id, bestState(states) as QueueState]));
}

/** The Downloading card's count: "3 active · 1 paused · 1 waiting". A count of 0 is left out. */
export function queueSummary(list: QueueVM[]): string {
  const parts: Array<[number, string]> = [
    [list.filter((x) => queueActive(x.state)).length, 'active'],
    ...(['paused', 'waiting', 'stuck', 'failed', 'offline', 'blocked'] as const).map((s): [number, string] => [list.filter((x) => x.state === s).length, s === 'blocked' ? 'can’t add' : s]),
  ];
  return parts.filter(([n]) => n).map(([n, word]) => `${n} ${word}`).join(' · ');
}

export function queueVMs(tv: QueueItem[], mv: QueueItem[]): QueueVM[] {
  const one = (q: QueueItem, kind: ArrTab): QueueVM => {
    const pct = q.size ? Math.max(0, Math.min(100, Math.round((1 - (q.sizeleft ?? q.size) / q.size) * 100))) : 0;
    const state = queueState(q);
    const importing = state === 'adding';
    const e = q.episode;
    return {
      key: `${kind}${q.id}`,
      title: (kind === 'tv' ? q.series?.title : q.movie?.title) ?? q.title ?? '',
      what: kind === 'mv' ? 'Movie' : e ? `S${e.seasonNumber} E${e.episodeNumber}${e.title ? ` · ${e.title}` : ''}` : '',
      pct: importing || state === 'blocked' ? 100 : pct, state, left: state === 'downloading' ? timeLeft(q.timeleft) || 'Starting' : QUEUE_WORDS[state],
      kind, id: q.id, importing, downloadId: typeof q.downloadId === 'string' ? q.downloadId : '', item: (kind === 'tv' ? q.seriesId : q.movieId) ?? 0,
    };
  };
  return [...tv.map((q) => one(q, 'tv')), ...mv.map((q) => one(q, 'mv'))]
    .sort((a, b) => Number(queueActive(b.state)) - Number(queueActive(a.state)) || b.pct - a.pct);
}

/** Replace's data: the queue id, a whole number above 0; else null (nothing is sent). */
export const replaceData = (id: unknown): { queue_id: number } | null => (Number.isInteger(id) && (id as number) > 0 ? { queue_id: id as number } : null);

/** How many rows are the one download `vm` is part of (a season pack is one row per episode). A row with no downloadId counts 1. */
export function sameDownload(list: QueueVM[], vm: QueueVM): number {
  return vm.downloadId ? Math.max(1, list.filter((x) => x.kind === vm.kind && x.downloadId === vm.downloadId).length) : 1;
}

/**
 * One title's downloads, for its sheet (v0.32): one row per download, so a season pack is one row with its episode count. The row
 * is the pack's lowest queue id, so it stays the same one however the queue sorts.
 */
export function downloadsOf(list: QueueVM[], kind: ArrTab, id: number): Array<{ row: QueueVM; n: number }> {
  const by = new Map<string, { row: QueueVM; n: number }>();
  for (const x of list) {
    if (x.kind !== kind || !id || x.item !== id) continue;
    const k = x.downloadId || x.key;
    const have = by.get(k);
    by.set(k, have ? { row: x.id < have.row.id ? x : have.row, n: have.n + 1 } : { row: x, n: 1 });
  }
  return [...by.values()];
}

/** The Downloading row's Replace button: the package has this app's call (it came from v0.30 or later). */
export function arrCanReplace(h: Hass, app: ArrApp): boolean {
  return REPLACE_CMD[app] in (h.services?.rest_command ?? {});
}

// ---------- the library's Watching, Missing only and order, per tab (v0.30, v0.32) ----------

/** The localStorage key: both switches and the order (v0.32) of both tabs, as one JSON object `{ tv: { watching, missOnly, sort }, mv: { … } }`. */
export const LIB_KEY = 'family-dash-library';
export interface LibView { watching: boolean; missOnly: boolean; sort: SortMode }
export const LIB_DEFAULT: Record<ArrTab, LibView> = { tv: { watching: true, missOnly: false, sort: 'todo' }, mv: { watching: true, missOnly: false, sort: 'todo' } };
/** The stored switches and order. Bad JSON, a missing tab or a field with any other value falls back to that field's default. */
export function readLibView(raw: string | null | undefined): Record<ArrTab, LibView> {
  let o: Record<string, Record<string, unknown> | null> = {};
  try { const j = JSON.parse(raw ?? ''); if (j && typeof j === 'object') o = j; } catch { /* no memory yet, or bad JSON */ }
  const one = (t: ArrTab): LibView => {
    const x = o[t] && typeof o[t] === 'object' ? o[t]! : {};
    return {
      watching: typeof x.watching === 'boolean' ? x.watching : LIB_DEFAULT[t].watching,
      missOnly: typeof x.missOnly === 'boolean' ? x.missOnly : LIB_DEFAULT[t].missOnly,
      sort: x.sort === 'todo' || x.sort === 'az' ? x.sort : LIB_DEFAULT[t].sort,
    };
  };
  return { tv: one('tv'), mv: one('mv') };
}

// ---------- a show's seasons (its sheet) ----------

export interface SeasonVM {
  n: number; name: string; have: string; pct: number; missing: Array<{ id: number; ep: string; name: string; aired: string }>; next?: string;
  /** Watching: Sonarr's season flag; without one, whether any of its episodes is monitored. */
  watching: boolean;
}

export function seasonsVM(eps: Episode[], now: Date, tz: string, flags?: Series['seasons']): { seasons: SeasonVM[]; missingIds: number[]; next: string } {
  const by = new Map<number, Episode[]>();
  for (const e of eps) if (e.seasonNumber > 0) (by.get(e.seasonNumber) ?? by.set(e.seasonNumber, []).get(e.seasonNumber)!).push(e);
  const aired = (e: Episode) => !!e.airDateUtc && Date.parse(e.airDateUtc) <= now.getTime();
  const missingIds: number[] = [];
  // Newest season first: that's the one people are watching.
  const seasons = [...by.entries()].sort(([a], [b]) => b - a).map(([n, list]) => {
    list.sort((a, b) => a.episodeNumber - b.episodeNumber);
    const have = list.filter((e) => e.hasFile).length;
    const out = list.filter(aired).length;
    const missing = list.filter((e) => e.monitored && !e.hasFile && aired(e))
      .map((e) => ({ id: e.id, ep: `E${e.episodeNumber}`, name: e.title ?? '', aired: shortDay(e.airDateUtc!, tz) }));
    missingIds.push(...missing.map((m) => m.id));
    const flag = flags?.find((f) => f.seasonNumber === n)?.monitored;
    return { n, watching: flag ?? list.some((e) => e.monitored), name: `Season ${n}`, have: out < list.length ? `${have} of ${out} aired` : `${have} of ${list.length}`, pct: list.length ? Math.round((have / Math.max(1, out || list.length)) * 100) : 0, missing };
  });
  const up = eps.filter((e) => e.seasonNumber > 0 && e.airDateUtc && !aired(e)).sort((a, b) => Date.parse(a.airDateUtc!) - Date.parse(b.airDateUtc!))[0];
  return { seasons, missingIds, next: up ? `${shortDay(up.airDateUtc!, tz)} · S${up.seasonNumber} E${up.episodeNumber}` : '' };
}

// ---------- adding (v0.19) ----------

/** The kids' limit: 0 nothing … 4 anything. Ratings are US film and TV (what Sonarr and Radarr report). */
export const LIMITS = ['Nothing', 'G · TV-Y, TV-G', 'PG · TV-PG', 'PG-13 · TV-14', 'Anything'] as const;
const LADDER: Record<string, number> = {
  'G': 1, 'TV-Y': 1, 'TV-G': 1,
  'PG': 2, 'TV-Y7': 2, 'TV-Y7-FV': 2, 'TV-PG': 2,
  'PG-13': 3, 'TV-14': 3,
  'R': 4, 'NC-17': 4, 'TV-MA': 4,
};
/** 1 (G) … 4 (R, TV-MA); null: unrated or a rating this doesn't know. */
export function ratingLevel(cert: string | undefined | null): number | null {
  const c = String(cert ?? '').trim().toUpperCase().replace(/\s+/g, '');
  return LADDER[c] ?? null;
}
export interface Kids { limit: number; find: boolean; unrated: boolean }
/** May a kid (kid-safe, no grown-up) add this? Unrated only when allowed. UI-only: HA doesn't enforce it. */
export function kidsMayAdd(cert: string | undefined, kids: Kids): boolean {
  if (kids.limit <= 0) return false;
  const lvl = ratingLevel(cert);
  return lvl === null ? kids.unrated : lvl <= kids.limit;
}

export interface FoundVM {
  key: string; ext: number; title: string; year: string; cert: string; poster: string; mono: string; inLib: number; sub: string;
  /** Radarr's youTubeTrailerId, movies only (Sonarr's lookup has none). Raw: previewOf checks it before it reaches a frame. */
  trailer?: string;
}
export function foundVMs(tab: ArrTab, list: Lookup[]): FoundVM[] {
  return list.slice(0, 20).map((x) => {
    const ext = Number(tab === 'tv' ? x.tvdbId : x.tmdbId) || 0;
    const poster = posterOf(x.images) || (/^https:\/\//.test(x.remotePoster ?? '') ? posterOf([{ coverType: 'poster', remoteUrl: x.remotePoster }]) : '');
    return {
      key: `${tab}${ext}`, ext, title: x.title, year: x.year ? String(x.year) : '', cert: (x.certification ?? '').trim(), poster, mono: mono(x.title),
      inLib: Number.isInteger(x.id) && (x.id as number) > 0 ? (x.id as number) : 0, sub: (tab === 'tv' ? x.network : x.studio) ?? '',
      ...(tab === 'mv' && typeof x.youTubeTrailerId === 'string' ? { trailer: x.youTubeTrailerId } : {}),
    };
  }).filter((v) => v.ext > 0 && v.title);
}

export type Monitor = 'firstSeason' | 'future' | 'all';
export type When = 'released' | 'now';
export type Quality = 'sd' | 'hd' | '4k';
export const QUALITY_LABEL: Record<Quality, string> = { sd: 'SD', hd: 'HD', '4k': '4K' };
export const MONITORS: Array<[Monitor, string]> = [['firstSeason', 'First season'], ['future', 'New episodes'], ['all', 'Every episode']];
export const WHENS: Array<[When, string]> = [['released', 'When it’s out'], ['now', 'Right away']];

/** A library folder: an absolute path (Linux or Windows), no control characters. */
export const rootOk = (p: unknown): p is string => typeof p === 'string' && p.length <= 255 && /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(p) && !/[\u0000-\u001f]/.test(p);

/** What the add command gets; throws (never sends) when something's off. */
export function addData(tab: ArrTab, f: FoundVM, o: { profile: number | undefined; root: string | undefined; monitor?: Monitor; when?: When; tags?: number[] }): Record<string, unknown> {
  if (!(Number.isInteger(f.ext) && f.ext > 0)) throw new ArrError('bad id');
  if (!(Number.isInteger(o.profile) && (o.profile as number) > 0)) throw new ArrError('No quality profile: set one in Settings → Movies & TV');
  if (!rootOk(o.root)) throw new ArrError('No library folder: set one in Settings → Movies & TV');
  const tags = [...new Set((o.tags ?? []).filter((n) => Number.isInteger(n) && n > 0))];
  const base = { title: f.title.slice(0, 200), profile_id: o.profile, root: o.root, ...(tags.length ? { tags } : {}) };
  return tab === 'tv'
    ? { tvdb_id: f.ext, ...base, monitor: MONITORS.some(([m]) => m === o.monitor) ? o.monitor : 'firstSeason' }
    : { tmdb_id: f.ext, ...base, when: o.when === 'now' ? 'now' : 'released' };
}

export type TagMode = 'optional' | 'preselect' | 'always';
/** Per app (Settings → Movies & TV): SD / HD / 4K profile ids, Family's (shared) library folder, each person's, named tags and how each behaves. */
export interface ArrAppCfg { sd?: number; hd?: number; uhd?: number; root?: string; folders?: Record<string, string>; tags?: Record<string, { name: string; mode: TagMode }> }

/** A person's key for folders: their person entity, or their name ("name:sam"). '' is Family (shared). */
export const personKey = (p: { entity?: string; name: string }): string =>
  p.entity ?? `name:${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}`;

/** Who an add starts on: the signed-in kid, else the house default, else Family (''). Only someone on the list. */
export function startPerson(want: string | undefined, kid: string | null, keys: string[]): string {
  return kid && keys.includes(kid) ? kid : want && keys.includes(want) ? want : '';
}

/** The folder for an add: that person's, else Family's, else the first; only a folder the app itself listed. */
export function folderFor(cfg: ArrAppCfg | undefined, person: string, roots: RootFolder[] | undefined): string | undefined {
  const ok = (roots ?? []).filter((r) => r.accessible !== false).map((r) => r.path);
  const want = [person ? cfg?.folders?.[person] : undefined, cfg?.root, ok[0]];
  return want.find((p): p is string => !!p && ok.includes(p));
}

/** The named tags still in the app's own list (none without the list: an older package, or not loaded). */
export function namedTags(cfg: ArrAppCfg | undefined, tags: Tag[] | undefined): Array<{ id: number; name: string; mode: TagMode }> {
  return (tags ?? []).flatMap((t) => {
    if (isDeleteTag(t)) return []; // Delete's own tag is never a chip, an Always tag or a name on a title, even if the settings name it
    const c = cfg?.tags?.[String(t.id)];
    const name = c?.name?.trim();
    return name && Number.isInteger(t.id) && t.id > 0 ? [{ id: t.id, name, mode: c!.mode ?? 'optional' }] : [];
  });
}
/** The chips on Add: Optional and Pre-selected tags (Always ones are never shown). */
export const chipTags = (named: ReturnType<typeof namedTags>) => named.filter((t) => t.mode !== 'always');
/** What starts ticked on Add: the Pre-selected tags. */
export const preselected = (named: ReturnType<typeof namedTags>): number[] => named.filter((t) => t.mode === 'preselect').map((t) => t.id);
/** The tag ids an add sends: every Always tag plus the ticked chips, only ids in the app's list, once each. */
export function tagsToSend(named: ReturnType<typeof namedTags>, ticked: number[]): number[] {
  const ok = new Map(named.map((t) => [t.id, t.mode]));
  const always = named.filter((t) => t.mode === 'always').map((t) => t.id);
  return [...new Set([...always, ...ticked.filter((id) => ok.has(id) && ok.get(id) !== 'always')])];
}

const TIER_ORDER: Quality[] = ['sd', 'hd', '4k'];
/** The tiers this app offers, SD | HD | 4K: HD always (it falls back to the first profile); SD and 4K only when mapped. */
export function tiersFor(cfg: ArrAppCfg | undefined): Quality[] {
  return TIER_ORDER.filter((q) => q === 'hd' || (q === 'sd' ? cfg?.sd : cfg?.uhd));
}
/** The house default if this app offers it, else the nearest: HD, then SD, then 4K. */
export function defaultTier(house: Quality | undefined, cfg: ArrAppCfg | undefined): Quality {
  const offered = tiersFor(cfg);
  return [house ?? 'hd', 'hd', 'sd', '4k'].find((q): q is Quality => offered.includes(q as Quality)) ?? 'hd';
}
/** Which profile a tier means here; HD falls back to the first profile. */
export function profileFor(q: Quality, cfg: ArrAppCfg | undefined, profiles: Profile[] | undefined): number | undefined {
  return q === '4k' ? cfg?.uhd : q === 'sd' ? cfg?.sd : cfg?.hd ?? profiles?.[0]?.id;
}
/** Which tier an item is on, by its profile. A profile mapped to two tiers: the house default, then HD > SD > 4K. null: another profile. */
export function qualityOf(profileId: number | undefined, cfg: ArrAppCfg | undefined, house?: Quality): Quality | null {
  if (profileId == null) return null;
  const hits = TIER_ORDER.filter((q) => (q === 'sd' ? cfg?.sd : q === 'hd' ? cfg?.hd : cfg?.uhd) === profileId);
  return [house, 'hd', 'sd', '4k'].find((q): q is Quality => !!q && hits.includes(q as Quality)) ?? null;
}
/** One add's choices (the popover on a result). */
export interface AddOpt { person: string; monitor: Monitor; when: When; quality: Quality; tags: number[] }
/** What the Add sheet remembers from the last add while it stays open (null/absent: nothing yet). */
export interface AddMemory { person?: string | null; monitor?: Monitor; when?: When; quality?: Quality | null; tags?: number[] }
/**
 * The popover's starting picks: what was picked at the last add (while each is still valid), else the house's.
 * person: remembered if still on the list (or '' Family), else the house default if on the list, else Family.
 * quality: remembered if this app offers it, else the house default (or the nearest). tags: remembered ∩ the chips, else the Pre-selected.
 */
export function addDefaults(cfg: ArrAppCfg | undefined, named: ReturnType<typeof namedTags>, house: { person?: string; quality?: Quality },
  peopleKeys: string[], m: AddMemory = {}): AddOpt {
  const okPerson = (p: string | null | undefined): p is string => p === '' || (!!p && peopleKeys.includes(p));
  const chips = new Set(chipTags(named).map((t) => t.id));
  return {
    person: okPerson(m.person) ? m.person : okPerson(house.person) && house.person ? house.person : '',
    quality: m.quality && tiersFor(cfg).includes(m.quality) ? m.quality : defaultTier(house.quality, cfg),
    tags: m.tags ? m.tags.filter((id) => chips.has(id)) : preselected(named),
    monitor: MONITORS.some(([v]) => v === m.monitor) ? m.monitor! : 'firstSeason',
    when: m.when === 'now' ? 'now' : 'released',
  };
}
/** Does this add need a grown-up's PIN? Kid-safe and either above the kids' limit or not the default quality. Asked at the tap, every time. */
export function addNeedsPin(o: { kidSafe: boolean; cert: string | undefined; kids: Kids; quality: Quality; dflt: Quality }): boolean {
  return o.kidSafe && (!kidsMayAdd(o.cert, o.kids) || o.quality !== o.dflt);
}

/** The show sheet's Watching toggles: the package has the v0.22 commands (Sonarr needs both season calls). */
export function arrCanWatch(h: Hass, app: ArrApp): boolean {
  const rc = h.services?.rest_command ?? {};
  return (app === 'sonarr' ? [ARR.sSetSeason, ARR.sSetEpisodes] : [ARR.mSetMonitored]).every((c) => c in rc);
}

/** At most this many episode ids per set_episodes call (a long daily show is sent in parts). */
export const EPISODE_CHUNK = 250;
export const chunks = <T>(list: T[], n = EPISODE_CHUNK): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

// ---------- the show sheet (v0.22) ----------

const fmt = (iso: string | number, tz: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...o }).format(new Date(iso));
/** "7 pm", "7:30 pm" (minutes only when not :00). */
function hourOf(iso: string, tz: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.hour}${p.minute !== '00' ? `:${p.minute}` : ''} ${String(p.dayPeriod).toLowerCase()}`;
}
/**
 * A show's line under its title: "Sundays at 7 pm" (weekly: the last episode was 7 days before the next, ± 1 h),
 * "Next: Sun 7 pm" (within 8 days), "Back Mar 4" (later), "Ended", "Not out yet"; then "· N seasons". House time zone.
 */
export function airMeta(s: Series, now: Date, tz: string): string {
  const n = s.statistics?.seasonCount ?? 0;
  const seasons = n ? `${n} season${n === 1 ? '' : 's'}` : '';
  let when = '';
  if (s.status === 'ended') when = 'Ended';
  else if (s.nextAiring) {
    const next = Date.parse(s.nextAiring);
    const prev = s.previousAiring ? Date.parse(s.previousAiring) : NaN;
    if (Math.abs(next - prev - 7 * 86_400_000) <= 3_600_000) when = `${fmt(s.nextAiring, tz, { weekday: 'long' })}s at ${hourOf(s.nextAiring, tz)}`;
    else if (next - now.getTime() <= 8 * 86_400_000) when = `Next: ${fmt(s.nextAiring, tz, { weekday: 'short' })} ${hourOf(s.nextAiring, tz)}`;
    else when = `Back ${fmt(s.nextAiring, tz, { month: 'short', day: 'numeric' })}`;
  } else if (s.status === 'upcoming') when = 'Not out yet';
  return [when, seasons].filter(Boolean).join(' · ');
}
/** A movie's line: "2026 · 1 h 38 · PG". */
export function movieMeta(m: Movie): string {
  const rt = m.runtime ? `${Math.floor(m.runtime / 60) ? `${Math.floor(m.runtime / 60)} h ` : ''}${String(m.runtime % 60).padStart(2, '0')}` : '';
  return [m.year ? String(m.year) : '', rt, m.certification ?? ''].filter(Boolean).join(' · ');
}

/** A folder path for comparing: no trailing slash; Windows-style paths ignore case. */
const normPath = (p: string): string => { const t = p.replace(/[\\/]+$/, ''); return /^[A-Za-z]:|^\\\\/.test(t) ? t.toLowerCase() : t; };
/**
 * Whose folder an item is in: its rootFolderPath, else the longest library folder its path is inside (whole path
 * segments: /data/tv-kids/x is not in /data/tv). A person's folder → that person (the first listed); Family's (unset:
 * the app's first folder, as on Add) → ''; anything else → null (no chip, never a raw path).
 */
export function ownerOf(item: { rootFolderPath?: string; path?: string }, cfg: ArrAppCfg | undefined, roots: RootFolder[] | undefined, peopleKeys: string[]): string | null {
  let folder = item.rootFolderPath ? normPath(item.rootFolderPath) : '';
  if (!folder && item.path) {
    const p = normPath(item.path);
    folder = (roots ?? []).map((r) => normPath(r.path)).filter((r) => p === r || p.startsWith(`${r}/`) || p.startsWith(`${r}\\`)).sort((a, b) => b.length - a.length)[0] ?? '';
  }
  if (!folder) return null;
  const person = peopleKeys.find((k) => cfg?.folders?.[k] && normPath(cfg.folders[k]) === folder);
  if (person) return person;
  const family = cfg?.root ?? (roots ?? []).find((r) => r.accessible !== false)?.path; // unset: the app's first folder (as on Add)
  return family && normPath(family) === folder ? '' : null;
}
/** An item's tags as their display names, in Settings' order; unnamed tags never show. */
export function itemTags(ids: number[] | undefined, named: ReturnType<typeof namedTags>): string[] {
  const have = new Set(ids ?? []);
  return named.filter((t) => have.has(t.id)).map((t) => t.name);
}

/** The add sheet's and Settings' check: the package has the v0.19 commands. */
export function arrCanAdd(h: Hass, app: ArrApp): boolean {
  const rc = h.services?.rest_command ?? {};
  return Object.values(ADD_CMDS[app]).every((c) => c in rc);
}


// ---------- Delete (v0.24): tag the title "delete" and hide it; nothing is ever deleted ----------

/** The tag's label. Compared trimmed and case-insensitive, so a tag the PM made by hand ("Delete") works too. */
export const DELETE_TAG = 'delete';
export const isDeleteTag = (t: Tag | undefined): boolean => typeof t?.label === 'string' && t.label.trim().toLowerCase() === DELETE_TAG;

/**
 * The id of the app's "delete" tag from its tag list. `undefined`: the list failed or wasn't fetched (so say nothing about
 * the tag). `null`: the list loaded and has no such tag (the PM removed it, or it was never made). A number: its id.
 */
export function deleteTagId(tags: Tag[] | undefined): number | null | undefined {
  if (!Array.isArray(tags)) return undefined;
  return tags.find((t) => isDeleteTag(t) && Number.isInteger(t.id) && t.id > 0)?.id ?? null;
}

/** Both of this app's Delete calls are in the package (it came from v0.24 or later). */
export function arrCanDelete(h: Hass, app: ArrApp): boolean {
  const rc = h.services?.rest_command ?? {};
  return Object.values(DEL_CMDS[app]).every((c) => c in rc);
}

/**
 * The ids to hide: items of a freshly loaded list that carry the "delete" tag. `prev` (the ids hidden so far) stays when the
 * item list wasn't fetched this time (a queue-only reload) or failed, or when the tag list failed (`undefined`). A tag list
 * that loaded without the tag (`null`) hides nothing: the PM removed the tag, so everything shows again.
 */
export function deletedIds(list: Array<{ id: number; tags?: number[] }> | undefined, tagId: number | null | undefined, prev: number[]): number[] {
  if (!list || tagId === undefined) return prev;
  if (tagId === null) return [];
  return list.filter((x) => x.tags?.includes(tagId)).map((x) => x.id);
}

/** Undo's call is in the package (it came from v0.32 or later). */
export function arrCanUndo(h: Hass, app: ArrApp): boolean {
  return UNDO_CMD[app] in (h.services?.rest_command ?? {});
}

/**
 * `hidden` (a load's answer) plus the ids `now` gained since `before` was taken, minus the ids it lost since: what a Delete or an
 * Undo did while that load was in flight.
 */
export function changedSince(hidden: number[], before: number[], now: number[]): number[] {
  const had = new Set(before), cur = new Set(now);
  return [...new Set([...hidden, ...now.filter((id) => !had.has(id))])].filter((id) => !had.has(id) || cur.has(id));
}

/**
 * The rows of one app's "Marked for delete": the titles whose id is in `ids`, from `fresh` (a list just loaded) or from `prev`
 * when that list was not fetched or failed. Doubles drop by id; two titles with one name both stay. In A–Z order.
 */
export function markedVMs(prev: ShowVM[], fresh: ShowVM[] | undefined, ids: number[]): ShowVM[] {
  const want = new Set(ids);
  const byId = new Map((fresh ?? prev).filter((v) => want.has(v.id)).map((v) => [v.id, v]));
  return [...byId.values()].sort(byKey);
}

/**
 * The Marked for delete sheet's note under one app's heading while Undo is off ('' when it is on). `at`: when the rows were read, as the
 * house's clock shows it, '' when unknown. While `online` is false the line on top says why, so only the age is left.
 */
export function undoOffNote(health: ArrHealth | undefined, online: boolean, at: string): string {
  if (!addOff(health, online)) return '';
  const age = at ? `Showing what was here at ${at}.` : '';
  if (!online) return age;
  const why = (health!.msg || 'This app isn’t answering').replace(/[.\s]+$/, '');
  return [`${why}.`, age, 'Undo is off until it’s back.'].filter(Boolean).join(' ');
}

export interface ArrLib { series?: Series[]; missing?: Missing[]; off?: OffGaps; sQueue?: QueueItem[]; movies?: Movie[]; mQueue?: QueueItem[]; err?: string }
/** A copy of the library without the hidden shows and movies, and without their missing episodes and queue items. Applying it again changes nothing. */
export function hideDeleted(arr: ArrLib, hidden: { tv: number[]; mv: number[] }): ArrLib {
  const tv = new Set(hidden.tv), mv = new Set(hidden.mv);
  return {
    ...arr,
    ...(arr.series ? { series: arr.series.filter((x) => !tv.has(x.id)) } : {}),
    ...(arr.missing ? { missing: arr.missing.filter((x) => !tv.has(x.seriesId)) } : {}),
    ...(arr.sQueue ? { sQueue: arr.sQueue.filter((x) => !(x.seriesId != null && tv.has(x.seriesId))) } : {}),
    ...(arr.movies ? { movies: arr.movies.filter((x) => !mv.has(x.id)) } : {}),
    ...(arr.mQueue ? { mQueue: arr.mQueue.filter((x) => !(x.movieId != null && mv.has(x.movieId))) } : {}),
  };
}

/** Add's search results without the titles that are in the library but hidden (a result not in the library has inLib 0). */
export const visibleFound = (list: FoundVM[], hidden: number[]): FoundVM[] => list.filter((f) => !(f.inLib > 0 && hidden.includes(f.inLib)));

/** make_delete_tag's answer: the tag's id when it is an object with a whole-number id above 0 and the label "delete"; else null. */
export function newDeleteTag(x: unknown): number | null {
  const t = x as { id?: unknown; label?: unknown } | null;
  return t && typeof t === 'object' && Number.isInteger(t.id) && (t.id as number) > 0 && isDeleteTag({ id: t.id as number, label: String(t.label) }) ? (t.id as number) : null;
}
