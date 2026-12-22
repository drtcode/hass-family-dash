// The dev server's settings and the build's refusals (vite.config.ts), checked without starting a server.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('the dev server never serves the house snapshot or a secret file through /@fs/', async () => {
  const { default: cfg } = await import('../vite.config.ts');
  const deny = (cfg as { server?: { fs?: { deny?: string[] } } }).server?.fs?.deny ?? [];
  for (const e of ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/fixtures/**']) assert.ok(deny.includes(e), e);
});

test('DASH_COMMIT: a commit id passes, not set is a local build, anything else stops the build', async () => {
  const { dashCommit } = await import('../vite.config.ts');
  const id = '0123456789abcdef0123456789abcdef01234567';
  assert.equal(dashCommit(id), id);
  assert.equal(dashCommit(undefined), '');
  assert.throws(() => dashCommit(''), /DASH_COMMIT/);
  assert.throws(() => dashCommit('v1.2.3'), /DASH_COMMIT/);
});
