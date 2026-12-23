import {
  mdiAlertCircleOutline, mdiBatteryAlertVariantOutline, mdiDoorOpen, mdiLockOpenVariantOutline,
  mdiBroom, mdiLockAlertOutline, mdiTrashCanOutline, mdiWater, mdiWeatherCloudy, mdiWeatherFog, mdiWeatherHail,
  mdiWeatherLightning, mdiWeatherLightningRainy, mdiWeatherNight, mdiWeatherNightPartlyCloudy,
  mdiWeatherPartlyCloudy, mdiWeatherPouring, mdiWeatherRainy, mdiWeatherSnowy, mdiWeatherSnowyRainy,
  mdiWeatherSunny, mdiWeatherWindy, mdiWeatherWindyVariant, mdiWashingMachine, mdiTumbleDryer, mdiDishwasher, mdiFridgeOutline,
  mdiStove, mdiMicrowave, mdiGasBurner, mdiFan, mdiPowerPlugOutline,
  mdiWashingMachineAlert, mdiTumbleDryerAlert, mdiDishwasherAlert, mdiFridgeAlert,
} from '@mdi/js';
import { config } from './config.ts';
import { personKeys } from './settings.ts';
import { house, isHidden, PALETTE, roomOf } from './discover.ts';
import { applianceVM, duration, type ApplianceVM, type Kind } from './appliances.ts';

/** Appliance icons, imported one by one (the bundle stays small). */
export const APPLIANCE_ICON: Record<Kind, string> = {
  washer: mdiWashingMachine, washer_dryer: mdiWashingMachine, dryer: mdiTumbleDryer, dishwasher: mdiDishwasher,
  fridge: mdiFridgeOutline, freezer: mdiFridgeOutline, oven: mdiStove, speed_oven: mdiMicrowave, cooktop: mdiGasBurner,
  range_hood: mdiFan, other: mdiPowerPlugOutline,
};
import { addDays, dayKey, dayOffset, hhmm, since, zonedIso } from './time.ts';
import type { CalEvent, Hass, HassEntity } from './types.ts';

export const isUnavailable = (e?: HassEntity) => !e || e.state === 'unavailable' || e.state === 'unknown';

// ---------- weather ----------

const WEATHER: Record<string, [string, string]> = {
  'clear-night': ['Clear', mdiWeatherNight],
  cloudy: ['Cloudy', mdiWeatherCloudy],
  exceptional: ['Warning', mdiAlertCircleOutline],
  fog: ['Fog', mdiWeatherFog],
  hail: ['Hail', mdiWeatherHail],
  lightning: ['Thunder', mdiWeatherLightning],
  'lightning-rainy': ['Thunderstorms', mdiWeatherLightningRainy],
  partlycloudy: ['Partly cloudy', mdiWeatherPartlyCloudy],
  pouring: ['Heavy rain', mdiWeatherPouring],
  rainy: ['Rain', mdiWeatherRainy],
  snowy: ['Snow', mdiWeatherSnowy],
  'snowy-rainy': ['Sleet', mdiWeatherSnowyRainy],
  sunny: ['Sunny', mdiWeatherSunny],
  windy: ['Windy', mdiWeatherWindy],
  'windy-variant': ['Windy', mdiWeatherWindyVariant],
};

export function weatherInfo(condition: string | undefined, night = false): { label: string; icon: string } {
  const c = condition ?? 'cloudy';
  if (night && c === 'sunny') return { label: 'Clear', icon: mdiWeatherNight };
  if (night && c === 'partlycloudy') return { label: 'Partly cloudy', icon: mdiWeatherNightPartlyCloudy };
  const [label, icon] = WEATHER[c] ?? ['—', mdiWeatherCloudy];
  return { label, icon };
}

export const round = (n: unknown) => (typeof n === 'number' && isFinite(n) ? Math.round(n) : '–');

// ---------- people ----------

export interface PersonVM { entity?: string; name: string; initial: string; color: string; where: string; away: boolean; picture?: string }

