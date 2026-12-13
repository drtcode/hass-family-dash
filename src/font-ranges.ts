// The characters kept in the bundled fonts (scripts/fonts.mjs) and declared in
// their @font-face unicode-range (src/fonts.ts). Anything outside these uses the
// system font, character by character.
export const FONTS = ['switzer', 'general-sans'] as const;

export const FONT_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0020, 0x007e], // Basic Latin
  [0x00a0, 0x00ff], // Latin-1 (é, ß, °, ·, ×)
  [0x0100, 0x017f], // Latin Extended-A (ł, ő, č)
  [0x0180, 0x024f], // Latin Extended-B
  [0x02c6, 0x02dc], // spacing accents
  [0x2000, 0x206f], // General Punctuation (– — ’ “ ” • … ‹ ›)
  [0x20a0, 0x20cf], // currency (€)
  [0x2100, 0x2122], // letterlike (№, ™)
  [0x2190, 0x21ff], // arrows
  [0x2212, 0x2212], // minus
];

const hex = (n: number) => n.toString(16).toUpperCase();
export const unicodeRange = FONT_RANGES.map(([a, b]) => (a === b ? `U+${hex(a)}` : `U+${hex(a)}-${hex(b)}`)).join(',');
