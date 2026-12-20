// What the screens share: the icon helper, kid-safe checks, time text, poster image and the types the panel and screens pass around.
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
  | { kind: 'event'; ev: CalEvent } | { kind: 'device'; id: string; name: string } | { kind: 'room'; area: string }
  | { kind: 'add' } | { kind: 'pin' } | { kind: 'appliance'; id: string } | { kind: 'strip' }
  | { kind: 'scenes' } | { kind: 'lights' } | { kind: 'appliances' } | { kind: 'settings' } | { kind: 'show'; tab: ArrTab; id: number } | { kind: 'arradd'; tab: ArrTab };

/** The PIN pad: pick an adult, (first time) a grown-up's hold, then digits. */
export interface Pad { step: 'info' | 'pick' | 'nopin' | 'enter' | 'new' | 'confirm' | 'manage'; person: string; digits: string; first: string; msg: string; busy: boolean }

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
