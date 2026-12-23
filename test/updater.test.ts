// What Home Assistant's own files need after an update (src/updater.ts, I-063): the state, the steps after Hold to update and Hold to
// restart, and the installer line's reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filesState, lost, needsStatus, nextStep, parseStatus, restartKey, restartTaken, wantsRestart, type Call, type FilesFacts, type Flow } from '../src/updater.ts';
import { installLine, type InstallFacts } from '../src/install-line.ts';

const NEW = '222222222222', OLD = '111111111111';
const status = (disk: string) => ({ disk });
const facts = (over: Partial<FilesFacts> = {}): FilesFacts => ({ expected: NEW, loaded: OLD, status: status(NEW), up: true, running: true, tried: '', ...over });

test('parseStatus: the updater’s one line; anything else is no answer', () => {
  assert.deepEqual(parseStatus({ returncode: 0, stdout: `installed v9.9.9 disk ${NEW} undo yes\n` }), { disk: NEW });
  assert.deepEqual(parseStatus({ returncode: 0, stdout: 'installed v0.0.0 disk none undo no' }), { disk: 'none' });
  assert.equal(parseStatus({ returncode: 2, stdout: `installed v9.9.9 disk ${NEW} undo yes` }), null);
  assert.equal(parseStatus({ returncode: 0, stdout: 'Usage: update.py vX.Y.Z' }), null);
  assert.equal(parseStatus(undefined), null);
});

test('wantsRestart: a line that is just "restart"', () => {
  assert.equal(wantsRestart('Installed v9.9.9. Not running yet: open Home as an admin and hold Hold to restart.\nrestart\n'), true);
  assert.equal(wantsRestart('Installed v9.9.9 (sha256 0123456789ab).'), false);
  assert.equal(wantsRestart('Hold to restart'), false);
  assert.equal(wantsRestart(undefined), false);
});

test('filesState: ok when loaded is expected, or there is nothing to judge by', () => {
  assert.equal(filesState(facts({ loaded: NEW })), 'ok');
  assert.equal(filesState(facts({ expected: '' })), 'ok', 'a build with no marker');
  assert.equal(filesState(facts({ up: false })), 'ok', 'the socket is down');
  assert.equal(filesState(facts({ running: false })), 'ok', 'Home Assistant still starting');
  for (const loaded of ['unavailable', 'unknown']) assert.equal(filesState(facts({ loaded })), 'ok', loaded);
  assert.equal(filesState(facts({ status: null })), 'ok', 'no answer yet');
});

test('filesState: old without a sensor; restart when the disk differs from loaded; other when a restart would change nothing', () => {
  assert.equal(filesState(facts({ loaded: undefined, status: null })), 'old');
  assert.equal(filesState(facts()), 'restart');
  assert.equal(filesState(facts({ status: status(OLD) })), 'other');
  assert.equal(filesState(facts({ tried: restartKey(OLD, NEW) })), 'other', 'a restart that changed nothing is not offered again');
  assert.equal(filesState(facts({ tried: restartKey(OLD, '333333333333') })), 'restart', 'other files on disk since: offered again');
});

test('needsStatus: asked only when loaded is not expected and Home Assistant is up and running', () => {
  assert.equal(needsStatus(facts()), true);
  for (const over of [{ loaded: NEW }, { loaded: undefined }, { loaded: 'unavailable' }, { up: false }, { running: false }, { expected: '' }]) {
    assert.equal(needsStatus(facts(over)), false, JSON.stringify(over));
  }
});

const HA_ERROR = { code: 'home_assistant_error', message: 'Invalid config' };
const step = (flow: Flow, call: Call, error?: unknown, up = true) => nextStep(flow, call, error, up, 'v9.9.9');

test('lost: a dropped socket, or an error that is not Home Assistant’s { code, message }', () => {
  assert.equal(lost(HA_ERROR, true), false);
  assert.equal(lost(HA_ERROR, false), true);
  assert.equal(lost(new Error('Connection lost'), true), true);
  assert.equal(lost(3, true), true);
  assert.equal(lost({ type: 'result', success: false }, true), true);
});

test('Hold to update: a passed check reloads and never restarts', () => {
  assert.deepEqual(step('update', 'check'), { end: 'reload', msg: 'Installed v9.9.9. Reloading…' });
});

