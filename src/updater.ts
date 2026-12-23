// What Home Assistant's own files need after an update (I-063): whether a restart waits, and what each answer during Hold to update
// and Hold to restart leads to, also the Hold to restart after an add from Settings (I-078). Pure, so test/updater.test.ts covers it;
// screens/shared.ts only makes the calls.
// The "marker" is a short hash of the files Home Assistant reads only at start (scripts/ha-files.mjs). Three copies matter: loaded
// (the sensor below), on disk (the updater's `status`) and expected (built into the running dash.js).

/** The sensor our updater package adds: the marker Home Assistant loaded at its last start. Ours, like the address helpers in arr.ts. */
export const FILES_SENSOR = 'sensor.family_dash_files';
/** How long to wait for Home Assistant to come back before saying so. */
export const RESTART_WAIT_MS = 5 * 60_000;

export interface StatusAnswer { disk: string }

/** `update.py status`: `installed vX.Y.Z disk <marker or none> undo yes|no`. null when the call failed or said something else. */
export function parseStatus(res: unknown): StatusAnswer | null {
  const r = res as { returncode?: unknown; stdout?: unknown } | null | undefined;
  if (r?.returncode !== 0) return null;
  const m = /^installed v\S+ disk ([0-9a-f]+|none) undo (?:yes|no)\r?$/m.exec(String(r.stdout ?? ''));
  return m && { disk: m[1] };
}

/** An install's answer says Home Assistant needs a restart: a line that is just `restart`. */
export const wantsRestart = (stdout: unknown): boolean => /^restart\r?$/m.test(String(stdout ?? ''));

/**
 * ok: nothing to say. old: the installed updater is from before v0.34.0. restart: the files are installed and wait for a restart.
 * other: they don't match this dash.js and a restart would change nothing.
 */
export type FilesState = 'ok' | 'old' | 'restart' | 'other';

export interface FilesFacts {
  /** The marker built into this dash.js ('' when it has none). */
  expected: string;
  /** The sensor's state; undefined when there is no sensor. */
  loaded: string | undefined;
  /** The updater's answer for this loaded marker; null until there is one. */
  status: StatusAnswer | null;
  /** Is the socket to Home Assistant up, and Home Assistant started? */
  up: boolean;
  running: boolean;
  /** `<loaded> <disk>` of a restart this screen asked for, so one that changed nothing isn't offered again. */
  tried: string;
}

export const restartKey = (loaded: string, disk: string): string => `${loaded} ${disk}`;
const unknown = (s: string) => s === 'unavailable' || s === 'unknown';

/** Is there something the updater's `status` has to settle? Only then is it asked. */
export function needsStatus(f: Pick<FilesFacts, 'expected' | 'loaded' | 'up' | 'running'>): boolean {
  return !!f.expected && f.up && f.running && f.loaded !== undefined && !unknown(f.loaded) && f.loaded !== f.expected;
}

export function filesState(f: FilesFacts): FilesState {
  if (!f.expected || !f.up || !f.running) return 'ok';
  if (f.loaded === undefined) return 'old';
  if (!needsStatus(f) || !f.status) return 'ok';
  return f.status.disk === f.loaded || f.tried === restartKey(f.loaded, f.status.disk) ? 'other' : 'restart';
}

// ---------- Hold to update and Hold to restart ----------

/**
 * Hold to update installs and then checks; Hold to restart checks and then restarts. 'added' is Hold to restart after an add from
 * Settings: no update waits then, so there is nothing to undo.
 */
export type Flow = 'update' | 'restart' | 'added';
/** check, recheck: homeassistant.check_config. undo: the updater's `undo`. restart: homeassistant.restart. */
export type Call = 'check' | 'undo' | 'recheck' | 'restart';

export type Next =
  | { call: Call }
  /** Reload the page. `keep`: show the message once on the next page too. */
  | { end: 'reload'; msg: string; keep?: boolean }
  /** Say it and do nothing more. `onReady`: reload when the connection is back. */
  | { end: 'stay'; msg: string; onReady?: boolean }
  /** Home Assistant is restarting: reload when the connection is back. */
  | { end: 'restarting'; msg: string };

export const RESTARTING = 'Restarting Home Assistant. Back in about a minute.';
export const NOT_BACK = 'Home Assistant isn’t back yet. Check it before you try again.';
export const LOST = 'Lost the connection. The update isn’t finished.';
export const ADDED_BAD = 'Home Assistant can’t restart: its configuration has a problem.';
export const ADDED_LOST = 'Lost the connection. Home Assistant wasn’t restarted.';

/** A dropped socket, or an error that isn't Home Assistant's `{ code, message }`. */
export const lost = (error: unknown, up: boolean): boolean => !up || !(typeof error === 'object' && error !== null && 'code' in error && 'message' in error);

/**
 * Did Home Assistant take the restart, so one that changes nothing isn't offered again? Not when the connection dropped during the
 * call: Home Assistant's frontend answers a `homeassistant.restart` that was lost as if it had worked.
 */
export const restartTaken = (error: unknown, dropped: boolean, up: boolean): boolean => error === undefined && !dropped && up;

/**
 * What follows one call. `error`: undefined when it worked, else what it threw. `up`: is the socket up now? `version`: the release
 * Hold to update installed.
 */
export function nextStep(flow: Flow, call: Call, error: unknown, up: boolean, version = ''): Next {
  const ok = error === undefined;
  if (call === 'restart') {
    if (ok || lost(error, up)) return { end: 'restarting', msg: RESTARTING };
    return { end: 'stay', msg: 'Home Assistant can’t restart right now. Try again in a few minutes.' }; // the configuration is fine
  }
  if (!ok && lost(error, up)) return flow === 'added' ? { end: 'stay', msg: ADDED_LOST } : { end: 'stay', msg: LOST, onReady: true };
  if (call === 'check') {
    if (!ok) return flow === 'added' ? { end: 'stay', msg: ADDED_BAD } : { call: 'undo' };
    return flow === 'update' ? { end: 'reload', msg: `Installed ${version}. Reloading…` } : { call: 'restart' };
  }
  if (call === 'undo') return ok ? { call: 'recheck' } : { end: 'stay', msg: 'Home Assistant can’t restart: its configuration has a problem. See its logs.' };
  return {
    end: 'reload', keep: true,
    msg: ok ? 'Update taken back: Home Assistant found a problem in its configuration. The old version is back.'
      : 'Home Assistant’s configuration has a problem that isn’t from this update. The old version is back. Fix it, then update again.',
  };
}
