// The rooms and climate views and the appliance and device sheets, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import {
  mdiFire, mdiLightbulb, mdiLightbulbOutline, mdiMinus, mdiPlus, mdiSpeaker, mdiBlur, mdiMolecule, mdiChevronRight, mdiWater,
  mdiToggleSwitchOutline, mdiToggleSwitchOffOutline, mdiFan, mdiWaterPercent, mdiTelevision, mdiCheck,
} from '@mdi/js';
import { house, type Item, type Room } from '../discover';
import {
  active, applianceActions, applianceVM, duration, remoteOk, said, type Appliance, type ApplianceAction, type ApplianceVM,
} from '../appliances';
import { floorIcon } from '../icons';
import {
  air, APPLIANCE_ICON, deviceDetails, lightCaps, mediaKind, MODE_LABEL, climate as climateVM, climates, toggle as toggleVM,
  isUnavailable, round, type AirVM, type ClimateVM,
} from '../model';
import { roomFill } from '../room-card';
import { clock, since } from '../time';
import { renderGrownUp } from './kidsafe';
import { mediaControls } from './media';
import { choreLine, choresOn, placeCount, choresSide, floorTabs, renderAllChores, renderChoreBar, renderChoreCard, renderReport, tabExtras, tabHasChores } from './chores';
import { cutOff, icon } from './shared';

/** Light colours offered in the details sheet: hue, saturation. */
export const SWATCHES: Array<[string, number, number]> = [
  ['Red', 0, 85], ['Orange', 28, 90], ['Yellow', 50, 80], ['Green', 120, 70], ['Blue', 220, 80], ['Purple', 280, 70],
];

export function setMode(host: FamilyDashPanel, c: ClimateVM, mode: string) {
  host.pending = { ...host.pending, [c.entity]: mode };
  host.call('climate', 'set_hvac_mode', c.entity, { hvac_mode: mode });
  window.setTimeout(() => { if (host.pending[c.entity]) { const p = { ...host.pending }; delete p[c.entity]; host.pending = p; } }, 6_000);
}

/** Lights are always fine for kids; switches and fans can run anything (heaters, tools), so they need a grown-up. */
export function renderToggle(host: FamilyDashPanel, id: string, name: string): TemplateResult {
  const t = toggleVM(host.hass!, id, name);
  const d = id.split('.')[0];
  const off = d === 'fan' ? mdiFan : d === 'light' ? mdiLightbulbOutline : mdiToggleSwitchOffOutline;
  const onIc = d === 'fan' ? mdiFan : d === 'light' ? mdiLightbulb : mdiToggleSwitchOutline;
  if (t.unavailable) return html`<div class="tile off-line" title="Offline">${icon(off)}<span><span class="nm">${name}</span><small>Offline</small></span></div>`;
  const on = (host.pending[id] ?? (t.on ? 'on' : 'off')) === 'on';
  const locked = d !== 'light' && host.kidSafe;
  const cut = cutOff(host);
  const caps = d === 'light' ? lightCaps(host.hass!.states[id]) : undefined;
  const lvl = host.sliding[id];
  const pct = lvl ?? (on ? t.brightness : undefined);
  const gesture = {
    long: () => host.openSheet({ kind: 'device', id, name }),
    // Chromium still sends pointer events to a disabled button: while cut there is no slide. The long-press stays, it only looks.
    slide: caps?.dimmable && !cut ? (() => {
      const start = on ? t.brightness ?? 100 : 0;
      return { start, change: (p: number, final: boolean) => host.dim(id, p, final, start), revert: () => host.undim(id) };
    })() : undefined,
  };
  // .nm: Now's Lights card cuts a long name at two lines; the title keeps all of it.
  return html`<button class="tile light ${on || (lvl ?? 0) > 0 ? 'on' : ''} ${lvl != null ? 'sliding' : ''}" aria-pressed=${on ? 'true' : 'false'} ?disabled=${locked || cut} title=${name}
      style=${lvl != null ? `--lvl:${lvl}%` : ''}
      @pointerdown=${(e: PointerEvent) => host.gest.down(e, gesture)}
      @contextmenu=${(e: Event) => e.preventDefault()}
      @click=${() => { if (!host.gest.consumed()) host.toggle(id, on); }}>${icon(on || (lvl ?? 0) > 0 ? onIc : off)}<span><span class="nm">${name}</span>${locked ? html`<small>Grown-up</small>`
      : pct != null && (lvl != null || (on && !host.pending[id])) ? html`<small class="num">${pct}%</small>` : nothing}</span></button>`;
}

