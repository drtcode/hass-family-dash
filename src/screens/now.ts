// The Now screen: header, update notice, attention strip, agenda, warmth, forecast, scenes, lights and appliances, plus the battery and forecast sheets, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import {
  mdiFire, mdiLightbulbOutline, mdiMenu, mdiUpdate, mdiPalette, mdiChevronRight, mdiWaterOutline, mdiWeatherWindy,
  mdiBatteryOutline, mdiWater, mdiCheck, mdiBellOutline, mdiChevronDown, mdiCogOutline, mdiTelevisionOff, mdiInformationOutline,
} from '@mdi/js';
import { house } from '../discover';
import type { ApplianceVM } from '../appliances';
import {
  alerts, APPLIANCE_ICON, applianceChips, applianceIcon, nowAppliances, type AlertVM, batteries, calendarsAvailable, climates,
  isUnavailable, lights, people, round, scenes, eventTitle, weatherInfo,
} from '../model';
import { rain, type RainPer } from '../rain';
import { openSettings } from './settings';
import { isDown, arrSetup, type ArrApp } from '../arr';
import { clock, dayKey, dayLabel, dayOffset, hour24, longDate, shortHour } from '../time';
import type { CalEvent, Forecast } from '../types';
import { tapPerson } from './kidsafe';
import { pinKids } from '../kids';
import { personKey } from '../arr';
import { renderToggle } from './rooms';
import { LOADER_HINT_KEY, RESTART_DETAIL, RESTART_TITLE, applyUpdate, atTime, availableUpdate, cutOff, icon, kidUser, restartHa } from './shared';

export function renderHeader(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const tz = h.config.time_zone;
  const c = clock(host.now, tz);
  const hr = hour24(host.now, tz);
  const greeting = hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const w = h.states[house(h).weather];
  const wi = weatherInfo(w?.state, host.grade === 'evening');
  const today = host.daily?.[0];
  const ppl = people(h);
  const kids = new Set(kidUser(h) ? pinKids(h).map((k) => k.id) : []);
  return html`<header class="top">
      <div class="clockrow">
        <button class="menu" aria-label="Home Assistant menu" @click=${() => host.dispatchEvent(new Event('hass-toggle-menu', { bubbles: true, composed: true }))}>${icon(mdiMenu)}</button>
        <div class="clock num">${c.time}<small>${c.ampm}</small></div>
        <div class="greet"><h1>${greeting}</h1><p>${longDate(host.now, tz)}</p></div>
      </div>
      <div class="topright">
        ${w && !isUnavailable(w) ? html`<div class="wx">${icon(wi.icon)}<div>
          <div class="t num">${round(w.attributes.temperature)}°</div>
          <div class="d">${wi.label}${today ? html` · H ${round(today.temperature)}° L ${round(today.templow)}°` : nothing}</div>
        </div></div>` : nothing}
        ${ppl.length ? html`<div class="vr"></div><div class="people">
          ${ppl.map((p) => {
          const inner = html`<div class="av" style="background-color:${p.color};${p.picture ? `background-image:url('${p.picture}')` : ''}">${p.picture ? '' : p.initial}</div>
              <span>${p.name}</span>${p.where ? html`<small>${p.where}</small>` : nothing}`;
          // Tap your name for adult mode, or to sign in with a kid PIN. Every name answers: the pad says what to do when it can't unlock.
          const sign = kids.has(personKey(p)) ? 'sign in' : 'adult mode';
          return html`<button class="person ${p.away ? 'away' : ''}" style="--ring:${p.color}" aria-label=${`${p.name}: ${sign}`} @click=${(e: Event) => tapPerson(host, e, p.entity, p.name)}>${inner}</button>`;
        })}
        </div>` : nothing}
      </div>
    </header>`;
}

/**
 * Everything the strip could say, most urgent first: alerts (appliance trouble
 * included), running appliances (least time left first), done ones, the update,
 * then batteries and chores.
 */
