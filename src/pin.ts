// Adult PINs on the kid-safe tablet: hashing, checking and the cool-down.
// Pure: the panel stores the record in Home Assistant's frontend user data
// (key PIN_KEY) for the signed-in Kiosk user. A PIN keeps young kids out; it is
// not a security boundary (Kiosk can read its own data, and 4 digits are few).

import { pbkdf2, utf8 } from './pbkdf2.ts';

export const PIN_KEY = 'family-dash-pins';
export const PIN_LEN = 4;
export const ITERATIONS = 20_000;
/** Wrong tries before a cool-down; the first lasts this long, then doubles. */
export const TRIES = 5;
export const COOL_MS = 60_000;
export const COOL_MAX_MS = 15 * 60_000;

export interface PinRecord { v: 1; pins: Record<string, string>; lock: { fails: number; until: number } }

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
  const lock = (x as any).lock;
  if (lock && Number.isFinite(lock.fails) && Number.isFinite(lock.until)) r.lock = { fails: Math.max(0, lock.fails), until: Math.max(0, lock.until) };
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

/** How long until the pad takes tries again (0: now). */
export const lockedFor = (r: PinRecord, now: number) => Math.max(0, r.lock.until - now);

/** A wrong try: every TRIES-th starts a cool-down, 60 s then doubling, at most 15 min. */
export function failed(r: PinRecord, now: number): PinRecord {
  const fails = r.lock.fails + 1;
  let until = r.lock.until;
  if (fails % TRIES === 0) until = now + Math.min(COOL_MS * 2 ** (fails / TRIES - 1), COOL_MAX_MS);
  return { ...r, lock: { fails, until } };
}

export const succeeded = (r: PinRecord): PinRecord => ({ ...r, lock: { fails: 0, until: 0 } });

export const setPin = (r: PinRecord, person: string, hash: string): PinRecord => ({ ...r, pins: { ...r.pins, [person]: hash } });

export function clearPin(r: PinRecord, person: string): PinRecord {
  const pins = { ...r.pins };
  delete pins[person];
  return { ...r, pins };
}
