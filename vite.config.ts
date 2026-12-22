import { existsSync, readFileSync } from 'node:fs';
import { basename, join, posix } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { transform } from 'esbuild';
import { minifyTemplateLiterals } from 'rollup-plugin-minify-template-literals';
import { pickSet } from './scripts/fixture-set.mjs';
import { markerIn, UPDATER_YAML } from './scripts/ha-files.mjs';

// Release builds set DASH_VERSION to the git tag (vX.Y.Z); local builds say vX.Y.Z-dev.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version = process.env.DASH_VERSION ?? `v${pkg.version}-dev`;
// The installer line shown in Settings → Movies & TV (repo and public key, as in the README).
const upd = JSON.parse(readFileSync('deploy/updater.json', 'utf8'));
// The marker of this release's restart files (I-063), which the dashboard compares with what Home Assistant loaded.
const haFiles: string = markerIn(readFileSync(UPDATER_YAML, 'utf8'));

/**
 * The commit the installer lines pin (Settings → Updates). release.yml sets DASH_COMMIT; a local build doesn't, and its lines name the
 * version tag. Set but not a whole commit id (an empty value included) stops the build, so a release never ships a tag line by accident.
 */
export function dashCommit(v: string | undefined): string {
  if (v === undefined) return '';
  if (!/^[0-9a-f]{40}$/.test(v)) throw new Error(`DASH_COMMIT must be 40 hex characters, not "${v}"`);
  return v;
}

/** The files whose HTML templates the template minifier leaves as written (see `plugins` below). */
export const AS_WRITTEN = /\/src\/(panel\.ts$|screens\/(?!.*\.css\.ts$))/;

// Their source indentation would ship in dash.js (about 5 KB). A line break alone renders the same: no element of theirs keeps the
// spaces of a template's own text (the installer line's <pre> holds one value and nothing else). test/vite-config.test.ts fails
// on a line break that would change: in a string or a template that isn't html``, or in a <pre> or <textarea>.
export function trimIndent(): Plugin {
  return {
    name: 'family-dash-indent',
    enforce: 'pre',
    transform(code, id) {
      return AS_WRITTEN.test(id) ? { code: code.replace(/\n[ \t]+/g, '\n'), map: null } : undefined;
    },
  };
}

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
 * True for a request path that names the house's own settings: house.config.json, or deploy/family_dash.yaml (the same settings,
 * written by `npm run package`). The path is read as a file system would: percent-encoding, any case, `\\`, `//`, `..`, and trailing
 * slashes, dots or spaces. The query is dropped, so `?import`, `?raw` and `?url` are refused too.
 */
