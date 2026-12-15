import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aic, auto, cmaSearchUrl, parseCma, aicImageUrl, aicSearchUrl, choose, parseAic, parseMetObject, pickIndex, readPick, slotOf, type Provider } from '../src/art.ts';
import { ART_DEFAULTS } from '../src/settings.ts';

test('slots: hourly, every N hours, daily and weekly in the house time zone', () => {
  const a = new Date('2026-12-13T09:59:00Z'), b = new Date('2026-12-13T10:00:00Z');
  assert.notEqual(slotOf(a, 'hourly', 'Etc/GMT'), slotOf(b, 'hourly', 'Etc/GMT'));
  assert.equal(slotOf(new Date('2026-12-13T07:00:00Z'), 6, 'Etc/GMT'), slotOf(new Date('2026-12-13T11:59:00Z'), 6, 'Etc/GMT'));
  // 23:30 UTC on the 13th is already the 14th in Tokyo, still the 13th in Vancouver
  const late = new Date('2026-12-13T23:30:00Z');
  assert.equal(slotOf(late, 'daily', 'Asia/Tokyo'), 'd2026-12-14');
  assert.equal(slotOf(late, 'daily', 'America/Vancouver'), 'd2026-12-13');
  // Sunday and the Monday after are different weeks; Monday to Sunday the same
  assert.notEqual(slotOf(new Date('2026-12-13T12:00:00Z'), 'weekly', 'Etc/GMT'), slotOf(new Date('2026-12-14T12:00:00Z'), 'weekly', 'Etc/GMT'));
  assert.equal(slotOf(new Date('2026-12-14T00:10:00Z'), 'weekly', 'Etc/GMT'), slotOf(new Date('2026-12-20T23:50:00Z'), 'weekly', 'Etc/GMT'));
});

test('pick: the same slot and style agree everywhere', () => {
  assert.equal(pickIndex('d2026-12-13', 'landscape', 50), pickIndex('d2026-12-13', 'landscape', 50));
  const picks = new Set(Array.from({ length: 20 }, (_, i) => pickIndex(`d${i}`, 'landscape', 50)));
  assert.ok(picks.size > 5, 'varies by day');
});

test('AIC URLs: public domain search and the IIIF size AIC asks for', () => {
  const u = new URL(aicSearchUrl({ q: 'japanese print', cmaType: 'Painting' }));
  assert.equal(u.origin + u.pathname, 'https://api.artic.edu/api/v1/artworks/search');
  assert.equal(u.searchParams.get('q'), 'japanese print');
  assert.equal(u.searchParams.get('query[term][is_public_domain]'), 'true');
  assert.equal(aicImageUrl('abc-123'), 'https://www.artic.edu/iiif/2/abc-123/full/1686,/0/default.jpg');
});

test('AIC parse: needs an image; bad responses give nothing', () => {
  const list = parseAic({ data: [{ id: 1, title: 'Water Lilies', artist_display: 'Claude Monet\nFrench, 1840–1926', image_id: 'x1' }, { id: 2, title: 'No image', image_id: null }] });
  assert.equal(list.length, 1);
  assert.equal(list[0].artist, 'Claude Monet');
  for (const bad of [null, {}, { data: 'x' }, 'oops']) assert.deepEqual(parseAic(bad), []);
});

test('Met parse: public domain with an https image only', () => {
  assert.equal(parseMetObject({ objectID: 5, isPublicDomain: false, primaryImage: 'https://x/y.jpg' }), null);
  assert.equal(parseMetObject({ objectID: 5, isPublicDomain: true, primaryImage: 'http://x/y.jpg' }), null);
  assert.equal(parseMetObject({ objectID: 5, isPublicDomain: true, primaryImage: 'https://x/y.jpg', primaryImageSmall: 'https://x/s.jpg', title: 'T' })?.url, 'https://x/s.jpg');
});

const fake = (ids: string[], broken: string[] = []): Provider => ({
  async list() { return ids; },
  async get(id) { return { id, url: `https://img/${id}${broken.includes(id) ? '?403' : ''}`, title: id, artist: '', credit: '' }; },
});

test('choose: an image that fails (403/404) is skipped, no retry loop', async () => {
  const ids = ['a', 'b', 'c', 'd'];
  const loads = async (url: string) => !url.endsWith('?403');
  const first = await choose(fake(ids), ART_DEFAULTS, 's1', loads);
  const start = ids[pickIndex('s1', ART_DEFAULTS.style, ids.length)];
  assert.equal(first?.art.id, start);
  const skipped = await choose(fake(ids, [start]), ART_DEFAULTS, 's1', loads);
  assert.ok(skipped && skipped.art.id !== start);
  let tried = 0;
  const none = await choose(fake(ids, ids), ART_DEFAULTS, 's1', async (u) => { tried++; return loads(u); }, 3);
  assert.equal(none, null);
  assert.equal(tried, 3, 'stops after the tries');
});

test('choose: a provider that fails gives null (the caller keeps the last painting)', async () => {
  const broken: Provider = { async list() { throw new Error('offline'); }, async get() { return null; } };
  assert.equal(await choose(broken, ART_DEFAULTS, 's', async () => true), null);
  const empty: Provider = { async list() { return []; }, async get() { return null; } };
  assert.equal(await choose(empty, ART_DEFAULTS, 's', async () => true), null);
});

test('aic provider: a plain GET (no custom header, so no CORS preflight)', async () => {
  const seen: Array<RequestInit | undefined> = [];
  const f = (async (_url: string, init?: RequestInit) => {
    seen.push(init);
    return new Response(JSON.stringify({ data: [{ id: 7, title: 'T', image_id: 'i7' }] }), { status: 200 });
  }) as typeof fetch;
  const p = aic(f);
  assert.deepEqual(await p.list('x'), ['aic:7']);
  assert.deepEqual(seen, [undefined]);
  assert.equal((await p.get('aic:7'))?.url, aicImageUrl('i7'));
});

