// CSV import and the blank template (v0.36.0). No Lit, no DOM (E2).
// Why: a family writes its chore list in a spreadsheet. parseChoresCsv gives the same ParsedImport as chores.ts parseImport, so
// planImport stays the one place that decides what is new and who a chore is for, and every row passes the same rowError.

import { IMPORT_MAX_BYTES, IMPORT_MAX_CHORES, IMPORT_MAX_JSON, NOT_FILE, TOO_BIG_FILE, TOO_BIG_JSON, isDay, parseImport, rowError, type ExportChore, type ParsedImport } from './chores.ts';

export const CSV_TEMPLATE_NAME = 'house-chores-template.csv';
const HEADER = ['Chore', 'Description', 'Category', 'Where', 'Who', 'Every (days)', 'Show early (days)', 'Snooze (days)', 'Fixed schedule (yes or no)', 'First due (YYYY-MM-DD)'];
/** The header line only. The BOM and CRLF make Excel open it right. */
export const csvTemplate = (): string => `\uFEFF${HEADER.join(',')}\r\n`;

/** UTF-16 when it has that mark, else UTF-8, else Windows-1252 (Excel's plain "CSV"). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); /* not UTF-8: every byte reads in this one */ }
}

/** Records of cells: quoted cells, doubled quotes and line breaks inside quotes. */
function records(text: string, sep: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); out.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

/** The separator the header line uses most: comma, semicolon or tab. */
function separator(text: string): string {
  const line = text.replace(/^\s*[\r\n]/, '').split(/[\r\n]/, 1)[0].replace(/"[^"]*"/g, '');
  const n = (s: string) => line.split(s).length - 1;
  return [',', ';', '\t'].reduce((a, b) => (n(b) > n(a) ? b : a));
}

const column = (h: string) => h.replace(/\([^()]*\)/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
const KNOWN = HEADER.map(column);
const norm = (s: string) => s.trim().toLowerCase();

export interface CsvPlace { value: string; name: string }
type Where = Pick<ExportChore, 'where_kind' | 'where_id' | 'where_name'>;
/** No match, or two rooms of that name: planImport then counts it as "needs a place". */
const NOWHERE: Where = { where_kind: 'area', where_id: '', where_name: '' };

/** "Whole house" (or empty), else a room, else a floor, by the name the dash shows; "Basement (whole floor)" is the floor. */
function placeOf(cell: string, places: CsvPlace[]): Where {
  if (!cell.trim() || norm(cell) === 'whole house') return { where_kind: 'house', where_id: null, where_name: 'Whole house' };
  const floor = /\(whole floor\)$/i.test(cell.trim());
  const want = norm(floor ? cell.trim().replace(/\(whole floor\)$/i, '') : cell);
  const of = (kind: string) => places.filter((p) => p.value.startsWith(`${kind}:`) && norm(p.name) === want);
  const rooms = floor ? [] : of('area');
  if (rooms.length > 1) return NOWHERE;
  const hit = rooms.length ? rooms : of('floor');
  if (hit.length !== 1) return NOWHERE;
  return { where_kind: rooms.length ? 'area' : 'floor', where_id: hit[0].value.slice(hit[0].value.indexOf(':') + 1), where_name: hit[0].name };
}

const SLASH = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
type Order = 'dmy' | 'mdy' | null;
/** Excel rewrites dates with slashes, so the file as a whole says which comes first: a number over 12 shows it. */
function slashOrder(cells: string[]): Order {
  const m = cells.map((c) => SLASH.exec(c.trim())).filter((x) => !!x);
  const dmy = m.some((x) => Number(x[1]) > 12), mdy = m.some((x) => Number(x[2]) > 12);
  return dmy === mdy ? null : dmy ? 'dmy' : 'mdy';
}
/** 'YYYY-MM-DD', or null when it can't be read. rowError then checks that it is not too far away. */
function dayOf(cell: string, order: Order): string | null {
  const v = written(cell, order);
  return isDay(v) ? v : null; // 31 February is not a day
}
function written(cell: string, order: Order): string | null {
  const iso = (y: string, m: string, d: string) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(cell);
  if (m) return iso(m[1], m[2], m[3]);
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(cell);
  if (m) return iso(m[3], m[2], m[1]);
  m = SLASH.exec(cell);
  return m && order ? iso(m[3], order === 'dmy' ? m[2] : m[1], order === 'dmy' ? m[1] : m[2]) : null;
}

const whole = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN);
const BAD_DATE = 'write First due like 2026-10-02.';

