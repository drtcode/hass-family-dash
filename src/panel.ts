import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  mdiCctv, mdiFire, mdiHomeOutline, mdiLightbulb, mdiLightbulbOutline, mdiLock,
  mdiLockOpenVariant, mdiMenu, mdiMinus, mdiPlus, mdiShieldHomeOutline, mdiThermometer, mdiWeatherNight,
  mdiWeatherSunny, mdiAccountChildOutline, mdiMusicNote, mdiPause, mdiPlay, mdiPower, mdiSkipNext,
  mdiSkipPrevious, mdiSpeaker, mdiSpeakerMultiple, mdiUpdate, mdiPalette, mdiExitToApp, mdiBlur, mdiMolecule, mdiWater, mdiSofaOutline, mdiToggleSwitchOutline, mdiToggleSwitchOffOutline, mdiFan, mdiWaterPercent, mdiTelevision, mdiVolumeHigh, mdiVolumeMinus, mdiVolumePlus,
} from '@mdi/js';
import { applyConfig, config, type DashConfig } from './config';
import { house, type Room } from './discover';
import { floorIcon } from './icons';
import { arm as armExit } from './kiosk-guard';
import { injectFonts } from './fonts';
import './hold-button';
import {
  air, alerts, calendarsAvailable, mediaKind, climate as climateVM, climates, toggle as toggleVM, isUnavailable, lights, media, parseEvents, people, round, scenes,
  tidySummary, weatherInfo, type AirVM, type ClimateVM, type MediaKind, type MediaVM,
} from './model';
import { styles } from './styles';
import { clock, dayKey, dayLabel, dayOffset, hour24, longDate, shortHour, since, zonedMidnight } from './time';
import type { CalEvent, Forecast, Hass } from './types';

type View = 'now' | 'rooms' | 'climate' | 'security' | 'media';
type Grade = 'day' | 'evening';

/** Kid-safe users, matched without regard to case ("Kiosk" or "kiosk"). */
const kidUser = (name?: string) => !!name && config.kidSafeUsers.some((u) => u.toLowerCase() === name.toLowerCase());

const icon = (d: string, cls = 'i') => html`<svg class=${cls} viewBox="0 0 24 24" aria-hidden="true"><path d=${d}></path></svg>`;

@customElement('family-dash-panel')
export class FamilyDashPanel extends LitElement {
  static styles = styles;

  @property({ attribute: false }) hass?: Hass;
  @property({ type: Boolean }) narrow = false;
  /** Set by panel_custom: `panel.config` holds the house settings from YAML. */
  @property({ attribute: false }) panel?: { config?: Partial<DashConfig> };
  @property({ reflect: true }) grade: Grade = 'day';

  @state() private view: View = 'now';
  @state() private floor = '';
  @state() private now = new Date();
  @state() private gradeOverride: Grade | null = null;
  @state() private hourly: Forecast[] | null = null;
  @state() private daily: Forecast[] | null = null;
  @state() private events: CalEvent[] = [];
  @state() private grownUntil = 0;
  @state() private pending: Record<string, string> = {};
  @state() private targets: Record<string, number> = {};
  @state() private error = '';
  @state() private camTick = 0;
  @state() private updating = '';
  @state() private phone = false;
  @state() private lastTouch = Date.now();
  private swallowClick = false;
  private ro = new ResizeObserver(([e]) => { this.phone = e.contentRect.width <= 760; });

  private timers: number[] = [];
  private unsubs: Array<() => Promise<void>> = [];
  private started = false;
  private sendTimers: Record<string, number> = {};

  connectedCallback() {
    super.connectedCallback();
    injectFonts();
    this.ro.observe(this);
    this.addEventListener('pointerdown', this.onActivity, { capture: true });
    this.addEventListener('keydown', this.onActivity, { capture: true });
    this.addEventListener('click', (e) => { if (this.swallowClick) { this.swallowClick = false; e.stopPropagation(); e.preventDefault(); } }, { capture: true });
    const t = (window as any).__DASH_NOW__ as string | undefined; // frozen clock for screenshots
    const tick = () => { this.now = t ? new Date(t) : new Date(); };
    tick();
    // Idle since boot, on the same clock as `now` (a frozen dev clock counts as long idle).
    this.lastTouch = this.now.getTime() - (t ? 86_400_000 : 0);
    this.timers.push(window.setInterval(tick, 5_000));
    this.timers.push(window.setInterval(() => { if (this.view === 'security') this.camTick++; }, 10_000));
    this.timers.push(window.setInterval(() => this.loadEvents(), 15 * 60_000));
    try { this.gradeOverride = (localStorage.getItem('family-dash-grade') as Grade | null) || null; } catch { /* private mode */ }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.ro.disconnect();
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.unsubs.forEach((u) => u().catch(() => {}));
    this.unsubs = [];
    this.started = false;
  }

