// What the screens share: the icon helper, kid-safe checks, time text, poster image, the update and restart calls and the types the panel and screens pass around.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import { config } from '../config';
import type { EventFields } from '../model';
import type { ArrTab } from '../arr';
import { clock } from '../time';
import type { CalEvent, Hass } from '../types';
import { socketUp } from '../chores-api';
import { cutLine } from '../cut-line';
import {
  FILES_SENSOR, LOST, NOT_BACK, RESTARTING, RESTART_WAIT_MS, filesState, lost, needsStatus, nextStep, parseStatus, restartKey, restartTaken, wantsRestart,
  type Call, type FilesFacts, type Flow, type Next,
} from '../updater';

/** This screen is offline or Home Assistant is disconnected: every control that changes something is off, and every hold but Exit (HA4). */
export const cutOff = (host: FamilyDashPanel) => !host.online || !socketUp(host.hass!);

/** The line that says why, at the top of a screen or sheet (I-105). `slot` puts it in a sheet's fixed place under the header. */
export const renderCutLine = (host: FamilyDashPanel, slot?: string): TemplateResult | typeof nothing => {
  const words = cutLine(host.online, socketUp(host.hass!));
  return words ? html`<p class="cutline" role="status" slot=${slot ?? nothing}>${words}</p>` : nothing;
};

export type View = 'now' | 'rooms' | 'climate' | 'calendar' | 'security' | 'media';

/** What the detail sheet shows: one at a time. */
export type Sheet =
  | { kind: 'batteries' } | { kind: 'forecast' } | { kind: 'camera'; id: string; name: string }
  | { kind: 'event'; ev: CalEvent } | { kind: 'device'; id: string; name: string } | { kind: 'room'; area: string; tab?: 'controls' | 'chores' }
  // House chores (v0.31.0): a place with no controls, the edit form, the snooze prompt and Manage chores. `back` is the sheet to return to when this one closes.
  | { kind: 'place'; key: string } | { kind: 'chore'; id?: string; place?: string; back?: Sheet } | { kind: 'snooze'; occ: string; back?: Sheet } | { kind: 'chores' }
  // v0.36.0: "Who did it?" for a chore that is someone else's
  | { kind: 'whodid'; occ: string; back?: Sheet }
  // and a chore's photo, which anyone who sees the row may open
  | { kind: 'photo'; id: string; back?: Sheet }
  | { kind: 'add' } | { kind: 'pin' } | { kind: 'appliance'; id: string } | { kind: 'strip' }
  | { kind: 'scenes' } | { kind: 'lights' } | { kind: 'appliances' } | { kind: 'settings' } | { kind: 'show'; tab: ArrTab; id: number } | { kind: 'arradd'; tab: ArrTab } | { kind: 'marked' };

/**
 * The PIN pad: pick who, then digits. `may`: which PIN kids this pad takes (by person key), asked each time, as Settings can change
 * while it is open; `kid`: the picked person is one of the PIN kids, so their own hash and wrong-try count are read, never the grown-ups'.
 * `own`: set only on the pad where a signed-in kid changes their own PIN. '' while it waits for the current PIN, then the stored hash
 * that PIN matched, and the new PIN's hash once it is saved.
 */
export interface Pad { step: 'info' | 'pick' | 'nopin' | 'enter' | 'new' | 'confirm' | 'manage'; person: string; digits: string; first: string; msg: string; busy: boolean; may: (key: string) => boolean; kid: boolean; own?: string }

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

const MDI_NAME = /^[a-z0-9-]+:[a-z0-9-]+$/;
/**
 * An icon Home Assistant names ("mdi:sofa"), drawn by its own element: that one knows them all, so dash.js carries none of them.
 * Without the element (or a name like that) it draws `fallback`, one of ours.
 */
export const haIcon = (name: string | null | undefined, fallback: string): TemplateResult =>
  (name && MDI_NAME.test(name) && customElements.get('ha-icon') ? html`<ha-icon icon=${name} style="--mdc-icon-size:24px"></ha-icon>` : icon(fallback));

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

// ---------- Hold to update, Hold to restart, and Home Assistant's own files (I-063) ----------
// updater.ts decides; these only make the calls.

