// Photos on chores (v0.36.0): reading the file a grown-up picks, the form's Photo field, and the sheet "How <chore> should look".
// The rules are src/chore-photo.ts (pure); the calls are src/chores-api.ts. Pictures stay in this module's memory, by chore and version,
// so one already loaded also shows while Home Assistant can't be reached.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import { getPhoto } from '../chores-api';
import { isPhotoData, keepNewest, PHOTO_MAX_FILE, shrink, TOO_BIG, UNREADABLE, UNUSABLE, fitSize, type PhotoDraft } from '../chore-photo';

const held = new Map<string, string>(), asking = new Set<string>(), failed = new Set<string>();
const keyOf = (id: string, version: string) => `${id}:${version}`;

async function ask(host: FamilyDashPanel, id: string, version: string) {
  const k = keyOf(id, version);
  if (held.has(k) || asking.has(k)) return;
  asking.add(k);
  failed.delete(k);
  host.requestUpdate();
  try {
    const r = await getPhoto(host.hass!, id);
    if (!isPhotoData(r.data)) throw new Error('not a picture');
    keepNewest(held, k, r.data);
  } catch { failed.add(k); /* the preview says so and offers Try again */ } finally { asking.delete(k); host.requestUpdate(); }
}

const picture = (data: string, cls: string, alt: string) => html`<img class=${cls} alt=${alt} src=${`data:image/jpeg;base64,${data}`}>`;

/** A stored photo: the picture, else that it is loading, else that it couldn't load (with Try again). Asks for it when nothing has. */
function stored(host: FamilyDashPanel, id: string, version: string, cls: string, alt: string): TemplateResult {
  const k = keyOf(id, version), data = held.get(k);
  if (data) return picture(data, cls, alt);
  if (failed.has(k)) {
    return html`<div class="ch-nopic"><p role="status">Couldn’t load the photo.</p>
      <button type="button" class="ch-btn ch-n48" @click=${() => ask(host, id, version)}>Try again</button></div>`;
  }
  if (!asking.has(k)) window.setTimeout(() => ask(host, id, version)); // not while Lit is rendering
  return html`<p class="muted" role="status">Loading the photo…</p>`;
}

/** Opens the sheet. A photo that failed before is asked for again. */
export function openPhoto(host: FamilyDashPanel, e: Event, id: string) {
  const version = host.chores?.chores.find((c) => c.id === id)?.photo;
  if (version) failed.delete(keyOf(id, version));
  host.openSheet({ kind: 'photo', id, back: host.sheet ?? undefined }, e);
}

export function photoLabel(host: FamilyDashPanel, id: string): string {
  const c = host.chores?.chores.find((x) => x.id === id);
  return c ? `How ${c.name} should look` : 'Photo';
}

export function sheetPhoto(host: FamilyDashPanel, id: string): TemplateResult {
  const c = host.chores?.chores.find((x) => x.id === id);
  if (!c?.photo) return html`<p class="muted">${c ? 'This chore has no photo now.' : 'That chore is no longer in the list.'}</p>`;
  return html`<div class="ch-picsheet">${stored(host, c.id, c.photo, 'ch-pic', photoLabel(host, id))}
    ${c.description ? html`<p>${c.description}</p>` : nothing}</div>`;
}

/** Draws the file on a canvas (white behind, right way up) and sends back a small JPEG: no metadata survives, the place included. */
export async function readPhoto(file: File): Promise<{ data: string } | { error: string }> {
  if (file.size > PHOTO_MAX_FILE) return { error: TOO_BIG };
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url; // an <img> turns a photo the way its own data says
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return { error: UNREADABLE };
    const canvas = document.createElement('canvas');
    const data = shrink((max, quality) => {
      const size = fitSize(w, h, max);
      canvas.width = size.w;
      canvas.height = size.h;
      const g = canvas.getContext('2d')!;
      g.fillStyle = 'white';
      g.fillRect(0, 0, size.w, size.h);
      g.drawImage(img, 0, 0, size.w, size.h);
      return canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
    });
    return data && isPhotoData(data) ? { data } : { error: UNUSABLE };
  } catch { return { error: UNREADABLE }; } finally { URL.revokeObjectURL(url); }
}

/** The form's "Photo" field. `chore` is the stored one on an edit. Nothing is sent from here: Save does that. */
export function photoField(host: FamilyDashPanel, o: {
  draft: PhotoDraft; chore?: { id: string; photo?: string | null }; reading: boolean; disabled: boolean; pick: (f: File) => void; remove: () => void;
}): TemplateResult {
  const d = o.draft, version = o.chore?.photo;
  const has = d.kind === 'new' || (d.kind === 'keep' && !!version);
  const file = (label: string) => html`<label class="ch-btn ch-file ch-n48">${label}<input class="ch-vh" type="file" accept="image/jpeg,image/png,image/webp" aria-label=${label}
    ?disabled=${o.disabled} @change=${(e: Event) => { const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (f) o.pick(f); }}></label>`;
  return html`<div class="ch-photof" role="group" aria-label="Photo"><p class="ch-tl">Photo: how it should look (optional)</p>
    <div class="ch-prow">${d.kind === 'new' ? picture(d.data, 'ch-thumb', 'The new photo') : has ? stored(host, o.chore!.id, version!, 'ch-thumb', 'The photo now') : nothing}
      ${has ? html`${file('Change')}<button type="button" class="ch-btn ch-n48" ?disabled=${o.disabled} @click=${o.remove}>Remove</button>` : file('Add photo')}
      ${o.reading ? html`<span class="muted" role="status">Reading the picture…</span>` : nothing}</div></div>`;
}
