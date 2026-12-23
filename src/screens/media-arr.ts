// Sonarr and Radarr from the media screen: loading and health, search, delete, the Add sheet, quality and the Add popover, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { kidMayAdd, kidMayPreview, pinKids } from '../kids';
import { html, nothing, type TemplateResult } from 'lit';
import { mdiHomeOutline, mdiLockOutline, mdiCheck, mdiMagnify, mdiPlay } from '@mdi/js';
import { config } from '../config';
import { previewBelongs, previewNeedsPin, previewOf } from '../preview';
import { people } from '../model';
import {
  ArrError, changedSince, markedVMs, undoOffNote, arrCanUndo, UNDO_CMD, listOf, nextHealth, folderFor, namedTags, personKey, TAG_CMD, type Tag, ADD_CMDS, addData, addDefaults,
  addNeedsPin, appOf, arrCanAdd, foundVMs, kidsMayAdd, MONITORS, profileFor, WHENS, chipTags, defaultTier, QUALITY_LABEL,
  tagsToSend, tiersFor, startPerson, type ArrAppCfg, type AddOpt, type FoundVM, type Quality, type RootFolder, ARR, arrCall, arrMessage,
  arrTabs, movieMissing, movieVMs, records, seriesVMs, DEL_CMDS, deleteTagId, deletedIds, hideDeleted, newDeleteTag,
  visibleFound, addOff, addOffNote, arrCanMissOff, offGaps, REPLACE_CMD, replaceData, LIB_KEY, type LibView, type QueueVM, type ArrApp, type ArrTab, type Episode, type Movie,
  type Profile, type Series, type ShowVM, isDown, queueVMs,
} from '../arr';
import { openPad } from './kidsafe';
import { atTime, cutOff, icon, posterImg } from './shared';

// ---------- TV & Movies (Sonarr, Radarr) ----------

/** Only while Media is open and the screen is awake: the library on open and every 5 min, the queue every 15 s. */
export function arrTick(host: FamilyDashPanel, open = false) {
  const h = host.hass;
  if (!h || host.sleeping || host.artOn) return;
  const t = arrTabs(h);
  if (!t.tv && !t.mv) return;
  const now = Date.now();
  if (host.view !== 'media') {
    // Elsewhere: a light status check, so an outage shows on Now (more often while one is down, to see it come back).
    const down = Object.values(host.arrHealth).some((x) => x?.fails);
    const pingMs = (window as any).__DASH_ARR_PING_MS__ ?? (down ? 2 : 5) * 60_000;
    if (now - host.arrPingAt > pingMs) { host.arrPingAt = now; host.pingArr(); }
    return;
  }
  const libMs = (window as any).__DASH_ARR_LIB_MS__ ?? 5 * 60_000; // dev harness can shorten these
  const qMs = (window as any).__DASH_ARR_Q_MS__ ?? 15_000;
  if (open || now - host.arrLibAt > libMs) { host.arrLibAt = host.arrQAt = now; host.loadArr(true); }
  else if (now - host.arrQAt > qMs) { host.arrQAt = now; host.loadArr(false); }
}

export async function pingArr(host: FamilyDashPanel) {
  const h = host.hass!;
  const t = arrTabs(h);
  const apps = ([t.tv && 'sonarr', t.mv && 'radarr'].filter(Boolean)) as ArrApp[];
  const res = await Promise.all(apps.map((app) => arrCall(h, app === 'sonarr' ? ARR.sStatus : ARR.mStatus).then(() => '', (e) => arrMessage(app, e))));
  const now = Date.now();
  const next = { ...host.arrHealth };
  apps.forEach((app, i) => { next[app] = nextHealth(next[app], res[i], now); });
  host.arrHealth = next;
}

/** After an add or a quality change: the library now, and again at 3 s and 10 s (Sonarr/Radarr fill in the new item, its missing list and queue a moment later). */
export function arrReloadSoon(host: FamilyDashPanel) {
  host.arrReloadTimers.forEach((t) => clearTimeout(t));
  host.loadArr(true);
  host.arrReloadTimers = [3000, 10000].map((ms) => window.setTimeout(() => { if (host.isConnected) host.loadArr(true); }, ms));
}

/** The Refresh button: the library and queue again now, and the profiles, folders and tags on the next use. */
export async function arrRefresh(host: FamilyDashPanel) {
  host.arrRefreshing = true;
  host.arrProfiles = {}; host.arrRoots = {}; host.arrTags = {};
  try { await Promise.all([host.loadArr(true), new Promise((r) => setTimeout(r, 600))]); } finally { host.arrRefreshing = false; }
}

/**
 * The exact aired gaps of unwatched shows (v0.34), read while TV's Watching is off and the package has the call. A failure keeps the
 * last good answer and doesn't count as Sonarr being down.
 */
export async function loadOffGaps(host: FamilyDashPanel) {
  const h = host.hass!;
  if (!arrTabs(h).tv || host.libView.tv.watching || !arrCanMissOff(h)) return;
  try {
    const off = offGaps(await arrCall(h, ARR.sMissingOff));
    if (off) host.arr = { ...host.arr, off };
  } catch { /* the last good answer stays; until the first one, the counts decide */ }
}

