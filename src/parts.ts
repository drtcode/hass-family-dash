// What Settings shows for a part the dashboard can add, TV & Movies or House chores (I-078): which view, what Hold to restart still
// waits for, and what each answer of an add says. Pure, so test/parts.test.ts covers it; screens/settings-parts.ts makes the calls.
// The facts come from the second line of `update.py status` (deploy/update.py): `parts arr yes|no chores yes|no line yes|no|other keys yes|no`.
import type { EditMode } from './settings.ts';
import { lost, type FilesState } from './updater.ts';

export type PartName = 'arr' | 'chores';
export const PART_NAME: Record<PartName, string> = { arr: 'TV & Movies', chores: 'House chores' };

/** `arr`, `chores`: the part's file is there. `line`, `keys`: configuration.yaml and secrets.yaml have what TV & Movies needs. */
export interface PartsAnswer { arr: boolean; chores: boolean; line: 'yes' | 'no' | 'other'; keys: boolean }
/** 'older': `status` answered without a `parts` line, from an updater before v0.42.0. */
export type PartsSeen = PartsAnswer | 'older';

type Answer = { returncode?: unknown; stdout?: unknown } | null | undefined;

/** The `parts` line, or null when the call failed or the answer has none. */
export function parseParts(res: unknown): PartsAnswer | null {
  const r = res as Answer;
  if (r?.returncode !== 0) return null;
  const m = /^parts arr (yes|no) chores (yes|no) line (yes|no|other) keys (yes|no)\r?$/m.exec(String(r.stdout ?? ''));
  return m && { arr: m[1] === 'yes', chores: m[2] === 'yes', line: m[3] as PartsAnswer['line'], keys: m[4] === 'yes' };
}

/** What one `status` call told us; null when it failed. */
export const seen = (res: unknown): PartsSeen | null => parseParts(res) ?? ((res as Answer)?.returncode === 0 ? 'older' : null);

export interface PartFacts {
  /** The part is loaded in Home Assistant. */
  loaded: boolean;
  /** The Settings sheet's mode: only 'house' may add. */
  mode: EditMode;
  updateSensor: boolean;
  markerSensor: boolean;
  files: FilesState;
  /** The last `status` answer; null until there is one. */
  answer: PartsSeen | null;
  /** The last `status` call failed. */
  failed: boolean;
  /** This screen is offline or Home Assistant is disconnected. */
  cut: boolean;
  /** `manifest/get` found House chores: Home Assistant has restarted with its files. */
  entry: boolean;
}

/**
 * none: the part is loaded. installer: this screen can't add it, so the installer line. wait: an update waits for its restart.
 * failed, asking: no answer yet. add: Hold to install. entry: add the integration. steps: what is left, and Hold to restart.
 */
export type PartView = 'none' | 'installer' | 'wait' | 'failed' | 'asking' | 'add' | 'entry' | 'steps';

export function partView(part: PartName, f: PartFacts): PartView {
  if (f.loaded) return 'none';
  if (f.mode !== 'house' || !f.updateSensor || !f.markerSensor || f.answer === 'older') return 'installer';
  if (f.files === 'restart') return 'wait';
  if (!f.answer) return f.failed || f.cut ? 'failed' : 'asking';
  if (!f.answer[part]) return 'add';
  return part === 'chores' && f.entry ? 'entry' : 'steps';
}

/** What Hold to restart still waits for, in words; '' when nothing. `line other` doesn't count: the updater can't see that layout. */
export function missing(part: PartName, a: PartsAnswer): string {
  if (part === 'chores') return '';
  return [a.line === 'no' ? 'the line in configuration.yaml' : '', a.keys ? '' : 'the keys in secrets.yaml'].filter(Boolean).join(' and ');
}

/** The keys must be in before Hold to install: outside the named layout, a restart without them starts Home Assistant in recovery mode. */
export const keysFirst = (part: PartName, a: PartsAnswer): boolean => part === 'arr' && a.line !== 'no' && !a.keys;

export const KEYS_FIRST = 'Add the keys first, then hold again.';
export const LOST_ADD = 'Lost the connection. This checks again when it’s back.';
export const NO_CHECK = 'Couldn’t check. Nothing was restarted. Try again.';
export const notThere = (what: string): string => `Not there yet: ${what}`;

const EXIT: Record<number, string> = {
  0: 'Installed.',
  2: 'Not installed: run the installer line in Updates.', // an updater from before the add commands
  3: 'Already installed.',
  9: 'Another update is running. Try again in a minute.',
  11: 'Restart Home Assistant first: an update waits for it.',
  12: KEYS_FIRST,
  13: 'No signed release is installed yet. Run the installer line in Updates.',
};

/** What an add said: the updater's answer, or what the call threw. */
export type AddResult = { returncode?: unknown; stdout?: unknown } | { threw: unknown; up: boolean };

/** A call that never answered may still have run; this screen asks again when the connection is back. */
export const addLost = (res: AddResult): boolean => 'threw' in res && lost(res.threw, res.up);

export function addSaid(res: AddResult): string {
  if ('threw' in res) return addLost(res) ? LOST_ADD : 'Not installed: Home Assistant refused the request.';
  const code = Number(res.returncode);
  if (code in EXIT) return EXIT[code];
  const why = String(res.stdout ?? '').trim().split('\n')[0].replace(/\s*Nothing installed\.$/, '').slice(0, 120);
  return code >= 4 && code <= 8 && why ? `Not installed: ${why}` : 'Not installed. Try again.';
}