export function people(h: Hass): PersonVM[] {
  return house(h).people.flatMap((p) => {
    const e = p.entity ? h.states[p.entity] : undefined;
    if (p.entity && !e) return [];
    const name = p.name ?? e?.attributes.friendly_name ?? '?';
    let where = '';
    let away = false;
    if (e) {
      const s = e.state;
      if (s === 'home') where = 'Home';
      else if (s === 'not_home') { where = 'Away'; away = true; }
      else if (s === 'unknown' || s === 'unavailable') { where = 'Not tracked'; away = true; }
      else { where = h.states[`zone.${s}`]?.attributes.friendly_name ?? s; away = true; }
    }
    return [{ entity: p.entity, name, initial: name.trim().charAt(0).toUpperCase(), color: p.color, where, away, picture: e?.attributes.entity_picture }];
  });
}

// ---------- adults (PIN unlock) ----------

export interface AdultVM { id: string; name: string; initial: string; color: string }

/**
 * Who can unlock the kid-safe tablet: the family's people linked to an HA user, except the
 * kid-safe users themselves (hass holds no user list, so the name is the link),
 * or exactly the `adults` setting. With no `adults` setting, someone picked for a kid PIN (`pinKids`) is not on it, login or not
 * (kids.ts pinKids is the other half of that rule), and neither is a PIN kid an admin removed (`removedKids`): a tablet with its own
 * People list still holds them.
 */
export function adults(h: Hass): AdultVM[] {
  const kid = new Set(config.kidSafeUsers.map((u) => u.toLowerCase()));
  const color = (id: string, i: number) => house(h).people.find((p) => p.entity === id)?.color ?? PALETTE[i % PALETTE.length];
  // The people shown on Now (settings or discovery), not every person.* (sync and service accounts have users too).
  const kids = new Set([...personKeys(config.pinKids), ...personKeys(config.removedKids)]);
  const ids = config.adults ?? house(h).people.flatMap((p) => {
    const a = p.entity ? h.states[p.entity]?.attributes : undefined;
    return a?.user_id && !kids.has(p.entity!) && !kid.has(String(p.name ?? a.friendly_name ?? '').toLowerCase()) ? [p.entity!] : [];
  });
  return ids.flatMap((id, i) => {
    const e = h.states[id];
    // Hidden people can't unlock, also when the YAML `adults` names them
    if (!e || isHidden(h, id)) return [];
    // The name Now shows (settings), so the pad says "Sam", not the HA username
    const shown = house(h).people.find((p) => p.entity === id)?.name;
    const name = String(shown ?? config.names[id] ?? e.attributes.friendly_name ?? id.slice(7)).split(/\s+/)[0];
    return [{ id, name, initial: name.charAt(0).toUpperCase(), color: color(id, i) }];
  });
}

// ---------- attention strip ----------

export interface AlertVM {
  id: string;
  level: 'alert' | 'info';
  icon: string;
  title: string;
  detail?: string;
  action?: { label: string; hold: boolean; domain: string; service: string; entity: string };
  /** Tapping the chip opens this appliance. */
  appliance?: string;
}

/** The Now strip's House chores chip (v0.31.0): the info tone, never the red alert (overdue chores need no grown-up). A tap opens Rooms > All chores. */
export const choresAlert = (detail: string): AlertVM => ({ id: 'chores', level: 'info', icon: mdiBroom, title: 'Chores', detail });