/** A room: on the card, the first few controls (equal-size cards); in its sheet, everything. */
export function renderRoom(host: FamilyDashPanel, r: Room, full = false): TemplateResult {
  const h = host.hass!;
  const c = r.climate ? climateVM(h, r.climate, r.name) : undefined;
  const temp = c && !c.unavailable ? c.current : r.temperature ? round(Number(h.states[r.temperature]?.state)) : null;
  const hum = r.humidity ? round(Number(h.states[r.humidity]?.state)) : null;
  const aq = [r.pm25 ? air(h.states[r.pm25], 'pm25') : null, r.voc ? air(h.states[r.voc], 'voc') : null].filter((a): a is AirVM => !!a);
  const wet = r.leaks.filter((l) => h.states[l.entity]?.state === 'on');
  const playing = r.media.filter((m) => ['playing', 'paused', 'on'].includes(h.states[m.entity]?.state ?? ''));
  const media = r.media.filter((m) => !isUnavailable(h.states[m.entity])).sort((a, b) => Number(playing.includes(b)) - Number(playing.includes(a)));
  // Busy appliances take the first places on a card that is short of room; idle ones come after the switches.
  const apps = r.appliances.map((a) => ({ a, vm: applianceVM(h, a, host.now) }));
  const ctls: Array<Item | { a: Appliance; vm: ApplianceVM }> = [...apps.filter((x) => active(x.vm)), ...r.toggles, ...apps.filter((x) => !active(x.vm))];
  // What a card shows is room-card.ts's rule; the room sheet (full) shows everything.
  const fill = roomFill({ ctls: ctls.length, media: media.length, wet: wet.length > 0 }, host.phone ? 'phone' : 'tablet');
  const toggles = full ? ctls : ctls.slice(0, fill.ctls);
  const shownMedia = full ? media : media.slice(0, fill.media);
  const hidden = full ? 0 : fill.more;
  const readings = html`<span class="rt num">${c?.heating ? icon(mdiFire, 'i flame') : nothing}${temp != null ? `${temp}°` : ''}${hum != null ? html`<em class="hum">${icon(mdiWaterPercent)}${hum}%</em>` : nothing}${aq.map((a) => html`<em class="aq" aria-label=${`${a.kind === 'pm25' ? 'Fine particles (PM2.5)' : 'Volatile organic compounds'} ${a.value} ${a.unit}${a.high ? ', high' : ''}`}>${icon(a.kind === 'pm25' ? mdiBlur : mdiMolecule)}${a.value}${a.high ? html`<small>High</small>` : nothing}</em>`)}</span>`;
  const open = (e: Event) => host.openSheet({ kind: 'room', area: r.area }, e);
  const body = html`
      ${wet.length ? html`<p class="rwarn">${icon(mdiWater)}Water detected</p>` : nothing}
      ${!full && (ctls.length || media.length) ? nothing : r.leaks.filter((l) => !wet.includes(l)).map((l) =>
      html`<p class="rmedia">${icon(mdiWater)}<span><b>${l.name}</b> · ${isUnavailable(h.states[l.entity]) ? 'Offline' : 'Dry'}</span></p>`)}
      ${toggles.length ? html`<div class="rtog ${full ? 'full' : ''}">${toggles.map((t) => ('a' in t ? renderAppliance(host, t.a, t.vm) : renderToggle(host, t.entity, t.name)))}</div>` : nothing}
      ${shownMedia.map((m) => {
      const e = h.states[m.entity];
      const live = playing.includes(m);
      const what = live ? e.attributes.media_title ?? (e.state === 'on' ? 'On' : e.state === 'paused' ? 'Paused' : 'Playing') : e.state === 'idle' ? 'Idle' : 'Off';
      return html`<p class="rmedia ${live ? 'live' : ''}">${icon(mediaKind(e, m.name) === 'device' ? mdiTelevision : mdiSpeaker)}<span><b>${m.name}</b> · ${what}</span></p>`;
    })}
      ${(full || (!ctls.length && !media.length)) && c && !c.unavailable ? html`<p class="muted rnote">${c.off ? 'Heat off' : c.target != null ? `Set to ${c.target}°` : ''}</p>` : nothing}`;
  const key = `area:${r.area}`;
  if (full) {
    // House chores: a Controls · Chores switch when the integration is there (the kid-safe tablet has it only when the room has chores).
    const n = choresOn(host) ? placeCount(host, key) : 0;
    const sw = choresOn(host) && (n || host.canWrite);
    const tab = sw && host.sheet?.kind === 'room' && host.sheet.tab === 'chores' ? 'chores' : 'controls';
    const pick = (t: 'controls' | 'chores') => { if (host.sheet?.kind === 'room') host.sheet = { ...host.sheet, tab: t }; };
    return html`<div class="roomsheet"><div class="rsum">${readings}${sw ? html`<div class="seg" role="tablist" aria-label="In this room">
        <button role="tab" aria-selected=${tab === 'controls' ? 'true' : 'false'} @click=${() => pick('controls')}>Controls</button>
        <button role="tab" aria-selected=${tab === 'chores' ? 'true' : 'false'} @click=${() => pick('chores')}>Chores${n ? html`<small class="num">${n}</small>` : nothing}</button></div>` : nothing}</div>
      ${tab === 'chores' ? choresSide(host, key) : body}</div>`;
  }
  const line = choreLine(host, key);
  return html`<section class="card room" aria-label=${r.name}>
      <button class="hd rhead" @click=${open} aria-label=${`${r.name}: everything in the room`}><h2>${r.name}</h2>${readings}</button>
      ${body}
      ${hidden > 0 ? html`<button class="rmore ${line === nothing ? '' : 'ch'}" @click=${open}>+${hidden} more${icon(mdiChevronRight, 'i chev')}</button>` : nothing}
      ${line}
    </section>`;
}