export async function loadArr(host: FamilyDashPanel, lib: boolean) {
  const h = host.hass!;
  const t = arrTabs(h);
  const next = { ...host.arr };
  let err = '';
  const errs: Partial<Record<ArrApp, string>> = {};
  // What this load fetched, before the hidden titles come out: Delete reads the tags from it
  const fresh: { series?: Series[]; movies?: Movie[] } = {};
  const hiddenAtStart = host.arrHidden; // Delete may add to arrHidden while the lists load
  const freshTags: Partial<Record<ArrApp, Tag[]>> = {};
  const get = async (app: ArrApp, cmd: (typeof ARR)[keyof typeof ARR], key: 'series' | 'missing' | 'sQueue' | 'movies' | 'mQueue') => {
    try {
      const list = listOf(await arrCall(h, cmd));
      if (!list) throw new ArrError('unexpected');
      (next as any)[key] = list;
      if (key === 'series') fresh.series = list as Series[]; else if (key === 'movies') fresh.movies = list as Movie[];
    } catch (e) { errs[app] ||= arrMessage(app, e); err ||= errs[app]!; }
  };
  // The app's tag list, each library load (not the copy loadArrMeta keeps for a session): a failure leaves the last good list in arrTags
  // and freshTags empty, so nothing is hidden or unhidden on a guess.
  const getTags = async (app: ArrApp) => {
    if (!lib || !(TAG_CMD[app] in (h.services?.rest_command ?? {}))) return; // a package without the tag list: nothing to read
    try {
      const l = listOf<Tag>(await arrCall(h, TAG_CMD[app]));
      if (!l) throw new ArrError('unexpected');
      freshTags[app] = l.filter((x) => Number.isInteger(x?.id) && typeof x?.label === 'string');
      host.arrTags = { ...host.arrTags, [app]: freshTags[app] };
    } catch { /* the last good tag list stays, and so do the hidden titles */ }
  };
  await Promise.all([
    lib && loadOffGaps(host),
    ...(t.tv ? [lib && get('sonarr', ARR.series, 'series'), lib && get('sonarr', ARR.sMissing, 'missing'), get('sonarr', ARR.sQueue, 'sQueue'), getTags('sonarr')] : []),
    ...(t.mv ? [lib && get('radarr', ARR.movies, 'movies'), get('radarr', ARR.mQueue, 'mQueue'), getTags('radarr')] : []),
  ]);
  next.err = err;
  // Lists fetched before a Delete or an Undo finished can lack it: keep what each did to the ids since this load began
  const hidden = {
    tv: changedSince(deletedIds(fresh.series, t.tv ? deleteTagId(freshTags.sonarr) : undefined, host.arrHidden.tv), hiddenAtStart.tv, host.arrHidden.tv),
    mv: changedSince(deletedIds(fresh.movies, t.mv ? deleteTagId(freshTags.radarr) : undefined, host.arrHidden.mv), hiddenAtStart.mv, host.arrHidden.mv),
  };
  host.arrHidden = hidden;
  const tz = h.config.time_zone;
  host.arrMarked = {
    tv: markedVMs(host.arrMarked.tv, fresh.series && seriesVMs(fresh.series, [], [], tz), hidden.tv),
    mv: markedVMs(host.arrMarked.mv, fresh.movies && movieVMs(fresh.movies, []), hidden.mv),
  };
  if (host.arr.off) next.off = host.arr.off; // read on its own (loadOffGaps), maybe after this load began
  host.arr = hideDeleted(next, hidden);
  const now = Date.now();
  const health = { ...host.arrHealth };
  if (t.tv) health.sonarr = nextHealth(health.sonarr, errs.sonarr ?? '', now);
  if (t.mv) health.radarr = nextHealth(health.radarr, errs.radarr ?? '', now);
  host.arrHealth = health;
}

export function arrVMs(host: FamilyDashPanel, tab: ArrTab): ShowVM[] {
  const a = host.arr;
  return tab === 'tv' ? seriesVMs(a.series ?? [], a.missing ?? [], a.sQueue ?? [], host.hass!.config.time_zone, a.off) : movieVMs(a.movies ?? [], a.mQueue ?? []);
}

export function arrMissing(host: FamilyDashPanel): { total: number; titles: number } {
  const a = host.arr;
  const tvIds = new Set((a.missing ?? []).map((m) => m.seriesId));
  const mv = (a.movies ?? []).filter(movieMissing).length;
  return { total: (a.missing ?? []).length + mv, titles: tvIds.size + mv };
}

/** Find all missing: both apps' own "search missing"; the queue is read again after ~10 s. */
export async function arrSearchAll(host: FamilyDashPanel) {
  const h = host.hass!;
  const t = arrTabs(h);
  host.arrAll = 'searching';
  try {
    await Promise.all([
      t.tv && (host.arr.missing ?? []).length ? arrCall(h, ARR.sSearchMissing) : null,
      t.mv && (host.arr.movies ?? []).some(movieMissing) ? arrCall(h, ARR.mSearchMissing) : null,
    ]);
  } catch (e) { host.error = arrMessage(t.tv ? 'sonarr' : 'radarr', e); host.arrAll = 'idle'; return; }
  window.setTimeout(() => host.loadArr(false), (window as any).__DASH_ARR_WAIT_MS__ ?? 10_000);
  window.setTimeout(() => { host.arrAll = 'idle'; }, (window as any).__DASH_ARR_ALL_MS__ ?? 60_000);
}

/** Watching or Missing only on one tab: set now, and remembered on this screen (private mode: only for now). */
export function setLibView(host: FamilyDashPanel, tab: ArrTab, patch: Partial<LibView>) {
  host.libView = { ...host.libView, [tab]: { ...host.libView[tab], ...patch } };
  try { localStorage.setItem(LIB_KEY, JSON.stringify(host.libView)); } catch { /* private mode */ }
  if (tab === 'tv' && patch.watching === false) loadOffGaps(host);
}