  protected willUpdate(changed: PropertyValues) {
    if (changed.has('panel')) applyConfig(this.panel?.config);
    if (!this.hass) return;
    if (changed.has('hass')) {
      if (!this.started) { this.started = true; this.subscribe(); this.loadEvents(); }
      // Drop optimistic states once HA agrees (or after they go stale)
      const p = { ...this.pending };
      let dirty = false;
      for (const [id, want] of Object.entries(p)) {
        if (this.hass.states[id]?.state === want) { delete p[id]; dirty = true; }
      }
      if (dirty) this.pending = p;
    }
    const sun = this.hass.states['sun.sun']?.state;
    this.grade = this.gradeOverride ?? (sun === 'below_horizon' ? 'evening' : 'day');
  }

  // ---------- data ----------

  private async subscribe() {
    const h = this.hass!;
    for (const kind of ['hourly', 'daily'] as const) {
      try {
        const unsub = await h.connection.subscribeMessage<{ forecast: Forecast[] }>(
          (m) => { if (kind === 'hourly') this.hourly = m.forecast; else this.daily = m.forecast; },
          { type: 'weather/subscribe_forecast', forecast_type: kind, entity_id: house(h).weather },
        );
        this.unsubs.push(unsub);
      } catch {
        if (kind === 'hourly') this.hourly = [];
        else this.daily = [];
      }
    }
  }

  private async loadEvents() {
    const h = this.hass;
    if (!h) return;
    const tz = h.config.time_zone;
    const start = zonedMidnight(dayKey(this.now, tz), tz);
    const end = new Date(start.getTime() + 8 * 86_400_000);
    const { ok } = calendarsAvailable(h);
    const lists = await Promise.all(ok.map(async (id) => {
      try {
        const raw = await h.callApi<any[]>('GET', `calendars/${id}?start=${start.toISOString()}&end=${end.toISOString()}`);
        return parseEvents(id, raw, (d) => zonedMidnight(d, tz));
      } catch { return []; }
    }));
    this.events = lists.flat().sort((a, b) => a.start.getTime() - b.start.getTime() || Number(b.allDay) - Number(a.allDay));
  }

  // ---------- actions ----------

  /** Night mode: the kid-safe tablet, at night, left alone for a few minutes. */
  private get sleeping(): boolean {
    const h = this.hass;
    if (!h || !kidUser(h.user?.name)) return false;
    const hr = hour24(this.now, h.config.time_zone);
    const { fromHour, toHour, idleMinutes } = config.night;
    const night = fromHour > toHour ? hr >= fromHour || hr < toHour : hr >= fromHour && hr < toHour;
    return night && this.now.getTime() - this.lastTouch > idleMinutes * 60_000;
  }

  private onActivity = (e: Event) => {
    const wasAsleep = this.sleeping;
    const frozen = (window as any).__DASH_NOW__ as string | undefined;
    this.now = frozen ? new Date(frozen) : new Date();
    this.lastTouch = this.now.getTime(); // same clock as `now`
    if (wasAsleep) { e.stopPropagation(); e.preventDefault(); this.swallowClick = true; } // the waking tap presses nothing
  };

  private get kidSafe(): boolean {
    const name = this.hass?.user?.name ?? '';
    return kidUser(name) && this.now.getTime() >= this.grownUntil;
  }

  private async call(domain: string, service: string, entity: string, data: Record<string, unknown> = {}) {
    try {
      this.error = '';
      await this.hass!.callService(domain, service, { entity_id: entity, ...data });
    } catch (e) {
      const name = this.hass!.states[entity]?.attributes.friendly_name ?? entity;
      this.error = `Couldn’t reach ${name}`;
      const p = { ...this.pending };
      delete p[entity];
      this.pending = p;
    }
  }

  private toggle(entity: string, on: boolean) {
    this.pending = { ...this.pending, [entity]: on ? 'off' : 'on' };
    const domain = entity.split('.')[0];
    this.call(domain, on ? 'turn_off' : 'turn_on', entity);
    window.setTimeout(() => { if (this.pending[entity]) { const p = { ...this.pending }; delete p[entity]; this.pending = p; } }, 6_000);
  }

  private runScene(entity: string) {
    this.pending = { ...this.pending, [entity]: 'run' };
    this.call('scene', 'turn_on', entity);
    window.setTimeout(() => { const p = { ...this.pending }; delete p[entity]; this.pending = p; }, 2_500);
  }

  private nudge(c: ClimateVM, dir: 1 | -1) {
    const cur = this.targets[c.entity] ?? c.target ?? 20;
    const next = Math.min(c.max, Math.max(c.min, Math.round((cur + dir * c.step) * 10) / 10));
    this.targets = { ...this.targets, [c.entity]: next };
    clearTimeout(this.sendTimers[c.entity]);
    this.sendTimers[c.entity] = window.setTimeout(async () => {
      await this.call('climate', 'set_temperature', c.entity, { temperature: next });
      window.setTimeout(() => { const t = { ...this.targets }; delete t[c.entity]; this.targets = t; }, 4_000);
    }, 900);
  }

