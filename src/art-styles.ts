// Art mode styles: named presets with a search per museum, "Surprise me", or the family's own words.
// Stored as a preset id, 'surprise', or 'custom:<text>'. Pure; shared by settings.ts and art.ts.

export type CmaType = 'Painting' | 'Print' | 'Drawing';

/** What gets sent to a museum for one period. */
export interface ArtQuery { q: string; cmaType: CmaType }

export interface StylePreset {
  id: string; label: string;
  /** Default search words; a museum's own words win where given. */
  q: string; cma?: string; cmaType?: CmaType; aic?: string; met?: string;
}

// Each needs ≥ 30 public-domain images on at least one Auto source (scripts/art-presets.mjs checks).
// Post-Impressionism (28) and Abstract (22) fell short on Cleveland and were dropped.
export const STYLE_PRESETS: StylePreset[] = [
  { id: 'landscapes', label: 'Landscapes', q: 'landscape' },
  { id: 'seascapes', label: 'Seascapes', q: 'seascape', cma: 'sea' },
  { id: 'impressionism', label: 'Impressionism', q: 'impressionism' },
  { id: 'still-life', label: 'Still life', q: 'still life' },
  { id: 'flowers', label: 'Flowers', q: 'flowers' },
  { id: 'japanese-prints', label: 'Japanese woodblock prints', q: 'japanese woodblock', cmaType: 'Print', met: 'ukiyo-e' },
  { id: 'portraits', label: 'Portraits', q: 'portrait' },
  { id: 'animals', label: 'Animals', q: 'animals' },
  { id: 'cityscapes', label: 'Cityscapes', q: 'cityscape', cma: 'city' },
  { id: 'winter', label: 'Winter scenes', q: 'winter' },
  { id: 'dutch', label: 'Dutch Golden Age', q: 'dutch' },
  { id: 'botanical', label: 'Botanical illustrations', q: 'botanical', cmaType: 'Print' },
];

export const DEFAULT_STYLE = 'landscapes';
export const SURPRISE = 'surprise';
const CUSTOM = 'custom:';
const TEXT = /^[\p{L}\p{N} '-]{1,40}$/u;

export const presetOf = (style: string) => STYLE_PRESETS.find((p) => p.id === style);
export const isCustom = (style: string) => style.startsWith(CUSTOM);
export const customText = (style: string) => (isCustom(style) ? style.slice(CUSTOM.length) : '');
export const customStyle = (text: string) => `${CUSTOM}${text.trim()}`;

/**
 * Any stored or YAML value → a valid style. Old free text (before presets) becomes the preset it names
 * ("landscape" → Landscapes), else custom text; junk becomes the default.
 */
export function normalizeStyle(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_STYLE;
  const s = raw.trim();
  if (s === SURPRISE || presetOf(s)) return s;
  if (isCustom(s)) { const t = customText(s).trim(); return TEXT.test(t) ? customStyle(t) : DEFAULT_STYLE; }
  if (!TEXT.test(s)) return DEFAULT_STYLE;
  const low = s.toLowerCase();
  const p = STYLE_PRESETS.find((x) => x.label.toLowerCase() === low || x.q === low || x.id === low || `${x.q}s` === low);
  return p ? p.id : customStyle(s);
}

/** A readable name for a style ("Surprise me: Flowers" once resolved). */
export function styleLabel(style: string): string {
  if (style === SURPRISE) return 'Surprise me';
  return presetOf(style)?.label ?? (customText(style) || style);
}

/** For Surprise me: which preset this period shows (same on every screen). */
export function surprisePreset(slot: string, pick: (slot: string, key: string, n: number) => number): StylePreset {
  return STYLE_PRESETS[pick(slot, SURPRISE, STYLE_PRESETS.length)];
}

/** The search for one museum. */
export function queryFor(style: string, source: 'cma' | 'aic' | 'met', surprise?: StylePreset): ArtQuery {
  const p = style === SURPRISE ? surprise ?? STYLE_PRESETS[0] : presetOf(style);
  if (!p) return { q: customText(style) || style, cmaType: 'Painting' };
  return { q: p[source] ?? p.q, cmaType: p.cmaType ?? 'Painting' };
}