/** Find found nothing: open Add for this tab with the words typed and look them up now (no PIN: Add opens as ever; adding a result keeps its own lock). */
export function searchFor(host: FamilyDashPanel, tab: ArrTab, term: string, e: Event) {
  if (addOff(host.arrHealth[appOf(tab)], !cutOff(host))) return;
  openArrAdd(host, tab, e);
  host.arrFound = null; // an earlier search's list must not show while this one runs
  host.arrAddQ = term.trim().slice(0, 100);
  arrLookup(host, tab);
}

export function openShow(host: FamilyDashPanel, vm: ShowVM, e: Event) {
  host.openSheet({ kind: 'show', tab: vm.kind, id: vm.id }, e);
  const key = `${vm.kind}${vm.id}`;
  host.arrShow = { key, state: 'idle' };
  if (host.arrRep?.place === 'sheet' && (host.arrRep.state === 'confirm' || host.arrRep.state === 'err')) host.arrRep = null; // nothing left open from last time
  const h = host.hass!;
  const app: ArrApp = vm.kind === 'tv' ? 'sonarr' : 'radarr';
  loadArrMeta(host, app); // profiles (quality), folders (whose it is), tags
  if (vm.kind === 'tv') {
    arrCall<Episode[]>(h, ARR.episodes, { series_id: vm.id })
      .then((eps) => { if (host.arrShow?.key === key) host.arrShow = { ...host.arrShow, eps: records<Episode>(eps) }; })
      .catch((err) => { if (host.arrShow?.key === key) host.arrShow = { ...host.arrShow, err: arrMessage('sonarr', err) }; });
  }
}

/** Find this show's missing episodes (or this movie); then look at the queue again. */
export async function arrSearchShow(host: FamilyDashPanel, vm: ShowVM, missingIds: number[]) {
  const h = host.hass!;
  const key = `${vm.kind}${vm.id}`;
  const inQueue = () => (vm.kind === 'tv' ? host.arr.sQueue ?? [] : host.arr.mQueue ?? []).filter((q) => (vm.kind === 'tv' ? q.seriesId : q.movieId) === vm.id).length;
  const before = inQueue();
  host.arrShow = { ...(host.arrShow ?? { key }), key, state: 'searching' };
  try {
    if (vm.kind === 'tv') await arrCall(h, ARR.episodeSearch, { episode_ids: missingIds });
    else await arrCall(h, ARR.movieSearch, { movie_id: vm.id });
  } catch (e) {
    if (host.arrShow?.key === key) host.arrShow = { ...host.arrShow, state: 'idle', err: arrMessage(vm.kind === 'tv' ? 'sonarr' : 'radarr', e) };
    return;
  }
  window.setTimeout(async () => {
    await host.loadArr(false);
    const found = inQueue() - before;
    if (host.arrShow?.key === key) host.arrShow = { ...host.arrShow, state: found > 0 ? 'found' : 'still', found };
  }, (window as any).__DASH_ARR_WAIT_MS__ ?? 10_000);
}

/**
 * Delete: tag the show or movie "delete" and hide it. Nothing is ever deleted. The tag list is read fresh (a tag the PM removed
 * must not send a stale id); a list that won't load stops here with nothing sent; no "delete" tag yet: make it, and check the answer.
 */
export async function arrDelete(host: FamilyDashPanel, vm: ShowVM) {
  const h = host.hass!;
  const app = appOf(vm.kind);
  const key = `${vm.kind}${vm.id}`;
  const here = () => host.arrShow?.key === key;
  host.arrShow = { ...(here() ? host.arrShow! : { key, state: 'idle' as const }), del: 'busy', err: undefined };
  try {
    const list = listOf<Tag>(await arrCall(h, TAG_CMD[app]));
    if (!list) throw new ArrError('unexpected');
    const tags = list.filter((x) => Number.isInteger(x?.id) && typeof x?.label === 'string');
    host.arrTags = { ...host.arrTags, [app]: tags };
    let tagId = deleteTagId(tags);
    if (tagId === undefined) throw new ArrError('unexpected'); // not reachable with a list in hand; never send on a guess
    if (tagId === null) {
      tagId = newDeleteTag(await arrCall(h, DEL_CMDS[app].make));
      if (tagId === null) throw new ArrError(`${app === 'sonarr' ? 'Sonarr' : 'Radarr'} didn’t make the tag`);
    }
    await arrCall(h, DEL_CMDS[app].mark, vm.kind === 'tv' ? { series_id: vm.id, tag_id: tagId } : { movie_id: vm.id, tag_id: tagId });
  } catch (e) {
    if (here()) host.arrShow = { ...host.arrShow!, del: undefined, err: arrMessage(app, e) };
    return;
  }
  host.arrHidden = { ...host.arrHidden, [vm.kind]: [...new Set([...host.arrHidden[vm.kind], vm.id])] };
  host.arrMarked = { ...host.arrMarked, [vm.kind]: markedVMs([], [...host.arrMarked[vm.kind], vm], host.arrHidden[vm.kind]) }; // listed before the next load
  host.arr = hideDeleted(host.arr, host.arrHidden);
  host.closeSheet();
  host.arrShow = null;
  arrReloadSoon(host); // the truth from the app, in a moment
}

/** "N marked for delete": titles are shown only past the PIN on the kid-safe tablet (the count shows before it). */
export function openMarked(host: FamilyDashPanel, e: Event) {
  gate(host, true, () => {
    if (host.arrUndo?.state !== 'busy') host.arrUndo = null; // an Undo still running keeps every Undo off
    host.openSheet({ kind: 'marked' }, e);
  }, e);
}

/**
 * Undo Delete: take the "delete" tag off one show or movie, so it shows again. In Delete's order: the tag list is read fresh (a
 * list that won't load stops here with nothing sent); if the tag is gone, someone removed it, so nothing is sent and the title is
 * no longer hidden. Kid-safe: the PIN was asked to open the list, and adult mode ending closes it; this is the guard for a tap
 * that gets here another way (a screen reader's click, say).
 */
