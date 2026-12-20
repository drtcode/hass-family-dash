import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { transform } from 'esbuild';
import { minifyTemplateLiterals } from 'rollup-plugin-minify-template-literals';

// Release builds set DASH_VERSION to the git tag (vX.Y.Z); local builds say vX.Y.Z-dev.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version = process.env.DASH_VERSION ?? `v${pkg.version}-dev`;
// The installer line shown in Settings → Movies & TV (repo and public key, as in the README).
const upd = JSON.parse(readFileSync('deploy/updater.json', 'utf8'));

// Vite's ES library build keeps whitespace; this pass removes it. The banner
// stays on line 1 (legal comments kept inline).
function minifyChunk(): Plugin {
  return {
    name: 'family-dash-minify',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_opts, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        // Per-module sizes (before minify) for scripts/size.mjs.
        const modules = Object.fromEntries(Object.entries(chunk.modules).map(([id, m]) => [id, m.renderedLength]));
        this.emitFile({ type: 'asset', fileName: 'size-modules.json', source: JSON.stringify(modules) });
        const out = await transform(chunk.code, { minify: true, format: 'esm', target: 'es2021', legalComments: 'inline' });
        chunk.code = out.code;
      }
    },
  };
}

const DEV_PORT = 5173; // server.port and the Host check below both read this, so a port change cannot 403 every fixture
const HOSTS = [`127.0.0.1:${DEV_PORT}`, `localhost:${DEV_PORT}`];

/**
 * Dev server only (apply: 'serve', so the build never sees it): answers /fixtures/* for src/dev/harness.ts and
 * test:ui. The set is chosen per directory, never per file: fixtures/ (the house snapshot, git-ignored) when it has
 * states.json, else fixtures.sample/ (a made-up house, committed). DASH_FIXTURES=house|sample forces one. A file the
 * chosen set lacks is a 404, so a house snapshot never mixes with the sample. Every answer says which set it came
 * from in `x-dash-fixtures`, and scripts/interact.mjs reads that once.
 * It registers its middleware directly in configureServer (not in a returned function), so it runs before Vite
 * serves the project root's files; otherwise fixtures/ would always win. That also puts it ahead of Vite's own Host check
 * (DNS rebinding, since 6.0.9), so it makes the same check itself: any Host but 127.0.0.1 or localhost on DEV_PORT gets a 403.
 */
function fixtureSet(): Plugin {
  const choose = (): 'house' | 'sample' => {
    const want = process.env.DASH_FIXTURES;
    if (want && want !== 'house' && want !== 'sample') throw new Error(`DASH_FIXTURES must be "house" or "sample", not "${want}"`);
    const haveHouse = existsSync(join('fixtures', 'states.json'));
    if (want === 'house' && !haveHouse) throw new Error('DASH_FIXTURES=house needs fixtures/states.json: copy the house snapshot into fixtures/ (see CLAUDE.md), or leave DASH_FIXTURES unset');
    return want ?? (haveHouse ? 'house' : 'sample');
  };
  return {
    name: 'family-dash-fixtures',
    apply: 'serve',
    configureServer(server) {
      const first = choose(); // a bad DASH_FIXTURES stops the dev server here, with the message above
      server.httpServer?.once('listening', () => console.log(`  fixtures: ${first === 'house' ? 'fixtures/ (house snapshot)' : 'fixtures.sample/ (made-up house)'}`));
      server.middlewares.use('/fixtures/', (req, res) => {
        if (!HOSTS.includes(req.headers.host ?? '')) { res.statusCode = 403; res.setHeader('content-length', '0'); res.end(); return; }
        const set = choose();
        const name = basename((req.url ?? '').split('?')[0]);
        const file = join(set === 'house' ? 'fixtures' : 'fixtures.sample', name);
        res.setHeader('x-dash-fixtures', set);
        res.setHeader('cache-control', 'no-store');
        // The 404 has an empty body on purpose: harness.ts's json() never reads the body of a failed answer, and Chromium then keeps
        // the request open, so a page that asks for a missing cal_<id>.json would never reach network idle.
        if (!name.endsWith('.json') || !existsSync(file)) { res.statusCode = 404; res.setHeader('content-length', '0'); res.end(); return; }
        res.setHeader('content-type', 'application/json');
        res.end(readFileSync(file));
      });
    },
  };
}

// Library build: one ES module, fonts inlined, deployed to /config/www/family-dash/dash.js
export default defineConfig({
  plugins: [minifyTemplateLiterals(), minifyChunk(), fixtureSet()],
  define: { __DASH_VERSION__: JSON.stringify(version), __DASH_REPO__: JSON.stringify(upd.repo ?? ''), __DASH_PUBKEY__: JSON.stringify(upd.pubkey ?? '') },
  build: {
    lib: { entry: 'src/main.ts', formats: ['es'], fileName: () => 'dash.js' },
    outDir: 'dist',
    target: 'es2021',
    assetsInlineLimit: 1_000_000,
    copyPublicDir: false,
    // Screens read this first line to notice a newer install (src/freshness.ts).
    rollupOptions: { output: { banner: `/*! family-dash ${version} */` } },
  },
  // cors: false: no other origin may read this server's files, not even another local dev server (Vite allows loopback origins by default).
  server: { host: '127.0.0.1', port: DEV_PORT, strictPort: true, cors: false },
});
