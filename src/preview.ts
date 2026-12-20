// Movie previews (trailers) on the show sheet. Pure: no Lit, no DOM.
// It decides what the Preview button says, builds the one URL the dashboard
// ever puts in a frame, reads YouTube's player messages, and counts an open
// preview as activity. The panel and <dash-preview> call it; they don't decide.
// The id comes from Radarr (youTubeTrailerId). It goes into a URL only after
// YT_ID passes, so nothing else can reach the frame.

import { kidsMayAdd, type ArrTab, type Kids } from './arr.ts';

/** YouTube's video id: 11 characters. Anything else is not a preview. */
export const YT_ID = /^[A-Za-z0-9_-]{11}$/;
/** The no-cookie embed host: YouTube sets no tracking cookies until the video plays. */
export const EMBED_BASE = 'https://www.youtube-nocookie.com/embed/';

/**
 * The frame's address, or null for a bad id. `iv_load_policy=3` hides annotations; `enablejsapi=1` and
 * `origin` let the player post "ready", "error" and "ended" back to the dashboard. `base` is the harness's stub.
 */
export function embedUrl(id: string | undefined, origin: string, base: string = EMBED_BASE): string | null {
  if (typeof id !== 'string' || !YT_ID.test(id)) return null;
  return `${base}${id}?autoplay=1&rel=0&playsinline=1&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(origin)}`;
}

export type Preview = { state: 'ready'; src: string } | { state: 'none' } | { state: 'offline' };

/** What the button shows. Movies only. A down Radarr means a stale id, so "offline" (HA4). */
export function previewOf(o: { trailerId?: string; online: boolean; down: boolean; origin: string; base?: string }): Preview {
  const src = embedUrl(o.trailerId, o.origin, o.base);
  if (!src) return { state: 'none' };
  if (!o.online || o.down) return { state: 'offline' };
  return { state: 'ready', src };
}

export const PREVIEW_LABEL: Record<Preview['state'], string> = { ready: 'Preview', none: 'No preview', offline: 'Preview offline' };

/** Kid-safe and above the kids' limit: the same rule as Add, so the two never disagree. */
export function previewNeedsPin(o: { kidSafe: boolean; cert: string | undefined; kids: Kids }): boolean {
  return o.kidSafe && !kidsMayAdd(o.cert, o.kids);
}

/**
 * Keep a preview only while its own sheet is open (v0.29): a movie's page holds the key `${tab}${id}`, Add holds
 * `add${tab}${ext}` for a found movie. A key that belongs to another sheet would sit in state, unrendered, and come
 * back when that sheet returned, which a trailer must never do.
 */
export function previewBelongs(key: string, sheet: { kind: string; tab?: ArrTab; id?: unknown } | null | undefined): boolean {
  if (!sheet) return false;
  if (sheet.kind === 'show') return key === `${sheet.tab}${sheet.id}`;
  if (sheet.kind === 'arradd') return key.startsWith(`add${sheet.tab}`);
  return false;
}

export type PlayerEvent = 'ready' | 'error' | 'ended';

/**
 * One `message` from the frame. Null unless it came from the frame's own origin and says something we act on.
 * YouTube's onError covers a removed video or an owner who blocks embeds (codes 2, 5, 100, 101, 150).
 */
export function playerEvent(origin: string, data: unknown, allowedOrigin: string): PlayerEvent | null {
  if (origin !== allowedOrigin || typeof data !== 'string' || !data) return null;
  let m: unknown;
  try { m = JSON.parse(data); } catch { return null; /* anything else on the page may post messages */ }
  if (!m || typeof m !== 'object') return null;
  const { event, info } = m as { event?: unknown; info?: unknown };
  if (event === 'onReady') return 'ready';
  if (event === 'onError') return 'error';
  if (event === 'onStateChange' && info === 0) return 'ended';
  if (event === 'infoDelivery' && info && typeof info === 'object' && (info as { playerState?: unknown }).playerState === 0) return 'ended';
  return null;
}

/**
 * What the dashboard posts to the frame, as YouTube's own iframe API does (its postMessage protocol, not a dependency).
 * `listening` goes every PLAYER_POLL_MS from the frame's load until the player answers, because the player may not be
 * listening yet. The subscribe commands go after `ready`.
 */
export const PLAYER_HELLO = {
  listening: '{"event":"listening","id":1,"channel":"widget"}',
  subscribe: [
    '{"event":"command","func":"addEventListener","args":["onStateChange"],"id":1,"channel":"widget"}',
    '{"event":"command","func":"addEventListener","args":["onError"],"id":1,"channel":"widget"}',
  ],
} as const;
export const PLAYER_POLL_MS = 250;

/** How long an open preview counts as activity. Touches inside the video never reach the panel. */
export const PREVIEW_MAX_MS = 10 * 60_000;
/** How long the modal waits before it says the preview didn't load. */
export const PREVIEW_LOAD_MS = 15_000;

/**
 * The time idle is counted from. With a preview open since `previewSince`, it is `now` for up to PREVIEW_MAX_MS,
 * so the sheet's idle close, the night clock and art mode don't cut a trailer short. A later touch wins.
 */
export function activeAt(lastTouch: number, previewSince: number | null, now: number): number {
  if (previewSince === null) return lastTouch;
  return Math.max(lastTouch, Math.min(now, previewSince + PREVIEW_MAX_MS));
}
