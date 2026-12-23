// House chores in Rooms (v0.31.0; v0.31.1 adds the poll, First due on, several places, inline rows, export and import): the chore line on a room card, the chore-only cards, the room sheet's Chores side, All chores,
// Chore report, Manage chores, the edit form, the snooze prompt and the Done toast, as functions of the panel. v0.36.0 adds who a chore is for
// ("Who did it?", streak lines); its photos are screens/chores-photo.ts and its CSV is src/chores-csv.ts.
// Why one file: they share one view of the chores (ctx: the snapshot, the places and the sorted rows) and one set of writes (doAct),
// so a rule such as "view only on the kid-safe tablet" or "no action while the snapshot is stale" is written once.
// The rules themselves are src/chores.ts (pure); the calls are src/chores-api.ts. Nothing here renders when choresOn() is false (HA5).
import type { FamilyDashPanel } from '../panel';
import { chorePeople, meKey, pinKids } from '../kids';
import { html, nothing, type TemplateResult } from 'lit';
import {
  mdiAccountGroup, mdiAccountOutline, mdiAlarmSnooze, mdiAlertCircleOutline, mdiChartBar, mdiCheck, mdiCheckCircleOutline, mdiClose, mdiDebugStepOver,
  mdiFormatListChecks, mdiHomeOutline, mdiImageOutline, mdiMinus, mdiMinusCircleOutline, mdiPencilOutline, mdiPlus, mdiTextureBox,
  mdiChevronDown,
} from '@mdi/js';
import { config } from '../config';
import { addDays } from '../time';
import { house, sentence, type Floor } from '../discover';
import { categoryIcon, floorIcon } from '../icons';
import { adults, choresAlert, type AlertVM } from '../model';
import { mergeSection, SETTINGS_KEY } from '../settings';
import type { Chore, ChoreInput, ChoreReport, ChoresSnapshot, HistoryItem, WhereKind } from '../chores-types';
import {
  allChoresGroups, avgLateText, band, cardLine, catchAllMap, choreVMs, completion, dayText, defaultSnoozeDays, extraCards, extraFloorTabs,
  formError, hiddenUntilText, historyCsv, historyOutcome, ICON_KEYS, isVisible, makePlaceOf, OTHER_PLACE, pctText, pickCategory, placeName, plural,
  resolveHouseArea, roomCategories, snoozeError, snoozeUntil, stripText, whereFromValue, whereOptions, whereValue, STALE_MS, POLL_MS,
  buildExport, exportFileName, exportText, firstDueError, firstDueText, IMPORT_MAX_JSON, importedText, stoppedText, TOO_BIG_JSON, isOlderAnswer, planImport, pollKind, previewText, rowChanged, rowDraft, rowDueError, rowInput, rowNextDue, twoLetters,
  askPeople, asksWho, doneCredit, hasPeople, mayTick, NOT_LISTED, personName, streakLines, whoFilter,
  type ChorePerson, type ChoreVM, type ImportPlan, type PlaceCard, type RowDraft,
} from '../chores';
import {
  act, archiveChore, choresAvailable, choresStale, history, listChores, report as loadReportData, saveCategory, saveChore, socketUp, staleLine, subscribeChores,
  getPhoto, savePhoto, undo, updateSettings, type ChoreAction,
} from '../chores-api';
import { collectPhotos, EXPORT_PHOTOS_MAX, photoToSend, removedPhoto, type PhotoDraft } from '../chore-photo';
import { openPhoto, photoField, readPhoto } from './chores-photo';
import { csvTemplate, CSV_TEMPLATE_NAME, readChoresFile } from '../chores-csv';
import { haIcon, icon, kidUser, type Sheet } from './shared';

// ---------- state ----------

/** `grownUp`: the action Undo takes back needs a grown-up (all but Done). */
/** `person`: whose chore the Done was, so its Undo asks mayTick again. */
export interface Toast { id: number; text: string; undo?: number | string; grownUp?: boolean; person?: string | null; err?: boolean }
export interface FormDraft {
  id?: string; occ?: string; name: string; description: string; category_id: string; where: string;
  /** A new chore: every place ticked (one chore each) and the first due day; an edit keeps the single `where`. */
  places: string[]; first_due: string; person: string; photo: PhotoDraft; reading: number; reset_days: string; show_before_days: string; snooze_days: string; fixed: boolean; error: string; busy: boolean;
}
export interface ReportState { days: 30 | 90 | 365; data: ChoreReport | null; all: HistoryItem[] | null; busy: boolean; err: string }
/** What the chores screens keep on the panel (one object, replaced as a whole, so Lit sees every change). */
export interface ChoresUi {
  cat: string; roomCat: string; place: string; who: string | null; snoozed: boolean; next30: boolean; days: 30 | 90 | 365;
  report: ReportState | null; toast: Toast | null; leaving: string[]; snoozeN: string; form: FormDraft | null; busy: boolean;
  /** Manage chores: rows edited in place (only changed rows), and an import in preview, running or done. */
  rows: Record<string, RowDraft>; imp: { plan: ImportPlan | null; text: string; busy: boolean } | null;
  /** An export that is getting the photos: which one, of how many. */
  exp: { n: number; total: number } | null;
  /** Manage chores > Categories: icons picked and not saved yet, by category id ('new' for the new row). */
  catIcons: Record<string, string>;
}
export const newChoresUi = (): ChoresUi => ({ cat: 'all', roomCat: 'all', place: 'any', who: null, snoozed: false, next30: false, days: 90, report: null, toast: null, leaving: [], snoozeN: '1', form: null, busy: false, rows: {}, imp: null, exp: null, catIcons: {} });
const ui = (host: FamilyDashPanel, p: Partial<ChoresUi>) => { host.choresUi = { ...host.choresUi, ...p }; };

/** True when the House chores integration is loaded. Everything below is absent when it is not. */
export const choresOn = (host: FamilyDashPanel): boolean => !!host.hass && choresAvailable(host.hass);
const stale = (host: FamilyDashPanel) => choresStale(host.choresAt, Date.now(), !host.choresErr && (!host.hass || socketUp(host.hass)));
/** A button that writes is off while the snapshot is stale or a write is running. */
const off = (host: FamilyDashPanel) => stale(host) || host.choresUi.busy;
/** The adult's name for `by`: only when a grown-up unlocked the kid-safe tablet (else the server uses the login's name). */
const byName = (host: FamilyDashPanel): string | undefined => (host.adultBy ? adults(host.hass!).find((a) => a.id === host.adultBy)?.name
  : host.kidActive ? pinKids(host.hass!).find((k) => k.id === host.kidBy)?.name : undefined);
/** Done (and its Undo): grown-ups, and a signed-in PIN kid. Snooze, skip, edit and manage stay on canWrite. */
export const canTick = (host: FamilyDashPanel): boolean => host.canWrite || host.kidActive;
/** May this screen tick this chore: a grown-up any, a signed-in kid their own and the ones for anyone. */
const may = (host: FamilyDashPanel, c: { person?: string | null }) => mayTick(c, { canWrite: host.canWrite, kid: host.kidActive ? host.kidBy : null });
/** The person at this screen (kids.ts meKey). On the kid-safe login canWrite is true only while the grown-up's time runs. */
const me = (host: FamilyDashPanel): string | null => {
  const safe = !!kidUser(host.hass);
  return meKey(host.hass!, { kidSafe: safe, adult: safe && host.canWrite ? host.adultBy : null, kid: host.kidActive ? host.kidBy : null });
};
let folk: { h: unknown; hs: unknown; v: ChorePerson[] } | null = null;
/** chorePeople, worked out once for each `hass` (every row asks). */
function listed(host: FamilyDashPanel): ChorePerson[] {
  const h = host.hass!, hs = house(h);
  if (folk?.h !== h || folk.hs !== hs) folk = { h, hs, v: chorePeople(h) };
  return folk.v;
}
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

let staleTimer = 0;
/** Any good answer from the integration (a push, a poll or a write): the time moves on, the error clears, and the stale timer starts again. */
function fresh(host: FamilyDashPanel) {
  const was = stale(host);
  host.choresAt = Date.now();
  host.choresErr = '';
  clearTimeout(staleTimer);
  staleTimer = window.setTimeout(() => host.requestUpdate(), STALE_MS + 500);
  if (was) host.requestUpdate();
}
/** A snapshot replaces the last, unless it is an older answer of the same run of the integration (a restart starts `rev` again, so then it does replace). */
export function applySnap(host: FamilyDashPanel, s: ChoresSnapshot) {
  if (isOlderAnswer(host.chores, s)) return;
  host.chores = s;
  fresh(host);
}

let ask: (() => void) | null = null;
let wasUp = true;
/** The panel calls this when `hass` changes: a socket that was down and is up again asks for the list at once. */
export function choresHass(host: FamilyDashPanel) {
  const up = !host.hass || socketUp(host.hass);
  if (up && !wasUp) ask?.();
  wasUp = up;
}

/**
 * The live feed plus the poll. "Fresh" means the integration answered lately, not that something changed (it only pushes on a change), so
 * while the panel is open the list is asked for every 30 s, when the tab shows again and when the socket comes back. A failed ask keeps the
 * last snapshot and its time. A feed that failed (or dropped) leaves the poll to keep the screens fresh; the next page load subscribes again.
 * Returns the stop (timers and the feed).
 */
export function startChores(host: FamilyDashPanel): () => Promise<void> {
  let stopped = false, asking = false, off = () => {};
  const poll = async () => {
    const h = host.hass;
    if (stopped || asking || !h || !socketUp(h)) return;
    asking = true;
    try {
      const s = await listChores(h);
      if (!stopped) { if (pollKind(host.chores, s) === 'apply') applySnap(host, s); else fresh(host); }
    } catch { /* no answer: keep the last snapshot and its time; after 2 minutes the screens show it as stale (HA4) */ } finally { asking = false; }
  };
  const onVis = () => { if (!document.hidden) void poll(); };
  const timer = window.setInterval(onVis, POLL_MS);
  document.addEventListener('visibilitychange', onVis);
  ask = () => void poll();
  void subscribeChores(host.hass!, (s) => applySnap(host, s), (m) => { host.choresErr = m; void poll(); }).then((o) => { if (stopped) o(); else off = o; });
  return async () => { stopped = true; clearInterval(timer); clearTimeout(staleTimer); document.removeEventListener('visibilitychange', onVis); off(); ask = null; };
}

