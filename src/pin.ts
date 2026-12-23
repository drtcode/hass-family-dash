// Adult PINs on the kid-safe tablet: hashing, checking and the cool-down.
// Pure: the panel stores the record in Home Assistant's frontend user data
// (key PIN_KEY) for the signed-in Kiosk user. A PIN keeps young kids out; it is
// not a security boundary (Kiosk can read its own data, and 4 digits are few).

import { pbkdf2, utf8 } from './pbkdf2.ts';
import { ID, isPersonKey, LINKS_MAX, type Link } from './settings.ts';

export const PIN_KEY = 'family-dash-pins';
export const PIN_LEN = 4;
export const ITERATIONS = 20_000;
/** Wrong tries before a cool-down; the first lasts this long, then doubles. */
export const TRIES = 5;
export const COOL_MS = 60_000;
export const COOL_MAX_MS = 15 * 60_000;

export interface PinLock { fails: number; until: number }
export interface PinRecord { v: 1; pins: Record<string, string>; lock: PinLock;
  /**
   * Kid PINs (I-059), by person key, apart from `pins`: the adult check reads `pins` only and the kid check `kidPins` only, so a kid's PIN
   * can never open adult mode. Each kid also has their own wrong-try count: one shared count would let a kid try adult PINs, sign in as
   * themselves and start again.
   */
  kidPins?: Record<string, string>;
  kidLocks?: Record<string, PinLock>;
  /** The last admin "Reset tablet PINs" this tablet carried out (one-shot). */
  resetSeen?: string;
  /** The ids of the house's links this record has been through, so each moves a kid PIN once. */
  linksSeen?: string[] }

export const emptyRecord = (): PinRecord => ({ v: 1, pins: {}, lock: { fails: 0, until: 0 } });

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const HASH = /^[A-Za-z0-9+/]+=*\.[A-Za-z0-9+/]+=*$/;

/** Whatever HA hands back (nothing, an old shape, junk): a usable record. */
export function parseRecord(x: unknown): PinRecord {
  const r = emptyRecord();
  if (!x || typeof x !== 'object' || (x as any).v !== 1) return r;
  const pins = (x as any).pins;
  if (pins && typeof pins === 'object') {
    for (const [id, h] of Object.entries(pins)) if (typeof h === 'string' && HASH.test(h)) r.pins[id] = h;
  }
  const goodLock = (l: any): l is PinLock => !!l && Number.isFinite(l.fails) && Number.isFinite(l.until);
  const lock = (x as any).lock;
  if (goodLock(lock)) r.lock = { fails: Math.max(0, lock.fails), until: Math.max(0, lock.until) };
  const kidPins = (x as any).kidPins;
  if (kidPins && typeof kidPins === 'object') {
    const good = Object.entries(kidPins).filter(([, h]) => typeof h === 'string' && HASH.test(h));
    if (good.length) r.kidPins = Object.fromEntries(good) as Record<string, string>;
  }
  const kidLocks = (x as any).kidLocks;
  if (kidLocks && typeof kidLocks === 'object') {
    const good = Object.entries(kidLocks).flatMap(([k, l]) => (goodLock(l) ? [[k, { fails: Math.max(0, l.fails), until: Math.max(0, l.until) }]] : []));
    if (good.length) r.kidLocks = Object.fromEntries(good);
  }
  if (typeof (x as any).resetSeen === 'string' && (x as any).resetSeen.length <= 64) r.resetSeen = (x as any).resetSeen;
  const seen = (x as any).linksSeen;
  if (Array.isArray(seen)) {
    const good = seen.filter((i): i is string => typeof i === 'string' && ID.test(i)).slice(-LINKS_MAX);
    if (good.length) r.linksSeen = good;
  }
  return r;
}

export const validPin = (pin: string) => new RegExp(`^\\d{${PIN_LEN}}$`).test(pin);

function derive(pin: string, salt: Uint8Array, iterations: number): Uint8Array {
  return pbkdf2(utf8(pin), salt, iterations, 16);
}

/** "salt.hash", both base64: a fresh random salt each time. */
export function hashPin(pin: string, iterations = ITERATIONS, salt = crypto.getRandomValues(new Uint8Array(8))): string {
  return `${b64(salt)}.${b64(derive(pin, salt, iterations))}`;
}

