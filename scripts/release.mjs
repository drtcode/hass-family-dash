// One-command release, on the maintainer's own computer (Windows, macOS or Linux):
//   npm run release -- v0.13.0            check, tag (unless already tagged), wait for the build, sign
//   npm run release -- v0.34.0 --skip-dash-check   sign without building dash.js here (scripts/sign.mjs)
//   npm run release -- v0.13.0 --dry-run  check only: no fetch-merge, tag, push, or signing
//   npm run release -- v0.13.0 --yes      skip the y/N question (needed when not in a terminal)
// Needs git and the `gh` CLI logged in. The passphrase is typed into sign.mjs's hidden prompt, nowhere else.
// Programs run with execFile (no shell), so nothing here depends on PowerShell, cmd or bash.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { cmp, HA_FILES_FROM, signTag } from './sign.mjs';

export const VERSION_RE = /^v(\d+)\.(\d+)\.(\d+)$/;
const POLL_MS = 10_000;
const TIMEOUT_MS = 10 * 60_000;

/** The CHANGELOG section for `version` (heading line included), or null. */
export function changelogSection(text, version) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l === `## ${version}` || l.startsWith(`## ${version} `));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  if (end < 0) end = lines.length;
  return lines.slice(start, end).join('\n').trim();
}

/** Problems with the release commit's files (empty = fine). */
export function checkFiles(version, pkgText, changelogText) {
  const out = [];
  let pkg = {};
  try { pkg = JSON.parse(pkgText); } catch { out.push('package.json does not parse.'); }
  if (`v${pkg.version}` !== version) out.push(`package.json says ${pkg.version ?? '(nothing)'}, not ${version.slice(1)}.`);
  if (!changelogSection(changelogText, version)) out.push(`CHANGELOG.md has no "## ${version}" section.`);
  return out;
}

/** How a CHANGELOG section says that this release restarts Home Assistant. */
export const RESTARTS = /Hold to restart after this update|Run (?:the )?installer line/i;
const NO = /\b(no|not|never|without)\b|n't\b|n’t\b/i;
/** A release whose restart files changed must say so; an unchanged one may say anything. A sentence that says no
 *  ("No need to run the installer line") doesn't count. */
