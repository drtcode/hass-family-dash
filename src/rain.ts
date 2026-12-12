// Rain amounts as drops (0–5). Bands in mm: hourly rates follow the usual light/moderate/heavy
// rain-rate classes; daily totals use 50 mm/day as heavy.

export type RainPer = 'hour' | 'day';

const EDGES: Record<RainPer, number[]> = {
  hour: [0.5, 2.5, 7.6, 50], // 0 · <0.5 · 0.5–2.5 · 2.5–7.6 · 7.6–50 · ≥50 mm/h
  day: [1, 10, 25, 50], //       0 · <1 · 1–10 · 10–25 · 25–50 · ≥50 mm/day
};
const WORDS = ['No rain', 'A little rain', 'Light rain', 'Moderate rain', 'Heavy rain', 'Very heavy rain'];

/** An amount in the weather entity's precipitation_unit, in mm. Unknown units are taken as mm. */
export function toMm(amount: unknown, unit: unknown): number {
  const n = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(n) || n < 0) return 0;
  return /^in/i.test(String(unit ?? '')) ? n * 25.4 : n;
}

/** 0 for none (or nonsense), else 1–5. */
export function rainDrops(mm: number, per: RainPer): number {
  if (!Number.isFinite(mm) || mm <= 0) return 0;
  return 1 + EDGES[per].filter((e) => mm >= e).length;
}

export interface RainVM { drops: number; label: string }

/**
 * Drops and a spoken label ("Light rain, 1.2 mm"), in the entity's own unit.
 * null when the forecast gives no amount (show the % instead, if there is one).
 */
export function rain(amount: number | undefined | null, unit: string | undefined, per: RainPer): RainVM | null {
  if (amount == null || !Number.isFinite(Number(amount))) return null;
  const u = unit || 'mm';
  const drops = rainDrops(toMm(amount, u), per);
  const shown = Number(amount).toFixed(/^in/i.test(u) ? 2 : 1).replace(/\.?0+$/, '') || '0';
  return { drops, label: drops ? `${WORDS[drops]}, ${shown} ${u}` : WORDS[0] };
}
