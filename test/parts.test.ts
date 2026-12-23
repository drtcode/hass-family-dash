// Adding TV & Movies or House chores from Settings (src/parts.ts, I-078): the `parts` line, which view shows, what Hold to restart waits
// for, and what each answer of an add says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addLost, addSaid, keysFirst, missing, parseParts, partView, seen, type PartFacts, type PartsAnswer } from '../src/parts.ts';
import { parseStatus } from '../src/updater.ts';

const FIRST = 'installed v9.9.9 disk 222222222222 undo no';
const ans = (stdout: string, returncode = 0) => ({ returncode, stdout, stderr: '' });
const answer = (over: Partial<PartsAnswer> = {}): PartsAnswer => ({ arr: false, chores: false, line: 'no', keys: false, ...over });

test('parseParts: the second line of `status`, which leaves the first as it was', () => {
  const res = ans(`${FIRST}\nparts arr no chores yes line other keys yes\n`);
  assert.deepEqual(parseParts(res), { arr: false, chores: true, line: 'other', keys: true });
  assert.deepEqual(parseStatus(res), { disk: '222222222222' });
  assert.deepEqual(parseParts(ans(`${FIRST}\r\nparts arr yes chores no line no keys no\r\n`)), { arr: true, chores: false, line: 'no', keys: false });
  assert.deepEqual(parseParts(ans('parts arr no chores no line yes keys no')), answer({ line: 'yes' }));
});

test('parseParts: null for an older updater’s answer, a failed call, or anything else', () => {
  assert.equal(parseParts(ans(`${FIRST}\n`)), null, 'v0.41.0');
  assert.equal(parseParts(ans(`${FIRST}\nparts arr no chores no line no keys no\n`, 1)), null);
  assert.equal(parseParts(ans('parts arr maybe chores no line no keys no')), null);
  assert.equal(parseParts(undefined), null);
});

test('seen: an answer without the line is an older updater; a failed call is nothing', () => {
  assert.equal(seen(ans(`${FIRST}\n`)), 'older');
  assert.equal(seen(ans(`${FIRST}\n`, 2)), null);
  assert.equal(seen({}), null);
  assert.deepEqual(seen(ans('parts arr no chores no line no keys no')), answer());
});

const facts = (over: Partial<PartFacts> = {}): PartFacts =>
  ({ loaded: false, mode: 'house', updateSensor: true, markerSensor: true, files: 'ok', answer: answer(), failed: false, cut: false, entry: false, ...over });
const there = answer({ arr: true, chores: true });

test('partView: the first that is true', () => {
  // Each row is true here and every earlier row is false; the later rows may be true too.
  assert.equal(partView('arr', facts({ loaded: true, mode: 'tablet', files: 'restart' })), 'none');
  for (const over of [{ mode: 'tablet' }, { mode: 'read' }, { mode: 'hidden' }, { updateSensor: false }, { markerSensor: false }, { answer: 'older' }] as const) {
    assert.equal(partView('arr', facts({ ...over, files: 'restart', failed: true })), 'installer', JSON.stringify(over));
  }
  assert.equal(partView('arr', facts({ files: 'restart', answer: null, failed: true })), 'wait');
  assert.equal(partView('arr', facts({ answer: null, failed: true })), 'failed');
  assert.equal(partView('arr', facts({ answer: null, cut: true })), 'failed');
  assert.equal(partView('arr', facts({ answer: null })), 'asking');
  assert.equal(partView('arr', facts()), 'add');
  assert.equal(partView('chores', facts({ entry: true })), 'add', 'no file: add, whatever manifest/get said');
  assert.equal(partView('chores', facts({ answer: there, entry: true })), 'entry', 'before steps');
  assert.equal(partView('chores', facts({ answer: there })), 'steps');
  assert.equal(partView('arr', facts({ answer: there, entry: true })), 'steps', 'entry is House chores only');
});

