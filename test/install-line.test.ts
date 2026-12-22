// The installer lines Settings shows (src/install-line.ts, I-021), and the release's commit pin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installCmd, installLines, installRef, type InstallFacts } from '../src/install-line.ts';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const KEY = `${'a'.repeat(43)}=`;
const facts = (over: Partial<InstallFacts> = {}): InstallFacts =>
  ({ repo: 'owner/repo', pubkey: KEY, commit: COMMIT, version: 'v9.9.9', loader: 2, arr: 'ok', chores: 'ok', ...over });
const needed = (f: InstallFacts) => installLines(f).filter((l) => l.need).map((l) => l.id);

test('nothing needed: every installed line, no reason', () => {
  assert.deepEqual(installLines(facts()).map((l) => [l.id, l.label, l.need]), [['dash', 'Dashboard', ''], ['arr', 'TV & Movies', ''], ['chores', 'House chores', '']]);
});

test('each need alone', () => {
  assert.deepEqual(needed(facts({ loader: undefined })), ['dash']);
  assert.deepEqual(needed(facts({ arr: 'old' })), ['arr']);
  assert.deepEqual(needed(facts({ chores: 'old' })), ['chores']);
});

test('only what is installed is listed, and chores that has not answered gives no reason', () => {
  assert.deepEqual(installLines(facts({ arr: 'absent', chores: 'absent' })).map((l) => l.id), ['dash']);
  assert.deepEqual(installLines(facts({ chores: 'unknown' })).map((l) => l.id), ['dash', 'arr', 'chores']);
  assert.deepEqual(needed(facts({ chores: 'unknown' })), []);
});

test('the commands pin the commit, with --arr and --chores first', () => {
  const [dash, arr, chores] = installLines(facts()).map((l) => l.cmd);
  assert.equal(dash, `curl -fsSL https://raw.githubusercontent.com/owner/repo/${COMMIT}/install.sh | bash -s -- owner/repo ${KEY} ${COMMIT}`);
  assert.equal(arr, `curl -fsSL https://raw.githubusercontent.com/owner/repo/${COMMIT}/install.sh | bash -s -- --arr owner/repo ${KEY} ${COMMIT}`);
  assert.equal(chores, `curl -fsSL https://raw.githubusercontent.com/owner/repo/${COMMIT}/install.sh | bash -s -- --chores owner/repo ${KEY} ${COMMIT}`);
});

test('a local build has no commit: the lines name the version tag', () => {
  assert.equal(installRef('', 'v9.9.9-dev'), 'v9.9.9');
  assert.equal(installRef('abc', 'v9.9.9'), 'v9.9.9');
  assert.match(installCmd(facts({ commit: '', version: 'v9.9.9-dev' }), ''), /\/v9\.9\.9\/install\.sh .* v9\.9\.9$/);
});

test('install.sh accepts every argument of every line', () => {
  const sh = readFileSync('install.sh', 'utf8');
  const rule = (name: string) => new RegExp(new RegExp(`\\[\\[ "\\$${name}" =~ (\\S+) \\]\\]`).exec(sh)![1]);
  const upd = JSON.parse(readFileSync('deploy/updater.json', 'utf8'));
  for (const commit of [COMMIT, '']) {
    for (const l of installLines(facts({ repo: upd.repo, pubkey: upd.pubkey, commit }))) {
      const args = l.cmd.split(' bash -s -- ')[1].split(' ');
      if (args[0].startsWith('--')) assert.ok(sh.includes(`"\${1:-}" = "${args.shift()}"`));
      const [repo, pubkey, ref] = args;
      assert.match(repo, rule('REPO'));
      assert.match(pubkey, rule('PUBKEY'));
      assert.match(ref, rule('REF'));
    }
  }
});

test('release.yml writes the commit before the tag check leaves the step, and the build gets it', () => {
  const yml = readFileSync('.github/workflows/release.yml', 'utf8');
  const at = yml.indexOf('echo "commit=$(git rev-parse HEAD)" >> "$GITHUB_OUTPUT"');
  assert.ok(at > 0 && at < yml.indexOf('exit 0'));
  assert.ok(yml.includes('DASH_COMMIT: ${{ steps.pick.outputs.commit }}'));
});
