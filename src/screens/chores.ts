// House chores in Rooms (v0.31.0): the chore line on a room card, the chore-only cards, the room sheet's Chores side, All chores,
// Chore report, Manage chores, the edit form, the snooze prompt and the Done toast, as functions of the panel.
// Why one file: they share one view of the chores (ctx: the snapshot, the places and the sorted rows) and one set of writes (doAct),
// so a rule such as "view only on the kid-safe tablet" or "no action while the snapshot is stale" is written once.
// The rules themselves are src/chores.ts (pure); the calls are src/chores-api.ts. Nothing here renders when choresOn() is false (HA5).
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import {
  mdiAlarmSnooze, mdiAlertCircleOutline, mdiChartBar, mdiCheck, mdiCheckCircleOutline, mdiClose, mdiDebugStepOver, mdiFormatListChecks,
  mdiMinus, mdiMinusCircleOutline, mdiPencilOutline, mdiPlus,
} from '@mdi/js';
import { config } from '../config';
import { house, sentence, type Floor } from '../discover';
import { categoryIcon } from '../icons';
import { adults, choresAlert, type AlertVM } from '../model';
import { mergeSection, SETTINGS_KEY } from '../settings';
import { addDays } from '../time';
import type { Chore, ChoreInput, ChoreReport, ChoresSnapshot, HistoryItem, WhereKind } from '../chores-types';
import {
  allChoresGroups, avgLateText, band, cardLine, catchAllMap, choreVMs, completion, dayText, defaultSnoozeDays, everyText, extraCards, extraFloorTabs,
  formError, hiddenUntilText, historyCsv, historyOutcome, ICON_KEYS, isVisible, makePlaceOf, OTHER_PLACE, pctText, pickCategory, placeName, plural,
  resolveHouseArea, roomCategories, snoozeError, snoozeUntil, stripText, whereFromValue, whereOptions, whereValue, STALE_MS,
  type ChoreVM, type PlaceCard,
} from '../chores';
import {
  act, archiveChore, choresAvailable, choresStale, history, report as loadReportData, saveCategory, saveChore, staleLine, undo, updateSettings,
  type ChoreAction,
} from '../chores-api';
import { icon, kidUser, type Sheet } from './shared';

// ---------- state ----------

export interface Toast { id: number; text: string; undo?: number | string; err?: boolean }
export interface FormDraft {
  id?: string; occ?: string; name: string; description: string; category_id: string; where: string;
  reset_days: string; show_before_days: string; snooze_days: string; fixed: boolean; error: string; busy: boolean;
}
export interface ReportState { days: 30 | 90 | 365; data: ChoreReport | null; all: HistoryItem[] | null; busy: boolean; err: string }
/** What the chores screens keep on the panel (one object, replaced as a whole, so Lit sees every change). */
export interface ChoresUi {
  cat: string; roomCat: string; place: string; snoozed: boolean; next30: boolean; days: 30 | 90 | 365;
  report: ReportState | null; toast: Toast | null; leaving: string[]; snoozeN: string; form: FormDraft | null; busy: boolean;
}
export const newChoresUi = (): ChoresUi => ({ cat: 'all', roomCat: 'all', place: 'any', snoozed: false, next30: false, days: 90, report: null, toast: null, leaving: [], snoozeN: '1', form: null, busy: false });
const ui = (host: FamilyDashPanel, p: Partial<ChoresUi>) => { host.choresUi = { ...host.choresUi, ...p }; };

/** True when the House chores integration is loaded. Everything below is absent when it is not. */
export const choresOn = (host: FamilyDashPanel): boolean => !!host.hass && choresAvailable(host.hass);
const stale = (host: FamilyDashPanel) => choresStale(host.choresAt, Date.now(), !host.choresErr);
/** A button that writes is off while the snapshot is stale or a write is running. */
const off = (host: FamilyDashPanel) => stale(host) || host.choresUi.busy;
/** The adult's name for `by`: only when a grown-up unlocked the kid-safe tablet (else the server uses the login's name). */
const byName = (host: FamilyDashPanel): string | undefined => (host.adultBy ? adults(host.hass!).find((a) => a.id === host.adultBy)?.name : undefined);
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

let staleTimer = 0;
/** A newer snapshot (never an older one) replaces the last; a timer redraws when this one turns stale. */
export function applySnap(host: FamilyDashPanel, s: ChoresSnapshot) {
  if (host.chores && s.rev < host.chores.rev) return;
  host.chores = s;
  host.choresAt = Date.now();
  host.choresErr = '';
  clearTimeout(staleTimer);
  staleTimer = window.setTimeout(() => host.requestUpdate(), STALE_MS + 500);
}