export function stripItems(host: FamilyDashPanel): AlertVM[] {
  const h = host.hass!;
  const base = alerts(h, host.now, host.events, new Set(host.calHidden));
  const urgent = base.filter((a) => a.level === 'alert');
  // The appliances card on Now shows running and done; the strip keeps only appliance alerts.
  const appl = house(h).appliances.length ? [] : applianceChips(h, host.now).filter((c) => !urgent.some((u) => u.id === c.id));
  const up = availableUpdate(host);
  // A newer release shows alone while a restart waits, so one restart covers both.
  const update: AlertVM[] = host.updating ? [{ id: 'update', level: 'info', icon: mdiUpdate, title: host.updating }]
    : up ? [{ id: 'update', level: 'info', icon: mdiUpdate, title: `Update ${up} ready`, detail: `You have ${__DASH_VERSION__}. Signed by you.`, action: { label: 'Hold to update', hold: true, domain: '', service: '', entity: up } }]
    : host.files === 'restart' ? [{ id: 'restart', level: 'info', icon: mdiUpdate, title: RESTART_TITLE, detail: RESTART_DETAIL, action: { label: 'Hold to restart', hold: true, domain: '', service: '', entity: '' } }] : [];
  // What the last update or restart came to (I-063): shown until tapped.
  const said: AlertVM[] = host.filesMsg ? [{ id: 'files-msg', level: 'info', icon: mdiInformationOutline, title: host.filesMsg }] : [];
  // Installs from before v0.10.0 have the old loader, which re-downloads dash.js every 10 minutes.
  const loader: AlertVM[] = h.user?.is_admin && (window as any).__FD_LOADER__ !== 2 && !host.loaderHintSeen && host.files !== 'restart'
    ? [{ id: 'loader', level: 'info', icon: mdiUpdate, title: 'This screen has an old copy cached', detail: 'Tap the version number, bottom right, to reload it. Tap here to hide.' }] : [];
  const tz = h.config.time_zone;
  const arrDown: AlertVM[] = (['sonarr', 'radarr'] as ArrApp[]).filter((a) => isDown(host.arrHealth[a]) && arrSetup(h)[a] === 'ready').map((a) => ({
    id: `arr:${a}`, level: 'info', icon: mdiTelevisionOff, title: host.arrHealth[a]!.msg,
    detail: `${a === 'sonarr' ? 'TV' : 'Movies'} may be out of date · since ${atTime(host.arrHealth[a]!.since, tz)}`,
  }));
  const err: AlertVM[] = host.error ? [{ id: 'err', level: 'alert', icon: mdiLightbulbOutline, title: host.error, detail: 'Try again in a moment' }] : [];
  return [...err, ...urgent, ...said, ...appl, ...update, ...arrDown, ...base.filter((a) => a.level !== 'alert'), ...loader];
}

export function renderChip(host: FamilyDashPanel, a: AlertVM): TemplateResult {
  if (a.id === 'loader') {
    return html`<button class="chip ${a.level}" @click=${() => { host.loaderHintSeen = true; try { localStorage.setItem(LOADER_HINT_KEY, '1'); } catch { /* ignore */ } }}>
        ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span></button>`;
  }
  if (a.id === 'files-msg') { // a whole sentence: it wraps, and a tap hides it
    return html`<button class="chip ${a.level} wide" @click=${() => { host.filesMsg = ''; }}>${icon(a.icon)}<b>${a.title}</b></button>`;
  }
  if (a.id === 'batteries') {
    return html`<button class="chip ${a.level} more" @click=${(e: Event) => host.openSheet({ kind: 'batteries' }, e)} aria-label=${`${a.title}: show all batteries`}>
        ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span>${icon(mdiChevronRight, 'i chev')}</button>`;
  }
  if (a.id === 'chores') { // House chores (v0.31.0): a tap opens Rooms > All chores
    return html`<button class="chip ${a.level} more" @click=${() => host.openChores()}>
        ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span>${icon(mdiChevronRight, 'i chev')}</button>`;
  }
  if (a.appliance && !a.action) {
    return html`<button class="chip ${a.level} more" @click=${(e: Event) => host.openSheet({ kind: 'appliance', id: a.appliance! }, e)}>
        ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span>${icon(mdiChevronRight, 'i chev')}</button>`;
  }
  return html`<div class="chip ${a.level}${a.id === 'restart' || (a.id === 'update' && !a.action) ? ' wide' : ''}">
      ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span>
      ${a.action ? html`<hold-button label=${a.action.label} ?disabled=${cutOff(host)} @confirm=${() => (a.id === 'update' ? applyUpdate(host, a.action!.entity) : a.id === 'restart' ? restartHa(host) : host.call(a.action!.domain, a.action!.service, a.action!.entity))}></hold-button>` : nothing}
    </div>`;
}

