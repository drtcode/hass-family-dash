// Sign a release on your own computer. The passphrase is typed here and never
// stored, sent or logged.
//   npm run sign -- --pubkey            print the public key (goes in deploy/updater.json)
//   npm run sign -- v0.34.0             check that GitHub's dash.js and ha-files.json are what the tag builds here, list the
//                                       Home Assistant files that changed, then sign both and upload the signatures (needs `gh`)
//   npm run sign -- v0.34.0 --skip-dash-check    leave out the dash.js build, if this computer builds it differently
//   npm run sign -- v0.3.0 --file dist/dash.js --out dash.js.sig     sign a local dash.js, no checks, no upload
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, CHORES_DIR, SINGLE } from './ha-files.mjs';
import { DASH, HA_FILES, keyFromPassphrase, signRelease as signWithKey, verifyRelease } from './signkey.mjs';

const VERSION_RE = /^v(\d+)\.(\d+)\.(\d+)$/;
/** From this version on a release carries ha-files.json, which is signed too. */
export const HA_FILES_FROM = 'v0.34.0';
export const cmp = (a, b) => { const x = VERSION_RE.exec(a), y = VERSION_RE.exec(b); for (let i = 1; i <= 3; i++) { const d = Number(x[i]) - Number(y[i]); if (d) return d; } return 0; };

const opts = (args) => (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function ask(prompt) {
  // Tests may pass FAMILY_DASH_PASSPHRASE. Don't use it for real signing: it would sit in your shell history.
  if (process.env.FAMILY_DASH_PASSPHRASE) return Promise.resolve(process.env.FAMILY_DASH_PASSPHRASE);
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) return reject(new Error('Run this in a terminal, so the passphrase can be typed hidden.'));
    stdout.write(prompt);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let s = '';
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); stdout.write('\n'); return resolve(s); }
        if (c === '\u0003') { stdout.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') s = s.slice(0, -1); else s += c;
      }
    };
    stdin.on('data', onData);
  });
}

const readCfg = () => (existsSync('deploy/updater.json') ? JSON.parse(readFileSync('deploy/updater.json', 'utf8')) : {});

/** git in the current folder; the output as bytes. */
const gitRun = (args) => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });

/** A tag's files, read as stored, so Windows line endings don't matter. */
function tagFiles(tag, git) {
  return {
    read: (path) => git(['show', `${tag}:${path}`]),
    list: () => String(git(['ls-tree', '-r', '-z', '--name-only', tag, '--', CHORES_DIR])).split('\0').filter(Boolean),
  };
}

/** Never given to the rebuild: it runs code from npm packages. */
const SECRETS = ['FAMILY_DASH_PASSPHRASE', 'GH_TOKEN', 'GITHUB_TOKEN'];