export async function arrUndoDelete(host: FamilyDashPanel, vm: ShowVM) {
  if (host.kidSafe) return;
  const h = host.hass!;
  const app = appOf(vm.kind);
  const key = `${vm.kind}${vm.id}`;
  if (host.arrUndo?.state === 'busy' || addOff(host.arrHealth[app], !cutOff(host)) || !arrCanUndo(h, app)) return;
  host.arrUndo = { key, state: 'busy', title: vm.title };
  try {
    const list = listOf<Tag>(await arrCall(h, TAG_CMD[app]));
    if (!list) throw new ArrError('unexpected');
    const tags = list.filter((x) => Number.isInteger(x?.id) && typeof x?.label === 'string');
    host.arrTags = { ...host.arrTags, [app]: tags };
    const tagId = deleteTagId(tags);
    if (tagId === undefined) throw new ArrError('unexpected'); // not reachable with a list in hand; never send on a guess
    if (tagId !== null) await arrCall(h, UNDO_CMD[app], vm.kind === 'tv' ? { series_id: vm.id, tag_id: tagId } : { movie_id: vm.id, tag_id: tagId });
  } catch (e) {
    host.arrUndo = { key, state: 'err', msg: arrMessage(app, e), title: vm.title };
    return;
  }
  const at = [...host.arrMarked.tv, ...host.arrMarked.mv].findIndex((x) => `${x.kind}${x.id}` === key); // the row's place in the sheet, for focus
  host.arrHidden = { ...host.arrHidden, [vm.kind]: host.arrHidden[vm.kind].filter((id) => id !== vm.id) };
  host.arrMarked = { ...host.arrMarked, [vm.kind]: host.arrMarked[vm.kind].filter((x) => x.id !== vm.id) };
  host.arrUndo = { key, state: 'done', title: vm.title };
  arrReloadSoon(host); // the title comes back with the next library load
  if (host.sheet?.kind !== 'marked') return;
  await host.updateComplete;
  requestAnimationFrame(() => { // queried: the row is gone, so the next Undo (or the status line) takes focus
    const btns = [...host.renderRoot.querySelectorAll<HTMLButtonElement>('.marked .undo')];
    const next = btns.slice(Math.max(0, at)).find((b) => !b.disabled) ?? btns.find((b) => !b.disabled);
    (next ?? host.renderRoot.querySelector<HTMLElement>('.marked .backline'))?.focus();
  });
}

/** The sheet behind "N marked for delete": both apps' hidden titles, each with Undo. Nothing is drawn while kid-safe (the seconds before lock()). */
export function sheetMarked(host: FamilyDashPanel): TemplateResult {
  if (host.kidSafe) return html`<div class="marked"></div>`;
  const h = host.hass!;
  const u = host.arrUndo;
  const sections = (['tv', 'mv'] as ArrTab[]).map((tab) => ({ tab, rows: host.arrMarked[tab] })).filter((s) => s.rows.length);
  const old = sections.some((s) => !arrCanUndo(h, appOf(s.tab)));
  return html`<div class="marked">
      <p class="markedtop">${sections.length ? 'These are hidden here. Remove them for good in Sonarr or Radarr.' : 'Nothing is marked for delete.'}</p>
      ${old ? html`<p class="markednote">To undo here, run the installer line again (Settings → Movies &amp; TV).</p>` : nothing}
      ${u?.state === 'done' ? html`<p class="backline" role="status" tabindex="-1">${u.title} is back.</p>` : nothing}
      ${sections.map(({ tab, rows }) => {
    const app = appOf(tab);
    const hl = host.arrHealth[app];
    const off = addOff(hl, !cutOff(host));
    const note = undoOffNote(hl, !cutOff(host), hl?.okAt ? atTime(hl.okAt, h.config.time_zone) : '');
    return html`<section aria-label=${tab === 'tv' ? 'TV shows' : 'Movies'}>
          <h3>${tab === 'tv' ? 'TV shows' : 'Movies'}</h3>
          ${note ? html`<p class="markednote" role="status">${note}</p>` : nothing}
          ${rows.map((vm) => {
      const mine = u?.key === `${vm.kind}${vm.id}` ? u : null;
      return html`<div class="frow">
              <span class="pimg tiny">${posterImg(vm)}</span>
              <div class="ftxt"><b>${vm.title}</b><small class="muted">${vm.sub}</small>
                ${mine?.state === 'busy' ? html`<small class="muted" role="status">Bringing it back…</small>` : nothing}
                ${mine?.state === 'err' ? html`<small class="repmsg" role="status">${mine.msg}</small>` : nothing}</div>
              <div class="fbar">${arrCanUndo(h, app) ? html`<button class="sbtn undo" ?disabled=${off || u?.state === 'busy'}
                aria-label=${`Undo delete of ${vm.title}`} @click=${() => arrUndoDelete(host, vm)}>Undo</button>` : nothing}</div>
            </div>`;
    })}
        </section>`;
  })}
    </div>`;
}

/**
 * An open Replace question closes when its download is being added: Replace would drop it in the middle of the import. Checked before
 * each draw, so it also catches one that opens late, after the PIN. One already sent stays ("Replacing…").
 */
export function closeStaleReplace(host: FamilyDashPanel) {
  const rep = host.arrRep;
  if (rep?.state === 'confirm' && queueVMs(host.arr.sQueue ?? [], host.arr.mQueue ?? []).some((x) => x.key === rep.key && x.importing)) host.arrRep = null;
}