export function alerts(h: Hass, now: Date, events: CalEvent[], hiddenCalendars: Set<string> = new Set()): AlertVM[] {
  const tz = h.config.time_zone;
  const out: AlertVM[] = [];
  const H = house(h);
  const fd = H.door;
  const lock = fd && h.states[fd.lock];
  const contact = fd?.contact ? h.states[fd.contact] : undefined;

  for (const l of H.leaks) {
    const e = h.states[l.entity];
    if (e?.state === 'on') out.push({ id: l.entity, level: 'alert', icon: mdiWater, title: `Water detected: ${l.name}`, detail: since(e.last_changed, now, tz) });
  }
  if (fd && ((fd.jammed && h.states[fd.jammed]?.state === 'on') || lock?.state === 'jammed')) out.push({ id: `${fd.lock}:jam`, level: 'alert', icon: mdiLockAlertOutline, title: `${fd.name} lock jammed` });
  if (fd && contact?.state === 'on') out.push({ id: fd.contact!, level: 'alert', icon: mdiDoorOpen, title: `${fd.name} open`, detail: since(contact.last_changed, now, tz) });
  if (fd && lock?.state === 'unlocked') {
    out.push({
      id: fd.lock, level: 'alert', icon: mdiLockOpenVariantOutline, title: `${fd.name} unlocked`, detail: since(lock.last_changed, now, tz),
      action: { label: 'Hold to lock', hold: true, domain: 'lock', service: 'lock', entity: fd.lock },
    });
  }

  // Appliances that need someone: errors, open fridge doors, warm freezers, an oven left on.
  const away = H.people.length > 0 && people(h).every((p) => p.away);
  for (const a of H.appliances) {
    const vm = applianceVM(h, a, now);
    const heats = ['oven', 'speed_oven', 'cooktop'].includes(a.kind);
    const onFor = vm.changed ? (now.getTime() - Date.parse(vm.changed)) / 60_000 : 0;
    if (vm.status === 'attention') {
      const door = vm.reason === 'Door open' && vm.door;
      out.push({ id: `appl:${a.id}`, level: 'alert', icon: APPLIANCE_ICON[a.kind], title: `${a.name}: ${(vm.reason ?? 'needs attention').toLowerCase()}`, detail: door ? since(vm.door!.since, now, tz) : vm.temps.filter((t) => t.warm).map((t) => `${t.label} ${t.value}°`).join(' · ') || undefined, appliance: a.id });
    } else if (heats && vm.status === 'running' && (away || onFor >= config.cooktopAlertMinutes)) {
      out.push({ id: `appl:${a.id}`, level: 'alert', icon: APPLIANCE_ICON[a.kind], title: away ? `${a.name} on, nobody home` : `${a.name} on for ${duration(Math.round(onFor))}`, appliance: a.id });
    }
  }

  const low = Object.values(h.states).filter((e) =>
    e.attributes.device_class === 'battery' && e.attributes.unit_of_measurement === '%' && Number(e.state) < config.lowBattery);
  if (low.length) {
    const names = low.map((e) => `${shortName(e.attributes.friendly_name)} ${Math.round(Number(e.state))}%`);
    out.push({ id: 'batteries', level: 'info', icon: mdiBatteryAlertVariantOutline, title: low.length === 1 ? '1 battery low' : `${low.length} batteries low`, detail: names.join(' · ') });
  }

  // Chore calendars (bins, recycling, …): the event's own name, today or tomorrow, nearest day first.
  const chores = events.filter((ev) => {
    const cal = H.calendars.find((c) => c.entity === ev.calendar);
    const off = dayOffset(ev.start, now, tz);
    return cal?.chore && !hiddenCalendars.has(ev.calendar) && (off === 0 || off === 1);
  });
  if (chores.length) {
    const off = Math.min(...chores.map((ev) => dayOffset(ev.start, now, tz)));
    const names = [...new Set(chores.filter((ev) => dayOffset(ev.start, now, tz) === off).map((ev) => tidySummary(ev.summary)).filter(Boolean))];
    out.push({ id: 'chore', level: 'info', icon: mdiTrashCanOutline, title: `${names.join(' · ') || 'Chore'} ${off === 0 ? 'today' : 'tomorrow'}` });
  }
  return out;
}

/** Appliance news for the strip: running (least time left first), then done. */
/** Needs a grown-up first, then running (least time left first), paused, done, then the rest. */
const APPL_ORDER: Record<string, number> = { attention: 0, running: 1, paused: 2, done: 3, idle: 4, off: 5, unavailable: 6 };