test('choose says why it failed', async () => {
  const why: string[] = [];
  const blocked: Provider = { async list() { throw new TypeError('Failed to fetch'); }, async get() { return null; } };
  await choose(blocked, ART_DEFAULTS, 's', async () => true, 5, (w) => why.push(w));
  const empty: Provider = { async list() { return []; }, async get() { return null; } };
  await choose(empty, ART_DEFAULTS, 's', async () => true, 5, (w) => why.push(w));
  await choose(fake(['a']), ART_DEFAULTS, 's', async () => false, 5, (w) => why.push(w));
  assert.deepEqual(why, ['couldn’t reach the museum (blocked or offline)', "no paintings found for “Landscapes”", 'the paintings’ images wouldn’t load']);
});

test('stored pick: only https or data images', () => {
  assert.equal(readPick(JSON.stringify({ slot: 's', art: { id: '1', url: 'javascript:alert(1)' } })), null);
  assert.equal(readPick('not json'), null);
  assert.equal(readPick(JSON.stringify({ slot: 's', art: { id: '1', url: 'https://img/1', title: 'T' } }))?.art.title, 'T');
});

test('Cleveland: CC0 paintings with a print-size image; artist without dates', () => {
  const u = new URL(cmaSearchUrl({ q: 'landscape', cmaType: 'Painting' }));
  assert.equal(u.searchParams.get('cc0'), '1');
  assert.equal(u.searchParams.get('type'), 'Painting');
  assert.equal(new URL(cmaSearchUrl({ q: 'japanese woodblock', cmaType: 'Print' })).searchParams.get('type'), 'Print');
  const list = parseCma({ data: [
    { id: 1, title: 'A', share_license_status: 'CC0', creators: [{ description: 'Jan Gossaert (Flemish, c. 1475/78–1532)' }], images: { web: { url: 'https://cdn/a_web.jpg' }, print: { url: 'https://cdn/a_print.jpg' } } },
    { id: 2, title: 'Copyrighted', share_license_status: 'Copyrighted', images: { web: { url: 'https://cdn/b.jpg' } } },
    { id: 3, title: 'No image' },
  ] });
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].id, list[0].url, list[0].artist], ['cma:1', 'https://cdn/a_print.jpg', 'Jan Gossaert']);
  assert.deepEqual(parseCma('nope'), []);
});

test('Auto: the first source that answers; ids remember their source', async () => {
  const mk = (k: string, ok: boolean | 'empty'): Provider => ({
    async list() { if (ok === false) throw new TypeError('Failed to fetch'); return ok === 'empty' ? [] : [`${k}:1`]; },
    async get(id) { return { id, url: `https://${k}/1`, title: k, artist: '', credit: k }; },
  });
  const a = auto({ cma: mk('cma', false), aic: mk('aic', 'empty'), met: mk('met', true) });
  assert.deepEqual(await a.list('x'), ['met:1']);
  assert.equal((await a.get('met:1'))?.credit, 'met');
  const b = auto({ cma: mk('cma', true), aic: mk('aic', true), met: mk('met', true) });
  assert.deepEqual(await b.list('x'), ['cma:1']);
  const none = auto({ cma: mk('cma', false), aic: mk('aic', false), met: mk('met', false) });
  await assert.rejects(none.list('x'));
});

test('Art styles: presets, per-museum words, Surprise, custom text, migration', async () => {
  const { normalizeStyle, queryFor, surprisePreset, styleLabel, STYLE_PRESETS, customStyle } = await import('../src/art-styles.ts');
  // migration from the old free text
  assert.equal(normalizeStyle('landscape'), 'landscapes');
  assert.equal(normalizeStyle('Still life'), 'still-life');
  assert.equal(normalizeStyle('portraits'), 'portraits');
  assert.equal(normalizeStyle('lighthouses'), 'custom:lighthouses');
  assert.equal(normalizeStyle('custom:  snowy owls '), 'custom:snowy owls');
  assert.equal(normalizeStyle('custom:<script>'), 'landscapes');
  assert.equal(normalizeStyle(42), 'landscapes');
  assert.equal(normalizeStyle('surprise'), 'surprise');
  // per-museum queries
  assert.deepEqual(queryFor('japanese-prints', 'cma'), { q: 'japanese woodblock', cmaType: 'Print' });
  assert.deepEqual(queryFor('japanese-prints', 'met'), { q: 'ukiyo-e', cmaType: 'Print' });
  assert.deepEqual(queryFor('seascapes', 'cma'), { q: 'sea', cmaType: 'Painting' });
  assert.deepEqual(queryFor('seascapes', 'aic'), { q: 'seascape', cmaType: 'Painting' });
  assert.deepEqual(queryFor(customStyle('owls'), 'cma'), { q: 'owls', cmaType: 'Painting' });
  // Surprise: deterministic per period, and it moves between periods
  const s1 = surprisePreset('d2026-12-13', pickIndex), s1b = surprisePreset('d2026-12-13', pickIndex);
  assert.equal(s1.id, s1b.id);
  const seen = new Set(Array.from({ length: 30 }, (_, i) => surprisePreset(`d${i}`, pickIndex).id));
  assert.ok(seen.size > 4, 'rotates');
  assert.deepEqual(queryFor('surprise', 'cma', s1), queryFor(s1.id, 'cma'));
  assert.equal(styleLabel('custom:owls'), 'owls');
  assert.equal(STYLE_PRESETS.length, 12);
});
