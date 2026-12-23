// The media screen: playing now, the TV and movie library with its A-Z strip, and a show's sheet, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import {
  mdiPause, mdiPlay, mdiPower, mdiSkipNext, mdiSkipPrevious, mdiSpeaker, mdiSpeakerMultiple, mdiPlus as mdiAdd, mdiTelevision,
  mdiVolumeHigh, mdiVolumeMinus, mdiVolumePlus, mdiLockOutline, mdiCheck, mdiClockOutline, mdiMagnify, mdiTelevisionOff,
  mdiRefresh, mdiClose, mdiDeleteOutline, mdiFindReplace,
} from '@mdi/js';
import { config } from '../config';
import { mediaKind, media, type MediaKind, type MediaVM } from '../model';
import { openSettings } from './settings';
import {
  isDown, namedTags, appOf, arrCanAdd, qualityOf, tiersFor, ARR, arrCall, arrMessage, arrSetup, arrTabs, chipOf, queueVMs, queueSummary, queueActive,
  records, seasonsVM, sortShows, airMeta, queueStates, queueWord, arrCanWatch, chunks, itemTags, movieMeta, ownerOf, arrCanDelete, AZ, bucket,
  filterShows, letters, addOff, staleWords, arrCanReplace, sameDownload, hiddenMatches, downloadsOf, type SortMode, type ArrTab, type Episode, type QueueVM, type ShowVM, type ArrApp,
} from '../arr';
import {
  arrCfgEff, arrDelete, arrMissing, arrRefresh, arrReplace, arrSearchAll, arrSearchShow, arrSetQuality, arrVMs, gate, openArrAdd, openShow,
  openMarked, previewBtn, qualSeg, searchFor, setLibView, whoAv,
} from './media-arr';
import { atTime, cutOff, icon, posterImg } from './shared';

/** Sources for a screen or speaker (transport and volume live on the Media cards). */
export function mediaControls(host: FamilyDashPanel, id: string, _name: string, _locked: boolean): TemplateResult {
  const cut = cutOff(host);
  const e = host.hass!.states[id];
  const list = (e?.attributes.source_list as string[] | undefined) ?? [];
  const m = media(host.hass!).find((x) => x.entity === id);
  const t = m && m.active ? transport(host, m) : nothing;
  if (!list.length) return html`${t}`;
  return html`${t}<h3 class="sh">Source</h3><div class="presets">${list.slice(0, 9).map((src) => html`<button class="tile ${e.attributes.source === src ? 'on' : ''}" ?disabled=${cut}
      @click=${() => host.call('media_player', 'select_source', id, { source: src })}>${src}</button>`)}</div>`;
}

export function transport(host: FamilyDashPanel, m: MediaVM): TemplateResult {
  const cut = cutOff(host);
  return html`<div class="mctl">
          ${m.can.prev ? html`<button aria-label="Previous" ?disabled=${cut} @click=${() => host.call('media_player', 'media_previous_track', m.entity)}>${icon(mdiSkipPrevious)}</button>` : nothing}
          ${m.can.playPause ? html`<button class="pp" aria-label=${m.playing ? 'Pause' : 'Play'} ?disabled=${cut} @click=${() => host.call('media_player', 'media_play_pause', m.entity)}>${icon(m.playing ? mdiPause : mdiPlay)}</button>` : nothing}
          ${m.can.next ? html`<button aria-label="Next" ?disabled=${cut} @click=${() => host.call('media_player', 'media_next_track', m.entity)}>${icon(mdiSkipNext)}</button>` : nothing}
          <span class="spacer"></span>
          ${m.can.volume ? html`<button aria-label=${`Quieter, ${m.volume}%`} ?disabled=${cut} @click=${() => vol(host, m, -1)}>${icon(mdiVolumeMinus)}</button>
            <span class="num vol">${icon(mdiVolumeHigh)}${m.volume}%</span>
            <button aria-label="Louder" ?disabled=${cut} @click=${() => vol(host, m, 1)}>${icon(mdiVolumePlus)}</button>` : nothing}
          ${m.can.off ? html`<button aria-label=${`Turn off ${m.name}`} ?disabled=${cut} @click=${() => host.call('media_player', 'turn_off', m.entity)}>${icon(mdiPower)}</button>` : nothing}
        </div>`;
}

export function vol(host: FamilyDashPanel, m: MediaVM, dir: 1 | -1) {
  const v = Math.min(1, Math.max(0, ((m.volume ?? 0) + dir * 5) / 100));
  host.call('media_player', 'volume_set', m.entity, { volume_level: Math.round(v * 100) / 100 });
}