/** The appliances card on Now: every appliance, busiest first; past `max`, the last place says "+N". */
export function nowAppliances(h: Hass, now: Date, max: number): { shown: ApplianceVM[]; more: number } {
  const vms = house(h).appliances.map((a) => applianceVM(h, a, now))
    .map((v, i) => ({ v, i }))
    .sort((a, b) => (APPL_ORDER[a.v.status] - APPL_ORDER[b.v.status])
      || (a.v.status === 'running' ? (a.v.minutes ?? 1e9) - (b.v.minutes ?? 1e9) : 0) || a.i - b.i)
    .map((x) => x.v);
  if (vms.length <= max) return { shown: vms, more: 0 };
  const shown = vms.slice(0, Math.max(0, max - 1));
  return { shown, more: vms.length - shown.length };
}

/** The appliance icon, or its alert version when it needs a grown-up. */
export function applianceIcon(kind: Kind, problem: boolean): string {
  if (!problem) return APPLIANCE_ICON[kind];
  return kind === 'washer' || kind === 'washer_dryer' ? mdiWashingMachineAlert : kind === 'dryer' ? mdiTumbleDryerAlert
    : kind === 'dishwasher' ? mdiDishwasherAlert : kind === 'fridge' || kind === 'freezer' ? mdiFridgeAlert : APPLIANCE_ICON[kind];
}

export function applianceChips(h: Hass, now: Date): AlertVM[] {
  const vms = house(h).appliances.map((a) => applianceVM(h, a, now));
  const running = vms.filter((v) => v.status === 'running' && !['fridge', 'freezer', 'range_hood'].includes(v.kind))
    .sort((a, b) => (a.minutes ?? 1e9) - (b.minutes ?? 1e9));
  const done = vms.filter((v) => v.status === 'done');
  const chip = (v: ApplianceVM): AlertVM => ({
    id: `appl:${v.id}`, level: 'info', icon: APPLIANCE_ICON[v.kind], appliance: v.id,
    title: v.status === 'done' ? `${v.name} done` : v.minutes != null ? `${v.name} · ${duration(v.minutes)}` : `${v.name} running`,
    detail: v.status === 'done' ? ago(v.changed, now) : v.program ?? v.phase,
  });
  return [...running, ...done].map(chip);
}

function ago(iso: string | undefined, now: Date): string | undefined {
  if (!iso) return undefined;
  const m = Math.round((now.getTime() - Date.parse(iso)) / 60_000);
  return m < 1 ? 'Just now' : `${duration(m)} ago`;
}

/** "Sample Leak Sensor Battery" -> "Sample leak sensor" */
function shortName(n: string): string {
  const s = String(n ?? '').replace(/\s*battery(\s+level)?$/i, '');
  return s.charAt(0) + s.slice(1).toLowerCase();
}

/**
 * A chore calendar lists what goes out as one text: "Compost cart, trash cart, and recycling". On a small card that
 * reads better as "Compost, trash and recycling". This runs on every event title, so it is strict: it changes a text only
 * when it is a list of two or more items and every item but the last is one or two words followed by "cart" or "bin".
 * "Robin and Sam wash the bins" or "Take out the bin and recycling" come back as they were.
 */
export function tidySummary(s: string): string {
  const items = s.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i);
  if (items.length < 2 || !items.slice(0, -1).every((i) => /^\S+(\s+\S+)?\s+(cart|bin)s?$/i.test(i.trim()))) return s;
  const names = items.map((i) => i.replace(/\s+(cart|bin)s?$/i, '').trim()).filter(Boolean);
  const text = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? s;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * An event's title as the screen shows it: tidied only when it comes from a chore calendar (a list of bins and carts),
 * as written on any other calendar. "Clean bins and mop" is a task, not a list of what goes out.
 */
export function eventTitle(h: Hass, ev: { calendar: string; summary: string }): string {
  return house(h).calendars.find((c) => c.entity === ev.calendar)?.chore ? tidySummary(ev.summary) : ev.summary;
}

// ---------- climate ----------

export interface ClimateVM { entity: string; name: string; current: number | '–'; target: number | null;
  /** heat_cool (auto) thermostats: a range instead of one target. */
  low: number | null; high: number | null; humidity: number | null; action: string | null; heating: boolean; off: boolean; unavailable: boolean; step: number; min: number; max: number; mode: string; modes: string[] }