export function verifyPin(pin: string, stored: string | undefined, iterations = ITERATIONS): boolean {
  if (!stored || !HASH.test(stored) || !validPin(pin)) return false;
  const [s, h] = stored.split('.');
  const want = unb64(h), got = derive(pin, unb64(s), iterations);
  if (want.length !== got.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

const NO_LOCK: PinLock = { fails: 0, until: 0 };
/** The wrong-try count behind one pad: a kid's own (`kid` is their person key), or the grown-ups' shared one. */
export const lockOf = (r: PinRecord, kid?: string): PinLock => (kid === undefined ? r.lock : r.kidLocks?.[kid] ?? NO_LOCK);
const withLock = (r: PinRecord, lock: PinLock, kid?: string): PinRecord => (kid === undefined ? { ...r, lock } : { ...r, kidLocks: { ...r.kidLocks, [kid]: lock } });

/** How long until the pad takes tries again (0: now). */
export const lockedFor = (r: PinRecord, now: number, kid?: string) => Math.max(0, lockOf(r, kid).until - now);
/** Is any pad paused? (The open pad redraws its countdown while one is.) */
export const anyPause = (r: PinRecord, now: number) => [r.lock, ...Object.values(r.kidLocks ?? {})].some((l) => l.until > now);

/** A wrong try: every TRIES-th starts a cool-down, 60 s then doubling, at most 15 min. */
export function failed(r: PinRecord, now: number, kid?: string): PinRecord {
  const cur = lockOf(r, kid);
  const fails = cur.fails + 1;
  let until = cur.until;
  if (fails % TRIES === 0) until = now + Math.min(COOL_MS * 2 ** (fails / TRIES - 1), COOL_MAX_MS);
  return withLock(r, { fails, until }, kid);
}

/** A right PIN clears that pad's count only. */
export const succeeded = (r: PinRecord, kid?: string): PinRecord => withLock(r, { ...NO_LOCK }, kid);

/** "Reset tries" in adult mode: every pad's count. */
export function clearTries(r: PinRecord): PinRecord {
  const out: PinRecord = { ...r, lock: { ...NO_LOCK } };
  delete out.kidLocks;
  return out;
}

export const setPin = (r: PinRecord, person: string, hash: string): PinRecord => ({ ...r, pins: { ...r.pins, [person]: hash } });

export function clearPin(r: PinRecord, person: string): PinRecord {
  const pins = { ...r.pins };
  delete pins[person];
  return { ...r, pins };
}

/** A kid's PIN. An adult PIN from before the person was made a kid goes, so it can't come back later. */
export const setKidPin = (r: PinRecord, kid: string, hash: string): PinRecord => ({ ...clearPin(r, kid), kidPins: { ...r.kidPins, [kid]: hash } });

/**
 * A kid changes their own PIN (I-067): only over the one they typed, whose stored hash is `proof`. Null when the record holds another
 * PIN for them, or none: it changed, or was cleared or reset, since they typed it.
 */
export function changeKidPin(r: PinRecord, kid: string, proof: string, hash: string): PinRecord | null {
  if (!proof || r.kidPins?.[kid] !== proof) return null;
  return succeeded(setKidPin(r, kid, hash), kid);
}

export function clearKidPin(r: PinRecord, kid: string): PinRecord {
  const kidPins = { ...r.kidPins }, kidLocks = { ...r.kidLocks };
  delete kidPins[kid];
  delete kidLocks[kid];
  return { ...r, kidPins, kidLocks };
}

/**
 * The house's links, carried out on the PINs (I-083), each once. A link with `pin` and a kid PIN under `from` moves that hash and its
 * wrong-try count to `to`, and drops any grown-up PIN of `to`, as setKidPin does. Without one, `to` keeps their own kid PIN. It never
 * adds to `pins`: a kid PIN never becomes a grown-up's. The same object when there is nothing new.
 */
export function movePins(r: PinRecord, links: Link[] | undefined): PinRecord {
  const seen = new Set(r.linksSeen);
  const todo = (links ?? []).filter((l) => !seen.has(l.id));
  if (!todo.length) return r;
  let out = r;
  for (const l of todo) {
    const hash = l.pin ? out.kidPins?.[l.from] : undefined;
    if (!hash) continue;
    const lock = out.kidLocks?.[l.from];
    out = setKidPin(clearKidPin(out, l.from), l.to, hash);
    const kidLocks = { ...out.kidLocks };
    if (lock) kidLocks[l.to] = lock; else delete kidLocks[l.to];
    out = { ...out, kidLocks };
  }
  return { ...out, linksSeen: [...(r.linksSeen ?? []), ...todo.map((l) => l.id)].slice(-LINKS_MAX) };
}

/**
 * The record just read, with the wrong tries of `mine` (this screen's) that may never have reached it, because a save failed while
 * disconnected (I-128): for each pad the higher count and the later lock end. A kid's only while `read` still has a PIN for them. With
 * another `resetSeen`, `read` as it is: an admin's reset clears the tries. The same object when nothing changes.
 */
export function keepTries(read: PinRecord, mine: PinRecord): PinRecord {
  if (read.resetSeen !== mine.resetSeen) return read;
  let out = read;
  const keep = (l: PinLock, kid?: string) => {
    const cur = lockOf(out, kid);
    if (l.fails > cur.fails || l.until > cur.until) out = withLock(out, { fails: Math.max(l.fails, cur.fails), until: Math.max(l.until, cur.until) }, kid);
  };
  keep(mine.lock);
  for (const [kid, l] of Object.entries(mine.kidLocks ?? {})) if (read.kidPins?.[kid]) keep(l, kid);
  return out;
}

// ---------- Admin control from a phone (system data: admins write, the tablet only reacts) ----------
// Nonces, not clock comparisons: the tablet starts its own timer when it first sees a new setup nonce,
// so a tablet clock that's a few minutes off doesn't matter. Only a record more than STALE_MS old is ignored.

export const PIN_ADMIN_KEY = 'family-dash-pin-admin';
export const SETUP_MS = 10 * 60_000;
export const STALE_MS = 15 * 60_000;

/** `person` (a person key): the window is for that one person only; without it, for anyone. */
export interface PinAdmin { setup?: { nonce: string; at: number; forMs: number; person?: string }; reset?: { id: string; at: number } }

/** Whatever system data holds: only well-formed parts survive. */
export function parseAdmin(x: unknown): PinAdmin {
  const out: PinAdmin = {};
  if (!x || typeof x !== 'object') return out;
  const s = (x as any).setup, r = (x as any).reset;
  // A `person` that is there but isn't a person key drops the whole setup: without it the window would open for everyone.
  if (s && typeof s.nonce === 'string' && ID.test(s.nonce) && Number.isFinite(s.at) && Number.isFinite(s.forMs) && (s.person === undefined || isPersonKey(s.person))) {
    out.setup = { nonce: s.nonce, at: s.at, forMs: Math.max(0, Math.min(SETUP_MS, s.forMs)), ...(s.person === undefined ? {} : { person: s.person }) };
  }
  if (r && typeof r.id === 'string' && ID.test(r.id) && Number.isFinite(r.at)) out.reset = { id: r.id, at: r.at };
  return out;
}

export interface SetupWindow { nonce?: string; until: number; person?: string }

/** The window the tablet kept across a reload, read at `now` (its clock): never longer than one window, and never one person's read as everyone's. */
export function parseWindow(x: unknown, now: number): SetupWindow {
  const w = x as SetupWindow | null | undefined;
  if (!w || typeof w.nonce !== 'string' || !ID.test(w.nonce)) return { until: 0 };
  if (!Number.isFinite(w.until) || (w.person !== undefined && !isPersonKey(w.person))) return { nonce: w.nonce, until: 0 };
  return { nonce: w.nonce, until: Math.min(w.until, now + SETUP_MS), ...(w.person === undefined ? {} : { person: w.person }) };
}

/** The tablet's own setup window after seeing `admin` at `now` (its clock). A nonce acts once. */
export function setupWindow(admin: PinAdmin, local: SetupWindow, now: number): SetupWindow {
  const s = admin.setup;
  if (!s || s.nonce === local.nonce) return local;
  // Every branch keeps the person that belongs to its `until`: a one-person window never becomes everyone's.
  if (Math.abs(now - s.at) > STALE_MS) return { ...local, nonce: s.nonce }; // old news (or a far-off clock)
  return { nonce: s.nonce, until: s.forMs > 0 ? now + s.forMs : 0, ...(s.forMs > 0 && s.person !== undefined ? { person: s.person } : {}) };
}

/** The record after an admin reset, or null when there's nothing to do. Clears PINs and the cool-down together. */
export function applyReset(admin: PinAdmin, r: PinRecord): PinRecord | null {
  if (!admin.reset || admin.reset.id === r.resetSeen) return null;
  return { ...emptyRecord(), resetSeen: admin.reset.id, ...(r.linksSeen ? { linksSeen: r.linksSeen } : {}) };
}

/** A fresh random id for a nonce or reset. */
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
