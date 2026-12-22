// What the screens share: the icon helper, kid-safe checks, time text, poster image, the update notice's two calls and the types the panel and screens pass around.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import { config } from '../config';
import type { EventFields } from '../model';
import type { ArrTab } from '../arr';
import { clock } from '../time';
import type { CalEvent, Hass } from '../types';

export type View = 'now' | 'rooms' | 'climate' | 'calendar' | 'security' | 'media';

/** What the detail sheet shows: one at a time. */
export type Sheet =
  | { kind: 'batteries' } | { kind: 'forecast' } | { kind: 'camera'; id: string; name: string }
  | { kind: 'event'; ev: CalEvent } | { kind: 'device'; id: string; name: string } | { kind: 'room'; area: string; tab?: 'controls' | 'chores' }
  // House chores (v0.31.0): a place with no controls, the edit form, the snooze prompt and Manage chores. `back` is the sheet to return to when this one closes.
  | { kind: 'place'; key: string } | { kind: 'chore'; id?: string; place?: string; back?: Sheet } | { kind: 'snooze'; occ: string; back?: Sheet } | { kind: 'chores' }
  | { kind: 'add' } | { kind: 'pin' } | { kind: 'appliance'; id: string } | { kind: 'strip' }
  | { kind: 'scenes' } | { kind: 'lights' } | { kind: 'appliances' } | { kind: 'settings' } | { kind: 'show'; tab: ArrTab; id: number } | { kind: 'arradd'; tab: ArrTab } | { kind: 'marked' };

/**
 * The PIN pad: pick who, then digits. `may`: which PIN kids this pad takes (by person key), asked each time, as Settings can change
 * while it is open; `kid`: the picked person is one of the PIN kids, so their own hash and wrong-try count are read, never the grown-ups'.
 */
export interface Pad { step: 'info' | 'pick' | 'nopin' | 'enter' | 'new' | 'confirm' | 'manage'; person: string; digits: string; first: string; msg: string; busy: boolean; may: (key: string) => boolean; kid: boolean }

/** "3:12 PM": a moment as the house's clock shows it. */
export const atTime = (ms: number, tz: string) => { const c = clock(new Date(ms), tz); return `${c.time}${c.ampm ? ` ${c.ampm}` : ''}`; };

/** The add-event form. */
export interface Draft extends EventFields { error: string; busy: boolean; editing?: CalEvent }

export const LOADER_HINT_KEY = 'family-dash-loader-hint';

export type Grade = 'day' | 'evening';

/** Kid-safe users, matched without regard to case ("Kiosk" or "kiosk"). */
/**
 * The signed-in user is on the kid-safe list: by their user name, or by the name or id of the person
 * linked to their login (HA's user name and person name can differ, e.g. "Kiosk" vs "Kiosk tablet").
 */
export const kidMemo = new WeakMap<object, boolean>();

export const kidUser = (h?: Hass) => {
  if (!h?.user) return false;
  const hit = kidMemo.get(h.states);
  if (hit !== undefined) return hit;
  const r = isKid(h);
  kidMemo.set(h.states, r);
  return r;
};

export const isKid = (h: Hass) => {
  const list = new Set(config.kidSafeUsers.map((u) => u.trim().toLowerCase()));
  if (!h.user || !list.size) return false;
  const names = [h.user.name];
  const uid = h.user.id;
  for (const e of Object.values(h.states)) {
    if (uid && e.entity_id.startsWith('person.') && e.attributes.user_id === uid) names.push(String(e.attributes.friendly_name ?? ''), e.entity_id.slice(7));
  }
  return names.some((n) => !!n && list.has(n.trim().toLowerCase()));
};

export const icon = (d: string, cls = 'i') => html`<svg class=${cls} viewBox="0 0 24 24" aria-hidden="true"><path d=${d}></path></svg>`;

export function posterImg(vm: { mono: string; poster: string }): TemplateResult {
  return html`<span class="pmono" aria-hidden="true">${vm.mono}</span>${vm.poster ? html`<img alt="" src=${vm.poster} loading="lazy" referrerpolicy="no-referrer"
      @error=${(e: Event) => { (e.target as HTMLElement).style.display = 'none'; }}>` : nothing}`;
}

/** Admins only: a newer signed release, from the updater's sensor. */
export function availableUpdate(host: FamilyDashPanel): string | null {
  const h = host.hass!;
  if (!h.user?.is_admin) return null;
  const latest = h.states[config.updateSensor]?.state ?? '';
  const v = (s: string) => /^v(\d+)\.(\d+)\.(\d+)/.exec(s)?.slice(1).map(Number);
  const a = v(latest), b = v(__DASH_VERSION__);
  if (!a || !b || !/^v\d+\.\d+\.\d+$/.test(latest)) return null;
  const newer = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  return newer > 0 ? latest : null;
}

export async function applyUpdate(host: FamilyDashPanel, version: string) {
  host.updating = 'Installing ' + version + '…';
  try {
    const r = await host.hass!.callService('shell_command', 'family_dash_update', { version }, undefined, false, true);
    const res = r?.response ?? r;
    if (res?.returncode === 0) {
      host.updating = `Installed ${version}. Reloading…`;
      try { localStorage.setItem('family-dash-bust', String(Date.now())); } catch { /* ignore */ }
      window.setTimeout(() => location.reload(), 1200);
    } else {
      host.updating = '';
      host.error = `Update not installed: ${String(res?.stdout ?? 'no answer').trim().slice(0, 120)}`;
    }
  } catch {
    host.updating = '';
    host.error = 'Update not installed: Home Assistant refused the request';
  }
}
