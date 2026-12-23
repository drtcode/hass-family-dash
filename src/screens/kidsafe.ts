// The kid-safe screens: the PIN pad, grown-up mode, the adult bar and the PIN store, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import { mdiLockOpenVariant, mdiBackspaceOutline, mdiDialpad, mdiLockOutline } from '@mdi/js';
import { config } from '../config';
import {
  applyReset, changeKidPin, clearKidPin, clearPin, clearTries, emptyRecord, failed, hashPin, keepTries, lockedFor, lockOf, movePins, newId, parseAdmin, parseRecord, PIN_ADMIN_KEY,
  parseWindow, PIN_KEY, PIN_LEN, setKidPin, setPin, setupWindow, SETUP_MS, succeeded, verifyPin, type PinAdmin, type PinRecord, type SetupWindow,
} from '../pin';
import { adults, people, type AdultVM } from '../model';
import { padFits, pinKids, pinRole } from '../kids';
import { personKey } from '../arr';
import { isPersonKey } from '../settings';
import { cutOff, icon, kidUser, recall, remember, type Pad } from './shared';

// ---------- PINs (frontend user data of the signed-in user) ----------

/** Reads the record into `host.pins`. False when it wasn't read, so `host.pins` may be out of date. */
export async function loadPins(host: FamilyDashPanel): Promise<boolean> {
  if (!kidUser(host.hass)) return false;
  const seq = host.pinSeq;
  try {
    const r = await host.hass!.callWS<{ value?: unknown } | null>({ type: 'frontend/get_user_data', key: PIN_KEY });
    if (seq === host.pinSeq) { // a save since then wins: a stale read moves nothing and saves nothing
      const read = parseRecord(r?.value), moved = movePins(read, host.houseLayer.links);
      const kept = host.pinsUnsaved && host.pins ? keepTries(moved, host.pins) : moved;
      // The stored tries cover this screen's: nothing is left to keep, so a later "Reset tries" on another screen stands.
      if (kept === moved) host.pinsUnsaved = false;
      host.pins = kept;
      // In the same step, with no wait: a save that fails is harmless, the next read moves and keeps it again.
      if (kept !== read) void savePins(host, kept);
    }
    host.pinsErr = false;
    return true;
  } catch { host.pins = host.pins ?? null; host.pinsErr = !host.pins; return false; } // older HA: no PINs, the hold still works
}

export async function savePins(host: FamilyDashPanel, r: PinRecord): Promise<boolean> {
  const seq = ++host.pinSeq;
  host.pins = r;
  let ok = true;
  try { await host.hass!.callWS({ type: 'frontend/set_user_data', key: PIN_KEY, value: r }); } catch { ok = false; /* the caller says so; its tries are kept (I-128) */ }
  if (seq === host.pinSeq) host.pinsUnsaved = !ok; // an older save that ends later says nothing about the newest
  return ok;
}

/**
 * The house settings name a link this record hasn't been through (I-083): move the kid PIN in memory at once, then read the stored
 * record, which moves and saves it (loadPins).
 */
export function followLinks(host: FamilyDashPanel) {
  const links = host.houseLayer.links;
  if (!kidUser(host.hass) || !links?.some((l) => !host.pins?.linksSeen?.includes(l.id))) return;
  if (host.pins) host.pins = movePins(host.pins, links);
  void loadPins(host);
}

/** The tablet's setup window, kept over a reload: without it, a reload gives a setup it has seen another 10 minutes. */
const SETUP_KEY = 'family-dash-pin-setup';
export function recallSetup(): SetupWindow {
  try { return parseWindow(JSON.parse(recall(SETUP_KEY) || 'null'), Date.now()); } catch { return { until: 0 }; /* not ours: nothing open */ }
}

