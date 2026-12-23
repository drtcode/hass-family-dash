// House chores: the dash's side of the integration's websocket commands (section 4.2) and its freshness rule.
// HA's websocket client overwrites a command's `id` with the message number, so edits name the chore or category as `chore_id` / `category_id`.
// Why: screens call these thin wrappers, never h.callWS directly, so every failure becomes a plain-words Error
// (E9, D22: no raw codes) and the "can't reach Home Assistant" rule (HA4) lives in one place.
// Nothing here renders; the panel keeps the last snapshot and its time and passes them to choresStale.

import type { Hass } from './types.ts';
import type { ChoreCategory, ChoreInput, ChoreReport, ChoresSnapshot, HistoryItem } from './chores-types.ts';
import { STALE_MS, agoText } from './chores.ts';

/** True when the House chores integration is loaded. When false nothing about chores renders anywhere (HA5). */
export const choresAvailable = (h: Hass): boolean => !!h.config.components?.includes('house_chores');

/**
 * True when rows must show as they were and actions must be disabled: the socket is down, no snapshot has
 * arrived (`at` = 0), or the last one is older than 2 minutes. freshness.ts is about dash.js versions, so the
 * age rule lives here.
 */
export const choresStale = (at: number, now: number, connected: boolean): boolean => !connected || !at || now - at > STALE_MS;

/**
 * "Can't reach Home Assistant · last checked 3 min ago" (never "unavailable" or a code, D22). `cut`: this screen is offline or
 * Home Assistant is disconnected, and the line on top says so: only the age is left.
 */
export const staleLine = (at: number, now: number, cut = false): string => {
  const age = at ? `last checked ${agoText(now - at)}` : 'not checked yet';
  return cut ? `${age[0].toUpperCase()}${age.slice(1)}.` : `Can't reach Home Assistant · ${age}`;
};

/** hass.connected is HA's own flag for the websocket; the dev harness has none, which counts as up. */
export const socketUp = (h: Hass): boolean => (h as { connected?: boolean }).connected !== false;

/** Home Assistant rejects with { code, message }; a dropped socket rejects with something else. Either way: plain words. */
export function plainError(e: unknown): Error {
  const m = typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message ?? '') : typeof e === 'string' ? e : '';
  const code = typeof e === 'object' && e && 'code' in e ? (e as { code: unknown }).code : undefined;
  if (code === 'undo_expired') return new Error('Too late to undo that.');
  if (code === 'not_open') return new Error('That chore has already changed. Check the list and try again.');
  if (code === 'not_found') return new Error('That chore is no longer in the list.');
  if (code === 'unauthorized') return new Error('Only an admin can change this.');
  // A command this Home Assistant doesn't know yet: its House chores is older than the dash (person/move, I-083).
  if (code === 'unknown_command') return new Error('Home Assistant still runs the older House chores. Hold to restart in Settings → Updates, then try again.');
  if (code === 'invalid' && m) return new Error(m); // the server words these for people (section 4.5)
  return new Error("Couldn't reach the chore list. Try again in a moment.");
}

async function call<T>(h: Hass, msg: Record<string, unknown>): Promise<T> {
  try { return await h.callWS<T>(msg); } catch (e) { throw plainError(e); }
}

const isSnapshot = (m: unknown): m is ChoresSnapshot =>
  typeof m === 'object' && m !== null && typeof (m as ChoresSnapshot).today === 'string' && Array.isArray((m as ChoresSnapshot).chores) && Array.isArray((m as ChoresSnapshot).open);

/**
 * The live snapshot: one at once, then a new one after every change. Resolves with the unsubscribe function
 * (a no-op when the subscription failed, after onError). `onError` is also called when a message says the
 * socket dropped ({ error }), which is how the dev mock simulates it; the caller keeps its last snapshot and time.
 */
export async function subscribeChores(h: Hass, onSnap: (s: ChoresSnapshot) => void, onError: (message: string) => void): Promise<() => void> {
  try {
    const off = await h.connection.subscribeMessage<unknown>((m) => {
      if (isSnapshot(m)) onSnap(m);
      else if (typeof m === 'object' && m !== null && typeof (m as { error?: unknown }).error === 'string') onError(plainError(m).message);
    }, { type: 'house_chores/subscribe' });
    return () => { off().catch(() => { /* socket already closed */ }); };
  } catch (e) {
    onError(plainError(e).message);
    return () => {};
  }
}