export function climates(h: Hass): ClimateVM[] {
  return house(h).climate.map((c) => climate(h, c.entity, c.name));
}

export function climate(h: Hass, entity: string, name: string): ClimateVM {
  {
    const c = { entity, name };
    const e = h.states[c.entity];
    const a = e?.attributes ?? {};
    const action = a.hvac_action ?? h.states[c.entity.replace('climate.', 'sensor.') + '_hvac_action']?.state;
    return {
      entity: c.entity, name: c.name, current: round(a.current_temperature) as number | '–',
      target: typeof a.temperature === 'number' ? a.temperature : null,
      low: typeof a.target_temp_low === 'number' ? a.target_temp_low : null,
      high: typeof a.target_temp_high === 'number' ? a.target_temp_high : null,
      humidity: typeof a.current_humidity === 'number' ? Math.round(a.current_humidity) : null,
      action: typeof action === 'string' ? action : null,
      heating: action === 'heating', off: e?.state === 'off', unavailable: isUnavailable(e),
      step: a.target_temp_step ?? 0.5, min: a.min_temp ?? 5, max: a.max_temp ?? 30,
      mode: e?.state ?? 'off', modes: Array.isArray(a.hvac_modes) ? a.hvac_modes.map(String) : [],
    };
  }
}

// ---------- lights & scenes ----------

export interface ToggleVM { entity: string; name: string; on: boolean; unavailable: boolean; brightness?: number }

export function lights(h: Hass): ToggleVM[] {
  return house(h).lights.map((l) => toggle(h, l.entity, l.name));
}

export function toggle(h: Hass, entity: string, name: string): ToggleVM {
  const e = h.states[entity];
  const b = e?.attributes.brightness;
  return { entity, name, on: e?.state === 'on', unavailable: isUnavailable(e), brightness: typeof b === 'number' ? Math.round((b / 255) * 100) : undefined };
}

export interface SceneVM { entity: string; name: string; lastRun: number; unavailable: boolean }

export function scenes(h: Hass): SceneVM[] {
  return house(h).scenes.map((s) => {
    const e = h.states[s.entity];
    return { entity: s.entity, name: s.name, lastRun: e ? Date.parse(e.state) || 0 : 0, unavailable: !e || e.state === 'unavailable' };
  });
}

// ---------- calendars ----------

interface RawEvent {
  summary: string; start: { date?: string; dateTime?: string }; end: { date?: string; dateTime?: string };
  location?: string; description?: string; uid?: string; recurrence_id?: string;
}

export function parseEvents(calendar: string, raw: RawEvent[], toDate: (d: string) => Date): CalEvent[] {
  return raw.map((r) => {
    const allDay = !!r.start.date;
    const start = allDay ? toDate(r.start.date!) : new Date(r.start.dateTime!);
    const end = allDay ? toDate(r.end.date ?? r.start.date!) : new Date(r.end.dateTime ?? r.start.dateTime!);
    return {
      calendar, summary: r.summary, start, end, allDay, location: r.location || undefined,
      description: r.description || undefined, uid: r.uid || undefined, recurrenceId: r.recurrence_id || undefined,
    };
  });
}

/** What the add/edit form holds. `endDate` is the last day, inclusive. */
export interface EventFields {
  title: string; calendar: string; allDay: boolean; date: string; endDate: string; start: string; end: string; location: string; notes: string;
}

export const NOTES_MAX = 1000;

/** An event, as the edit form shows it. All-day ends are exclusive in HA; the form shows the last day. */
export function eventToFields(ev: CalEvent, tz: string): EventFields {
  const date = dayKey(ev.start, tz);
  const endDate = ev.allDay ? addDays(dayKey(ev.end, tz), -1) : dayKey(ev.end, tz);
  return {
    title: ev.summary, calendar: ev.calendar, allDay: ev.allDay, date, endDate: endDate < date ? date : endDate,
    start: ev.allDay ? '09:00' : hhmm(ev.start, tz), end: ev.allDay ? '10:00' : hhmm(ev.end, tz),
    location: ev.location ?? '', notes: ev.description ?? '',
  };
}

