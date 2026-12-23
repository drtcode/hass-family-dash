// Settings edited on the dashboard (the ⚙ sheet). Pure: validation, layering,
// who may edit what. Two stored layers sit on top of the YAML:
//   house:  Home Assistant's frontend *system* data (any user reads; only admins write)
//   tablet: the kid-safe login's own frontend user data (shared by every screen on that login)
// Effective settings = defaults ← YAML ← house ← tablet.
// Who is kid-safe, who is an adult, and the update sensor stay YAML-only: a stored
// layer can never loosen the tablet's locks. One exception, house layer only: which
// kids have a PIN (pinKids) and each kid's own limit (arr.limits).

import { DEFAULT_STYLE, normalizeStyle } from './art-styles.ts';
import { personKey } from './arr.ts';
import type { DashConfig, CalendarCfg, PersonCfg } from './config.ts';

export const SETTINGS_KEY = 'family-dash-settings';
export type Layer = 'house' | 'tablet';

export type ArtRate = 'hourly' | 'daily' | 'weekly' | number;
/** auto: Cleveland, then Chicago, then The Met, whichever answers first. */
export type ArtSource = 'auto' | 'cma' | 'aic' | 'met';
export const ART_SOURCES: ArtSource[] = ['auto', 'cma', 'aic', 'met'];
export interface ArtCfg {
  enabled: boolean; idleMinutes: number; rate: ArtRate; source: ArtSource;
  /** A preset id, 'surprise', or 'custom:<text>' (art-styles.ts). */
  style: string;
  /** 'contain': the whole picture (default); 'cover': fill the screen, may crop. */
  fit: ArtFit; clock: boolean;
  /** The painting's title, artist and museum along the bottom. */
  details: boolean; allScreens: boolean;
}
export type ArtFit = 'contain' | 'cover';
export const ART_DEFAULTS: ArtCfg = { enabled: false, idleMinutes: 10, rate: 'daily', source: 'auto', style: DEFAULT_STYLE, fit: 'contain', clock: true, details: true, allScreens: false };

/** TV & Movies for kids (kid-safe, no grown-up): what they may add, and whether they may start searches. */
export interface KidsCfg { limit: number; find: boolean; unrated: boolean }
export const KIDS_DEFAULTS: KidsCfg = { limit: 2, find: true, unrated: false };
/**
 * What a Save in Movies & TV writes for `kids` (I-071). null when the draft still holds what it started with (`from`): nothing
 * is written. Else what is in force now with only the changed fields on top, so another admin's change under an open sheet survives.
 */
export function kidsToSave(from: KidsCfg, draft: KidsCfg, now: KidsCfg): KidsCfg | null {
  const changed = (Object.keys(draft) as Array<keyof KidsCfg>).filter((k) => draft[k] !== from[k]);
  if (!changed.length) return null;
  return { ...now, ...Object.fromEntries(changed.map((k) => [k, draft[k]])) };
}
/** Tags on Add (I-072): the tags with a saved name, and the rest, which stay collapsed. Each keeps the app's order. */
export function splitTags<T extends { id: number }>(tags: T[] | undefined, named: Record<string, unknown> | undefined): { shown: T[]; hidden: T[] } {
  const has = (t: T) => !!named?.[String(t.id)];
  return { shown: (tags ?? []).filter(has), hidden: (tags ?? []).filter((t) => !has(t)) };
}
/** How a named tag behaves on Add: a chip that starts off, a chip that starts on, or always sent (no chip). */
export type TagMode = 'optional' | 'preselect' | 'always';
export const TAG_MODES: TagMode[] = ['optional', 'preselect', 'always'];
export const TAG_MODE_LABEL: Record<TagMode, string> = { optional: 'Optional', preselect: 'Pre-selected', always: 'Always' };
export interface TagCfg { name: string; mode: TagMode }
/** TV & Movies, admins only: which Sonarr/Radarr profiles mean SD, HD and 4K, the default, the library folders, the tags on Add. */
export interface ArrAppCfg { sd?: number; hd?: number; uhd?: number; root?: string; folders?: Record<string, string>; tags?: Record<string, TagCfg> }
export type QualityTier = 'sd' | 'hd' | '4k';
/** person: the Add sheet's preselected person key ('' or unset: Family). preview: trailers from YouTube on a movie's sheet (unset: on). */
export interface ArrCfg { quality: QualityTier; person?: string; preview?: boolean; sonarr: ArrAppCfg; radarr: ArrAppCfg;
  /** A PIN kid's own "Add or preview up to" (0…4, the LIMITS index) by person key; unset: the house's. */
  limits?: Record<string, number> }