/** An appliance tile: what it's doing at a glance; a tap opens everything about it. */
export function renderAppliance(host: FamilyDashPanel, a: Appliance, vm: ApplianceVM): TemplateResult {
  return html`<button class="tile appl ${vm.status}" aria-label=${`${a.name}: ${vm.line}`} @click=${(e: Event) => host.openSheet({ kind: 'appliance', id: a.id }, e)}>
      ${icon(APPLIANCE_ICON[a.kind])}<span>${a.name}<small class="num">${vm.status === 'done' ? html`${icon(mdiCheck, 'i ck')}Done` : vm.line}</small></span></button>`;
}

export async function runSteps(host: FamilyDashPanel, act: ApplianceAction) {
  for (const st of act.steps) await host.call(st.domain, st.service, st.entity, st.data);
}

export function renderRooms(host: FamilyDashPanel): TemplateResult {
  const chores = choresOn(host);
  const floors = chores ? floorTabs(host) : house(host.hass!).floors;
  const view = chores && (host.floor === '_chores' || host.floor === '_report') ? host.floor : '';
  const f = view ? undefined : floors.find((x) => x.id === host.floor) ?? floors[0];
  const on = (ids: string[]) => ids.filter((id) => host.hass!.states[id]?.state === 'on').length;
  const tabs = html`<div class="seg" role="tablist" aria-label="Floors">
        ${floors.map((x) => {
        const n = on(x.rooms.flatMap((r) => r.toggles.filter((t) => t.entity.startsWith('light.')).map((t) => t.entity)));
        return html`<button role="tab" aria-selected=${x === f ? 'true' : 'false'} @click=${() => { host.floor = x.id; }}>
            ${icon(floorIcon(x))}${x.name}${n ? html`<small class="num">${n} on</small>` : nothing}</button>`;
      })}
      </div>`;
  const grid = f ? html`<div class="rgrid ${chores && tabHasChores(host, f, floors) ? 'ch' : ''}">
        ${f.rooms.map((r) => renderRoom(host, r))}${chores ? tabExtras(host, f, floors).map((c) => renderChoreCard(host, c)) : nothing}</div>` : nothing;
  return html`<div class="page-h"><h1>Rooms</h1>${renderGrownUp(host)}</div>
      ${chores ? html`<div class="ch-bars">${tabs}${renderChoreBar(host)}</div>` : tabs}
      ${view === '_chores' ? renderAllChores(host) : view === '_report' ? renderReport(host) : grid}`;
}