/** Why the form can't be saved, or '' when it can. */
export function fieldsError(f: EventFields): string {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!f.title.trim()) return 'Give the event a name.';
  if (!f.calendar) return 'Pick a calendar.';
  if (!day.test(f.date)) return 'Pick a date.';
  if (!day.test(f.endDate)) return 'Pick the last day.';
  if (f.allDay ? f.endDate < f.date : `${f.endDate} ${f.end}` <= `${f.date} ${f.start}`) return f.allDay ? 'The last day can’t be before the first.' : 'The end must be after the start.';
  if (f.notes.length > NOTES_MAX) return `Notes are limited to ${NOTES_MAX} characters.`;
  return '';
}

/** calendar.create_event service data (the service's field names). */
export function createData(f: EventFields): Record<string, unknown> {
  const data: Record<string, unknown> = { summary: f.title.trim() };
  if (f.location.trim()) data.location = f.location.trim();
  if (f.notes.trim()) data.description = f.notes.trim();
  if (f.allDay) { data.start_date = f.date; data.end_date = addDays(f.endDate, 1); }
  else { data.start_date_time = `${f.date} ${f.start}:00`; data.end_date_time = `${f.endDate} ${f.end}:00`; }
  return data;
}

/**
 * The calendar/event/update websocket message (dtstart/dtend, unlike the service). Changes this occurrence only:
 * never rrule or recurrence_range. Cleared fields are sent empty so the change sticks.
 */
export function updateMessage(ev: CalEvent, f: EventFields, tz: string): Record<string, unknown> {
  const event: Record<string, unknown> = {
    summary: f.title.trim(),
    dtstart: f.allDay ? f.date : zonedIso(f.date, f.start, tz),
    dtend: f.allDay ? addDays(f.endDate, 1) : zonedIso(f.endDate, f.end, tz),
  };
  if (f.location.trim() || ev.location) event.location = f.location.trim();
  if (f.notes.trim() || ev.description) event.description = f.notes.trim();
  return { type: 'calendar/event/update', entity_id: ev.calendar, uid: ev.uid, ...(ev.recurrenceId ? { recurrence_id: ev.recurrenceId } : {}), event };
}

/**
 * Does an event show? Its calendar is one the house lists (so a calendar hidden in Settings is gone everywhere, even from events that
 * were fetched before the settings arrived) and the Calendar filter has not hidden it. Now's agenda, its empty-state text and the
 * Calendar view all use this one rule.
 */
export function eventShown(ev: { calendar: string }, calendars: readonly string[], hidden: readonly string[]): boolean {
  return calendars.includes(ev.calendar) && !hidden.includes(ev.calendar);
}

export function calendarsAvailable(h: Hass): { ok: string[]; offline: string[] } {
  const ok: string[] = [];
  const offline: string[] = [];
  for (const c of house(h).calendars) (isUnavailable(h.states[c.entity]) ? offline : ok).push(c.entity);
  return { ok, offline };
}

// ---------- media ----------

const F = { PAUSE: 1, PREV: 16, NEXT: 32, VOLUME_SET: 4, TURN_ON: 128, TURN_OFF: 256, PLAY: 16384 };

export interface MediaVM {
  entity: string; name: string; state: string; active: boolean; playing: boolean; unavailable: boolean;
  title?: string; artist?: string; app?: string; picture?: string; volume?: number;
  can: { playPause: boolean; prev: boolean; next: boolean; volume: boolean; on: boolean; off: boolean };
}