export function renderLibrary(host: FamilyDashPanel, tab: ArrTab): TemplateResult {
  if (arrSetup(host.hass!)[tab === 'tv' ? 'sonarr' : 'radarr'] !== 'ready') {
    return html`<div class="card empty arrsetup"><b>Not set up</b><span>Add the ${tab === 'tv' ? 'Sonarr' : 'Radarr'} address in Settings → Movies &amp; TV.</span>
        <button class="sbtn" @click=${(e: Event) => openSettings(host, e)}>Open Settings</button></div>`;
  }
  const a = host.arr;
  const loaded = tab === 'tv' ? a.series : a.movies;
  const app = appOf(tab);
  const hl = host.arrHealth[app];
  const retry = html`<button class="sbtn arrretry" @click=${() => { host.arrLibAt = host.arrQAt = Date.now(); host.loadArr(true); }}>Try again</button>`;
  if (hl?.fails && !loaded) {
    return html`<div class="card empty arrdown arrerr" role="status">${icon(mdiTelevisionOff)}<b>${hl.msg}</b>
        <span>We’ll keep trying while Media is open.${isDown(hl) ? ` Since ${atTime(hl.since, host.hass!.config.time_zone)}.` : ''}</span>${retry}</div>`;
  }
  const cut = cutOff(host);
  const all = arrVMs(host, tab);
  const term = host.arrQ[tab];
  const lv = host.libView[tab];
  const mode = lv.sort;
  const list = filterShows(sortShows(all, lv.missOnly, mode, lv.watching), term);
  const strip = all.length >= 20;
  const q = queueVMs(a.sQueue ?? [], a.mQueue ?? []);
  const miss = arrMissing(host);
  const marked = host.arrMarked.tv.length + host.arrMarked.mv.length; // both apps together
  const seen = new Set<string>();
  // Missing only wins the words; else the Watching switch says which half is empty (v0.29)
  const half = lv.watching ? 'watched' : 'unwatched';
  // Find matches no title on this tab at all (Watching and Missing only set aside): Search for it opens Add where Add is offered (v0.30)
  const nowhere = !!term.trim() && !filterShows(all, term).length;
  const canSearch = nowhere && arrCanAdd(host.hass!, app);
  const more = list.length ? null : hiddenMatches(all, term, lv);
  const empty = term.trim()
    ? html`<div class="empty"><b>${nowhere ? `Nothing in ${tab === 'tv' ? 'TV' : 'Movies'} matches “${term.trim()}”` : lv.missOnly ? `Nothing missing matches “${term.trim()}”` : `Nothing ${half} matches “${term.trim()}”`}</b>
          ${more ? html`<span class="libmore num">${more.words}</span>` : nothing}
          <div class="libacts">
            ${canSearch ? html`<button class="libsearchfor" ?disabled=${addOff(hl, !cut)} @click=${(e: Event) => searchFor(host, tab, term, e)}>Search for it</button>` : nothing}
            <button class="libclear" @click=${() => libClear(host, tab)}>Clear</button>
          </div></div>`
    : html`<div class="empty"><b>${lv.missOnly ? 'Nothing missing' : !all.length ? 'Nothing here yet' : lv.watching ? 'Nothing watched' : 'Everything is watched'}</b><span>${lv.missOnly ? (lv.watching ? 'Everything is here.' : 'Everything not watched is here.') : ''}</span></div>`;
  // Try again only helps when the app alone is down.
  return html`${loaded ? staleRow(host, app, !cut && isDown(hl) ? retry : nothing) : nothing}
      <div class="lib ${strip ? 'az' : ''}">
        <div class="libbar">
          <div class="libfind">${icon(mdiMagnify)}
            <input class="libq" type="search" enterkeyhint="search" maxlength="100" placeholder=${tab === 'tv' ? 'Find in TV' : 'Find in Movies'}
              aria-label=${tab === 'tv' ? 'Find in TV' : 'Find in Movies'} .value=${term}
              @input=${(e: Event) => { host.arrQ = { ...host.arrQ, [tab]: (e.target as HTMLInputElement).value }; }}
              @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}>
            ${term ? html`<button class="libx" aria-label="Clear" @click=${() => libClear(host, tab)}>${icon(mdiClose)}</button>` : nothing}
          </div>
          <div class="seg libsort" role="group" aria-label="Order">
            ${([['todo', 'To do first'], ['az', 'A–Z']] as Array<[SortMode, string]>).map(([m, l]) => html`<button aria-pressed=${mode === m ? 'true' : 'false'}
              @click=${() => setLibView(host, tab, { sort: m })}>${l}</button>`)}
          </div>
          <button class="libtoggle watching" aria-pressed=${lv.watching ? 'true' : 'false'} @click=${() => setLibView(host, tab, { watching: !lv.watching })}>Watching</button>
          <button class="libtoggle missonly" aria-pressed=${lv.missOnly ? 'true' : 'false'} @click=${() => setLibView(host, tab, { missOnly: !lv.missOnly })}>Missing only</button>
        </div>
        <section class="posters" aria-label="Library">
          ${!loaded ? html`<p class="muted">Loading…</p>` : !list.length ? empty : nothing}
          ${list.map((vm) => {
          const c = chipOf(vm, host.arrAll === 'searching' || (host.arrShow?.key === `${vm.kind}${vm.id}` && host.arrShow.state === 'searching'));
          const b = bucket(vm.key);
          const first = mode === 'az' && !seen.has(b) && !!seen.add(b);
          return html`<button class="poster" data-az=${first ? b : nothing} aria-label=${`${vm.title}: ${c.label}`} @click=${(e: Event) => openShow(host, vm, e)}>
              <span class="pimg">${posterImg(vm)}<span class="pchip ${c.kind}"><i aria-hidden="true"></i>${c.label}</span></span>
              <b>${vm.title}</b><small>${vm.sub}</small></button>`;
        })}
        </section>
        ${strip ? azStrip(host, tab, letters(list)) : nothing}
        <aside class="libside">
          <section class="card dlq" aria-labelledby="dlq">
            <div class="hd"><h2 id="dlq">Downloading</h2><span class="num">${queueSummary(q)}</span></div>
            ${host.arrRep?.state === 'done' ? html`<p class="repdone" role="status">Looking for another copy of ${host.arrRep.title}.</p>` : nothing}
            ${q.length ? q.map((x) => queueRow(host, x, q, { place: 'card', first: x.title })) : html`<p class="muted">Nothing downloading.</p>`}
          </section>
          <section class="card missbox" aria-label="Missing">
            <p><b class="num">${miss.total} missing</b> <span class="muted">${miss.total ? `across ${miss.titles} ${miss.titles === 1 ? 'show or movie' : 'shows and movies'}` : ''}</span></p>
            <button class="findall ${host.arrAll}" ?disabled=${!miss.total || host.arrAll === 'searching' || cut} @click=${(e: Event) => gate(host, !config.kids.find, () => arrSearchAll(host), e)}>
              ${icon(host.arrAll === 'searching' ? mdiClockOutline : host.kidSafe && !config.kids.find ? mdiLockOutline : mdiMagnify)}${host.arrAll === 'searching' ? `Searching for ${miss.total}…` : miss.total ? 'Find all missing' : 'Nothing missing'}</button>
          </section>
          ${marked ? html`<button class="markedbtn num" @click=${(e: Event) => openMarked(host, e)}>${icon(host.kidSafe ? mdiLockOutline : mdiDeleteOutline)}${marked} marked for delete</button>` : nothing}
        </aside>
      </div>`;
}

