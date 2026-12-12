import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normCandidate, pickPaths, streamUrl, TIMEOUT_MS, within } from '../src/camera-stream.ts';

const all = { rtc: true, hls: true };

test('path choice: capabilities × what the browser can play', () => {
  assert.deepEqual(pickPaths(['web_rtc'], 2, all), ['web_rtc']);
  assert.deepEqual(pickPaths(['hls', 'web_rtc'], 2, all), ['web_rtc', 'hls']);
  assert.deepEqual(pickPaths(['hls'], 2, { rtc: true, hls: false }), [], 'Windows Edge: no native HLS → MJPEG');
  assert.deepEqual(pickPaths(['web_rtc'], 0, { rtc: false, hls: true }), []);
  assert.deepEqual(pickPaths([], 2, all), []);
  assert.deepEqual(pickPaths(null, 2, all), ['hls'], 'older HA: stream support means HLS');
  assert.deepEqual(pickPaths(null, 0, all), []);
});

test('timeouts: WebRTC gets longer (cold go2rtc start)', () => {
  assert.equal(TIMEOUT_MS.web_rtc, 10_000);
  assert.equal(TIMEOUT_MS.hls, 8_000);
});

test('within: a slow path falls through; a fast one passes', async () => {
  await assert.rejects(within(new Promise(() => {}), 20), /timeout/);
  assert.equal(await within(Promise.resolve(7), 20), 7);
});

test('remote candidates: object, string (older HA), missing sdpMid', () => {
  assert.deepEqual(normCandidate({ candidate: 'c1', sdpMid: '1', sdpMLineIndex: 1 }), { candidate: 'c1', sdpMid: '1', sdpMLineIndex: 1 });
  assert.deepEqual(normCandidate({ candidate: 'c2', sdpMLineIndex: 0 }), { candidate: 'c2', sdpMLineIndex: 0 });
  assert.deepEqual(normCandidate({ candidate: 'c3' }), { candidate: 'c3', sdpMid: '0' });
  assert.deepEqual(normCandidate('c4'), { candidate: 'c4', sdpMid: '0' });
  assert.equal(normCandidate(''), null);
  assert.equal(normCandidate(null), null);
  assert.equal(normCandidate({}), null);
});

test('HLS url: hassUrl() first, then auth hassUrl, else relative', () => {
  assert.equal(streamUrl({ hassUrl: (p) => 'https://h.example' + p }, '/api/hls/x/master.m3u8'), 'https://h.example/api/hls/x/master.m3u8');
  assert.equal(streamUrl({ auth: { data: { hassUrl: 'https://h.example/' } } }, '/api/hls/x'), 'https://h.example/api/hls/x');
  assert.equal(streamUrl({}, '/api/hls/x'), '/api/hls/x', 'same origin: the tablet');
  assert.equal(streamUrl({ hassUrl: () => 'nope' }, 'blob:abc'), 'blob:abc', 'absolute URLs pass through');
});