/** An admin's PIN controls changed: the tablet opens its own setup window, or clears its PINs once. */
export async function onPinAdmin(host: FamilyDashPanel, a: PinAdmin) {
  host.pinAdmin = a;
  if (!kidUser(host.hass)) return;
  host.setupWin = setupWindow(a, host.setupWin, Date.now());
  remember(SETUP_KEY, JSON.stringify(host.setupWin));
  recheckSetup(host);
  if (a.reset && a.reset.id !== host.pins?.resetSeen) {
    await loadPins(host);
    const next = host.pins && applyReset(a, host.pins);
    if (!next) return;
    await host.savePins(next);
    if (host.pad?.step === 'info' && host.pad.own !== undefined) endOwn(host); // "Your PIN is changed." is no longer true
    else if (host.pad?.step !== 'enter') recheckSetup(host); // a kid changing their PIN must not put one back after a reset
    else if (host.pad.own !== undefined) endOwn(host);
    else host.pad = { ...host.pad, step: 'nopin', digits: '' };
  }
}

/**
 * PIN setup is open on this tablet (an admin allowed it, 10 minutes by the tablet's clock). With `key`: open for that person, which a
 * window for one person is for them only. Anyone deciding whether someone may set a PIN passes the key.
 */
export function setupOpen(host: FamilyDashPanel, key?: string): boolean {
  const w = host.setupWin;
  return kidUser(host.hass) && Date.now() < w.until && (key === undefined || w.person === undefined || w.person === key);
}

/** "PIN setup open for Kai · 9:41 left" (without a name when it is open for everyone). */
function setupNote(host: FamilyDashPanel): TemplateResult {
  const key = host.setupWin.person;
  const name = key === undefined ? '' : whoIs(host, key)?.name ?? people(host.hass!).find((p) => personKey(p) === key)?.name.split(/\s+/)[0] ?? '';
  return html`PIN setup open${name ? ` for ${name}` : ''} · <span class="num">${setupLeft(host)}</span> left`;
}

