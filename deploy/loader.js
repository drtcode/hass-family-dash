// /config/www/family-dash/loader.js: what panel_custom loads.
// This file never changes, so a cached copy is fine. It fetches dash.js with
// a 10-minute version stamp, so a new release reaches every screen within
// 10 minutes, with no YAML edit or restart.
// After an update from the dashboard, the screen that installed it reloads at once.
let bust = '';
try { bust = localStorage.getItem('family-dash-bust') ?? ''; localStorage.removeItem('family-dash-bust'); } catch { /* private mode */ }
const bucket = Math.floor(Date.now() / 600000);
await import(new URL(`./dash.js?v=${bucket}${bust ? `-${bust}` : ''}`, import.meta.url).href);