export function media(h: Hass): MediaVM[] {
  return house(h).media.map((m) => {
    const e = h.states[m.entity];
    const a = e?.attributes ?? {};
    const f = Number(a.supported_features ?? 0);
    const st = e?.state ?? 'unavailable';
    const active = ['playing', 'paused', 'buffering', 'on'].includes(st) || (st === 'idle' && !!a.media_title);
    return {
      entity: m.entity, name: m.name, state: st, active, playing: st === 'playing', unavailable: isUnavailable(e),
      title: a.media_title, artist: a.media_artist ?? a.media_series_title ?? a.app_name, app: a.app_name,
      picture: a.entity_picture, volume: typeof a.volume_level === 'number' ? Math.round(a.volume_level * 100) : undefined,
      can: {
        // A TV that is just "on" (no app reporting) still takes play/pause; some ignore it when nothing plays.
        playPause: !!(f & (F.PAUSE | F.PLAY)) && ['on', 'idle', 'playing', 'paused', 'buffering'].includes(st), prev: !!(f & F.PREV), next: !!(f & F.NEXT),
        volume: !!(f & F.VOLUME_SET) && typeof a.volume_level === 'number', on: st === 'off' && !!(f & F.TURN_ON), off: !!(f & F.TURN_OFF) && st !== 'off' && !isUnavailable(e),
      },
    };
  });
}

/** Devices (TVs, displays, receivers), speakers, and speaker groups. */
export type MediaKind = 'device' | 'speaker' | 'group';

export function mediaKind(e: HassEntity | undefined, name: string): MediaKind {
  const a = e?.attributes ?? {};
  const members = Array.isArray(a.group_members) ? a.group_members : [];
  if (Array.isArray(a.entity_id) || (members.length > 1 && members[0] === e?.entity_id)) return 'group';
  if (a.device_class === 'tv' || /\b(tv|projector|display|receiver|roku|shield|chromecast|apple tv|fire tv)\b/i.test(name)) return 'device';
  if (/\b(all|every|everywhere|whole house)\b|\bgroup\b|speakers$/i.test(name)) return 'group';
  if (a.device_class === 'speaker' || /speaker|sonos|homepod|echo|nest (mini|audio)|stereo/i.test(name)) return 'speaker';
  return 'device';
}

// ---------- air quality ----------

export interface AirVM { kind: 'pm25' | 'voc'; value: number; unit: string; high: boolean }

/** Neutral by design (red means "needs a grown-up"): a quiet "High" past common thresholds. */
export function air(e: HassEntity | undefined, kind: 'pm25' | 'voc'): AirVM | null {
  if (isUnavailable(e)) return null;
  const v = Number(e!.state);
  if (!isFinite(v)) return null;
  const unit = String(e!.attributes.unit_of_measurement ?? '');
  const ug = /^(µ|μ|u)g\/m³$/.test(unit);
  const limit = kind === 'pm25' ? (ug ? 35 : null)
    : e!.attributes.device_class === 'volatile_organic_compounds_parts' || unit === 'ppb' ? (unit === 'ppb' ? 220 : null)
    : ug ? 500 : null;
  return { kind, value: Math.round(v), unit, high: limit != null && v > limit };
}


/** HVAC modes in plain words. */
export const MODE_LABEL: Record<string, string> = {
  off: 'Off', heat: 'Heat', cool: 'Cool', heat_cool: 'Heat & cool', auto: 'Auto', dry: 'Dry', fan_only: 'Fan',
};

// ---------- batteries ----------

export interface BatteryVM { entity: string; name: string; room?: string; level: number; low: boolean }