export function renderStrip(host: FamilyDashPanel): TemplateResult {
  const list = host.stripItems();
  if (!list.length) return html`<div class="allclear" role="status"><i></i>All clear: doors, water and batteries are fine.</div>`;
  // Three chips at most; on overflow the third says "+N more" and opens the whole list.
  const shown = list.length > 3 ? list.slice(0, 2) : list;
  const more = list.length - shown.length;
  return html`<div class="strip" role="status">
      ${shown.map((a) => renderChip(host, a))}
      ${more ? html`<button class="chip info more smore" @click=${(e: Event) => host.openSheet({ kind: 'strip' }, e)} aria-label=${`${more} more notices`}>
        ${icon(mdiBellOutline)}<b>+${more} more</b><span class="d">${list.slice(2).map((a) => a.title).join(' · ')}</span>${icon(mdiChevronRight, 'i chev')}</button>` : nothing}
    </div>`;
}

export function shownEvents(host: FamilyDashPanel): CalEvent[] { return host.events.filter(host.shownCal); }

/**
 * Where Now's left column scrolls by itself (the short wall tablet), Today gives up events until the column fits (I-108); elsewhere the page scrolls
 * and Today shows all. The rule is TodayFitter in fit.ts; this measures. The key holds what changes the column's height but not the events shown, taken
 * from all of the events (not the rows drawn: each step would then change the key and reset the rows, for ever).
 */
export function fitToday(host: FamilyDashPanel) {
  const col = host.renderRoot.querySelector<HTMLElement>('main.now .cols > .col:not(.right)');
  if (!col || host.phone || getComputedStyle(col).overflowY !== 'auto') {
    host.todayFit.reset();
    if (host.todayRows !== null) host.todayRows = null;
    return;
  }
  const h = host.hass!;
  const key = [col.clientHeight, col.querySelector<HTMLElement>('section[aria-labelledby="wm"]')?.offsetHeight ?? 0,
    dayKey(host.now, h.config.time_zone), calendarsAvailable(h).offline.length, ...host.shownEvents.map((e) => `${e.uid ?? e.summary}@${e.start.getTime()}`)].join('|');
  const rows = host.todayFit.step(host.todayRows, col.querySelectorAll('.agenda .ev').length, key, col.clientHeight - col.scrollHeight);
  if (rows !== host.todayRows) host.todayRows = rows;
}

export function renderAgenda(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const tz = h.config.time_zone;
  const { offline } = calendarsAvailable(h);
  const upcoming = host.shownEvents.filter((e) => e.end.getTime() > host.now.getTime() || dayOffset(e.start, host.now, tz) === 0);
  const max = host.phone ? 6 : host.todayRows ?? 4;
  const allToday = upcoming.filter((e) => dayOffset(e.start, host.now, tz) <= 0);
  // Too many for the screen: drop what's already over first, then the latest.
  let todays = allToday;
  while (todays.length > max && !todays[0].allDay && todays[0].end.getTime() < host.now.getTime()) todays = todays.slice(1);
  todays = todays.slice(0, max);
  const moreToday = allToday.length - todays.length;
  const later = upcoming.filter((e) => dayOffset(e.start, host.now, tz) > 0).slice(0, Math.max(0, max - todays.length - (moreToday ? 1 : 0)));
  const next = todays.find((e) => !e.allDay && e.start.getTime() > host.now.getTime());
  const color = (id: string) => house(h).calendars.find((c) => c.entity === id)?.color ?? 'var(--muted)';

  const row = (e: CalEvent) => {
    const past = !e.allDay && e.end.getTime() < host.now.getTime();
    const t = clock(e.start, tz);
    const mins = Math.round((e.start.getTime() - host.now.getTime()) / 60_000);
    return html`<button class="ev ${past ? 'past' : ''}" @click=${(ev: Event) => host.openSheet({ kind: 'event', ev: e }, ev)}>
        ${e.allDay ? html`<div class="when allday">All day</div>` : html`<div class="when num">${t.time}<small>${t.ampm}</small></div>`}
        <div class="what"><b>${eventTitle(h, e)}</b>${e.location ? html`<span>${e.location}</span>` : nothing}</div>
        ${e === next && mins <= 180 ? html`<span class="pill">In ${mins} min</span>` : nothing}
        <span class="dot" style="background:${color(e.calendar)}"></span>
      </button>`;
  };

  let lastDay = '';
  return html`<section class="card agenda" aria-labelledby="ag">
      <div class="hd"><button class="hdlink" @click=${() => host.go('calendar')} aria-label="Today: open the calendar"><h2 id="ag">Today</h2>${icon(mdiChevronRight, 'i chev')}</button><span>${allToday.length ? `${allToday.length} on the calendar` : ''}</span></div>
      ${todays.length ? todays.map(row) : html`<div class="empty"><b>Nothing on the calendar today</b><span>${host.calHidden.length ? 'Some calendars are hidden.' : 'Enjoy the quiet.'}</span></div>`}
      ${moreToday ? html`<div class="day">${moreToday} more today</div>` : nothing}
      ${later.map((e) => {
      const label = dayLabel(e.start, host.now, tz);
      const head = label !== lastDay ? html`<div class="day">${label}</div>` : nothing;
      lastDay = label;
      return html`${head}${row(e)}`;
    })}
      ${offline.length ? html`<p class="note">${offline.length === 1 ? '1 calendar is' : `${offline.length} calendars are`} offline in Home Assistant, so some events may be missing.</p>` : nothing}
    </section>`;
}

