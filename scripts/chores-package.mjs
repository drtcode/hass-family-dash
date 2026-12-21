// Lists the House chores integration (custom_components/house_chores/) for `install.sh --chores` (DEPLOY.md §3c).
// `node scripts/chores-package.mjs` writes deploy/chores.files: one `<sha256> <path>` line per file, sorted by path.
// The installer downloads exactly those files from the pinned commit and checks each one's SHA-256 against this list
// (it catches a broken or partial download; trust comes from the pinned commit).
// It also keeps deploy/chores.hash: one `vX.Y.Z <hash>` line per package version whose file set changed (sha256 of
// chores.files, first 12 hex), as deploy/arr.hash does. test/docs.test.ts reads it: a changed package needs
// "Run the `--chores` installer line again" in the CHANGELOG.
// `--check` fails when either file is out of date (npm test runs that). Run it again after the version bump.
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
/** Text is hashed with CRLF as LF; a file with a NUL byte is binary and hashed as it is. */
const digest = (path) => {
  const buf = readFileSync(new URL(`../${path}`, import.meta.url));
  return sha(buf.includes(0) ? buf : Buffer.from(buf.toString('utf8').replaceAll('\r\n', '\n')));
};

const text = list().map((p) => `${digest(p)} ${p}\n`).join('');
if (!text) { console.error(`No files under ${PREFIX}`); process.exit(1); }
const hash = sha(text).slice(0, 12);
const lines = existsSync(HASHES) ? readFileSync(HASHES, 'utf8').split('\n').filter((l) => /^v\d+\.\d+\.\d+ [0-9a-f]{12}$/.test(l)) : [];
const last = lines.at(-1)?.split(' ');
if (process.argv.includes('--check')) {
  if (!existsSync(FILES) || readFileSync(FILES, 'utf8') !== text) { console.error('deploy/chores.files is out of date: run node scripts/chores-package.mjs'); process.exit(1); }
  if (last?.[1] !== hash) { console.error('deploy/chores.hash is out of date: run node scripts/chores-package.mjs (after bumping package.json)'); process.exit(1); }
} else {
  writeFileSync(FILES, text);
  if (last?.[1] !== hash) {
    // A new package for this version (replacing this version's earlier line, if it changed twice before release).
    const v = `v${JSON.parse(readFileSync(PKG, 'utf8')).version}`;
    const keep = lines.filter((l) => !l.startsWith(`${v} `));
    writeFileSync(HASHES, [...keep, `${v} ${hash}`].join('\n') + '\n');
  }
}
