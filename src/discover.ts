// Turns Home Assistant's registries (areas, floors, devices, entities) into the
// lists the dashboard shows. Settings (config.ts) only pick, order, rename or
// hide; with no settings at all, the panel shows whatever the house has.

import { config, configVersion, type CalendarCfg, type ControlCfg, type PersonCfg, type Ref } from './config.ts';
import type { Hass, HassEntity } from './types.ts';
import { findAppliances, type Appliance } from './appliances.ts';
import { personKey } from './arr.ts';

export interface Item { entity: string; name: string; area?: string }
export interface CameraItem extends Item { motion?: string }
export interface Door { lock: string; name: string; contact?: string; jammed?: string; battery?: string }
export interface Room {
  area: string; name: string;
  toggles: Item[];           // light.*, switch.*, fan.*, input_boolean.*
  climate?: string;          // climate.* in the room (first)
  temperature?: string;      // sensor.* device_class temperature (when no climate)
  humidity?: string;
  pm25?: string;             // sensor.* device_class pm25
  voc?: string;              // sensor.* volatile_organic_compounds(_parts)
  media: Item[];
  leaks: Item[];
  appliances: Appliance[];
}
export interface Floor { id: string; name: string; rooms: Room[]; level?: number | null; icon?: string | null }

export interface House {
  weather: string;
  people: Array<PersonCfg & { color: string }>;
  calendars: Required<CalendarCfg>[];
  scenes: Item[];
  lights: Item[];
  climate: Item[];
  leaks: Item[];
  cameras: CameraItem[];
  media: Item[];
  door?: Door;
  floors: Floor[];
  appliances: Appliance[];
  /** Every calendar the house lists or discovers, hidden ones too, with colours assigned by position here. Only Settings → Calendars reads it. */
  calendarsAll: Required<CalendarCfg>[];
  /** Every person the house lists or discovers, hidden ones too, with colours assigned by position here. Settings reads it. */
  peopleAll: Array<PersonCfg & { color: string }>;
  /** Whether the registries were there to group by room. */
  hasRooms: boolean;
}

/** People and calendar colours, in order (all ≥ 4.5:1 on white). */
export const PALETTE = ['#3B6FD6', '#1F8A7A', '#D9603A', '#C4458A', '#7A6A2E', '#2F7FA3'];
const CHORE = /garbage|recycl|waste|trash|compost|bins?\b/i;
const TOGGLE = new Set(['light', 'switch', 'fan', 'input_boolean']);