let toastTimer = 0;
let toastSeq = 0;
function toast(host: FamilyDashPanel, t: Omit<Toast, 'id'>) {
  const id = ++toastSeq;
  ui(host, { toast: { ...t, id } });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { if (host.choresUi.toast?.id === id) ui(host, { toast: null }); }, 8000);
}
/** An Error from chores-api already has plain words; anything else gets a general line. */
const why = (e: unknown) => (e instanceof Error ? e.message : 'Try again in a moment.');
const failed = (host: FamilyDashPanel, e: unknown) => toast(host, { text: why(e), err: true });

// ---------- what the screens know about the house and the chores ----------

interface AreaRef { id: string; name: string }
interface FloorRef { id: string; name: string; areas: AreaRef[] }
interface Ctx {
  snap: ChoresSnapshot; vms: ChoreVM[]; fl: FloorRef[]; loose: AreaRef[]; all: AreaRef[]; where: ReturnType<typeof whereOptions>;
  areaFloor: Record<string, string>; houseArea: string | null; name: (key: string) => string; cat: (id: string) => string;
}
let memo: { k: unknown[]; v: Ctx } | null = null;

/** The chores as view models plus the places they can be in, from the registries. Cached until the snapshot or the house changes. */
function ctx(host: FamilyDashPanel): Ctx | null {
  const snap = host.chores, h = host.hass;
  if (!snap || !h) return null;
  const hs = house(h);
  const k = [snap, h.areas, h.floors, hs, config.choresHouseArea];
  if (memo && memo.k.every((x, i) => x === k[i])) return memo.v;
  const reg = Object.entries(h.areas ?? {});
  const rooms = new Map(hs.floors.flatMap((f) => f.rooms.map((r) => [r.area, r.name] as const)));
  const label = (a: string) => rooms.get(a) ?? (config.names[a] ?? sentence(h.areas?.[a]?.name ?? a)).replace(/\s+general$/i, '');
  const floors = h.floors ?? {};
  const raw = Object.keys(floors).map((id) => ({ id, name: config.names[id] ?? sentence(floors[id].name), areas: reg.filter(([, a]) => a.floor_id === id).map(([a, r]) => ({ id: a, name: r.name })) }));
  const catchAll = catchAllMap(raw);
  const catchSet = new Set(Object.values(catchAll));
  const fl = raw.map((f) => ({ ...f, areas: f.areas.map((a) => ({ id: a.id, name: label(a.id) })) }));
  const loose = reg.filter(([, a]) => !a.floor_id || !floors[a.floor_id]).map(([a]) => ({ id: a, name: label(a) }));
  const all = [...fl.flatMap((f) => f.areas), ...loose];
  const areaFloor = Object.fromEntries(reg.map(([a, r]) => [a, r.floor_id && floors[r.floor_id] ? r.floor_id : '_other']));
  const houseArea = resolveHouseArea(config.choresHouseArea, all);
  const vms = choreVMs(snap, makePlaceOf({ houseArea, catchAll, areaIds: new Set(reg.map(([a]) => a)), floorIds: new Set(Object.keys(floors)) }));
  const v: Ctx = {
    snap, vms, fl, loose, all, areaFloor, houseArea,
    // A catch-all room is reached through its floor, so the Where list leaves it out.
    where: whereOptions(fl.map((f) => ({ ...f, areas: f.areas.filter((a) => !catchSet.has(a.id)) })), loose),
    name: (key) => placeName(key, fl, all), cat: (id) => snap.categories.find((c) => c.id === id)?.name ?? '',
  };
  memo = { k, v };
  return v;
}