/**
 * One download's row, with Replace at its right: on the Downloading card, and on the sheet of the title it belongs to (v0.32). The
 * button is absent when the package lacks that app's call and on a download that is being added (one that can't be added keeps it). Grown-up: a tap swaps the row
 * for a confirm row (Cancel, Hold to replace). Kid-safe: a lock, the PIN, then the same confirm row, shown only in adult mode, as
 * Delete's. Each row follows its own app's health, and goes off with the screen or Home Assistant (HA4). The confirm, busy and error rows draw only where they were opened.
 * `first` is the row's first line: the title on the card, the episode on a sheet (`reopen` brings the sheet back after a PIN).
 */
function queueRow(host: FamilyDashPanel, x: QueueVM, all: QueueVM[], o: { place: 'card' | 'sheet'; first: string; reopen?: (pinned: boolean) => void }): TemplateResult {
  const { place, first } = o;
  const app = appOf(x.kind);
  const rep = host.arrRep?.key === x.key && host.arrRep.place === place ? host.arrRep : null;
  const off = addOff(host.arrHealth[app], !cutOff(host)); // HA4: the hold, and the button that opens it
  const busy = rep?.state === 'busy';
  const name = place === 'card' ? x.title : `${x.title}, ${first}`;
  const scope = place === 'card' ? '.dlq' : '.showsheet'; // the same download can be on both
  const setRep = (state: 'confirm' | undefined, focus: string) => {
    host.arrRep = state ? { key: x.key, state, title: x.title, place, item: x.item } : null;
    if (state && place === 'sheet' && host.arrShow?.del === 'confirm') host.arrShow = { ...host.arrShow, del: undefined }; // one confirm row at a time
    host.updateComplete.then(() => requestAnimationFrame(() => host.renderRoot.querySelector<HTMLElement>(`${scope} ${focus}`)?.focus())); // queried: the row was just swapped
  };
  if (rep && (rep.state === 'confirm' || busy) && (!host.kidSafe || busy)) {
    const n = sameDownload(all, x);
    return html`<div class="qrow reprow" role="group" aria-label=${`Replace ${name}`}>
        <b>${first}</b>
        <p>${busy ? 'Replacing…' : n > 1 ? `This drops the whole download: ${n} episodes. Look for another copy?` : 'Drop this download and look for another copy?'}</p>
        <div class="repbtns">
          <button class="repcancel" ?disabled=${busy} @click=${() => setRep(undefined, `.qrepl[data-rep="${x.key}"]`)}>Cancel</button>
          <hold-button class="rephold" ?disabled=${off || busy} style="--hold-h:var(--tap);--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label=${busy ? 'Replacing…' : 'Hold to replace'}
            spoken=${`Replace ${name}, hold`} duration="1200" @confirm=${() => (host.kidSafe ? setRep(undefined, `.qrepl[data-rep="${x.key}"]`) : arrReplace(host, x, place))}></hold-button>
        </div>
      </div>`;
  }
  const canReplace = arrCanReplace(host.hass!, app) && !x.importing;
  const held = host.arrRep?.state === 'busy' || (place === 'sheet' && host.arrShow?.del === 'busy');
  return html`<div class="qrow ${canReplace ? 'hasrep' : ''}">
      <b>${first}</b>${place === 'card' ? html`<span class="muted">${x.what}</span>` : nothing}
      <div class="qbar"><span class="prog" role="progressbar" aria-valuenow=${x.pct} aria-valuemin="0" aria-valuemax="100" aria-label=${`${x.title} downloaded`}><i style="width:${x.pct}%" class=${x.pct >= 100 || !queueActive(x.state) ? 'done' : ''}></i></span><small class="num">${x.left}</small></div>
      ${rep?.state === 'err' ? html`<small class="repmsg" role="status">${rep.msg}</small>` : nothing}
      ${canReplace ? html`<button class="qrepl" data-rep=${x.key} aria-label=${`Replace ${name}`} ?disabled=${off || held}
        @click=${(e: Event) => gate(host, true, (pinned) => { o.reopen?.(pinned); setRep('confirm', '.repcancel'); }, e)}>${icon(host.kidSafe ? mdiLockOutline : mdiFindReplace)}</button>` : nothing}
    </div>`;
}