let toastTimer = 0;
let toastSeq = 0;
function toast(host: FamilyDashPanel, t: Omit<Toast, 'id'>) {
  const id = ++toastSeq;
  ui(host, { toast: { ...t, id } });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { if (host.choresUi.toast?.id === id) ui(host, { toast: null }); }, 8000);
}
const failed = (host: FamilyDashPanel, e: unknown) => toast(host, { text: e instanceof Error ? e.message : "Couldn't reach the chore list. Try again in a moment.", err: true });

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
 * Done, Skip, Snooze or Restart on one open occurrence. Only where the panel can write (not kid-safe), not while stale, one at a time.
 * Returns true when it went through. Done fades the row for 200 ms first (not under reduced motion).
 */
export async function doAct(host: FamilyDashPanel, occ: string, action: ChoreAction, o: { days?: number } = {}): Promise<boolean> {
  const c = ctx(host);
  const vm = c?.vms.find((v) => v.occ.id === occ);
  if (!c || !vm || !host.canWrite || off(host)) return false;
  ui(host, { busy: true });
  try {
    const r = await act(host.hass!, occ, action, { ...o, by: byName(host) });
    if (action === 'done' && !reduced()) { ui(host, { leaving: [occ] }); await new Promise((res) => window.setTimeout(res, 200)); }
    applySnap(host, r.snapshot);
    const next = r.snapshot.open.find((x) => x.chore_id === vm.chore.id);
    const n = vm.chore.name;
    const text = action === 'done' ? `${n} done. Next due ${next ? dayText(next.due) : 'soon'}.`
      : action === 'skip' ? `${n} skipped this time. Next due ${next ? dayText(next.due) : 'soon'}.`
      : action === 'restart' ? `${n} schedule restarted. Due ${next ? dayText(next.due) : 'soon'}.`
      : `${n} snoozed until ${next?.snoozed_until ? dayText(next.snoozed_until) : 'later'}.`;
    toast(host, { text, undo: r.action_id });
    return true;
  } catch (e) { failed(host, e); return false; } finally { ui(host, { busy: false, leaving: [] }); }
}

/** Undo for the 8 s the toast shows (the server allows 120 s). */
async function undoLast(host: FamilyDashPanel) {
  const t = host.choresUi.toast;
  if (t?.undo === undefined || host.choresUi.busy) return;
  ui(host, { toast: null, busy: true });
  try { applySnap(host, (await undo(host.hass!, t.undo)).snapshot); toast(host, { text: 'Undone.' }); }
  catch (e) { failed(host, e); } finally { ui(host, { busy: false }); }
}

// ---------- one chore line, one row ----------

const tick = (host: FamilyDashPanel, vm: ChoreVM) => html`<button class="ch-tick" aria-label=${`Mark ${vm.chore.name} done`} ?disabled=${off(host)}
  @click=${() => doAct(host, vm.occ.id, 'done')}>${icon(mdiCheck)}</button>`;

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
  return html`<div class="ch-line">${host.canWrite ? tick(host, top) : nothing}
    <button class="ch-open" @click=${open}><b>${top.chore.name}</b><span class="ch-sum">${pill(top)}${more ? html`<span class="ch-more num">+${more} more</span>` : nothing}</span></button></div>`;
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

const viewOnly = (host: FamilyDashPanel) => (!host.canWrite && kidUser(host.hass) ? html`<p class="ch-stale" role="status">View only. A grown-up’s PIN unlocks changing chores.</p>` : nothing);

