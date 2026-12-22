// PIN kids (I-059): who has a kid PIN, and what theirs unlocks. Pure, so test/kids.test.ts covers it.
// A signed-in kid never stops the tablet being kid-safe: every lock holds. On top of it they get their own "Add or preview up to"
// limit (I-043) and the chore tick. A kid PIN never turns into an adult one: the two kinds of hash are kept apart (pin.ts), and
// who wins when a person is on both lists is decided here and in model.ts adults().

import type { Hass } from './types.ts';
import { config } from './config.ts';
import { house, isHidden } from './discover.ts';
import { adults, people, type AdultVM } from './model.ts';
import { addNeedsPin, personKey, type Kids, type Quality } from './arr.ts';
import { previewNeedsPin } from './preview.ts';
import { isPersonKey, personKeys, type ArrCfg } from './settings.ts';
import type { ChorePerson } from './chores.ts';

/** This person is the kid-safe tablet's own login (by name, person id, or the signed-in user on a kid-safe login): never a PIN kid. */
export function isKidSafePerson(h: Hass, entity: string | undefined, name: string): boolean {
  const list = new Set(config.kidSafeUsers.map((u) => u.trim().toLowerCase()));
  if (!list.size) return false;
  const e = entity ? h.states[entity] : undefined;
  const names = [name, String(e?.attributes.friendly_name ?? ''), entity?.slice(7) ?? ''];
  if (names.some((n) => !!n && list.has(n.trim().toLowerCase()))) return true;
  return !!h.user?.name && list.has(h.user.name.trim().toLowerCase()) && !!e?.attributes.user_id && e.attributes.user_id === h.user.id;
}

/**
 * The people on Now who may sign in with a kid PIN: their key is in `pinKids`, the YAML `adults` doesn't name them (then they are a
 * grown-up), and they are not the kid-safe login itself. `id` is the person key.
 */
export function pinKids(h: Hass): AdultVM[] {
  const picked = new Set(personKeys(config.pinKids));
  if (!picked.size) return [];
  const colors = house(h).people;
  return people(h).flatMap((p) => {
    const id = personKey(p);
    if (!picked.has(id) || config.adults?.includes(id) || isKidSafePerson(h, p.entity, p.name)) return [];
    const name = String(p.name).split(/\s+/)[0];
    return [{ id, name, initial: name.charAt(0).toUpperCase(), color: colors.find((x) => (p.entity ? x.entity === p.entity : x.name === p.name))?.color ?? p.color }];
  });
}

/** What someone is now: a PIN kid, a grown-up, or neither. Never both: pinKids() and model.ts adults() leave each other out. */
export function pinRole(h: Hass, key: string): 'kid' | 'adult' | undefined {
  return adults(h).some((a) => a.id === key) ? 'adult' : pinKids(h).some((k) => k.id === key) ? 'kid' : undefined;
}

/**
 * Is an open PIN pad still right about the person it picked? Settings or Home Assistant may have changed their role under it, and then
 * it must not check, save or sign in. `may`: the PIN kids this pad takes.
 */
export function padFits(h: Hass, p: { person: string; kid: boolean; may: (key: string) => boolean }): boolean {
  return pinRole(h, p.person) === (p.kid ? 'kid' : 'adult') && (!p.kid || p.may(p.person));
}

/** Why someone on Now has no grown-up PIN. For the admin in Settings only: the tablet says one plain line (kidsafe.ts tapPerson). */
export function pinWhy(h: Hass, entity: string | undefined, name: string): string {
  if (isKidSafePerson(h, entity, name)) return 'This is the tablet’s own login.';
  if (!entity) return 'Listed by name only, with no Home Assistant login.';
  if (!config.adults && !h.states[entity]?.attributes.user_id) return 'No Home Assistant login is linked to them.';
  return 'Not in `adults` in the YAML settings.';
}

/** One person in Settings → PINs (I-058). 'yaml': a grown-up because the YAML `adults` names them; 'adult': by the default list. */
export interface PinRow {
  key: string; name: string; initial: string; color: string; picture?: string;
  kind: 'adult' | 'yaml' | 'kid' | 'none';
  /** Why there is no grown-up PIN ('none' only). */
  why: string;
  /** May be given a kid PIN. */
  pick: boolean;
  onNow: boolean;
  /** Linked to a Home Assistant login (a removed kid with one counts as a grown-up again). */
  login: boolean;
}

export const NO_KEY = 'No PIN: their name has no letter A to Z or digit. Give them a person in Home Assistant.';