export function libClear(host: FamilyDashPanel, tab: ArrTab) {
  host.arrQ = { ...host.arrQ, [tab]: '' };
  host.updateComplete.then(() => (host.renderRoot.querySelector('.libq') as HTMLInputElement | null)?.focus());
}

/**
 * The A–Z strip beside the posters (a library of 20 or more). Buttons for the keyboard and screen readers; a finger
 * anywhere on the column picks by height: a big bubble shows the letter, a drag jumps as it changes, a tap on lift.
 */
export function azStrip(host: FamilyDashPanel, tab: ArrTab, have: string[]): TemplateResult {
  const on = new Set(have);
  const at = host.azAt;
  return html`<nav class="azstrip" aria-label="Jump to letter"
        @pointerdown=${(e: PointerEvent) => azDown(host, tab, e)} @pointermove=${(e: PointerEvent) => azMove(host, e)}
        @pointerup=${(e: PointerEvent) => azUp(host, e)} @pointercancel=${() => { host.azDrag = undefined; host.azAt = null; }}>
        ${AZ.map((l) => html`<button aria-label=${`Jump to ${l === '#' ? 'numbers' : l.toUpperCase()}`} aria-disabled=${on.has(l) ? 'false' : 'true'} tabindex="0"
          @click=${(e: MouseEvent) => { if (!e.detail) azJump(host, tab, l); }}>${l === '#' ? '#' : l.toUpperCase()}</button>`)}
      </nav>
      ${at ? html`<div class="azbubble" aria-hidden="true" style=${`top:${at.y}px;left:${at.x}px`}>${at.letter === '#' ? '#' : at.letter.toUpperCase()}</div>` : nothing}`;
}

/** The letter under a finger at `y` on the strip: that one if it has titles, else the next one that has, else the one before. */
export function azPick(host: FamilyDashPanel, nav: HTMLElement, y: number): string | null {
  const r = nav.getBoundingClientRect();
  const i = Math.max(0, Math.min(AZ.length - 1, Math.floor(((y - r.top) / Math.max(1, r.height)) * AZ.length)));
  const btns = [...nav.querySelectorAll('button')];
  const ok = (k: number) => btns[k]?.getAttribute('aria-disabled') !== 'true';
  for (let k = i; k < AZ.length; k++) if (ok(k)) return AZ[k];
  for (let k = i - 1; k >= 0; k--) if (ok(k)) return AZ[k];
  return null;
}

export function azBubble(host: FamilyDashPanel, nav: HTMLElement, letter: string, y: number) {
  const r = nav.getBoundingClientRect();
  host.azAt = { letter, y: Math.max(8, Math.min(innerHeight - 104, y - 48)), x: Math.max(8, r.left - 112) };
}

export function azDown(host: FamilyDashPanel, tab: ArrTab, e: PointerEvent) {
  const nav = e.currentTarget as HTMLElement;
  e.preventDefault();
  nav.setPointerCapture?.(e.pointerId);
  const l = azPick(host, nav, e.clientY);
  host.azDrag = { id: e.pointerId, moved: false, tab };
  if (l) azBubble(host, nav, l, e.clientY);
}

export function azMove(host: FamilyDashPanel, e: PointerEvent) {
  const d = host.azDrag;
  if (!d || d.id !== e.pointerId) return;
  const nav = e.currentTarget as HTMLElement;
  const l = azPick(host, nav, e.clientY);
  if (!l) return;
  const changed = l !== host.azAt?.letter;
  azBubble(host, nav, l, e.clientY);
  if (changed) { d.moved = true; azJump(host, d.tab, l); }
}