const domain = (id: string) => id.slice(0, id.indexOf('.'));
const tidy = (s: string) => s.replace(/'/g, '’').replace(/\s+/g, ' ').trim();

/**
 * HA names are Title Case ("Reading Room TV"); the dashboard speaks in sentence
 * case ("Reading room TV"). Kept: the first word, acronyms, possessives
 * ("Sam’s") and people's names.
 */
export function sentence(s: string, keep: Set<string> = new Set()): string {
  return tidy(s).split(' ').map((w, i) => {
    if (i === 0 || !/^[A-Z][a-z]+$/.test(w) || keep.has(w.toLowerCase())) return w;
    return w.toLowerCase();
  }).join(' ');
}

function hiddenBy(pattern: string, id: string, area?: string): boolean {
  if (pattern === id || (area && pattern === area)) return true;
  if (!pattern.includes('*')) return false;
  const re = new RegExp('^' + pattern.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return re.test(id);
}

/** A person key: a `person.x` id, or `name:kai` for someone listed by name only. */
const isPersonId = (id: string) => id.startsWith('person.') || id.startsWith('name:');

/**
 * Is this entity (or name-only person) hidden by the settings? A person reads `hidePeople` (the house's list, without a tablet's own),
 * every other id reads `hide`. A name-only person is hidden only by their exact key: no pattern written for entities reaches them.
 */
export function isHidden(h: Hass, id: string): boolean {
  const list = isPersonId(id) ? config.hidePeople ?? config.hide : config.hide;
  if (id.startsWith('name:')) return list.includes(id);
  const area = areaLookup(h)(id);
  return list.some((p) => hiddenBy(p, id, area));
}

/**
 * Is this hide list entry the house's alone to change? A person's key, or an entry the house holds that reaches a person (a
 * pattern such as *sam*): a tablet that unticked it would not show them again.
 */
export function houseEntry(h: Hass, key: string): boolean {
  if (isPersonId(key)) return true;
  if (!(config.hidePeople ?? config.hide).includes(key)) return false;
  const area = areaLookup(h);
  return Object.keys(h.states).some((id) => id.startsWith('person.') && hiddenBy(key, id, area(id)));
}

/** One entry of the hide list as Settings shows it. `key` is the entry as stored in `config.hide`. */
export interface HiddenRow { key: string; label: string; sub: string; kind: 'entity' | 'room' | 'pattern' | 'gone' }

/** An entity's room (area id), straight from the registries: the entity's own area, else its device's. */
export function areaLookup(h: Hass): (id: string) => string | undefined {
  const reg = h.entities ?? {};
  return (id) => {
    const e = reg[id];
    if (!e) return undefined;
    return e.area_id ?? (e.device_id ? h.devices?.[e.device_id]?.area_id ?? undefined : undefined) ?? undefined;
  };
}

/** First words of people's names stay capitalised in sentence case. */
function keepWords(h: Hass): Set<string> {
  const keep = new Set<string>();
  for (const p of config.people ?? []) if (p.name) keep.add(p.name.toLowerCase());
  for (const id of Object.keys(h.states)) {
    if (id.startsWith('person.')) for (const w of String(h.states[id].attributes.friendly_name ?? '').split(/\s+/)) keep.add(w.toLowerCase());
  }
  return keep;
}

/**
 * The hide list as people read it, for Settings → Names and hiding → Hidden now. An entity reads as its name and room,
 * a name-only person as their name on the People list, a room as "A whole room", a pattern as "Everything matching" with the pattern as written, and an entry that matches
 * nothing in Home Assistant now as "Something removed from Home Assistant". No entity id shows (D22), except inside a
 * pattern. Names and the room lookup come in as arguments so the list stays pure, except that sentence case keeps the names in `config.people`. Sorted by label.
 */
export function hiddenRows(h: Hass, hide: string[], names: Record<string, string>, areaOf: (id: string) => string | undefined): HiddenRow[] {
  const keep = keepWords(h);
  const roomName = (a: string) => (names[a] ?? sentence(h.areas?.[a]?.name ?? a, keep)).replace(/\s+general$/i, '');
  const rows = hide.map((key): HiddenRow => {
    if (key.includes('*')) return { key, label: 'Everything matching', sub: key, kind: 'pattern' };
    if (key.startsWith('name:')) {
      const listed = config.people?.find((p) => !p.entity && personKey({ name: p.name ?? '' }) === key)?.name;
      return { key, label: listed ?? 'Someone not on the People list', sub: 'A person', kind: 'entity' };
    }
    const e = h.states[key];
    if (e) {
      const a = areaOf(key);
      const label = names[key] ?? sentence(String(e.attributes.friendly_name ?? key.slice(key.indexOf('.') + 1).replace(/_/g, ' ')), keep);
      return { key, label, sub: key.startsWith('person.') ? 'A person' : a ? roomName(a) : 'No room', kind: 'entity' };
    }
    if (h.areas?.[key]) return { key, label: roomName(key), sub: 'A whole room', kind: 'room' };
    return { key, label: 'Something removed from Home Assistant', sub: 'Not in Home Assistant now', kind: 'gone' };
  });
  return rows.sort((x, y) => x.label.localeCompare(y.label) || x.key.localeCompare(y.key));
}

let cache: { key: unknown[]; house: House } | undefined;

/** Cached per `hass` update: the registries and settings rarely change, states often. */
export function house(h: Hass): House {
  const key = [h.states, h.entities, h.devices, h.areas, h.floors, configVersion()];
  if (cache && cache.key.every((k, i) => k === key[i])) return cache.house;
  cache = { key, house: build(h) };
  return cache.house;
}

function build(h: Hass): House {
  const reg = h.entities ?? {};
  const areaOf = areaLookup(h);
  const keep = keepWords(h);
  const areaName = (a?: string) => (a ? config.names[a] ?? sentence(h.areas?.[a]?.name ?? a, keep) : undefined);
  /** "Ground Floor General" → "Ground Floor": catch-all areas are named after their floor. */
  const roomLabel = (a?: string) => areaName(a)?.replace(/\s+general$/i, '');
  const deviceOf = (id: string) => reg[id]?.device_id ?? undefined;
  const friendly = (id: string) => sentence(String(h.states[id]?.attributes.friendly_name ?? id.slice(id.indexOf('.') + 1).replace(/_/g, ' ')));

  /** The settings' hide list: ids, room ids and patterns. It wins over every list, also one the settings name. */
  const hiddenByConfig = (id: string): boolean => isHidden(h, id);
  /** The registry's own rules: not hidden there, not a config or diagnostic entity. */
  const registryShown = (id: string): boolean => {
    const e = reg[id];
    return !(e && (e.hidden || e.entity_category));
  };
  const visible = (id: string): boolean => registryShown(id) && !hiddenByConfig(id);

  const all = Object.keys(h.states).filter(visible);
  const byDomain = (d: string) => all.filter((id) => domain(id) === d);
  const dc = (e?: HassEntity) => e?.attributes.device_class as string | undefined;

  // Order discovered lists by where they are: floor order, then area order, then name.
  const floorIds = Object.keys(h.floors ?? {});
  const areaIds = Object.keys(h.areas ?? {});
  const rank = (id: string) => {
    const a = areaOf(id);
    const f = a ? h.areas?.[a]?.floor_id : undefined;
    const fi = f ? floorIds.indexOf(f) : -1;
    // A floor's catch-all area ("Ground Floor General") holds its main thermostat: first.
    const general = a && /\bgeneral$/i.test(h.areas?.[a]?.name ?? '') ? -1 : 0;
    return [a ? (fi < 0 ? floorIds.length : fi) : floorIds.length + 1, a ? (general || areaIds.indexOf(a)) : 0];
  };
  const sorted = (ids: string[]) => ids
    .map((id) => ({ id, r: rank(id), n: friendly(id) }))
    .sort((x, y) => x.r[0] - y.r[0] || x.r[1] - y.r[1] || x.n.localeCompare(y.n))
    .map((x) => x.id);

  /** "Den Lamp" in Den → "Lamp". */
  const inRoom = (id: string, a?: string) => {
    if (config.names[id]) return config.names[id];
    const n = friendly(id);
    const an = areaName(a);
    if (an && n.toLowerCase().startsWith(an.toLowerCase() + ' ')) {
      const rest = n.slice(an.length + 1);
      return rest.charAt(0).toUpperCase() + rest.slice(1);
    }
    return n;
  };

  /** A configured list (ids or {entity, name}) or the discovered one. Hide wins over a configured list too; the registry's hidden flag doesn't (a house that names an entity wants it). */
  const pick = (refs: Ref[] | undefined, found: () => string[], name: (id: string) => string): Item[] =>
    (refs ?? found().map((entity) => ({ entity }))).flatMap((r) => {
      const ref: ControlCfg = typeof r === 'string' ? { entity: r } : r;
      if (!ref?.entity || hiddenByConfig(ref.entity)) return [];
      return [{ entity: ref.entity, name: ref.name ?? config.names[ref.entity] ?? name(ref.entity), area: areaOf(ref.entity) }];
    });

  // ---- weather, people, calendars ----
  const weather = config.weather ?? byDomain('weather')[0] ?? 'weather.home';
  const kidUsers = new Set(config.kidSafeUsers.map((u) => u.toLowerCase()));
  // As with calendars: colours come from the full list (discovery by the registry rules only), so nobody's colour moves when
  // someone is hidden.
  const peopleAll = (config.people ?? Object.keys(h.states)
    .filter((id) => domain(id) === 'person' && registryShown(id) && !kidUsers.has(friendly(id).toLowerCase()))
    .map((entity) => ({ entity } as PersonCfg)))
    .map((p, i) => ({ ...p, color: p.color ?? PALETTE[i % PALETTE.length] }));
  const people = peopleAll.filter((p) => !hiddenByConfig(p.entity || personKey({ name: p.name ?? '' })));

  // Colours come from the full list, so a calendar keeps its colour when another is hidden. Discovery here uses the registry rules only.
  const calendarsAll = (config.calendars ?? Object.keys(h.states).filter((id) => domain(id) === 'calendar' && registryShown(id)).map((entity) => ({ entity } as CalendarCfg)))
    .map((c, i) => ({
      entity: c.entity,
      label: c.label ?? config.names[c.entity] ?? friendly(c.entity),
      chore: c.chore ?? CHORE.test(c.entity + ' ' + friendly(c.entity)),
      color: c.color ?? (c.chore ?? CHORE.test(c.entity) ? '#67635B' : PALETTE[i % PALETTE.length]),
    }));
  const calendars = calendarsAll.filter((c) => !hiddenByConfig(c.entity));

  // ---- controls ----
  const scenes = pick(config.scenes, () => sorted(byDomain('scene')), (id) => friendly(id).replace(/\s+-\s+/g, ' '));

  const lightIds = sorted(byDomain('light'));
  const lights = pick(config.lights, () => lightIds.filter((id) => areaOf(id) && !isOff(h.states[id])), (id) => friendly(id));

  // Thermostats are named after their room when the room has only one.
  const climateIds = sorted(byDomain('climate'));
  const perArea = (ids: string[]) => {
    const n: Record<string, number> = {};
    for (const id of ids) { const a = areaOf(id); if (a) n[a] = (n[a] ?? 0) + 1; }
    return n;
  };
  const climateCount = perArea(climateIds);
  const byRoom = (id: string, strip: RegExp) => {
    const a = areaOf(id);
    return a && climateCount[a] === 1 && domain(id) === 'climate' ? roomLabel(a)! : friendly(id).replace(strip, '');
  };
  const climate = pick(config.climate, () => climateIds, (id) => byRoom(id, /\s+(thermostat|heater)$/i));

  const leakIds = sorted(byDomain('binary_sensor').filter((id) => dc(h.states[id]) === 'moisture'));
  const leakCount = perArea(leakIds);
  const leaks = pick(config.leaks, () => leakIds, (id) => {
    const a = areaOf(id);
    return a && leakCount[a] === 1 ? roomLabel(a)! : friendly(id).replace(/\s+(leak|water)(\s+sensor)?$/i, '');
  });

  const sameDevice = (id: string, test: (other: string) => boolean) => {
    const d = deviceOf(id);
    return d ? Object.keys(h.states).find((o) => o !== id && deviceOf(o) === d && test(o)) : undefined;
  };
  const cameras: CameraItem[] = pick(config.cameras, () => sorted(byDomain('camera')), (id) => friendly(id).replace(/\s+camera$/i, ''))
    .map((c) => ({
      ...c,
      motion: sameDevice(c.entity, (o) => domain(o) === 'binary_sensor' && ['motion', 'occupancy'].includes(dc(h.states[o]) ?? ''))
        ?? (h.states[c.entity.replace('camera.', 'binary_sensor.') + '_motion'] ? c.entity.replace('camera.', 'binary_sensor.') + '_motion' : undefined),
    }));

  const media = pick(config.media, () => sorted(byDomain('media_player')), (id) => friendly(id));

  // ---- front door ----
  let door: Door | undefined;
  const fd = config.frontDoor;
  const lockId = fd?.lock ?? byDomain('lock').sort((a, b) => Number(/front/i.test(b)) - Number(/front/i.test(a)))[0];
  // A hidden lock takes its card and alerts away; a named one never falls back to another lock.
  if (lockId && !hiddenByConfig(lockId)) {
    const bs = (o: string) => domain(o) === 'binary_sensor';
    door = {
      lock: lockId,
      name: config.names[lockId] ?? friendly(lockId).replace(/\s+(smart\s+)?lock$/i, ''),
      contact: fd ? fd.contact : sameDevice(lockId, (o) => bs(o) && ['door', 'opening'].includes(dc(h.states[o]) ?? '')),
      jammed: fd ? fd.jammed : sameDevice(lockId, (o) => bs(o) && /jam/i.test(o)),
      battery: fd?.battery ?? sameDevice(lockId, (o) => domain(o) === 'sensor' && dc(h.states[o]) === 'battery'),
    };
  }

  // ---- rooms ----
  const hasRooms = !!h.areas && !!h.entities && Object.keys(h.areas).length > 0;
  const rooms = new Map<string, Room>();
  const room = (a: string): Room => {
    let r = rooms.get(a);
    if (!r) { r = { area: a, name: roomLabel(a) ?? a, toggles: [], media: [], leaks: [], appliances: [] }; rooms.set(a, r); }
    return r;
  };
  const leakDevices = new Set(Object.keys(h.states).filter((id) => dc(h.states[id]) === 'moisture').map(deviceOf).filter(Boolean));
  // Appliances keep their own switches, sensors and buttons: they show as one tile.
  const appliances = hasRooms ? findAppliances(h, (n) => sentence(n, keep)).filter((x) => !config.hide.some((p) => hiddenBy(p, x.id, x.area))) : [];
  const applianceDevices = new Set(appliances.map((x) => x.id));
  if (hasRooms) {
    for (const id of sorted(all)) {
      const a = areaOf(id);
      if (!a) continue;
      const dv = deviceOf(id);
      if (dv && applianceDevices.has(dv)) continue;
      const d = domain(id);
      const e = h.states[id];
      if (TOGGLE.has(d)) room(a).toggles.push({ entity: id, name: inRoom(id, a), area: a });
      else if (d === 'climate') room(a).climate ??= id;
      else if (d === 'media_player') room(a).media.push({ entity: id, name: inRoom(id, a), area: a });
      else if (d === 'sensor' && dc(e) === 'temperature' && !isOff(e) && !leakDevices.has(deviceOf(id))) room(a).temperature ??= id;
      else if (d === 'sensor' && dc(e) === 'humidity' && !isOff(e)) room(a).humidity ??= id;
      else if (d === 'sensor' && dc(e) === 'pm25' && !isOff(e)) room(a).pm25 ??= id;
      else if (d === 'sensor' && /^volatile_organic_compounds(_parts)?$/.test(dc(e) ?? '') && !isOff(e)) room(a).voc ??= id;
      else if (d === 'binary_sensor' && dc(e) === 'moisture') room(a).leaks.push({ entity: id, name: inRoom(id, a), area: a });
    }
  }
  const OTHER = '_appliances';
  for (const x of appliances) room(x.area && h.areas?.[x.area] ? x.area : OTHER).appliances.push(x);
  if (rooms.has(OTHER)) rooms.get(OTHER)!.name = 'Appliances';
  const useful = (r: Room) => r.toggles.length || r.climate || r.temperature || r.media.length || r.leaks.length || r.pm25 || r.voc || r.appliances.length;
  const floors: Floor[] = [];
  const placed = new Set<string>();
  for (const [fid, f] of Object.entries(h.floors ?? {})) {
    const list = areaIds.filter((a) => h.areas![a].floor_id === fid && rooms.has(a))
      .sort((x, y) => Number(/\bgeneral$/i.test(h.areas![y].name)) - Number(/\bgeneral$/i.test(h.areas![x].name)))
      .map((a) => rooms.get(a)!).filter(useful);
    list.forEach((r) => placed.add(r.area));
    if (list.length) floors.push({ id: fid, name: config.names[fid] ?? sentence(f.name, keep), rooms: list, level: f.level, icon: f.icon });
  }
  const loose = [...rooms.values()].filter((r) => !placed.has(r.area) && useful(r))
    .sort((x, y) => Number(x.area === OTHER) - Number(y.area === OTHER)); // appliances with no room go last
  if (loose.length) floors.push({ id: '_other', name: floors.length ? 'Other rooms' : 'Rooms', rooms: loose });

  return { weather, people, peopleAll, calendars, calendarsAll, scenes, lights, climate, leaks, cameras, media, door, floors, appliances, hasRooms };
}

/** The room an entity is in, as the dashboard names it ("Study"). */
export function roomOf(h: Hass, id: string): string | undefined {
  const e = h.entities?.[id];
  const a = e?.area_id ?? (e?.device_id ? h.devices?.[e.device_id]?.area_id : undefined);
  if (!a) return undefined;
  return (config.names[a] ?? sentence(h.areas?.[a]?.name ?? a)).replace(/\s+general$/i, '');
}

const isOff = (e?: HassEntity) => !e || e.state === 'unavailable' || e.state === 'unknown';