/** dash.js as the tag builds it on this computer, in a throwaway worktree, with what release.yml gives its build. */
export function buildDash(tag, git = gitRun) {
  const dir = mkdtempSync(join(tmpdir(), 'fd-sign-'));
  const tree = join(dir, 'tree');
  const commit = String(git(['rev-parse', `${tag}^{commit}`])).trim();
  // Through node, not the `npm` command, which Windows can't start without a shell. vite is the step of `npm run build`
  // that writes dash.js; the rest of that script doesn't touch it.
  const npm = process.env.npm_execpath;
  const step = (cmd, args, env = {}) => {
    try {
      // Any case: Windows reads an environment name in any case.
      const own = Object.entries(process.env).filter(([name]) => !SECRETS.includes(name.toUpperCase()));
      execFileSync(cmd, args, { cwd: tree, env: { ...Object.fromEntries(own), ...env }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
    } catch (e) {
      throw new Error(`Couldn't build ${tag} here:\n${String(e.stderr || e.stdout || e.message).trim().slice(-2000)}\nNothing signed.`);
    }
  };
  try {
    git(['-c', 'core.autocrlf=false', 'worktree', 'add', '--detach', tree, tag]);
    // No install scripts: the build doesn't need them, and they would run any package's code on this computer.
    const ci = ['ci', '--ignore-scripts'];
    if (npm) step(process.execPath, [npm, ...ci]); else step('npm', ci);
    step(process.execPath, [join('node_modules', 'vite', 'bin', 'vite.js'), 'build'], { DASH_VERSION: tag, DASH_COMMIT: commit });
    return sha256(readFileSync(join(tree, 'dist', 'dash.js')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
    try { git(['worktree', 'prune']); } catch { /* a leftover worktree entry is harmless */ }
  }
}

/** Every release of the repo, all pages. */
function listReleases(repo) {
  const all = [];
  for (let page = 1; ; page++) {
    const got = JSON.parse(execFileSync('gh', ['api', `repos/${repo}/releases?per_page=100&page=${page}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
    all.push(...got);
    if (got.length < 100) return all;
  }
}

/**
 * The newest release below `version` that was signed (not merely tagged: every merge is tagged), as { tag, files }, or null.
 * A file named dash.js.sig isn't enough, as whoever can write to the repo can upload one: the signatures are checked with
 * the public key, and a release that fails is named and passed over. `files`: what its signed ha-files.json holds (from
 * v0.34.0 on), so a tag moved since doesn't hide a change; null before that.
 */
export async function newestSigned(releases, version, { repo, pubkey, download, log = console.log }) {
  const tags = releases
    .filter((r) => !r.draft && VERSION_RE.test(r.tag_name) && cmp(r.tag_name, version) < 0 && r.assets.some((a) => a.name === 'dash.js.sig'))
    .map((r) => r.tag_name)
    .sort(cmp)
    .reverse();
  for (const tag of tags) {
    const checked = async (name, kind) => {
      const data = await download(repo, tag, name);
      const sig = String(await download(repo, tag, `${name}.sig`)).trim();
      if (!verifyRelease(pubkey, tag, sha256(data), sig, kind)) throw new Error(`${name}.sig isn't the signature of ${name}`);
      return data;
    };
    try {
      await checked('dash.js', DASH);
      const ha = cmp(tag, HA_FILES_FROM) >= 0 ? await checked('ha-files.json', HA_FILES) : null;
      return { tag, files: ha && JSON.parse(String(ha)).files };
    } catch (e) {
      log(`Warning: ${tag} has a dash.js.sig, but it doesn't check out, so it doesn't count as signed: ${e.message}`);
    }
  }
  return null;
}

/** The HA files at a tag as { path under /config: text }; a file that tag doesn't have is left out. */
function haFilesAt(tag, git) {
  const { read, list } = tagFiles(tag, git);
  const from = { ...SINGLE };
  for (const path of list()) from[path] = path;
  const out = {};
  for (const [to, path] of Object.entries(from)) {
    try { out[to] = String(read(path)).replaceAll('\r\n', '\n'); } catch { /* not in that release */ }
  }
  return out;
}

/** What the owner reads before signing: the HA files that changed since the newest signed release, or all of them. */
export function changeList(version, since, now, git = gitRun, signedFiles = null) {
  let before = signedFiles;
  if (since && !before) {
    try { git(['rev-parse', '--verify', '--quiet', `${since}^{commit}`]); before = haFilesAt(since, git); } catch { /* that tag isn't here: list everything */ }
  }
  if (!before) {
    const why = since ? `${since}'s tag isn't here: run git fetch --tags` : 'no earlier signed release to compare with';
    return [`Every file ${version} puts in Home Assistant (${why}):`, ...Object.keys(now).map((p) => `  ${p}`)];
  }
  const lines = [...new Set([...Object.keys(before), ...Object.keys(now)])].sort().flatMap((p) => {
    if (before[p] === now[p]) return [];
    return [`  ${before[p] === undefined ? 'added  ' : now[p] === undefined ? 'removed' : 'changed'}  ${p}`];
  });
  if (!lines.length) return [`No file in Home Assistant changed since ${since}, the newest signed release.`];
  return [`Files in Home Assistant that changed since ${since}, the newest signed release:`, ...lines,
    `To read the changes: git diff ${since} ${version} -- deploy ${CHORES_DIR.replace(/\/$/, '')}`,
    // The list is made from the signed files, the diff from the tags: an empty diff under a listed file means a tag changed.
    'If this shows no change to a file listed above, the tag was moved: don\'t sign.'];
}

async function download(repo, version, name) {
  const url = `https://github.com/${repo}/releases/download/${version}/${name}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Couldn't download ${url}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Sign a release (vX.Y.Z): check its dash.js and ha-files.json against the tag, ask for the passphrase once, sign and
 *  upload both signatures. `args` are the CLI extras (--file, --out, --no-upload, --skip-dash-check). Used by
 *  `npm run sign` and `npm run release`; `deps` is for tests. */
export async function signTag(version, args = [], deps = {}) {
  const opt = opts(args);
  const d = {
    cfg: readCfg(), download, git: gitRun, build: buildDash, releases: listReleases, ask, log: console.log,
    upload: (file, repo) => execFileSync('gh', ['release', 'upload', version, file, '--clobber', '--repo', repo], { stdio: 'inherit' }),
    ...deps,
  };
  const { cfg, git, log } = d;
  if (!VERSION_RE.test(version ?? '')) throw new Error('Usage: npm run sign -- vX.Y.Z  (or --pubkey)');
  if (!cfg.pubkey) throw new Error('deploy/updater.json needs "pubkey" (npm run sign -- --pubkey).');

  const local = opt('--file');
  let dash, ha = null;
  if (local) dash = readFileSync(local);
  else {
    if (!cfg.repo) throw new Error('deploy/updater.json needs "repo": "owner/name".');
    try { git(['rev-parse', '--verify', '--quiet', `refs/tags/${version}`]); } catch { throw new Error(`The tag ${version} isn't here. Run git fetch --tags first.`); }
    dash = await d.download(cfg.repo, version, 'dash.js');
    if (cmp(version, HA_FILES_FROM) >= 0) ha = await d.download(cfg.repo, version, 'ha-files.json');
  }
  log(`${version} dash.js sha256 ${sha256(dash)}`);

  // Sign only what this tag makes here: a file changed on GitHub, or by its build, is refused.
  if (ha) {
    const { read, list } = tagFiles(version, git);
    const made = bundle(version, read, list);
    if (!ha.equals(Buffer.from(made))) throw new Error('GitHub\'s HA files are not what this tag builds. Nothing signed.');
    log(`${version} ha-files.json sha256 ${sha256(ha)}: the same as the tag's files.`);
  }
  if (!local) {
    if (args.includes('--skip-dash-check')) log('Warning: dash.js was not checked against a build on this computer (--skip-dash-check).');
    else {
      log('Building dash.js from the tag on this computer (about a minute)…');
      if (d.build(version, git) !== sha256(dash)) throw new Error('GitHub\'s dash.js is not what this tag builds. Nothing signed.');
      log('dash.js: the same as this computer\'s build.');
    }
  }
  if (ha) {
    const signed = await newestSigned(d.releases(cfg.repo), version, { repo: cfg.repo, pubkey: cfg.pubkey, download: d.download, log });
    log(['', ...changeList(version, signed?.tag, JSON.parse(String(ha)).files, git, signed?.files), ''].join('\n'));
  }

  const { privateKey, publicKey } = keyFromPassphrase(await d.ask('Passphrase: '));
  if (publicKey !== cfg.pubkey) throw new Error('That passphrase doesn\'t match the public key in deploy/updater.json (typo?). Nothing signed.');
  const signed = (data, kind) => {
    const sha = sha256(data);
    const sig = signWithKey(privateKey, version, sha, kind);
    if (!verifyRelease(cfg.pubkey, version, sha, sig, kind)) throw new Error('Self-check failed.');
    return `${sig}\n`;
  };
  const out = opt('--out') ?? 'dist/dash.js.sig';
  mkdirSync(dirname(out), { recursive: true }); // a fresh clone has no dist/
  // dash.js.sig goes up last: a release is offered only once it has it, so never a half-signed one.
  const files = [];
  if (ha) files.push([join(dirname(out), 'ha-files.json.sig'), signed(ha, HA_FILES)]);
  files.push([out, signed(dash, DASH)]);
  for (const [file, text] of files) { writeFileSync(file, text); log(`Signed: ${file}`); }
  if (!local && !args.includes('--no-upload')) {
    for (const [file] of files) d.upload(file, cfg.repo);
    log('Uploaded. Home Assistant will offer the update within 6 hours.');
  }
}

async function cli(args) {
  if (args[0] === '--pubkey') {
    const a = await ask('Passphrase: ');
    const b = process.env.FAMILY_DASH_PASSPHRASE ? a : await ask('Again: ');
    if (a !== b) throw new Error('The two passphrases differ.');
    console.log(keyFromPassphrase(a).publicKey);
    return;
  }
  await signTag(args[0], args.slice(1));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli(process.argv.slice(2)).catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
}