/** One chore row: tick, name and badge, what it is, and Snooze, Skip, Edit. The kid-safe tablet gets the words only. */
function row(host: FamilyDashPanel, c: Ctx, vm: ChoreVM, withPlace = false): TemplateResult {
  const ro = !host.canWrite;
  const n = vm.chore.name;
  const btn = (label: string, spoken: string, ic: string, fn: (e: Event) => void) => html`<button class="ch-ibtn" aria-label=${spoken} title=${label} ?disabled=${off(host)} @click=${fn}>${icon(ic)}</button>`;
  const hidden = vm.bucket === 'snoozed' || vm.bucket === 'later';
  return html`<div class="ch-row ${ro ? 'ro' : ''} ${hidden ? 'dim' : ''} ${host.choresUi.leaving.includes(vm.occ.id) ? 'leaving' : ''}">
      ${ro ? nothing : tick(host, vm)}
      <div class="ch-main">
        <div class="ch-t"><b>${n}</b>${pill(vm)}</div>
        <div class="ch-meta">${icon(categoryIcon(vm.cat?.icon), 'i ch-ci')}${vm.cat?.name ?? ''} · ${withPlace
    ? html`<button class="ch-link" @click=${(e: Event) => openPlace(host, vm.place, e)}>${c.name(vm.place)}</button> · ` : nothing}${vm.every}${vm.chore.description ? ` · ${vm.chore.description}` : ''}</div>
      </div>
      ${ro ? nothing : html`<div class="ch-acts">
        ${btn('Snooze', `Snooze ${n}`, mdiAlarmSnooze, (e) => openSnooze(host, e, vm))}
        ${btn('Skip this time', `Skip ${n} this time`, mdiDebugStepOver, () => doAct(host, vm.occ.id, 'skip'))}
        ${btn('Edit', `Edit ${n}`, mdiPencilOutline, (e) => openForm(host, e, { id: vm.chore.id }))}</div>`}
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
  const groups = allChoresGroups(c.vms, { cat, place: u.place, snoozed: u.snoozed, next30: u.next30 });
  const tog = (label: string, on: boolean, fn: () => void) => html`<button aria-pressed=${on ? 'true' : 'false'} @click=${fn}>${label}</button>`;
  return html`${staleBanner(host)}${viewOnly(host)}
      <div class="ch-filters">
        ${seg('Category', [['all', 'All'], ...present.map((k) => [k.id, k.name] as [string, string])], cat, (id) => ui(host, { cat: id }))}
        <label class="ch-sel">Room<select @change=${(e: Event) => ui(host, { place: (e.target as HTMLSelectElement).value })}>
          <option value="any" ?selected=${u.place === 'any'}>Any room</option>
          ${c.where.map((o) => (o.divider ? html`<option disabled>──────────</option>` : html`<option value=${o.value} ?selected=${u.place === o.value}>${o.indent ? '\u00a0\u00a0\u00a0\u00a0' : ''}${o.label}</option>`))}
        </select></label>
        <div class="seg">${tog('Include snoozed', u.snoozed, () => ui(host, { snoozed: !u.snoozed }))}${tog('Next 30 days', u.next30, () => ui(host, { next30: !u.next30 }))}</div>
        ${host.canWrite ? html`<button class="ch-btn ch-manage" ?disabled=${off(host)} @click=${(e: Event) => host.openSheet({ kind: 'chores' }, e)}>Manage chores</button>` : nothing}
      </div>
      ${groups.map((g) => html`<section class="card" aria-label=${g.title}>
        <div class="ch-gh"><h2>${g.title}</h2><span class="num muted">${g.rows.length}</span></div>${g.rows.map((v) => row(host, c, v, true))}</section>`)}
      ${groups.length ? nothing : html`<section class="card"><p class="muted">${c.vms.length ? 'Nothing due here. Try another room or turn on Next 30 days.' : 'No chores yet.'}</p></section>`}`;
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
    if (host.choresUi.report?.days === days) ui(host, { report: { days, data: null, all: null, busy: false, err: e instanceof Error ? e.message : 'Try again in a moment.' } });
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
  const text = historyCsv(items, { category: c.cat, place: (h) => c.name(KINDS(h.where_kind, h.where_id)) });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = 'chore-history.csv';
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
  return html`${staleBanner(host)}${bar}
      <div class="ch-tiles">${tiles.map(([l, v, n]) => html`<div class="card ch-tile"><p class="ch-tl">${l}</p><p class="ch-tv num">${v}</p><p class="ch-tl">${n}</p></div>`)}</div>
      <section class="card" aria-labelledby="ch-grid-h"><h2 id="ch-grid-h" class="ch-h">Done on time, by room and category</h2>
        <div class="ch-scroll"><table class="ch-table"><thead><tr><th scope="col">Room</th>${cats.map((k) => html`<th scope="col">${k.name}</th>`)}<th scope="col">All</th></tr></thead>
          <tbody>${r.grid.map((g) => html`<tr><th scope="row">${c.name(KINDS(g.where_kind, g.where_id))}</th>${cats.map((k) => html`<td>${cell(g.by_category[k.id])}</td>`)}<td>${cell(g.all)}</td></tr>`)}</tbody></table></div></section>
      <div class="ch-lists">
        ${list('Overdue now', r.overdue.map((x) => li(name(x.chore_id), where(x.chore_id), html`<span class="ch-pill alert">${plural(x.days_late, 'day')} late</span>`)), 'Nothing overdue.')}
        ${list('Most snoozed', r.most_snoozed.map((x) => li(name(x.chore_id), where(x.chore_id), html`<span class="ch-pill soon">${plural(x.count, 'snooze')}</span>`)), 'No snoozes in this period.')}
        ${list('Recently skipped', r.recent_skips.map((x) => li(name(x.chore_id), where(x.chore_id), html`<span class="muted">${dayText(x.closed_on)}</span>`)), 'Nothing skipped.')}
        ${list('Who did it', r.who.map((x) => li(x.by, '', html`<b class="num">${plural(x.done, 'chore')}</b>`)), 'Nobody yet.')}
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

// ---------- the edit and add form ----------

const whereOf = (place?: string) => (place && /^(area|floor):/.test(place) ? place : 'house');

export function openForm(host: FamilyDashPanel, e: Event | undefined, o: { id?: string; place?: string } = {}) {
  const c = ctx(host);
  if (!c || !host.canWrite) return;
  const ch = o.id ? c.snap.chores.find((x) => x.id === o.id) : undefined;
  ui(host, { toast: null, form: {
    id: ch?.id, occ: c.snap.open.find((x) => x.chore_id === ch?.id)?.id, name: ch?.name ?? '', description: ch?.description ?? '',
    category_id: ch?.category_id ?? c.snap.categories[0]?.id ?? '', where: ch ? whereValue(ch) : whereOf(o.place),
    reset_days: String(ch?.reset_days ?? 7), show_before_days: String(ch?.show_before_days ?? 0), snooze_days: String(ch?.snooze_days ?? 1),
    fixed: ch?.fixed_schedule ?? false, error: '', busy: false,
  } });
  host.openSheet({ kind: 'chore', id: o.id, place: o.place, back: host.sheet ?? undefined }, e);
}

export const formTitle = (host: FamilyDashPanel): string => (host.choresUi.form?.id ? `Edit ${host.choresUi.form.name || 'chore'}` : 'Add chore');

const setForm = (host: FamilyDashPanel, p: Partial<FormDraft>) => { if (host.choresUi.form) ui(host, { form: { ...host.choresUi.form, ...p } }); };
const formInput = (d: FormDraft): Partial<ChoreInput> => ({
  name: d.name, description: d.description, category_id: d.category_id, ...whereFromValue(d.where), reset_days: Number(d.reset_days),
  show_before_days: Number(d.show_before_days === '' ? 0 : d.show_before_days), snooze_days: Number(d.snooze_days === '' ? 0 : d.snooze_days), fixed_schedule: d.fixed,
});

async function saveForm(host: FamilyDashPanel) {
  const d = host.choresUi.form;
  if (!d || d.busy) return;
  const input = formInput(d);
  const err = !host.canWrite ? 'A grown-up’s PIN is needed to change chores.' : stale(host) ? staleLine(host.choresAt, Date.now()) : formError(input);
  if (err) { setForm(host, { error: err }); return; }
  setForm(host, { busy: true, error: '' });
  try {
    const r = await saveChore(host.hass!, { ...input, name: d.name.trim() } as ChoreInput, { id: d.id, by: byName(host) });
    applySnap(host, r.snapshot);
    const due = r.snapshot.open.find((x) => x.chore_id === r.id)?.due;
    toast(host, { text: d.id ? `${d.name.trim()} saved. The open one keeps its due date.` : `Added ${d.name.trim()}${due ? `. Due ${dayText(due)}.` : '.'}` });
    host.closeSheet();
  } catch (e) { setForm(host, { busy: false, error: e instanceof Error ? e.message : 'Try again in a moment.' }); }
}

async function archive(host: FamilyDashPanel) {
  const d = host.choresUi.form;
  if (!d?.id || !host.canWrite || stale(host)) return;
  try {
    applySnap(host, (await archiveChore(host.hass!, d.id, byName(host))).snapshot);
    toast(host, { text: `${d.name} archived. Its history stays.` });
    host.closeSheet();
  } catch (e) { setForm(host, { error: e instanceof Error ? e.message : 'Try again in a moment.' }); }
}

export function sheetChoreForm(host: FamilyDashPanel): TemplateResult {
  const c = ctx(host);
  const d = host.choresUi.form;
  if (!c || !d) return html``;
  const set = (p: Partial<FormDraft>) => setForm(host, { ...p, error: '' });
  const val = (e: Event) => (e.target as HTMLInputElement).value;
  const opts = c.where.some((o) => o.value === d.where) ? c.where : [...c.where, { value: d.where, label: c.name(d.where), indent: false }];
  const open = c.snap.open.find((x) => x.chore_id === d.id);
  const reset = Number(d.reset_days);
  const num = (label: string, key: 'reset_days' | 'show_before_days' | 'snooze_days', min: number) => html`<label class="fld">${label}
    <input class="ch-in" type="number" min=${min} inputmode="numeric" .value=${d[key]} @input=${(e: Event) => set({ [key]: val(e) })}></label>`;
  return html`<form class="addform ch-form" novalidate @submit=${(e: Event) => { e.preventDefault(); void saveForm(host); }}>
      ${staleBanner(host)}
      <label class="fld">Name<input class="ch-in" type="text" maxlength="100" .value=${d.name} @input=${(e: Event) => set({ name: val(e) })}></label>
      <label class="fld">Description<textarea class="ch-in" rows="2" maxlength="500" .value=${d.description} @input=${(e: Event) => set({ description: val(e) })}></textarea></label>
      <div class="ch-two">
        <label class="fld">Category<select class="ch-in" @change=${(e: Event) => set({ category_id: val(e) })}>${c.snap.categories.map((k) => html`<option value=${k.id} ?selected=${k.id === d.category_id}>${k.name}</option>`)}</select></label>
        <label class="fld">Where<select class="ch-in" @change=${(e: Event) => set({ where: val(e) })}>
          ${opts.map((o) => (o.divider ? html`<option disabled>──────────</option>` : html`<option value=${o.value} ?selected=${o.value === d.where}>${o.indent ? '\u00a0\u00a0\u00a0\u00a0' : ''}${o.label}</option>`))}</select></label>
      </div>
      <div class="ch-three">${num('Every (days)', 'reset_days', 1)}${num('Show early (days)', 'show_before_days', 0)}${num('Snooze (days)', 'snooze_days', 0)}</div>
      <label class="fld chk"><input type="checkbox" .checked=${d.fixed} @change=${(e: Event) => set({ fixed: (e.target as HTMLInputElement).checked })}><span>Keep a fixed schedule (next due counts from the old due date)</span></label>
      <p class="muted ch-note">${d.id && open ? `New periods apply from the next one. The open one stays due ${dayText(open.due)}; use Restart schedule to move it.`
    : Number.isInteger(reset) && reset >= 1 ? `First due ${dayText(addDays(c.snap.today, reset))} (today + every).` : ''}</p>
      ${d.id ? html`<div class="ch-two"><button type="button" class="ch-btn" ?disabled=${off(host) || !d.occ} @click=${async () => { if (d.occ && await doAct(host, d.occ, 'restart')) host.closeSheet(); }}>Restart schedule</button>
        <hold-button class="ch-arch" style="--hold-h:56px;--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label="Archive chore" spoken=${`Archive ${d.name}, hold`} duration="1200"
          ?disabled=${off(host)} @confirm=${() => archive(host)}></hold-button></div>` : nothing}
      <div class="formfoot">
        ${d.error ? html`<p class="ch-err" role="alert">${d.error}</p>` : nothing}
        <button class="save" type="submit" ?disabled=${d.busy || stale(host)}>${d.busy ? 'Saving…' : d.id ? 'Save changes' : 'Add chore'}</button>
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

async function saveCat(host: FamilyDashPanel, e: Event, id?: string) {
  const box = (e.currentTarget as HTMLElement).closest('.ch-catrow')!;
  const name = box.querySelector<HTMLInputElement>('input')!.value.trim();
  const icn = box.querySelector<HTMLSelectElement>('select')!.value;
  if (!name) { toast(host, { text: 'Give the category a name.', err: true }); return; }
  try {
    applySnap(host, (await saveCategory(host.hass!, { id, name, icon: icn })).snapshot);
    toast(host, { text: id ? `${name} saved.` : `Added the ${name} category.` });
    if (!id) { box.querySelector<HTMLInputElement>('input')!.value = ''; }
  } catch (x) { failed(host, x); }
}

export function sheetManage(host: FamilyDashPanel): TemplateResult {
  const c = ctx(host);
  if (!c) return html`<p class="muted">${host.choresErr || 'Loading chores…'}</p>`;
  const h = host.hass!;
  const floorRank = (ch: Chore) => {
    if (ch.where_kind === 'house') return -1;
    const fid = ch.where_kind === 'floor' ? ch.where_id : c.areaFloor[ch.where_id ?? ''];
    const i = c.fl.findIndex((f) => f.id === fid);
    return i < 0 ? 998 : i;
  };
  const chores = [...c.snap.chores].sort((a, b) => floorRank(a) - floorRank(b) || a.name.localeCompare(b.name));
  const placeOfChore = (ch: Chore) => c.name(KINDS(ch.where_kind, ch.where_id));
  const edit = host.settingsMode === 'house';
  const admin = !!h.user?.is_admin;
  const sum = c.snap.settings.summary_enabled;
  const catRow = (id: string | undefined, name: string, ic: string) => html`<div class="ch-catrow">${id ? icon(categoryIcon(ic), 'i ch-ci') : nothing}
    <input class="ch-in" type="text" maxlength="40" .value=${name} aria-label=${id ? `Name of ${name}` : 'New category name'} placeholder=${id ? '' : 'New category'}>
    <select class="ch-in" aria-label="Icon">${ICON_KEYS.map((k) => html`<option value=${k} ?selected=${k === ic}>${ICON_WORD[k]}</option>`)}</select>
    <button class="ch-btn" ?disabled=${off(host) || (!id && c.snap.categories.length >= 20)} @click=${(e: Event) => saveCat(host, e, id)}>${id ? 'Save' : 'Add category'}</button></div>`;
  return html`<div class="ch-manage">${staleBanner(host)}
      <div class="ch-gh"><p class="muted">${plural(chores.length, 'chore')}</p>
        <button class="addbtn" ?disabled=${off(host)} @click=${(e: Event) => openForm(host, e, {})}>${icon(mdiPlus)}Add chore</button></div>
      <div class="ch-scroll"><table class="ch-table wide"><thead><tr><th scope="col">Chore</th><th scope="col">Room</th><th scope="col">Category</th><th scope="col">Every</th><th scope="col">Show early</th><th scope="col">Snooze</th><th scope="col">Next due</th><th scope="col"><span class="ch-vh">Edit</span></th></tr></thead>
        <tbody>${chores.map((ch) => { const o = c.snap.open.find((x) => x.chore_id === ch.id); return html`<tr><th scope="row">${ch.name}</th><td>${placeOfChore(ch)}</td>
          <td><span class="ch-cn">${icon(categoryIcon(c.snap.categories.find((k) => k.id === ch.category_id)?.icon), 'i ch-ci')}${c.cat(ch.category_id)}</span></td>
          <td>${everyText(ch.reset_days).replace('every ', '')}</td><td>${plural(ch.show_before_days, 'day')}</td><td>${plural(ch.snooze_days, 'day')}</td><td class="num">${o ? dayText(o.due) : '—'}</td>
          <td><button class="ch-btn" aria-label=${`Edit ${ch.name}`} ?disabled=${off(host)} @click=${(e: Event) => openForm(host, e, { id: ch.id })}>Edit</button></td></tr>`; })}</tbody></table></div>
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
    ${t.undo !== undefined ? html`<button class="ch-un" ?disabled=${host.choresUi.busy} @click=${() => undoLast(host)}>Undo</button>` : nothing}
    <button class="ch-x" aria-label="Dismiss" @click=${() => ui(host, { toast: null })}>${icon(mdiClose)}</button></div>`;
}

/** Sheets that write: they close when the grown-up's PIN time ends. */
export const writeSheet = (s: Sheet | null): boolean => !!s && (s.kind === 'chore' || s.kind === 'snooze' || s.kind === 'chores');

/** Rooms' second bar (All chores, Chore report). */
export function renderChoreBar(host: FamilyDashPanel): TemplateResult {
  const n = allCount(host);
  return html`<div class="seg" role="tablist" aria-label="Chores">
      <button role="tab" aria-selected=${host.floor === '_chores' ? 'true' : 'false'} @click=${() => { host.floor = '_chores'; }}>${icon(mdiFormatListChecks)}All chores${n ? html`<small class="num">${n}</small>` : nothing}</button>
      <button role="tab" aria-selected=${host.floor === '_report' ? 'true' : 'false'} @click=${() => openReport(host)}>${icon(mdiChartBar)}Chore report</button></div>`;
}