const PERSON_KEY = /^(person\.[a-z0-9_]{1,100}|name:[a-z0-9-]{1,40})$/;
/** A person key: `person.x`, or `name:kai` for someone listed by name only. A name with no a-z or digit gives `name:`, which is not one. */
export const isPersonKey = (v: unknown): v is string => typeof v === 'string' && PERSON_KEY.test(v);
/** A list of person keys, cleaned: good ones, no doubles, 30 at most. Anything but a list gives none (the YAML isn't checked on the way in). */
export const personKeys = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter(isPersonKey))].slice(0, 30) : []);
const ROOT_OK = (v: unknown): v is string => typeof v === 'string' && v.length <= 255 && /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(v) && !/[\u0000-\u001f]/.test(v);
export const ARR_DEFAULTS: ArrCfg = { quality: 'hd', preview: true, sonarr: {}, radarr: {} };

/** A nonce or record id (also the PIN records', pin.ts). */
export const ID = /^[A-Za-z0-9_-]{6,64}$/;
/** Someone listed by name only (`from`, a `name:` key) is now the Home Assistant person `to`. `pin`: the tablet moves their kid PIN (I-083). */
export interface Link { id: string; from: string; to: string; pin: boolean }
export const LINKS_MAX = 30;

/**
 * A People list with the links carried out: a name-only row whose key a link names becomes that person, in the same place, and a second
 * row for the same person goes. The name stays, so Now still says it. A tablet's own list needs this, or it would lose the kid PIN.
 */
export function applyLinks(people: PersonCfg[], links: Link[] | undefined): PersonCfg[] {
  let out = people;
  for (const l of links ?? []) {
    const row = out.find((p) => !p.entity && personKey({ name: p.name ?? '' }) === l.from);
    if (row) out = out.filter((p) => p === row || p.entity !== l.to).map((p) => (p === row ? { entity: l.to, name: row.name, ...(row.color ? { color: row.color } : {}) } : p));
  }
  return out;
}

/** What the ⚙ sheet can store. */
export interface Stored {
  night?: { fromHour: number; toHour: number; idleMinutes: number };
  lowBattery?: number;
  fridgeDoorMinutes?: number;
  cooktopAlertMinutes?: number;
  grownUpSeconds?: number;
  calendars?: CalendarCfg[];
  people?: PersonCfg[];
  names?: Record<string, string>;
  hide?: string[];
  /** Tablet layer: `diff` marks a save that holds only what differs from the house (v0.15.2+). */
  art?: Partial<ArtCfg> & { diff?: true };
  /** Both layers; the tablet keeps only what differs from the house. */
  kids?: Partial<KidsCfg>;
  /** House only. */
  arr?: ArrCfg;
  /** House only: the PIN kids, by person key. */
  pinKids?: string[];
  /** House only: PIN kids removed from the People list (`person.` keys). Never grown-ups by default, until they are on the list again. */
  removedKids?: string[];
  /** House only: name-only people linked to a Home Assistant person, newest last (the tablet moves their kid PIN from these). */
  links?: Link[];
  /** House only: where whole-house chores show: an area id, or 'none' for a Whole house card (unset: an area named General or Everywhere, if any). */
  choresHouseArea?: string;
}

/** House-only keys: the tablet layer can't change how long adult mode lasts. */
const HOUSE_ONLY = new Set<keyof Stored>(['grownUpSeconds', 'arr', 'choresHouseArea', 'pinKids', 'removedKids', 'links']);

const int = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
const str = (v: unknown, max: number, re?: RegExp): string | undefined =>
  typeof v === 'string' && v.length <= max && (!re || re.test(v)) ? v : undefined;
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|var\(--[a-z0-9-]{1,30}\))$/i;
const ENTITY = (domain: string) => new RegExp(`^${domain}\\.[a-z0-9_]{1,100}$`);
const KEYLIKE = /^[a-z0-9_.*]{1,120}$/;

