// CSV import and the template (src/chores-csv.ts, v0.36.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSV_TEMPLATE_NAME, csvTemplate, decodeText, parseChoresCsv, readChoresFile, type CsvPlace } from '../src/chores-csv.ts';
import { planImport, previewText } from '../src/chores.ts';
import type { ChoresSnapshot } from '../src/chores-types.ts';

const TODAY = '2026-01-05';
const PLACES: CsvPlace[] = [
  { value: 'house', name: 'Whole house' }, { value: 'floor:base', name: 'Basement' }, { value: 'area:den', name: 'Den' }, { value: 'area:base_room', name: 'Basement' },
  { value: 'floor:up', name: 'Top floor' }, { value: 'area:bath', name: 'Bathroom' }, { value: 'area:bath2', name: 'bathroom ' }, { value: 'floor:attic', name: 'Attic' },
];
const HEAD = 'Chore,Description,Category,Where,Who,Every (days),Show early (days),Snooze (days),Fixed schedule (yes or no),First due (YYYY-MM-DD)';
const parsed = (text: string) => { const r = parseChoresCsv(text, TODAY, PLACES); assert.ok('file' in r, JSON.stringify(r)); return r.file; };
const error = (text: string) => { const r = parseChoresCsv(text, TODAY, PLACES); return 'error' in r ? r.error : ''; };
/** One data row under the full header: name, description, category, where, who, every, early, snooze, fixed, first due. */
const one = (o: Partial<Record<'name' | 'desc' | 'cat' | 'where' | 'who' | 'every' | 'early' | 'snooze' | 'fixed' | 'due', string>> = {}) => {
  const c = { name: 'Wipe', desc: '', cat: 'Cleaning', where: '', who: '', every: '7', early: '', snooze: '', fixed: '', due: '', ...o };
  return parsed(`${HEAD}\n${[c.name, c.desc, c.cat, c.where, c.who, c.every, c.early, c.snooze, c.fixed, c.due].join(',')}`);
};
const row = (o: Parameters<typeof one>[0] = {}) => { const f = one(o); assert.deepEqual(f.bad, []); return f.rows[0]; };
const bad = (o: Parameters<typeof one>[0]) => { const f = one(o); assert.equal(f.rows.length, 0, JSON.stringify(o)); return f.bad[0]; };

test('a row with only the three needed cells: the whole house, anyone, no early or snooze, not fixed, no first due', () => {
  assert.deepEqual(row(), { name: 'Wipe', description: '', category: 'Cleaning', where_kind: 'house', where_id: null, where_name: 'Whole house',
    reset_days: 7, show_before_days: 0, snooze_days: 0, fixed_schedule: false, next_due: null });
});

test('Category: needed, at most 40 characters; a new name is made with the icon Other', () => {
  assert.equal(bad({ cat: '' }), 'Row 2: needs a category.');
  assert.match(bad({ cat: 'c'.repeat(41) }), /category is too long/);
  const snap = { today: TODAY, categories: [], chores: [], open: [], settings: { summary_enabled: false, summary_time: '08:00', summary_targets: [] }, rev: 1, streaks: {} } as ChoresSnapshot;
  assert.deepEqual(planImport(one({ cat: 'Sample pets' }), snap, PLACES).make, [{ name: 'Sample pets', icon: 'other' }]);
});

test('Where: empty or Whole house, a room, a floor; a room wins over a floor; "(whole floor)"; two rooms or none need a place', () => {
  const where = (w: string) => { const r = row({ where: w }); return `${r.where_kind}:${r.where_id ?? ''}`; };
  assert.equal(where(''), 'house:');
  assert.equal(where('whole HOUSE'), 'house:');
  assert.equal(where('den'), 'area:den');
  assert.equal(where('Basement'), 'area:base_room');
  assert.equal(where('Basement (whole floor)'), 'floor:base');
  assert.equal(where('Attic'), 'floor:attic');
  assert.equal(where('Bathroom'), 'area:', 'two rooms by that name');
  assert.equal(where('Garage'), 'area:');
});

test('Who: a name is kept; empty and "Anyone" are anyone', () => {
  assert.equal(row({ who: 'Kai' }).who, 'Kai');
  assert.equal('who' in row({ who: 'anyone' }), false);
  assert.equal('who' in row({ who: '' }), false);
});

test('Every, Show early, Snooze: whole numbers within today\u2019s limits', () => {
  assert.deepEqual([row({ every: '30', early: '3', snooze: '2' })].map((r) => [r.reset_days, r.show_before_days, r.snooze_days]), [[30, 3, 2]]);
  assert.match(bad({ every: '' }), /^Row 2: Every/);
  assert.match(bad({ every: '1.5' }), /Every/);
  assert.match(bad({ every: '0' }), /Every/);
  assert.match(bad({ early: '7' }), /Show early/);
  assert.match(bad({ early: 'a' }), /Show early/);
  assert.match(bad({ snooze: '366' }), /Snooze/);
  assert.match(bad({ name: '' }), /name/);
  assert.match(bad({ name: 'x'.repeat(101) }), /name is too long/);
  assert.match(bad({ desc: 'd'.repeat(501) }), /description is too long/);
});