export function renderWarmth(host: FamilyDashPanel): TemplateResult {
  const list = climates(host.hass!).filter((c) => !c.unavailable);
  return html`<section class="card link" aria-labelledby="wm">
      <div class="hd"><h2 id="wm">Warmth</h2><span>${list.filter((c) => c.heating).length} heating</span></div>
      <div class="warm">
        ${list.map((c) => html`<button class="wcell" aria-label=${`${c.name}: ${c.current}°, open`}
          @click=${(e: Event) => host.openSheet({ kind: 'device', id: c.entity, name: c.name }, e)}>
          <span class="n">${c.name}</span>
          <span class="v">${icon(mdiFire, `i flame ${c.heating ? '' : 'idle'}`)}<b class="c num">${c.current}°</b>
          <span class="tg num">${c.off ? 'Off' : c.target != null ? `→ ${c.target}°` : c.low != null && c.high != null ? `${c.low}–${c.high}°` : ''}</span></span>
        </button>`)}
      </div>
    </section>`;
}

export function renderForecast(host: FamilyDashPanel): TemplateResult {
  const tz = host.hass!.config.time_zone;
  const hrs = (host.hourly ?? []).filter((f) => Date.parse(f.datetime) > host.now.getTime() - 30 * 60_000).slice(0, 8);
  const more = (host.hourly?.length ?? 0) > hrs.length || (host.daily?.length ?? 0) > 1;
  const unit = rainUnit(host);
  const wet = hrs.some((f) => (rain(f.precipitation, unit, 'hour')?.drops ?? 0) > 0); // a drops row only when rain is coming
  return html`<section class="card fc ${more ? 'link' : ''}" aria-labelledby="fc" @click=${more ? (e: Event) => host.openSheet({ kind: 'forecast' }, e) : nothing}
      role=${more ? 'button' : nothing} tabindex=${more ? '0' : nothing} @keydown=${more ? (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); host.openSheet({ kind: 'forecast' }, e); } } : nothing}>
      <div class="hd"><h2 id="fc">Next hours</h2>${more ? html`<span>${icon(mdiChevronRight, 'i chev')}</span>` : nothing}</div>
      ${host.hourly === null ? html`<div class="hours" style="min-height:76px"></div>`
      : hrs.length ? html`<div class="hours">${hrs.map((f) => {
        const d = new Date(f.datetime);
        const hr = hour24(d, tz);
        const wi = weatherInfo(f.condition, hr < 7 || hr >= 17);
        const r = wet ? rain(f.precipitation, unit, 'hour') : null;
        return html`<div><span>${shortHour(d, tz)}</span>${icon(wi.icon)}<b class="num">${round(f.temperature)}°</b>
            ${wet ? html`<i class="drops" role=${r?.drops ? 'img' : nothing} aria-label=${r?.drops ? r.label : nothing} title=${r?.drops ? r.label : nothing}>${r?.drops ? drops(host, r.drops, false) : nothing}</i>` : nothing}</div>`;
      })}</div>`
      : html`<p class="muted">The forecast isn’t available right now.</p>`}
    </section>`;
}