/** The people on Now in order, then the grown-ups who are not on Now. */
export function pinRows(h: Hass): PinRow[] {
  const grown = adults(h);
  const kids = new Set(pinKids(h).map((k) => k.id));
  const login = (entity?: string) => !!(entity && h.states[entity]?.attributes.user_id);
  const kindOf = (id: string): PinRow['kind'] | null => (kids.has(id) ? 'kid' : grown.some((a) => a.id === id) ? (config.adults ? 'yaml' : 'adult') : null);
  const rows: PinRow[] = people(h).map((p) => {
    const key = personKey(p);
    const kind = kindOf(key) ?? 'none';
    const name = String(p.name).split(/\s+/)[0];
    const own = isKidSafePerson(h, p.entity, p.name);
    const why = kind !== 'none' ? '' : !own && !isPersonKey(key) ? NO_KEY : pinWhy(h, p.entity, p.name);
    return { key, name, initial: name.charAt(0).toUpperCase(), color: grown.find((a) => a.id === key)?.color ?? p.color, picture: p.picture, kind, why,
      pick: (kind === 'adult' || kind === 'none') && !own && isPersonKey(key), onNow: true, login: login(p.entity) };
  });
  for (const a of grown) {
    if (rows.some((r) => r.key === a.id)) continue;
    rows.push({ key: a.id, name: a.name, initial: a.initial, color: a.color, kind: config.adults ? 'yaml' : 'adult', why: '', pick: false, onNow: false, login: login(a.id) });
  }
  return rows;
}

/** People in Home Assistant with a login who are not on Now's list (so they have no row, and no PIN). Never the kid-safe login's own, nor someone hidden (Settings → Hidden now lists them). */
export function offDashboard(h: Hass): string[] {
  const listed = new Set([...people(h).map(personKey), ...adults(h).map((a) => a.id)]);
  return Object.values(h.states).flatMap((e) => {
    const name = String(e.attributes.friendly_name ?? e.entity_id.slice(7));
    return e.entity_id.startsWith('person.') && e.attributes.user_id && !listed.has(e.entity_id) && !isHidden(h, e.entity_id) && !isKidSafePerson(h, e.entity_id, name) ? [name] : [];
  });
}

/**
 * Who a chore can be assigned to and who did one (v0.36): the people on Now with a usable key, then the grown-ups who are not on Now
 * (as pinRows does). Never the kid-safe login's own person; hidden people are in neither list.
 */
export function chorePeople(h: Hass): ChorePerson[] {
  const grown = adults(h);
  const full = (name: string) => String(name).trim();
  const make = (key: string, name: string, color: string): ChorePerson => {
    const first = full(name).split(/\s+/)[0];
    return { key, name: first, full: full(name), initial: first.charAt(0).toUpperCase(), color };
  };
  const out = people(h).flatMap((p) => {
    const key = personKey(p);
    return isPersonKey(key) && !isKidSafePerson(h, p.entity, p.name) ? [make(key, p.name, grown.find((a) => a.id === key)?.color ?? p.color)] : [];
  });
  for (const a of grown) {
    if (out.some((p) => p.key === a.id) || !isPersonKey(a.id) || isKidSafePerson(h, a.id, a.name)) continue;
    out.push(make(a.id, String(h.states[a.id]?.attributes.friendly_name ?? a.name), a.color));
  }
  return out;
}

/**
 * The person at this screen ("me"), or null. On the kid-safe login: the grown-up who unlocked it, else the signed-in PIN kid (pass null
 * once their time is over), never the login's own person. Elsewhere: the person linked to this Home Assistant user, when listed.
 */
export function meKey(h: Hass, o: { kidSafe: boolean; adult: string | null; kid: string | null }): string | null {
  if (o.kidSafe) return o.adult ?? o.kid ?? null;
  const uid = h.user?.id;
  if (!uid) return null;
  const mine = Object.values(h.states).filter((e) => e.entity_id.startsWith('person.') && e.attributes.user_id === uid).map((e) => e.entity_id);
  return chorePeople(h).find((p) => mine.includes(p.key))?.key ?? null;
}

/** The kids' rules for one person: the house ones, with that person's own limit when they have one. `key` null: nobody signed in. */
export function kidsFor<K extends Kids>(kids: K, arr: ArrCfg | undefined, key: string | null): K {
  const own = key === null ? undefined : arr?.limits?.[key];
  return own === undefined ? kids : { ...kids, limit: own };
}

/** Would that kid's PIN allow this add, at this quality? The one rule behind the pad's names and the button's words. */
export function kidMayAdd(key: string, cert: string | undefined, quality: Quality, dflt: Quality): boolean {
  return !addNeedsPin({ kidSafe: true, cert, kids: kidsFor(config.kids, config.arr, key), quality, dflt });
}

/** The same for a movie's Preview. */
export function kidMayPreview(key: string, cert: string | undefined): boolean {
  return !previewNeedsPin({ kidSafe: true, cert, kids: kidsFor(config.kids, config.arr, key) });
}