/** Every battery in percent, lowest first. */
export function batteries(h: Hass): BatteryVM[] {
  return Object.values(h.states)
    .filter((e) => e.attributes.device_class === 'battery' && e.attributes.unit_of_measurement === '%' && isFinite(Number(e.state)) && e.state !== '')
    .map((e) => ({
      entity: e.entity_id, name: shortName(e.attributes.friendly_name), room: roomOf(h, e.entity_id),
      level: Math.round(Number(e.state)), low: Number(e.state) < config.lowBattery,
    }))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

// ---------- device details ----------

export interface ReadingVM { entity: string; name: string; value: string }
export interface DeviceVM { entity: string; name: string; room?: string; readings: ReadingVM[] }

const BINARY: Record<string, [string, string]> = {
  moisture: ['Wet', 'Dry'], door: ['Open', 'Closed'], window: ['Open', 'Closed'], opening: ['Open', 'Closed'],
  motion: ['Motion', 'Clear'], occupancy: ['Occupied', 'Clear'], battery: ['Low', 'OK'], problem: ['Problem', 'OK'],
  connectivity: ['Connected', 'Offline'], plug: ['Plugged in', 'Unplugged'], power: ['On', 'Off'],
};

/** A reading as people say it: "21.5 °C", "Dry", "1.2 kWh". */
export function reading(e: HassEntity): string {
  if (isUnavailable(e)) return 'Offline';
  const d = e.entity_id.split('.')[0];
  if (d === 'binary_sensor') {
    const w = BINARY[e.attributes.device_class as string] ?? ['On', 'Off'];
    return e.state === 'on' ? w[0] : w[1];
  }
  const n = Number(e.state);
  const unit = e.attributes.unit_of_measurement ? ` ${e.attributes.unit_of_measurement}` : '';
  if (e.state.trim() !== '' && isFinite(n)) {
    const v = Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
    return `${v}${unit}`.replace(' %', '%');
  }
  return e.state.charAt(0).toUpperCase() + e.state.slice(1).replace(/_/g, ' ');
}

/** The battery % of the device an entity belongs to (a leak sensor's, say), or null. */
export function deviceBattery(h: Hass, entity: string): number | null {
  const reg = h.entities ?? {};
  const dev = reg[entity]?.device_id;
  if (!dev) return null;
  for (const [id, r] of Object.entries(reg)) {
    if (r.device_id !== dev || id === entity) continue;
    const e = h.states[id];
    if (e?.attributes.device_class === 'battery' && e.attributes.unit_of_measurement === '%' && Number.isFinite(Number(e.state))) return Math.round(Number(e.state));
  }
  return null;
}

/**
 * A device's details for its long-press sheet: the other sensors on the same
 * device (power, temperature, battery…). Hidden entities and settings
 * (config/diagnostic) stay out, except the battery.
 */
export function deviceDetails(h: Hass, entity: string, name: string): DeviceVM {
  const reg = h.entities ?? {};
  const dev = reg[entity]?.device_id;
  const devName = dev ? String(h.devices?.[dev]?.name_by_user ?? h.devices?.[dev]?.name ?? '') : '';
  const readings: ReadingVM[] = [];
  if (dev) {
    for (const [id, r] of Object.entries(reg)) {
      if (r.device_id !== dev || id === entity || r.hidden) continue;
      const d = id.split('.')[0];
      const e = h.states[id];
      if (!e || (d !== 'sensor' && d !== 'binary_sensor')) continue;
      if (r.entity_category && e.attributes.device_class !== 'battery') continue;
      let n = String(e.attributes.friendly_name ?? id);
      if (devName && n.toLowerCase().startsWith(devName.toLowerCase() + ' ')) n = n.slice(devName.length + 1);
      readings.push({ entity: id, name: n.charAt(0).toUpperCase() + n.slice(1), value: reading(e) });
    }
  }
  readings.sort((a, b) => a.name.localeCompare(b.name));
  return { entity, name, room: roomOf(h, entity), readings };
}

// ---------- light colours ----------

export interface LightCaps { dimmable: boolean; temp?: { min: number; max: number; now?: number }; color: boolean }

export function lightCaps(e?: HassEntity): LightCaps {
  const a = e?.attributes ?? {};
  const modes: string[] = Array.isArray(a.supported_color_modes) ? a.supported_color_modes : [];
  const color = modes.some((m) => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(m));
  const dimmable = typeof a.brightness === 'number' || modes.some((m) => m !== 'onoff');
  const temp = modes.includes('color_temp') && a.min_color_temp_kelvin && a.max_color_temp_kelvin
    ? { min: Number(a.min_color_temp_kelvin), max: Number(a.max_color_temp_kelvin), now: typeof a.color_temp_kelvin === 'number' ? a.color_temp_kelvin : undefined }
    : undefined;
  return { dimmable, temp, color };
}
