// /config/www/family-dash/loader.js: what panel_custom loads.
// This file never changes, so a cached copy is fine. It reads the first bytes of
// dash.js (never cached) to learn the installed version, then imports
// dash.js?v=<version>. The browser keeps that copy until a new release is
// installed, so a reload costs a few hundred bytes, not the whole dashboard.
// If the version can't be read within 2 seconds, it falls back to a 10-minute
// stamp, as the first loader did. After an update from the dashboard, the
// screen that installed it reloads at once.
window.__FD_LOADER__ = 2;
let bust = '';
try { bust = localStorage.getItem('family-dash-bust') ?? ''; localStorage.removeItem('family-dash-bust'); } catch { /* private mode */ }
const file = new URL('./dash.js', import.meta.url);

async function installed() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 2000);
  try {
    const r = await fetch(file, { cache: 'no-store', headers: { Range: 'bytes=0-255' }, signal: ctl.signal });
    if (!r.ok) return null;
    // Read only the first chunk, even from a server that ignores Range.
    const reader = r.body.getReader();
    const { value } = await reader.read();
    reader.cancel().catch(() => {});
    const head = new TextDecoder().decode(value ?? new Uint8Array()).slice(0, 400);
    return /family-dash (v\d+\.\d+\.\d+(?:-[\w.]+)?)/.exec(head)?.[1] ?? null;
  } catch { return null; } finally { clearTimeout(timer); }
}

const version = (await installed()) ?? `t${Math.floor(Date.now() / 600000)}`;
file.searchParams.set('v', `${version}${bust ? `-${bust}` : ''}`);
await import(file.href);
