import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomFill } from '../src/room-card.ts';

const dry = (ctls: number, media: number) => ({ ctls, media, wet: false });

test('tablet card: a wet room shows only the warning, everything else is "+N more"', () => {
  assert.deepEqual(roomFill({ ctls: 3, media: 2, wet: true }, 'tablet'), { ctls: 0, media: 0, more: 5 });
  assert.deepEqual(roomFill({ ctls: 0, media: 0, wet: true }, 'tablet'), { ctls: 0, media: 0, more: 0 });
});

test('tablet card: no controls shows up to two media lines', () => {
  assert.deepEqual(roomFill(dry(0, 3), 'tablet'), { ctls: 0, media: 2, more: 1 });
  assert.deepEqual(roomFill(dry(0, 1), 'tablet'), { ctls: 0, media: 1, more: 0 });
});

test('tablet card: one or two controls show all of them and one media line', () => {
  assert.deepEqual(roomFill(dry(2, 2), 'tablet'), { ctls: 2, media: 1, more: 1 });
  assert.deepEqual(roomFill(dry(1, 0), 'tablet'), { ctls: 1, media: 0, more: 0 });
});

test('tablet card: more than two controls show two, no media, the rest is "+N more"', () => {
  assert.deepEqual(roomFill(dry(3, 1), 'tablet'), { ctls: 2, media: 0, more: 2 });
  assert.deepEqual(roomFill(dry(7, 0), 'tablet'), { ctls: 2, media: 0, more: 5 });
});

test('phone card keeps the rule it had: four controls, media only when they fit', () => {
  assert.deepEqual(roomFill(dry(6, 1), 'phone'), { ctls: 4, media: 0, more: 3 });
  assert.deepEqual(roomFill(dry(4, 2), 'phone'), { ctls: 4, media: 1, more: 1 });
  assert.deepEqual(roomFill(dry(2, 3), 'phone'), { ctls: 2, media: 2, more: 1 });
  // A wet room keeps its controls on the phone, as today.
  assert.deepEqual(roomFill({ ctls: 3, media: 0, wet: true }, 'phone'), { ctls: 3, media: 0, more: 0 });
});

test('"+N more" is exactly what was cut', () => {
  for (const size of ['tablet', 'phone'] as const) {
    for (let c = 0; c < 8; c++) for (let m = 0; m < 4; m++) for (const wet of [false, true]) {
      const f = roomFill({ ctls: c, media: m, wet }, size);
      assert.equal(f.more, c + m - f.ctls - f.media);
      assert.ok(f.ctls <= c && f.media <= m && f.more >= 0);
    }
  }
});