/** Only known keys with values of the right type and range; anything else is dropped. */
export function validate(raw: unknown, layer: Layer): Stored {
  const out: Stored = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  const n = r.night as Record<string, unknown> | undefined;
  if (n && typeof n === 'object') {
    const fromHour = int(n.fromHour, 0, 23), toHour = int(n.toHour, 0, 23), idleMinutes = int(n.idleMinutes, 1, 120);
    if (fromHour !== undefined && toHour !== undefined && idleMinutes !== undefined) out.night = { fromHour, toHour, idleMinutes };
  }
  const lb = int(r.lowBattery, 5, 90); if (lb !== undefined) out.lowBattery = lb;
  const fd = int(r.fridgeDoorMinutes, 1, 60); if (fd !== undefined) out.fridgeDoorMinutes = fd;
  const ck = int(r.cooktopAlertMinutes, 10, 600); if (ck !== undefined) out.cooktopAlertMinutes = ck;
  const gs = int(r.grownUpSeconds, 30, 1800); if (gs !== undefined) out.grownUpSeconds = gs;
  if (Array.isArray(r.calendars)) {
    const list: CalendarCfg[] = [];
    for (const c of r.calendars.slice(0, 50)) {
      if (!c || typeof c !== 'object') continue;
      const x = c as Record<string, unknown>;
      const entity = str(x.entity, 120, ENTITY('calendar'));
      if (!entity) continue;
      const cal: CalendarCfg = { entity };
      const color = str(x.color, 40, COLOR); if (color) cal.color = color;
      const label = str(x.label, 40); if (label) cal.label = label;
      if (typeof x.chore === 'boolean') cal.chore = x.chore;
      list.push(cal);
    }
    out.calendars = list;
  }
  if (Array.isArray(r.people)) {
    const list: PersonCfg[] = [];
    for (const p of r.people.slice(0, 30)) {
      if (!p || typeof p !== 'object') continue;
      const x = p as Record<string, unknown>;
      const entity = str(x.entity, 120, ENTITY('person'));
      const name = str(x.name, 40);
      if (!entity && !name) continue;
      const person: PersonCfg = {};
      if (entity) person.entity = entity;
      if (name) person.name = name;
      const color = str(x.color, 40, COLOR); if (color) person.color = color;
      list.push(person);
    }
    out.people = list;
  }
  if (r.names && typeof r.names === 'object' && !Array.isArray(r.names)) {
    const names: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.names as Record<string, unknown>).slice(0, 500)) {
      const name = str(v, 60);
      if (KEYLIKE.test(k) && name && name.trim()) names[k] = name.trim();
    }
    out.names = names;
  }
  if (Array.isArray(r.pinKids)) out.pinKids = personKeys(r.pinKids);
  if (Array.isArray(r.removedKids)) out.removedKids = personKeys(r.removedKids);
  if (Array.isArray(r.hide)) out.hide = r.hide.slice(0, 500).filter((h): h is string => typeof h === 'string' && (KEYLIKE.test(h) || isPersonKey(h)));
  if (Array.isArray(r.links)) {
    const links = r.links.flatMap((l: unknown) => {
      const x = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
      return typeof x.id === 'string' && ID.test(x.id) && isPersonKey(x.from) && x.from.startsWith('name:') && isPersonKey(x.to) && x.to.startsWith('person.')
        && typeof x.pin === 'boolean' ? [{ id: x.id, from: x.from, to: x.to, pin: x.pin }] : [];
    });
    out.links = links.slice(-LINKS_MAX);
  }
  // An area id (the dash checks it still exists when it uses it) or 'none'.
  const ca = str(r.choresHouseArea, 100, /^(none|[a-z0-9_]{1,100})$/); if (ca) out.choresHouseArea = ca;
  const a = r.art as Record<string, unknown> | undefined;
  // A tablet art layer saved before v0.15.2 is a full copy of every art setting (not just the tablet's own
  // changes), so it would silently override every later house change: ignore it.
  if (a && typeof a === 'object' && !Array.isArray(a) && (layer !== 'tablet' || a.diff === true)) {
    const rate: ArtRate | undefined = a.rate === 'hourly' || a.rate === 'daily' || a.rate === 'weekly' ? a.rate : int(a.rate, 1, 720);
    // Only the keys this layer actually holds: a missing key must let the layer below show through
    // (a tablet that saved art before "fit" existed must not force "whole picture" over the house's choice).
    const art: Partial<ArtCfg> & { diff?: true } = layer === 'tablet' ? { diff: true } : {};
    if (typeof a.enabled === 'boolean') art.enabled = a.enabled;
    const idle = int(a.idleMinutes, 1, 240); if (idle !== undefined) art.idleMinutes = idle;
    if (rate !== undefined) art.rate = rate;
    if (ART_SOURCES.includes(a.source as ArtSource)) art.source = a.source as ArtSource;
    if (a.style !== undefined) art.style = normalizeStyle(a.style);
    if (a.fit === 'cover' || a.fit === 'contain') art.fit = a.fit;
    if (typeof a.clock === 'boolean') art.clock = a.clock;
    if (typeof a.details === 'boolean') art.details = a.details;
    if (typeof a.allScreens === 'boolean') art.allScreens = a.allScreens;
    out.art = art;
  }
  const k = r.kids as Record<string, unknown> | undefined;
  if (k && typeof k === 'object' && !Array.isArray(k)) {
    const kids: Partial<KidsCfg> = {};
    const limit = int(k.limit, 0, 4); if (limit !== undefined) kids.limit = limit;
    if (typeof k.find === 'boolean') kids.find = k.find;
    if (typeof k.unrated === 'boolean') kids.unrated = k.unrated;
    out.kids = kids;
  }
  const ar = r.arr as Record<string, unknown> | undefined;
  if (ar && typeof ar === 'object' && !Array.isArray(ar)) {
    const app = (v: unknown): ArrAppCfg => {
      const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
      const o: ArrAppCfg = {};
      const sd = int(x.sd, 1, 1e6); if (sd !== undefined) o.sd = sd;
      const hd = int(x.hd, 1, 1e6); if (hd !== undefined) o.hd = hd;
      const uhd = int(x.uhd, 1, 1e6); if (uhd !== undefined) o.uhd = uhd;
      if (ROOT_OK(x.root)) o.root = x.root;
      if (x.folders && typeof x.folders === 'object' && !Array.isArray(x.folders)) {
        const f = Object.fromEntries(Object.entries(x.folders as Record<string, unknown>).slice(0, 30).filter(([k, v]) => PERSON_KEY.test(k) && ROOT_OK(v)));
        if (Object.keys(f).length) o.folders = f as Record<string, string>;
      }
      if (x.tags && typeof x.tags === 'object' && !Array.isArray(x.tags)) {
        // v0.19 stored a bare name; v0.20 {name, mode}. A bad mode reads as optional.
        const t = Object.fromEntries(Object.entries(x.tags as Record<string, unknown>).slice(0, 50).flatMap(([k, v]) => {
          const w = (typeof v === 'string' ? { name: v } : v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
          const name = typeof w.name === 'string' ? w.name.trim() : '';
          if (!/^[1-9][0-9]{0,6}$/.test(k) || !name || name.length > 30) return [];
          return [[k, { name, mode: TAG_MODES.includes(w.mode as TagMode) ? w.mode as TagMode : 'optional' }]];
        }));
        if (Object.keys(t).length) o.tags = t;
      }
      return o;
    };
    out.arr = { quality: ar.quality === '4k' || ar.quality === 'sd' ? ar.quality : 'hd', sonarr: app(ar.sonarr), radarr: app(ar.radarr) };
    if (typeof ar.person === 'string' && PERSON_KEY.test(ar.person)) out.arr.person = ar.person;
    if (typeof ar.preview === 'boolean') out.arr.preview = ar.preview;
    if (ar.limits && typeof ar.limits === 'object' && !Array.isArray(ar.limits)) {
      const limits = Object.entries(ar.limits as Record<string, unknown>).filter(([k, v]) => isPersonKey(k) && int(v, 0, 4) !== undefined).slice(0, 30);
      if (limits.length) out.arr.limits = Object.fromEntries(limits) as Record<string, number>;
    }
  }
  if (layer === 'tablet') for (const k of HOUSE_ONLY) delete out[k];
  return out;
}