  private grownUp = () => { this.grownUntil = Date.now() + config.grownUpSeconds * 1000; this.now = new Date(); };

  /**
   * The way out to Home Assistant on the wall tablet: only where HA hides its
   * sidebar (the user's "Always hide the sidebar", HA kiosk mode, or a narrow
   * window). Phones keep the menu button in the header.
   */
  private get showExit(): boolean {
    const h = this.hass!;
    return !this.phone && (h.dockedSidebar === 'always_hidden' || !!h.kioskMode || this.narrow);
  }

  private exit = () => armExit({ kid: kidUser(this.hass?.user?.name), from: this });

  private cycleGrade = () => {
    const sunGrade: Grade = this.hass?.states['sun.sun']?.state === 'below_horizon' ? 'evening' : 'day';
    const next: Grade = this.grade === 'day' ? 'evening' : 'day';
    this.gradeOverride = next === sunGrade ? null : next;
    try {
      if (this.gradeOverride) localStorage.setItem('family-dash-grade', this.gradeOverride);
      else localStorage.removeItem('family-dash-grade');
    } catch { /* ignore */ }
  };

  // ---------- render ----------

  render() {
    if (!this.hass) return html`<div class="shell"></div>`;
    const nav: Array<[View, string, string]> = [
      ['now', 'Now', mdiHomeOutline],
      ...(house(this.hass).floors.length ? [['rooms', 'Rooms', mdiSofaOutline] as [View, string, string]] : []),
      ['climate', 'Climate', mdiThermometer],
      ['security', 'Security', mdiShieldHomeOutline],
      ['media', 'Media', mdiMusicNote],
    ];
    return html`<div class="shell">
      <nav class="rail" aria-label="Sections">
        ${nav.map(([v, label, ic]) => html`<button aria-current=${this.view === v ? 'page' : 'false'} @click=${() => { this.view = v; }}>${icon(ic)}${label}</button>`)}
        <span class="spacer"></span>
        <button class="grade" @click=${this.cycleGrade} aria-label=${this.grade === 'day' ? 'Switch to evening colours' : 'Switch to day colours'}>
          ${icon(this.grade === 'day' ? mdiWeatherNight : mdiWeatherSunny)}${this.grade === 'day' ? 'Dim' : 'Bright'}
        </button>
        ${this.showExit ? html`<hold-button class="exit" label="Exit" spoken="Open the Home Assistant menu, hold 4 seconds" duration="4000"
          .icon=${mdiExitToApp} @confirm=${this.exit}></hold-button>` : nothing}
      </nav>
      <main class="enter ${this.view}">
        ${this.view === 'now' ? this.renderNow() : this.view === 'rooms' ? this.renderRooms() : this.view === 'climate' ? this.renderClimate() : this.view === 'media' ? this.renderMedia() : this.renderSecurity()}
      </main>
      ${this.sleeping ? this.renderNight() : nothing}
    </div>`;
  }

  private renderNight(): TemplateResult {
    const h = this.hass!;
    const c = clock(this.now, h.config.time_zone);
    const urgent = alerts(h, this.now, this.events).filter((a) => a.level === 'alert');
    const w = h.states[house(h).weather];
    const drift = this.now.getMinutes() % 6; // shift a few px a minute against burn-in
    return html`<div class="night" role="dialog" aria-label="Night clock. Tap to wake." style="--dx:${drift * 3}px;--dy:${drift * 2}px">
      <div class="nclock num">${c.time}</div>
      <div class="nsub">${longDate(this.now, h.config.time_zone)}${w && !isUnavailable(w) ? html` · ${round(w.attributes.temperature)}°` : nothing}</div>
      ${urgent.map((a) => html`<div class="nalert">${icon(a.icon)}${a.title}</div>`)}
    </div>`;
  }