/** This tab's memory across a reload: the message to show once, and the restart it asked for. */
const MSG_KEY = 'family-dash-files-msg', TRIED_KEY = 'family-dash-restart-tried';
export const recall = (k: string): string => { try { return sessionStorage.getItem(k) ?? ''; } catch { return ''; /* private mode */ } };
export const remember = (k: string, v: string) => { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch { /* private mode: only this page knows */ } };

/** The message the last reload carried: read once, then gone. */
export function takeFilesMsg(): string {
  const m = recall(MSG_KEY);
  remember(MSG_KEY, '');
  return m;
}

function filesFacts(host: FamilyDashPanel): FilesFacts {
  const h = host.hass!;
  const loaded = h.states[FILES_SENSOR]?.state;
  const s = host.filesStatus;
  return { expected: __DASH_HA_FILES__, loaded, status: s && s.loaded === loaded ? s.answer : null, up: socketUp(h), running: (h.config.state ?? 'RUNNING') === 'RUNNING', tried: recall(TRIED_KEY) };
}

/** The updater's shell command with one word: a version, `status`, `undo`, `add-arr` or `add-chores`. */
export async function updater(host: FamilyDashPanel, version: string): Promise<{ returncode?: number; stdout?: string }> {
  const r = await host.hass!.callService('shell_command', 'family_dash_update', { version }, undefined, false, true);
  return r?.response ?? r ?? {};
}

async function askStatus(host: FamilyDashPanel, loaded: string) {
  let answer = null;
  try { answer = parseStatus(await updater(host, 'status')); } catch { /* no answer: nothing is shown, and it is asked again after a reconnect */ }
  host.filesStatus = { loaded, answer };
}

/**
 * Called when `hass`, the connection or the updater's answer changes. Admins only, on a house with the update sensor. Asks `status`
 * once per loaded marker and connection. While the socket is down, or an update or restart is running, the last judgement stays.
 */
export function watchFiles(host: FamilyDashPanel) {
  const h = host.hass!;
  if (!h.user?.is_admin || !h.states[config.updateSensor]) { host.files = 'ok'; return; }
  if (!socketUp(h) || host.updating) return;
  const f = filesFacts(host);
  if (needsStatus(f) && host.filesAsked !== f.loaded) { host.filesAsked = f.loaded!; askStatus(host, f.loaded!); }
  host.files = filesState(f);
}

/** Runs `then` the next time the connection says `event`. Returns how to stop waiting. */
function once(host: FamilyDashPanel, event: 'ready' | 'disconnected', then: () => void): () => void {
  const c = host.hass!.connection;
  const off = () => c.removeEventListener?.(event, run);
  const run = () => { off(); then(); };
  c.addEventListener?.(event, run);
  return off;
}

function reloadIn(ms: number) {
  try { localStorage.setItem('family-dash-bust', String(Date.now())); } catch { /* ignore */ }
  window.setTimeout(() => location.reload(), ms);
}

/** The version number's tap: fetch loader.js past the browser's cache (HA lets it be kept for weeks), then reload with a fresh dash.js. */
export async function reloadFresh() {
  try { await fetch('/local/family-dash/loader.js', { cache: 'reload' }); } catch { /* offline: reload anyway */ }
  reloadIn(0);
}

/** One of the flow's calls. Home Assistant's own error pop-ups are off: the dashboard says what happened. */
async function flowCall(host: FamilyDashPanel, call: Call) {
  if (call === 'undo') {
    const res = await updater(host, 'undo');
    if (res.returncode !== 0) throw { code: 'undo', message: String(res.stdout ?? '') };
    return;
  }
  await host.hass!.callService('homeassistant', call === 'restart' ? 'restart' : 'check_config', {}, undefined, false);
}

