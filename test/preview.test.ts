import { test } from 'node:test';
import assert from 'node:assert/strict';
import { embedUrl, previewOf, PREVIEW_LABEL, previewNeedsPin, playerEvent, PLAYER_HELLO, activeAt, previewBelongs, EMBED_BASE, PREVIEW_MAX_MS } from '../src/preview.ts';
import { kidsMayAdd } from '../src/arr.ts';

const ORIGIN = 'https://ha.example:8123';
const GOOD = 'aaaaaaaaaa1';

test('embedUrl: a valid id gives the no-cookie URL with the player parameters', () => {
  const u = embedUrl(GOOD, ORIGIN)!;
  assert.equal(u, `${EMBED_BASE}${GOOD}?autoplay=1&rel=0&playsinline=1&iv_load_policy=3&enablejsapi=1&origin=${encodeURIComponent(ORIGIN)}`);
  assert.ok(u.startsWith('https://www.youtube-nocookie.com/embed/'));
  assert.ok(!u.includes('modestbranding'));
  assert.ok(embedUrl(GOOD, ORIGIN, '/stub.html?mode=ok#')!.startsWith('/stub.html?mode=ok#aaaaaaaaaa1?autoplay=1'));
  assert.ok(embedUrl('Ab_-0123456', ORIGIN), 'letters, digits, _ and - are all valid');
});

test('embedUrl: anything that is not an 11-character id is null', () => {
  for (const bad of ['', 'short', 'aaaaaaaaaaa1', 'abc def ghij', 'https://youtu.be/x', 'aaaaaaaaa/1', 'aaaaaaaaaa?', 'aaaaaaaaaa\n', undefined]) {
    assert.equal(embedUrl(bad, ORIGIN), null, JSON.stringify(bad));
  }
});

test('previewOf: none, offline and ready', () => {
  const up = { online: true, down: false, origin: ORIGIN };
  assert.deepEqual(previewOf({ ...up }), { state: 'none' });
  assert.deepEqual(previewOf({ ...up, trailerId: 'not-an-id' }), { state: 'none' });
  assert.deepEqual(previewOf({ ...up, trailerId: GOOD, online: false }), { state: 'offline' });
  assert.deepEqual(previewOf({ ...up, trailerId: GOOD, down: true }), { state: 'offline' });
  assert.deepEqual(previewOf({ ...up, trailerId: 'bad', online: false }), { state: 'none' }, 'no trailer wins over offline: nothing to wait for');
  assert.deepEqual(previewOf({ ...up, trailerId: GOOD }), { state: 'ready', src: embedUrl(GOOD, ORIGIN)! });
  assert.deepEqual(previewOf({ ...up, trailerId: GOOD, base: '/stub#' }), { state: 'ready', src: embedUrl(GOOD, ORIGIN, '/stub#')! });
});

test('PREVIEW_LABEL has the three words', () => {
  assert.deepEqual(PREVIEW_LABEL, { ready: 'Preview', none: 'No preview', offline: 'Preview offline' });
});

test('previewNeedsPin: one rule with Add (kidsMayAdd)', () => {
  const kids = (limit: number, unrated = false) => ({ limit, find: false, unrated });
  assert.equal(previewNeedsPin({ kidSafe: false, cert: 'R', kids: kids(0) }), false, 'a grown-up login is never locked');
  for (const [cert, locked] of [['G', false], ['PG', false], ['PG-13', true], ['R', true]] as const) {
    assert.equal(previewNeedsPin({ kidSafe: true, cert, kids: kids(2) }), locked, cert);
  }
  assert.equal(previewNeedsPin({ kidSafe: true, cert: 'G', kids: kids(0) }), true, 'limit Nothing locks every preview');
  for (const cert of ['', 'NR', undefined]) {
    assert.equal(previewNeedsPin({ kidSafe: true, cert, kids: kids(2, false) }), true, `unrated ${cert}`);
    assert.equal(previewNeedsPin({ kidSafe: true, cert, kids: kids(2, true) }), false, `unrated ${cert} allowed`);
  }
  for (const limit of [0, 1, 2, 3, 4]) for (const unrated of [false, true]) for (const cert of ['G', 'PG', 'PG-13', 'R', '', 'NR', undefined]) {
    assert.equal(previewNeedsPin({ kidSafe: true, cert, kids: kids(limit, unrated) }), !kidsMayAdd(cert, kids(limit, unrated)));
  }
});

