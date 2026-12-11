import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Release builds set DASH_VERSION to the git tag (vX.Y.Z); local builds say vX.Y.Z-dev.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version = process.env.DASH_VERSION ?? `v${pkg.version}-dev`;

// Library build: one ES module, fonts inlined, deployed to /config/www/family-dash/dash.js
export default defineConfig({
  define: { __DASH_VERSION__: JSON.stringify(version) },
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