/** Rooms' floor tabs: the house's, plus a tab for a floor that has chores but nothing else to show (in the registry's floor order). */
export function floorTabs(host: FamilyDashPanel): Floor[] {
  const h = host.hass!;
  const base = house(h).floors;
  const c = choresOn(host) ? ctx(host) : null;
  if (!c) return base;
  const ids = [...Object.keys(h.floors ?? {}), '_other'];
  const extra = extraFloorTabs(ids, base.map((f) => f.id), [...new Set(c.vms.map((v) => v.place))], c.areaFloor);
  if (!extra.length) return base;
  const made: Floor[] = extra.map((id) => (id === '_other' ? { id, name: 'Other rooms', rooms: [] } : { id, name: c.fl.find((f) => f.id === id)!.name, rooms: [], level: h.floors![id].level, icon: h.floors![id].icon }));
  return [...base, ...made].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

/** The chore-only cards for one floor tab (Whole floor, rooms with chores and no card, Whole house, Other rooms). */
export function tabExtras(host: FamilyDashPanel, f: Floor, tabs: Floor[]): PlaceCard[] {
  const c = ctx(host);
  if (!c || !choresOn(host)) return [];
  const keys = [...new Set(c.vms.map((v) => v.place))];
  const ref = f.id === '_other' ? { id: '_other', name: f.name, areas: c.loose } : c.fl.find((x) => x.id === f.id) ?? { id: f.id, name: f.name, areas: [] };
  const cards = extraCards(ref, f.rooms.map((r) => r.area), keys, tabs[0]?.id === f.id);
  if (tabs[tabs.length - 1]?.id === f.id && keys.includes(OTHER_PLACE)) cards.push({ key: OTHER_PLACE, name: 'Other rooms', sub: 'Pick a new place', kind: 'area-only' });
  return cards;
}

/** Does this floor tab show a chore line anywhere? Then its cards are taller (equal in the row). */
export function tabHasChores(host: FamilyDashPanel, f: Floor, tabs: Floor[]): boolean {
  const c = ctx(host);
  if (!c || !choresOn(host)) return false;
  const keys = new Set(c.vms.map((v) => v.place));
  return f.rooms.some((r) => keys.has(`area:${r.area}`)) || tabExtras(host, f, tabs).length > 0;
}

/** The count on a room sheet's Chores switch: the chores showing now (due, overdue or coming up). */
export function placeCount(host: FamilyDashPanel, key: string): number {
  return ctx(host)?.vms.filter((v) => v.place === key && isVisible(v)).length ?? 0;
}

/** Rooms' second bar: how many are late or due today ("2 late", "3 today"), nothing when clear. */
export function allCount(host: FamilyDashPanel): string {
  const c = ctx(host);
  if (!c) return '';
  const late = c.vms.filter((v) => v.bucket === 'overdue').length;
  const today = c.vms.filter((v) => v.bucket === 'today').length;
  return late ? `${late} late` : today ? `${today} today` : '';
}

/** The Now strip's chip: "3 chores overdue · 2 due today" (null when none, or when the kid-safe or phone has no Rooms to open). */
export function choresStrip(host: FamilyDashPanel): AlertVM | null {
  const c = choresOn(host) ? ctx(host) : null;
  const t = c && stripText(c.vms);
  return t && house(host.hass!).floors.length ? choresAlert(t) : null;
}

// ---------- writes ----------

/**
 * Done, Skip, Snooze or Restart on one open occurrence. Done takes mayTick, the rest a grown-up; never while stale, one at a time.
 * `picked` is the answer to "Who did it?" (null: Someone else). Returns true when it went through. Done fades the row for 200 ms first
 * (not under reduced motion).
 */
export async function doAct(host: FamilyDashPanel, occ: string, action: ChoreAction, o: { days?: number; picked?: string | null } = {}): Promise<boolean> {
  const c = ctx(host);
  const vm = c?.vms.find((v) => v.occ.id === occ);
  if (!c || !vm || !(action === 'done' ? may(host, vm.chore) : host.canWrite) || off(host)) return false;
  ui(host, { busy: true });
  try {
    const credit = action === 'done' ? doneCredit(c.snap, vm.chore, listed(host), me(host), o.picked) : {};
    const r = await act(host.hass!, occ, action, { days: o.days, person: credit.person, by: credit.by ?? byName(host) });
    if (action === 'done' && !reduced()) { ui(host, { leaving: [occ] }); await new Promise((res) => window.setTimeout(res, 200)); }
    applySnap(host, r.snapshot);
    const next = r.snapshot.open.find((x) => x.chore_id === vm.chore.id);
    const n = vm.chore.name;
    const text = action === 'done' ? `${n} done. Next due ${next ? dayText(next.due) : 'soon'}.`
      : action === 'skip' ? `${n} skipped this time. Next due ${next ? dayText(next.due) : 'soon'}.`
      : action === 'restart' ? `${n} schedule restarted. Due ${next ? dayText(next.due) : 'soon'}.`
      : `${n} snoozed until ${next?.snoozed_until ? dayText(next.snoozed_until) : 'later'}.`;
    toast(host, { text, undo: r.action_id, grownUp: action !== 'done', person: vm.chore.person });
    return true;
  } catch (e) { failed(host, e); return false; } finally { ui(host, { busy: false, leaving: [] }); }
}

/** Undo takes the same permission as what it takes back, asked now: the toast outlives Lock and the end of a sign-in. */
const mayUndo = (host: FamilyDashPanel, t: Toast) => t.undo !== undefined && (t.grownUp ? host.canWrite : may(host, t));

/** Undo for the 8 s the toast shows (the server allows 120 s). */
async function undoLast(host: FamilyDashPanel) {
  const t = host.choresUi.toast;
  if (t?.undo === undefined || !mayUndo(host, t) || host.choresUi.busy) return;
  ui(host, { toast: null, busy: true });
  try { applySnap(host, (await undo(host.hass!, t.undo)).snapshot); toast(host, { text: 'Undone.' }); }
  catch (e) { failed(host, e); } finally { ui(host, { busy: false }); }
}

// ---------- one chore line, one row ----------

/** A tap on a tick: someone else's chore asks who did it first. */
function done(host: FamilyDashPanel, vm: ChoreVM, e: Event) {
  if (!host.canWrite || !asksWho(vm.chore, me(host))) { void doAct(host, vm.occ.id, 'done'); return; }
  ui(host, { toast: null }); // a toast would cover the buttons
  host.openSheet({ kind: 'whodid', occ: vm.occ.id, back: host.sheet ?? undefined }, e);
}
/** The tick, or an empty place of its size where this kid may not tick, so the row's words stay in line. */
const tick = (host: FamilyDashPanel, vm: ChoreVM) => (may(host, vm.chore)
  ? html`<button class="ch-tick" aria-label=${`Mark ${vm.chore.name} done`} ?disabled=${off(host)} @click=${(e: Event) => done(host, vm, e)}>${icon(mdiCheck)}</button>`
  : html`<span class="ch-notick" aria-hidden="true"></span>`);

const pill = (vm: ChoreVM) => html`<span class="ch-pill ${vm.tone}">${vm.badge}</span>`;

/** Opens a place's sheet on Chores: its room sheet when the room has a card, else the chore-only sheet. */
export function openPlace(host: FamilyDashPanel, key: string, e?: Event) {
  ui(host, { roomCat: 'all' });
  const area = key.startsWith('area:') ? key.slice(5) : '';
  const room = area && house(host.hass!).floors.some((f) => f.rooms.some((r) => r.area === area));
  host.openSheet(room ? { kind: 'room', area, tab: 'chores' } : { kind: 'place', key }, e);
}

/** The foot of a room card: the top chore with its tick, its badge and "+N more", or when the next one shows. Nothing when the place has no chores. */
export function choreLine(host: FamilyDashPanel, key: string): TemplateResult | typeof nothing {
  const c = ctx(host);
  if (!c || !choresOn(host) || !c.vms.some((v) => v.place === key)) return nothing;
  const { top, more, next } = cardLine(c.vms, key);
  const open = (e: Event) => openPlace(host, key, e);
  if (!top) return html`<div class="ch-line"><button class="ch-open none" @click=${open}>No chores due${next ? ` · ${next}` : ''}</button></div>`;
  return html`<div class="ch-line">${canTick(host) ? tick(host, top) : nothing}
    <button class="ch-open" @click=${open}><b>${top.chore.name}</b><span class="ch-sum">${pill(top)}${hasPeople(c.snap) && top.chore.person ? html`<span class="ch-pn">${personName(listed(host), top.chore.person)}</span>` : nothing}${more ? html`<span class="ch-more num">+${more} more</span>` : nothing}</span></button></div>`;
}

/** A card for a place that has chores and no controls: Whole floor, Whole house, a room with no card, Other rooms. */
export function renderChoreCard(host: FamilyDashPanel, card: PlaceCard): TemplateResult {
  const c = ctx(host)!;
  const extra = c.vms.filter((v) => v.place === card.key && isVisible(v)).slice(1, 4);
  return html`<section class="card room ch-only" aria-label=${card.name}>
      <button class="hd rhead" aria-label=${`${card.name}: all the chores here`} @click=${(e: Event) => openPlace(host, card.key, e)}><h2>${card.name}</h2><span class="ch-sub">${card.sub}</span></button>
      ${extra.map((v) => html`<p class="ch-extra"><b>${v.chore.name}</b>${pill(v)}</p>`)}
      <p class="muted ch-note">Chores only.</p>
      ${choreLine(host, card.key)}
    </section>`;
}

const staleBanner = (host: FamilyDashPanel) => (host.chores || host.choresErr) && stale(host)
  ? html`<p class="ch-stale" role="status">${staleLine(host.choresAt, Date.now())}</p>` : nothing;

function viewOnly(host: FamilyDashPanel): TemplateResult | typeof nothing {
  if (host.canWrite || !kidUser(host.hass)) return nothing;
  const own = !!host.chores && hasPeople(host.chores) && host.chores.chores.some((c) => c.person);
  return html`<p class="ch-stale" role="status">${host.kidActive ? `${own ? 'You can tick your own chores and the ones for anyone.' : 'You can tick chores done.'} Changing them needs a grown-up’s PIN.`
    : pinKids(host.hass!).length ? 'View only. Enter your PIN to tick chores done.' : 'View only. A grown-up’s PIN unlocks changing chores.'}</p>`;
}

/** One chore row: tick, name and badge, who and what it is, and Snooze, Skip, Edit. The kid-safe tablet gets the words only. */
function row(host: FamilyDashPanel, c: Ctx, vm: ChoreVM, withPlace = false): TemplateResult {
  const ro = !canTick(host);
  const n = vm.chore.name;
  const btn = (label: string, spoken: string, ic: string, fn: (e: Event) => void) => html`<button class="ch-ibtn" aria-label=${spoken} title=${label} ?disabled=${off(host)} @click=${fn}>${icon(ic)}</button>`;
  const hidden = vm.bucket === 'snoozed' || vm.bucket === 'later';
  // First of the icon buttons, for everyone who sees the row: the wall tablet and kids too.
  const photo = hasPeople(c.snap) && vm.chore.photo
    ? html`<button class="ch-ibtn ch-photo" aria-label=${`See how ${n} should look`} title="Photo" @click=${(e: Event) => openPhoto(host, e, vm.chore.id)}>${icon(mdiImageOutline)}</button>` : nothing;
  return html`<div class="ch-row ${ro ? 'ro' : ''} ${photo === nothing ? '' : 'ph'} ${hidden ? 'dim' : ''} ${host.choresUi.leaving.includes(vm.occ.id) ? 'leaving' : ''}">
      ${ro ? nothing : tick(host, vm)}
      <div class="ch-main">
        <div class="ch-t"><b>${n}</b>${pill(vm)}</div>
        <div class="ch-meta">${hasPeople(c.snap) && vm.chore.person ? `${personName(listed(host), vm.chore.person)} · ` : nothing}${icon(categoryIcon(vm.cat?.icon), 'i ch-ci')}${vm.cat?.name ?? ''} · ${withPlace
    ? html`<button class="ch-link" @click=${(e: Event) => openPlace(host, vm.place, e)}>${c.name(vm.place)}</button> · ` : nothing}${vm.every}${vm.chore.description ? ` · ${vm.chore.description}` : ''}</div>
      </div>
      ${!host.canWrite && photo === nothing ? nothing : html`<div class="ch-acts">${photo}
        ${host.canWrite ? html`${btn('Snooze', `Snooze ${n}`, mdiAlarmSnooze, (e) => openSnooze(host, e, vm))}
        ${btn('Skip this time', `Skip ${n} this time`, mdiDebugStepOver, () => doAct(host, vm.occ.id, 'skip'))}
        ${btn('Edit', `Edit ${n}`, mdiPencilOutline, (e) => openForm(host, e, { id: vm.chore.id }))}` : nothing}</div>`}
    </div>`;
}

const seg = (label: string, items: Array<[string, string]>, sel: string, pick: (id: string) => void) =>
  html`<div class="seg" role="group" aria-label=${label}>${items.map(([id, name]) => html`<button aria-pressed=${id === sel ? 'true' : 'false'} @click=${() => pick(id)}>${name}</button>`)}</div>`;

// ---------- the room sheet's Chores side, and chore-only places ----------

/** Everything due in one place, by category, with + Add for grown-ups. */
export function choresSide(host: FamilyDashPanel, key: string): TemplateResult {
  const c = ctx(host);
  if (!c) return html`<p class="muted">${host.choresErr || 'Loading chores…'}</p>`;
  const cats = roomCategories(c.vms, key);
  const sel = pickCategory(cats, host.choresUi.roomCat);
  const rows = c.vms.filter((v) => v.place === key && (sel === 'all' || v.chore.category_id === sel));
  const mine = c.vms.some((v) => v.place === key);
  return html`<div class="ch-side">
      ${staleBanner(host)}${viewOnly(host)}
      ${mine || host.canWrite ? html`<div class="ch-bar">
        ${seg('Category', [['all', 'All'], ...cats.map((id) => [id, c.cat(id)] as [string, string])], sel, (id) => ui(host, { roomCat: id }))}
        ${host.canWrite ? html`<button class="addbtn ch-add" aria-label="Add a chore here" ?disabled=${off(host)} @click=${(e: Event) => openForm(host, e, { place: key })}>${icon(mdiPlus)}Add</button>` : nothing}
      </div>` : nothing}
      <div>${rows.map((v) => row(host, c, v))}
        ${rows.length ? nothing : html`<p class="muted ch-none">No chores in ${key.startsWith('area:') ? 'this room' : 'this place'}${sel === 'all' ? '' : ' for this category'}.</p>`}</div>
      ${rows.some((v) => v.bucket === 'snoozed' || v.bucket === 'later') ? html`<p class="muted ch-note">Hidden chores show greyed with the day they appear.</p>` : nothing}
    </div>`;
}

export function placeLabel(host: FamilyDashPanel, key: string): string {
  const c = ctx(host);
  if (!c) return 'Chores';
  return key.startsWith('floor:') ? `Whole floor · ${c.name(key)}` : c.name(key);
}
export const sheetPlace = (host: FamilyDashPanel, key: string): TemplateResult => html`<div class="roomsheet">${choresSide(host, key)}</div>`;

// ---------- All chores ----------

export function renderAllChores(host: FamilyDashPanel): TemplateResult {
  const c = ctx(host);
  if (!c) return html`<section class="card"><p class="muted">${host.choresErr || 'Loading chores…'}</p></section>`;
  const u = host.choresUi;
  const present = c.snap.categories.filter((k) => c.vms.some((v) => v.chore.category_id === k.id)).sort((a, b) => a.sort - b.sort);
  const cat = present.some((k) => k.id === u.cat) ? u.cat : 'all';
  const people = hasPeople(c.snap) ? listed(host) : null;
  // Until a pick, it starts on whoever is at this screen; the panel drops the pick when that changes.
  const who = people ? whoFilter(u.who, me(host), people.map((p) => p.key)) : 'all';
  const groups = allChoresGroups(c.vms, { cat, place: u.place, who, snoozed: u.snoozed, next30: u.next30 });
  const streaks = streakLines(c.snap, listed(host));
  const tog = (label: string, on: boolean, fn: () => void) => html`<button aria-pressed=${on ? 'true' : 'false'} @click=${fn}>${label}</button>`;
  return html`${staleBanner(host)}${viewOnly(host)}
      <div class="ch-filters">
        ${seg('Category', [['all', 'All'], ...present.map((k) => [k.id, k.name] as [string, string])], cat, (id) => ui(host, { cat: id }))}
        <label class="ch-sel">Room<select @change=${(e: Event) => ui(host, { place: (e.target as HTMLSelectElement).value })}>
          <option value="any" ?selected=${u.place === 'any'}>Any room</option>
          ${c.where.map((o) => (o.divider ? html`<option disabled>──────────</option>` : html`<option value=${o.value} ?selected=${u.place === o.value}>${o.indent ? '\u00a0\u00a0\u00a0\u00a0' : ''}${o.label}</option>`))}
        </select></label>
        ${people ? html`<label class="ch-sel">Who<select @change=${(e: Event) => ui(host, { who: (e.target as HTMLSelectElement).value })}>
          <option value="all" ?selected=${who === 'all'}>Everyone</option>
          ${people.map((p) => html`<option value=${p.key} ?selected=${who === p.key}>${p.name}</option>`)}
          <option value="none" ?selected=${who === 'none'}>For anyone</option>
        </select></label>` : nothing}
        <div class="seg">${tog('Include snoozed', u.snoozed, () => ui(host, { snoozed: !u.snoozed }))}${tog('Next 30 days', u.next30, () => ui(host, { next30: !u.next30 }))}</div>
        ${host.canWrite ? html`<button class="ch-btn ch-manage" ?disabled=${off(host)} @click=${(e: Event) => host.openSheet({ kind: 'chores' }, e)}>Manage chores</button>` : nothing}
      </div>
      ${streaks.length ? html`<ul class="ch-streaks" aria-label="On time in a row">${streaks.map((x) => html`<li class="num">${x.name} · ${x.words}</li>`)}</ul>` : nothing}
      ${groups.map((g) => html`<section class="card" aria-label=${g.title}>
        <div class="ch-gh"><h2>${g.title}</h2><span class="num muted">${g.rows.length}</span></div>${g.rows.map((v) => row(host, c, v, true))}</section>`)}
      ${groups.length ? nothing : html`<section class="card"><p class="muted">${c.vms.length ? 'Nothing due here. Try another filter or turn on Next 30 days.' : 'No chores yet.'}</p></section>`}`;
}

// ---------- Chore report ----------

const KINDS = (k: WhereKind, id: string | null) => (k === 'house' ? 'house' : `${k}:${id}`);

/** Open the report tab: the panel shows it, and the numbers come from the integration for the chosen period. */
export function openReport(host: FamilyDashPanel, days: 30 | 90 | 365 = host.choresUi.days) {
  host.floor = '_report';
  ui(host, { days });
  void loadReport(host, days);
}

async function loadReport(host: FamilyDashPanel, days: 30 | 90 | 365) {
  ui(host, { report: { days, data: host.choresUi.report?.days === days ? host.choresUi.report.data : null, all: null, busy: true, err: '' } });
  try {
    const data = await loadReportData(host.hass!, days);
    if (host.choresUi.report?.days === days) ui(host, { report: { days, data, all: null, busy: false, err: '' } });
  } catch (e) {
    if (host.choresUi.report?.days === days) ui(host, { report: { days, data: null, all: null, busy: false, err: why(e) } });
  }
}

async function allHistory(host: FamilyDashPanel): Promise<HistoryItem[] | null> {
  const r = host.choresUi.report;
  if (!r?.data) return null;
  if (r.all) return r.all;
  try {
    const all = await history(host.hass!, { since: r.data.since, limit: 2000 });
    ui(host, { report: { ...host.choresUi.report!, all } });
    return all;
  } catch (e) { failed(host, e); return null; }
}

async function downloadCsv(host: FamilyDashPanel) {
  const c = ctx(host);
  const items = (await allHistory(host)) ?? host.choresUi.report?.data?.history;
  if (!c || !items) return;
  saveFile(historyCsv(items, { category: c.cat, place: (h) => c.name(KINDS(h.where_kind, h.where_id)) }), 'text/csv', 'chore-history.csv');
}

/** Hands text to the browser as a download (client side only). */
function saveFile(text: string, type: string, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const BAND_ICON = { hi: mdiCheckCircleOutline, mid: mdiMinusCircleOutline, lo: mdiAlertCircleOutline, none: '' };

export function renderReport(host: FamilyDashPanel): TemplateResult {
  const c = ctx(host);
  const s = host.choresUi.report;
  const periods: Array<[string, string]> = [['30', '30 days'], ['90', '90 days'], ['365', '12 months']];
  const bar = seg('Period', periods, String(s?.days ?? host.choresUi.days), (d) => openReport(host, Number(d) as 30 | 90 | 365));
  if (!c || !s?.data) return html`${staleBanner(host)}${bar}<section class="card"><p class="muted">${s?.err || (c ? 'Loading the report…' : host.choresErr || 'Loading chores…')}</p></section>`;
  const r = s.data;
  const name = (id: string) => c.snap.chores.find((x) => x.id === id)?.name ?? 'A removed chore';
  const where = (id: string) => { const x = c.snap.chores.find((y) => y.id === id); return x ? c.name(KINDS(x.where_kind, x.where_id)) : ''; };
  const whose = (id: string) => (hasPeople(c.snap) ? personName(listed(host), c.snap.chores.find((y) => y.id === id)?.person) : '');
  const comp = completion(r);
  const tiles: Array<[string, string, string]> = [
    ['Done', String(r.done), 'in the period'], ['On time', pctText(r.on_time, r.done), 'of the chores done'], ['Completion', comp === null ? '—' : `${comp}%`, 'done of everything due'],
    ['Overdue now', String(r.overdue_now), 'open and past due'], ['Skipped', String(r.skipped), 'not counted as done'], ['Average lateness', avgLateText(r.avg_late_days), 'when done late'],
  ];
  const cats = c.snap.categories.filter((k) => r.grid.some((g) => g.by_category[k.id]?.total)).sort((a, b) => a.sort - b.sort);
  const cell = (x: { ok: number; total: number } | undefined) => {
    const b = band(x?.ok ?? 0, x?.total ?? 0);
    return html`<span class="ch-b ${b}">${b === 'none' ? '—' : html`${icon(BAND_ICON[b], 'i ch-bi')}${pctText(x!.ok, x!.total)}`}</span>`;
  };
  const list = (title: string, items: TemplateResult[], none: string) => html`<section class="card" aria-label=${title}><h2 class="ch-h">${title}</h2>${items.length ? items : html`<p class="muted">${none}</p>`}</section>`;
  const li = (a: string, b: string, end: TemplateResult | string) => html`<div class="ch-li"><span><b>${a}</b>${b ? html` <span class="muted">· ${b}</span>` : nothing}</span>${end}</div>`;
  const rows = s.all ?? r.history;
  const streaks = streakLines(c.snap, listed(host));
  return html`${staleBanner(host)}${bar}
      <div class="ch-tiles">${tiles.map(([l, v, n]) => html`<div class="card ch-tile"><p class="ch-tl">${l}</p><p class="ch-tv num">${v}</p><p class="ch-tl">${n}</p></div>`)}</div>
      <section class="card" aria-labelledby="ch-grid-h"><h2 id="ch-grid-h" class="ch-h">Done on time, by room and category</h2>
        <div class="ch-scroll"><table class="ch-table"><thead><tr><th scope="col">Room</th>${cats.map((k) => html`<th scope="col">${k.name}</th>`)}<th scope="col">All</th></tr></thead>
          <tbody>${r.grid.map((g) => html`<tr><th scope="row">${c.name(KINDS(g.where_kind, g.where_id))}</th>${cats.map((k) => html`<td>${cell(g.by_category[k.id])}</td>`)}<td>${cell(g.all)}</td></tr>`)}</tbody></table></div></section>
      <div class="ch-lists">
        ${list('Overdue now', r.overdue.map((x) => li(name(x.chore_id), [where(x.chore_id), whose(x.chore_id)].filter(Boolean).join(' · '), html`<span class="ch-pill alert">${plural(x.days_late, 'day')} late</span>`)), 'Nothing overdue.')}
        ${list('Most snoozed', r.most_snoozed.map((x) => li(name(x.chore_id), where(x.chore_id), html`<span class="ch-pill soon">${plural(x.count, 'snooze')}</span>`)), 'No snoozes in this period.')}
        ${list('Recently skipped', r.recent_skips.map((x) => li(name(x.chore_id), where(x.chore_id), html`<span class="muted">${dayText(x.closed_on)}</span>`)), 'Nothing skipped.')}
        ${list('Who did it', r.who.map((x) => li(x.by, '', html`<b class="num">${plural(x.done, 'chore')}</b>`)), 'Nobody yet.')}
        ${streaks.length ? html`<section class="card" aria-label="On time in a row"><h2 class="ch-h">On time in a row</h2><p class="muted ch-note">Now, not only this period.</p>
          ${streaks.map((x) => li(x.name, '', html`<span class="num">${x.words}</span>`))}</section>` : nothing}
      </div>
      <section class="card" aria-labelledby="ch-hist-h"><div class="ch-gh"><h2 id="ch-hist-h">History</h2>
        <button class="ch-btn" @click=${() => downloadCsv(host)}>Download CSV</button></div>
        <div class="ch-scroll"><table class="ch-table"><thead><tr><th scope="col">Closed</th><th scope="col">Chore</th><th scope="col">Room</th><th scope="col">Outcome</th><th scope="col">By</th></tr></thead>
          <tbody>${rows.map((x) => { const o = historyOutcome(x); return html`<tr><td class="num">${dayText(x.closed_on)}</td><th scope="row">${x.chore_name}</th><td>${c.name(KINDS(x.where_kind, x.where_id))}</td><td><span class="ch-b ${o.tone}">${o.text}</span></td><td>${x.by ?? ''}</td></tr>`; })}</tbody></table></div>
        ${s.all ? nothing : html`<button class="ch-btn ch-showall" @click=${() => allHistory(host)}>Show all</button>`}</section>`;
}

// ---------- the snooze prompt ----------

export function openSnooze(host: FamilyDashPanel, e: Event | undefined, vm: ChoreVM) {
  if (!host.canWrite) return;
  ui(host, { snoozeN: String(defaultSnoozeDays(vm.chore)), toast: null }); // a toast would cover the buttons
  host.openSheet({ kind: 'snooze', occ: vm.occ.id, back: host.sheet ?? undefined }, e);
}

export function snoozeLabel(host: FamilyDashPanel, occ: string): string {
  const vm = ctx(host)?.vms.find((v) => v.occ.id === occ);
  return vm ? `Snooze ${vm.chore.name}` : 'Snooze';
}

export function sheetSnooze(host: FamilyDashPanel, occ: string): TemplateResult {
  const c = ctx(host);
  const vm = c?.vms.find((v) => v.occ.id === occ);
  if (!c || !vm) return html`<p class="muted">That chore is no longer in the list.</p>`;
  const raw = host.choresUi.snoozeN;
  const n = Number(raw);
  const err = snoozeError(n);
  const set = (v: number) => ui(host, { snoozeN: String(Math.min(365, Math.max(1, v))) });
  return html`<div class="ch-snooze">${staleBanner(host)}
      <p>How many days?</p>
      <div class="ch-step">
        <button class="ch-btn sq" aria-label="One day fewer" @click=${() => set((Number.isInteger(n) ? n : 1) - 1)}>${icon(mdiMinus)}</button>
        <input class="ch-in num" type="number" min="1" max="365" inputmode="numeric" aria-label="Days to snooze" .value=${raw} @input=${(e: Event) => ui(host, { snoozeN: (e.target as HTMLInputElement).value })}>
        <button class="ch-btn sq" aria-label="One day more" @click=${() => set((Number.isInteger(n) ? n : 0) + 1)}>${icon(mdiPlus)}</button>
        <span class="muted">${n === 1 ? 'day' : 'days'}</span></div>
      <div class="ch-chips">${[1, 3, 7].map((d) => html`<button class="ch-btn" aria-pressed=${n === d ? 'true' : 'false'} @click=${() => set(d)}>${d} ${d === 1 ? 'day' : 'days'}</button>`)}</div>
      <p role="status">${err ? err : html`<b>${hiddenUntilText(snoozeUntil(c.snap.today, vm.occ.due, n))}</b>. The due date stays ${dayText(vm.occ.due)}, so the report still sees it as late.`}</p>
      <div class="ch-foot"><button class="ch-btn" @click=${() => host.closeSheet()}>Cancel</button>
        <button class="ch-btn ch-go" ?disabled=${!!err || off(host)} @click=${async () => { if (await doAct(host, occ, 'snooze', { days: n })) host.closeSheet(); }}>Snooze</button></div></div>`;
}

// ---------- "Who did it?" (v0.36.0) ----------

/** One button per person, then Someone else (a guest, a hidden person: no streak moves). Closing it changes nothing. */
export function sheetWhoDid(host: FamilyDashPanel, occ: string): TemplateResult {
  const c = ctx(host);
  const vm = c?.vms.find((v) => v.occ.id === occ);
  if (!c || !vm) return html`<p class="muted">That chore is no longer in the list.</p>`;
  // The sheet closes first, so the row fades where the person tapped its tick.
  const pick = (picked: string | null) => { host.closeSheet(); void doAct(host, occ, 'done', { picked }); };
  return html`<div class="ch-whodid">${staleBanner(host)}
      <p><b>${vm.chore.name}</b></p>
      <div class="ch-wholist">${askPeople(listed(host), vm.chore.person, me(host)).map((p) => html`<button class="ch-btn ch-n48" ?disabled=${off(host)} @click=${() => pick(p.key)}>
        <span class="av" style="background:${p.color}" aria-hidden="true">${p.initial}</span>${p.name}</button>`)}
        <button class="ch-btn ch-n48" ?disabled=${off(host)} @click=${() => pick(null)}>Someone else</button></div></div>`;
}

// ---------- the edit and add form ----------

const whereOf = (place?: string) => (place && /^(area|floor):/.test(place) ? place : 'house');

export function openForm(host: FamilyDashPanel, e: Event | undefined, o: { id?: string; place?: string } = {}) {
  const c = ctx(host);
  if (!c || !host.canWrite) return;
  const ch = o.id ? c.snap.chores.find((x) => x.id === o.id) : undefined;
  ui(host, { toast: null, form: {
    id: ch?.id, occ: c.snap.open.find((x) => x.chore_id === ch?.id)?.id, name: ch?.name ?? '', description: ch?.description ?? '',
    category_id: ch?.category_id ?? c.snap.categories[0]?.id ?? '', where: ch ? whereValue(ch) : whereOf(o.place),
    places: ch ? [] : [whereOf(o.place)], first_due: '', person: ch?.person ?? '', photo: { kind: 'keep' }, reading: 0,
    reset_days: String(ch?.reset_days ?? 7), show_before_days: String(ch?.show_before_days ?? 0), snooze_days: String(ch?.snooze_days ?? 1),
    fixed: ch?.fixed_schedule ?? false, error: '', busy: false,
  } });
  host.openSheet({ kind: 'chore', id: o.id, place: o.place, back: host.sheet ?? undefined }, e);
}

export const formTitle = (host: FamilyDashPanel): string => (host.choresUi.form?.id ? `Edit ${host.choresUi.form.name || 'chore'}` : 'Add chore');

const setForm = (host: FamilyDashPanel, p: Partial<FormDraft>) => { if (host.choresUi.form) ui(host, { form: { ...host.choresUi.form, ...p } }); };
let pickSeq = 0;
/** Reads the picked file into the form. A later pick, or a form opened since, makes this answer too late. */
async function pickPhoto(host: FamilyDashPanel, file: File) {
  const n = ++pickSeq;
  setForm(host, { reading: n, error: '' });
  const r = await readPhoto(file);
  if (host.choresUi.form?.reading !== n) return;
  setForm(host, 'data' in r ? { reading: 0, photo: { kind: 'new', data: r.data } } : { reading: 0, error: r.error });
}

/** <option>s for Who: Anyone, the people, and a kept person who is no longer listed (so saving something else never drops them). */
const whoOpts = (host: FamilyDashPanel, sel: string) => {
  const list = listed(host);
  return [{ key: '', name: 'Anyone' }, ...list, ...(sel && !list.some((p) => p.key === sel) ? [{ key: sel, name: NOT_LISTED }] : [])]
    .map((p) => html`<option value=${p.key} ?selected=${p.key === sel}>${p.name}</option>`);
};
const formInput = (d: FormDraft, where: string): Partial<ChoreInput> => ({
  name: d.name, description: d.description, category_id: d.category_id, ...whereFromValue(where), reset_days: Number(d.reset_days),
  show_before_days: Number(d.show_before_days === '' ? 0 : d.show_before_days), snooze_days: Number(d.snooze_days === '' ? 0 : d.snooze_days), fixed_schedule: d.fixed,
});

async function saveForm(host: FamilyDashPanel) {
  const d = host.choresUi.form, c = ctx(host);
  if (!d || !c || d.busy || d.reading) return;
  const where = d.id ? [d.where] : d.places;
  const input = formInput(d, where[0] ?? 'house');
  const err = !host.canWrite ? 'A grown-up’s PIN is needed to change chores.' : stale(host) ? staleLine(host.choresAt, Date.now())
    : !where.length ? 'Tick at least one place.' : formError(input) ?? (d.id ? null : firstDueError(d.first_due, c.snap.today));
  if (err) { setForm(host, { error: err }); return; }
  setForm(host, { busy: true, error: '' });
  const name = d.name.trim(), made: string[] = [];
  const send = hasPeople(c.snap) ? photoToSend(d.photo) : undefined;
  let due: string | undefined, missed = 0;
  const lost = () => (missed ? ` The photo is missing in ${missed}: use Edit to add it.` : '');
  // One independent chore per ticked place, one after another, each with its photo. A chore that fails stops the rest; a photo doesn't.
  for (const w of where) {
    let id = '';
    try {
      if (!host.canWrite || stale(host)) throw new Error(host.canWrite ? 'Home Assistant stopped answering.' : 'The PIN time ended.');
      const r = await saveChore(host.hass!, { ...formInput(d, w), name, ...(hasPeople(c.snap) ? { person: d.person || null } : {}) } as ChoreInput, { id: d.id, by: byName(host), ...(d.id || !d.first_due ? {} : { first_due: d.first_due }) });
      applySnap(host, r.snapshot);
      made.push(w);
      id = r.id;
      due = r.snapshot.open.find((x) => x.chore_id === r.id)?.due;
    } catch (e) {
      setForm(host, { busy: false, places: (host.choresUi.form?.places ?? d.places).filter((x) => !made.includes(x)),
        error: `${made.length ? `${plural(made.length, 'place')} done. ` : ''}Couldn't add it to ${c.name(w)}: ${why(e)}${lost()}` });
      return;
    }
    if (send === undefined) continue;
    try {
      if (!host.canWrite || stale(host)) throw new Error(host.canWrite ? 'Home Assistant stopped answering.' : 'The PIN time ended.');
      applySnap(host, (await savePhoto(host.hass!, id, send, byName(host))).snapshot);
    } catch (e) {
      // An edit stays open with the same photo choice, so Save tries again. A new chore exists now: Edit is where its photo goes.
      if (d.id) {
        const reason = why(e);
        setForm(host, { busy: false, error: `Saved, but not the photo: ${reason}${/try again|pick another/i.test(reason) ? '' : ' Try again.'}` });
        return;
      }
      missed++;
    }
  }
  toast(host, { text: d.id ? `${name} saved. The open one keeps its due date.`
    : missed ? (made.length > 1 ? `Added ${name} to ${made.length} places.${lost()}` : `Added ${name}, but not the photo. Use Edit to add it.`)
      : made.length > 1 ? `${name} added to ${made.length} places.` : `Added ${name}${due ? `. Due ${dayText(due)}.` : '.'}` });
  host.closeSheet();
}

async function archive(host: FamilyDashPanel) {
  const d = host.choresUi.form;
  if (!d?.id || !host.canWrite || stale(host)) return;
  try {
    applySnap(host, (await archiveChore(host.hass!, d.id, byName(host))).snapshot);
    toast(host, { text: `${d.name} archived. Its history stays.` });
    host.closeSheet();
  } catch (e) { setForm(host, { error: why(e) }); }
}

/** The Where list with the chore's own place added when it is not in it (a room that is gone, or a catch-all). */
const whereList = (c: Ctx, sel: string | string[]): Ctx['where'] => [...c.where, ...[sel].flat().filter((v) => v && !c.where.some((o) => o.value === v)).map((v) => ({ value: v, label: c.name(v), indent: false }))];
/** <option>s for a Where select. */
const whereOpts = (c: Ctx, sel: string) => whereList(c, sel).map((o) => (o.divider ? html`<option disabled>──────────</option>` : html`<option value=${o.value} ?selected=${o.value === sel}>${o.indent ? '\u00a0\u00a0\u00a0\u00a0' : ''}${o.label}</option>`));

export function sheetChoreForm(host: FamilyDashPanel): TemplateResult {
  const c = ctx(host);
  const d = host.choresUi.form;
  if (!c || !d) return html``;
  const set = (p: Partial<FormDraft>) => setForm(host, { ...p, error: '' });
  const val = (e: Event) => (e.target as HTMLInputElement).value;
  const open = c.snap.open.find((x) => x.chore_id === d.id);
  // A new chore asks Where before Description, so the places are on screen on a short tablet.
  const desc = html`<label class="fld">Description<textarea class="ch-in" rows="2" maxlength="500" .value=${d.description} @input=${(e: Event) => set({ description: val(e) })}></textarea></label>`;
  const reset = Number(d.reset_days);
  const ch = c.snap.chores.find((x) => x.id === d.id);
  const photo = hasPeople(c.snap) ? photoField(host, { draft: d.photo, chore: ch, reading: !!d.reading, disabled: stale(host) || d.busy,
    pick: (f) => void pickPhoto(host, f), remove: () => set({ photo: removedPhoto(!!ch?.photo), reading: 0 }) }) : nothing;
  const num = (label: string, key: 'reset_days' | 'show_before_days' | 'snooze_days', min: number) => html`<label class="fld">${label}
    <input class="ch-in" type="number" min=${min} inputmode="numeric" .value=${d[key]} @input=${(e: Event) => set({ [key]: val(e) })}></label>`;
  return html`<form class="addform ch-form" novalidate @submit=${(e: Event) => { e.preventDefault(); void saveForm(host); }}>
      ${staleBanner(host)}
      <label class="fld">Name<input class="ch-in" type="text" maxlength="100" .value=${d.name} @input=${(e: Event) => set({ name: val(e) })}></label>
      ${d.id ? desc : nothing}
      <div class="ch-two">
        <label class="fld">Category<select class="ch-in" @change=${(e: Event) => set({ category_id: val(e) })}>${c.snap.categories.map((k) => html`<option value=${k.id} ?selected=${k.id === d.category_id}>${k.name}</option>`)}</select></label>
        ${d.id ? html`<label class="fld">Where<select class="ch-in" @change=${(e: Event) => set({ where: val(e) })}>${whereOpts(c, d.where)}</select></label>`
    : html`<label class="fld">First due on (optional)<input class="ch-in" type="date" .value=${d.first_due} @input=${(e: Event) => set({ first_due: val(e) })}></label>`}
        ${hasPeople(c.snap) ? html`<label class="fld">Who<select class="ch-in ch-n48" @change=${(e: Event) => set({ person: val(e) })}>${whoOpts(host, d.person)}</select></label>` : nothing}
      </div>
      ${d.id ? photo : nothing}
      ${d.id ? nothing : html`<fieldset class="ch-places"><legend>Where: tick every place that needs it</legend><div>${whereList(c, d.places).map((o) => (o.divider ? html`<hr>` : html`
        <label class="fld chk ${o.indent ? 'in' : ''}"><input type="checkbox" .checked=${d.places.includes(o.value)} @change=${(e: Event) => {
    const on = (e.target as HTMLInputElement).checked;
    set({ places: whereList(c, d.places).filter((x) => !x.divider && (x.value === o.value ? on : d.places.includes(x.value))).map((x) => x.value) });
  }}><span>${o.label}${o.value.startsWith('floor:') ? ' · whole floor' : ''}</span></label>`))}</div></fieldset>${desc}${photo}`}
      <div class="ch-three">${num('Every (days)', 'reset_days', 1)}${num('Show early (days)', 'show_before_days', 0)}${num('Snooze (days)', 'snooze_days', 0)}</div>
      <label class="fld chk"><input type="checkbox" .checked=${d.fixed} @change=${(e: Event) => set({ fixed: (e.target as HTMLInputElement).checked })}><span>Keep a fixed schedule (next due counts from the old due date)</span></label>
      <p class="muted ch-note">${d.id && open ? `New periods apply from the next one. The open one stays due ${dayText(open.due)}; use Restart schedule to move it.`
    : d.first_due ? `${firstDueText(d.first_due, c.snap.today)}${Number.isInteger(reset) && reset >= 1 ? ` Then every ${plural(reset, 'day')}.` : ''}`
      : Number.isInteger(reset) && reset >= 1 ? `Leave the date empty: first due ${dayText(addDays(c.snap.today, reset))} (today + every ${plural(reset, 'day')}).` : ''}</p>
      ${d.id ? html`<div class="ch-two"><button type="button" class="ch-btn" ?disabled=${off(host) || !d.occ} @click=${async () => { if (d.occ && await doAct(host, d.occ, 'restart')) host.closeSheet(); }}>Restart schedule</button>
        <hold-button class="ch-arch" style="--hold-h:56px;--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label="Archive chore" spoken=${`Archive ${d.name}, hold`} duration="1200"
          ?disabled=${off(host) || !host.online} @confirm=${() => archive(host)}></hold-button></div>` : nothing}
      <div class="formfoot">
        ${d.error ? html`<p class="ch-err" role="alert">${d.error}</p>` : nothing}
        <button class="save" type="submit" ?disabled=${d.busy || !!d.reading || stale(host)}>${d.busy ? 'Saving…' : d.id ? 'Save changes' : d.places.length > 1 ? `Add to ${d.places.length} places` : 'Add chore'}</button>
      </div></form>`;
}

// ---------- Manage chores ----------

const ICON_WORD: Record<string, string> = { broom: 'Broom', wrench: 'Wrench', tree: 'Tree', spray: 'Spray bottle', trash: 'Bin', paw: 'Paw', car: 'Car', tools: 'Tools', water: 'Water', other: 'Other' };

/** The house setting "Whole-house chores show in": read the stored layer, replace the one key, write it back (as Settings does). */
async function saveHouseArea(host: FamilyDashPanel, v: string) {
  const h = host.hass!;
  try {
    const got = await h.callWS<{ value?: unknown } | null>({ type: 'frontend/get_system_data', key: SETTINGS_KEY });
    const value = mergeSection(got?.value, { choresHouseArea: v }, 'house');
    await h.callWS({ type: 'frontend/set_system_data', key: SETTINGS_KEY, value });
    host.houseLayer = value;
    host.applyEffective();
  } catch { toast(host, { text: 'Not saved: Home Assistant refused the change.', err: true }); }
}

async function toggleSummary(host: FamilyDashPanel, on: boolean) {
  try { applySnap(host, (await updateSettings(host.hass!, { summary_enabled: on })).snapshot); } catch (e) { failed(host, e); }
}

async function saveCat(host: FamilyDashPanel, e: Event, icn: string, id?: string) {
  const box = (e.currentTarget as HTMLElement).closest('.ch-catrow')!;
  const name = box.querySelector<HTMLInputElement>('input')!.value.trim();
  if (!name) { toast(host, { text: 'Give the category a name.', err: true }); return; }
  try {
    applySnap(host, (await saveCategory(host.hass!, { id, name, icon: icn })).snapshot);
    toast(host, { text: id ? `${name} saved.` : `Added the ${name} category.` });
    if (!id) { box.querySelector<HTMLInputElement>('input')!.value = ''; }
    const { [id ?? 'new']: _, ...catIcons } = host.choresUi.catIcons;
    ui(host, { catIcons });
  } catch (x) { failed(host, x); }
}

// Manage chores: a row's cells are fields for grown-ups; a changed row shows Save and Cancel (the other fields go back unchanged).
const putRow = (host: FamilyDashPanel, id: string, p: RowDraft | null) => {
  const rows = { ...host.choresUi.rows };
  if (p) rows[id] = p; else delete rows[id];
  ui(host, { rows });
};
async function saveRow(host: FamilyDashPanel, ch: Chore) {
  const d = host.choresUi.rows[ch.id];
  if (!d || d.busy) return;
  const input = rowInput(ch, d), openDue = host.chores?.open.find((x) => x.chore_id === ch.id)?.due ?? '';
  const err = !host.canWrite ? 'A grown-up’s PIN is needed to change chores.' : stale(host) ? staleLine(host.choresAt, Date.now())
    : formError(input) ?? rowDueError(d, host.chores?.today ?? '', openDue);
  if (err) { putRow(host, ch.id, { ...d, error: err }); return; }
  putRow(host, ch.id, { ...d, busy: true, error: '' });
  const next = rowNextDue(d, openDue);
  try {
    const r = await saveChore(host.hass!, input as ChoreInput, { id: ch.id, by: byName(host), ...(next ? { next_due: next } : {}) });
    applySnap(host, r.snapshot);
    putRow(host, ch.id, null);
    const now = r.snapshot.open.find((x) => x.chore_id === ch.id)?.due;
    // An integration from before v0.31.1 ignores next_due: say so instead of pretending the day moved.
    toast(host, { text: !next ? `${input.name} saved. The open one keeps its due date.` : now === next ? `${input.name} saved. Next due ${dayText(next)}.`
      : `${input.name} saved, but the due day didn't move. Run the installer line (Settings → Updates).`, ...(!next || now === next ? {} : { err: true }) });
  } catch (e) { if (host.choresUi.rows[ch.id]) putRow(host, ch.id, { ...d, busy: false, error: why(e) }); }
}

/** A narrow cell's face: a picture and, for a room, two letters, drawn over its select (which stays what a tap opens). */
const face = (full: string, pic: unknown, letters: string, select: TemplateResult) =>
  html`<span class="ch-face" title=${full}>${pic}${letters ? html`<span class="ch-ab">${letters}</span>` : nothing}${select}</span>`;
/** The room's or floor's icon from Home Assistant, else one of ours. A place that is gone gets the plain room icon. */
function placeIcon(host: FamilyDashPanel, where: string): TemplateResult {
  const h = host.hass!, id = where.slice(where.indexOf(':') + 1);
  if (where === 'house') return icon(mdiHomeOutline);
  if (where.startsWith('area:')) return haIcon(h.areas?.[id]?.icon, mdiTextureBox);
  const f = h.floors?.[id];
  return f ? haIcon(f.icon, floorIcon(f)) : icon(mdiTextureBox);
}

/** One table row of Manage chores, and under a changed one its Save and Cancel. (The sheet only opens for a grown-up, so every cell is a field.) */
function manageRow(host: FamilyDashPanel, c: Ctx, ch: Chore): TemplateResult {
  const d = host.choresUi.rows[ch.id], o = c.snap.open.find((x) => x.chore_id === ch.id), cur = d ?? rowDraft(ch, o?.due), dis = stale(host);
  const set = (p: Partial<RowDraft>) => { const n = { ...cur, ...p, error: '' }; putRow(host, ch.id, rowChanged(ch, n, o?.due) ? n : null); };
  const val = (e: Event) => (e.target as HTMLInputElement).value;
  const num = (key: 'reset' | 'show', label: string, min: number) => html`<td><input class="ch-in ch-ri" type="number" min=${min} inputmode="numeric" aria-label=${`${label}, ${ch.name}`}
    .value=${cur[key]} ?disabled=${dis} @input=${(e: Event) => set({ [key]: val(e) })}></td>`;
  // A name is one line of text: Enter adds none, and a pasted line break becomes a space.
  const typed = (e: Event) => {
    const t = e.target as HTMLTextAreaElement, one = t.value.replace(/[\r\n]/g, ' ');
    if (one !== t.value) { const at = t.selectionStart; t.value = one; t.setSelectionRange(at, at); }
    set({ name: one });
  };
  const noBreak = (e: InputEvent) => { if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') e.preventDefault(); };
  const room = c.name(cur.where), cat = c.snap.categories.find((k) => k.id === cur.category_id), cols = hasPeople(c.snap) ? 8 : 7;
  const person = hasPeople(c.snap) ? listed(host).find((p) => p.key === cur.person) : undefined;
  return html`<tr><th scope="row"><span class="ch-grow" data-v=${cur.name}><textarea class="ch-in ch-ri" rows="1" maxlength="100" aria-label=${`Name of ${ch.name}`} .value=${cur.name} ?disabled=${dis}
        @beforeinput=${noBreak} @input=${typed}></textarea></span></th>
      <td>${face(room, placeIcon(host, cur.where), twoLetters(room), html`<select class="ch-in ch-ri" aria-label=${`Room of ${ch.name}`} ?disabled=${dis} @change=${(e: Event) => set({ where: val(e) })}>${whereOpts(c, cur.where)}</select>`)}</td>
      <td>${face(cat?.name ?? '', icon(categoryIcon(cat?.icon)), '', html`<select class="ch-in ch-ri" aria-label=${`Category of ${ch.name}`} ?disabled=${dis} @change=${(e: Event) => set({ category_id: val(e) })}>${c.snap.categories.map((k) => html`<option value=${k.id} ?selected=${k.id === cur.category_id}>${k.name}</option>`)}</select>`)}</td>
      ${hasPeople(c.snap) ? html`<td>${face(person?.name ?? (cur.person ? NOT_LISTED : 'Anyone'), person ? html`<span class="av" style="background:${person.color}" aria-hidden="true">${person.initial}</span>`
    : icon(cur.person ? mdiAccountOutline : mdiAccountGroup), !person && cur.person ? '?' : '',
    html`<select class="ch-in ch-ri" aria-label=${`Who does ${ch.name}`} ?disabled=${dis} @change=${(e: Event) => set({ person: val(e) })}>${whoOpts(host, cur.person)}</select>`)}</td>` : nothing}
      ${num('reset', 'Every (days)', 1)}${num('show', 'Show early (days)', 0)}<td class="num">${o ? html`<input class="ch-in ch-ri ch-di" type="date" aria-label=${`Next due, ${ch.name}`} .value=${cur.due} ?disabled=${dis} @input=${(e: Event) => set({ due: val(e) })}>` : '—'}</td>
      <td><button class="ch-ibtn" aria-label=${`Edit ${ch.name}`} title="Edit" ?disabled=${off(host)} @click=${(e: Event) => openForm(host, e, { id: ch.id })}>${icon(mdiPencilOutline)}</button></td></tr>
    ${d ? html`<tr class="ch-rowsave"><td colspan=${cols}><div>
        <button class="ch-btn ch-go" aria-label=${`Save ${ch.name}`} ?disabled=${off(host)} @click=${() => saveRow(host, ch)}>Save</button>
        <button class="ch-btn" aria-label=${`Cancel changes to ${ch.name}`} ?disabled=${d.busy} @click=${() => putRow(host, ch.id, null)}>Cancel</button></div></td></tr>` : nothing}
    ${d?.error ? html`<tr class="ch-rowerr"><td colspan=${cols}><p class="ch-err" role="alert">${d.error}</p></td></tr>` : nothing}`;
}

// Export and import: client side only, no new server command. The file is untrusted (parseImport), names are only ever drawn as text.
const saveExport = (c: Ctx, people: ChorePerson[], photos?: Map<string, string>) =>
  saveFile(JSON.stringify(buildExport(c.snap, c.name, people, photos), null, 2), 'application/json', exportFileName(c.snap.today));
function exportChores(host: FamilyDashPanel) {
  const c = ctx(host);
  if (c) saveExport(c, listed(host));
}
/** The same file with the chores' photos. It only reads, so it finishes also when the PIN time ends or the sheet closes. */
async function exportWithPhotos(host: FamilyDashPanel) {
  const c = ctx(host);
  if (!c || host.choresUi.exp) return;
  const h = host.hass!, ids = c.snap.chores.filter((x) => x.photo).map((x) => x.id), people = listed(host);
  if (!ids.length) { saveExport(c, people); closeMenu(host); return; }
  ui(host, { exp: { n: 1, total: ids.length } });
  const { photos, missing } = await collectPhotos(ids, {
    get: async (id) => (await getPhoto(host.hass ?? h, id)).data, stale: () => stale(host), max: EXPORT_PHOTOS_MAX, step: (n, total) => ui(host, { exp: { n, total } }),
  });
  ui(host, { exp: null });
  saveExport(c, people, photos);
  closeMenu(host);
  const text = exportText(c.snap.chores.length, missing);
  if (text) toast(host, { text });
}
const impUi = (host: FamilyDashPanel, imp: ChoresUi['imp']) => ui(host, { imp });

async function readImport(host: FamilyDashPanel, f: File | undefined) {
  const c = ctx(host);
  if (!f || !c) return;
  // Over the limit is refused before the file is read at all. A CSV names places as the Where list does.
  const where = c.where.filter((o) => !o.divider).map((o) => ({ value: o.value, name: o.label }));
  const r = f.size > IMPORT_MAX_JSON ? { error: TOO_BIG_JSON }
    : readChoresFile(new Uint8Array(await f.arrayBuffer().catch(() => new ArrayBuffer(0))), c.snap.today, where);
  const places = [{ value: 'house', name: 'Whole house' }, ...c.fl.map((x) => ({ value: `floor:${x.id}`, name: x.name })), ...c.all.map((x) => ({ value: `area:${x.id}`, name: x.name }))];
  const plan = 'file' in r ? planImport(r.file, c.snap, places, listed(host)) : null;
  impUi(host, { plan, text: plan ? previewText(plan) : 'error' in r ? r.error : '', busy: false });
}

/** An exported photo, drawn again as a picked file is, so hidden details in a file someone else made never reach the database. */
function redraw(data: string): Promise<{ data: string } | { error: string }> {
  return readPhoto(new File([Uint8Array.from(atob(data), (x) => x.charCodeAt(0))], 'photo.jpg', { type: 'image/jpeg' }));
}

/** Writes the plan with chore/save, category/save and photo/save, one by one, with progress; the first save that fails stops it and says where. */
async function runImport(host: FamilyDashPanel) {
  const imp = host.choresUi.imp, plan = imp?.plan;
  if (!plan || imp.busy || !host.canWrite || stale(host)) return;
  const h = host.hass!, ids = new Map((host.chores?.categories ?? []).map((k) => [k.name.trim().toLowerCase(), k.id]));
  const say = (text: string, end = false) => impUi(host, { plan: end ? null : plan, text, busy: !end });
  const total = plan.make.length + plan.add.length;
  // `noPhoto`: the chore being worked on is saved and its photo isn't yet. A photo that fails is counted and the rest go on.
  let n = 0, last = '', noPhoto = false, pics = 0, missing = 0;
  try {
    const live = () => { if (!host.canWrite || stale(host)) throw new Error(host.canWrite ? 'Home Assistant stopped answering.' : 'The PIN time ended.'); };
    for (const k of plan.make) { live(); say(`Adding ${++n} of ${total}…`); last = k.name; const r = await saveCategory(h, k); applySnap(host, r.snapshot); ids.set(k.name.trim().toLowerCase(), r.id); }
    for (const a of plan.add) {
      live();
      say(`Adding ${++n} of ${total}…`); last = a.label;
      const r = await saveChore(h, { ...a.input, category_id: ids.get(a.category.trim().toLowerCase()) ?? '' }, { by: byName(host), first_due: a.first_due });
      applySnap(host, r.snapshot);
      if (!a.photo) continue;
      noPhoto = true;
      const drawn = await redraw(a.photo);
      if ('data' in drawn) {
        live(); // the redraw took a moment: no photo once the PIN time has ended or the list is stale
        try { applySnap(host, (await savePhoto(h, r.id, drawn.data, byName(host))).snapshot); pics++; } catch { missing++; /* the last line says how many */ }
      } else missing++;
      noPhoto = false;
    }
  } catch (e) { say(stoppedText(last, noPhoto ? n : n - 1, total, noPhoto, why(e)), true); return; }
  say(importedText(pics, missing, plan), true);
}

const closeIo = (e: Event) => (e.currentTarget as HTMLElement).closest<HTMLElement>('.ch-io')?.hidePopover();
const closeMenu = (host: FamilyDashPanel) => host.renderRoot.querySelector<HTMLElement>('.ch-io')?.hidePopover();
/** The Import / Export menu is in the top layer: put it under its button, right edges lined up, 8 px from every edge. */
function placeIo(e: Event) {
  const pop = e.currentTarget as HTMLElement, btn = pop.previousElementSibling;
  if (!btn || !pop.matches(':popover-open')) return;
  const r = btn.getBoundingClientRect();
  pop.style.left = `${Math.max(8, Math.min(innerWidth - 8 - pop.offsetWidth, r.right - pop.offsetWidth))}px`;
  pop.style.top = `${Math.max(8, Math.min(innerHeight - 8 - pop.offsetHeight, r.bottom + 8))}px`;
}

export function sheetManage(host: FamilyDashPanel): TemplateResult {
  const c = ctx(host);
  if (!c) return html`<p class="muted">${host.choresErr || 'Loading chores…'}</p>`;
  const h = host.hass!, exp = host.choresUi.exp;
  const floorRank = (ch: Chore) => {
    if (ch.where_kind === 'house') return -1;
    const fid = ch.where_kind === 'floor' ? ch.where_id : c.areaFloor[ch.where_id ?? ''];
    const i = c.fl.findIndex((f) => f.id === fid);
    return i < 0 ? 998 : i;
  };
  const chores = [...c.snap.chores].sort((a, b) => floorRank(a) - floorRank(b) || a.name.localeCompare(b.name));
  const edit = host.settingsMode === 'house';
  const admin = !!h.user?.is_admin;
  const sum = c.snap.settings.summary_enabled, imp = host.choresUi.imp;
  const catRow = (id: string | undefined, name: string, saved: string) => {
    const key = id ?? 'new', ic = host.choresUi.catIcons[key] ?? saved, pop = `ch-ic-${key}`;
    return html`<div class="ch-catrow">
    <input class="ch-in" type="text" maxlength="40" .value=${name} aria-label=${id ? `Name of ${name}` : 'New category name'} placeholder=${id ? '' : 'New category'}>
    <button class="ch-btn ch-n48 ch-pick" popovertarget=${pop} aria-label=${`Icon: ${ICON_WORD[ic] ?? ICON_WORD.other}`}>${icon(categoryIcon(ic))}${icon(mdiChevronDown)}</button>
    <div id=${pop} class="ch-io ch-icons" popover role="group" aria-label="Icon" @toggle=${placeIo}>${ICON_KEYS.map((k) => html`<button class="ch-btn ch-n48" aria-label=${ICON_WORD[k]} title=${ICON_WORD[k]} aria-pressed=${k === ic ? 'true' : 'false'}
      @click=${(e: Event) => { closeIo(e); ui(host, { catIcons: { ...host.choresUi.catIcons, [key]: k } }); }}>${icon(categoryIcon(k))}</button>`)}</div>
    <button class="ch-btn ch-save" ?disabled=${off(host) || (!id && c.snap.categories.length >= 20)} @click=${(e: Event) => saveCat(host, e, ic, id)}>${id ? 'Save' : '+ Add'}</button></div>`;
  };
  return html`<div class="ch-manage">${staleBanner(host)}
      <div class="ch-gh"><p class="muted">${plural(chores.length, 'chore')}</p>
        <div class="ch-hb"><button class="ch-btn" popovertarget="ch-io">Import / Export${icon(mdiChevronDown)}</button>
          <div id="ch-io" class="ch-io" popover @toggle=${placeIo}>
            <div role="group" aria-labelledby="ch-io-ex"><p class="muted" id="ch-io-ex">Export</p>
              <button class="ch-btn ch-n48" @click=${(e: Event) => { closeIo(e); exportChores(host); }}>Export</button>
              ${hasPeople(c.snap) ? html`<button class="ch-btn ch-n48" ?disabled=${!!exp} @click=${() => exportWithPhotos(host)}>${exp ? `Getting photo ${exp.n} of ${exp.total}…` : 'Export with photos'}</button>` : nothing}</div>
            <div role="group" aria-labelledby="ch-io-im"><p class="muted" id="ch-io-im">Import</p>
              <button class="ch-btn ch-n48" @click=${(e: Event) => { closeIo(e); saveFile(csvTemplate(), 'text/csv', CSV_TEMPLATE_NAME); }}>CSV template</button>
              <label class="ch-btn ch-file ch-n48">Import<input class="ch-vh" type="file" accept=".json,.csv,application/json,text/csv" aria-label="Import" ?disabled=${off(host)}
                @change=${(e: Event) => { const i = e.target as HTMLInputElement; closeIo(e); void readImport(host, i.files?.[0]); i.value = ''; }}></label></div></div>
          <button class="addbtn" ?disabled=${off(host)} @click=${(e: Event) => openForm(host, e, {})}>${icon(mdiPlus)}Add chore</button></div></div>
      <p class="muted ch-note">CSV: one chore per row. Where is a room or floor by name; empty means the whole house. Who is a first name; empty means anyone.</p>
      ${imp ? html`<div class="ch-imp" role="status"><p>${imp.text}</p>
        ${imp.plan?.bad.length ? html`<ul class="muted">${imp.plan.bad.slice(0, 5).map((m) => html`<li>${m}</li>`)}${imp.plan.bad.length > 5 ? html`<li>and ${imp.plan.bad.length - 5} more</li>` : nothing}</ul>` : nothing}
        <div class="ch-foot">${imp.plan?.add.length ? html`<button class="ch-btn ch-go" ?disabled=${off(host)} @click=${() => runImport(host)}>Import ${plural(imp.plan.add.length, 'chore')}</button>` : nothing}
          <button class="ch-btn" ?disabled=${imp.busy} @click=${() => impUi(host, null)}>${imp.plan ? 'Cancel' : 'Close'}</button></div></div>` : nothing}
      <div class="ch-scroll"><table class="ch-table wide"><thead><tr><th scope="col" class="ch-cn-h">Chore</th><th scope="col">Room</th><th scope="col" class="ch-cat-h">Category</th>${hasPeople(c.snap) ? html`<th scope="col">Who</th>` : nothing}<th scope="col">Every (days)</th><th scope="col">Show early (days)</th><th scope="col">Next due</th><th scope="col"><span class="ch-vh">Edit</span></th></tr></thead>
        <tbody>${chores.map((ch) => manageRow(host, c, ch))}</tbody></table></div>
      <h3 class="sh">Categories</h3>
      ${c.snap.categories.map((k) => catRow(k.id, k.name, k.icon))}${catRow(undefined, '', 'broom')}
      <h3 class="sh">Settings</h3>
      <div class="ch-li"><label for="ch-ha">Whole-house chores show in</label>
        <select id="ch-ha" class="ch-in auto" ?disabled=${!edit} @change=${(e: Event) => saveHouseArea(host, (e.target as HTMLSelectElement).value)}>
          <option value="none" ?selected=${!c.houseArea}>None: show a Whole house card</option>
          ${c.all.map((a) => html`<option value=${a.id} ?selected=${a.id === c.houseArea}>${a.name}</option>`)}</select></div>
      <div class="ch-li"><span>Daily summary to phones</span>
        <div class="seg"><button aria-pressed=${sum ? 'true' : 'false'} ?disabled=${!admin || off(host)} @click=${() => toggleSummary(host, !sum)}>${sum ? 'On' : 'Off'}</button></div></div>
      ${admin ? nothing : html`<p class="muted ch-note">An admin can turn this on.</p>`}
      <p class="muted ch-note">Which phones get the summary is set in the House chores integration’s options in Home Assistant.</p>
    </div>`;
}

// ---------- toast ----------

/** The Done toast (and its kin): Undo for 8 s. Drawn inside the open sheet too, because a sheet covers the page. */
export function renderChoreToast(host: FamilyDashPanel, inSheet = false): TemplateResult | typeof nothing {
  const t = host.choresUi.toast;
  if (!t) return nothing;
  return html`<div class="ch-toast ${inSheet ? 'in' : ''}" role="status"><span>${t.text}</span>
    ${mayUndo(host, t) ? html`<button class="ch-un" ?disabled=${host.choresUi.busy} @click=${() => undoLast(host)}>Undo</button>` : nothing}
    <button class="ch-x" aria-label="Dismiss" @click=${() => ui(host, { toast: null })}>${icon(mdiClose)}</button></div>`;
}

/** Sheets that write: they close when the grown-up's PIN time ends. */
export const writeSheet = (s: Sheet | null): boolean => !!s && (s.kind === 'chore' || s.kind === 'snooze' || s.kind === 'chores' || s.kind === 'whodid');

/** Rooms' second bar (All chores, Chore report). */
export function renderChoreBar(host: FamilyDashPanel): TemplateResult {
  const n = allCount(host);
  return html`<div class="seg" role="tablist" aria-label="Chores">
      <button role="tab" aria-selected=${host.floor === '_chores' ? 'true' : 'false'} @click=${() => { host.floor = '_chores'; }}>${icon(mdiFormatListChecks)}All chores${n ? html`<small class="num">${n}</small>` : nothing}</button>
      <button role="tab" aria-selected=${host.floor === '_report' ? 'true' : 'false'} @click=${() => openReport(host)}>${icon(mdiChartBar)}Chore report</button></div>`;
}