test('Fixed schedule: yes, y, true, x, 1 or no, n, false, 0; anything else can\u2019t be read', () => {
  for (const v of ['yes', 'Y', 'TRUE', 'x', '1']) assert.equal(row({ fixed: v }).fixed_schedule, true, v);
  for (const v of ['no', 'n', 'False', '0', '']) assert.equal(row({ fixed: v }).fixed_schedule, false, v);
  assert.equal(bad({ fixed: 'maybe' }), 'Row 2: Fixed schedule: write yes or no.');
});

test('First due: ISO, or day first with dots; two-digit years, odd text and days that don\u2019t exist are refused; 10 years at most', () => {
  assert.equal(row({ due: '2026-10-02' }).next_due, '2026-10-02');
  assert.equal(row({ due: '2.10.2026' }).next_due, '2026-10-02');
  for (const v of ['2.10.26', '10/2/26', 'soon', '2026-02-30', '31.2.2026']) assert.equal(bad({ due: v }), 'Row 2: write First due like 2026-10-02.', v);
  assert.match(bad({ due: '2050-01-01' }), /within 10 years/);
});

test('slash dates: a number over 12 shows the order for the whole file; none, or two that disagree, and they are refused', () => {
  const file = (...dates: string[]) => parsed(`Chore,Category,Every,First due\n${dates.map((d, i) => `C${i},Yard,7,${d}`).join('\n')}`);
  assert.deepEqual(file('13/2/2026', '3/4/2026').rows.map((r) => r.next_due), ['2026-02-13', '2026-04-03']);
  assert.deepEqual(file('2/13/2026', '3/4/2026').rows.map((r) => r.next_due), ['2026-02-13', '2026-03-04']);
  const none = file('3/4/2026', '5/6/2026');
  assert.deepEqual(none.bad, ['Row 2: write First due like 2026-10-02.', 'Row 3: write First due like 2026-10-02.']);
  const mixed = file('13/2/2026', '2/13/2026');
  assert.equal(mixed.rows.length, 0);
});

test('separators, quotes, line breaks inside quotes, CRLF and LF, empty rows, columns in any order and unknown ones', () => {
  for (const sep of [',', ';', '\t']) {
    const f = parsed(['every', 'CATEGORY', 'Note', 'chore'].join(sep) + '\r\n' + ['7', 'Yard', 'ignored', 'Rake'].join(sep) + '\r\n');
    assert.deepEqual(f.rows.map((r) => [r.name, r.category, r.reset_days]), [['Rake', 'Yard', 7]], sep);
  }
  const f = parsed('Chore,Description,Category,Every\n"Sweep, mop","Say ""hi""\nthen go",Yard,7\n\n,,,\nBad,,Yard,x\n');
  assert.equal(f.rows[0].name, 'Sweep, mop');
  assert.equal(f.rows[0].description, 'Say "hi"\nthen go');
  assert.match(f.bad[0], /^Row 5: Every/, 'the spreadsheet\u2019s row number');
  assert.equal(parsed('Chore;Category;Every;Where\nA;Yard;7;"Den"').rows[0].where_id, 'den');
  assert.equal(parsed('Chore,Category,Every\n<b>x</b>,Yard,7').rows[0].name, '<b>x</b>', 'markup stays text');
});

test('bytes: a BOM, UTF-16, and Windows-1252 letters', () => {
  const text = 'Chore,Category,Every\nFenêtre €,Yard,7';
  const utf8 = new TextEncoder().encode(`\uFEFF${text}`);
  const le = new Uint8Array([0xff, 0xfe, ...[...text].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
  const cp = new Uint8Array([...text].map((c) => (c === '€' ? 0x80 : c.charCodeAt(0))));
  for (const b of [utf8, le, cp]) {
    const r = readChoresFile(b, TODAY, PLACES);
    assert.ok('file' in r);
    assert.equal(r.file.rows[0].name, 'Fenêtre €');
  }
  assert.equal(decodeText(new Uint8Array([0xfe, 0xff, 0, 65])), 'A');
});

test('the text decides: JSON after a BOM and spaces, else CSV', () => {
  const json = JSON.stringify({ format: 'house-chores', version: 1, chores: [] });
  const r = readChoresFile(new TextEncoder().encode(`\uFEFF  \n${json}`), TODAY, PLACES);
  assert.deepEqual(r, { file: { categories: [], rows: [], bad: [] } });
  const e = readChoresFile(new TextEncoder().encode('{ not json'), TODAY, PLACES);
  assert.match('error' in e ? e.error : '', /not a chores file/);
});

test('each kind has its own size limit: a CSV 200 KB, a JSON file (it may carry photos) more', () => {
  const read = (bytes: Uint8Array) => { const r = readChoresFile(bytes, TODAY, PLACES); return 'error' in r ? r.error : ''; };
  const enc = (s: string) => new TextEncoder().encode(s);
  assert.match(read(enc(`Chore,Category,Every\n${'x'.repeat(201 * 1024)}`)), /too big: 200 KB/);
  assert.match(read(enc(' '.repeat(201 * 1024))), /too big: 200 KB/);
  const json = (pad: string) => `{"format":"house-chores","version":1,"chores":[],"pad":"${pad}${'x'.repeat(201 * 1024)}"}`;
  assert.equal(read(enc(json(''))), '');
  assert.equal(read(enc(`\uFEFF\n  ${json('')}`)), '', 'with a BOM');
  // a two-byte character cut at byte 64 (BOM included): the sniff still sees JSON
  const head = json('').indexOf('"pad":"') + '"pad":"'.length;
  const cut = enc(`\uFEFF${json(`${'a'.repeat(64 - 3 - head - 1)}é`)}`);
  assert.equal(cut[63], 0xc3, 'the character straddles the 64th byte');
  assert.equal(read(cut), '');
  const le = json('');
  assert.equal(read(new Uint8Array([0xff, 0xfe, ...[...le].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])])), '', 'UTF-16');
});

