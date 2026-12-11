import {
  mdiAlertCircleOutline, mdiBatteryAlertVariantOutline, mdiDoorOpen, mdiLockOpenVariantOutline,
  mdiLockAlertOutline, mdiTrashCanOutline, mdiWater, mdiWeatherCloudy, mdiWeatherFog, mdiWeatherHail,
  mdiWeatherLightning, mdiWeatherLightningRainy, mdiWeatherNight, mdiWeatherNightPartlyCloudy,
  mdiWeatherPartlyCloudy, mdiWeatherPouring, mdiWeatherRainy, mdiWeatherSnowy, mdiWeatherSnowyRainy,
  mdiWeatherSunny, mdiWeatherWindy, mdiWeatherWindyVariant,
} from '@mdi/js';
import { config } from './config.ts';
import { house } from './discover.ts';
import { dayOffset, since } from './time.ts';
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

export interface PersonVM { name: string; initial: string; color: string; where: string; away: boolean; picture?: string }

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
    return [{ name, initial: name.trim().charAt(0).toUpperCase(), color: p.color, where, away, picture: e?.attributes.entity_picture }];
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
}

export function alerts(h: Hass, now: Date, events: CalEvent[]): AlertVM[] {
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

  const low = Object.values(h.states).filter((e) =>
    e.attributes.device_class === 'battery' && e.attributes.unit_of_measurement === '%' && Number(e.state) < config.lowBattery);
  if (low.length) {
    const names = low.map((e) => `${shortName(e.attributes.friendly_name)} ${Math.round(Number(e.state))}%`);
    out.push({ id: 'batteries', level: 'info', icon: mdiBatteryAlertVariantOutline, title: low.length === 1 ? '1 battery low' : `${low.length} batteries low`, detail: names.join(' · ') });
  }

  const chore = events.find((ev) => {
    const cal = H.calendars.find((c) => c.entity === ev.calendar);
    const off = dayOffset(ev.start, now, tz);
    return cal?.chore && (off === 0 || off === 1);
  });
  if (chore) {
    const off = dayOffset(chore.start, now, tz);
    const what = /recycl/i.test(chore.summary) && !/garbage/i.test(chore.summary) ? 'Recycling' : 'Garbage';
    out.push({ id: 'chore', level: 'info', icon: mdiTrashCanOutline, title: off === 0 ? `${what} day today` : `${what} day tomorrow`, detail: tidySummary(chore.summary) });
  }
  return out;
}

/** "Laundry Room Leak Sensor Battery" -> "Laundry room leak sensor" */
function shortName(n: string): string {
  const s = String(n ?? '').replace(/\s*battery(\s+level)?$/i, '');
  return s.charAt(0) + s.slice(1).toLowerCase();
}

export function tidySummary(s: string): string {
  return s.replace(/organics cart, garbage cart, and recycling/i, 'Organics, garbage and recycling');
}

// ---------- climate ----------

export interface ClimateVM { entity: string; name: string; current: number | '–'; target: number | null; heating: boolean; off: boolean; unavailable: boolean; step: number; min: number; max: number }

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
      heating: action === 'heating', off: e?.state === 'off', unavailable: isUnavailable(e),
      step: a.target_temp_step ?? 0.5, min: a.min_temp ?? 5, max: a.max_temp ?? 30,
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

interface RawEvent { summary: string; start: { date?: string; dateTime?: string }; end: { date?: string; dateTime?: string }; location?: string }

export function parseEvents(calendar: string, raw: RawEvent[], toDate: (d: string) => Date): CalEvent[] {
  return raw.map((r) => {
    const allDay = !!r.start.date;
    const start = allDay ? toDate(r.start.date!) : new Date(r.start.dateTime!);
    const end = allDay ? toDate(r.end.date ?? r.start.date!) : new Date(r.end.dateTime ?? r.start.dateTime!);
    return { calendar, summary: r.summary, start, end, allDay, location: r.location };
  });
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
        playPause: !!(f & (F.PAUSE | F.PLAY)) && (st === 'playing' || st === 'paused'), prev: !!(f & F.PREV), next: !!(f & F.NEXT),
        volume: !!(f & F.VOLUME_SET) && typeof a.volume_level === 'number', on: !!(f & F.TURN_ON), off: !!(f & F.TURN_OFF),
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