export function azUp(host: FamilyDashPanel, e: PointerEvent) {
  const d = host.azDrag;
  if (!d || d.id !== e.pointerId) return;
  const l = host.azAt?.letter;
  host.azDrag = undefined;
  host.azAt = null;
  if (!d.moved && l) azJump(host, d.tab, l);
}

/** Switch to A–Z if needed, then put the first title under `letter` at the top. */
export async function azJump(host: FamilyDashPanel, tab: ArrTab, letter: string) {
  if (host.libView[tab].sort !== 'az') { setLibView(host, tab, { sort: 'az' }); await host.updateComplete; }
  const el = host.renderRoot.querySelector(`.poster[data-az="${letter}"]`) as HTMLElement | null;
  el?.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
}

/** Watching a season: its flag (future episodes) and its existing episodes, as Sonarr's own season toggle does. Then read Sonarr again. */
export async function arrSetSeason(host: FamilyDashPanel, vm: ShowVM, n: number, on: boolean) {
  const h = host.hass!;
  const key = `tv${vm.id}`;
  const ids = (host.arrShow?.key === key ? host.arrShow.eps ?? [] : []).filter((e) => e.seasonNumber === n).map((e) => e.id);
  host.arrWatchBusy = { key, n };
  let err = '';
  try {
    await arrCall(h, ARR.sSetSeason, { series_id: vm.id, season: n, monitored: on });
    for (const part of chunks(ids)) await arrCall(h, ARR.sSetEpisodes, { episode_ids: part, monitored: on });
  } catch (e) { err = arrMessage('sonarr', e); }
  await host.loadArr(true); // the truth comes from Sonarr, after an error too
  try {
    const eps = records<Episode>(await arrCall(h, ARR.episodes, { series_id: vm.id }));
    if (host.arrShow?.key === key) host.arrShow = { ...host.arrShow, eps, err };
  } catch (e) { if (host.arrShow?.key === key) host.arrShow = { ...host.arrShow, err: err || arrMessage('sonarr', e) }; }
  host.arrWatchBusy = null;
}

/** Watching a movie: its flag in Radarr. */
export async function arrSetMovie(host: FamilyDashPanel, vm: ShowVM, on: boolean) {
  const key = `mv${vm.id}`;
  host.arrWatchBusy = { key, n: 0 };
  let err = '';
  try { await arrCall(host.hass!, ARR.mSetMonitored, { movie_id: vm.id, monitored: on }); } catch (e) { err = arrMessage('radarr', e); }
  await host.loadArr(true);
  if (host.arrShow?.key === key) host.arrShow = { ...host.arrShow, err };
  host.arrWatchBusy = null;
}

/** A Watching toggle: on (glow, a lamp dot) or off; busy while saving; 🔒 on the kid-safe tablet (a grown-up either way); off while cut. */
export function watchBtn(host: FamilyDashPanel, label: string, on: boolean, busy: boolean, act: (e: Event) => void): TemplateResult {
  return html`<button class="watch ${on ? 'on' : ''} ${busy ? 'busy' : ''}" aria-pressed=${on ? 'true' : 'false'} ?disabled=${busy || !!host.arrWatchBusy || cutOff(host)}
      aria-label=${`${label}: ${on ? 'watching' : 'not watching'}`} @click=${act}>${busy ? 'Saving…' : html`${host.kidSafe ? icon(mdiLockOutline) : on ? html`<i class="lampdot" aria-hidden="true"></i>` : nothing}${on ? 'Watching' : 'Not watching'}`}</button>`;
}

/** "Showing what was here at 1:52 PM.", with the app's words first when the app alone is down; on the library and on a title's sheet. */
function staleRow(host: FamilyDashPanel, app: ArrApp, button: TemplateResult | typeof nothing): TemplateResult | typeof nothing {
  const hl = host.arrHealth[app];
  const s = staleWords(hl, cutOff(host), hl?.okAt ? atTime(hl.okAt, host.hass!.config.time_zone) : '');
  return s ? html`<div class="arrstale" role="status">${icon(mdiTelevisionOff)}<span>${s.why ? html`<b>${s.why}.</b> ` : nothing}${s.age}</span>${button}</div>` : nothing;
}

