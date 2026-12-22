// The dev server's settings and the build's refusals (vite.config.ts), checked without starting a server.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('the dev server never serves the house snapshot or a secret file through /@fs/', async () => {
  const { default: cfg } = await import('../vite.config.ts');
  const deny = (cfg as { server?: { fs?: { deny?: string[] } } }).server?.fs?.deny ?? [];
  for (const e of ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/fixtures/**', 'house.config.json', '**/deploy/family_dash.yaml']) assert.ok(deny.includes(e), e);
});

test('DASH_COMMIT: a commit id passes, not set is a local build, anything else stops the build', async () => {
  const { dashCommit } = await import('../vite.config.ts');
  const id = '0123456789abcdef0123456789abcdef01234567';
  assert.equal(dashCommit(id), id);
  assert.equal(dashCommit(undefined), '');
  assert.throws(() => dashCommit(''), /DASH_COMMIT/);
  assert.throws(() => dashCommit('v1.2.3'), /DASH_COMMIT/);
});

test('the dev server refuses every path that names the house settings, and serves the example', async () => {
  const { isPrivatePath } = await import('../vite.config.ts');
  for (const url of [
    '/house.config.json', '/house.config.json?import', '/house.config.json?raw', '/house.config.json?url', '/@fs/home/x/repo/house.config.json',
    '/%68ouse.config.json', '/house%2Econfig%2ejson?import', '/HOUSE.CONFIG.JSON', '//house.config.json', '/house.config.json/', '/house.config.json//',
    '/x/../house.config.json', '/./house.config.json', '/%2568ouse.config.json', '/house.config.json.', '/sub%5Chouse.config.json', '/house.config.json%ff',
    '/deploy/family_dash.yaml', '/deploy//family_dash.yaml?raw', '/DEPLOY/Family_Dash.YAML', '/@fs/home/x/repo/deploy/family_dash.yaml',
    '/deploy%2Ffamily_dash.yaml', '/deploy/./family_dash.yaml',
  ]) assert.equal(isPrivatePath(url), true, url);
  for (const url of ['/house.example.json', '/src/dev/house.sample.json?import', '/house.config.json.example', '/deploy/family_dash_arr.yaml', '/deploy/family_dash_updater.yaml', '/', '/src/dev/harness.ts?t=1'])
    assert.equal(isPrivatePath(url), false, url);
});
