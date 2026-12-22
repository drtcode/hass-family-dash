// The "HA files": what a release puts inside Home Assistant beside dash.js (the two packages, House chores, loader.js
// and the updater itself), and the marker that says which restart files Home Assistant has loaded.
//   node scripts/ha-files.mjs                      write the marker into deploy/family_dash_updater.yaml and a line into deploy/ha.hash
//   node scripts/ha-files.mjs --check              fail when either is out of date (test/ha-files.test.ts holds the same)
//   node scripts/ha-files.mjs --bundle OUT vX.Y.Z  write the release asset ha-files.json
// Run it last: the marker covers the files that arr-package.mjs and chores-package.mjs write.
// The marker: sha256, first 12 hex, of family_dash_arr.yaml, deploy/chores.files and family_dash_updater.yaml with its
// own marker blanked. Those are the files Home Assistant reads only at start; loader.js and update.py need no restart.
// bundle() and marker() are pure (the caller passes read and list), so the disk and a git tag use the same code.
// Text is read with CRLF as LF, so a Windows checkout gives what git stores.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHORES_DIR = 'custom_components/house_chores/';
export const UPDATER_YAML = 'deploy/family_dash_updater.yaml';
/** Path under /config → path in the repo, for the four single files. deploy/update.py keeps the same list. */
export const SINGLE = {
  'family_dash/update.py': 'deploy/update.py',
  'packages/family_dash_arr.yaml': 'deploy/family_dash_arr.yaml',
  'packages/family_dash_updater.yaml': UPDATER_YAML,
  'www/family-dash/loader.js': 'deploy/loader.js',
};
/** The marker sensor's state line in the updater package: what comes before the marker, the marker, the closing quote. */
const MARKER = /(\n[ \t]*unique_id: family_dash_files\n[ \t]*state: ")([0-9a-f]*)(")/;
const NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/;

const lf = (data) => String(data).replaceAll('\r\n', '\n');
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const skipped = (path) => path.split('/').some((n) => n === '__pycache__' || n.startsWith('.')) || path.endsWith('.pyc');

/** The marker a text of the updater package holds, or '' (before v0.34.0). */
export const markerIn = (yaml) => MARKER.exec(lf(yaml))?.[2] ?? '';

export function marker(read) {
  const updater = lf(read(UPDATER_YAML));
  if (!MARKER.test(updater)) throw new Error(`${UPDATER_YAML} has no "Family dash files" marker sensor.`);
  const hash = createHash('sha256');
  for (const part of [lf(read('deploy/family_dash_arr.yaml')), lf(read('deploy/chores.files')), updater.replace(MARKER, '$1$3')]) hash.update(`${part}\0`);
  return hash.digest('hex').slice(0, 12);
}

/** ha-files.json for one version: `{ version, files: { <path under /config>: <text> } }`, paths sorted.
 *  `read(repoPath)` gives a file's content; `list()` gives the repo's paths (at least those of House chores). */
export function bundle(version, read, list) {
  if (!/^v\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error(`Bad version: ${version}`);
  const from = { ...SINGLE };
  for (const path of list()) {
    if (!path.startsWith(CHORES_DIR) || skipped(path)) continue;
    // install.sh and update.py refuse such a name, so a release must not carry one.
    if (!NAME.test(path.slice(CHORES_DIR.length))) throw new Error(`Bad file name in ${CHORES_DIR}: ${path}`);
    from[path] = path;
  }
  const files = {};
  for (const to of Object.keys(from).sort(byName)) files[to] = lf(read(from[to]));
  return `${JSON.stringify({ version, files })}\n`;
}

const ROOT = new URL('../', import.meta.url);
export const readDisk = (path) => readFileSync(new URL(path, ROOT), 'utf8');
/** Every file under House chores on disk, as repo paths. */
export function listDisk(rel = CHORES_DIR) {
  return readdirSync(new URL(rel, ROOT), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? listDisk(`${rel}${e.name}/`) : [`${rel}${e.name}`]));
}

function cli(args) {
  if (args[0] === '--bundle') {
    const [, out, version] = args;
    if (!out || !version) throw new Error('Usage: node scripts/ha-files.mjs --bundle OUT vX.Y.Z');
    writeFileSync(out, bundle(version, readDisk, listDisk));
    return;
  }
  const HASHES = new URL('deploy/ha.hash', ROOT);
  const now = marker(readDisk);
  const yaml = readDisk(UPDATER_YAML);
  const lines = existsSync(HASHES) ? lf(readFileSync(HASHES, 'utf8')).split('\n').filter((l) => /^v\d+\.\d+\.\d+ [0-9a-f]{12}$/.test(l)) : [];
  const last = lines.at(-1)?.split(' ')[1];
  if (args[0] === '--check') {
    if (markerIn(yaml) !== now || last !== now) throw new Error(`The marker is out of date (it is ${now}): run node scripts/ha-files.mjs (after bumping package.json)`);
    return;
  }
  if (args.length) throw new Error('Usage: node scripts/ha-files.mjs [--check | --bundle OUT vX.Y.Z]');
  writeFileSync(new URL(UPDATER_YAML, ROOT), yaml.replace(MARKER, `$1${now}$3`));
  if (last !== now) {
    // New restart files for this version (replacing this version's earlier line, if they changed twice before release).
    const v = `v${JSON.parse(readDisk('package.json')).version}`;
    writeFileSync(HASHES, [...lines.filter((l) => !l.startsWith(`${v} `)), `${v} ${now}`].join('\n') + '\n');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { cli(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