/** A card's tiles, cut to `rows` rows when the column is short; the last place then opens all of them. */
export function fitted<T>(host: FamilyDashPanel, list: T[], rows: number | null): { shown: T[]; more: number } {
  if (rows === null || list.length <= rows * 3) return { shown: list, more: 0 };
  const shown = list.slice(0, rows * 3 - 1);
  return { shown, more: list.length - shown.length };
}

export function moreTile(host: FamilyDashPanel, n: number, what: string, kind: 'scenes' | 'lights'): TemplateResult {
  return html`<button class="tile moret" aria-label=${`${n} more ${what}: show all`} @click=${(e: Event) => host.openSheet({ kind }, e)}>
      ${icon(mdiChevronDown)}<span>${n} more</span></button>`;
}

export function sceneTile(host: FamilyDashPanel, s: { entity: string; name: string }): TemplateResult {
  return html`<button class="tile ${host.pending[s.entity] ? 'recent' : ''}" title=${s.name} aria-label=${s.name} ?disabled=${cutOff(host)} @click=${() => host.runScene(s.entity)}>
      ${icon(mdiPalette)}<span class="two">${s.name}</span>
    </button>`;
}

export function renderScenes(host: FamilyDashPanel, full = false): TemplateResult {
  const list = scenes(host.hass!).filter((s) => !s.unavailable);
  const { shown, more } = fitted(host, list, full ? null : host.sceneRows);
  const grid = html`<div class="grid3">${shown.map((s) => sceneTile(host, s))}${more ? moreTile(host, more, 'scenes', 'scenes') : nothing}</div>`;
  if (full) return grid;
  return html`<section class="card scenes" aria-labelledby="sc">
      <div class="hd"><h2 id="sc">Scenes</h2></div>${grid}
    </section>`;
}

export function renderLights(host: FamilyDashPanel, full = false): TemplateResult {
  const list = lights(host.hass!);
  const onCount = list.filter((l) => (host.pending[l.entity] ?? (l.on ? 'on' : 'off')) === 'on').length;
  const { shown, more } = fitted(host, list, full ? null : host.lightRows);
  const grid = html`<div class="grid3 lights-grid">${shown.map((l) => renderToggle(host, l.entity, l.name))}${more ? moreTile(host, more, 'lights', 'lights') : nothing}</div>`;
  if (full) return grid;
  return html`<section class="card lights" aria-labelledby="li">
      <div class="hd"><h2 id="li">Lights</h2><span>${onCount} on</span></div>${grid}
    </section>`;
}

/** Every appliance at a glance, like the forecast hours: amber while running, red when it needs a grown-up. */
export function renderAppliancesNow(host: FamilyDashPanel): TemplateResult | typeof nothing {
  const h = host.hass!;
  if (!house(h).appliances.length) return nothing;
  const { shown, more } = nowAppliances(h, host.now, host.phone ? 4 : 6);
  const cell = (v: ApplianceVM) => {
    const problem = v.status === 'attention';
    const state = v.status === 'running' && v.minutes == null ? 'On' : v.line;
    return html`<button class="acell ${v.status}" aria-label=${`${v.name}: ${v.line}`} title=${`${v.name}: ${v.line}`}
        @click=${(e: Event) => host.openSheet({ kind: 'appliance', id: v.id }, e)}>
        <span class="an">${v.name}</span>
        <span class="ai">${icon(applianceIcon(v.kind, problem))}${problem && applianceIcon(v.kind, true) === APPLIANCE_ICON[v.kind] ? html`<b class="bang">!</b>` : nothing}</span>
        <b class="as num">${v.status === 'done' ? html`${icon(mdiCheck, 'i ok')}Done` : state}</b>
      </button>`;
  };
  return html`<section class="card appl-now" aria-labelledby="ap">
      <div class="hd"><h2 id="ap">Appliances</h2></div>
      <div class="acells" style=${`--n:${shown.length + (more ? 1 : 0)}`}>${shown.map(cell)}${more ? html`<button class="acell more" aria-label=${`${more} more appliances`} @click=${(e: Event) => host.openSheet({ kind: 'appliances' }, e)}>
        <span class="an">&nbsp;</span><span class="ai"><b class="plus num">+${more}</b></span><b class="as">More</b></button>` : nothing}</div>
    </section>`;
}

