import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, pbkdf2Sync } from 'node:crypto';
import { pbkdf2, sha256, utf8 } from '../src/pbkdf2.ts';
import {
  anyPause, applyReset, changeKidPin, clearKidPin, clearPin, clearTries, COOL_MAX_MS, emptyRecord, failed, hashPin, keepTries, lockedFor, lockOf, movePins, parseAdmin, parseRecord, parseWindow, setKidPin,
  setPin, SETUP_MS, setupWindow, STALE_MS, succeeded, verifyPin, type PinRecord,
} from '../src/pin.ts';

const hex = (u: Uint8Array) => Buffer.from(u).toString('hex');

test('sha256 matches known digests', () => {
  assert.equal(hex(sha256(utf8(''))), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(hex(sha256(utf8('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  for (const n of [55, 56, 63, 64, 65, 200]) {
    const m = 'x'.repeat(n);
    assert.equal(hex(sha256(utf8(m))), createHash('sha256').update(m).digest('hex'), `length ${n}`);
  }
});

test('PBKDF2-HMAC-SHA256: RFC 7914 §11, c=1', () => {
  assert.equal(hex(pbkdf2(utf8('passwd'), utf8('salt'), 1, 64)),
    '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783');
});

test('PBKDF2-HMAC-SHA256: RFC 7914 §11, c=80000', { timeout: 120_000 }, () => {
  const t = performance.now();
  const out = hex(pbkdf2(utf8('Password'), utf8('NaCl'), 80_000, 64));
  console.log(`  c=80000 took ${Math.round(performance.now() - t)} ms`);
  assert.equal(out, '4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56a1d425a1225833549adb841b51c9b3176a272bdebba1d078478f62b397f33c8d');
});

test('PBKDF2 agrees with node at the panel’s settings (20k)', () => {
  const salt = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const t = performance.now();
  const ours = hex(pbkdf2(utf8('0000'), salt, 20_000, 16));
  console.log(`  20k took ${Math.round(performance.now() - t)} ms`);
  assert.equal(ours, pbkdf2Sync('0000', salt, 20_000, 16, 'sha256').toString('hex'));
});

test('a PIN round-trips; a wrong one fails; salts differ', () => {
  const a = hashPin('1234', 50), b = hashPin('1234', 50);
  assert.notEqual(a, b);
  assert.ok(verifyPin('1234', a, 50));
  assert.ok(verifyPin('1234', b, 50));
  assert.ok(!verifyPin('1235', a, 50));
  assert.ok(!verifyPin('12345', a, 50));
  assert.ok(!verifyPin('1234', undefined, 50));
  assert.ok(!verifyPin('1234', 'junk', 50));
});

test('lockout: 5 wrong tries, 60 s, doubling, capped at 15 min', () => {
  let r = emptyRecord();
  const now = 1_000_000;
  for (let i = 0; i < 4; i++) r = failed(r, now);
  assert.equal(lockedFor(r, now), 0);
  r = failed(r, now);
  assert.equal(lockedFor(r, now), 60_000);
  assert.equal(lockedFor(r, now + 15_000), 45_000);
  for (let i = 0; i < 5; i++) r = failed(r, now + 60_000);
  assert.equal(lockedFor(r, now + 60_000), 120_000);
  for (let k = 0; k < 6; k++) for (let i = 0; i < 5; i++) r = failed(r, now);
  assert.equal(lockedFor(r, now), COOL_MAX_MS);
  r = succeeded(r);
  assert.equal(lockedFor(r, now), 0);
  assert.equal(r.lock.fails, 0);
});

test('malformed or missing records become an empty record', () => {
  for (const x of [undefined, null, 'x', 7, {}, { v: 2 }, { v: 1, pins: 'x', lock: 'y' }]) assert.deepEqual(parseRecord(x), emptyRecord());
  const ok = parseRecord({ v: 1, pins: { 'person.a': 'AAAA.BBBB', 'person.b': 3, 'person.c': 'nope' }, lock: { fails: 2, until: 5 } });
  assert.deepEqual(ok.pins, { 'person.a': 'AAAA.BBBB' });
  assert.deepEqual(ok.lock, { fails: 2, until: 5 });
  const s = setPin(emptyRecord(), 'person.a', 'AAAA.BBBB');
  assert.deepEqual(clearPin(s, 'person.a').pins, {});
});

test('PIN admin: parse, setup window from the tablet clock, stale ignored, close, one-shot reset', async () => {
  const { parseAdmin, setupWindow, applyReset, SETUP_MS, newId } = await import('../src/pin.ts');
  assert.deepEqual(parseAdmin(null), {});
  assert.deepEqual(parseAdmin({ setup: { nonce: 'x', at: 1, forMs: 1 } }), {}); // nonce too short
  assert.equal(parseAdmin({ setup: { nonce: 'abcdef12', at: 1, forMs: 9e9 } }).setup?.forMs, SETUP_MS); // capped
  assert.match(newId(), /^[0-9a-f]{24}$/);
  const now = 1_000_000_000;
  const open = parseAdmin({ setup: { nonce: 'nonce-aaa', at: now + 3 * 60_000, forMs: SETUP_MS } }); // phone 3 min ahead
  const w = setupWindow(open, { until: 0 }, now);
  assert.equal(w.until, now + SETUP_MS); // the tablet's own 10 minutes
  assert.deepEqual(setupWindow(open, w, now + 60_000), w); // same nonce: no restart
  const stale = parseAdmin({ setup: { nonce: 'nonce-old', at: now - 20 * 60_000, forMs: SETUP_MS } });
  assert.equal(setupWindow(stale, { until: 0 }, now).until, 0);
  const close = parseAdmin({ setup: { nonce: 'nonce-bbb', at: now, forMs: 0 } });
  assert.equal(setupWindow(close, w, now + 1000).until, 0);
  const rec = failed(setPin(emptyRecord(), 'person.a', 'x.y'), now);
  const reset = parseAdmin({ reset: { id: 'reset-111', at: now } });
  const after = applyReset(reset, rec)!;
  assert.deepEqual(after.pins, {}); assert.equal(after.lock.fails, 0); assert.equal(after.resetSeen, 'reset-111');
  assert.equal(applyReset(reset, parseRecord(JSON.parse(JSON.stringify(after)))), null); // one-shot, survives storage
});

test('a kid’s right PIN leaves the grown-ups’ count as it is', () => {
  const now = 1_000_000;
  let r = emptyRecord();
  for (let i = 0; i < 4; i++) r = failed(r, now);
  r = succeeded(r, 'name:kai'); // a kid signs in
  assert.equal(r.lock.fails, 4);
  r = failed(r, now);
  assert.equal(lockedFor(r, now), 60_000);
});

test('each kid has a pad of their own: a pause stops that pad only', () => {
  const now = 1_000_000;
  let r = emptyRecord();
  for (let i = 0; i < 5; i++) r = failed(r, now, 'name:kai');
  assert.equal(lockedFor(r, now, 'name:kai'), 60_000);
  assert.equal(lockedFor(r, now), 0, 'an adult is not stopped');
  assert.equal(lockedFor(r, now, 'name:noor'), 0, 'nor another kid');
  assert.ok(anyPause(r, now));
  for (let i = 0; i < 5; i++) r = failed(r, now);
  r = succeeded(r);
  assert.equal(lockedFor(r, now), 0);
  assert.equal(lockedFor(r, now, 'name:kai'), 60_000, 'an adult’s right PIN leaves the kid’s pause');
  r = failed(r, now, 'name:noor');
  r = succeeded(r, 'name:kai');
  assert.deepEqual([lockOf(r, 'name:kai').fails, lockOf(r, 'name:noor').fails], [0, 1]);
});

test('setKidPin drops an adult PIN from before; clearKidPin drops the hash and that kid’s count; clearTries clears every count', () => {
  const h = hashPin('1470', 50);
  let r = setPin(emptyRecord(), 'person.kai', hashPin('2580', 50));
  r = setKidPin(r, 'person.kai', h);
  assert.equal(r.pins['person.kai'], undefined);
  assert.equal(r.kidPins?.['person.kai'], h);
  r = failed(failed(r, 1, 'person.kai'), 1);
  r = failed(r, 1, 'name:noor');
  const gone = clearKidPin(r, 'person.kai');
  assert.equal(gone.kidPins?.['person.kai'], undefined);
  assert.deepEqual([lockOf(gone, 'person.kai').fails, lockOf(gone, 'name:noor').fails, gone.lock.fails], [0, 1, 1]);
  const clear = clearTries(r);
  assert.deepEqual([lockOf(clear, 'person.kai').fails, lockOf(clear, 'name:noor').fails, clear.lock.fails], [0, 0, 0]);
});

test('parseRecord keeps good kid PINs and counts and drops bad ones; an old record has neither; a reset clears them', () => {
  const h = hashPin('1470', 50);
  const r = parseRecord({ v: 1, pins: {}, lock: { fails: 0, until: 0 }, kidPins: { 'name:kai': h, 'name:noor': 'junk' }, kidLocks: { 'name:kai': { fails: 2, until: 5 }, 'name:noor': { fails: 'x' } } });
  assert.deepEqual(r.kidPins, { 'name:kai': h });
  assert.deepEqual(r.kidLocks, { 'name:kai': { fails: 2, until: 5 } });
  const old = parseRecord({ v: 1, pins: {}, lock: { fails: 0, until: 0 } });
  assert.equal(old.kidPins, undefined);
  assert.equal(old.kidLocks, undefined);
  const reset = applyReset({ reset: { id: 'abcdef12', at: 0 } }, r)!;
  assert.deepEqual([reset.kidPins, reset.kidLocks, reset.pins], [undefined, undefined, {}]);
});

test('parseAdmin: a good `person` is kept, none is for everyone, a bad one drops the whole setup', () => {
  const setup = { nonce: 'abcdef1234', at: 1000, forMs: 600_000 };
  assert.deepEqual(parseAdmin({ setup: { ...setup, person: 'name:kai' } }).setup, { ...setup, person: 'name:kai' });
  assert.deepEqual(parseAdmin({ setup }).setup, setup);
  for (const person of ['name:', '', 'light.lamp', 7, null]) assert.equal(parseAdmin({ setup: { ...setup, person } }).setup, undefined, String(person));
});

test('setupWindow: a one-person window stays one-person after an old record; a new window for all drops the person', () => {
  const now = 10_000_000;
  const one = setupWindow({ setup: { nonce: 'aaaaaa', at: now, forMs: 600_000, person: 'name:kai' } }, { until: 0 }, now);
  assert.deepEqual(one, { nonce: 'aaaaaa', until: now + 600_000, person: 'name:kai' });
  const old = setupWindow({ setup: { nonce: 'bbbbbb', at: now - STALE_MS - 1, forMs: 600_000 } }, one, now);
  assert.deepEqual(old, { ...one, nonce: 'bbbbbb' });
  const all = setupWindow({ setup: { nonce: 'cccccc', at: now, forMs: 600_000 } }, one, now);
  assert.equal(all.person, undefined);
  const closed = setupWindow({ setup: { nonce: 'dddddd', at: now, forMs: 0 } }, one, now);
  assert.deepEqual(closed, { nonce: 'dddddd', until: 0 });
});

test('changeKidPin: saves over the proven PIN and clears that kid’s count only', () => {
  const old = hashPin('1111', 10), other = hashPin('2222', 10), adult = hashPin('3333', 10), next = hashPin('4444', 10);
  let r = setKidPin(setKidPin(setPin(emptyRecord(), 'person.kim', adult), 'name:robin', old), 'name:ari', other);
  r = failed(failed(failed(r, 0), 0, 'name:robin'), 0, 'name:ari');
  const out = changeKidPin(r, 'name:robin', old, next)!;
  assert.equal(out.kidPins!['name:robin'], next);
  assert.equal(out.kidPins!['name:ari'], other);
  assert.equal(out.pins['person.kim'], adult);
  assert.equal(lockOf(out, 'name:robin').fails, 0);
  assert.equal(lockOf(out, 'name:ari').fails, 1);
  assert.equal(lockOf(out).fails, 1);
});

test('changeKidPin: refuses a wrong proof, a missing PIN and a record after a reset', () => {
  const old = hashPin('1111', 10), next = hashPin('4444', 10);
  const r = setKidPin(emptyRecord(), 'name:robin', old);
  assert.equal(changeKidPin(r, 'name:robin', hashPin('1111', 10), next), null, 'changed since: same digits, another hash');
  assert.equal(changeKidPin(r, 'name:robin', '', next), null, 'no proof');
  assert.equal(changeKidPin(r, 'name:ari', old, next), null, 'no PIN for them');
  assert.equal(changeKidPin(clearKidPin(r, 'name:robin'), 'name:robin', old, next), null, 'cleared');
  assert.equal(changeKidPin(applyReset({ reset: { id: 'abcdef123', at: 0 } }, r)!, 'name:robin', old, next), null, 'reset');
});

test('parseWindow: a kept window keeps its end and person, never more than one window, and junk opens nothing', () => {
  const now = 1_000_000_000, w = { nonce: 'abcdef1234', until: now + 1000, person: 'name:kai' };
  assert.deepEqual(parseWindow(w, now), w);
  assert.deepEqual(parseWindow({ nonce: w.nonce, until: now - 1 }, now), { nonce: w.nonce, until: now - 1 }); // over, and its nonce stays seen
  assert.equal(parseWindow({ ...w, until: now + 9 * SETUP_MS }, now).until, now + SETUP_MS); // the tablet's clock went back
  for (const person of ['name:', '', 'light.lamp', 7, null]) assert.deepEqual(parseWindow({ ...w, person }, now), { nonce: w.nonce, until: 0 }, String(person));
  for (const x of [null, undefined, 'x', 7, {}, { until: now + 1000 }, { nonce: 'x', until: now + 1000 }]) assert.deepEqual(parseWindow(x, now), { until: 0 }, JSON.stringify(x));
});

const link = (over: Partial<{ id: string; from: string; to: string; pin: boolean }> = {}) => ({ id: 'linkid01', from: 'name:kai', to: 'person.kai_example', pin: true, ...over });

test('movePins: the hash and the try count move, a grown-up PIN of the person goes, and no grown-up PIN is added', () => {
  const kai = hashPin('1470', 10), other = hashPin('9999', 10), adult = hashPin('2580', 10);
  let r = setPin(setPin(setKidPin(emptyRecord(), 'name:kai', kai), 'person.kai_example', adult), 'person.sam', adult);
  r = failed(failed(r, 0, 'name:kai'), 0, 'name:kai');
  r = { ...r, kidPins: { ...r.kidPins, 'person.kai_example': other } };
  const out = movePins(r, [link()]);
  assert.deepEqual(out.kidPins, { 'person.kai_example': kai }, 'theirs is replaced');
  assert.equal(lockOf(out, 'person.kai_example').fails, 2);
  assert.equal(out.kidLocks?.['name:kai'], undefined);
  assert.deepEqual(out.pins, { 'person.sam': adult });
  assert.deepEqual(out.linksSeen, ['linkid01']);
});

test('movePins: without a hash under the old key the person keeps their own; pin: false moves nothing', () => {
  const theirs = hashPin('9999', 10), kai = hashPin('1470', 10);
  const r = setKidPin(emptyRecord(), 'person.kai_example', theirs);
  assert.deepEqual(movePins(r, [link()]).kidPins, { 'person.kai_example': theirs });
  const adult = setPin(setKidPin(emptyRecord(), 'name:kai', kai), 'person.kai_example', theirs);
  const out = movePins(adult, [link({ pin: false })]);
  assert.deepEqual([out.kidPins, out.pins], [{ 'name:kai': kai }, { 'person.kai_example': theirs }]);
  assert.deepEqual(out.linksSeen, ['linkid01']);
});

test('movePins: once per id, the same object when nothing is new, survives storage and a reset', () => {
  const kai = hashPin('1470', 10), later = hashPin('1111', 10);
  const moved = movePins(setKidPin(emptyRecord(), 'name:kai', kai), [link()]);
  assert.equal(movePins(moved, [link()]), moved);
  assert.equal(movePins(moved, undefined), moved);
  // A new name-only Kai later keeps their own PIN
  const again = setKidPin(moved, 'name:kai', later);
  assert.equal(movePins(again, [link()]).kidPins!['name:kai'], later);
  assert.deepEqual(parseRecord(JSON.parse(JSON.stringify(moved))).linksSeen, ['linkid01']);
  assert.deepEqual(applyReset({ reset: { id: 'abcdef123', at: 0 } }, moved)!.linksSeen, ['linkid01']);
});

// ---------- tries made while disconnected (I-128) ----------

const rec = (change: Partial<PinRecord> = {}): PinRecord => ({ ...emptyRecord(), kidPins: { 'name:kai': 'AA==.BB==' }, ...change });

test('keepTries: the higher count and the later lock end win, from either side', () => {
  const read = rec({ lock: { fails: 2, until: 500 } });
  assert.deepEqual(keepTries(read, rec({ lock: { fails: 5, until: 900 } })).lock, { fails: 5, until: 900 });
  assert.deepEqual(keepTries(read, rec({ lock: { fails: 1, until: 900 } })).lock, { fails: 2, until: 900 });
  assert.deepEqual(keepTries(read, rec({ lock: { fails: 7, until: 100 } })).lock, { fails: 7, until: 500 });
  assert.deepEqual(keepTries(read, rec({ lock: { fails: 7, until: 100 } })).kidPins, read.kidPins, 'nothing else changes');
});

test('keepTries: a kid’s pad, only while the record read still has a PIN for them', () => {
  const mine = rec({ kidLocks: { 'name:kai': { fails: 5, until: 900 }, 'name:noor': { fails: 3, until: 0 } } });
  const out = keepTries(rec(), mine);
  assert.deepEqual(out.kidLocks, { 'name:kai': { fails: 5, until: 900 } });
  assert.deepEqual(out.lock, { fails: 0, until: 0 });
  const none = rec({ kidPins: {} });
  assert.equal(keepTries(none, mine), none);
});

test('keepTries: another resetSeen is an admin’s reset, so the record read stands', () => {
  const read = rec({ resetSeen: 'reset-222' });
  assert.equal(keepTries(read, rec({ resetSeen: 'reset-111', lock: { fails: 9, until: 900 } })), read);
});

test('keepTries: the same object when the record read already covers these tries', () => {
  const read = rec({ lock: { fails: 5, until: 900 }, kidLocks: { 'name:kai': { fails: 2, until: 0 } } });
  assert.equal(keepTries(read, rec()), read);
  assert.equal(keepTries(read, rec({ lock: { fails: 5, until: 900 }, kidLocks: { 'name:kai': { fails: 2, until: 0 } } })), read);
});