export function renderClimate(host: FamilyDashPanel): TemplateResult {
  return html`<div class="page-h"><h1>Climate</h1>${renderGrownUp(host)}</div>
      <div class="cgrid">
        ${climates(host.hass!).map((c) => html`<section class="card cc" aria-label=${c.name}><h2>${c.name}</h2>${climateBody(host, c)}</section>`)}
      </div>`;
}

/** A thermostat's controls: on the Climate page and in its sheet (from a Warmth cell). Locked in kid-safe mode. */
export function climateBody(host: FamilyDashPanel, c: ClimateVM): TemplateResult {
  const locked = host.kidSafe;
  const cut = cutOff(host);
  const mode = host.pending[c.entity] ?? c.mode;
  const off = mode === 'off';
  const range = !off && c.target == null && c.low != null && c.high != null;
  const target = host.targets[c.entity] ?? c.target;
  const stepper = (label: string, value: number | null, end?: 'low' | 'high') => value == null ? nothing : html`<div class="stepper">
      <button aria-label=${`Lower ${c.name}${end ? ` ${label.toLowerCase()}` : ''}`} ?disabled=${locked || cut || value <= c.min} @click=${() => host.nudge(c, -1, end)}>${icon(mdiMinus)}</button>
      <b class="num">${value}°<small>${locked ? 'Locked' : host.targets[end ? `${c.entity}|${end}` : c.entity] != null ? 'Setting…' : label}</small></b>
      <button aria-label=${`Raise ${c.name}${end ? ` ${label.toLowerCase()}` : ''}`} ?disabled=${locked || cut || value >= c.max} @click=${() => host.nudge(c, 1, end)}>${icon(mdiPlus)}</button>
    </div>`;
  const doing = c.heating ? 'Heating' : c.action === 'cooling' ? 'Cooling' : 'Holding';
  return html`<div class="now num">${c.current}°</div>
      <div class="st">${c.unavailable ? 'Offline' : off ? 'Off' : html`${icon(mdiFire, `i flame ${c.heating ? '' : 'idle'}`)}${doing}`}${c.humidity != null && !c.unavailable ? html` · <span class="num">${c.humidity}%</span> humidity` : nothing}</div>
      ${!c.unavailable && c.modes.length > 1 ? html`<div class="modes" role="radiogroup" aria-label=${`${c.name} mode`}>
        ${c.modes.map((m) => html`<button role="radio" aria-checked=${m === mode ? 'true' : 'false'} ?disabled=${locked || cut}
          @click=${() => { if (m !== mode) setMode(host, c, m); }}>${MODE_LABEL[m] ?? m}</button>`)}
      </div>` : nothing}
      ${c.unavailable || off ? nothing : range
      ? html`<div class="range">${stepper('Heat to', host.targets[`${c.entity}|low`] ?? c.low, 'low')}${stepper('Cool to', host.targets[`${c.entity}|high`] ?? c.high, 'high')}</div>`
      : stepper('Target', target)}`;
}

