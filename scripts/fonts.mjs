// Subsets the dashboard fonts by Unicode range: npm run fonts
// fonts/*.woff2 (the originals, never bundled) → src/assets/fonts/*.woff2 (imported by src/fonts.ts).
// The ranges are chosen by script, not by the strings in the code, so names and
// words from any Latin-script language still use the font. Other scripts (Greek,
// Cyrillic, CJK, emoji) fall back per character to the system font through the
// matching unicode-range in src/fonts.ts. The weight axis is kept.
// The output is committed, so a release build never depends on the subsetter.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import subsetFont from 'subset-font';
import { FONT_RANGES, FONTS } from '../src/font-ranges.ts';

let text = '';
for (const [a, b] of FONT_RANGES) for (let c = a; c <= b; c++) text += String.fromCodePoint(c);

mkdirSync('src/assets/fonts', { recursive: true });
for (const name of FONTS) {
  const src = readFileSync(`fonts/${name}.woff2`);
  const out = await subsetFont(src, text, { targetFormat: 'woff2' });
  writeFileSync(`src/assets/fonts/${name}.woff2`, out);
  console.log(`${name}: ${(src.length / 1024).toFixed(1)} KB → ${(out.length / 1024).toFixed(1)} KB`);
}
