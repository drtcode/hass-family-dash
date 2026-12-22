// Photos on chores (src/chore-photo.ts, v0.36.0): the size steps, the answer check, the form's choice, and the dev mock's limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO_LIMIT, PHOTO_STEPS, PHOTO_TARGET, base64Bytes, fitSize, isPhotoData, keepNewest, photoToSend, removedPhoto, shrink } from '../src/chore-photo.ts';
import { getPhoto, savePhoto } from '../src/chores-api.ts';
import { SAMPLE_PHOTO, choresMock } from '../src/dev/chores-mock.ts';
import type { Hass } from '../src/types.ts';

/** Base64 text of a JPEG that decodes to `bytes` bytes (a multiple of 3). */
const jpeg = (bytes: number) => Buffer.from([0xff, 0xd8, 0xff, ...new Array(bytes - 3).fill(0)]).toString('base64');

test('fitSize: the longest side at most max, landscape or portrait; a small picture stays', () => {
  assert.deepEqual(fitSize(3000, 2000, 1280), { w: 1280, h: 853 });
  assert.deepEqual(fitSize(2000, 3000, 1280), { w: 853, h: 1280 });
  assert.deepEqual(fitSize(1280, 1280, 1280), { w: 1280, h: 1280 });
  assert.deepEqual(fitSize(640, 480, 800), { w: 640, h: 480 });
  assert.deepEqual(fitSize(10000, 2, 800), { w: 800, h: 1 });
});

test('shrink: the steps in order until one is 300 KB or less; the last still counts up to 400 KB', () => {
  assert.deepEqual(PHOTO_STEPS.map((s) => [s.max, s.quality]), [[1280, 0.8], [1280, 0.6], [1024, 0.6], [800, 0.5]]);
  const run = (sizes: number[]) => {
    const tried: number[] = [];
    const out = shrink((max) => { const n = sizes[tried.length]; tried.push(max); return jpeg(n); });
    return { tried, bytes: out === null ? null : base64Bytes(out) };
  };
  assert.deepEqual(run([90_000]), { tried: [1280], bytes: 90_000 });
  assert.deepEqual(run([600_000, 450_000, PHOTO_TARGET]), { tried: [1280, 1280, 1024], bytes: PHOTO_TARGET });
  assert.deepEqual(run([600_000, 500_000, 450_000, 390_000]), { tried: [1280, 1280, 1024, 800], bytes: 390_000 });
  assert.equal(run([600_000, 500_000, 450_000, PHOTO_LIMIT + 2]).bytes, null);
  assert.equal(base64Bytes(Buffer.from('ab').toString('base64')), 2);
});

test('isPhotoData: base64 of a JPEG within the limit, and nothing else goes into src', () => {
  assert.equal(isPhotoData(SAMPLE_PHOTO), true);
  assert.ok(SAMPLE_PHOTO.length < 2048);
  for (const v of [undefined, null, 5, '', 'iVBORw0KGgo=', '/9j/abc', '/9j/"onerror=', 'data:image/jpeg;base64,/9j/', jpeg(PHOTO_LIMIT + 3)]) assert.equal(isPhotoData(v), false, String(v).slice(0, 30));
});

test('the form’s photo: only a new picture or a real Remove is sent', () => {
  assert.equal(photoToSend({ kind: 'keep' }), undefined);
  assert.equal(photoToSend({ kind: 'new', data: 'x' }), 'x');
  assert.equal(photoToSend(removedPhoto(true)), null);
  assert.equal(photoToSend(removedPhoto(false)), undefined, 'Remove with no stored photo goes back to keep');
});

test('keepNewest keeps the last ten', () => {
  const m = new Map<string, number>();
  for (let i = 0; i < 12; i++) keepNewest(m, `k${i}`, i);
  keepNewest(m, 'k2', 2);
  keepNewest(m, 'k12', 12);
  assert.equal(m.size, 10);
  assert.deepEqual([...m.keys()].slice(0, 2), ['k4', 'k5']);
  assert.ok(m.has('k2'));
});

test('mock and calls: save, read, replace, remove; the limits and words; archive deletes; the snapshot never holds the picture', async () => {
  const mock = choresMock('people', new Date('2026-01-05T12:00:00Z'), 'Etc/GMT', {}, {}, () => ({ id: 'u', name: 'Admin', is_admin: true }));
  mock.assign([]);
  const h = { callWS: (m: Record<string, unknown>) => mock.callWS(m) } as unknown as Hass;
  const id = mock.peek().chores.find((c) => c.name === 'Toilet')!.id;
  const version = () => mock.peek().chores.find((c) => c.id === id)!.photo;
  assert.equal((await getPhoto(h, id)).data, SAMPLE_PHOTO);
  const before = version();
  await savePhoto(h, id, jpeg(PHOTO_LIMIT - 1));
  assert.notEqual(version(), before);
  assert.ok(!JSON.stringify(mock.peek()).includes('/9j/'));
  for (const bad of [jpeg(PHOTO_LIMIT + 2), 'not base64!', Buffer.from('<svg/>').toString('base64'), Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')]) {
    await assert.rejects(savePhoto(h, id, bad), /That photo can't be used\. Pick another\./);
  }
  await savePhoto(h, id, null);
  assert.equal(version(), null);
  await assert.rejects(getPhoto(h, id), /no longer in the list/);
  await assert.rejects(savePhoto(h, 'chore_none', SAMPLE_PHOTO), /no longer in the list/);
  await savePhoto(h, id, SAMPLE_PHOTO);
  await mock.callWS({ type: 'house_chores/chore/archive', chore_id: id });
  await assert.rejects(getPhoto(h, id), /no longer in the list/);
  const old = choresMock('v35', new Date('2026-01-05T12:00:00Z'), 'Etc/GMT', {}, {}, () => undefined);
  await assert.rejects(old.callWS({ type: 'house_chores/photo', chore_id: id }), /Unknown command/);
});