/** YAML ← house ← tablet. Objects (night, art) merge key by key; lists and name maps replace. */
export function effective(yaml: Partial<DashConfig> | undefined, house: Stored, tablet: Stored): Partial<DashConfig> & { art?: ArtCfg; kids: KidsCfg } {
  const out: Record<string, unknown> = { ...(yaml ?? {}) };
  const merge = (layer: Stored) => {
    for (const [k, v] of Object.entries(layer)) {
      if (v === undefined) continue;
      out[k] = (k === 'night' || k === 'art' || k === 'kids') && out[k] && typeof out[k] === 'object' ? { ...(out[k] as object), ...v } : v;
    }
  };
  merge(house);
  // Who is hidden is the house's to say: a tablet's own hide list replaces the house's, so it must not hide or show anyone.
  // Never left unset (applyConfig skips that, and isHidden would then read the tablet's list).
  const hidePeople = Array.isArray(out.hide) ? [...out.hide] : [];
  merge(tablet);
  if (tablet.people) out.people = applyLinks(tablet.people, house.links);
  out.hidePeople = hidePeople;
  out.kids = { ...KIDS_DEFAULTS, ...((out.kids as object) ?? {}) };
  if (out.art) { const { diff: _, ...art } = out.art as Record<string, unknown>; out.art = { ...ART_DEFAULTS, ...art }; }
  return out as Partial<DashConfig> & { art?: ArtCfg; kids: KidsCfg };
}

/**
 * Saving one section: start from the latest stored value (another admin may have
 * saved a different section meanwhile), replace that section, validate the whole.
 */
export function mergeSection(latest: unknown, patch: Stored, layer: Layer): Stored {
  return validate({ ...validate(latest, layer), ...patch }, layer);
}

/** What the ⚙ sheet allows the person in front of the screen. */
export type EditMode = 'hidden' | 'read' | 'house' | 'tablet';

export function editMode(o: {
  isAdmin: boolean; kidLogin: boolean; adultActive: boolean; adultBy: string | null; settingsAdults: string[];
}): EditMode {
  if (o.kidLogin) {
    if (!o.adultActive) return 'hidden';
    return o.adultBy != null && o.settingsAdults.includes(o.adultBy) ? 'tablet' : 'read';
  }
  return o.isAdmin ? 'house' : 'read';
}
