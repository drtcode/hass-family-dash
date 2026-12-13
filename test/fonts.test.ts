import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FONT_RANGES, FONTS, unicodeRange } from '../src/font-ranges.ts';
// @ts-ignore: no types
import fontverter from 'fontverter';

// The bundled fonts are Latin subsets made by scripts/fonts.mjs (npm run fonts).

/** Tables and mapped code points of an sfnt font (cmap formats 4 and 12). */
function inspect(sfnt: Buffer) {
  const n = sfnt.readUInt16BE(4);
  const tables: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const at = 12 + i * 16;
    tables[sfnt.toString('latin1', at, at + 4)] = sfnt.readUInt32BE(at + 8);
  }
  const cmap = tables.cmap, cps = new Set<number>();
  const subs = sfnt.readUInt16BE(cmap + 2);
  for (let i = 0; i < subs; i++) {
    const off = cmap + sfnt.readUInt32BE(cmap + 4 + i * 8 + 4);
    const fmt = sfnt.readUInt16BE(off);
    if (fmt === 4) {
      const segs = sfnt.readUInt16BE(off + 6) / 2;
      const ends = off + 14, starts = ends + segs * 2 + 2;
      for (let s = 0; s < segs; s++) {
        const a = sfnt.readUInt16BE(starts + s * 2), b = sfnt.readUInt16BE(ends + s * 2);
        if (a !== 0xffff) for (let c = a; c <= b; c++) cps.add(c);
      }
    } else if (fmt === 12) {
      const groups = sfnt.readUInt32BE(off + 12);
      for (let g = 0; g < groups; g++) {
        const at = off + 16 + g * 12;
        for (let c = sfnt.readUInt32BE(at); c <= sfnt.readUInt32BE(at + 4); c++) cps.add(c);
      }
    }
  }
  return { tables, cps };
}

for (const name of FONTS) {
  test(`${name}: Latin subset that keeps the weight axis`, async () => {
    const sub = inspect(await fontverter.convert(readFileSync(`src/assets/fonts/${name}.woff2`), 'sfnt'));
    const orig = inspect(await fontverter.convert(readFileSync(`fonts/${name}.woff2`), 'sfnt'));
    assert.ok('fvar' in sub.tables, 'variable font (fvar) kept');
    for (const ch of '0123456789°·×éßłő€–—…’“”•') assert.ok(sub.cps.has(ch.codePointAt(0)!), `has ${ch}`);
    const inRange = (c: number) => FONT_RANGES.some(([a, b]) => c >= a && c <= b);
    for (const c of sub.cps) assert.ok(inRange(c) || c < 0x20, `U+${c.toString(16)} outside the declared ranges`);
    // Everything the original had inside the ranges is still there.
    for (const c of orig.cps) if (inRange(c)) assert.ok(sub.cps.has(c), `lost U+${c.toString(16)}`);
  });
}

test('unicode-range matches the subset ranges', () => {
  assert.match(unicodeRange, /^U\+20-7E,U\+A0-FF,/);
  assert.equal(unicodeRange.split(',').length, FONT_RANGES.length);
  assert.ok(!unicodeRange.includes('U+400'), 'Cyrillic falls back to the system font');
});