export function renderNow(host: FamilyDashPanel): TemplateResult {
  return html`${renderHeader(host)}${renderStrip(host)}
      <div class="cols">
        <div class="col">${renderAgenda(host)}${renderWarmth(host)}</div>
        <div class="col right ${host.nowTight ? 'tight' : ''}">${renderAppliancesNow(host)}${renderForecast(host)}${renderScenes(host)}${renderLights(host)}</div>
      </div>
      ${host.phone && host.settingsMode !== 'hidden' ? html`<button class="setlink" @click=${(e: Event) => openSettings(host, e)}>${icon(mdiCogOutline)}Settings</button>` : nothing}`;
}

export function sheetBatteries(host: FamilyDashPanel): TemplateResult {
  const list = batteries(host.hass!);
  const low = list.filter((b) => b.low);
  const rest = list.filter((b) => !b.low);
  const row = (b: (typeof list)[number]) => html`<div class="brow ${b.low ? 'low' : ''}">
      ${icon(mdiBatteryOutline)}<span class="bn"><b>${b.name}</b>${b.room ? html`<small>${b.room}</small>` : nothing}</span>
      <span class="bar" aria-hidden="true"><i style="width:${Math.max(3, b.level)}%"></i></span><b class="num bl">${b.level}%</b></div>`;
  return html`<div class="sheet-list">
      ${low.length ? low.map(row) : html`<p class="muted">No batteries are low.</p>`}
      ${rest.length ? html`<details class="others"><summary>Others (${rest.length})</summary>${rest.map(row)}</details>` : nothing}
    </div>`;
}

/** The weather entity's rain unit (mm or in). */
export function rainUnit(host: FamilyDashPanel): string | undefined {
  return host.hass!.states[house(host.hass!).weather]?.attributes.precipitation_unit as string | undefined;
}

/** `n` filled drops; with `slots`, padded to 5 with faint outlines. */
export function drops(host: FamilyDashPanel, n: number, slots: boolean) {
  return [...Array(slots ? 5 : n)].map((_, i) => icon(i < n ? mdiWater : mdiWaterOutline, i < n ? 'i on' : 'i off'));
}

/** Drops when the forecast gives an amount; the chance of rain only when it doesn't. */
export function rainCell(host: FamilyDashPanel, f: Forecast, per: RainPer) {
  const r = rain(f.precipitation, rainUnit(host), per);
  if (r) return r.drops ? html`<small class="drops slots" role="img" aria-label=${r.label} title=${r.label}>${drops(host, r.drops, true)}</small>` : nothing;
  return f.precipitation_probability != null ? html`<small class="num">${icon(mdiWaterOutline, 'i tiny')}${round(f.precipitation_probability)}%</small>` : nothing;
}

export function sheetForecast(host: FamilyDashPanel): TemplateResult {
  const tz = host.hass!.config.time_zone;
  const hrs = (host.hourly ?? []).filter((f) => Date.parse(f.datetime) > host.now.getTime() - 30 * 60_000).slice(0, 24);
  const days = (host.daily ?? []).slice(0, 7);
  return html`
      ${hrs.length ? html`<h3 class="sh">Next 24 hours</h3><div class="hours24">${hrs.map((f) => {
      const d = new Date(f.datetime);
      const hr = hour24(d, tz);
      const wi = weatherInfo(f.condition, hr < 7 || hr >= 17);
      return html`<div><span>${shortHour(d, tz)}</span>${icon(wi.icon)}<b class="num">${round(f.temperature)}°</b>
          ${rainCell(host, f, 'hour')}
          ${f.wind_speed != null ? html`<small class="num">${icon(mdiWeatherWindy, 'i tiny')}${round(f.wind_speed)}</small>` : nothing}</div>`;
    })}</div>` : nothing}
      ${days.length ? html`<h3 class="sh">This week</h3><div class="days">${days.map((f) => {
      const d = new Date(f.datetime);
      const wi = weatherInfo(f.condition);
      return html`<div class="drow"><b>${dayLabel(d, host.now, tz)}</b>${icon(wi.icon)}<span class="muted dl">${wi.label}</span>
          <span class="num hl"><b>${round(f.temperature)}°</b> <span class="muted">${round(f.templow)}°</span></span>
          <span class="num muted pp">${rainCell(host, f, 'day')}</span></div>`;
    })}</div>` : nothing}`;
}
