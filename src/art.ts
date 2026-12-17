// Art mode: public-domain paintings on the idle screen. Pure parts (schedule,
// URLs, parsing, picking) plus the two providers. Images are fetched at run time,
// never bundled; only the style term leaves the house.

import type { ArtCfg, ArtRate, ArtSource } from './settings.ts';
import { queryFor, styleLabel, SURPRISE, surprisePreset, type ArtQuery, type StylePreset } from './art-styles.ts';

export interface Art { id: string; url: string; title: string; artist: string; credit: string }

/** A source of paintings: candidate ids for a style (a preset id, 'surprise' with this period's preset, or
 *  'custom:<text>'), then one painting by id. */
export interface Provider {
  list(style: string, surprise?: StylePreset): Promise<string[]>;
  get(id: string): Promise<Art | null>;
}

const HOUR = 3_600_000;
export const periodMs = (rate: ArtRate): number =>
  rate === 'hourly' ? HOUR : rate === 'daily' ? 24 * HOUR : rate === 'weekly' ? 7 * 24 * HOUR : Math.max(1, rate) * HOUR;

/** Which painting period `now` falls in. Days and weeks follow the house's calendar, not UTC. */
export function slotOf(now: Date, rate: ArtRate, tz: string): string {
  if (rate === 'daily' || rate === 'weekly') {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    if (rate === 'daily') return `d${day}`;
    const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / (24 * HOUR));
    return `w${Math.floor((n + 3) / 7)}`; // weeks start on Monday (1970-01-01 was a Thursday)
  }
  return `h${typeof rate === 'number' ? rate : 1}:${Math.floor(now.getTime() / periodMs(rate))}`;
}

/** Same period, same painting on every screen; the style changes the pick too. */
export function pickIndex(slot: string, style: string, n: number): number {
  let x = 2166136261;
  for (const c of `${slot}|${style}`) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); }
  return n ? (x >>> 0) % n : 0;
}

// ---------- Art Institute of Chicago (default) ----------

export const AIC_API = 'https://api.artic.edu/api/v1/artworks/search';
/** The IIIF size AIC asks for; the screen scales it. */
export const aicImageUrl = (imageId: string) => `https://www.artic.edu/iiif/2/${encodeURIComponent(imageId)}/full/1686,/0/default.jpg`;

export function aicSearchUrl(query: ArtQuery): string {
  const u = new URL(AIC_API);
  u.searchParams.set('q', query.q);
  u.searchParams.set('query[term][is_public_domain]', 'true');
  u.searchParams.set('fields', 'id,title,artist_display,image_id,credit_line');
  u.searchParams.set('limit', '60');
  return u.href;
}

export function parseAic(json: unknown): Art[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((d) => {
    const x = d as Record<string, unknown>;
    if (typeof x?.image_id !== 'string' || !x.image_id || x.id == null) return [];
    return [{
      id: `aic:${x.id}`, url: aicImageUrl(x.image_id), title: String(x.title ?? 'Untitled').slice(0, 140),
      artist: String(x.artist_display ?? '').split('\n')[0].slice(0, 100), credit: 'Art Institute of Chicago',
    }];
  });
}

export function aic(fetcher: typeof fetch = (input, init) => fetch(input, init)): Provider {
  const seen = new Map<string, Art>();
  return {
    async list(style, surprise) {
      // A plain GET (no custom header, so no CORS preflight for Cloudflare to block).
      const r = await fetcher(aicSearchUrl(queryFor(style, 'aic', surprise)));
      if (!r.ok) throw new Error(`the museum answered ${r.status}`);
      const list = parseAic(await r.json());
      for (const a of list) seen.set(a.id, a);
      return list.map((a) => a.id);
    },
    async get(id) { return seen.get(id) ?? null; },
  };
}

// ---------- The Met ----------

export const MET_API = 'https://collectionapi.metmuseum.org/public/collection/v1';
export const metSearchUrl = (query: ArtQuery) => `${MET_API}/search?hasImages=true&q=${encodeURIComponent(query.q)}`;

