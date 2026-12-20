// Branch cleanup, on the maintainer's own computer (Windows, macOS or Linux):
//   npm run cleanup               list the branches that are safe to delete, ask y/N, delete them
//   npm run cleanup -- --dry-run  list only: nothing deleted
//   npm run cleanup -- --yes      skip the y/N question (needed when not in a terminal)
// A branch is safe to delete only when every commit on it is already on GitHub's main, it has no open pull
// request, and it isn't main or the branch you're on. A round still in progress keeps its branches, because
// they aren't on main yet. Tags are never touched. Local branches go with `git branch -d`, which refuses
// anything unmerged. Needs git and the `gh` CLI logged in. Programs run with execFile (no shell).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const KEEP = new Set(['main', 'HEAD']);
const lines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);

/**
 * Which branches may go. All inputs are branch names (no "origin/" prefix).
 *   remote: branches on GitHub; remoteMerged: those fully on origin/main
 *   local, localMerged: the same for local branches; current: the checked-out branch; open: open PR heads
 */
export function pickBranches({ remote, remoteMerged, local, localMerged, current, open }) {
  const merged = new Set(remoteMerged), lmerged = new Set(localMerged), busy = new Set(open);
  const ok = (b) => !KEEP.has(b) && !busy.has(b) && b !== current;
  return {
    remote: remote.filter((b) => ok(b) && merged.has(b)).sort(),
    local: local.filter((b) => ok(b) && lmerged.has(b)).sort(),
  };
}

/**
 * The cleanup, step by step. Everything outside is injected so tests can run it on a temp repo:
 *   run(cmd, args) → stdout     confirm(text) → boolean     log(line)
 */
export async function cleanup(o) {
  const { dryRun = false, yes = false, repo, run, log = console.log } = o;

  try { run('gh', ['auth', 'status']); } catch { throw new Error('The gh CLI is missing or not logged in: run `gh auth login`, then try again.'); }
  run('git', ['fetch', 'origin', '--prune']);

  const ref = (pattern, extra = []) => lines(run('git', ['for-each-ref', '--format=%(refname:lstrip=3)', ...extra, pattern]));
  const remote = ref('refs/remotes/origin');
  const remoteMerged = ref('refs/remotes/origin', ['--merged', 'origin/main']);
  const local = lines(run('git', ['for-each-ref', '--format=%(refname:short)', 'refs/heads']));
  const localMerged = lines(run('git', ['for-each-ref', '--format=%(refname:short)', '--merged', 'origin/main', 'refs/heads']));
  const current = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  let open;
  try { open = JSON.parse(run('gh', ['pr', 'list', '--repo', repo, '--state', 'open', '--limit', '200', '--json', 'headRefName'])).map((p) => p.headRefName); }
  catch { throw new Error("Couldn't list open pull requests, so nothing was deleted. Check `gh auth status` and try again."); }

  const pick = pickBranches({ remote, remoteMerged, local, localMerged, current, open });
  const kept = remote.filter((b) => !KEEP.has(b) && !pick.remote.includes(b));
  if (!pick.remote.length && !pick.local.length) {
    log(`Nothing to clean up.${kept.length ? ` Kept (not on main yet, or an open PR): ${kept.join(', ')}` : ''}`);
    return { deleted: { remote: [], local: [] } };
  }
  log('Already on main, no open PR:');
  if (pick.remote.length) log(`  GitHub (${pick.remote.length}): ${pick.remote.join(', ')}`);
  if (pick.local.length) log(`  This computer (${pick.local.length}): ${pick.local.join(', ')}`);
  if (kept.length) log(`Kept (not on main yet, or an open PR): ${kept.join(', ')}`);

  if (dryRun) { log('Dry run: nothing deleted.'); return { dryRun: true, ...pick }; }
  if (!yes) {
    if (!o.confirm) throw new Error('Not in a terminal: run again with --yes to delete these.');
    if (!(await o.confirm('Delete them? [y/N] '))) { log('Stopped. Nothing deleted.'); return { stopped: true }; }
  }

  if (pick.remote.length) run('git', ['push', 'origin', '--delete', ...pick.remote]);
  const failed = [];
  for (const b of pick.local) { try { run('git', ['branch', '-d', b]); } catch { failed.push(b); } }
  run('git', ['fetch', 'origin', '--prune']);
  log(`Deleted ${pick.remote.length} on GitHub and ${pick.local.length - failed.length} here.`);
  if (failed.length) log(`Left alone (git branch -d refused): ${failed.join(', ')}`);
  return { deleted: { remote: pick.remote, local: pick.local.filter((b) => !failed.includes(b)) } };
}

/** Runs a program, no shell. Returns trimmed stdout; throws with stderr on failure. */
function execRun(cwd) {
  return (cmd, args) => {
    try {
      return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (e) {
      throw new Error(`${cmd} ${args[0]} failed: ${(e.stderr || e.message || '').toString().trim()}`);
    }
  };
}

async function askYes(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return /^y(es)?$/i.test((await rl.question(question)).trim()); } finally { rl.close(); }
}

async function cli(args) {
  const cfg = JSON.parse(readFileSync('deploy/updater.json', 'utf8'));
  await cleanup({
    dryRun: args.includes('--dry-run'),
    yes: args.includes('--yes'),
    repo: cfg.repo,
    run: execRun(process.cwd()),
    confirm: process.stdin.isTTY ? askYes : undefined,
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli(process.argv.slice(2)).catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
}
