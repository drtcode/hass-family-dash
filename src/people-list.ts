// Settings → People (I-065, I-073): who can be added, which colour they get, what the list says they will be once it is saved,
// which PIN row each person on the list gets, and what their PIN button does. Also Link (I-083) and Remove (I-082): what they store
// and what they say. Pure, so test/people-list.test.ts covers it.

import type { Hass } from './types.ts';
import { config, type PersonCfg } from './config.ts';
import { isHidden, PALETTE } from './discover.ts';
import { isKidSafePerson, type PinRow } from './kids.ts';
import { adults } from './model.ts';
import { personKey } from './arr.ts';
import { applyLinks, isPersonKey, LINKS_MAX, personKeys, type Link, type Stored } from './settings.ts';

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

/**
 * What someone being added will be once saved (`saved`: now, after a link). The first case that is true; `adults` in backticks is a
 * settings key.
 */
export function addedNote(h: Hass, entity: string, saved = false): string {
  if (config.adults?.includes(entity)) return 'Grown-up: `adults` in the YAML settings names them.';
  // A key in pinKids only says they were picked: the phone can't know whether they have chosen a PIN.
  if (personKeys(config.pinKids).includes(entity)) return 'Picked for a kid PIN.';
  const tapKey = saved ? 'Tap the key' : 'After you save, tap the key';
  if (config.adults) return `Not a grown-up: \`adults\` in the YAML settings doesn’t name them. ${tapKey} to give them a kid PIN.`;
  if (h.states[entity]?.attributes.user_id) return `Counts as a grown-up, because they have a Home Assistant login. To change that, ${saved ? '' : 'save, then '}tap the key and pick Make kid PIN.`;
  return `No Home Assistant login, so no grown-up PIN. ${tapKey} to give them a kid PIN.`;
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
 * all, such as grown-ups only the YAML `adults` names (`gone`: keys Save will remove, so their rows don't show as "not on this list").
 */
export function joinPins(list: PersonCfg[], rows: PinRow[], saved: ReadonlySet<string>, gone: ReadonlySet<string> = new Set()): { mine: Array<PinRow | undefined>; extra: PinRow[] } {
  const keys = list.map((p) => personKey({ entity: p.entity, name: p.name ?? '' }));
  const listed = new Set(keys);
  return {
    mine: keys.map((k) => (saved.has(k) ? rows.find((r) => r.key === k) : undefined)),
    extra: rows.filter((r) => !listed.has(r.key) && !gone.has(r.key)),
  };
}

// ---------- the More line: Link, Hide, Remove (I-082, I-083) ----------

/** A row's person key: `person.x`, or `name:kai`. Two names with no A to Z have the same one (`name:`), which is not a person key. */
export const rowKey = (p: PersonCfg): string => personKey({ entity: p.entity, name: p.name ?? '' });
/** Which row is which in the open sheet: the entity, or the name as written (two rows can share a key). */
export const rowId = (p: PersonCfg): string => p.entity ?? `name:${p.name ?? ''}`;

/** What Settings → People keeps while the sheet is open. */
export interface PeopleUi {
  /** The open line, and the person picked in the Link line ('' is nobody). */
  open: { row: string; line: 'more' | 'link'; to: string } | null;
  /** The rows Remove took out, with their place. Save takes the people to remove from here only. */
  gone: Array<{ row: PersonCfg; at: number }>;
  /** The keys on the list when the sheet opened (then: the keys it wrote). Someone not in it was added elsewhere. */
  from: string[];
  /** A Link is running: its hold is off. */
  busy?: boolean;
}
export const newPeopleUi = (list: PersonCfg[] = []): PeopleUi => ({ open: null, gone: [], from: list.map(rowKey) });

/** Each row without a colour gets its position's, before a row goes, so nobody else's colour moves (D6). */
export const fixColours = (list: PersonCfg[]): PersonCfg[] => list.map((p, i) => (p.color ? p : { ...p, color: PALETTE[i % PALETTE.length] }));

/** A removed row back in its place. */
export function putBack(list: PersonCfg[], gone: { row: PersonCfg; at: number }): PersonCfg[] {
  const out = [...list];
  out.splice(Math.min(gone.at, out.length), 0, gone.row);
  return out;
}

/** A row as it is once the links are carried out: someone another screen linked since the sheet opened (I-116). */
export const linkedRow = (row: PersonCfg, links: Link[] | undefined): PersonCfg => applyLinks([row], links)[0];

/**
 * `from` (the keys the sheet opened with) after Add: the person goes, also under a name that was linked to them. Add is a new wish, so
 * Save puts them on even if another screen removed them since (I-116).
 */
export const fromAfterAdd = (from: string[], entity: string, links: Link[] | undefined): string[] =>
  from.filter((k) => (links?.find((l) => l.from === k)?.to ?? k) !== entity);

/** `from` after Remove: the row's key is in it again, or a removed person still on the house's list would come back at Save. */
export const fromAfterRemove = (from: string[], row: PersonCfg): string[] => [...new Set([...from, rowKey(row)])];

/** The keys of the people Save removes: the removed rows', without a key that a row in the draft still has. */
export function goneKeys(gone: PeopleUi['gone'], draft: PersonCfg[]): string[] {
  const still = new Set(draft.map(rowKey));
  return [...new Set(gone.map((g) => rowKey(g.row)).filter((k) => isPersonKey(k) && !still.has(k)))];
}

/**
 * The list a Save writes. The sheet may be old: the links in force are carried out on its draft (so it can't undo a Link), a row it
 * had (`from`) that the list in force no longer has was removed elsewhere and stays out, and someone on the list in force whom it
 * never had stays, at the end. A row removed here was in `from`, so it doesn't come back.
 */
export function peopleToSave(draft: PersonCfg[], now: PersonCfg[], from: string[], links: Link[] | undefined): PersonCfg[] {
  const had = new Set([...from, ...from.map((k) => links?.find((l) => l.from === k)?.to ?? k)]);
  const here = new Set(now.map(rowKey));
  const mine = applyLinks(draft, links).filter((p) => !had.has(rowKey(p)) || here.has(rowKey(p)));
  const known = new Set([...had, ...mine.map(rowKey)]); // `had`: someone removed here stays out under their linked key too
  return [...mine, ...now.filter((p) => !known.has(rowKey(p)))];
}

/**
 * The `removedKids` a Save stores when it writes `list`: those before (`was`), plus the PIN kids among the removed keys (`gone`),
 * less everyone on `list` (added again, so they are what anyone on the list is). Only a `person.` can ever be a grown-up.
 */
export function removedKids(was: string[], pinKids: string[], gone: string[], list: PersonCfg[]): string[] {
  const on = new Set(list.map(rowKey));
  const now = gone.filter((k) => k.startsWith('person.') && pinKids.includes(k));
  return [...new Set([...was, ...now])].filter((k) => !on.has(k)).slice(-30);
}

/** What the line above Save says about a removed row. `shared`: another row has its key, so the PIN stays. */
export function goneNote(h: Hass, row: PersonCfg, name: string, shared: boolean): string {
  const key = rowKey(row);
  const pinKid = !shared && personKeys(config.pinKids).includes(key);
  const grown = config.adults?.includes(key) ? ' They stay a grown-up: `adults` in the YAML settings names them.'
    : !shared && adults(h).some((a) => a.id === key) ? ' They no longer count as a grown-up.' : '';
  return `${name} goes when you save.${pinKid ? ' Their kid PIN is turned off.' : ''}${grown}`;
}

const first = (s: unknown) => String(s ?? '').trim().split(/\s+/)[0].toLowerCase();

/**
 * Who a name-only person can be linked to: every `person.*` that isn't hidden or the kid-safe login's own, the same first name first,
 * then by name. People already on the list count too (linking then merges the two rows).
 */
export function linkTargets(h: Hass, list: PersonCfg[], name: string): Array<{ entity: string; name: string; listed: boolean }> {
  const listed = new Set(list.map((p) => p.entity));
  const mine = first(name);
  return Object.keys(h.states)
    .filter((id) => id.startsWith('person.') && !isHidden(h, id))
    .map((entity) => ({ entity, name: String(h.states[entity].attributes.friendly_name ?? entity.slice(7).replace(/_/g, ' ')), listed: listed.has(entity) }))
    .filter((p) => !isKidSafePerson(h, p.entity, p.name))
    .sort((a, b) => Number(first(b.name) === mine) - Number(first(a.name) === mine) || a.name.localeCompare(b.name));
}

/** The person picked when Link opens: the first with the same first name, else nobody. */
export const linkDefault = (targets: Array<{ entity: string; name: string }>, name: string): string =>
  targets.find((t) => first(t.name) === first(name))?.entity ?? '';

/** What the picked person will be on the tablet once linked. The first case that is true. */
export function linkNote(h: Hass, from: PersonCfg, to: string): string {
  const kids = new Set(personKeys(config.pinKids));
  const name = from.name ?? '';
  const mine = kids.has(rowKey(from)), theirs = kids.has(to);
  if (config.adults?.includes(to)) return `Grown-up: \`adults\` in the YAML settings names them.${mine ? ` ${name}’s kid PIN ends.` : ''}`;
  if (mine && theirs) return `If ${name} has a PIN, it replaces theirs.`;
  if (mine) {
    const grown = adults(h).some((a) => a.id === to) || !!h.states[to]?.attributes.user_id;
    return `They keep the kid PIN.${grown ? ' They don’t count as a grown-up on the tablet.' : ''}`;
  }
  if (theirs) return 'They keep their own kid PIN.';
  return addedNote(h, to, true);
}

/** The first line of the Link line: only what moves. `chores`: House chores is there. */
export function movesText(from: PersonCfg, to: string, chores: boolean): string {
  const pin = personKeys(config.pinKids).includes(rowKey(from)) && !config.adults?.includes(to);
  const what = [...(chores ? ['chores', 'streak'] : []), ...(pin ? ['kid PIN'] : []), 'limit', 'folders'];
  return `${from.name}’s ${what.slice(0, -1).join(', ')} and ${what[what.length - 1]} move to them. This can’t be undone.`;
}

/**
 * What linking `from` (a name-only row) to the person `to` stores, from the settings `s`: the row becomes the person (in its place,
 * keeping its name and colour; another row for them goes), and their kid PIN mark, limit, folders, default and hide move with them.
 * `link.id` names the link; `link.yamlAdult`: the YAML `adults` names `to`, so they are a grown-up and get no kid PIN. Holds only the
 * keys that change.
 */
export function linkPerson(s: Stored, from: PersonCfg, to: string, link: { id: string; yamlAdult: boolean }): Stored {
  const key = rowKey(from);
  const list = fixColours(s.people ?? []);
  const row = list.find((p) => !p.entity && rowId(p) === rowId(from));
  const out: Stored = {};
  if (!row) return out;
  out.people = list.filter((p) => p === row || p.entity !== to).map((p) => (p === row ? { entity: to, name: row.name, color: row.color } : p));
  if (s.removedKids?.includes(to)) out.removedKids = s.removedKids.filter((k) => k !== to); // on the list again
  if (!isPersonKey(key)) return out; // no key: nothing is stored under it
  const swap = (keys: string[]) => [...new Set(keys.flatMap((k) => (k === key ? [to] : [k])))];
  const kid = !!s.pinKids?.includes(key);
  if (kid) out.pinKids = link.yamlAdult ? s.pinKids!.filter((k) => k !== key) : swap(s.pinKids!);
  if (s.arr) {
    const move = <T>(m: Record<string, T> | undefined) => {
      if (!m || !(key in m)) return m;
      const { [key]: mine, ...rest } = m;
      return { ...rest, [to]: mine };
    };
    const app = (a: NonNullable<Stored['arr']>['sonarr']) => (a?.folders && key in a.folders ? { ...a, folders: move(a.folders) } : a); // a YAML `arr` may lack an app
    const arr = { ...s.arr, sonarr: app(s.arr.sonarr), radarr: app(s.arr.radarr),
      ...(s.arr.limits && key in s.arr.limits ? { limits: move(s.arr.limits) } : {}), ...(s.arr.person === key ? { person: to } : {}) };
    if (arr.sonarr !== s.arr.sonarr || arr.radarr !== s.arr.radarr || arr.limits !== s.arr.limits || arr.person !== s.arr.person) out.arr = arr;
  }
  if (s.hide?.includes(key)) out.hide = swap(s.hide);
  out.links = [...(s.links ?? []).filter((l) => l.from !== key), { id: link.id, from: key, to, pin: kid && !link.yamlAdult }].slice(-LINKS_MAX);
  return out;
}