/** The CSV's rows as an import file's. Columns are found by name, in any order; unknown ones are ignored. */
export function parseChoresCsv(text: string, today: string, places: CsvPlace[]): { error: string } | { file: ParsedImport } {
  if (text.length > IMPORT_MAX_BYTES) return { error: TOO_BIG_FILE };
  if (text.startsWith('PK')) return { error: 'That is a spreadsheet. Save it as CSV first.' };
  const all = records(text, separator(text));
  const blank = (r: string[]) => r.every((c) => !c.trim());
  const at = all.findIndex((r) => !blank(r));
  if (at < 0) return { error: NOT_FILE };
  const head = all[at].map(column);
  if (!head.some((h) => KNOWN.includes(h))) return { error: NOT_FILE };
  if (!['chore', 'category', 'every'].every((h) => head.includes(h))) return { error: 'The CSV needs these columns: Chore, Category, Every.' };
  const get = (r: string[], name: string) => (r[head.indexOf(name)] ?? '').trim();
  const data = all.map((r, i) => ({ r, n: i + 1 })).slice(at + 1).filter((x) => !blank(x.r)); // n: the spreadsheet's row number
  if (data.length > IMPORT_MAX_CHORES) return { error: TOO_BIG_FILE };
  const order = slashOrder(data.map((x) => get(x.r, 'first due')));
  const rows: ExportChore[] = [], bad: string[] = [];
  for (const { r, n } of data) {
    const fixed = norm(get(r, 'fixed schedule')), date = get(r, 'first due'), who = get(r, 'who');
    const yes = ['yes', 'y', 'true', 'x', '1'].includes(fixed), no = ['', 'no', 'n', 'false', '0'].includes(fixed);
    const day = date ? dayOf(date, order) : null;
    const x: ExportChore = {
      name: get(r, 'chore'), description: get(r, 'description'), category: get(r, 'category'), ...placeOf(get(r, 'where'), places),
      reset_days: whole(get(r, 'every')), show_before_days: whole(get(r, 'show early') || '0'), snooze_days: whole(get(r, 'snooze') || '0'),
      fixed_schedule: yes, next_due: day, ...(who && norm(who) !== 'anyone' ? { who } : {}),
    };
    const err = !yes && !no ? 'Fixed schedule: write yes or no.' : date && !day ? BAD_DATE : rowError(x, today);
    if (err) bad.push(`Row ${n}: ${err}`);
    else rows.push(x);
  }
  return { file: { categories: [], rows, bad } };
}

/**
 * JSON, told from the first 64 bytes: a `{` after the BOM and spaces. Not decodeText: a character cut at byte 64 would make it read them
 * as Windows-1252, BOM and all.
 */
function looksJson(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, 64);
  const enc = head[0] === 0xff && head[1] === 0xfe ? 'utf-16le' : head[0] === 0xfe && head[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(head).replace(/^\uFEFF/, '').trimStart().startsWith('{');
}

/** An import file's bytes, JSON or CSV: the text decides, not the name. Each kind has its own size limit (JSON may carry photos). */
export function readChoresFile(bytes: Uint8Array, today: string, places: CsvPlace[]): { error: string } | { file: ParsedImport } {
  const json = looksJson(bytes);
  if (bytes.length > (json ? IMPORT_MAX_JSON : IMPORT_MAX_BYTES)) return { error: json ? TOO_BIG_JSON : TOO_BIG_FILE };
  const text = decodeText(bytes).replace(/^\uFEFF/, ''), trimmed = text.trim();
  return trimmed.startsWith('{') ? parseImport(trimmed, today) : parseChoresCsv(text, today, places);
}