/**
 * Replace on a Downloading row: the app removes that download from the download client, blocklists the copy and looks for another.
 * Sent only with a whole-number queue id. A season pack is one row per episode and one download, so every row of it goes at the next
 * queue load. Success: "Looking for another copy" shows for a while, then the state is cleared (only if it is still this one).
 */
export async function arrReplace(host: FamilyDashPanel, row: QueueVM, place: 'card' | 'sheet') {
  const app = appOf(row.kind);
  const data = replaceData(row.id);
  const key = row.key;
  if (!data) return;
  const base = { key, title: row.title, item: row.item };
  const onSheet = () => host.sheet?.kind === 'show' && host.sheet.tab === row.kind && host.sheet.id === row.item; // this title's sheet is open
  host.arrRep = { ...base, state: 'busy', place };
  try { await arrCall(host.hass!, REPLACE_CMD[app], data); } catch (e) {
    // The sheet it was sent from may be closed by now: the card says it then, or nobody would know it failed.
    if (host.arrRep?.key === key) host.arrRep = { ...base, state: 'err', msg: arrMessage(app, e), place: place === 'sheet' && !onSheet() ? 'card' : place };
    return;
  }
  const done = { ...base, state: 'done' as const };
  host.arrRep = done;
  arrReloadSoon(host);
  window.setTimeout(() => { if (host.arrRep === done) host.arrRep = null; }, (window as Window & { __DASH_ARR_REPLACE_MS__?: number }).__DASH_ARR_REPLACE_MS__ ?? 8_000);
  if (place !== 'sheet' || !onSheet()) return;
  await host.updateComplete;
  requestAnimationFrame(() => { // queried: the confirm row is gone, so focus stays on the sheet (unless it has moved on)
    const at = host.shadowRoot?.activeElement;
    if (!at || at.tagName === 'DASH-MODAL') host.renderRoot.querySelector<HTMLElement>('.showsheet .x')?.focus();
  });
}

/** Kid-safe and locked: a grown-up's PIN first, then carry on (pinned: the PIN pad replaced the sheet). Otherwise now. */
export function gate(host: FamilyDashPanel, locked: boolean, then: (pinned: boolean) => void, e?: Event, kidMay?: (key: string) => boolean) {
  if (!locked || !host.kidSafe) { then(false); return; }
  openPad(host, e, undefined, kidMay ?? (() => false)); // no kidMay: grown-ups only
  host.padThen = then;
}

/** A locked Add says "PIN" when some PIN kid's own limit allows it, else "Grown-up". */
const lockWord = (host: FamilyDashPanel, cert: string | undefined, quality: Quality, dflt: Quality) =>
  (pinKids(host.hass!).some((k) => kidMayAdd(k.id, cert, quality, dflt)) ? 'PIN' : 'Grown-up');

/** Quality profiles and library folders, once a session. */
export async function loadArrMeta(host: FamilyDashPanel, app: ArrApp) {
  const h = host.hass!;
  const c = ADD_CMDS[app];
  await Promise.all([
    host.arrProfiles[app] ? null : arrCall(h, c.profiles).then((p) => { host.arrProfiles = { ...host.arrProfiles, [app]: records<Profile>(p) }; }).catch(() => {}),
    host.arrRoots[app] || !arrCanAdd(h, app) ? null
      : arrCall(h, c.roots).then((r) => { host.arrRoots = { ...host.arrRoots, [app]: records<RootFolder>(r).filter((x) => typeof x?.path === 'string') }; }).catch(() => {}),
    host.arrTags[app] || !(TAG_CMD[app] in (h.services?.rest_command ?? {})) ? null
      : arrCall(h, TAG_CMD[app]).then((t) => { host.arrTags = { ...host.arrTags, [app]: records<Tag>(t).filter((x) => Number.isInteger(x?.id) && typeof x?.label === 'string') }; }).catch(() => {}),
  ]);
}

/** The Add sheet. Opened fresh (the Media button) it forgets the last picks; `resume` (back from the PIN pad) keeps them. */
export function openArrAdd(host: FamilyDashPanel, tab: ArrTab, e?: Event, resume = false) {
  if (host.arrFound?.tab !== tab) { host.arrFound = null; host.arrAddQ = ''; }
  if (!resume) host.arrAddOpt = { monitor: 'firstSeason', when: 'released', quality: null, person: null, tags: {} };
  host.arrPop = null;
  host.openSheet({ kind: 'arradd', tab }, e);
  loadArrMeta(host, appOf(tab));
}

export async function arrLookup(host: FamilyDashPanel, tab: ArrTab) {
  const term = host.arrAddQ.trim().slice(0, 100);
  if (!term || addOff(host.arrHealth[appOf(tab)], !cutOff(host))) return; // HA4: nothing is sent while the app is down or the screen is cut off
  closePop(host, false);
  host.arrFound = { tab, list: host.arrFound?.tab === tab ? host.arrFound.list : null, busy: true, err: '' };
  try {
    const r = await arrCall(host.hass!, ADD_CMDS[appOf(tab)].lookup, { term });
    host.arrFound = { tab, list: visibleFound(foundVMs(tab, records(r)), host.arrHidden[tab]), busy: false, err: '' };
  } catch (e) { host.arrFound = { tab, list: null, busy: false, err: arrMessage(appOf(tab), e) }; }
}

/** The app's settings with HD's first-profile fallback filled in (to tell which tier an item is on). */
export function arrCfgEff(host: FamilyDashPanel, app: ArrApp): ArrAppCfg | undefined {
  const cfg = config.arr?.[app];
  const first = host.arrProfiles[app]?.[0]?.id;
  return cfg?.hd || !first ? cfg : { ...cfg, hd: first };
}