export function restartNoteOk(section, changed) {
  if (!changed) return true;
  const sentences = (section ?? '')
    .replace(/[*`]/g, '')
    .split(/\n(?=\s*(?:[-#]|$))/) // one bullet or heading at a time, its wrapped lines joined
    .flatMap((part) => part.replace(/\s+/g, ' ').split(/(?<=[.!?:;])\s/));
  return sentences.some((s) => { const hit = RESTARTS.exec(s); return !!hit && !NO.test(s.slice(0, hit.index)); });
}

/** The soft docs prompt: code or deploy files changed since the last release, but neither README.md nor DEPLOY.md. */
export function docsWarning(files, prev = 'the last release') {
  const code = files.some((f) => /^(src|deploy)\//.test(f));
  const docs = files.some((f) => f === 'README.md' || f === 'DEPLOY.md');
  return code && !docs ? `README.md and DEPLOY.md unchanged since ${prev}.` : null;
}

/** The newest tag below `version`, for "what's in this release". */
export function previousTag(tags, version) {
  return tags.filter((t) => VERSION_RE.test(t) && cmp(t, version) < 0).sort(cmp).at(-1) ?? null;
}

/** The release workflow's verdict from `gh run list --json status,conclusion,url`: 'wait' | 'ok' | 'failed'. */
export function runState(runs) {
  const r = runs[0];
  if (!r || r.status !== 'completed') return { state: 'wait' };
  return r.conclusion === 'success' ? { state: 'ok' } : { state: 'failed', url: r.url, conclusion: r.conclusion };
}

/** Is the build done? From v0.34.0 on it also attaches ha-files.json; an older tag can still be signed without it. */
export const hasAssets = (assets, version) => ['dash.js', 'dash.js.sha256', ...(cmp(version, HA_FILES_FROM) >= 0 ? ['ha-files.json'] : [])]
  .every((n) => assets.some((a) => a.name === n));

/** Runs a program, no shell. Returns trimmed stdout; throws with stderr on failure. */
function execRun(cwd) {
  return (cmd, args) => {
    try {
      return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (e) {
      const msg = (e.stderr || e.message || '').toString().trim();
      const err = new Error(`${cmd} ${args[0]} failed: ${msg}`);
      err.code = e.status;
      throw err;
    }
  };
}

async function askYes(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return /^y(es)?$/i.test((await rl.question(question)).trim()); } finally { rl.close(); }
}

/**
 * The release, step by step. Everything outside is injected so tests can run it on a temp repo:
 *   run(cmd, args) → stdout     confirm(text) → boolean     sign(version)     sleep(ms)     log(line)
 */
export async function release(o) {
  const { version, dryRun = false, yes = false, repo, run, log = console.log } = o;
  const sleep = o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  if (!VERSION_RE.test(version ?? '')) throw new Error('Usage: npm run release -- vX.Y.Z [--dry-run] [--yes]');

  // 0. Tools.
  try { run('gh', ['auth', 'status']); } catch { throw new Error('The gh CLI is missing or not logged in: run `gh auth login`, then try again.'); }

  // 1. Up to date, clean, on main.
  run('git', ['fetch', 'origin', 'main', '--tags', '--force']);
  if (run('git', ['rev-parse', '--abbrev-ref', 'HEAD']) !== 'main') throw new Error('Switch to the main branch first.');
  if (run('git', ['status', '--porcelain'])) throw new Error('You have uncommitted changes. Commit or stash them first.');
  if (!dryRun) {
    try { run('git', ['merge', '--ff-only', 'origin/main']); } catch { throw new Error('Your main has commits that are not on GitHub. Push them (or reset) first.'); }
  }
  const head = run('git', ['rev-parse', 'HEAD']);
  const main = run('git', ['rev-parse', 'origin/main']);
  if (head !== main) throw new Error(dryRun ? 'Your main differs from GitHub\'s (run without --dry-run to pull, or push first).' : 'Your main differs from GitHub\'s main.');

  // 2. Which commit gets released: the existing tag's, or main's.
  let tagged = null;
  const remote = run('git', ['ls-remote', '--tags', 'origin', `refs/tags/${version}`, `refs/tags/${version}^{}`]);
  if (remote) {
    const lines = remote.split('\n').map((l) => l.split(/\s+/));
    tagged = (lines.find(([, ref]) => ref.endsWith('^{}')) ?? lines[0])[0]; // peel an annotated tag
  }
  const commit = tagged ?? main;
  const show = (path) => { try { return run('git', ['show', `${commit}:${path}`]); } catch { return ''; } };
  const problems = checkFiles(version, show('package.json'), show('CHANGELOG.md'));
  if (tagged) {
    let ancestor = true;
    try { run('git', ['merge-base', '--is-ancestor', tagged, main]); } catch { ancestor = false; }
    if (!ancestor) problems.push(`Tag ${version} points at ${tagged.slice(0, 7)}, which is not on main.`);
  }
  if (problems.length) throw new Error(`Not releasing ${version}:\n  ${problems.join('\n  ')}`);

  // 3. Show and confirm.
  const prev = previousTag(run('git', ['tag', '-l', 'v*']).split('\n').filter(Boolean), version);
  const commits = run('git', ['log', '--oneline', prev ? `${prev}..${commit}` : commit, '-n', '50']);
  log(`\n${version}  (${tagged ? `already tagged at ${tagged.slice(0, 7)}` : `will tag main ${main.slice(0, 7)}`})\n`);
  log(changelogSection(show('CHANGELOG.md'), version));
  log(`\nCommits since ${prev ?? 'the start'}:\n${commits || '(none)'}\n`);
  // The docs rule (DEPLOY §4 → Release checklist): a soft prompt; npm test holds the hard checks.
  let changed = [];
  if (prev) { try { changed = run('git', ['diff', '--name-only', `${prev}..${commit}`]).split('\n').filter(Boolean); } catch { /* no diff: no prompt */ } }
  const docs = docsWarning(changed, prev ?? undefined);
  if (docs) {
    if (dryRun || yes || !o.confirm) log(`Warning: ${docs}`);
    else if (!(await o.confirm(`${docs} Docs not needed? (y/N) `))) { log('Stopped. Nothing changed.'); return { stopped: true }; }
  }
  if (dryRun) { log('Dry run: all checks passed. Nothing tagged, pushed or signed.'); return { dryRun: true, commit, tagged: !!tagged }; }
  if (!yes) {
    if (!o.confirm) throw new Error('Not in a terminal: add --yes to release without the question.');
    if (!(await o.confirm(`Release ${version}? [y/N] `))) { log('Stopped. Nothing changed.'); return { stopped: true }; }
  }

  // 4. Tag.
  if (!tagged) {
    run('git', ['tag', '-a', version, '-m', version, main]);
    run('git', ['push', 'origin', `refs/tags/${version}`]);
    log(`Tagged and pushed ${version}.`);
  }

  // 5. Wait for GitHub Actions to build and attach dash.js, its fingerprint and ha-files.json.
  const until = now() + TIMEOUT_MS;
  log('Waiting for GitHub to build the release (about 2 minutes)…');
  for (;;) {
    let assets = [];
    try { assets = JSON.parse(run('gh', ['release', 'view', version, '--repo', repo, '--json', 'assets'])).assets ?? []; } catch { /* not created yet */ }
    if (hasAssets(assets, version)) break;
    let runs = [];
    try { runs = JSON.parse(run('gh', ['run', 'list', '--workflow', 'release.yml', '--branch', version, '--repo', repo, '--limit', '1', '--json', 'status,conclusion,url'])); } catch { /* not started yet */ }
    const st = runState(runs);
    if (st.state === 'failed') throw new Error(`The release build ${st.conclusion}: ${st.url}\nFix it, then delete the tag and run this again.`);
    if (now() >= until) throw new Error(`Still no dash.js on the ${version} release after 10 minutes. Check GitHub Actions, then run this again (it skips tagging).`);
    await sleep(POLL_MS);
  }

  // 6. Sign (the hidden passphrase prompt lives in sign.mjs).
  await o.sign(version);
  log(`\nReleased ${version}. Screens offer the update within 6 hours (or Check now).`);
  return { released: true };
}

async function cli(args) {
  const version = args.find((a) => !a.startsWith('--'));
  const cfg = JSON.parse(readFileSync('deploy/updater.json', 'utf8'));
  await release({
    version,
    dryRun: args.includes('--dry-run'),
    yes: args.includes('--yes'),
    repo: cfg.repo,
    run: execRun(process.cwd()),
    confirm: process.stdin.isTTY ? askYes : undefined,
    sign: (v) => signTag(v, args.filter((a) => a === '--skip-dash-check')),
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli(process.argv.slice(2)).catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
}
