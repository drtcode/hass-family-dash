// Photos on chores (v0.36.0): the rules for the picture the dash sends, shows and (v0.40.0) exports. No Lit, no DOM (E2); screens/chores-photo.ts draws.
// Why: the integration stores one JPEG per chore and takes 400 KB at most, so the dash shrinks a picture before it sends it, and checks
// what comes back before it puts it into an <img>.

export const PHOTO_MAX_FILE = 25 * 1024 * 1024;
/** What the dash aims for, and the integration's own limit (both in decoded bytes). */
export const PHOTO_TARGET = 300 * 1024;
export const PHOTO_LIMIT = 400 * 1024;
/** Longest side and JPEG quality, tried in this order. */
export const PHOTO_STEPS: ReadonlyArray<{ max: number; quality: number }> = [
  { max: 1280, quality: 0.8 }, { max: 1280, quality: 0.6 }, { max: 1024, quality: 0.6 }, { max: 800, quality: 0.5 },
];
export const TOO_BIG = 'That picture is too big. Pick one under 25 MB.';
export const UNREADABLE = 'This device can’t read that picture. Try a JPEG or PNG.';
export const UNUSABLE = "That photo can't be used. Pick another.";

/** The picture's size with its longest side at most `max`. A small one stays as it is. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  if (w <= max && h <= max) return { w, h };
  const k = max / Math.max(w, h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** The decoded size of base64 text. */
export const base64Bytes = (s: string): number => Math.floor((s.length * 3) / 4) - (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0);

/** The steps until one is small enough; the last one still counts when the integration would take it. null: it can't be used. */
export function shrink(encode: (max: number, quality: number) => string): string | null {
  let out = '';
  for (const s of PHOTO_STEPS) {
    out = encode(s.max, s.quality);
    if (base64Bytes(out) <= PHOTO_TARGET) break;
  }
  return out && base64Bytes(out) <= PHOTO_LIMIT ? out : null;
}

/** Base64 text of a JPEG (it starts "/9j/"), no longer than the integration's limit. Nothing else goes into `src`. */
export const isPhotoData = (v: unknown): v is string =>
  typeof v === 'string' && v.length % 4 === 0 && v.length <= Math.ceil(PHOTO_LIMIT / 3) * 4 && /^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(v);

/** What the edit form holds for the photo. It starts as `keep`, and only Remove, Add photo and Change leave it. */
export type PhotoDraft = { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; data: string };
/** After Remove. With no stored photo there is nothing to remove, so the form is back where it started. */
export const removedPhoto = (stored: boolean): PhotoDraft => ({ kind: stored ? 'remove' : 'keep' });
/** What `photo/save` takes: the new picture, null to remove, undefined for no call at all (so a preview can never delete a photo). */
export const photoToSend = (d: PhotoDraft): string | null | undefined => (d.kind === 'new' ? d.data : d.kind === 'remove' ? null : undefined);

/** The most photo text one export carries, so that the file stays under the import's 40 MB (chores.ts IMPORT_MAX_JSON). */
export const EXPORT_PHOTOS_MAX = 38 * 1024 * 1024;
/**
 * The photos of an export, asked for one at a time. One that fails, isn't a picture or would take the text over `max` is counted as
 * missing and the rest go on. Once `stale()` is true nothing more is asked, and every photo not yet read is missing.
 */
export async function collectPhotos(ids: readonly string[], o: {
  get: (id: string) => Promise<unknown>; stale: () => boolean; max: number; step: (n: number, total: number) => void;
}): Promise<{ photos: Map<string, string>; missing: number }> {
  const photos = new Map<string, string>();
  let size = 0, missing = 0;
  for (let i = 0; i < ids.length; i++) {
    if (o.stale()) { missing += ids.length - i; break; }
    o.step(i + 1, ids.length);
    try {
      const data = await o.get(ids[i]);
      if (!isPhotoData(data) || size + data.length > o.max) { missing++; continue; }
      photos.set(ids[i], data);
      size += data.length;
    } catch { missing++; /* the export goes on without this one, and says how many it lacks */ }
  }
  return { photos, missing };
}

/** The pictures kept in memory: the newest `max`. */
export function keepNewest<V>(m: Map<string, V>, key: string, v: V, max = 10): void {
  m.delete(key);
  m.set(key, v);
  while (m.size > max) m.delete(m.keys().next().value!);
}
