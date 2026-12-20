// The kid-safe screens: the PIN pad, grown-up mode, the adult bar and the PIN store, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import { mdiLockOpenVariant, mdiBackspaceOutline, mdiDialpad, mdiLockOutline } from '@mdi/js';
import { config } from '../config';
import {
  applyReset, clearPin, emptyRecord, failed, hashPin, lockedFor, newId, parseAdmin, parseRecord, PIN_ADMIN_KEY, PIN_KEY,
  PIN_LEN, setPin, setupWindow, SETUP_MS, succeeded, verifyPin, type PinAdmin, type PinRecord,
} from '../pin';
import { adults } from '../model';
import { icon, kidUser } from './shared';

// ---------- PINs (frontend user data of the signed-in user) ----------

export async function loadPins(host: FamilyDashPanel) {
  if (!kidUser(host.hass)) return;
  const seq = host.pinSeq;
  try {
    const r = await host.hass!.callWS<{ value?: unknown } | null>({ type: 'frontend/get_user_data', key: PIN_KEY });
    if (seq === host.pinSeq) host.pins = parseRecord(r?.value); // a save since then wins
    host.pinsErr = false;
  } catch { host.pins = host.pins ?? null; host.pinsErr = !host.pins; } // older HA: no PINs, the hold still works
}

export async function savePins(host: FamilyDashPanel, r: PinRecord): Promise<boolean> {
  host.pinSeq++;
  host.pins = r;
  try { await host.hass!.callWS({ type: 'frontend/set_user_data', key: PIN_KEY, value: r }); return true; } catch { return false; }
}

/** An admin's PIN controls changed: the tablet opens its own setup window, or clears its PINs once. */
export async function onPinAdmin(host: FamilyDashPanel, a: PinAdmin) {
  host.pinAdmin = a;
  if (!kidUser(host.hass)) return;
  host.setupWin = setupWindow(a, host.setupWin, Date.now());
  if (a.reset && a.reset.id !== host.pins?.resetSeen) {
    await loadPins(host);
    const next = host.pins && applyReset(a, host.pins);
    if (next) { await host.savePins(next); if (host.pad?.step === 'enter') host.pad = { ...host.pad, step: 'nopin', digits: '' }; }
  }
}

/** PIN setup is open on this tablet (an admin allowed it, 10 minutes by the tablet's clock). */
export function setupOpen(host: FamilyDashPanel): boolean { return kidUser(host.hass) && Date.now() < host.setupWin.until; }

