// Settings → People (I-065, I-073): who can be added, which colour they get, what the list says they will be once it is saved,
// which PIN row each person on the list gets, and what their PIN button does. Pure, so test/people-list.test.ts covers it.

import type { Hass } from './types.ts';
import { config, type PersonCfg } from './config.ts';
import { isHidden, PALETTE } from './discover.ts';
import { isKidSafePerson, type PinRow } from './kids.ts';
import { personKey } from './arr.ts';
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
  if (config.adults) return 'Not a grown-up: `adults` in the YAML settings doesn’t name them. After you save, tap the key to give them a kid PIN.';
  if (h.states[entity]?.attributes.user_id) return 'Counts as a grown-up, because they have a Home Assistant login. To change that, save, then tap the key and pick Make kid PIN.';
  return 'No Home Assistant login, so no grown-up PIN. After you save, tap the key to give them a kid PIN.';
}

/**
 * What the PIN button on a person's row does: `set` opens PIN setup on the tablet for them; `choose` asks "Set PIN or Make kid
 * PIN" (a grown-up who can be given a kid PIN, so one tap never takes their grown-up role); `give` gives a kid PIN; `none`: no button.
 */
export type PinAct = 'set' | 'choose' | 'give' | 'none';
export function pinAct(r: PinRow): PinAct {
  if (r.kind === 'none') return r.pick ? 'give' : 'none';
  return r.kind === 'adult' && r.pick ? 'choose' : 'set';
}

/**
 * Which PIN row belongs to which person on the list being edited. `mine`: in the list's order, undefined for someone added and not
 * saved yet (`saved`: the saved list's keys) and for someone with no row (hidden). `extra`: the rows of people not on the list at
 * all, such as grown-ups only the YAML `adults` names.
 */
export function joinPins(list: PersonCfg[], rows: PinRow[], saved: ReadonlySet<string>): { mine: Array<PinRow | undefined>; extra: PinRow[] } {
  const keys = list.map((p) => personKey({ entity: p.entity, name: p.name ?? '' }));
  const listed = new Set(keys);
  return {
    mine: keys.map((k) => (saved.has(k) ? rows.find((r) => r.key === k) : undefined)),
    extra: rows.filter((r) => !listed.has(r.key)),
  };
}