  private renderHeader(): TemplateResult {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const c = clock(this.now, tz);
    const hr = hour24(this.now, tz);
    const greeting = hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const w = h.states[house(h).weather];
    const wi = weatherInfo(w?.state, this.grade === 'evening');
    const today = this.daily?.[0];
    const ppl = people(h);
    return html`<header class="top">
      <div class="clockrow">
        <button class="menu" aria-label="Home Assistant menu" @click=${() => this.dispatchEvent(new Event('hass-toggle-menu', { bubbles: true, composed: true }))}>${icon(mdiMenu)}</button>
        <div class="clock num">${c.time}<small>${c.ampm}</small></div>
        <div class="greet"><h1>${greeting}</h1><p>${longDate(this.now, tz)}</p></div>
      </div>
      <div class="topright">
        ${w && !isUnavailable(w) ? html`<div class="wx">${icon(wi.icon)}<div>
          <div class="t num">${round(w.attributes.temperature)}°</div>
          <div class="d">${wi.label}${today ? html` · H ${round(today.temperature)}° L ${round(today.templow)}°` : nothing}</div>
        </div></div>` : nothing}
        ${ppl.length ? html`<div class="vr"></div><div class="people">
          ${ppl.map((p) => html`<div class="person ${p.away ? 'away' : ''}" style="--ring:${p.color}">
            <div class="av" style="background-color:${p.color};${p.picture ? `background-image:url('${p.picture}')` : ''}">${p.picture ? '' : p.initial}</div>
            <span>${p.name}</span>${p.where ? html`<small>${p.where}</small>` : nothing}
          </div>`)}
        </div>` : nothing}
      </div>
    </header>`;
  }

  /** Admins only: a newer signed release, from the updater's sensor. */
  private get availableUpdate(): string | null {
    const h = this.hass!;
    if (!h.user?.is_admin) return null;
    const latest = h.states[config.updateSensor]?.state ?? '';
    const v = (s: string) => /^v(\d+)\.(\d+)\.(\d+)/.exec(s)?.slice(1).map(Number);
    const a = v(latest), b = v(__DASH_VERSION__);
    if (!a || !b || !/^v\d+\.\d+\.\d+$/.test(latest)) return null;
    const newer = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    return newer > 0 ? latest : null;
  }

  private async applyUpdate(version: string) {
    this.updating = 'Installing ' + version + '…';
    try {
      const r = await this.hass!.callService('shell_command', 'family_dash_update', { version }, undefined, false, true);
      const res = r?.response ?? r;
      if (res?.returncode === 0) {
        this.updating = `Installed ${version}. Reloading…`;
        try { localStorage.setItem('family-dash-bust', String(Date.now())); } catch { /* ignore */ }
        window.setTimeout(() => location.reload(), 1200);
      } else {
        this.updating = '';
        this.error = `Update not installed: ${String(res?.stdout ?? 'no answer').trim().slice(0, 120)}`;
      }
    } catch {
      this.updating = '';
      this.error = 'Update not installed: Home Assistant refused the request';
    }
  }

  private renderStrip(): TemplateResult {
    const list = alerts(this.hass!, this.now, this.events);
    const up = this.availableUpdate;
    const at = () => { const i = list.findIndex((x) => x.level !== 'alert'); return i < 0 ? list.length : i; }; // after urgent items
    if (up && !this.updating) list.splice(at(), 0, { id: 'update', level: 'info', icon: mdiUpdate, title: `Update ${up} ready`, detail: `You have ${__DASH_VERSION__}. Signed by you.`, action: { label: 'Hold to update', hold: true, domain: '', service: '', entity: up } });
    if (this.updating) list.splice(at(), 0, { id: 'update', level: 'info', icon: mdiUpdate, title: this.updating });
    if (this.error) list.unshift({ id: 'err', level: 'alert', icon: mdiLightbulbOutline, title: this.error, detail: 'Try again in a moment' });
    if (!list.length) return html`<div class="allclear" role="status"><i></i>All clear: doors, water and batteries are fine.</div>`;
    return html`<div class="strip" role="status">
      ${list.slice(0, 3).map((a) => html`<div class="chip ${a.level}">
        ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span>
        ${a.action ? html`<hold-button label=${a.action.label} @confirm=${() => (a.id === 'update' ? this.applyUpdate(a.action!.entity) : this.call(a.action!.domain, a.action!.service, a.action!.entity))}></hold-button>` : nothing}
      </div>`)}
    </div>`;
  }