export function setupLeft(host: FamilyDashPanel): string {
  const s = Math.max(0, Math.ceil((host.setupWin.until - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Admins (house Settings): open or close PIN setup on the tablet, or clear its PINs. Read, merge, write. */
export async function pinAdminWrite(host: FamilyDashPanel, change: 'open' | 'close' | 'reset') {
  const h = host.hass!;
  host.setMsgAt = 'pins';
  try {
    const got = await h.callWS<{ value?: unknown } | null>({ type: 'frontend/get_system_data', key: PIN_ADMIN_KEY });
    const cur = parseAdmin(got?.value);
    const now = Date.now();
    const value: PinAdmin = change === 'reset' ? { ...cur, reset: { id: newId(), at: now } }
      : { ...cur, setup: { nonce: newId(), at: now, forMs: change === 'open' ? SETUP_MS : 0 } };
    await h.callWS({ type: 'frontend/set_system_data', key: PIN_ADMIN_KEY, value });
    host.pinAdmin = value;
    host.setMsg = change === 'open' ? 'PIN setup is open on the tablet for 10 minutes.'
      : change === 'close' ? 'PIN setup is closed.' : 'The tablet’s PINs are cleared.';
  } catch { host.setMsg = 'Not changed: Home Assistant refused it.'; }
}

/** A name on Now: that adult's PIN pad; otherwise say why not, never nothing. */
export function tapPerson(host: FamilyDashPanel, e: Event, entity: string | undefined, name: string) {
  const h = host.hass!;
  if (!kidUser(h)) {
    host.pad = { step: 'info', person: '', digits: '', first: '', busy: false,
      msg: `You’re signed in as ${h.user?.name ?? 'a grown-up'}, so everything is already unlocked. Adult mode is for the kid-safe tablet.` };
    host.openSheet({ kind: 'pin' }, e);
    return;
  }
  const list = adults(h);
  if (!host.kidSafe || !list.length || (entity && list.some((a) => a.id === entity))) { openPad(host, e, entity); return; }
  openPad(host, e);
  host.pad = { ...host.pad!, step: 'pick', person: '', msg: `${name} has no Home Assistant login for a PIN.` };
}

/** The PIN pad; `person` (a tapped name on Now) skips the "who's unlocking?" step. */
export function openPad(host: FamilyDashPanel, e?: Event, person?: string) {
  const list = adults(host.hass!);
  const manage = !host.kidSafe;
  host.padThen = null;
  const one = person && list.some((a) => a.id === person) ? person : list.length === 1 ? list[0].id : '';
  host.pad = { step: manage ? 'manage' : one ? 'enter' : 'pick', person: '', digits: '', first: '', msg: '', busy: false };
  if (!manage && one) pickAdult(host, one);
  host.openSheet({ kind: 'pin' }, e);
  loadPins(host); // another tablet may have changed them
}

export function pickAdult(host: FamilyDashPanel, id: string) {
  const has = !!host.pins?.pins[id];
  host.pad = { ...host.pad!, person: id, digits: '', first: '', msg: '', step: has ? 'enter' : setupOpen(host) ? 'new' : 'nopin' };
}

export function padKey(host: FamilyDashPanel, k: string) {
  const p = host.pad;
  if (!p || p.busy || !['enter', 'new', 'confirm'].includes(p.step)) return;
  if (p.step === 'enter' && host.pins && lockedFor(host.pins, Date.now())) return;
  if (k === 'back') { host.pad = { ...p, digits: p.digits.slice(0, -1), msg: '' }; return; }
  if (!/^\d$/.test(k) || p.digits.length >= PIN_LEN) return;
  const digits = p.digits + k;
  host.pad = { ...p, digits, msg: '' };
  if (digits.length === PIN_LEN) window.setTimeout(() => padDone(host, digits), 120); // let the last dot show
}

export async function padDone(host: FamilyDashPanel, digits: string) {
  const p = host.pad;
  if (!p) return;
  const rec = host.pins ?? emptyRecord();
  if (p.step === 'enter') {
    host.pad = { ...p, busy: true };
    if (verifyPin(digits, rec.pins[p.person])) {
      if (rec.lock.fails) await host.savePins(succeeded(rec)); else host.pins = rec;
      host.pad = null;
      host.lastReal = Date.now();
      host.adultBy = p.person;
      const then = host.padThen;
      host.closeSheet();
      then?.(true);
      return;
    }
    const next = failed(rec, Date.now());
    await host.savePins(next);
    const wait = lockedFor(next, Date.now());
    host.pad = { ...p, digits: '', busy: false, msg: wait ? '' : 'Wrong PIN. Try again.' };
  } else if (p.step === 'new') {
    host.pad = { ...p, step: 'confirm', first: digits, digits: '', msg: '' };
  } else if (p.step === 'confirm') {
    if (digits !== p.first) { host.pad = { ...p, step: 'new', first: '', digits: '', msg: 'Those didn’t match. Start again.' }; return; }
    host.pad = { ...p, busy: true };
    const ok = await host.savePins(succeeded(setPin(rec, p.person, hashPin(digits))));
    if (!ok) { host.pad = { ...p, step: 'new', first: '', digits: '', busy: false, msg: 'Couldn’t save the PIN. Try again.' }; return; }
    const name = adults(host.hass!).find((a) => a.id === p.person)?.name ?? '';
    if (host.kidSafe) { host.lastReal = Date.now(); host.adultBy = p.person; host.pad = null; const then = host.padThen; host.closeSheet(); then?.(true); }
    else host.pad = { step: 'manage', person: '', digits: '', first: '', busy: false, msg: `PIN saved for ${name}.` };
  }
}

export async function clearAdultPin(host: FamilyDashPanel, id: string) {
  const name = adults(host.hass!).find((a) => a.id === id)?.name ?? '';
  const ok = await host.savePins(clearPin(host.pins ?? emptyRecord(), id));
  host.pad = { ...host.pad!, msg: ok ? `PIN cleared for ${name}.` : 'Couldn’t save. Try again.' };
}

/** Adult mode on the kid-safe tablet: a yellow bar across the top of every screen. Kid-safe is the quiet default. */
export function renderAdultBar(host: FamilyDashPanel): TemplateResult | typeof nothing {
  const h = host.hass!;
  if (!kidUser(h) || host.kidSafe) return nothing;
  const who = host.adultBy ? adults(h).find((a) => a.id === host.adultBy)?.name : '';
  return html`<div class="adultbar" role="status">${icon(mdiLockOpenVariant)}<b>${who ? `Adult mode · ${who}` : 'Adult mode'}</b>
      <span class="sub">Locks after ${Math.round(config.grownUpSeconds / 60) || 1} min without a touch</span>
      <button class="abtn" @click=${(e: Event) => openPad(host, e)}>PINs</button>
      <button class="abtn lock" @click=${host.lock}>${icon(mdiLockOutline)}Lock</button></div>`;
}

/** The way in on Rooms, Climate, Calendar and Security (on Now, tap your name): the PIN pad, nothing else.
 *  Hidden in adult mode: the bar says it. */
export function renderGrownUp(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  if (!kidUser(h) || !host.kidSafe) return html``;
  return html`<div class="grown">
      ${setupOpen(host) ? html`<span class="setupnote" role="status">PIN setup open · <span class="num">${setupLeft(host)}</span> left</span>` : nothing}
      <button class="gbtn" @click=${(e: Event) => openPad(host, e)} aria-label="Unlock adult mode with a PIN">${icon(mdiDialpad)}PIN</button></div>`;
}

export function sheetPin(host: FamilyDashPanel): TemplateResult {
  const p = host.pad;
  const h = host.hass!;
  if (!p) return html``;
  const list = adults(h);
  const who = list.find((a) => a.id === p.person);
  const rec = host.pins ?? emptyRecord();
  const stuck = !list.length ? html`No family member with a Home Assistant login found. Set <code>adults</code> in the dashboard settings.`
    : host.pinsErr ? html`PINs are unavailable right now.` : null;
  if (p.step === 'info') return html`<div class="pad"><p class="pinhint" role="status">${p.msg}</p></div>`;
  if (stuck) {
    return html`<div class="pad"><p class="pinhint" role="status">${stuck}</p></div>`;
  }
  const open = setupOpen(host) ? html`<p class="setupnote" role="status">PIN setup open · <span class="num">${setupLeft(host)}</span> left</p>` : nothing;
  const askAdmin = 'An admin can allow PIN setup from their phone (Settings → PINs).';
  if (p.step === 'pick') {
    const none = !Object.keys(rec.pins).length && !setupOpen(host);
    return html`<div class="pad">${open}${p.msg ? html`<p class="pinhint" role="status">${p.msg}</p>` : nothing}
        ${none ? html`<p class="pinhint first" role="status">No PINs yet. ${askAdmin}</p>` : nothing}<p class="muted">Who’s unlocking?</p>
        <div class="who-list">${list.map((a) => html`<button class="adult" style="--pc:${a.color}" @click=${() => pickAdult(host, a.id)}>
          <span class="av" style="background:${a.color}">${a.initial}</span>${a.name}</button>`)}</div></div>`;
  }
  if (p.step === 'manage') {
    const wait = lockedFor(rec, Date.now());
    return html`<div class="pad manage">
        <ul class="pins">${list.map((a) => html`<li><span class="av" style="background:${a.color}">${a.initial}</span><b>${a.name}</b>
          <span class="muted">${rec.pins[a.id] ? 'PIN set' : 'No PIN'}</span>
          <button class="gbtn" @click=${() => { host.pad = { ...p, step: 'new', person: a.id, digits: '', first: '', msg: '' }; }}>${rec.pins[a.id] ? 'Change' : 'Set'}</button>
          ${rec.pins[a.id] ? html`<button class="gbtn" @click=${() => clearAdultPin(host, a.id)}>Clear</button>` : nothing}</li>`)}</ul>
        ${rec.lock.fails ? html`<p class="muted">${wait ? `The pad is paused for ${Math.ceil(wait / 1000)} s after wrong tries.` : `${rec.lock.fails} wrong ${rec.lock.fails === 1 ? 'try' : 'tries'}.`}
          <button class="gbtn" @click=${() => host.savePins(succeeded(rec))}>Reset tries</button></p>` : nothing}
        <p class="msg" role="status">${p.msg}</p></div>`;
  }
  const head = html`<div class="pad-who"><span class="av" style="background:${who?.color ?? 'var(--muted)'}">${who?.initial ?? '?'}</span><b>${who?.name ?? ''}</b></div>`;
  if (p.step === 'nopin') {
    if (setupOpen(host)) { window.setTimeout(() => { if (host.pad?.step === 'nopin') host.pad = { ...host.pad, step: 'new' }; }, 0); return html``; }
    const first = !Object.keys(rec.pins).length;
    return html`<div class="pad">${head}<p class="pinhint ${first ? 'first' : ''}" role="status">${first ? 'No PINs yet.' : `No PIN yet for ${who?.name}.`} ${askAdmin}</p></div>`;
  }
  const wait = p.step === 'enter' ? lockedFor(rec, Date.now()) : 0;
  const prompt = p.step === 'enter' ? 'Enter your PIN' : p.step === 'new' ? `New PIN for ${who?.name}` : 'Enter it again';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
  return html`<div class="pad" @keydown=${(e: KeyboardEvent) => { if (/^\d$/.test(e.key)) padKey(host, e.key); else if (e.key === 'Backspace') padKey(host, 'back'); }}>
      ${head}${p.step !== 'enter' && host.kidSafe ? open : nothing}<p class="prompt">${prompt}</p>
      <div class="dots" aria-label=${`${p.digits.length} of ${PIN_LEN} digits`}>${Array.from({ length: PIN_LEN }, (_, i) => html`<i class=${i < p.digits.length ? 'f' : ''}></i>`)}</div>
      <p class="msg" role="status">${wait ? `Too many tries. Try again in ${Math.ceil(wait / 1000)} s.` : p.msg}</p>
      <div class="keys">${keys.map((k) => k === '' ? html`<span></span>`
      : html`<button class="key" ?disabled=${!!wait || p.busy} aria-label=${k === 'back' ? 'Delete' : k} @click=${() => padKey(host, k)}>${k === 'back' ? icon(mdiBackspaceOutline) : k}</button>`)}</div>
    </div>`;
}