test('partView: a failed call, or a lost connection, keeps the last answer on screen', () => {
  assert.equal(partView('arr', facts({ failed: true })), 'add');
  assert.equal(partView('arr', facts({ answer: there, cut: true })), 'steps');
});

test('partView: a kid-safe login that is an admin has mode `tablet`, so it sees the installer line', () => {
  assert.equal(partView('arr', facts({ mode: 'tablet' })), 'installer');
  assert.equal(partView('chores', facts({ mode: 'tablet', answer: there })), 'installer');
});

test('missing: the line and the keys for TV & Movies, nothing for House chores', () => {
  assert.equal(missing('arr', answer()), 'the line in configuration.yaml and the keys in secrets.yaml');
  assert.equal(missing('arr', answer({ keys: true })), 'the line in configuration.yaml');
  assert.equal(missing('arr', answer({ line: 'yes' })), 'the keys in secrets.yaml');
  assert.equal(missing('arr', answer({ line: 'yes', keys: true })), '');
  assert.equal(missing('arr', answer({ line: 'other', keys: true })), '', 'the updater can’t see that layout');
  assert.equal(missing('chores', answer()), '');
});

test('keysFirst: outside the named layout without its line, TV & Movies asks for the keys before the add', () => {
  assert.equal(keysFirst('arr', answer({ line: 'yes' })), true);
  assert.equal(keysFirst('arr', answer({ line: 'other' })), true);
  assert.equal(keysFirst('arr', answer({ line: 'no' })), false);
  assert.equal(keysFirst('arr', answer({ line: 'yes', keys: true })), false);
  assert.equal(keysFirst('chores', answer({ line: 'yes' })), false);
});

test('addSaid: every exit code of the add', () => {
  const said = (code: number, stdout = '') => addSaid(ans(stdout, code));
  assert.equal(said(0, 'Added TV & Movies.\n'), 'Installed.');
  assert.equal(said(3, 'TV & Movies is already installed.'), 'Already installed.');
  assert.equal(said(9), 'Another update is running. Try again in a minute.');
  assert.equal(said(11), 'Restart Home Assistant first: an update waits for it.');
  assert.equal(said(12), 'Add the keys first, then hold again.');
  assert.equal(said(13), 'No signed release is installed yet. Run the installer line in Updates.');
  assert.equal(said(2, 'Usage: update.py vX.Y.Z'), 'Not installed: run the installer line in Updates.');
  assert.equal(said(4, 'Could not download v9.9.9: timed out. Nothing installed.\n'), 'Not installed: Could not download v9.9.9: timed out.');
  for (const code of [5, 6, 7]) assert.equal(said(code, 'Signature check FAILED for v9.9.9. Nothing installed.'), 'Not installed: Signature check FAILED for v9.9.9.', String(code));
  assert.equal(said(8, 'Install failed: disk full. Nothing changed.'), 'Not installed: Install failed: disk full. Nothing changed.');
  assert.equal(said(6, 'x'.repeat(200)), `Not installed: ${'x'.repeat(120)}`);
  for (const code of [1, 10, 126, -9]) assert.equal(said(code, 'Traceback'), 'Not installed. Try again.', String(code));
  assert.equal(said(5), 'Not installed. Try again.', 'no line to show');
  assert.equal(addSaid({}), 'Not installed. Try again.');
});

test('addSaid: a call that threw is a lost connection, or Home Assistant’s refusal', () => {
  const lostCall = { threw: new Error('Connection lost'), up: true };
  const down = { threw: { code: 'x', message: 'y' }, up: false };
  const refused = { threw: { code: 'service_not_found', message: 'no such service' }, up: true };
  for (const res of [lostCall, down]) {
    assert.equal(addSaid(res), 'Lost the connection. This checks again when it’s back.');
    assert.equal(addLost(res), true);
  }
  assert.equal(addSaid(refused), 'Not installed: Home Assistant refused the request.');
  assert.equal(addLost(refused), false);
  assert.equal(addLost(ans('', 3)), false);
});
