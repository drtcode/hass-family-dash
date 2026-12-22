// The installer line Settings shows (src/install-line.ts, I-021, one line since I-063), and the release's commit pin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installCmd, installLine, installRef, type InstallFacts } from '../src/install-line.ts';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const KEY = `${'a'.repeat(43)}=`;
const facts = (over: Partial<InstallFacts> = {}): InstallFacts =>
  ({ repo: 'owner/repo', pubkey: KEY, commit: COMMIT, version: 'v9.9.9', loader: 2, arr: 'ok', chores: 'ok', updateReady: false, files: 'ok', ...over });
const why = (over: Partial<InstallFacts>) => installLine(facts(over)).why;

const UPDATE_FIRST = 'Install the update first. This line can change with it.';
const ONCE_MORE = 'Run this one more time. After that, Hold to update does everything.';
const MISMATCH = 'The dashboard and its files in Home Assistant don’t match. Run this one.';
const OUTDATED = 'Run this one: some files in Home Assistant are out of date.';
const OLD_COPY = 'This screen has an old copy of a file. Tap the version number, bottom right. Still here? Run this one.';
const NOTES = 'Only run this when the release notes say so.';

test('one line, with no flag, whatever is installed', () => {
  const all = installLine(facts());
  assert.equal(all.cmd, `curl -fsSL https://raw.githubusercontent.com/owner/repo/${COMMIT}/install.sh | bash -s -- owner/repo ${KEY} ${COMMIT}`);
  assert.equal(installLine(facts({ arr: 'absent', chores: 'absent' })).cmd, all.cmd);
  assert.equal(all.why, NOTES);
  assert.equal(all.needed, false);
});

test('one reason shows: the first that is true', () => {
  assert.equal(why({ updateReady: true, files: 'old', arr: 'old' }), UPDATE_FIRST);
  assert.equal(why({ files: 'old', loader: undefined }), ONCE_MORE);
  assert.equal(why({ files: 'other', chores: 'old' }), MISMATCH);
  assert.equal(why({ loader: undefined }), OLD_COPY);
  assert.equal(why({ arr: 'old' }), OUTDATED);
  assert.equal(why({ chores: 'old' }), OUTDATED);
  assert.equal(why({ chores: 'unknown' }), NOTES);
  assert.deepEqual([{ updateReady: true }, { files: 'old' as const }, { files: 'other' as const }, { arr: 'old' as const }].map((o) => installLine(facts(o)).needed), [false, true, true, true]);
});

test('--arr adds TV & Movies for the first time', () => {
  assert.equal(installCmd(facts(), '--arr'), `curl -fsSL https://raw.githubusercontent.com/owner/repo/${COMMIT}/install.sh | bash -s -- --arr owner/repo ${KEY} ${COMMIT}`);
});

test('a local build has no commit: the lines name the version tag', () => {
  assert.equal(installRef('', 'v9.9.9-dev'), 'v9.9.9');
  assert.equal(installRef('abc', 'v9.9.9'), 'v9.9.9');
  assert.match(installCmd(facts({ commit: '', version: 'v9.9.9-dev' })), /\/v9\.9\.9\/install\.sh .* v9\.9\.9$/);
});

test('install.sh accepts every argument of every line', () => {
  const sh = readFileSync('install.sh', 'utf8');
  const rule = (name: string) => new RegExp(new RegExp(`\\[\\[ "\\$${name}" =~ (\\S+) \\]\\]`).exec(sh)![1]);
  const upd = JSON.parse(readFileSync('deploy/updater.json', 'utf8'));
  for (const commit of [COMMIT, '']) {
    const f = facts({ repo: upd.repo, pubkey: upd.pubkey, commit });
    for (const cmd of [installCmd(f), installCmd(f, '--arr')]) {
      const args = cmd.split(' bash -s -- ')[1].split(' ');
      if (args[0].startsWith('--')) {
        const flag = args.shift()!;
        assert.ok(new RegExp(`^\\s*${flag}\\)`, 'm').test(sh), `install.sh reads ${flag} in its case`);
      }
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
