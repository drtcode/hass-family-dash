declare const __DASH_VERSION__: string;
declare const __DASH_REPO__: string;
declare const __DASH_PUBKEY__: string;

/** Dev-harness hooks (src/dev/harness.ts). All undefined in dash.js. */
interface Window {
  /** Where the preview frame points instead of youtube-nocookie.com (the local stub). Read only under `npm run dev`: dash.js ignores it. */
  __DASH_PREVIEW_BASE__?: string;
  /** Pretend the browser is offline (Preview shows "Preview offline"). */
  __DASH_OFFLINE__?: boolean;
  /** How long the preview modal waits before "didn't load". */
  __DASH_PREVIEW_LOAD_MS__?: number;
}