export function sheetShow(host: FamilyDashPanel, vm: ShowVM): TemplateResult {
  const h = host.hass!;
  const tz = h.config.time_zone;
  const key = `${vm.kind}${vm.id}`;
  const st = host.arrShow?.key === key ? host.arrShow : null;
  const tv = vm.kind === 'tv';
  const app = appOf(vm.kind);
  const cfg = config.arr?.[app];
  const series = tv ? host.arr.series?.find((x) => x.id === vm.id) : undefined;
  const movie = tv ? undefined : host.arr.movies?.find((x) => x.id === vm.id);
  const item = series ?? movie;
  const sv = tv && st?.eps ? seasonsVM(st.eps, host.now, tz, series?.seasons) : null;
  const dlEps = queueStates((host.arr.sQueue ?? []).filter((q) => q.seriesId === vm.id), 'episodeId');
  const n = tv ? sv?.missingIds.length ?? vm.missing : vm.missing;
  const state = st?.state ?? 'idle';
  const btn = state === 'searching' ? { cls: 'searching', ic: mdiClockOutline, label: 'Searching… you can close this' }
    : state === 'found' ? { cls: 'found', ic: mdiCheck, label: `Found ${st!.found} · it’s in Downloading` }
    : state === 'still' ? { cls: 'still', ic: mdiClockOutline, label: 'Still looking. It will download when found.' }
    : { cls: '', ic: mdiMagnify, label: tv ? `Find the ${n} missing episode${n === 1 ? '' : 's'}` : 'Find this movie' };
  const meta = tv ? (series ? airMeta(series, host.now, tz) : vm.sub) : movie ? movieMeta(movie) : vm.sub;
  const who = host.whoList();
  const owner = item ? ownerOf(item, cfg, host.arrRoots[app], who.slice(1).map((w) => w.key)) : null;
  const w = owner === null ? null : who.find((x) => x.key === owner);
  const tags = itemTags(item?.tags, namedTags(cfg, host.arrTags[app]));
  const canWatch = arrCanWatch(h, app);
  const busy = host.arrWatchBusy?.key === key ? host.arrWatchBusy : null;
  const reopen = (pinned: boolean) => { if (pinned) host.openSheet({ kind: 'show', tab: vm.kind, id: vm.id }); };
  const watchNote = !canWatch ? html`<p class="muted small watchnote">To change Watching, run the installer line again (Settings → Movies &amp; TV).</p>` : nothing;
  const quality = (() => {
    const tiers = tiersFor(cfg);
    if (!arrCanAdd(h, app) || tiers.length < 2) return nothing;
    const qs = host.arrQual?.key === key ? host.arrQual : null;
    const cur = qualityOf(item?.qualityProfileId, arrCfgEff(host, app), config.arr?.quality);
    return html`<div class="qualrow showqual"><span class="qlbl">Quality</span>${qualSeg(host, tiers, cur, (q, e) => gate(host, true, (pinned) => {
      reopen(pinned);
      arrSetQuality(host, vm, q);
    }, e), !!qs?.busy || cutOff(host), (q) => host.kidSafe && q !== cur, true)}${qs?.msg ? html`<small class="muted" role="status">${qs.msg}</small>` : nothing}</div>`;
  })();
  // Preview: movies only, and only while the house hasn't turned it off. No frame exists until a person taps.
  const pv = tv ? null : previewBtn(host, { key, title: vm.title, trailerId: movie?.youTubeTrailerId, cert: movie?.certification, reopen });
  // Delete: tags the title "delete" in Sonarr or Radarr; the dashboard then hides it. Absent when the package lacks the calls;
  // off while the app is down, the tablet offline or Home Assistant disconnected (HA4). Kid-safe: a lock, then the PIN, then the sheet comes back on the confirm row.
  const delState = st?.del;
  const setDel = (del: 'confirm' | undefined, focus: string) => {
    host.arrShow = { ...(st ?? { key, state: 'idle' as const }), del };
    if (del && host.arrRep?.place === 'sheet' && host.arrRep.state !== 'busy') host.arrRep = null; // one confirm row at a time
    host.updateComplete.then(() => requestAnimationFrame(() => host.renderRoot.querySelector<HTMLElement>(focus)?.focus())); // queried: the row was just swapped in
  };
  const delOff = addOff(host.arrHealth[app], !cutOff(host)); // HA4: also while the confirm row is open
  const repBusy = host.arrRep?.place === 'sheet' && host.arrRep.state === 'busy';
  // Replace (v0.32): shown only while this title is downloading. The message sits outside the block, which goes with the download.
  const queue = queueVMs(host.arr.sQueue ?? [], host.arr.mQueue ?? []);
  const downloads = arrCanReplace(h, app) ? downloadsOf(queue, vm.kind, vm.id) : [];
  const looking = host.arrRep?.state === 'done' && host.arrRep.item === vm.id && host.arrRep.key.startsWith(vm.kind) ? host.arrRep : null;
  const downloading = html`${looking ? html`<p class="repdone" role="status">Looking for another copy of ${looking.title}.</p>` : nothing}
    ${downloads.length ? html`<section class="showdl" aria-label="Downloading"><h3>Downloading</h3>
      ${downloads.map(({ row, n: count }) => queueRow(host, row, queue, { place: 'sheet', reopen, first: !tv ? 'This movie' : count > 1 ? `${count} episodes` : row.what || vm.title }))}
    </section>` : nothing}`;
  // The row shows only in adult mode (it ends after grownUpSeconds idle; the PIN opened it, not the screen's mode now), or while a
  // delete that was authorised is in flight. Otherwise the locked Delete button is back and the next tap asks for the PIN again.
  const deleteBlock = !item || !arrCanDelete(h, app) ? nothing
    : delState && (!host.kidSafe || delState === 'busy') ? html`<div class="delrow" role="group" aria-label=${`Delete ${vm.title}`}>
          <p>Delete “${vm.title}”? It leaves the dashboard now. A grown-up removes it for good later.</p>
          <div class="delbtns">
            <button class="delcancel" ?disabled=${delState === 'busy'} @click=${() => setDel(undefined, '.delshow')}>Cancel</button>
            <hold-button class="delhold" ?busy=${delState === 'busy'} ?disabled=${delOff} style="--hold-h:var(--tap);--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label=${delState === 'busy' ? 'Deleting…' : 'Hold to delete'}
              spoken=${`Delete ${vm.title}, hold`} duration="1200" @confirm=${() => host.kidSafe ? setDel(undefined, '.delshow') : arrDelete(host, vm)}></hold-button>
          </div></div>`
    : html`<button class="delshow" ?disabled=${delOff || repBusy}
          @click=${(e: Event) => gate(host, true, (pinned) => { reopen(pinned); setDel('confirm', '.delcancel'); }, e)}>${icon(host.kidSafe ? mdiLockOutline : mdiDeleteOutline)}Delete</button>`;
  const pills = (m: { id: number; ep: string; name: string; aired: string }) => {
    const q = dlEps.get(m.id);
    const s = q ? queueWord(q) : state === 'searching' ? 'Searching…' : state === 'still' ? 'Still looking' : `Missing · aired ${m.aired}`;
    const amber = q ? queueActive(q) : state === 'searching' || state === 'still'; // amber: something is happening
    return html`<div class="mep"><b class="num">${m.ep}</b><span>${m.name}</span><small class=${amber ? 'busy' : ''}>${s}</small></div>`;
  };
  return html`<div class="showsheet">
      <div class="showhead">
        <span class="pimg hd">${posterImg(vm)}</span>
        <div class="shtxt">
          <h2>${vm.title}</h2>
          ${meta ? html`<p class="muted">${meta}</p>` : nothing}
          ${w || tags.length ? html`<div class="shchips">
            ${w ? html`<span class="whochip">${whoAv(host, w)}${w.key ? `In ${w.name}’s folder` : 'In the family folder'}</span>` : nothing}
            ${tags.map((t) => html`<span class="itag">${t}</span>`)}
          </div>` : nothing}
          ${pv ?? nothing}
        </div>
        <button class="x" aria-label="Close" @click=${() => host.closeSheet()}>${icon(mdiClose)}</button>
      </div>
      ${staleRow(host, app, nothing)}
      ${quality}
      ${st?.err ? html`<p class="note" role="status">${st.err}</p>` : nothing}
      ${tv ? html`<div class="seasons">
        ${downloading}
        ${!sv ? html`<p class="muted">Loading episodes…</p>` : html`
        ${series?.monitored === false ? html`<p class="muted small watchnote">Not watching this show. Turn it on in Sonarr first.</p>` : watchNote}
        ${sv.next ? html`<div class="season"><div class="srow"><b>Coming up</b><span class="muted num">${sv.next}</span></div></div>` : nothing}
        ${sv.seasons.map((se) => html`<div class="season">
          <div class="srow"><b>${se.name}</b><span class="prog"><i style="width:${Math.min(100, se.pct)}%" class="done"></i></span><span class="muted num have">${se.have}</span>
            ${series?.monitored !== false && canWatch ? watchBtn(host, se.name, se.watching, busy?.n === se.n, (e) => gate(host, host.kidSafe, (pinned) => {
            reopen(pinned);
            arrSetSeason(host, vm, se.n, !se.watching);
          }, e)) : nothing}</div>
          ${se.missing.map(pills)}
        </div>`)}`}
      </div>`
    : html`<div class="seasons">${downloading}${watchNote}<div class="season"><div class="srow"><b>This movie</b>
          <span class="muted mstatus">${vm.queue ? queueWord(vm.queue) : movie?.hasFile ? 'Here' : vm.soon ? 'Not out yet' : vm.missing ? 'Missing' : movie?.monitored ? 'Watching for it' : 'Not watching'}</span>
          ${canWatch && movie ? watchBtn(host, 'This movie', !!movie.monitored, !!busy, (e) => gate(host, host.kidSafe, (pinned) => {
          reopen(pinned);
          arrSetMovie(host, vm, !movie.monitored);
        }, e)) : nothing}</div></div></div>`}
      ${n > 0 || state !== 'idle' ? html`<button class="findshow ${btn.cls}" ?disabled=${state === 'searching' || (tv && !sv) || cutOff(host)}
        @click=${(e: Event) => (state === 'idle' || state === 'still' ? gate(host, !config.kids.find, (pinned) => {
        reopen(pinned);
        arrSearchShow(host, vm, sv?.missingIds ?? []);
      }, e) : undefined)}>${icon(host.kidSafe && !config.kids.find && state === 'idle' ? mdiLockOutline : btn.ic)}${btn.label}</button>` : nothing}
      ${deleteBlock}
      ${host.preview?.key === key ? html`<dash-preview open .src=${host.preview.src} .label=${host.preview.title} @previewclose=${host.closePreview}></dash-preview>` : nothing}
    </div>`;
}