  private renderAgenda(): TemplateResult {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const { offline } = calendarsAvailable(h);
    const upcoming = this.events.filter((e) => e.end.getTime() > this.now.getTime() || dayOffset(e.start, this.now, tz) === 0);
    const max = this.phone ? 6 : 4;
    const allToday = upcoming.filter((e) => dayOffset(e.start, this.now, tz) <= 0);
    // Too many for the screen: drop what's already over first, then the latest.
    let todays = allToday;
    while (todays.length > max && !todays[0].allDay && todays[0].end.getTime() < this.now.getTime()) todays = todays.slice(1);
    todays = todays.slice(0, max);
    const moreToday = allToday.length - todays.length;
    const later = upcoming.filter((e) => dayOffset(e.start, this.now, tz) > 0).slice(0, Math.max(0, max - todays.length - (moreToday ? 1 : 0)));
    const next = todays.find((e) => !e.allDay && e.start.getTime() > this.now.getTime());
    const color = (id: string) => house(h).calendars.find((c) => c.entity === id)?.color ?? 'var(--muted)';

    const row = (e: CalEvent) => {
      const past = !e.allDay && e.end.getTime() < this.now.getTime();
      const t = clock(e.start, tz);
      const mins = Math.round((e.start.getTime() - this.now.getTime()) / 60_000);
      return html`<div class="ev ${past ? 'past' : ''}">
        ${e.allDay ? html`<div class="when allday">All day</div>` : html`<div class="when num">${t.time}<small>${t.ampm}</small></div>`}
        <div class="what"><b>${tidySummary(e.summary)}</b>${e.location ? html`<span>${e.location}</span>` : nothing}</div>
        ${e === next && mins <= 180 ? html`<span class="pill">In ${mins} min</span>` : nothing}
        <span class="dot" style="background:${color(e.calendar)}"></span>
      </div>`;
    };

    let lastDay = '';
    return html`<section class="card agenda" aria-labelledby="ag">
      <div class="hd"><h2 id="ag">Today</h2><span>${allToday.length ? `${allToday.length} on the calendar` : ''}</span></div>
      ${todays.length ? todays.map(row) : html`<div class="empty"><b>Nothing on the calendar today</b><span>Enjoy the quiet.</span></div>`}
      ${moreToday ? html`<div class="day">${moreToday} more today</div>` : nothing}
      ${later.map((e) => {
        const label = dayLabel(e.start, this.now, tz);
        const head = label !== lastDay ? html`<div class="day">${label}</div>` : nothing;
        lastDay = label;
        return html`${head}${row(e)}`;
      })}
      ${offline.length ? html`<p class="note">${offline.length === 1 ? '1 calendar is' : `${offline.length} calendars are`} offline in Home Assistant, so some events may be missing.</p>` : nothing}
    </section>`;
  }

  private renderWarmth(): TemplateResult {
    const list = climates(this.hass!).filter((c) => !c.unavailable);
    return html`<section class="card link" aria-labelledby="wm">
      <div class="hd"><h2 id="wm">Warmth</h2><span>${list.filter((c) => c.heating).length} heating</span></div>
      <div class="warm">
        ${list.map((c) => html`<div class="wcell">
          <span class="n">${c.name}</span>
          <span class="v">${icon(mdiFire, `i flame ${c.heating ? '' : 'idle'}`)}<b class="c num">${c.current}°</b>
          <span class="tg num">${c.off ? 'Off' : c.target != null ? `→ ${c.target}°` : ''}</span></span>
        </div>`)}
      </div>
    </section>`;
  }

  private renderForecast(): TemplateResult {
    const tz = this.hass!.config.time_zone;
    const hrs = (this.hourly ?? []).filter((f) => Date.parse(f.datetime) > this.now.getTime() - 30 * 60_000).slice(0, 8);
    return html`<section class="card fc" aria-labelledby="fc">
      <div class="hd"><h2 id="fc">Next hours</h2></div>
      ${this.hourly === null ? html`<div class="hours" style="min-height:76px"></div>`
        : hrs.length ? html`<div class="hours">${hrs.map((f) => {
          const d = new Date(f.datetime);
          const hr = hour24(d, tz);
          const wi = weatherInfo(f.condition, hr < 7 || hr >= 17);
          return html`<div><span>${shortHour(d, tz)}</span>${icon(wi.icon)}<b class="num">${round(f.temperature)}°</b></div>`;
        })}</div>`
        : html`<p class="muted">The forecast isn’t available right now.</p>`}
    </section>`;
  }

  private renderScenes(): TemplateResult {
    const list = scenes(this.hass!).filter((s) => !s.unavailable);
    return html`<section class="card" aria-labelledby="sc">
      <div class="hd"><h2 id="sc">Scenes</h2></div>
      <div class="grid3">
        ${list.map((s) => html`<button class="tile ${this.pending[s.entity] ? 'recent' : ''}" @click=${() => this.runScene(s.entity)}>
          ${icon(mdiPalette)}<span>${s.name}</span>
        </button>`)}
      </div>
    </section>`;
  }

  private renderLights(): TemplateResult {
    const list = lights(this.hass!);
    const onCount = list.filter((l) => (this.pending[l.entity] ?? (l.on ? 'on' : 'off')) === 'on').length;
    return html`<section class="card" aria-labelledby="li">
      <div class="hd"><h2 id="li">Lights</h2><span>${onCount} on</span></div>
      <div class="grid3 lights-grid">${list.map((l) => this.renderToggle(l.entity, l.name))}</div>
    </section>`;
  }

  private renderNow(): TemplateResult {
    return html`${this.renderHeader()}${this.renderStrip()}
      <div class="cols">
        <div class="col">${this.renderAgenda()}${this.renderWarmth()}</div>
        <div class="col">${this.renderForecast()}${this.renderScenes()}${this.renderLights()}</div>
      </div>`;
  }