export async function arrAddOne(host: FamilyDashPanel, tab: ArrTab, f: FoundVM, opt: AddOpt) {
  const h = host.hass!;
  const app = appOf(tab);
  host.arrAdded = { ...host.arrAdded, [f.key]: { state: 'adding' } };
  await loadArrMeta(host, app);
  const cfg = config.arr?.[app];
  try {
    const data = addData(tab, f, {
      profile: profileFor(opt.quality, cfg, host.arrProfiles[app]),
      root: folderFor(cfg, opt.person, host.arrRoots[app]),
      monitor: opt.monitor, when: opt.when,
      tags: tagsToSend(namedTags(cfg, host.arrTags[app]), opt.tags),
    });
    await arrCall(h, ADD_CMDS[app].add, data);
    host.arrAdded = { ...host.arrAdded, [f.key]: { state: 'added' } };
    arrReloadSoon(host);
  } catch (e) {
    const m = String((e as Error)?.message ?? '');
    host.arrAdded = { ...host.arrAdded, [f.key]: { state: 'err', msg: /answered 400/.test(m) ? 'Couldn’t add it. It may already be there.' : arrMessage(app, e) } };
  }
}

/** The show sheet's HD / 4K: change its quality profile (new downloads use it). */
export async function arrSetQuality(host: FamilyDashPanel, vm: ShowVM, q: Quality) {
  const app = appOf(vm.kind);
  const cfg = config.arr?.[app];
  const profile = tiersFor(cfg).includes(q) ? profileFor(q, cfg, host.arrProfiles[app]) : undefined;
  const key = `${vm.kind}${vm.id}`;
  if (!profile) return;
  host.arrQual = { key, busy: true, msg: '' };
  try {
    await arrCall(host.hass!, ADD_CMDS[app].setProfile, vm.kind === 'tv' ? { series_id: vm.id, profile_id: profile } : { movie_id: vm.id, profile_id: profile });
    await host.loadArr(true);
    host.arrQual = { key, busy: false, msg: `Now ${QUALITY_LABEL[q]}. New downloads use it.` };
  } catch (e) { host.arrQual = { key, busy: false, msg: arrMessage(app, e) }; }
}

/** SD | HD | 4K, only the tiers given; one tier is just its label. */
export function qualSeg(host: FamilyDashPanel, tiers: Quality[], cur: Quality | null, pick: (q: Quality, e: Event) => void, busy = false, lock: (q: Quality) => boolean = () => host.kidSafe, radio = false): TemplateResult {
  if (tiers.length < 2) return html`<span class="qone" aria-label="Quality">${QUALITY_LABEL[tiers[0] ?? 'hd']}</span>`;
  return html`<div class="seg qual" role=${radio ? 'radiogroup' : 'group'} aria-label="Quality">${tiers.map((v) => html`<button class=${`q${v}`}
      role=${radio ? 'radio' : nothing} aria-checked=${radio ? (cur === v ? 'true' : 'false') : nothing} aria-pressed=${radio ? nothing : cur === v ? 'true' : 'false'} ?disabled=${busy} @click=${(e: Event) => { if (v !== cur) pick(v, e); }}>${lock(v) ? icon(mdiLockOutline) : nothing}${QUALITY_LABEL[v]}</button>`)}</div>`;
}

export function whoAv(host: FamilyDashPanel, w: { key: string; color: string; initial: string; picture?: string }): TemplateResult {
  return html`<span class="av wav" aria-hidden="true" style="background-color:${w.color};${w.picture ? `background-image:url('${w.picture}')` : ''}">${w.key ? (w.picture ? '' : w.initial) : icon(mdiHomeOutline)}</span>`;
}

/** Who an add is for when nothing was picked yet: the signed-in kid, else the default from Settings, else Family (''). */
export function arrDefaultPerson(host: FamilyDashPanel): string {
  return startPerson(config.arr?.person, host.kidActive ? host.kidBy : null, people(host.hass!).map(personKey));
}

export function sheetArrAdd(host: FamilyDashPanel, tab: ArrTab): TemplateResult {
  const f = host.arrFound?.tab === tab ? host.arrFound : null;
  const off = addOff(host.arrHealth[appOf(tab)], !cutOff(host));
  const note = addOffNote(host.arrHealth[appOf(tab)], !cutOff(host));
  return html`<div class="addsheet">
      <form class="addsearch" role="search" @submit=${(e: Event) => { e.preventDefault(); arrLookup(host, tab); }}>
        <input class="arrq" type="search" enterkeyhint="search" maxlength="100" aria-label=${tab === 'tv' ? 'Find a show' : 'Find a movie'}
          placeholder=${tab === 'tv' ? 'Find a show' : 'Find a movie'} .value=${host.arrAddQ} @input=${(e: Event) => { host.arrAddQ = (e.target as HTMLInputElement).value; }}>
        <button class="sbtn" type="submit" ?disabled=${off || !!f?.busy || !host.arrAddQ.trim()}>${icon(mdiMagnify)}Search</button>
      </form>
      ${note ? html`<p class="note addoffnote" role="status">${note}</p>` : nothing}
      ${f?.err ? html`<p class="note" role="status">${f.err}</p>` : nothing}
      ${f?.busy && !f.list ? html`<p class="muted">Searching…</p>` : f?.list && !f.list.length ? html`<p class="muted">Nothing found. Try fewer words.</p>` : nothing}
      <div class="found">${(f?.list ?? []).map((x) => foundRow(host, tab, x))}</div>
      ${host.arrPop?.tab === tab ? addPop(host, host.arrPop) : nothing}
      ${host.preview && previewBelongs(host.preview.key, { kind: 'arradd', tab }) ? html`<dash-preview open .src=${host.preview.src} .label=${host.preview.title} @previewclose=${host.closePreview}></dash-preview>` : nothing}
    </div>`;
}