/** The whole list now (the poll's question). Anything that isn't a snapshot counts as no answer. */
export async function listChores(h: Hass): Promise<ChoresSnapshot> {
  const s = await call<unknown>(h, { type: 'house_chores/list' });
  if (!isSnapshot(s)) throw plainError(null);
  return s;
}

export type ChoreAction = 'done' | 'skip' | 'snooze' | 'restart';

/** Done, Skip, Snooze (needs `days`) or Restart schedule on an open occurrence. `by` names who did it; `person` (Done only, v0.36) credits their streak. */
export const act = (h: Hass, occurrenceId: string, action: ChoreAction, o: { days?: number; by?: string; person?: string } = {}) =>
  call<{ action_id: number | string; snapshot: ChoresSnapshot }>(h, { type: 'house_chores/act', occurrence_id: occurrenceId, action, ...(o.days !== undefined ? { days: o.days } : {}), ...(o.by ? { by: o.by } : {}), ...(o.person ? { person: o.person } : {}) });

/** Undo inside the server's 120 s window; rejects with "Too late to undo that." after it. */
export const undo = (h: Hass, actionId: number | string) => call<{ snapshot: ChoresSnapshot }>(h, { type: 'house_chores/undo', action_id: actionId });

/** Add (no id) or edit a chore. `first_due` ('YYYY-MM-DD') is the new chore's first due day; the server ignores it on an edit, and so do we. */
export const saveChore = (h: Hass, input: ChoreInput, o: { id?: string; by?: string; first_due?: string; next_due?: string } = {}) =>
  call<{ id: string; snapshot: ChoresSnapshot }>(h, { type: 'house_chores/chore/save', ...input, ...(o.id ? { chore_id: o.id, ...(o.next_due ? { next_due: o.next_due } : {}) } : o.first_due ? { first_due: o.first_due } : {}), ...(o.by ? { by: o.by } : {}) });

export const archiveChore = (h: Hass, id: string, by?: string) =>
  call<{ snapshot: ChoresSnapshot }>(h, { type: 'house_chores/chore/archive', chore_id: id, ...(by ? { by } : {}) });

/** A chore's photo (v0.36): base64 JPEG. `not_found` when it has none. */
export const getPhoto = (h: Hass, choreId: string) => call<{ photo: string; data: string }>(h, { type: 'house_chores/photo', chore_id: choreId });

/** Replaces the chore's photo; `data` null removes it. */
export const savePhoto = (h: Hass, choreId: string, data: string | null, by?: string) =>
  call<{ photo: string | null; snapshot: ChoresSnapshot }>(h, { type: 'house_chores/photo/save', chore_id: choreId, data, ...(by ? { by } : {}) });

export const saveCategory = (h: Hass, c: Pick<ChoreCategory, 'name' | 'icon'> & { id?: string; sort?: number }) =>
  call<{ id: string; snapshot: ChoresSnapshot }>(h, { type: 'house_chores/category/save', ...(({ id, ...rest }) => ({ ...rest, ...(id ? { category_id: id } : {}) }))(c) });

export const report = (h: Hass, days: 30 | 90 | 365) => call<ChoreReport>(h, { type: 'house_chores/report', days });

export async function history(h: Hass, q: { since: string; until?: string; chore_id?: string; limit?: number }): Promise<HistoryItem[]> {
  return (await call<{ items: HistoryItem[] }>(h, { type: 'house_chores/history', ...q })).items;
}

/** Admin only (I-083): a name-only person's chores and streak go to their Home Assistant person. */
export const movePerson = (h: Hass, from: string, to: string) =>
  call<{ chores: number; done: number; snapshot: ChoresSnapshot }>(h, { type: 'house_chores/person/move', from_person: from, to_person: to });

/** Admin only. */
export const updateSettings = (h: Hass, s: { summary_enabled?: boolean; summary_time?: string }) =>
  call<{ snapshot: ChoresSnapshot }>(h, { type: 'house_chores/settings/update', ...s });
