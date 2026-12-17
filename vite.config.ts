import { readFileSync } from 'node:fs';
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

// Library build: one ES module, fonts inlined, deployed to /config/www/family-dash/dash.js
export default defineConfig({
  plugins: [minifyTemplateLiterals(), minifyChunk()],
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
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
});