/**
 * The Preview button, on a movie's page and on an Add result (v0.29): the same look in both. Movies only, and only while
 * the house hasn't turned previews off. It shows only when Preview can work: with no valid trailer, or with the house offline
 * (the browser, or Radarr not answering), there is no button at all (PM call, v0.29; a departure from D22 for Preview only).
 * The lock and the PIN are the Add rule (previewNeedsPin); after a PIN,
 * `reopen(true)` puts the sheet back before the window opens. `data-pv` is how closePreview finds the tapped button again.
 */
export function previewBtn(host: FamilyDashPanel, o: { key: string; title: string; trailerId?: string; cert?: string; reopen: (pinned: boolean) => void; before?: () => void }): TemplateResult | typeof nothing {
  if (config.arr?.preview === false) return nothing;
  const p = previewOf({ trailerId: o.trailerId, online: host.online, down: isDown(host.arrHealth.radarr), origin: location.origin, base: import.meta.env.DEV ? window.__DASH_PREVIEW_BASE__ : undefined });
  if (p.state !== 'ready') return nothing;
  const locked = previewNeedsPin({ kidSafe: host.kidSafe, cert: o.cert, kids: host.kidsNow });
  const tap = (e: Event) => {
    o.before?.();
    gate(host, locked, (pinned) => {
      o.reopen(pinned);
      host.preview = { key: o.key, src: p.src, title: o.title, since: host.now.getTime(), sinceReal: Date.now() };
    }, e, (key) => kidMayPreview(key, o.cert));
  };
  return html`<button class="previewbtn${locked ? ' locked' : ''}" data-pv=${o.key} @click=${tap}>${icon(locked ? mdiLockOutline : mdiPlay)}Preview</button>`;
}

export function foundRow(host: FamilyDashPanel, tab: ArrTab, x: FoundVM): TemplateResult {
  const a = host.arrAdded[x.key];
  const locked = host.kidSafe && !kidsMayAdd(x.cert, host.kidsNow);
  const dflt = defaultTier(config.arr?.quality, config.arr?.[appOf(tab)]);
  const act = x.inLib ? html`<span class="tag">In library</span>`
    : a?.state === 'added' ? html`<span class="tag added">Added ✓</span>`
    : html`<button class="sbtn addbtn ${locked ? 'locked' : ''}" ?disabled=${a?.state === 'adding' || addOff(host.arrHealth[appOf(tab)], !cutOff(host))} aria-haspopup="dialog"
          @click=${(e: Event) => openArrPop(host, tab, x, e)}>${a?.state === 'adding' ? 'Adding…' : locked ? html`${icon(mdiLockOutline)}${lockWord(host, x.cert, dflt, dflt)}` : 'Add'}</button>`;
  return html`<div class="frow">
      <span class="pimg tiny">${posterImg(x)}</span>
      <div class="ftxt"><b>${x.title}</b><small class="muted">${[x.year, x.sub].filter(Boolean).join(' · ')}</small>
        ${a?.state === 'err' ? html`<small class="ferr" role="status">${a.msg}</small>` : nothing}</div>
      <div class="fbar">
        <span class="rating ${x.cert ? '' : 'nr'}">${x.cert || 'Unrated'}</span>
        ${tab === 'mv' ? previewBtn(host, { key: `add${x.key}`, title: x.title, trailerId: x.trailer, cert: x.cert,
          before: () => closePop(host, false), reopen: (pinned) => { if (pinned) openArrAdd(host, tab, undefined, true); } }) : nothing}
        ${act}
      </div>
    </div>`;
}

export function openArrPop(host: FamilyDashPanel, tab: ArrTab, f: FoundVM, e: Event) {
  const app = appOf(tab);
  const cfg = config.arr?.[app];
  const m = host.arrAddOpt;
  const start = arrDefaultPerson(host);
  const opt = addDefaults(cfg, namedTags(cfg, host.arrTags[app]), { person: start, quality: config.arr?.quality },
    people(host.hass!).map(personKey), { person: m.person, monitor: m.monitor, when: m.when, quality: m.quality, tags: m.tags[tab] });
  host.arrPop = { tab, f, opt, start, btn: e.currentTarget as HTMLElement };
}

/** Close the popover (Cancel, a tap outside, Esc, a scroll). Cancel never changes what's remembered. */
export function closePop(host: FamilyDashPanel, refocus = true) {
  const pop = host.arrPop;
  if (!pop) return;
  for (const el of host.renderRoot.querySelectorAll<HTMLElement>('.addpop, .popcatch')) if (el.matches(':popover-open')) el.hidePopover();
  host.arrPop = null;
  const modal = host.renderRoot.querySelector('dash-modal');
  if (modal) modal.holdCancel = false;
  if (refocus && pop.btn.isConnected) requestAnimationFrame(() => pop.btn.focus());
}

/** Into the top layer (above the sheet): the catcher first (it takes the tap outside), then the popover, placed by its button. */
export function showPop(host: FamilyDashPanel) {
  const pop = host.renderRoot.querySelector<HTMLElement>('#addpop');
  const catcher = host.renderRoot.querySelector<HTMLElement>('.popcatch');
  if (!pop || !catcher || pop.matches(':popover-open')) return;
  catcher.showPopover();
  pop.showPopover();
  const modal = host.renderRoot.querySelector('dash-modal');
  if (modal) modal.holdCancel = true;
  placePop(host);
  pop.querySelector<HTMLElement>('button')?.focus();
}