export function renderMedia(host: FamilyDashPanel): TemplateResult {
  const t = arrTabs(host.hass!, !!host.hass!.user?.is_admin);
  const tab = host.mediaTab === 'tv' && t.tv ? 'tv' : host.mediaTab === 'mv' && t.mv ? 'mv' : 'play';
  if (!t.tv && !t.mv) return renderPlaying(host, true);
  const tabs: Array<['play' | ArrTab, string, number | null]> = [['play', 'Playing', null],
    ...(t.tv ? [['tv', 'TV', host.arr.series?.length ?? null] as ['tv', string, number | null]] : []),
    ...(t.mv ? [['mv', 'Movies', host.arr.movies?.length ?? null] as ['mv', string, number | null]] : [])];
  return html`<div class="page-h mediah"><h1>Media</h1>
        <div class="seg" role="tablist" aria-label="Media">${tabs.map(([k, label, n]) => html`<button role="tab" aria-selected=${tab === k ? 'true' : 'false'}
          @click=${() => { host.mediaTab = k; }}>${label}${n != null ? html` <span class="num cnt">${n}</span>` : nothing}</button>`)}</div>
        ${tab !== 'play' ? html`<button class=${`arrrefresh ${host.arrRefreshing ? 'busy' : ''}`} aria-label=${tab === 'tv' ? 'Refresh TV' : 'Refresh movies'} title="Refresh"
          ?disabled=${host.arrRefreshing || cutOff(host)} @click=${() => arrRefresh(host)}>${icon(mdiRefresh)}</button>` : nothing}
        ${tab !== 'play' && arrCanAdd(host.hass!, appOf(tab)) && arrSetup(host.hass!)[appOf(tab)] === 'ready'
        ? html`<button class="arradd" ?disabled=${addOff(host.arrHealth[appOf(tab)], !cutOff(host))} @click=${(e: Event) => openArrAdd(host, tab, e)}>${icon(mdiAdd)}${tab === 'tv' ? 'Add a show' : 'Add a movie'}</button>` : nothing}
      </div>
      ${tab === 'play' ? renderPlaying(host, false) : renderLibrary(host, tab)}`;
}

