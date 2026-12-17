import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../src/gestures.ts';
import { ArtHistory, choose, nextCandidate, type Art, type Candidates, type Provider } from '../src/art.ts';
import { ART_DEFAULTS } from '../src/settings.ts';

const art = (n: number): Art => ({ id: `x:${n}`, url: `https://img/${n}.jpg`, title: `T${n}`, artist: '', credit: 'M' });

test('classify: a tap is under 10 px both ways', () => {
  assert.equal(classify(0, 0, 50, 1280), 'tap');
  assert.equal(classify(9, -9, 2000, 1280), 'tap'); // a long still press is still a tap
  assert.equal(classify(10, 0, 50, 1280), null);
});

test('classify: a swipe is a quarter of the width (120 px or more), mostly sideways, quick', () => {
  assert.equal(classify(-320, 10, 300, 1280), 'left');
  assert.equal(classify(320, -10, 300, 1280), 'right');
  assert.equal(classify(-300, 0, 300, 1280), null); // short of a quarter
  assert.equal(classify(-120, 0, 300, 400), 'left'); // phone: the 120 px floor
  assert.equal(classify(-110, 0, 300, 400), null);
  assert.equal(classify(-400, 210, 300, 1280), null); // not twice as far sideways
  assert.equal(classify(-400, 0, 700, 1280), null); // too slow for sections
  assert.equal(classify(-400, 0, null, 1280), 'left'); // art: no time limit
});

test('history: back and forward; a new painting drops anything ahead', () => {
  const h = new ArtHistory(30);
  assert.equal(h.current, null);
  assert.equal(h.back(), null);
  h.push(art(1)); h.push(art(2)); h.push(art(3));
  assert.equal(h.back()?.id, 'x:2');
  assert.equal(h.back()?.id, 'x:1');
  assert.equal(h.back(), null);
  assert.equal(h.forward()?.id, 'x:2');
  h.push(art(9)); // the scheduled pick (or a new one) while back in history
  assert.deepEqual(h.items.map((a) => a.id), ['x:1', 'x:2', 'x:9']);
  assert.equal(h.forward(), null);
  h.push(art(9)); // the same one twice is one entry
  assert.equal(h.items.length, 3);
});

test('history: capped', () => {
  const h = new ArtHistory(30);
  for (let i = 0; i < 40; i++) h.push(art(i));
  assert.equal(h.items.length, 30);
  assert.equal(h.items[0].id, 'x:10');
  assert.equal(h.current?.id, 'x:39');
});

test('candidates: step from the pick without a new search, skipping images that fail', async () => {
  let lists = 0;
  const p: Provider = { async list() { lists++; return ['x:0', 'x:1', 'x:2', 'x:3']; }, async get(id) { return art(Number(id.slice(2))); } };
  let kept: Candidates | undefined;
  const loads = async (url: string) => !url.includes('/2.');
  const got = await choose(p, ART_DEFAULTS, 'd2026-12-17|cma|landscapes', loads, 5, () => {}, (c) => { kept = c; });
  assert.ok(got && kept);
  assert.equal(kept!.ids[kept!.pos], got!.art.id);
  const seen = [got!.art.id];
  for (let i = 0; i < 2; i++) { const a = await nextCandidate(p, kept!, loads); assert.ok(a); seen.push(a!.id); }
  assert.equal(lists, 1);
  assert.ok(!seen.includes('x:2'), seen.join());
  assert.equal(new Set(seen).size, 3);
});

test('candidates: nothing else loads gives null', async () => {
  const p: Provider = { async list() { return ['x:0', 'x:1']; }, async get(id) { return art(Number(id.slice(2))); } };
  const c: Candidates = { ids: ['x:0', 'x:1'], pos: 0 };
  assert.equal(await nextCandidate(p, c, async () => false), null);
  assert.equal(await nextCandidate(p, { ids: ['x:0'], pos: 0 }, async () => true), null);
});