export function isPrivatePath(url: string): boolean {
  let path = url.split(/[?#]/)[0];
  try {
    for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(path); i++) path = decodeURIComponent(path);
  } catch { return true; /* not a path anyone asks for on purpose */ }
  path = posix.normalize(`/${path.split(/[?#]/)[0].replaceAll('\\', '/')}`).replace(/[/. ]+$/, '').toLowerCase();
  return path.endsWith('/house.config.json') || path.endsWith('/deploy/family_dash.yaml');
}

/**
 * Dev server only (apply: 'serve', so the build never sees it): answers /fixtures/* for src/dev/harness.ts and
 * test:ui. The set is chosen per directory, never per file: fixtures/ (the house snapshot, git-ignored) when it has
 * states.json, else fixtures.sample/ (a made-up house, committed). DASH_FIXTURES=house|sample forces one, unless a request
 * asks for one with an `x-dash-fixtures: house|sample` header, which wins (npm run shots sends it; scripts/fixture-set.mjs
 * holds the rule and test/fixture-set.test.ts covers it). Any other header value is a 400. One page sends one value, so a page
 * never mixes sets. A file the chosen set lacks is a 404, so a house snapshot never mixes with the sample. Every answer says
 * which set it came from in `x-dash-fixtures`, and scripts/interact.mjs and scripts/shots.mjs read that once. test:ui sends the
 * header with `--house` or `--sample` only.
 * One name is not in either folder: /fixtures/house.config.json is the repo root's own house.config.json, for the house set only (404
 * else), so the house's settings travel only with its snapshot. Every other path that names them is refused (isPrivatePath).
 * It registers its middleware directly in configureServer (not in a returned function), so it runs before Vite
 * serves the project root's files; otherwise fixtures/ would always win. That also puts it ahead of Vite's own Host check
 * (DNS rebinding, since 6.0.9), so it makes the same check itself: any Host but 127.0.0.1 or localhost on DEV_PORT gets a 403.
 */
function fixtureSet(): Plugin {
  const choose = (header?: string | string[]): ReturnType<typeof pickSet> =>
    pickSet({ header, env: process.env.DASH_FIXTURES, haveHouse: existsSync(join('fixtures', 'states.json')) });
  return {
    name: 'family-dash-fixtures',
    apply: 'serve',
    configureServer(server) {
      const first = choose(); // a bad DASH_FIXTURES stops the dev server here, with the message in fixture-set.mjs
      server.httpServer?.once('listening', () => console.log(`  fixtures: ${'set' in first && first.set === 'house' ? 'fixtures/ (house snapshot)' : 'fixtures.sample/ (made-up house)'}`));
      server.middlewares.use('/fixtures/', (req, res) => {
        if (!HOSTS.includes(req.headers.host ?? '')) { res.statusCode = 403; res.setHeader('content-length', '0'); res.end(); return; }
        const picked = choose(req.headers['x-dash-fixtures']);
        // A header value that is neither house nor sample: 400 with an empty body, and no x-dash-fixtures answer (no set was served).
        if ('status' in picked) { res.statusCode = picked.status; res.setHeader('content-length', '0'); res.end(); return; }
        const set = picked.set;
        const name = basename((req.url ?? '').split('?')[0]);
        const own = name === 'house.config.json'; // the house's own settings, from the repo root
        const file = own ? name : join(set === 'house' ? 'fixtures' : 'fixtures.sample', name);
        res.setHeader('x-dash-fixtures', set);
        res.setHeader('cache-control', 'no-store');
        // The 404 has an empty body on purpose: harness.ts's json() never reads the body of a failed answer, and Chromium then keeps
        // the request open, so a page that asks for a missing cal_<id>.json would never reach network idle.
        if (!name.endsWith('.json') || (own && set !== 'house') || !existsSync(file)) { res.statusCode = 404; res.setHeader('content-length', '0'); res.end(); return; }
        res.setHeader('content-type', 'application/json');
        res.end(readFileSync(file));
      });
      // Ahead of everything Vite serves (server.fs.deny alone still answers `/house.config.json?import` with the settings).
      server.middlewares.use((req, res, next) => {
        if (!isPrivatePath(req.url ?? '')) { next(); return; }
        res.statusCode = 403; res.setHeader('content-length', '0'); res.end();
      });
    },
  };
}

// Library build: one ES module, fonts inlined, deployed to /config/www/family-dash/dash.js
export default defineConfig({
  // The panel's and the screens' HTML stays as written: the template minifier gives up on the whole panel.ts (a placeholder error), so
  // those templates were never minified, and minifying them moves inline parts by a few pixels. Screen CSS (*.css.ts) is minified.
  plugins: [trimIndent(), minifyTemplateLiterals({ exclude: [AS_WRITTEN] }), minifyChunk(), fixtureSet()],
  define: { __DASH_VERSION__: JSON.stringify(version), __DASH_REPO__: JSON.stringify(upd.repo ?? ''), __DASH_PUBKEY__: JSON.stringify(upd.pubkey ?? ''), __DASH_COMMIT__: JSON.stringify(dashCommit(process.env.DASH_COMMIT)), __DASH_HA_FILES__: JSON.stringify(haFiles) },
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
  // fs.deny: the house snapshot and settings are served only by our middleware above, with its Host check, never through Vite's /@fs/
  // route. A given list replaces Vite's own, so its four entries are repeated here.
  server: { host: '127.0.0.1', port: DEV_PORT, strictPort: true, cors: false, fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/fixtures/**', 'house.config.json', '**/deploy/family_dash.yaml'] } },
});