test('playerEvent: ready, error and ended from the frame; the rest is null', () => {
  const ev = (o: unknown, origin = ORIGIN) => playerEvent(origin, typeof o === 'string' ? o : JSON.stringify(o), ORIGIN);
  assert.equal(ev({ event: 'onReady' }), 'ready');
  assert.equal(ev({ event: 'onReady' }, 'https://evil.example'), null, 'another origin');
  assert.equal(ev({ event: 'onError', info: 150 }), 'error');
  assert.equal(ev({ event: 'onStateChange', info: 0 }), 'ended');
  assert.equal(ev({ event: 'infoDelivery', info: { playerState: 0 } }), 'ended');
  assert.equal(ev({ event: 'onStateChange', info: 1 }), null);
  assert.equal(ev({ event: 'infoDelivery', info: { playerState: 1 } }), null);
  assert.equal(ev({ event: 'infoDelivery' }), null);
  assert.equal(ev({ event: 'infoDelivery', info: null }), null);
  assert.equal(ev('not json {'), null);
  assert.equal(ev(''), null);
  assert.equal(ev('null'), null);
  assert.equal(ev('5'), null);
  assert.equal(playerEvent(ORIGIN, { event: 'onReady' }, ORIGIN), null, 'an object, not a string');
  assert.equal(playerEvent(ORIGIN, undefined, ORIGIN), null);
});

test('PLAYER_HELLO: listening, then the two subscribe commands', () => {
  assert.deepEqual(JSON.parse(PLAYER_HELLO.listening), { event: 'listening', id: 1, channel: 'widget' });
  const subs = PLAYER_HELLO.subscribe.map((m) => JSON.parse(m));
  assert.deepEqual(subs.map((m) => m.args[0]), ['onStateChange', 'onError']);
  for (const m of subs) assert.deepEqual([m.event, m.func, m.channel], ['command', 'addEventListener', 'widget']);
});

test('activeAt: an open preview counts as activity for up to 10 minutes', () => {
  const MIN = 60_000;
  assert.equal(activeAt(1000, null, 99 * MIN), 1000, 'no preview: the last touch');
  assert.equal(activeAt(0, 5 * MIN, 8 * MIN), 8 * MIN, 'open for 3 min: now');
  assert.equal(activeAt(0, 5 * MIN, 5 * MIN + PREVIEW_MAX_MS), 5 * MIN + PREVIEW_MAX_MS, 'open exactly 10 min');
  assert.equal(activeAt(0, 5 * MIN, 30 * MIN), 5 * MIN + PREVIEW_MAX_MS, 'open longer: capped at 10 min');
  assert.equal(activeAt(9 * MIN, 5 * MIN, 12 * MIN), 12 * MIN, 'a touch before now still loses to now');
  assert.equal(activeAt(40 * MIN, 5 * MIN, 41 * MIN), 40 * MIN, 'a touch after the cap wins');
  assert.equal(activeAt(10 * MIN, 5 * MIN, 8 * MIN), 10 * MIN, 'a touch after the preview opened wins');
});

test('previewBelongs: a preview stays only on its own sheet', () => {
  const show = { kind: 'show', tab: 'mv' as const, id: 7 };
  const add = { kind: 'arradd', tab: 'mv' as const };
  assert.equal(previewBelongs('mv7', show), true, 'a show key on its show sheet');
  assert.equal(previewBelongs('addmv7001', add), true, 'an add key on Add of its tab');
  assert.equal(previewBelongs('mv7', add), false, 'a show key on Add');
  assert.equal(previewBelongs('addmv7001', show), false, 'an add key on a show sheet');
  assert.equal(previewBelongs('addmv7001', { kind: 'arradd', tab: 'tv' }), false, 'an add key on the other tab’s Add');
  assert.equal(previewBelongs('mv8', show), false, 'another movie’s key on this show sheet');
  assert.equal(previewBelongs('mv7', null), false, 'no sheet');
  assert.equal(previewBelongs('mv7', { kind: 'pin' }), false, 'the PIN pad is not a sheet that keeps a preview');
});
