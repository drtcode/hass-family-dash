// The calendar view and its sheets: load events, the add and edit form, delete, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import {
  mdiChevronRight, mdiChevronLeft, mdiPlus as mdiAdd, mdiMapMarkerOutline, mdiCalendarOutline, mdiPencilOutline,
} from '@mdi/js';
import { house } from '../discover';
import {
  calendarsAvailable, parseEvents, eventTitle, createData, eventToFields, fieldsError, updateMessage, NOTES_MAX,
} from '../model';
import {
  addDays, clock, dayKey, dayLabel, hour24, longDate, monthLabel, monthStart, rangeDays, shortDay, zonedMidnight,
  type CalRange,
} from '../time';
import type { CalEvent } from '../types';
import { renderGrownUp } from './kidsafe';
import { type Draft, cutOff, icon } from './shared';

/** Calendar view state, remembered on this screen. */
export const CAL_KEY = 'family-dash-calendar';

export const CAL_RANGES: Array<[CalRange, string]> = [['today', 'Today'], ['3days', '3 days'], ['week', 'Week'], ['month', 'Month']];

/** HA calendar features: create and delete events. */
export const CAN_CREATE = 1, CAN_DELETE = 2, CAN_UPDATE = 4;

/**
 * Events from every calendar that's online, between two days of the house's calendar (end exclusive). A calendar whose call fails
 * keeps its events from `last`, when given: a failed reload leaves what the screen already shows.
 */
export async function fetchEvents(host: FamilyDashPanel, from: string, to: string, last: CalEvent[] = []): Promise<CalEvent[]> {
  const h = host.hass!;
  const tz = h.config.time_zone;
  const start = zonedMidnight(from, tz);
  const end = zonedMidnight(to, tz);
  const { ok } = calendarsAvailable(h);
  const lists = await Promise.all(ok.map(async (id) => {
    try {
      const raw = await h.callApi<any[]>('GET', `calendars/${id}?start=${start.toISOString()}&end=${end.toISOString()}`);
      return parseEvents(id, raw, (d) => zonedMidnight(d, tz));
    } catch { return last.filter((e) => e.calendar === id); }
  }));
  return lists.flat().sort((a, b) => a.start.getTime() - b.start.getTime() || Number(b.allDay) - Number(a.allDay));
}

export async function loadEvents(host: FamilyDashPanel) {
  if (!host.hass) return;
  const today = dayKey(host.now, host.hass.config.time_zone);
  const call = ++host.eventsCall;
  const events = await fetchEvents(host, today, addDays(today, 8), host.events);
  if (call !== host.eventsCall) return; // a newer call has run since: a slow first fetch must not overwrite its answer
  host.events = events;
  if (host.view === 'calendar') loadCalendar(host, true);
}

/** The Calendar view's days: fetched when the range changes, and after every change to a calendar. */
export async function loadCalendar(host: FamilyDashPanel, force = false) {
  if (!host.hass) return;
  const days = rangeDays(host.calRange, dayKey(host.now, host.hass.config.time_zone), host.calMonth);
  const last = days[days.length - 1];
  const key = `${days[0]}|${last}`;
  if (!force && key === host.calLoaded && host.calEvents) return;
  host.calLoaded = key;
  if (!force) host.calEvents = null;
  const list = await fetchEvents(host, days[0], addDays(last, 1));
  if (host.calLoaded === key) host.calEvents = list;
}

export function setCal(host: FamilyDashPanel, patch: { range?: CalRange; hidden?: string[]; month?: number }) {
  if (patch.range) { host.calRange = patch.range; host.calMonth = 0; host.calDay = ''; }
  if (patch.hidden) host.calHidden = patch.hidden;
  if (patch.month != null) { host.calMonth = patch.month; host.calDay = ''; }
  saveCal(host);
  loadCalendar(host);
}

