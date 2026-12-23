// House settings. Everything is optional: devices are discovered from Home
// Assistant's own registries (areas, floors, devices), and these settings only
// override what discovery can't know. They reach the panel from Home Assistant
// (panel_custom `config:`), so dash.js itself carries no details of any house.

export interface PersonCfg { entity?: string; name?: string; color?: string }
export interface CalendarCfg { entity: string; color?: string; label?: string; chore?: boolean }
export interface ControlCfg { entity: string; name?: string }
export type { ApplianceCfg } from './appliances.ts';
/** A list entry: an entity id, or an id with a display name. */
export type Ref = string | ControlCfg;

const make = () => ({
  /** Who's home. Unset: every person.* except kid-safe users. Kids can be listed by name, without an entity. */
  people: undefined as PersonCfg[] | undefined,
  /** HA user names that get the kid-safe profile (the wall tablet). */
  kidSafeUsers: [] as string[],
  /** Adult mode (a grown-up's hold, or an adult's PIN) ends after this many seconds without a touch. */
  grownUpSeconds: 120,
  /** Who can unlock the kid-safe tablet with a PIN. Unset: every person.* linked to an HA user, except kid-safe users. */
  adults: undefined as string[] | undefined,
  /** Whose PIN lets them change settings on the kid-safe tablet (saved for that login). Unset: everyone in `adults`. YAML only. */
  settingsAdults: undefined as string[] | undefined,
  /** Person keys (person.x, or name:kai for someone listed by name) of the older kids who sign in with their own PIN. Set in Settings → People. */
  pinKids: [] as string[],
  /** Stored by the dash, not set by hand: PIN kids removed from the People list, so no screen's default grown-ups hold them. */
  removedKids: [] as string[],
  /** Art mode: full-screen public-domain art after idle time, outside night hours (src/settings.ts ArtCfg). */
  art: undefined as import('./settings.ts').ArtCfg | undefined,
  /** TV & Movies: what kids may add and find (src/settings.ts KidsCfg). */
  kids: { limit: 2, find: true, unrated: false } as import('./settings.ts').KidsCfg,
  /** TV & Movies: HD/4K profiles and library folders (house settings, admins). */
  arr: undefined as import('./settings.ts').ArrCfg | undefined,
  /** House chores: the area that shows whole-house chores ('none': a Whole house card). Unset: an area named General, Everywhere or Whole house, else a card. */
  choresHouseArea: undefined as string | undefined,
  /** Unset: the first weather.* entity. */
  weather: undefined as string | undefined,
  /** Unset: every calendar.* (garbage/recycling calendars become chore reminders). */
  calendars: undefined as CalendarCfg[] | undefined,
  /** Lists below, when set, pick and order what's shown. Unset: discovered. */
  scenes: undefined as Ref[] | undefined,
  /** The Lights card on Now. Unset: lights that are in a room. Every light and switch is in Rooms either way. */
  lights: undefined as Ref[] | undefined,
  climate: undefined as Ref[] | undefined,
  leaks: undefined as Ref[] | undefined,
  cameras: undefined as Ref[] | undefined,
  media: undefined as Ref[] | undefined,
  /** Unset: the first lock.*, with the door sensor and jam sensor of the same device. */
  frontDoor: undefined as { lock: string; contact?: string; jammed?: string; battery?: string } | undefined,
  /** Display names by entity id (or area id), wherever the entity appears. */
  names: {} as Record<string, string>,
  /** Entity ids, area ids or patterns like "media_player.*_group" to leave out everywhere. */
  hide: [] as string[],
  /** Worked out by effective() (settings.ts), not a setting: the hide list as the house has it, without the tablet's own, so only the house decides who is hidden. Unset only when applyConfig runs without effective(); then `hide` counts. */
  hidePeople: undefined as string[] | undefined,
  /** Wall tablet at night: dim to a clock after this much idle time (kid-safe users only). */
  night: { fromHour: 21, toHour: 6, idleMinutes: 3 },
  /** Signed updates (deploy/updater.json): the sensor holding the newest signed release tag. */
  updateSensor: 'sensor.family_dash_latest',
  /** Battery sensors under this % raise an info item. */
  lowBattery: 40,
  /** Unset: discovered. Add or rename appliances by device (or any of its entities): `{ device, kind, name }`. */
  appliances: undefined as import('./appliances.ts').ApplianceCfg[] | undefined,
  /** A fridge or freezer door open this long raises an alert. */
  fridgeDoorMinutes: 2,
  /** An oven or cooktop on this long raises an alert (also when everyone is away). */
  cooktopAlertMinutes: 120,
});

export const config = make();
export type DashConfig = ReturnType<typeof make>;

let version = 0;
/** Bumps whenever settings change, so cached discovery is rebuilt. */
export const configVersion = () => version;

/**
 * House settings from Home Assistant: panel_custom's `config:` block reaches the
 * panel as `panel.config`, served only to logged-in users. Top-level keys
 * replace the defaults above.
 */
export function applyConfig(over: Partial<DashConfig> | undefined): void {
  Object.assign(config, make());
  version++;
  if (!over || typeof over !== 'object') return;
  for (const [k, v] of Object.entries(over)) {
    if (k in config && v != null) (config as any)[k] = v;
  }
}