export function renderPlaying(host: FamilyDashPanel, head: boolean): TemplateResult {
  const kindOf = (m: MediaVM) => mediaKind(host.hass!.states[m.entity], m.name);
  // Screens stay listed when unavailable (a TV that is off at the wall reads that way), as a plain Off tile.
  const list = media(host.hass!).filter((m) => !m.unavailable || kindOf(m) === 'device');
  const active = list.filter((m) => m.active && !m.unavailable);
  const rest = list.filter((m) => !m.active || m.unavailable);
  const isTv = (m: MediaVM) => kindOf(m) === 'device';
  const says = active.length ? `${active.length} playing` : 'Nothing playing';
  const cut = cutOff(host);
  return html`${head ? html`<div class="page-h"><h1>Media</h1><span class="muted">${says}</span></div>` : html`<p class="muted playing">${says}</p>`}
      ${active.length ? html`<div class="mgrid">${active.map((m) => html`<section class="card mcard" aria-label=${m.name}>
        <button class="art" aria-label=${`${m.name}: details`} style=${m.picture ? `background-image:url('${m.picture}')` : ''}
          @click=${(e: Event) => host.openSheet({ kind: 'device', id: m.entity, name: m.name }, e)}>${m.picture ? nothing : icon(isTv(m) ? mdiTelevision : mdiSpeaker)}</button>
        <div class="minfo">
          <span class="muted">${m.name}${m.app ? ` · ${m.app}` : ''}</span>
          <b>${m.title ?? (m.state === 'on' ? 'On' : m.state)}</b>
          ${m.artist && m.artist !== m.app ? html`<span class="muted">${m.artist}</span>` : nothing}
        </div>
        ${transport(host, m)}
      </section>`)}</div>` : nothing}
      ${(['device', 'speaker', 'group'] as MediaKind[]).map((k) => {
      const group = rest.filter((m) => kindOf(m) === k);
      if (!group.length) return nothing;
      const title = k === 'device' ? 'Screens' : k === 'speaker' ? 'Speakers' : 'Speaker groups';
      const ic = k === 'device' ? mdiTelevision : k === 'speaker' ? mdiSpeaker : mdiSpeakerMultiple;
      return html`<section class="card" aria-labelledby=${`md-${k}`}>
          <div class="hd"><h2 id=${`md-${k}`}>${title}</h2><span>Off or idle</span></div>
          <div class="grid3 mrest">
            ${group.map((m) => m.can.on
            ? html`<button class="tile" ?disabled=${cut} @click=${() => host.call('media_player', 'turn_on', m.entity)} aria-label=${`Turn on ${m.name}`}>${icon(ic)}<span>${m.name}<small>Off</small></span></button>`
            : html`<div class="tile off-line" style="border-style:solid">${icon(ic)}<span>${m.name}<small>${m.state === 'off' || m.unavailable ? 'Off' : 'Idle'}</small></span></div>`)}
          </div>
        </section>`;
    })}
`;
}