export function saveCal(host: FamilyDashPanel) {
  try { localStorage.setItem(CAL_KEY, JSON.stringify({ range: host.calRange, hidden: host.calHidden, last: host.calLast })); } catch { /* ignore */ }
}

export function openAdd(host: FamilyDashPanel, e?: Event) {
  const h = host.hass!;
  const tz = h.config.time_zone;
  const today = dayKey(host.now, tz);
  const hr = Math.min(22, hour24(host.now, tz) + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  const cals = host.writable(CAN_CREATE);
  const date = host.calDay && host.calDay >= today ? host.calDay : today;
  host.draft = {
    title: '', calendar: (cals.find((c) => c.entity === host.calLast) ?? cals[0])?.entity ?? '', allDay: false, date, endDate: date,
    start: `${pad(hr)}:00`, end: `${pad(hr + 1)}:00`, location: '', notes: '', error: '', busy: false,
  };
  host.openSheet({ kind: 'add' }, e);
}

export function canEdit(host: FamilyDashPanel, ev: CalEvent): boolean {
  return host.canWrite && !!ev.uid && host.writable(CAN_UPDATE).some((c) => c.entity === ev.calendar);
}

export function openEdit(host: FamilyDashPanel, ev: CalEvent, e?: Event) {
  host.draft = { ...eventToFields(ev, host.hass!.config.time_zone), error: '', busy: false, editing: ev };
  host.openSheet({ kind: 'add' }, e);
}

export async function saveDraft(host: FamilyDashPanel) {
  const d = host.draft!;
  const fail = (error: string) => { host.draft = { ...d, error, busy: false }; };
  const bad = fieldsError(d);
  if (bad) return fail(bad);
  const h = host.hass!;
  const ev = d.editing;
  host.draft = { ...d, busy: true, error: '' };
  try {
    if (ev) await h.callWS(updateMessage(ev, d, h.config.time_zone));
    else {
      await h.callService('calendar', 'create_event', { entity_id: d.calendar, ...createData(d) });
      host.calLast = d.calendar;
      saveCal(host);
    }
  } catch (err) {
    return fail(`Couldn’t ${ev ? 'save' : 'add'} it: ${String((err as { message?: string })?.message ?? 'Home Assistant refused').slice(0, 100)}`);
  }
  host.draft = null;
  host.closeSheet();
  loadCalendar(host, true);
  await loadEvents(host);
  if (ev) reopenEdited(host, ev, d);
}

/** After an edit: show the event again, as it is now, if it's still in the days we have. */
export async function reopenEdited(host: FamilyDashPanel, ev: CalEvent, d: Draft) {
  const tz = host.hass!.config.time_zone;
  const from = d.date;
  const list = await fetchEvents(host, from, addDays(d.endDate, 1)).catch(() => [] as CalEvent[]);
  const same = (x: CalEvent) => x.calendar === ev.calendar && x.uid === ev.uid && (!ev.recurrenceId || dayKey(x.start, tz) === from);
  const now = list.find(same);
  if (now && !host.sheet) host.openSheet({ kind: 'event', ev: now });
}

export async function deleteEvent(host: FamilyDashPanel, ev: CalEvent) {
  try {
    await host.hass!.callWS({ type: 'calendar/event/delete', entity_id: ev.calendar, uid: ev.uid, ...(ev.recurrenceId ? { recurrence_id: ev.recurrenceId } : {}) });
    host.closeSheet();
    loadEvents(host);
    loadCalendar(host, true);
  } catch {
    host.closeSheet();
    host.error = `Couldn’t delete “${eventTitle(host.hass!, ev)}”`;
  }
}

// ---------- calendar ----------

export function renderCalendar(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const tz = h.config.time_zone;
  const today = dayKey(host.now, tz);
  const cals = house(h).calendars;
  const list = (host.calEvents ?? []).filter(host.shownCal);
  const days = rangeDays(host.calRange, today, host.calMonth);
  /** Events on a day, including ones that started earlier and run into it (end is exclusive). */
  const onDay = (key: string) => list.filter((e) =>
    dayKey(e.start, tz) <= key && key <= dayKey(new Date(Math.max(e.start.getTime(), e.end.getTime() - 1)), tz));
  const color = (id: string) => cals.find((c) => c.entity === id)?.color ?? 'var(--muted)';
  const toggleCal = (id: string) => {
    const hidden = host.calHidden.includes(id) ? host.calHidden.filter((x) => x !== id) : [...host.calHidden, id];
    host.setCal({ hidden: hidden.length >= cals.length ? [] : hidden });
  };
  const add = host.canWrite && host.writable(CAN_CREATE).length
    ? html`<button class="addbtn" ?disabled=${cutOff(host)} @click=${(e: Event) => openAdd(host, e)}>${icon(mdiAdd)}Add event</button>` : nothing;

  const row = (e: CalEvent, key: string) => {
    const t = clock(e.start, tz);
    const cont = !e.allDay && dayKey(e.start, tz) < key;
    return html`<button class="ev" @click=${(ev: Event) => host.openSheet({ kind: 'event', ev: e }, ev)}>
        ${e.allDay ? html`<div class="when allday">All day</div>` : cont ? html`<div class="when allday">Cont.</div>` : html`<div class="when num">${t.time}<small>${t.ampm}</small></div>`}
        <div class="what"><b>${eventTitle(h, e)}</b>${e.location ? html`<span>${e.location}</span>` : nothing}</div>
        <span class="dot" style="background:${color(e.calendar)}"></span>
      </button>`;
  };
  const dayList = (keys: string[], emptyDays: boolean) => {
    const groups = keys.map((k) => [k, onDay(k)] as const).filter(([, evs]) => emptyDays || evs.length);
    if (!groups.length) return html`<div class="empty"><b>Nothing on the calendar</b><span>${host.calHidden.length ? 'Some calendars are hidden.' : 'Enjoy the quiet.'}</span></div>`;
    return html`${groups.map(([k, evs]) => html`<div class="day">${k === today ? 'Today' : k === addDays(today, 1) ? 'Tomorrow' : shortDay(k)}</div>
        ${evs.length ? evs.map((e) => row(e, k)) : html`<p class="muted nothing">Nothing planned</p>`}`)}`;
  };

  let body: TemplateResult;
  if (host.calEvents === null) body = html`<section class="card calbody"><p class="muted">Loading…</p></section>`;
  else if (host.calRange !== 'month') body = html`<section class="card calbody agenda">${dayList(days, host.calRange !== 'week')}</section>`;
  else {
    const first = monthStart(today, host.calMonth);
    const sel = host.calDay || (host.calMonth === 0 ? today : first);
    const inMonth = (k: string) => k.slice(0, 7) === first.slice(0, 7);
    const nav = html`<div class="monthnav">
        <button aria-label="Previous month" @click=${() => host.setCal({ month: host.calMonth - 1 })}>${icon(mdiChevronLeft)}</button>
        <b>${monthLabel(first)}</b>
        <button aria-label="Next month" @click=${() => host.setCal({ month: host.calMonth + 1 })}>${icon(mdiChevronRight)}</button></div>`;
    body = host.phone
      ? html`<section class="card calbody agenda">${nav}${dayList(days.filter(inMonth), false)}</section>`
      : html`<div class="monthwrap">
          <section class="card month">${nav}
            <div class="mgrid7" role="grid" aria-label=${monthLabel(first)}>
              ${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => html`<span class="wd" aria-hidden="true">${d}</span>`)}
              ${days.map((k) => {
              const evs = onDay(k);
              return html`<button role="gridcell" class="mday ${inMonth(k) ? '' : 'out'} ${k === today ? 'today' : ''}" aria-selected=${k === sel ? 'true' : 'false'}
                  aria-label=${`${shortDay(k)}: ${evs.length ? `${evs.length} event${evs.length > 1 ? 's' : ''}` : 'nothing'}`} @click=${() => { host.calDay = k; }}>
                  <span class="num">${Number(k.slice(8))}</span>
                  <span class="dots">${evs.slice(0, 3).map((e) => html`<i style="background:${color(e.calendar)}"></i>`)}</span>
                </button>`;
            })}
            </div>
          </section>
          <section class="card calbody agenda">${dayList([sel], true)}</section>
        </div>`;
  }

  return html`<div class="page-h"><h1>Calendar</h1><div class="pgr">${renderGrownUp(host)}${add}</div></div>
      <div class="calbar">
        <div class="seg" role="tablist" aria-label="Range">${CAL_RANGES.map(([r, label]) => html`<button role="tab" aria-selected=${host.calRange === r ? 'true' : 'false'}
          @click=${() => host.setCal({ range: r })}>${label}</button>`)}</div>
        ${cals.length > 1 ? html`<div class="calchips" role="group" aria-label="Calendars">
          <button class="cchip" aria-pressed=${host.calHidden.length ? 'false' : 'true'} @click=${() => host.setCal({ hidden: [] })}>All</button>
          ${cals.map((c) => html`<button class="cchip" aria-pressed=${host.calHidden.length && !host.calHidden.includes(c.entity) ? 'true' : 'false'}
            @click=${() => (host.calHidden.length ? toggleCal(c.entity) : host.setCal({ hidden: cals.filter((x) => x.entity !== c.entity).map((x) => x.entity) }))}>
            <i style="background:${c.color}"></i>${c.label}</button>`)}
        </div>` : nothing}
      </div>
      ${body}`;
}

export function sheetAdd(host: FamilyDashPanel): TemplateResult {
  const d = host.draft;
  if (!d) return html``;
  const set = (patch: Partial<Draft>) => {
    const next = { ...host.draft!, ...patch, error: '' };
    if (patch.date && next.endDate < patch.date) next.endDate = patch.date; // moving the day carries the end along
    host.draft = next;
  };
  const val = (e: Event) => (e.target as HTMLInputElement).value;
  const editing = !!d.editing;
  const cals = editing ? house(host.hass!).calendars.filter((c) => c.entity === d.calendar) : host.writable(CAN_CREATE);
  if (!cals.length) return html`<p class="muted">None of the calendars here can take new events.</p>`;
  const spans = d.endDate !== d.date;
  return html`<form class="addform" @submit=${(e: Event) => { e.preventDefault(); saveDraft(host); }}>
      <label class="fld"><span>What</span><input type="text" maxlength="120" .value=${d.title} placeholder="Swim lessons" @input=${(e: Event) => set({ title: val(e) })}></label>
      ${editing ? html`<div class="fld"><span>Calendar</span><p class="calfixed"><i style="background:${cals[0].color}"></i>${cals[0].label}</p></div>`
      : cals.length > 1 ? html`<div class="fld"><span>Calendar</span><div class="calchips">${cals.map((c) => html`<button type="button" class="cchip" aria-pressed=${d.calendar === c.entity ? 'true' : 'false'}
        @click=${() => set({ calendar: c.entity })}><i style="background:${c.color}"></i>${c.label}</button>`)}</div></div>` : nothing}
      <div class="row2">
        <label class="fld"><span>${d.allDay && spans ? 'First day' : 'Day'}</span><input type="date" .value=${d.date} @input=${(e: Event) => set({ date: val(e) })}></label>
        <label class="fld chk"><input type="checkbox" .checked=${d.allDay} @change=${(e: Event) => set({ allDay: (e.target as HTMLInputElement).checked })}><span>All day</span></label>
      </div>
      ${d.allDay ? html`<label class="fld"><span>Last day <small>(for more than one day)</small></span><input type="date" name="enddate" .value=${d.endDate} min=${d.date} @input=${(e: Event) => set({ endDate: val(e) })}></label>`
      : html`<div class="row2">
        <label class="fld"><span>Starts</span><input type="time" .value=${d.start} @input=${(e: Event) => set({ start: val(e) })}></label>
        <label class="fld"><span>Ends</span><input type="time" .value=${d.end} @input=${(e: Event) => set({ end: val(e) })}></label>
      </div>
      ${spans ? html`<label class="fld"><span>Ends on</span><input type="date" name="enddate" .value=${d.endDate} min=${d.date} @input=${(e: Event) => set({ endDate: val(e) })}></label>` : nothing}`}
      <label class="fld"><span>Where <small>(optional)</small></span><input type="text" maxlength="120" .value=${d.location} @input=${(e: Event) => set({ location: val(e) })}></label>
      <label class="fld"><span>Notes <small>(optional)</small></span><textarea name="notes" rows="3" maxlength=${NOTES_MAX} .value=${d.notes} @input=${(e: Event) => set({ notes: val(e) })}></textarea></label>
      <div class="formfoot">
        ${d.error ? html`<p class="ferr" role="alert">${d.error}</p>` : nothing}
        <button class="save" type="submit" ?disabled=${d.busy || cutOff(host)}>${editing ? (d.busy ? 'Saving…' : 'Save changes') : d.busy ? 'Adding…' : 'Add event'}</button>
      </div>
    </form>`;
}

export function sheetEvent(host: FamilyDashPanel, ev: CalEvent): TemplateResult {
  const h = host.hass!;
  const tz = h.config.time_zone;
  const cal = house(h).calendars.find((c) => c.entity === ev.calendar);
  const day = (d: Date) => `${dayLabel(d, host.now, tz)}, ${longDate(d, tz)}`.replace(/^(Today|Tomorrow), (.*)$/, '$1 · $2');
  const t = (d: Date) => { const c = clock(d, tz); return `${c.time} ${c.ampm}`; };
  const lastDay = new Date(ev.end.getTime() - (ev.allDay ? 1 : 0));
  const sameDay = dayKey(ev.start, tz) === dayKey(lastDay, tz);
  const when = ev.allDay ? (sameDay ? `${day(ev.start)} · All day` : `${day(ev.start)} to ${day(lastDay)}`)
    : sameDay ? `${day(ev.start)} · ${t(ev.start)} to ${t(ev.end)}` : `${day(ev.start)} ${t(ev.start)} to ${day(ev.end)} ${t(ev.end)}`;
  return html`<div class="evsheet">
      <p class="erow">${icon(mdiCalendarOutline)}<span>${when}</span></p>
      ${cal ? html`<p class="erow"><span class="dot" style="background:${cal.color}"></span><span>${cal.label}</span></p>` : nothing}
      ${ev.location ? html`<p class="erow">${icon(mdiMapMarkerOutline)}<span>${ev.location}</span></p>` : nothing}
      ${ev.description ? html`<p class="edesc">${ev.description}</p>` : nothing}
      ${canEdit(host, ev) ? html`<button class="editbtn" ?disabled=${cutOff(host)} @click=${(e: Event) => openEdit(host, ev, e)}>${icon(mdiPencilOutline)}Edit${ev.recurrenceId ? ' this time' : ''}</button>` : nothing}
      ${host.canWrite && ev.uid && host.writable(CAN_DELETE).some((c) => c.entity === ev.calendar)
      ? html`<hold-button class="del" style="--hold-h:56px;--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label="Hold to delete"
            spoken=${`Delete ${eventTitle(h, ev)}${ev.recurrenceId ? ', this time only' : ''}, hold`} duration="1200" ?disabled=${cutOff(host)} @confirm=${() => deleteEvent(host, ev)}></hold-button>
          ${ev.recurrenceId ? html`<p class="muted note">Deletes this one only; the rest of the series stays.</p>` : nothing}` : nothing}
    </div>`;
}