  private renderGrownUp(): TemplateResult {
    if (!kidUser(this.hass?.user?.name)) return html``;
    if (!this.kidSafe) {
      const left = Math.max(0, Math.ceil((this.grownUntil - this.now.getTime()) / 1000));
      return html`<div class="grown muted">${icon(mdiLockOpenVariant)} Grown-up mode · ${left} s</div>`;
    }
    return html`<div class="grown">${icon(mdiAccountChildOutline)}<span class="muted">Kid-safe</span>
      <hold-button label="Grown-up: hold" duration="4000" @confirm=${this.grownUp}></hold-button></div>`;
  }

  /** Lights are always fine for kids; switches and fans can run anything (heaters, tools), so they need a grown-up. */
  private renderToggle(id: string, name: string): TemplateResult {
    const t = toggleVM(this.hass!, id, name);
    const d = id.split('.')[0];
    const off = d === 'fan' ? mdiFan : d === 'light' ? mdiLightbulbOutline : mdiToggleSwitchOffOutline;
    const onIc = d === 'fan' ? mdiFan : d === 'light' ? mdiLightbulb : mdiToggleSwitchOutline;
    if (t.unavailable) return html`<div class="tile off-line" title="Offline">${icon(off)}<span>${name}<small>Offline</small></span></div>`;
    const on = (this.pending[id] ?? (t.on ? 'on' : 'off')) === 'on';
    const locked = d !== 'light' && this.kidSafe;
    return html`<button class="tile light ${on ? 'on' : ''}" aria-pressed=${on ? 'true' : 'false'} ?disabled=${locked}
      @click=${() => this.toggle(id, on)}>${icon(on ? onIc : off)}<span>${name}${locked ? html`<small>Grown-up</small>`
        : on && t.brightness != null && !this.pending[id] ? html`<small class="num">${t.brightness}%</small>` : nothing}</span></button>`;
  }

  private renderRoom(r: Room): TemplateResult {
    const h = this.hass!;
    const c = r.climate ? climateVM(h, r.climate, r.name) : undefined;
    const temp = c && !c.unavailable ? c.current : r.temperature ? round(Number(h.states[r.temperature]?.state)) : null;
    const hum = r.humidity ? round(Number(h.states[r.humidity]?.state)) : null;
    const aq = [r.pm25 ? air(h.states[r.pm25], 'pm25') : null, r.voc ? air(h.states[r.voc], 'voc') : null].filter((a): a is AirVM => !!a);
    const wet = r.leaks.filter((l) => h.states[l.entity]?.state === 'on');
    const playing = r.media.filter((m) => ['playing', 'paused', 'on'].includes(h.states[m.entity]?.state ?? ''));
    return html`<section class="card room" aria-label=${r.name}>
      <div class="hd"><h2>${r.name}</h2>
        <span class="rt num">${c?.heating ? icon(mdiFire, 'i flame') : nothing}${temp != null ? `${temp}°` : ''}${hum != null ? html`<em class="hum">${icon(mdiWaterPercent)}${hum}%</em>` : nothing}${aq.map((a) => html`<em class="aq" aria-label=${`${a.kind === 'pm25' ? 'Fine particles (PM2.5)' : 'Volatile organic compounds'} ${a.value} ${a.unit}${a.high ? ', high' : ''}`}>${icon(a.kind === 'pm25' ? mdiBlur : mdiMolecule)}${a.value}${a.high ? html`<small>High</small>` : nothing}</em>`)}</span>
      </div>
      ${wet.length ? html`<p class="rwarn">${icon(mdiWater)}Water detected</p>` : nothing}
      ${r.toggles.length || r.media.some((m) => !isUnavailable(h.states[m.entity])) ? nothing : r.leaks.filter((l) => !wet.includes(l)).map((l) =>
        html`<p class="rmedia">${icon(mdiWater)}<span><b>${l.name}</b> · ${isUnavailable(h.states[l.entity]) ? 'Offline' : 'Dry'}</span></p>`)}
      ${r.toggles.length ? html`<div class="rtog">${r.toggles.map((t) => this.renderToggle(t.entity, t.name))}</div>` : nothing}
      ${r.media.filter((m) => !isUnavailable(h.states[m.entity])).map((m) => {
        const e = h.states[m.entity];
        const live = playing.includes(m);
        const what = live ? e.attributes.media_title ?? (e.state === 'on' ? 'On' : e.state === 'paused' ? 'Paused' : 'Playing') : e.state === 'idle' ? 'Idle' : 'Off';
        return html`<p class="rmedia ${live ? 'live' : ''}">${icon(/tv|projector|display/i.test(m.name) ? mdiTelevision : mdiSpeaker)}<span><b>${m.name}</b> · ${what}</span></p>`;
      })}
      ${!r.toggles.length && !r.media.length && c && !c.unavailable ? html`<p class="muted rnote">${c.off ? 'Heat off' : c.target != null ? `Set to ${c.target}°` : ''}</p>` : nothing}
    </section>`;
  }

