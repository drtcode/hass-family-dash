// Lists the House chores integration (custom_components/house_chores/) for `install.sh --chores` (DEPLOY.md §3c).
// `node scripts/chores-package.mjs` writes deploy/chores.files: one `<sha256> <path>` line per file, sorted by path.
// The installer downloads exactly those files from the pinned commit and checks each one's SHA-256 against this list
// (it catches a broken or partial download; trust comes from the pinned commit).
// It also keeps deploy/chores.hash: one `vX.Y.Z <hash>` line per package version whose files changed: sha256 of the
// same list with manifest.json's version blanked, first 12 hex. Only then does it write package.json's version into
// manifest.json, so the integration's version moves only when the integration does.
// `--check` fails when a file is out of date or manifest.json's version isn't the ledger's last one (npm test runs
// that). Run it again after the version bump.
// Line endings: a text file is hashed with CRLF read as LF, so a Windows checkout gives the same list. Git stores
// the files with LF and that is what the installer downloads.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const DIR = new URL('../custom_components/house_chores/', import.meta.url);
const FILES = new URL('../deploy/chores.files', import.meta.url);
const HASHES = new URL('../deploy/chores.hash', import.meta.url);
const PKG = new URL('../package.json', import.meta.url);
const PREFIX = 'custom_components/house_chores/';
const SKIP = (name) => name === '__pycache__' || name.endsWith('.pyc') || name.startsWith('.');

/** Every shipped file under the folder, as paths relative to the repo root, sorted. */
function list(dir = DIR, rel = PREFIX) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP(e.name)) continue;
    if (e.isDirectory()) out.push(...list(new URL(`${e.name}/`, dir), `${rel}${e.name}/`));
    else if (e.isFile()) out.push(`${rel}${e.name}`);
  }
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const MANIFEST = `${PREFIX}manifest.json`;
const VERSION = /("version"\s*:\s*")([^"]*)(")/;
/** Text is hashed with CRLF as LF; a file with a NUL byte is binary and hashed as it is. */
const content = (path) => {
  const buf = readFileSync(new URL(`../${path}`, import.meta.url));
  return buf.includes(0) ? buf : buf.toString('utf8').replaceAll('\r\n', '\n');
};
/** One `<sha256> <path>` line per file; `blank` hashes manifest.json without its version. */
const listing = (blank) => list().map((p) => `${sha(blank && p === MANIFEST ? content(p).replace(VERSION, '$1$3') : content(p))} ${p}\n`).join('');
const manifestVersion = () => VERSION.exec(content(MANIFEST))?.[2];

if (!list().length) { console.error(`No files under ${PREFIX}`); process.exit(1); }
const hash = sha(listing(true)).slice(0, 12);
const lines = existsSync(HASHES) ? readFileSync(HASHES, 'utf8').split(/\r?\n/).filter((l) => /^v\d+\.\d+\.\d+ [0-9a-f]{12}$/.test(l)) : [];
const [lastVersion, lastHash] = lines.at(-1)?.split(' ') ?? [];
if (process.argv.includes('--check')) {
  if (!existsSync(FILES) || readFileSync(FILES, 'utf8') !== listing(false)) { console.error('deploy/chores.files is out of date: run node scripts/chores-package.mjs'); process.exit(1); }
  if (lastHash !== hash) { console.error('deploy/chores.hash is out of date: run node scripts/chores-package.mjs (after bumping package.json)'); process.exit(1); }
  if (`v${manifestVersion()}` !== lastVersion) { console.error(`manifest.json says ${manifestVersion()}, but the integration last changed in ${lastVersion}: run node scripts/chores-package.mjs`); process.exit(1); }
} else {
  if (lastHash !== hash) {
    // A new package for this version (replacing this version's earlier line, if it changed twice before release).
    const version = JSON.parse(readFileSync(PKG, 'utf8')).version;
    writeFileSync(new URL(`../${MANIFEST}`, import.meta.url), readFileSync(new URL(`../${MANIFEST}`, import.meta.url), 'utf8').replace(VERSION, `$1${version}$3`));
    writeFileSync(HASHES, [...lines.filter((l) => !l.startsWith(`v${version} `)), `v${version} ${hash}`].join('\n') + '\n');
  }
  writeFileSync(FILES, listing(false));
}
