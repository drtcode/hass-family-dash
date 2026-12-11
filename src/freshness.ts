// Keeps every screen on the installed release. dash.js starts with a
// "/*! family-dash vX.Y.Z */" banner; the panel reads the first bytes of the
// file on the server and, when they name a newer release than the one
// running, reloads once nobody is using the screen.

const MARK = /family-dash (v\d+\.\d+\.\d+)\b/;

export function parseVersion(s: string): [number, number, number] | null {
  const m = /^v(\d+)\.(\d+)\.(\d+)/.exec(s);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** True when `a` is a newer release than `b` (dev builds never count). */
export function isNewer(a: string, b: string): boolean {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y || /-dev$/.test(b)) return false;
  return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) > 0;
}

/** The release named at the top of a dash.js. */
export const bannerVersion = (head: string) => MARK.exec(head.slice(0, 400))?.[1] ?? null;

/** The release installed on the server, from the first bytes of dash.js (never from a cache). */
export async function served(url: string): Promise<string | null> {
  const injected = (window as any).__DASH_SERVED__ as string | undefined; // dev harness
  if (injected) return injected;
  try {
    const r = await fetch(url, { cache: 'no-store', headers: { Range: 'bytes=0-255' } });
    if (!r.ok) return null;
    const reader = r.body?.getReader();
    if (!reader) return bannerVersion(await r.text());
    const { value } = await reader.read();
    reader.cancel().catch(() => {});
    return bannerVersion(new TextDecoder().decode(value ?? new Uint8Array()));
  } catch { return null; }
}

/** Reload to `version`, at most once per version per tab (no loops if the server keeps an old copy). */
export function reloadTo(version: string): boolean {
  try {
    if (sessionStorage.getItem('family-dash-reloaded') === version) return false;
    sessionStorage.setItem('family-dash-reloaded', version);
    localStorage.setItem('family-dash-bust', version);
  } catch { /* private mode: still reload */ }
  const hook = (window as any).__DASH_RELOAD__ as ((v: string) => void) | undefined; // dev harness
  if (hook) hook(version); else location.reload();
  return true;
}