export function sheetAppliance(host: FamilyDashPanel, a: Appliance): TemplateResult {
  const h = host.hass!;
  const vm = applianceVM(h, a, host.now);
  const tz = h.config.time_zone;
  const acts = host.kidSafe ? [] : applianceActions(h, a, vm, true); // kid-safe: look, don't touch
  const could = applianceActions(h, a, vm, true).length > 0;
  const r = a.roles;
  const sel = r.programSelect ? h.states[r.programSelect] : undefined;
  const options: string[] = Array.isArray(sel?.attributes.options) ? sel!.attributes.options : [];
  const busy = vm.status === 'running' || vm.status === 'paused';
  const cut = cutOff(host);
  const head = vm.status === 'running' ? (vm.minutes != null ? `Running · ${duration(vm.minutes)} left` : vm.line)
    : vm.status === 'attention' ? vm.reason ?? 'Needs attention' : vm.status === 'idle' && (a.kind === 'fridge' || a.kind === 'freezer') ? 'All good'
    : ({ done: 'Done', paused: 'Paused', idle: 'Ready', off: 'Off', unavailable: 'Offline' } as Record<string, string>)[vm.status] ?? vm.line;
  const facts: Array<[string, string]> = [];
  if (vm.program) facts.push(['Program', vm.program]);
  if (vm.phase) facts.push(['Now', vm.phase]);
  if (vm.endsAt) { const c = clock(vm.endsAt, tz); facts.push(['Ends', `${c.time} ${c.ampm}`]); }
  if (vm.door) facts.push(['Door', vm.door.open ? `Open ${since(vm.door.since, host.now, tz)}` : 'Closed']);
  for (const t of vm.temps) facts.push([t.label, `${t.value}${t.unit.startsWith('°') ? t.unit : ` ${t.unit}`}`]);
  const any = r.status ?? r.power ?? r.door ?? r.temps[0] ?? Object.keys(h.entities ?? {}).find((id) => h.entities![id].device_id === a.id);
  const shown = new Set([r.status, r.door, r.remaining, r.ends, r.progress, r.program, r.phase, ...r.temps]);
  const readings = any ? deviceDetails(h, any, a.name).readings.filter((x) => !shown.has(x.entity)) : [];
  const list = host.showAll ? readings : readings.slice(0, 12);
  return html`<div class="devsheet appsheet">
      ${a.area ? html`<p class="muted">${house(h).floors.flatMap((f) => f.rooms).find((x) => x.area === a.area)?.name ?? ''}</p>` : nothing}
      <div class="astat ${vm.status}">${icon(APPLIANCE_ICON[a.kind])}<b>${head}</b></div>
      ${vm.progress != null ? html`<div class="prog" role="progressbar" aria-valuenow=${vm.progress} aria-valuemin="0" aria-valuemax="100"><i style="width:${vm.progress}%"></i></div>` : nothing}
      ${facts.length ? html`<dl class="facts">${facts.map(([k, v]) => html`<div><dt>${k}</dt><dd class="num">${v}</dd></div>`)}</dl>` : nothing}
      ${!host.kidSafe && sel && options.length && !busy && remoteOk(h, a) ? html`<label class="fld"><span>Program</span>
        <select ?disabled=${cut} @change=${(e: Event) => host.call('select', 'select_option', r.programSelect!, { option: (e.target as HTMLSelectElement).value })}>
          ${options.map((o) => html`<option value=${o} ?selected=${sel!.state === o}>${said(o)}</option>`)}</select></label>` : nothing}
      ${acts.length ? html`<div class="aacts">${acts.map((x) => x.hold
      ? html`<hold-button style="--hold-h:56px;--hold-bg:var(--well)" label=${x.label} ?disabled=${cut} @confirm=${() => runSteps(host, x)}></hold-button>`
      : html`<button class="gbtn big" ?disabled=${cut} @click=${() => runSteps(host, x)}>${x.label}</button>`)}</div>`
      : host.kidSafe && could ? html`<p class="muted">Starting and stopping need a grown-up.</p>` : nothing}
      ${r.start && !remoteOk(h, a) && vm.status !== 'unavailable' && a.kind !== 'cooktop' ? html`<p class="muted">To start it from here, turn on remote start on the appliance.</p>` : nothing}
      ${list.length ? html`<h3 class="sh">Readings</h3><dl class="facts readings">${list.map((x) => html`<div><dt>${x.name}</dt><dd class="num">${x.value}</dd></div>`)}</dl>
        ${readings.length > 12 && !host.showAll ? html`<button class="tile showall" @click=${() => { host.showAll = true; }}>Show all ${readings.length}</button>` : nothing}` : nothing}
    </div>`;
}

