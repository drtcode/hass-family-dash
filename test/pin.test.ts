import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, pbkdf2Sync } from 'node:crypto';
import { pbkdf2, sha256, utf8 } from '../src/pbkdf2.ts';
import {
  clearPin, COOL_MAX_MS, emptyRecord, failed, hashPin, lockedFor, parseRecord, setPin, succeeded, verifyPin,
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