export function parseMetObject(json: unknown): Art | null {
  const x = json as Record<string, unknown>;
  if (!x || x.isPublicDomain !== true || typeof x.primaryImage !== 'string' || !x.primaryImage.startsWith('https://')) return null;
  return {
    id: `met:${x.objectID}`, url: String(x.primaryImageSmall || x.primaryImage), title: String(x.title ?? 'Untitled').slice(0, 140),
    artist: String(x.artistDisplayName ?? '').slice(0, 100), credit: 'The Metropolitan Museum of Art',
  };
}

export function met(fetcher: typeof fetch = (input, init) => fetch(input, init)): Provider {
  return {
    async list(style, surprise) {
      const r = await fetcher(metSearchUrl(queryFor(style, 'met', surprise)));
      if (!r.ok) throw new Error(`Met ${r.status}`);
      const ids = (await r.json() as { objectIDs?: unknown })?.objectIDs;
      return Array.isArray(ids) ? ids.slice(0, 200).map((n) => `met:${n}`) : [];
    },
    async get(id) {
      const r = await fetcher(`${MET_API}/objects/${encodeURIComponent(id.replace(/^met:/, ''))}`);
      return r.ok ? parseMetObject(await r.json()) : null;
    },
  };
}

// ---------- Cleveland Museum of Art (CC0 open access) ----------

export const CMA_API = 'https://openaccess-api.clevelandart.org/api/artworks/';
export function cmaSearchUrl(query: ArtQuery): string {
  const u = new URL(CMA_API);
  u.searchParams.set('q', query.q);
  u.searchParams.set('cc0', '1');
  u.searchParams.set('has_image', '1');
  u.searchParams.set('type', query.cmaType);
  u.searchParams.set('limit', '60');
  return u.href;
}