test('a check that says no: undo, check again, and say whose fault it was', () => {
  for (const flow of ['update', 'restart'] as const) {
    assert.deepEqual(step(flow, 'check', HA_ERROR), { call: 'undo' });
    assert.deepEqual(step(flow, 'undo'), { call: 'recheck' });
    assert.deepEqual(step(flow, 'recheck'), { end: 'reload', msg: 'Update taken back: Home Assistant found a problem in its configuration. The old version is back.', keep: true });
    assert.deepEqual(step(flow, 'recheck', HA_ERROR), { end: 'reload', msg: 'Home Assistant’s configuration has a problem that isn’t from this update. The old version is back. Fix it, then update again.', keep: true });
  }
});

test('an undo that fails: nothing more, and no restart', () => {
  assert.deepEqual(step('update', 'undo', { code: 'undo', message: '10' }), { end: 'stay', msg: 'Home Assistant can’t restart: its configuration has a problem. See its logs.' });
});

test('a lost connection is no verdict on the configuration: no undo, no restart, reload when it is back', () => {
  const lostStep = { end: 'stay', msg: 'Lost the connection. The update isn’t finished.', onReady: true };
  assert.deepEqual(step('update', 'check', new Error('lost')), lostStep);
  assert.deepEqual(step('restart', 'check', HA_ERROR, false), lostStep);
  assert.deepEqual(step('update', 'undo', new Error('lost')), lostStep);
  assert.deepEqual(step('update', 'recheck', new Error('lost')), lostStep);
});

test('Hold to restart: check, then restart; a refusal stays; a lost connection counts as restarting', () => {
  const restarting = { end: 'restarting', msg: 'Restarting Home Assistant. Back in about a minute.' };
  assert.deepEqual(step('restart', 'check'), { call: 'restart' });
  assert.deepEqual(step('restart', 'restart'), restarting);
  assert.deepEqual(step('restart', 'restart', new Error('lost')), restarting);
  assert.deepEqual(step('restart', 'restart', HA_ERROR, false), restarting);
  assert.deepEqual(step('restart', 'restart', HA_ERROR), { end: 'stay', msg: 'Home Assistant can’t restart right now. Try again in a few minutes.' });
});

test('after an add: a passed check restarts; a failed one stays, with no undo', () => {
  assert.deepEqual(step('added', 'check'), { call: 'restart' });
  assert.deepEqual(step('added', 'check', HA_ERROR), { end: 'stay', msg: 'Home Assistant can’t restart: its configuration has a problem.' });
});

test('after an add: a connection lost during the check stays and reloads nothing', () => {
  const stay = { end: 'stay', msg: 'Lost the connection. Home Assistant wasn’t restarted.' };
  assert.deepEqual(step('added', 'check', new Error('lost')), stay);
  assert.deepEqual(step('added', 'check', HA_ERROR, false), stay);
});

test('after an add: the restart acts as Hold to restart does', () => {
  for (const [error, up] of [[undefined, true], [new Error('lost'), true], [HA_ERROR, false], [HA_ERROR, true]] as const) {
    assert.deepEqual(step('added', 'restart', error, up), step('restart', 'restart', error, up));
  }
});

test('the installer line says why, and a waiting restart never asks for a run', () => {
  const line = (files: InstallFacts['files']) => installLine({ repo: 'owner/repo', pubkey: 'k', commit: '', version: 'v9.9.9', loader: 2, arr: 'ok', chores: 'ok', updateReady: false, files }).why;
  assert.match(line('old'), /one more time/);
  assert.match(line('other'), /don’t match/);
  assert.match(line('restart'), /release notes/);
  assert.match(line('ok'), /release notes/);
});

test('restartTaken: only a call that returned with the connection up all along', () => {
  assert.equal(restartTaken(undefined, false, true), true);
  assert.equal(restartTaken(undefined, true, true), false, 'the frontend answers a lost restart as if it worked');
  assert.equal(restartTaken(undefined, false, false), false, 'the socket is down');
  assert.equal(restartTaken(new Error('lost'), false, true), false);
  assert.equal(restartTaken({ code: 'home_assistant_error', message: 'no' }, false, true), false);
});
