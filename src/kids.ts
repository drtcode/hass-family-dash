// PIN kids (I-059): who has a kid PIN, and what theirs unlocks. Pure, so test/kids.test.ts covers it.
// A signed-in kid never stops the tablet being kid-safe: every lock holds. On top of it they get their own "Add or preview up to"
// limit (I-043) and the chore tick. A kid PIN never turns into an adult one: the two kinds of hash are kept apart (pin.ts), and
// who wins when a person is on both lists is decided here and in model.ts adults().

import type { Hass } from './types.ts';
import { config } from './config.ts';
import { house } from './discover.ts';
import { people, type AdultVM } from './model.ts';
import { addNeedsPin, personKey, type Kids, type Quality } from './arr.ts';
import { previewNeedsPin } from './preview.ts';
import { personKeys, type ArrCfg } from './settings.ts';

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
