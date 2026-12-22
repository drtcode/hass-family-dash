// Adding a person to the People list from Settings (I-065): who can be added, which colour they get, and what the list says they
// will be once it is saved. Pure, so test/people-list.test.ts covers it.

import type { Hass } from './types.ts';
import { config, type PersonCfg } from './config.ts';
import { isHidden, PALETTE } from './discover.ts';
import { isKidSafePerson } from './kids.ts';
import { personKeys } from './settings.ts';

/** `validate()` keeps this many people; past it, Add would be dropped on Save. */
export const PEOPLE_MAX = 30;

/**
 * The `person.*` entities that can be added to `list`: not on it, not hidden by the hide list and not the kid-safe login's own.
 * Someone Home Assistant's registry hides can be added (a named entity shows anyway). Sorted by name.
 */
export function addable(h: Hass, list: PersonCfg[]): Array<{ entity: string; name: string }> {
  const listed = new Set(list.map((p) => p.entity));
  return Object.keys(h.states)
    .filter((id) => id.startsWith('person.') && !listed.has(id) && !isHidden(h, id))
    .map((entity) => ({ entity, name: String(h.states[entity].attributes.friendly_name ?? entity.slice(7).replace(/_/g, ' ')) }))
    .filter((p) => !isKidSafePerson(h, p.entity, p.name))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The first colour nobody on the list uses, else by position. `used`: the list's colours; an unset one is its position's colour. */
export function nextColor(used: Array<string | undefined>): string {
  const taken = new Set(used.map((c, i) => (c ?? PALETTE[i % PALETTE.length]).toLowerCase()));
  return PALETTE.find((c) => !taken.has(c.toLowerCase())) ?? PALETTE[used.length % PALETTE.length];
}

/** What someone being added will be once saved. The first case that is true; `adults` in backticks is a settings key. */
export function addedNote(h: Hass, entity: string): string {
  if (config.adults?.includes(entity)) return 'Grown-up: `adults` in the YAML settings names them.';
  // A key in pinKids only says they were picked: the phone can't know whether they have chosen a PIN.
  if (personKeys(config.pinKids).includes(entity)) return 'Picked for a kid PIN.';
  if (config.adults) return 'Not a grown-up: `adults` in the YAML settings doesn’t name them. “Give a kid PIN” is under PINs, after you save.';
  if (h.states[entity]?.attributes.user_id) return 'Counts as a grown-up, because they have a Home Assistant login. To change that, save, then tap “Make this a kid PIN” under PINs.';
  return 'No Home Assistant login, so no grown-up PIN. “Give a kid PIN” is under PINs, after you save.';
}