/** Check, and then what nextStep says: undo and check again, restart, reload or stop. */
async function runFlow(host: FamilyDashPanel, flow: Flow, version = '') {
  const part = host.partsUi.used;
  /** How it ended, where the person held: an add's restart says it in its own section of Settings, the others on top. */
  const say = (msg: string) => {
    if (flow === 'added') host.partsUi = { ...host.partsUi, used: part, msg, at: 'restart' };
    else host.filesMsg = msg;
  };
  let call: Call = 'check';
  for (;;) {
    let off: (() => void) | null = null, unwatch: (() => void) | null = null, dropped = false, key = '';
    if (call === 'restart') {
      host.updating = RESTARTING;
      const f = filesFacts(host);
      if (f.loaded && f.status) key = restartKey(f.loaded, f.status.disk);
      off = once(host, 'ready', () => reloadIn(0)); // before the call: the socket may drop before it answers
      unwatch = once(host, 'disconnected', () => { dropped = true; });
    }
    let error: unknown;
    try { await flowCall(host, call); } catch (e) { error = e ?? new Error('lost'); }
    unwatch?.();
    if (key && restartTaken(error, dropped, socketUp(host.hass!))) remember(TRIED_KEY, key);
    const next: Next = nextStep(flow, call, error, socketUp(host.hass!), version);
    if ('call' in next) { call = next.call; continue; }
    if (off && next.end !== 'restarting') off();
    if (next.end === 'reload') {
      if (next.keep) remember(MSG_KEY, next.msg);
      host.updating = next.msg;
      reloadIn(1200);
    } else if (next.end === 'stay') {
      host.updating = '';
      say(next.msg);
      if (next.onReady) once(host, 'ready', () => reloadIn(0));
    } else {
      host.updating = next.msg;
      window.setTimeout(() => {
        if (host.updating !== next.msg) return;
        off?.();
        host.updating = '';
        // Minutes later the Settings sheet may be closed, and reopening it starts its sections afresh.
        if (flow === 'added' && host.sheet?.kind !== 'settings') host.filesMsg = NOT_BACK;
        else say(NOT_BACK);
      }, RESTART_WAIT_MS);
    }
    return;
  }
}

export async function applyUpdate(host: FamilyDashPanel, version: string) {
  if (host.updating) return;
  host.filesMsg = '';
  host.updating = 'Installing ' + version + '…';
  try {
    const res = await updater(host, version);
    if (res.returncode === 0) {
      remember(TRIED_KEY, ''); // other files now: a restart is worth offering again
      if (wantsRestart(res.stdout)) await runFlow(host, 'update', version); // checks, never restarts
      else {
        host.updating = `Installed ${version}. Reloading…`;
        reloadIn(1200);
      }
    } else {
      host.updating = '';
      host.error = `Update not installed: ${String(res.stdout ?? 'no answer').trim().slice(0, 120)}`;
    }
  } catch (e) {
    host.updating = '';
    // The updater runs inside Home Assistant and goes on without this screen: only Home Assistant's own error says it didn't run.
    if (lost(e, socketUp(host.hass!))) {
      host.filesMsg = LOST;
      once(host, 'ready', () => reloadIn(0));
    } else host.error = 'Update not installed: Home Assistant refused the request';
  }
}

/**
 * Hold to restart: the configuration is checked again, as it can change while the files wait, then Home Assistant restarts.
 * `flow` 'added': after an add from Settings, which leaves the update's messages alone.
 */
export async function restartHa(host: FamilyDashPanel, flow: 'restart' | 'added' = 'restart') {
  if (host.updating) return;
  if (flow === 'restart') host.filesMsg = '';
  host.updating = 'Checking the configuration…';
  await runFlow(host, flow);
}

export const RESTART_TITLE = 'Restart Home Assistant to finish the update';
export const RESTART_DETAIL = 'Automations stop for about a minute.';

/** A button's popover menu (class popmenu, with an id its button names in popovertarget): in the top layer, under the button, right edges lined up, 8 px from every edge. */
export const placeMenu = (e: Event) => place(e.currentTarget as HTMLElement);
/** The sheet scrolled: an open menu follows its button. */
export const followMenus = (root: ParentNode) => root.querySelectorAll<HTMLElement>('.popmenu').forEach(place);
function place(pop: HTMLElement) {
  const btn = (pop.getRootNode() as ShadowRoot).querySelector(`[popovertarget="${pop.id}"]`);
  if (!btn || !pop.matches(':popover-open')) return;
  const r = btn.getBoundingClientRect();
  pop.style.left = `${Math.max(8, Math.min(innerWidth - 8 - pop.offsetWidth, r.right - pop.offsetWidth))}px`;
  pop.style.top = `${Math.max(8, Math.min(innerHeight - 8 - pop.offsetHeight, r.bottom + 8))}px`;
}
/** A tap on one of the menu's items: close the menu. */
export const closePopMenu = (e: Event) => (e.currentTarget as HTMLElement).closest<HTMLElement>('.popmenu')?.hidePopover();