  private renderRooms(): TemplateResult {
    const floors = house(this.hass!).floors;
    const f = floors.find((x) => x.id === this.floor) ?? floors[0];
    const on = (ids: string[]) => ids.filter((id) => this.hass!.states[id]?.state === 'on').length;
    return html`<div class="page-h"><h1>Rooms</h1>${this.renderGrownUp()}</div>
      <div class="seg" role="tablist" aria-label="Floors">
        ${floors.map((x) => {
          const n = on(x.rooms.flatMap((r) => r.toggles.filter((t) => t.entity.startsWith('light.')).map((t) => t.entity)));
          return html`<button role="tab" aria-selected=${x === f ? 'true' : 'false'} @click=${() => { this.floor = x.id; }}>
            ${icon(floorIcon(x))}${x.name}${n ? html`<small class="num">${n} on</small>` : nothing}</button>`;
        })}
      </div>
      ${f ? html`<div class="rgrid">${f.rooms.map((r) => this.renderRoom(r))}</div>` : nothing}`;
  }

  private renderClimate(): TemplateResult {
    const list = climates(this.hass!);
    const locked = this.kidSafe;
    return html`<div class="page-h"><h1>Climate</h1>${this.renderGrownUp()}</div>
      <div class="cgrid">
        ${list.map((c) => {
          const target = this.targets[c.entity] ?? c.target;
          return html`<section class="card cc" aria-label=${c.name}>
            <h2>${c.name}</h2>
            <div class="now num">${c.current}°</div>
            <div class="st">${c.unavailable ? 'Offline' : c.off ? 'Off' : html`${icon(mdiFire, `i flame ${c.heating ? '' : 'idle'}`)}${c.heating ? 'Heating' : 'Holding'}`}</div>
            ${c.unavailable || c.off || target == null ? nothing : html`<div class="stepper">
              <button aria-label=${`Lower ${c.name}`} ?disabled=${locked || target <= c.min} @click=${() => this.nudge(c, -1)}>${icon(mdiMinus)}</button>
              <b class="num">${target}°<small>${locked ? 'Locked' : this.targets[c.entity] != null ? 'Setting…' : 'Target'}</small></b>
              <button aria-label=${`Raise ${c.name}`} ?disabled=${locked || target >= c.max} @click=${() => this.nudge(c, 1)}>${icon(mdiPlus)}</button>
            </div>`}
          </section>`;
        })}
      </div>`;
  }

  private vol(m: MediaVM, dir: 1 | -1) {
    const v = Math.min(1, Math.max(0, ((m.volume ?? 0) + dir * 5) / 100));
    this.call('media_player', 'volume_set', m.entity, { volume_level: Math.round(v * 100) / 100 });
  }