test('what is not a chores CSV: missing columns, no known column, a spreadsheet, too big, too many rows', () => {
  assert.equal(error('Chore,Category\nA,B'), 'The CSV needs these columns: Chore, Category, Every.');
  for (const t of ['', 'not json at all', 'a,b,c\n1,2,3']) assert.match(error(t), /not a chores file/, t);
  assert.equal(error('PK\u0003\u0004junk'), 'That is a spreadsheet. Save it as CSV first.');
  assert.match(error(' '.repeat(200 * 1024 + 1)), /too big/);
  const many = (n: number) => `Chore,Category,Every\n${Array.from({ length: n }, (_, i) => `C${i},Yard,7`).join('\n')}`;
  assert.match(error(many(501)), /too big/);
  assert.equal(parsed(many(500)).rows.length, 500);
});

test('a header full of brackets that never close is turned down at once, not after many seconds', () => {
  const t0 = performance.now();
  assert.match(error('('.repeat(199 * 1024)), /not a chores file/);
  assert.ok(performance.now() - t0 < 2000, `took ${Math.round(performance.now() - t0)} ms`);
});

test('a Where cell with a long run of spaces before "(whole floor)" is read at once', () => {
  const t0 = performance.now();
  const f = parsed(`Chore,Category,Every,Where\nA,Yard,7,x${' '.repeat(199 * 1024)}y (whole floor)\nB,Yard,7,basement   (Whole floor)`);
  assert.ok(performance.now() - t0 < 2000, `took ${Math.round(performance.now() - t0)} ms`);
  assert.deepEqual(f.rows.map((r) => r.where_id), ['', 'base']);
});

test('the template: the header line only, with a BOM and CRLF; it parses to no rows, and with one row filled in to one', () => {
  assert.equal(CSV_TEMPLATE_NAME, 'house-chores-template.csv');
  assert.equal(csvTemplate(), `\uFEFF${HEAD}\r\n`);
  const empty = readChoresFile(new TextEncoder().encode(csvTemplate()), TODAY, PLACES);
  assert.deepEqual(empty, { file: { categories: [], rows: [], bad: [] } });
  const r = readChoresFile(new TextEncoder().encode(`${csvTemplate()}Rake,Front,Yard,Den,Kai,7,1,2,yes,2026-02-01\r\n`), TODAY, PLACES);
  assert.ok('file' in r);
  assert.deepEqual(r.file.rows[0], { name: 'Rake', description: 'Front', category: 'Yard', where_kind: 'area', where_id: 'den', where_name: 'Den', reset_days: 7, show_before_days: 1,
    snooze_days: 2, fixed_schedule: true, next_due: '2026-02-01', who: 'Kai' });
});

test('the preview: needs a place for an unknown room, and says who comes in for anyone', () => {
  const snap = { today: TODAY, categories: [{ id: 'c', name: 'Yard', icon: 'tree', sort: 0 }], chores: [], open: [], settings: { summary_enabled: false, summary_time: '08:00', summary_targets: [] }, rev: 1, streaks: {} } as ChoresSnapshot;
  const people = [{ key: 'name:kai', name: 'Kai', full: 'Kai Example', initial: 'K', color: '#000' }];
  const f = parsed('Chore,Category,Every,Who,Where\nA,Yard,7,kai example,\nB,Yard,7,Zed,\nC,Yard,7,Zed,Garage\nD,Yard,7,,');
  const p = planImport(f, snap, PLACES, people);
  assert.deepEqual(p.add.map((a) => a.input.person), ['name:kai', undefined, undefined]);
  assert.equal(p.noWho, 1, 'only rows that come in');
  assert.equal(previewText(p), '4 chores: 3 new, 0 already there, 1 need a place. 1 comes in for anyone (Who isn’t on the dashboard)');
  const { streaks: _s, ...old } = snap;
  const q = planImport(f, old, PLACES, people);
  assert.equal(q.noWho, 0);
  assert.ok(q.add.every((a) => !('person' in a.input)));
  assert.match(previewText(q), /\. Who is left out until Home Assistant restarts\.$/);
});