export function setupLeft(host: FamilyDashPanel): string {
  const s = Math.max(0, Math.ceil((host.setupWin.until - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Admins (house Settings): open or close PIN setup on the tablet, or clear its PINs. Read, merge, write. */
export async function pinAdminWrite(host: FamilyDashPanel, change: 'open' | 'close' | 'reset', person?: string): Promise<boolean> {
  const h = host.hass!;
  host.setMsgAt = 'pins';
  // Never write a window that would be read as everyone's.
  if (person !== undefined && !isPersonKey(person)) { host.setMsg = 'Not changed.'; return false; }
  try {
    const got = await h.callWS<{ value?: unknown } | null>({ type: 'frontend/get_system_data', key: PIN_ADMIN_KEY });
    const cur = parseAdmin(got?.value);
    const now = Date.now();
    const value: PinAdmin = change === 'reset' ? { ...cur, reset: { id: newId(), at: now } }
      : { ...cur, setup: { nonce: newId(), at: now, forMs: change === 'open' ? SETUP_MS : 0, ...(change === 'open' && person !== undefined ? { person } : {}) } };
    await h.callWS({ type: 'frontend/set_system_data', key: PIN_ADMIN_KEY, value });
    host.pinAdmin = value;
    host.setMsg = change === 'open' ? 'PIN setup is open on the tablet for 10 minutes.'
      : change === 'close' ? 'PIN setup is closed.' : 'The tablet’s PINs are cleared.';
    return true;
  } catch { host.setMsg = 'Not changed: Home Assistant refused it.'; return false; }
}

/**
 * A setup open for one person would set them a grown-up PIN once their kid PIN is gone: close it before that. `person`: only if it is
 * theirs. A setup for everyone stays as the admin left it. False when it couldn't be closed (`host.setMsg` says so).
 */
export async function closePersonSetup(host: FamilyDashPanel, person?: string): Promise<boolean> {
  const s = host.pinAdmin.setup;
  const theirs = s?.person !== undefined && s.forMs > 0 && (person === undefined || s.person === person);
  return !theirs || pinAdminWrite(host, 'close');
}

/** The stored hash that belongs to the picked person: a kid's is never read by the adult check, or the other way round. */
const hashFor = (r: PinRecord, id: string, kid: boolean) => (kid ? r.kidPins?.[id] : r.pins[id]);
/** A grown-up or a PIN kid, for the pad's head and messages. */
const whoIs = (host: FamilyDashPanel, id: string): AdultVM | undefined => [...adults(host.hass!), ...pinKids(host.hass!)].find((a) => a.id === id);
const BLANK = { person: '', digits: '', first: '', busy: false, may: (_key: string) => false, kid: false };
/** The PIN kids an open pad takes. */
export const padKids = (host: FamilyDashPanel, p: Pad) => pinKids(host.hass!).filter((k) => p.may(k.id));

/** A name on Now: that person's PIN pad; otherwise say why not, never nothing. */
export function tapPerson(host: FamilyDashPanel, e: Event, entity: string | undefined, name: string) {
  const h = host.hass!;
  if (!kidUser(h)) {
    host.pad = { ...BLANK, step: 'info',
      msg: `You’re signed in as ${h.user?.name ?? 'a grown-up'}, so everything is already unlocked. Adult mode is for the kid-safe tablet.` };
    host.openSheet({ kind: 'pin' }, e);
    return;
  }
  const key = personKey({ entity, name });
  const all = [...adults(h), ...pinKids(h)];
  if (!host.kidSafe || !all.length || all.some((a) => a.id === key)) { openPad(host, e, key); return; }
  openPad(host, e);
  host.pad = { ...host.pad!, step: 'pick', person: '', kid: false, msg: `${name.split(/\s+/)[0]} has no PIN here. A grown-up can add one.` };
}

/**
 * The PIN pad; `person` (a tapped name on Now) skips the "who's unlocking?" step. `may` says which PIN kids it takes: all of them
 * from a name or the PIN button; gate() takes only those whose own limit allows what was tapped.
 */
export function openPad(host: FamilyDashPanel, e?: Event, person?: string, may: Pad['may'] = () => true) {
  const all = [...adults(host.hass!), ...pinKids(host.hass!).filter((k) => may(k.id))].map((a) => a.id);
  const manage = !host.kidSafe;
  host.padThen = null;
  const one = person && all.includes(person) ? person : all.length === 1 ? all[0] : '';
  host.pad = { ...BLANK, may, step: manage ? 'manage' : one ? 'enter' : 'pick', msg: '' };
  if (!manage && one) pickAdult(host, one);
  host.openSheet({ kind: 'pin' }, e);
  loadPins(host); // another tablet may have changed them
}

export function pickAdult(host: FamilyDashPanel, id: string) {
  const kid = !adults(host.hass!).some((a) => a.id === id);
  const has = !!host.pins && !!hashFor(host.pins, id, kid);
  host.pad = { ...host.pad!, own: undefined, person: id, kid, digits: '', first: '', msg: '', step: has ? 'enter' : setupOpen(host, id) ? 'new' : 'nopin' };
}

// ---------- A signed-in kid changes their own PIN (I-067) ----------

/** The amber bar's Change PIN: the current PIN, then the new one twice. No admin and no setup window: the current PIN is the proof. */
export function openOwnPin(host: FamilyDashPanel, e?: Event) {
  const id = host.kidBy;
  if (!id) return;
  host.padThen = null;
  host.pad = { ...BLANK, own: '', step: 'enter', person: id, kid: true, may: (k) => k === id, msg: '' };
  host.openSheet({ kind: 'pin' }, e);
  loadPins(host); // another screen may have changed it
}

/** May this pad still save? Its kid is signed in now, and the stored PIN is still the one they typed. */
const ownOk = (host: FamilyDashPanel, p: Pad) => host.kidActive && host.kidBy === p.person && host.pins?.kidPins?.[p.person] === p.own;

/** A change that can't go on, whatever the reason: nothing is saved, and the pad is an ordinary one from here (`own` cleared). */
function endOwn(host: FamilyDashPanel) {
  const p = host.pad;
  if (!p) return;
  if (!host.kidActive || host.kidBy !== p.person) { host.closeSheet(); return; }
  const next = { ...p, own: undefined, digits: '', first: '', busy: false };
  host.pad = host.pins?.kidPins?.[p.person] ? { ...next, step: 'info', msg: 'Your PIN changed. Nothing was saved.' } : { ...next, step: 'nopin', msg: '' };
}

/** The new PIN over the old one, on a fresh read. After each wait it stops if the pad is gone or has moved on. */
async function saveOwn(host: FamilyDashPanel, p: Pad, digits: string) {
  const busy = { ...p, busy: true };
  const retry: Pad = { ...p, step: 'new', digits: '', first: '', busy: false, msg: 'Couldn’t save the PIN. Try again.' };
  host.pad = busy;
  const read = await loadPins(host);
  if (host.pad !== busy) return;
  const old = host.pins ?? emptyRecord();
  const here = host.kidActive && host.kidBy === p.person;
  // The save writes the whole record: without a fresh read it could undo a change or a reset from another screen.
  if (here && !read) { host.pad = retry; return; }
  const hash = hashPin(digits);
  const next = here ? changeKidPin(old, p.person, p.own!, hash) : null;
  if (!next) { endOwn(host); return; }
  const ok = await host.savePins(next);
  if (!ok && host.pins === next) host.pins = old; // savePins sets it first: the old PIN still works
  if (host.pad !== busy) return;
  if (!ok) { host.pad = retry; return; }
  if (host.pins?.kidPins?.[p.person] !== hash) { endOwn(host); return; } // an admin reset the PINs while it was saving
  // `own` stays, as the new hash: a reset that is carried out after this still ends the pad (onPinAdmin).
  host.pad = { ...p, own: hash, step: 'info', digits: '', first: '', busy: false, msg: 'Your PIN is changed.' };
}

export function padKey(host: FamilyDashPanel, k: string) {
  const p = host.pad;
  if (!p || p.busy || !['enter', 'new', 'confirm'].includes(p.step)) return;
  if (p.step === 'enter' && host.pins && lockedFor(host.pins, Date.now(), p.kid ? p.person : undefined)) return;
  if (k === 'back') { host.pad = { ...p, digits: p.digits.slice(0, -1), msg: '' }; return; }
  if (!/^\d$/.test(k) || p.digits.length >= PIN_LEN) return;
  const digits = p.digits + k;
  host.pad = { ...p, digits, msg: '' };
  if (digits.length === PIN_LEN) window.setTimeout(() => padDone(host, digits), 120); // let the last dot show
}

/**
 * Settings changed under an open pad, or it is about to check, save or sign in: the role it picked its person with may be old (a
 * grown-up just made a PIN kid must neither set nor use a grown-up PIN). Then it starts that person again in the role they have now,
 * or goes back to the names (in adult mode: to the list of PINs). True when it did.
 */
export function recheckPad(host: FamilyDashPanel): boolean {
  const p = host.pad;
  if (!p?.person || padFits(host.hass!, p)) return false;
  host.pad = { ...p, own: undefined, step: host.kidSafe ? 'pick' : 'manage', person: '', kid: false, digits: '', first: '', busy: false, msg: '' };
  const role = pinRole(host.hass!, p.person);
  if (host.kidSafe && (role === 'adult' || (role === 'kid' && p.may(p.person)))) pickAdult(host, p.person);
  return true;
}

/**
 * A kid-safe pad takes a new PIN only while setup is open for its person. Since it asked, the admin may have closed setup or opened it
 * for someone else, or its time ran out: then it saves nothing and says so. (In adult mode a grown-up sets PINs with setup closed.)
 * A busy pad is left alone: its save has started. True when it did.
 * A kid's own-PIN pad needs no setup window: it asks ownOk() instead.
 */
export function recheckSetup(host: FamilyDashPanel): boolean {
  const p = host.pad;
  if (!p || p.busy || (p.step !== 'new' && p.step !== 'confirm')) return false;
  if (p.own !== undefined) {
    if (ownOk(host, p)) return false;
    endOwn(host);
    return true;
  }
  if (!host.kidSafe || setupOpen(host, p.person)) return false;
  host.pad = { ...p, step: 'nopin', digits: '', first: '', msg: '' };
  return true;
}

/** After a save, which takes a moment: is `p`, the pad as it was, out of date? The open pad is put right if so. */
function stale(host: FamilyDashPanel, p: Pad): boolean {
  recheckPad(host);
  return !padFits(host.hass!, p);
}

/** The right PIN: an adult starts adult mode, a kid is signed in, and what was tapped carries on. */
function signIn(host: FamilyDashPanel, p: Pad) {
  if (stale(host, p)) return;
  host.pad = null;
  const then = host.padThen;
  host.signIn(p.person, p.kid);
  host.closeSheet();
  // While cut, what was tapped doesn't carry on: the person is signed in, and taps again when the connection is back (HA4).
  if (!cutOff(host)) then?.(true);
}

export async function padDone(host: FamilyDashPanel, digits: string) {
  const p = host.pad;
  if (!p || p.digits !== digits || recheckPad(host) || recheckSetup(host)) return; // the pad moved on under these digits, or does so now
  const rec = host.pins ?? emptyRecord();
  const kid = p.kid ? p.person : undefined;
  if (p.step === 'enter') {
    const busy = { ...p, busy: true };
    host.pad = busy;
    const stored = hashFor(rec, p.person, p.kid);
    if (verifyPin(digits, stored)) {
      if (lockOf(rec, kid).fails) await host.savePins(succeeded(rec, kid)); else host.pins = rec;
      if (p.own === undefined) signIn(host, p);
      else if (host.pad === busy) host.pad = { ...p, own: stored!, step: 'new', digits: '', msg: '' };
      return;
    }
    const next = failed(rec, Date.now(), kid);
    await host.savePins(next);
    if (p.own === undefined ? stale(host, p) : host.pad !== busy) return;
    const wait = lockedFor(next, Date.now(), kid);
    host.pad = { ...p, digits: '', busy: false, msg: wait ? '' : 'Wrong PIN. Try again.' };
  } else if (p.step === 'new') {
    host.pad = { ...p, step: 'confirm', first: digits, digits: '', msg: '' };
  } else if (p.step === 'confirm') {
    if (digits !== p.first) { host.pad = { ...p, step: 'new', first: '', digits: '', msg: 'Those didn’t match. Start again.' }; return; }
    if (p.own !== undefined) { await saveOwn(host, p, digits); return; }
    host.pad = { ...p, busy: true };
    const ok = await host.savePins(succeeded((p.kid ? setKidPin : setPin)(rec, p.person, hashPin(digits)), kid));
    if (!ok) { if (!stale(host, p)) host.pad = { ...p, step: 'new', first: '', digits: '', busy: false, msg: 'Couldn’t save the PIN. Try again.' }; return; }
    if (host.kidSafe) signIn(host, p);
    else host.pad = { ...BLANK, may: p.may, step: 'manage', msg: `PIN saved for ${whoIs(host, p.person)?.name ?? ''}.` };
  }
}

export async function clearAdultPin(host: FamilyDashPanel, id: string, kid = false) {
  const name = whoIs(host, id)?.name ?? '';
  const ok = await host.savePins((kid ? clearKidPin : clearPin)(host.pins ?? emptyRecord(), id));
  host.pad = { ...host.pad!, msg: ok ? `PIN cleared for ${name}.` : 'Couldn’t save. Try again.' };
}

/**
 * Adult mode on the kid-safe tablet: a yellow bar across the top of every screen. A signed-in kid gets the same bar with their name
 * and Change PIN (no PINs). Kid-safe is the quiet default.
 */
export function renderAdultBar(host: FamilyDashPanel): TemplateResult | typeof nothing {
  const h = host.hass!;
  if (!kidUser(h)) return nothing;
  const mins = Math.round(config.grownUpSeconds / 60) || 1;
  const lock = html`<button class="abtn lock" @click=${host.lock}>${icon(mdiLockOutline)}Lock</button>`;
  if (host.kidActive) {
    const name = pinKids(h).find((k) => k.id === host.kidBy)?.name ?? '';
    // On a phone " is signed in" is hidden from sight (still read aloud), so the name isn't cut.
    return html`<div class="adultbar" role="status">${icon(mdiLockOpenVariant)}<b>${name}<span class="si">${' is signed in'}</span></b>
        <span class="sub">Ends after ${mins} min without a touch</span>
        ${host.pins?.kidPins?.[host.kidBy!] ? html`<button class="abtn own" ?disabled=${cutOff(host)} @click=${(e: Event) => openOwnPin(host, e)}>Change PIN</button>` : nothing}
        ${lock}</div>`;
  }
  if (host.kidSafe) return nothing;
  const who = host.adultBy ? adults(h).find((a) => a.id === host.adultBy)?.name : '';
  return html`<div class="adultbar" role="status">${icon(mdiLockOpenVariant)}<b>${who ? `Adult mode · ${who}` : 'Adult mode'}</b>
      <span class="sub">Locks after ${mins} min without a touch</span>
      <button class="abtn" @click=${(e: Event) => openPad(host, e)}>PINs</button>
      ${lock}</div>`;
}

/** The way in on Rooms, Climate, Calendar and Security (on Now, tap your name): the PIN pad, nothing else.
 *  Hidden in adult mode: the bar says it. */
export function renderGrownUp(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  if (!kidUser(h) || !host.kidSafe) return html``;
  return html`<div class="grown">
      ${setupOpen(host) ? html`<span class="setupnote" role="status">${setupNote(host)}</span>` : nothing}
      <button class="gbtn" @click=${(e: Event) => openPad(host, e)} aria-label="Unlock with a PIN">${icon(mdiDialpad)}PIN</button></div>`;
}

/** One line per pad with wrong tries, saying whose it is; "Reset tries" clears them all. */
function tries(host: FamilyDashPanel, rec: PinRecord): TemplateResult | typeof nothing {
  const kids = pinKids(host.hass!);
  const locks = [{ whose: 'The grown-ups’ pad', lock: rec.lock },
    ...Object.entries(rec.kidLocks ?? {}).map(([id, lock]) => ({ whose: `${kids.find((k) => k.id === id)?.name ?? 'A kid'}’s pad`, lock }))].filter((x) => x.lock.fails);
  if (!locks.length) return nothing;
  return html`${locks.map(({ whose, lock }) => {
    const wait = Math.max(0, lock.until - Date.now());
    return html`<p class="muted tryline">${wait ? `${whose} is paused for ${Math.ceil(wait / 1000)} s.` : `${whose}: ${lock.fails} wrong ${lock.fails === 1 ? 'try' : 'tries'}.`}</p>`;
  })}<button class="gbtn" ?disabled=${cutOff(host)} @click=${() => host.savePins(clearTries(rec))}>Reset tries</button>`;
}

export function sheetPin(host: FamilyDashPanel): TemplateResult {
  const p = host.pad;
  const h = host.hass!;
  if (!p) return html``;
  const list = adults(h);
  const allKids = pinKids(h);
  const kids = p.step === 'manage' ? allKids : padKids(host, p);
  const who = [...list, ...allKids].find((a) => a.id === p.person);
  const rec = host.pins ?? emptyRecord();
  const stuck = !list.length && !kids.length
    ? html`Nobody here can unlock with a PIN. An admin can check who has a Home Assistant login, <code>adults</code> in the YAML settings, and who is hidden (Settings → Names and hiding).`
    : host.pinsErr ? html`PINs are unavailable right now.` : null;
  if (p.step === 'info') return html`<div class="pad"><p class="pinhint" role="status">${p.msg}</p></div>`;
  if (stuck) {
    return html`<div class="pad"><p class="pinhint" role="status">${stuck}</p></div>`;
  }
  const open = setupOpen(host) ? html`<p class="setupnote" role="status">${setupNote(host)}</p>` : nothing;
  const askAdmin = 'An admin can allow PIN setup from their phone (Settings → People).';
  const noPins = !Object.keys(rec.pins).length && !Object.keys(rec.kidPins ?? {}).length;
  if (p.step === 'pick') {
    return html`<div class="pad">${open}${p.msg ? html`<p class="pinhint" role="status">${p.msg}</p>` : nothing}
        ${noPins && !setupOpen(host) ? html`<p class="pinhint first" role="status">No PINs yet. ${askAdmin}</p>` : nothing}<p class="muted">Who’s unlocking?</p>
        <div class="who-list">${[...list, ...kids].map((a) => html`<button class="adult" style="--pc:${a.color}" @click=${() => pickAdult(host, a.id)}>
          <span class="av" style="background:${a.color}">${a.initial}</span>${a.name}</button>`)}</div></div>`;
  }
  if (p.step === 'manage') {
    const row = (a: AdultVM, kid: boolean) => {
      const has = !!hashFor(rec, a.id, kid);
      return html`<li><span class="av" style="background:${a.color}">${a.initial}</span><b>${a.name}</b>
          <span class="muted">${has ? 'PIN set' : 'No PIN'}</span>
          <button class="gbtn" ?disabled=${cutOff(host)} @click=${() => { host.pad = { ...p, step: 'new', person: a.id, kid, digits: '', first: '', msg: '' }; }}>${has ? 'Change' : 'Set'}</button>
          ${has ? html`<button class="gbtn" ?disabled=${cutOff(host)} @click=${() => clearAdultPin(host, a.id, kid)}>Clear</button>` : nothing}</li>`;
    };
    return html`<div class="pad manage">
        <ul class="pins">${list.map((a) => row(a, false))}${kids.map((a) => row(a, true))}</ul>
        ${tries(host, rec)}
        <p class="msg" role="status">${p.msg}</p></div>`;
  }
  const head = html`<div class="pad-who"><span class="av" style="background:${who?.color ?? 'var(--muted)'}">${who?.initial ?? '?'}</span><b>${who?.name ?? ''}</b></div>`;
  if (p.step === 'nopin') {
    if (setupOpen(host, p.person)) { window.setTimeout(() => { if (host.pad?.step === 'nopin') host.pad = { ...host.pad, step: 'new' }; }, 0); return html``; }
    return html`<div class="pad">${head}<p class="pinhint ${noPins ? 'first' : ''}" role="status">${noPins ? 'No PINs yet.' : `No PIN yet for ${who?.name}.`} ${askAdmin}</p></div>`;
  }
  const wait = p.step === 'enter' ? lockedFor(rec, Date.now(), p.kid ? p.person : undefined) : 0;
  const own = p.own !== undefined;
  const prompt = p.step === 'enter' ? (own ? 'Enter your current PIN' : 'Enter your PIN')
    : p.step === 'new' ? (own ? 'Choose a new PIN' : `New PIN for ${who?.name}`) : 'Enter it again';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
  return html`<div class="pad" @keydown=${(e: KeyboardEvent) => { if (/^\d$/.test(e.key)) padKey(host, e.key); else if (e.key === 'Backspace') padKey(host, 'back'); }}>
      ${head}${p.step !== 'enter' && host.kidSafe ? open : nothing}<p class="prompt">${prompt}</p>
      <div class="dots" aria-label=${`${p.digits.length} of ${PIN_LEN} digits`}>${Array.from({ length: PIN_LEN }, (_, i) => html`<i class=${i < p.digits.length ? 'f' : ''}></i>`)}</div>
      <p class="msg" role="status">${wait ? `Too many tries. Try again in ${Math.ceil(wait / 1000)} s.` : p.msg}</p>
      <div class="keys">${keys.map((k) => k === '' ? html`<span></span>`
      : html`<button class="key" ?disabled=${!!wait || p.busy} aria-label=${k === 'back' ? 'Delete' : k} @click=${() => padKey(host, k)}>${k === 'back' ? icon(mdiBackspaceOutline) : k}</button>`)}</div>
    </div>`;
}