  private renderMedia(): TemplateResult {
    const list = media(this.hass!).filter((m) => !m.unavailable);
    const active = list.filter((m) => m.active);
    const rest = list.filter((m) => !m.active);
    const kindOf = (m: MediaVM) => mediaKind(this.hass!.states[m.entity], m.name);
    const isTv = (m: MediaVM) => kindOf(m) === 'device';
    return html`<div class="page-h"><h1>Media</h1><span class="muted">${active.length ? `${active.length} playing` : 'Nothing playing'}</span></div>
      ${active.length ? html`<div class="mgrid">${active.map((m) => html`<section class="card mcard" aria-label=${m.name}>
        <div class="art" style=${m.picture ? `background-image:url('${m.picture}')` : ''}>${m.picture ? nothing : icon(isTv(m) ? mdiTelevision : mdiSpeaker)}</div>
        <div class="minfo">
          <span class="muted">${m.name}${m.app ? ` · ${m.app}` : ''}</span>
          <b>${m.title ?? (m.state === 'on' ? 'On' : m.state)}</b>
          ${m.artist && m.artist !== m.app ? html`<span class="muted">${m.artist}</span>` : nothing}
        </div>
        <div class="mctl">
          ${m.can.prev ? html`<button aria-label="Previous" @click=${() => this.call('media_player', 'media_previous_track', m.entity)}>${icon(mdiSkipPrevious)}</button>` : nothing}
          ${m.can.playPause ? html`<button class="pp" aria-label=${m.playing ? 'Pause' : 'Play'} @click=${() => this.call('media_player', 'media_play_pause', m.entity)}>${icon(m.playing ? mdiPause : mdiPlay)}</button>` : nothing}
          ${m.can.next ? html`<button aria-label="Next" @click=${() => this.call('media_player', 'media_next_track', m.entity)}>${icon(mdiSkipNext)}</button>` : nothing}
          <span class="spacer"></span>
          ${m.can.volume ? html`<button aria-label=${`Quieter, ${m.volume}%`} @click=${() => this.vol(m, -1)}>${icon(mdiVolumeMinus)}</button>
            <span class="num vol">${icon(mdiVolumeHigh)}${m.volume}%</span>
            <button aria-label="Louder" @click=${() => this.vol(m, 1)}>${icon(mdiVolumePlus)}</button>` : nothing}
          ${m.can.off ? html`<button aria-label=${`Turn off ${m.name}`} @click=${() => this.call('media_player', 'turn_off', m.entity)}>${icon(mdiPower)}</button>` : nothing}
        </div>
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
              ? html`<button class="tile" @click=${() => this.call('media_player', 'turn_on', m.entity)} aria-label=${`Turn on ${m.name}`}>${icon(ic)}<span>${m.name}<small>Off</small></span></button>`
              : html`<div class="tile off-line" style="border-style:solid">${icon(ic)}<span>${m.name}<small>${m.state === 'off' ? 'Off' : 'Idle'}</small></span></div>`)}
          </div>
        </section>`;
      })}
`;
  }

  private renderSecurity(): TemplateResult {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const H = house(h);
    const fd = H.door;
    const lock = fd ? h.states[fd.lock] : undefined;
    const contact = fd?.contact ? h.states[fd.contact] : undefined;
    const locked = lock?.state === 'locked';
    const battery = fd?.battery ? h.states[fd.battery] : undefined;
    return html`<div class="page-h"><h1>Security</h1>${this.renderGrownUp()}</div>
      <div class="sgrid">
        <div class="col">
          ${fd ? html`<section class="card door" aria-labelledby="fd">
            <div class="big">${icon(locked ? mdiLock : mdiLockOpenVariant)}
              <div><b id="fd">${isUnavailable(lock) ? `${fd.name} lock offline` : `${fd.name} ${locked ? 'locked' : lock!.state === 'jammed' ? 'jammed' : 'unlocked'}`}</b>
              <span class="muted">${lock ? since(lock.last_changed, this.now, tz) : ''}</span></div>
            </div>
            ${isUnavailable(lock) ? nothing : locked
              ? (this.kidSafe ? html`<p class="muted">Unlocking needs a grown-up.</p>`
                : html`<hold-button style="--hold-h:56px;--hold-bg:var(--well)" label="Hold to unlock" @confirm=${() => this.call('lock', 'unlock', fd.lock)}></hold-button>`)
              : html`<hold-button style="--hold-h:56px;--hold-bg:var(--ink);--hold-fg:var(--bg)" label="Hold to lock" @confirm=${() => this.call('lock', 'lock', fd.lock)}></hold-button>`}
            <dl class="facts">
              <div><dt>Door</dt><dd class=${contact?.state === 'on' ? 'bad' : ''}>${contact ? (contact.state === 'on' ? 'Open' : 'Closed') : '–'}</dd></div>
              <div><dt>Lock battery</dt><dd class="num">${battery ? `${round(Number(battery.state))}%` : '–'}</dd></div>
              ${H.leaks.map((l) => {
                const e = h.states[l.entity];
                return html`<div><dt>${l.name} water</dt><dd class=${e?.state === 'on' ? 'bad' : ''}>${isUnavailable(e) ? 'Offline' : e!.state === 'on' ? 'Wet' : 'Dry'}</dd></div>`;
              })}
            </dl>
          </section>` : html`<section class="card"><dl class="facts">
              ${H.leaks.map((l) => {
                const e = h.states[l.entity];
                return html`<div><dt>${l.name} water</dt><dd class=${e?.state === 'on' ? 'bad' : ''}>${isUnavailable(e) ? 'Offline' : e!.state === 'on' ? 'Wet' : 'Dry'}</dd></div>`;
              })}
            </dl></section>`}
        </div>
        <section class="card" aria-labelledby="cm">
          <div class="hd"><h2 id="cm">Cameras</h2><span>${icon(mdiCctv, 'i')}</span></div>
          <div class="cams">
            ${H.cameras.map((c) => {
              const e = h.states[c.entity];
              const motion = !!c.motion && h.states[c.motion]?.state === 'on';
              const pic = e?.attributes.entity_picture as string | undefined;
              return html`<div class="cam">
                ${pic && !isUnavailable(e) ? html`<img alt=${`${c.name} camera`} src=${`${pic}${pic.includes('?') ? '&' : '?'}t=${this.camTick}`} loading="lazy" @error=${(ev: Event) => { (ev.target as HTMLElement).style.display = 'none'; }}>` : nothing}
                <span class="lbl">${c.name}</span>${motion ? html`<span class="mo">Motion</span>` : nothing}
              </div>`;
            })}
          </div>
        </section>
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'family-dash-panel': FamilyDashPanel }
}