/** Tablet: below its button, right edges lined up; above it when there's no room; beside it when neither fits; 8 px from every edge. The phone: a bottom sheet (CSS). */
export function placePop(host: FamilyDashPanel) {
  const pop = host.renderRoot.querySelector<HTMLElement>('#addpop');
  const btn = host.arrPop?.btn;
  if (!pop || !btn) return;
  if (matchMedia('(max-width: 760px)').matches) { pop.style.top = pop.style.left = ''; return; }
  const r = btn.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const clampX = (x: number) => Math.max(8, Math.min(innerWidth - 8 - w, x));
  const clampY = (y: number) => Math.max(8, Math.min(innerHeight - 8 - h, y));
  let top: number, left: number;
  if (r.bottom + 8 + h <= innerHeight - 8) { top = r.bottom + 8; left = clampX(r.right - w); }
  else if (r.top - 8 - h >= 8) { top = r.top - 8 - h; left = clampX(r.right - w); }
  else { // no room above or below (a short screen): beside it, so the button stays in sight
    top = clampY(r.top + r.height / 2 - h / 2);
    left = r.left - 8 - w >= 8 ? r.left - 8 - w : clampX(r.right + 8);
  }
  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;
}

/** Add in the popover: the lock is worked out now (adult mode may have ended), the picks are remembered, the popover goes, then the gate. */
export function popAdd(host: FamilyDashPanel, e: Event) {
  const pop = host.arrPop;
  if (!pop || addOff(host.arrHealth[appOf(pop.tab)], !cutOff(host))) return;
  const { tab, f, opt } = pop;
  const cfg = config.arr?.[appOf(tab)];
  const dflt = defaultTier(config.arr?.quality, cfg);
  const locked = addNeedsPin({ kidSafe: host.kidSafe, cert: f.cert, kids: host.kidsNow, quality: opt.quality, dflt });
  // The default is not remembered as a pick: Family shown before a kid signs in must not stick after they do, nor a kid after
  // idle ends their sign-in under the open popover. So compare with the default it opened with, not today's (I-066).
  const person = opt.person === pop.start ? null : opt.person;
  host.arrAddOpt = { monitor: opt.monitor, when: opt.when, quality: opt.quality, person, tags: { ...host.arrAddOpt.tags, [tab]: opt.tags } };
  closePop(host, false);
  gate(host, locked, (pinned) => { if (pinned) openArrAdd(host, tab, undefined, true); arrAddOne(host, tab, f, opt); }, e, (key) => kidMayAdd(key, f.cert, opt.quality, dflt));
}

export function addPop(host: FamilyDashPanel, pop: NonNullable<FamilyDashPanel['arrPop']>): TemplateResult {
  const { tab, f, opt } = pop;
  const app = appOf(tab);
  const cfg = config.arr?.[app];
  const dflt = defaultTier(config.arr?.quality, cfg);
  const set = (o: Partial<AddOpt>) => { if (host.arrPop) host.arrPop = { ...host.arrPop, opt: { ...host.arrPop.opt, ...o } }; };
  const locked = addNeedsPin({ kidSafe: host.kidSafe, cert: f.cert, kids: host.kidsNow, quality: opt.quality, dflt });
  const who = host.whoList();
  const named = chipTags(namedTags(cfg, host.arrTags[app]));
  const on = new Set(opt.tags);
  return html`<div class="popcatch" popover="manual" aria-hidden="true" @click=${() => closePop(host, true)}></div>
      <div id="addpop" class="addpop" popover="manual" role="dialog" aria-label=${`Add ${f.title}`}>
        <div class="pophead"><b>${f.title}</b><small class="muted">${[f.year, f.cert || 'Unrated'].filter(Boolean).join(' · ')}</small></div>
        ${who.length > 1 ? html`<div class="who" role="group" aria-labelledby="wholbl"><span id="wholbl" class="wholbl">For</span>${who.map((w) => html`<button class=${w.key ? 'wbtn' : 'wbtn fam'} aria-label=${w.key ? w.name : 'Family (shared)'} title=${w.name}
          aria-pressed=${opt.person === w.key ? 'true' : 'false'} @click=${() => set({ person: w.key })}>${whoAv(host, w)}${w.key ? nothing : w.name}</button>`)}</div>` : nothing}
        ${tab === 'tv'
        ? html`<div class="seg" role="group" aria-label="Which episodes">${MONITORS.map(([v, l]) => html`<button aria-pressed=${opt.monitor === v ? 'true' : 'false'} @click=${() => set({ monitor: v })}>${l}</button>`)}</div>`
        : html`<div class="seg" role="group" aria-label="When">${WHENS.map(([v, l]) => html`<button aria-pressed=${opt.when === v ? 'true' : 'false'} @click=${() => set({ when: v })}>${l}</button>`)}</div>`}
        ${qualSeg(host, tiersFor(cfg), opt.quality, (q) => set({ quality: q }), false, (q) => host.kidSafe && q !== dflt)}
        ${named.length ? html`<div class="tagchips" role="group" aria-label="Tags">${named.map((t) => html`<button class="tagchip" aria-pressed=${on.has(t.id) ? 'true' : 'false'}
          @click=${() => set({ tags: on.has(t.id) ? opt.tags.filter((x) => x !== t.id) : [...opt.tags, t.id] })}>${on.has(t.id) ? icon(mdiCheck) : nothing}${t.name}</button>`)}</div>` : nothing}
        <div class="popfoot">
          <button class="popcancel" @click=${() => closePop(host, true)}>Cancel</button>
          <button class="popadd ${locked ? 'locked' : ''}" ?disabled=${addOff(host.arrHealth[app], !cutOff(host))} @click=${(e: Event) => popAdd(host, e)}>${locked ? html`${icon(mdiLockOutline)}${lockWord(host, f.cert, opt.quality, dflt)}` : 'Add'}</button>
        </div>
      </div>`;
}
