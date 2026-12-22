declare const __DASH_VERSION__: string;
declare const __DASH_REPO__: string;
declare const __DASH_PUBKEY__: string;
/** The commit a release was built from (vite.config.ts, DASH_COMMIT); '' in a local build. */
declare const __DASH_COMMIT__: string;
/** The marker of the Home Assistant files this release needs (deploy/family_dash_updater.yaml); '' when it has none. */
declare const __DASH_HA_FILES__: string;

/** Dev-harness hooks (src/dev/harness.ts). All undefined in dash.js. */
interface Window {
  /** Where the preview frame points instead of youtube-nocookie.com (the local stub). Read only under `npm run dev`: dash.js ignores it. */
  __DASH_PREVIEW_BASE__?: string;
  /** Pretend the browser is offline (Preview shows no button). */
  __DASH_OFFLINE__?: boolean;
  /** How long the preview modal waits before "didn't load". */
  __DASH_PREVIEW_LOAD_MS__?: number;
}