export function parseCma(json: unknown): Art[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((d) => {
    const x = d as Record<string, any>;
    // "print" is about 1500 px: sharp on a wall tablet; "web" (about 800 px) when there is no print size.
    const url = x?.images?.print?.url ?? x?.images?.web?.url;
    if (x?.id == null || typeof url !== 'string' || !url.startsWith('https://') || (x.share_license_status && x.share_license_status !== 'CC0')) return [];
    const artist = Array.isArray(x.creators) && x.creators[0]?.description ? String(x.creators[0].description) : '';
    return [{ id: `cma:${x.id}`, url, title: String(x.title ?? 'Untitled').slice(0, 140), artist: artist.replace(/\s*\(.*$/, '').slice(0, 100), credit: 'Cleveland Museum of Art' }];
  });
}

export function cma(fetcher: typeof fetch = (input, init) => fetch(input, init)): Provider {
  const seen = new Map<string, Art>();
  return {
    async list(style, surprise) {
      const r = await fetcher(cmaSearchUrl(queryFor(style, 'cma', surprise)));
      if (!r.ok) throw new Error(`the museum answered ${r.status}`);
      const list = parseCma(await r.json());
      for (const a of list) seen.set(a.id, a);
      return list.map((a) => a.id);
    },
    async get(id) { return seen.get(id) ?? null; },
  };
}

// ---------- Auto: the first museum that answers ----------

/** Tries each source in order until one returns paintings; ids carry their source, so `get` asks the right one. */
export function auto(sources: Record<'cma' | 'aic' | 'met', Provider>, order: Array<'cma' | 'aic' | 'met'> = ['cma', 'aic', 'met']): Provider {
  return {
    async list(style, surprise) {
      let last: unknown = null;
      for (const k of order) {
        try {
          const ids = await sources[k].list(style, surprise);
          if (ids.length) return ids;
        } catch (e) { last = e; }
      }
      if (last) throw last;
      return [];
    },
    async get(id) {
      const k = id.split(':')[0] as 'cma' | 'aic' | 'met';
      return sources[k] ? sources[k].get(id) : null;
    },
  };
}

export function provider(source: ArtSource): Provider {
  const all = { cma: cma(), aic: aic(), met: met() };
  return source === 'auto' ? auto(all) : all[source];
}

// ---------- choosing the painting ----------

export interface Pick { slot: string; art: Art }

/**
 * The painting for `slot`: candidates from the provider, starting at a pick
 * every screen agrees on; a painting whose image won't load is skipped (no
 * retry loop: at most `tries` candidates). Null when nothing could be found,
 * so the caller keeps the last painting.
 */
export async function choose(p: Provider, cfg: ArtCfg, slot: string, loads: (url: string) => Promise<boolean>, tries = 5,
  report: (why: string) => void = () => {}, keep?: (c: Candidates) => void): Promise<Pick | null> {
  let ids: string[];
  const surprise = cfg.style === SURPRISE ? surprisePreset(slot, pickIndex) : undefined;
  try { ids = await p.list(cfg.style, surprise); } catch (e) {
    // A blocked or failed request reaches the page as a bare TypeError ("Failed to fetch").
    report(e instanceof TypeError ? 'couldn’t reach the museum (blocked or offline)' : String((e as Error)?.message ?? e));
    return null;
  }
  if (!ids.length) { report(`no paintings found for “${surprise?.label ?? styleLabel(cfg.style)}”`); return null; }
  const start = pickIndex(slot, cfg.style, ids.length);
  for (let i = 0; i < Math.min(tries, ids.length); i++) {
    const id = ids[(start + i) % ids.length];
    let art: Art | null = null;
    try { art = await p.get(id); } catch { art = null; }
    if (art && await loads(art.url)) { keep?.({ ids, pos: (start + i) % ids.length }); return { slot, art }; }
  }
  report('the paintings’ images wouldn’t load');
  return null;
}

/** Stored per screen, so a reload keeps the painting. */
export const ART_KEY = 'family-dash-art';
export function readPick(raw: string | null): Pick | null {
  try {
    const x = JSON.parse(raw ?? 'null');
    const a = x?.art;
    if (typeof x?.slot !== 'string' || typeof a?.url !== 'string' || !/^(https:|data:image\/)/.test(a.url)) return null;
    return { slot: x.slot, art: { id: String(a.id), url: a.url, title: String(a.title ?? ''), artist: String(a.artist ?? ''), credit: String(a.credit ?? '') } };
  } catch { return null; }
}

// ---------- swiping through paintings (this session only, never stored) ----------

/** This period's candidate ids and where the screen is in them; swipes step through it without a new search. */
export interface Candidates { ids: string[]; pos: number }

/** The next candidate after `c.pos` whose image loads (skipping failures, at most `tries`); moves `c.pos`. */
export async function nextCandidate(p: Provider, c: Candidates, loads: (url: string) => Promise<boolean>, tries = 5): Promise<Art | null> {
  for (let k = 0; k < Math.min(tries, c.ids.length - 1); k++) {
    c.pos = (c.pos + 1) % c.ids.length;
    let art: Art | null = null;
    try { art = await p.get(c.ids[c.pos]); } catch { art = null; }
    if (art && await loads(art.url)) return art;
  }
  return null;
}

/** Paintings seen this session, newest last; `i` is the one on screen. A new one drops anything ahead of it. */
export class ArtHistory {
  items: Art[] = [];
  i = -1;
  private cap: number;
  constructor(cap = 30) { this.cap = cap; }
  get current(): Art | null { return this.items[this.i] ?? null; }
  push(a: Art) {
    if (this.current?.id === a.id) return;
    this.items = [...this.items.slice(0, this.i + 1), a].slice(-this.cap);
    this.i = this.items.length - 1;
  }
  back(): Art | null { return this.i > 0 ? this.items[--this.i] : null; }
  forward(): Art | null { return this.i < this.items.length - 1 ? this.items[++this.i] : null; }
}
