// End to end: sign with the passphrase key (Node), install with the HA-side updater (Python),
// served from a local stand-in for GitHub releases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore plain JS module
import { keyFromPassphrase, signRelease, verifyRelease } from '../scripts/signkey.mjs';

const PASS = 'correct horse battery staple orange lamp';

test('same passphrase, same key; different passphrase, different key', () => {
  assert.equal(keyFromPassphrase(PASS).publicKey, keyFromPassphrase(PASS).publicKey);
  assert.notEqual(keyFromPassphrase(PASS).publicKey, keyFromPassphrase(PASS + 's').publicKey);
  assert.throws(() => keyFromPassphrase('short'));
});

test('signature binds the version and the file', () => {
  const { privateKey, publicKey } = keyFromPassphrase(PASS);
  const sig = signRelease(privateKey, 'v1.0.0', 'ab'.repeat(32));
  assert.ok(verifyRelease(publicKey, 'v1.0.0', 'ab'.repeat(32), sig));
  assert.ok(!verifyRelease(publicKey, 'v1.0.1', 'ab'.repeat(32), sig));
  assert.ok(!verifyRelease(publicKey, 'v1.0.0', 'cd'.repeat(32), sig));
});

test('HA updater installs only newer, correctly signed releases', async () => {
  const { privateKey, publicKey } = keyFromPassphrase(PASS);
  const evil = keyFromPassphrase('somebody else entirely guessing words');
  const files: Record<string, Buffer> = {};
  const release = (v: string, body: string, key = privateKey, sigFor = v) => {
    const b = Buffer.from(body);
    files[`/${v}/dash.js`] = b;
    files[`/${v}/dash.js.sig`] = Buffer.from(signRelease(key, sigFor, createHash('sha256').update(b).digest('hex')));
  };
  release('v1.0.0', 'one');
  release('v1.1.0', 'evil', evil.privateKey);           // signed by the wrong key
  release('v1.2.0', 'two');
  files['/v1.2.0/dash.js'] = Buffer.from('tampered');    // file swapped after signing
  release('v1.3.0', 'three', privateKey, 'v1.0.0');      // signature made for another version
  release('v1.4.0', 'four');

  const srv = createServer((req, res) => { const f = files[req.url ?? '']; res.writeHead(f ? 200 : 404); res.end(f ?? ''); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  const dir = mkdtempSync(join(tmpdir(), 'fdu-'));
  writeFileSync(join(dir, 'dash.js'), 'original');
  const script = join(dir, 'update.py');
  writeFileSync(script, readFileSync('deploy/update.py', 'utf8').replace('__REPO__', 'o/r').replace('__PUBKEY__', publicKey));
  const env = { ...process.env, FAMILY_DASH_BASE: `http://127.0.0.1:${port}`, FAMILY_DASH_WWW: dir, FAMILY_DASH_STATE: join(dir, 'installed.txt') };
  const run = (...args: string[]) => new Promise<{ code: number; out: string }>((resolve) => {
    const p = spawn('python3', [script, ...args], { env });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', (code) => resolve({ code: code ?? -1, out }));
  });
  const installed = () => readFileSync(join(dir, 'dash.js'), 'utf8');
  try {
    assert.equal((await run('v1.0.0; rm -rf /')).code, 2);
    assert.equal((await run('v1.0.0', '--extra')).code, 2);
    assert.equal((await run('v1.0.0')).code, 0); assert.equal(installed(), 'one');
    assert.equal((await run('v1.1.0')).code, 6); assert.equal(installed(), 'one');
    assert.equal((await run('v1.2.0')).code, 6); assert.equal(installed(), 'one');
    assert.equal((await run('v1.3.0')).code, 6); assert.equal(installed(), 'one');
    assert.equal((await run('v9.9.9')).code, 4);   // no such release
    assert.equal((await run('v1.4.0')).code, 0); assert.equal(installed(), 'four');
    assert.equal((await run('v1.0.0')).code, 3);   // no downgrades
    assert.equal(installed(), 'four');
    assert.ok(!existsSync(join(dir, 'dash.js.new')));
  } finally { srv.close(); }
});