export function sheetDevice(host: FamilyDashPanel, id: string, name: string): TemplateResult {
  const h = host.hass!;
  const e = h.states[id];
  const d = id.split('.')[0];
  const vm = deviceDetails(h, id, name);
  const locked = d !== 'light' && host.kidSafe;
  const caps = d === 'light' ? lightCaps(e) : undefined;
  const on = (host.pending[id] ?? e?.state) === 'on';
  const t = toggleVM(h, id, name);
  const level = host.sliding[id] ?? (on ? t.brightness ?? 100 : 0);
  const cut = cutOff(host);
  const list = host.showAll ? vm.readings : vm.readings.slice(0, 12);
  return html`<div class="devsheet">
      ${vm.room ? html`<p class="muted">${vm.room}</p>` : nothing}
      <div class="devctl">${isUnavailable(e) ? html`<p class="muted">Offline</p>` : html`
        ${d === 'climate' ? nothing : html`<div class="grid3">${renderToggle(host, id, name)}</div>`}
        ${caps?.dimmable ? html`<label class="slider"><span>Brightness <b class="num">${level}%</b></span>
          <input type="range" min="0" max="100" step="1" .value=${String(level)} aria-label=${`${name} brightness`} ?disabled=${cut}
            @input=${(ev: Event) => host.dim(id, Number((ev.target as HTMLInputElement).value), false)}
            @change=${(ev: Event) => host.dim(id, Number((ev.target as HTMLInputElement).value), true)}></label>` : nothing}
        ${caps?.temp ? html`<label class="slider warmth"><span>Colour temperature <b class="num">${caps.temp.now ?? '–'} K</b></span>
          <input type="range" min=${caps.temp.min} max=${caps.temp.max} step="50" .value=${String(caps.temp.now ?? caps.temp.min)} aria-label=${`${name} colour temperature`} ?disabled=${cut}
            @change=${(ev: Event) => host.call('light', 'turn_on', id, { color_temp_kelvin: Number((ev.target as HTMLInputElement).value) })}></label>
          <div class="presets">${([['Warm', 2700], ['Neutral', 4000], ['Cool', 6000]] as Array<[string, number]>).map(([n, k]) => html`<button class="tile" ?disabled=${cut}
            @click=${() => host.call('light', 'turn_on', id, { color_temp_kelvin: Math.min(caps.temp!.max, Math.max(caps.temp!.min, k)) })}>${n}</button>`)}</div>` : nothing}
        ${caps?.color ? html`<div class="swatches">${SWATCHES.map(([n, hue, sat]) => html`<button class="sw" aria-label=${n} style="background:hsl(${hue} ${sat}% 55%)" ?disabled=${cut}
          @click=${() => host.call('light', 'turn_on', id, { hs_color: [hue, sat] })}></button>`)}</div>` : nothing}
        ${d === 'media_player' ? mediaControls(host, id, name, locked) : nothing}
        ${d === 'climate' ? html`<div class="cc insheet">${climateBody(host, climateVM(h, id, name))}</div>` : nothing}`}
      </div>
      ${list.length ? html`<h3 class="sh">Readings</h3><dl class="facts readings">${list.map((r) => html`<div><dt>${r.name}</dt><dd class="num">${r.value}</dd></div>`)}</dl>
        ${vm.readings.length > 12 && !host.showAll ? html`<button class="tile showall" @click=${() => { host.showAll = true; }}>Show all ${vm.readings.length}</button>` : nothing}` : nothing}
    </div>`;
}
