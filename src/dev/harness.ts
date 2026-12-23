// Local development only (never in dash.js): a mock `hass` built from a
// read-only snapshot of the house (fixtures/, kept out of git, or fixtures.sample/ when it is absent).
// URL options:
//   ?tz=Etc/GMT        the house time zone (default GMT)
//   ?user=kiosk        kid-safe profile (default: an adult); ?user=kioskadmin: the kid-safe login, and an admin
//   ?now=ISO           freeze the clock (screenshots)
//   ?sun=up|down       override sun.sun
//   ?house=sample      use src/dev/house.sample.json (made-up, no people or names: they come from the fixture) instead of
//                      house.config.json or house.example.json; test:ui and npm run shots add it to every page
//   ?sample=1          two made-up calendars in place of the snapshot's: Family (sample events) and Chores (a chore chip on Now)
//   ?rain=1            sample rain amounts in every drop band; ?rainunit=in for inches
//   ?cams=webrtc|hls|mjpeg|snapshot   how camera live view connects (fake WebRTC/HLS with a test pattern)
//   ?batteries=long    three low batteries with long names
//   ?noadults=1        no person has a login; ?pinsfail=1  the PIN record can't be read
//   ?nologin=1         the last person on Now has no login (a name the PIN pad can't unlock as)
//   ?user=tablet       a user named "Wall tablet" linked to the kid-safe person (the first kidSafeUsers name)
//   ?calfeat=7         the made-up Family calendar's supported_features (1 add · 2 delete · 4 edit; default 3); Chores can add
//   ?view=rooms|climate|security|media
//   ?update=v9.9.9     a signed update is available (shown to admins); ?update=none: no update sensor at all
//   ?arr=1            TV & Movies: a made-up Sonarr and Radarr (?arr=tv or mv: one only; ?arr=401: wrong key); &arrfast=1 shortens the waits
//                     &arraddr=moved: the addresses only in the old helpers; &arraddr=old: a package from before v0.43.0
//                     ?arr=big: about 120 titles per tab (search, A–Z); more flags at the top of src/dev/arr-mock.ts
//                     &preview=slow|error|offline|real  the Preview button on a movie: a local stub that never answers (slow), reports an error, a browser
//                     that is offline, or the real youtube-nocookie.com (default: the stub, src/dev/preview-stub.html)
//   ?chores=1         House chores: a made-up integration with about 20 chores (empty: none; many: 80; offline: the socket drops after the first
//                     snapshot; 0 or no flag: the integration is missing; people: chores with an assigned person; v35: the integration
//                     from before people; v40: people, without v0.41's person/move); more at the top of src/dev/chores-mock.ts
//   ?areaicons=1      most made-up rooms have an icon (one has none), and a stand-in for Home Assistant's <ha-icon> draws it
//   ?me=1|2           the signed-in user is the first or second person with a login (without it, linked to nobody)
//   ?checkto=v9.9.9    Settings → Updates → Check now finds this version (update_entity); ?checkfail=1 fails
//   ?update_ok=1       Hold to update succeeds (else the signature check fails); &update_ha=1: and Home Assistant's files then wait for a restart
//                     ?update_ok=lost: the connection drops during the install
//   ?hafiles=old|restart|other   the marker sensor: missing (an updater from before v0.34.0); installed files waiting for a restart;
//                     files that don't match and that a restart wouldn't change. Without it: the marker this build expects.
//   &checkcfg=fail|fail2|lost   the configuration check says no until the update is undone; always; or the connection drops during it
//   &restartha=refuse|same|lost|never|drop   Home Assistant refuses the restart; restarts and loads the same files; drops the connection
//                     before it answers; goes down and stays down; or the connection drops, nothing restarts and the call returns as if it
//                     had worked, as Home Assistant's frontend does. &undo=fail: the updater can't undo.
//                     window.dash.socket(false|true) drops the connection; window.dash.haRestart() restarts from elsewhere.
//   ?addparts=1        a house with neither TV & Movies nor House chores, in the README's named-package layout (I-078); ?addparts=folder or
//                     =other: the other layouts of configuration.yaml. Without it, `status` answers as v0.41.0's updater does (no `parts`
//                     line). What was added is kept like Home Assistant's files; after a restart TV & Movies loads (as ?arr=nourl) when the line
//                     and keys are there, and `manifest/get` finds House chores. &partsyaml=1: the line and keys are there;
//                     window.dash.partsYaml(line, keys) sets them later. &partsfail=<exit code>|lost|refuse: the add fails with that code,
//                     the connection drops (the updater goes on), or Home Assistant refuses the call. &partsstatus=fail: `status` fails;
//                     window.dash.partsStatus(true|false) changes that later.
//   ?config=0          no house settings at all: everything discovered
//   ?rooms=0           no registries on hass (older Home Assistant): no Rooms view
//   ?playing=1         sample media playing on two players: the first TV and the first speaker that is not a group
//   ?art=1             art mode on (house settings) with a fake provider (coloured panels); ?art=fail: the provider is offline; ?art=real: the real providers (&artsrc=auto|cma|aic|met)
//   ?people=4          that many invented people (no logins), instead of the house's list; &names=long gives them long names
//   ?intl=1            people named Zoë, Łukasz, Дарья, Søren (font fallback)
//   ?sysdata=0         Home Assistant without system data (older versions): settings are read-only, YAML applies
//   ?tv=on|unavailable|offon   the first TV (device_class tv, "Sample TV"): on with no app; unavailable; off but able to turn on
//   ?sidebar=hidden    the user hides HA's sidebar (the wall tablet): shows the Exit hold
//   ?air=1             sample air-quality readings in two rooms (the first area that has a light)
//   ?busy=1            five extra sample lights in that area (its room card shows "+N more")
//   ?hidecal=1         the house settings hide the made-up Family calendar (with ?sample=1), and they arrive 0.4 s after the first events load, as on a tablet
//   ?scenes=N&lights=N Now keeps the first N scenes and N lights of the made-up house (up to 5 and 9), to fit its right column at odd counts
//   ?served=v9.9.9     the server has a newer dash.js installed (the screen reloads when idle)
//   ?adult=1           start in adult mode as the first adult (2 = second); window.dash.adult(i) does it later
//   ?setadults=0       settingsAdults names nobody (adult mode, but read-only Settings)
//   ?pins=1            the first adult already has a PIN (the test PIN below); user data persists per tab
//   ?kids=1            kid PINs: the first two adults, then Kai and Noor by name only; both are PIN kids. Kai's limit is PG-13 and PIN 1470,
//                      Noor's G and no PIN. Saved as house settings, once per browser context, so the real path runs
//                      (&intl=1 renames those four; the third is Cyrillic, so it has no person key)
//   ?kids=setup        the same people, no PIN kid yet; ?kids=login  the second adult (who has a login) is a PIN kid with PIN 1470
//   &kid=1             start signed in as the first PIN kid; window.dash.kid(i) does it later
//   ?hidefam=1         the settings name two people with logins (both in `adults`, the second with the test PIN) and an unlocked front
//                      door; the stored house settings hide the second person and the lock (once per browser context)
//   ?addperson=1       the People list has only the first of them, so the second (with a login) and a made-up person.kai_example
//                      (without one) can be added; ?addperson=yaml: the same, and YAML `adults` names the first only; ?addperson=away: it names the first two
//   &haskai=1          Home Assistant also has a made-up person.kai_example, "Kai Example" (&haskai=login: with a login), for Link
//   ?ownlists=1        the kid-safe tablet's login has its own People list (the first person only) and hide list (one light), once per tab
//   ?adultms=2000      adult mode ends after this much idle (instead of grownUpSeconds)
//   ?appliances=1      synthetic appliances: dishwasher running, washer done, dryer idle, fridge door open, oven on
//   ?climates=N        N made-up thermostats beside the house's own (up to 12), heating and idle in turn
//   ?cut=disconnected|offline   half a second after the page opens, Home Assistant drops or the browser says it is offline (it has data to show by then);
//                      window.dash.socket(false|true) does the first later
import '../panel';
import type { Hass, HassEntity } from '../types';
import { dayKey, zonedMidnight } from '../time';
import { adults, mediaKind } from '../model';
import { FILES_SENSOR } from '../updater';
import { pinKids } from '../kids';
import { applyConfig } from '../config';
import { hashPin, PIN_KEY } from '../pin';
import { SETTINGS_KEY } from '../settings';
import { arrMock } from './arr-mock';
import { choresMock } from './chores-mock';
import { mdiBed, mdiDesk, mdiDoor, mdiShower, mdiSofa, mdiStove } from '@mdi/js';

/** The harness's test PINs (the adult's, a kid's). Only here and in scripts/ui/ and scripts/shots.mjs; never logged. */
const TEST_PIN = '2580';
const KID_PIN = '1470';
/** Set once ?kids has written its house settings, so a reload keeps what was saved since. */
const KIDS_SEEDED = 'mock-kids-seeded';
/** The same for ?hidefam. */
const HIDEFAM_SEEDED = 'mock-hidefam-seeded';
/** Frontend user data, as HA keeps it per user: here, per browser tab (so it survives a reload). */
const USER_DATA = 'mock-user-data';
const userData = (): Record<string, unknown> => { try { return JSON.parse(sessionStorage.getItem(USER_DATA) ?? '{}'); } catch { return {}; } };
/** Frontend system data (every user reads, admins write): per browser context, so two pages see each other's saves. */
const SYS_DATA = 'mock-system-data';
const sysData = (): Record<string, unknown> => { try { return JSON.parse(localStorage.getItem(SYS_DATA) ?? '{}'); } catch { return {}; } };
const sysSubs = new Set<() => void>();
/** What the pretend Home Assistant loaded at its last start and what is on its disk, per browser context, so a reload and a second screen see it. */
const HA_FILES = 'mock-ha-files';
/** A marker from an earlier release. */
const OLD_MARKER = '0000000000aa';
interface HaFiles { loaded: string; disk: string; undone?: boolean; /** The release the updater put in place: it is no longer offered. */ installed?: string; parts?: Parts }
/** ?addparts: which parts' files an add put in place, which the last restart loaded, and whether configuration.yaml and secrets.yaml are ready. */
interface Parts { added: { arr: boolean; chores: boolean }; started: { arr: boolean; chores: boolean }; line: boolean; keys: boolean }
const haFiles = (): HaFiles => {
  const saved = localStorage.getItem(HA_FILES);
  if (saved) return JSON.parse(saved) as HaFiles;
  const how = new URLSearchParams(location.search).get('hafiles');
  return how === 'restart' ? { loaded: OLD_MARKER, disk: __DASH_HA_FILES__ } : how === 'other' ? { loaded: OLD_MARKER, disk: OLD_MARKER } : { loaded: __DASH_HA_FILES__, disk: __DASH_HA_FILES__ };
};
const saveHa = (h: HaFiles) => localStorage.setItem(HA_FILES, JSON.stringify(h));
const userSubs = new Set<() => void>();
window.addEventListener('storage', (e) => { if (e.key === SYS_DATA) sysSubs.forEach((f) => f()); });
const q = new URLSearchParams(location.search);
const partsNow = (): Parts => haFiles().parts
  ?? { added: { arr: false, chores: false }, started: { arr: false, chores: false }, line: q.get('partsyaml') === '1', keys: q.get('partsyaml') === '1' };
const saveParts = (patch: Partial<Parts>) => saveHa({ ...haFiles(), parts: { ...partsNow(), ...patch } });
/** The folder layout loads any file in the folder, so it needs no line. */
const lineThere = () => q.get('addparts') === 'folder' || partsNow().line;
const partsLine = () => {
  const p = partsNow(), yes = (b: boolean) => (b ? 'yes' : 'no');
  return `parts arr ${yes(p.added.arr)} chores ${yes(p.added.chores)} line ${q.get('addparts') === 'other' ? 'other' : yes(lineThere())} keys ${yes(p.keys)}\n`;
};
// ?house=sample: the made-up house, so the checks run on any snapshot. Otherwise your own settings if present
// (house.config.json is never committed; the dev server gives it only with the house snapshot, see vite.config.ts), else the example.
const settings = import.meta.glob(['../../house.example.json', './house.sample.json'], { eager: true, import: 'default' });

// ---------- cameras: fake WebRTC and HLS with a canvas test pattern; counters for the checks ----------
const cams = q.get('cams');
const cam = { subs: 0, open: 0, closed: 0, sent: [] as string[], remote: 0, early: 0 };
(window as any).__cam = cam;
function pattern(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 360;
  const g = c.getContext('2d')!;
  let n = 0;
  const draw = () => {
    n++;
    ['#d33', '#3a3', '#36d', '#dd3', '#3dd', '#d3d', '#eee', '#222'].forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 80, 0, 80, 360); });
    g.fillStyle = '#000'; g.fillRect(0, 300, 640, 60);
    g.fillStyle = '#fff'; g.font = '28px sans-serif'; g.fillText(`TEST PATTERN · ${cams} · ${n}`, 20, 342);
    setTimeout(draw, 100);
  };
  draw();
  return c;
}
if (cams === 'webrtc') {
  (window as any).RTCPeerConnection = class FakePC {
    ontrack?: (e: { track: MediaStreamTrack }) => void;
    onicecandidate?: (e: unknown) => void;
    iceConnectionState = 'new';
    constructor() { cam.open++; }
    createDataChannel() {}
    addTransceiver() {}
    addEventListener() {}
    async createOffer() { return { type: 'offer', sdp: 'v=0\r\nfake-offer\r\n' }; }
    async setLocalDescription() {
      const candidate = 'candidate:1 1 udp 2122260223 192.0.2.1 9 typ host';
      setTimeout(() => this.onicecandidate?.({ candidate: { candidate, toJSON: () => ({ candidate, sdpMid: '0', sdpMLineIndex: 0 }) } }), 5); // before the session
    }
    async setRemoteDescription() { this.ontrack?.({ track: pattern().captureStream(10).getVideoTracks()[0] }); }
    async addIceCandidate() { cam.remote++; }
    close() { cam.open--; cam.closed++; }
  };
}
if (cams === 'hls') {
  const orig = HTMLMediaElement.prototype.canPlayType;
  HTMLMediaElement.prototype.canPlayType = function (t: string) { return /mpegurl/i.test(t) ? 'maybe' : orig.call(this, t); };
}
let hlsClip: Promise<string> | null = null;
/** A short recorded clip stands in for the HLS playlist (the browser "plays HLS natively"). */
function clip(): Promise<string> {
  return (hlsClip ??= new Promise((ok) => {
    const rec = new MediaRecorder(pattern().captureStream(10), { mimeType: 'video/webm' });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = () => ok(URL.createObjectURL(new Blob(parts, { type: 'video/webm' })));
    rec.start();
    setTimeout(() => rec.stop(), 1500);
  }));
}
if (q.get('hidecal') === '1') {
  const data = sysData();
  localStorage.setItem(SYS_DATA, JSON.stringify({ ...data, 'family-dash-settings': { ...(data['family-dash-settings'] as object | undefined), hide: ['calendar.family_example'] } }));
}
// ?hidelist=1: the house settings name two calendars, two scenes and two lights, and hide one of each, plus a room, a pattern and an entity
// that is gone (the made-up ids are listed in HIDELIST below). Implies the sample calendars, as ?sample=1 does.
const HIDELIST = {
  hide: ['calendar.family_example', 'scene.hl_evening_example', 'light.hl_porch_example', 'hl_garage', 'fan.hl_*_example', 'light.gone_example'],
  scenes: ['scene.hl_evening_example', 'scene.hl_morning_example'],
  lights: ['light.hl_porch_example', 'light.hl_den_example'],
};
if (q.get('hidelist') === '1') {
  const data = sysData();
  localStorage.setItem(SYS_DATA, JSON.stringify({ ...data, 'family-dash-settings': { ...(data['family-dash-settings'] as object | undefined), hide: HIDELIST.hide } }));
}
if (q.get('now')) (window as any).__DASH_NOW__ = q.get('now');
// The real loader.js sets this; ?oldloader=1 acts like an install from before v0.10.0.
if (!q.get('oldloader')) (window as any).__FD_LOADER__ = 2;
if (q.get('art')) {
  if (!localStorage.getItem(SYS_DATA)) localStorage.setItem(SYS_DATA, JSON.stringify({ 'family-dash-settings': { art: { enabled: true, idleMinutes: 10, rate: 'daily', source: q.get('artsrc') ?? 'aic', style: 'landscape', clock: true, allScreens: false } } }));
  const hues = [12, 48, 140, 200, 260, 320];
  const svg = (i: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1686" height="1200"><rect width="100%" height="100%" fill="hsl(${hues[i % 6]} 45% 45%)"/><circle cx="843" cy="600" r="300" fill="hsl(${hues[(i + 3) % 6]} 50% 70%)"/></svg>`)}`;
  const art = { lists: 0 };
  (window as any).__ART__ = art;
  // ?art=real: the real museum providers (tests route their hosts to fixtures)
  if (q.get('art') !== 'real') (window as any).__ART_PROVIDER__ = {
    async list() { art.lists++; if (q.get('art') === 'fail') throw new Error('offline'); return ['p0', 'p1', 'p2', 'p3', 'p4', 'p5']; },
    async get(id: string) { const i = Number(id.slice(1)); return { id, url: svg(i), title: `Sample painting ${i}`, artist: 'Sample artist', credit: 'Sample museum' }; },
  };
}
if (q.get('served')) Object.assign(window, { __DASH_SERVED__: q.get('served'), __DASH_RUNNING__: 'v0.3.0', __DASH_IDLE_MS__: 1000 });
if (q.get('adultms')) (window as any).__DASH_ADULT_MS__ = Number(q.get('adultms'));
(window as any).__DASH_RELOAD__ = (v: string) => console.info('[mock] reload to', v);
const TZ = q.get('tz') ?? 'Etc/GMT';
const NOW = q.get('now') ? new Date(q.get('now')!) : new Date();

async function json<T>(path: string, fallback: T): Promise<T> {
  try { const r = await fetch(path); return r.ok ? await r.json() : fallback; } catch { return fallback; }
}

function at(hoursFromNow: number, minute = 0): Date {
  const d = new Date(NOW);
  d.setMinutes(minute, 0, 0);
  d.setTime(d.getTime() + hoursFromNow * 3_600_000);
  return d;
}

type Fc = { datetime: string; condition?: string; temperature: number; templow?: number };
/** A real forecast (weather.get_forecasts), moved in time so it starts at the frozen clock. */
async function forecast(kind: 'hourly' | 'daily'): Promise<Fc[]> {
  const r = await json<any>(`/fixtures/forecast_${kind}.json`, null);
  const list: Fc[] = r ? (Object.values(r.service_response ?? {})[0] as any)?.forecast ?? [] : [];
  if (!list.length) return [];
  const anchor = kind === 'hourly' ? at(1) : at(0);
  const shift = Math.round((anchor.getTime() - Date.parse(list[0].datetime)) / (kind === 'hourly' ? 3_600_000 : 86_400_000))
    * (kind === 'hourly' ? 3_600_000 : 86_400_000);
  return list.map((f) => ({ ...f, datetime: new Date(Date.parse(f.datetime) + shift).toISOString() }));
}

interface RegFixture {
  floors: Array<{ floor_id: string; name: string; areas: string[] }>;
  areas: Array<{ area_id: string; name: string }>;
  entities: Record<string, [string | null, string | null]>;
  devices: Record<string, { name: string; area_id: string | null }>;
}
// The template API can't read entity categories, so the harness guesses: a "_disable_" switch or a "_led" light is a
// config entity the frontend would mark (and the panel would skip). A generic rule, so it names no device of the house.
const CATEGORY = /_disable_|_led$/;

// ?areaicons=1: the made-up house's rooms get the icons a family would pick in Home Assistant ("attic" keeps none).
const AREA_ICONS: Record<string, [string, string]> = {
  lounge: ['mdi:sofa', mdiSofa], kitchen: ['mdi:stove', mdiStove], hallway: ['mdi:door', mdiDoor],
  study: ['mdi:desk', mdiDesk], bedroom: ['mdi:bed', mdiBed], bathroom: ['mdi:shower', mdiShower],
};
/** A stand-in for Home Assistant's <ha-icon>, which the harness doesn't have: it draws the icons AREA_ICONS names. */
function fakeHaIcon() {
  customElements.define('ha-icon', class extends HTMLElement {
    static observedAttributes = ['icon'];
    attributeChangedCallback() {
      const path = Object.values(AREA_ICONS).find(([name]) => name === this.getAttribute('icon'))?.[1] ?? '';
      this.style.display = 'inline-block';
      this.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" style="display:block;fill:currentColor;width:var(--mdc-icon-size);height:var(--mdc-icon-size)"><path d="${path}"></path></svg>`;
    }
  });
}

/** The registries the frontend keeps on `hass`, shaped as it does. */
function registries(r: RegFixture | null): Partial<Hass> {
  if (!r) return {};
  const floorOf: Record<string, string> = {};
  for (const f of r.floors) for (const a of f.areas) floorOf[a] = f.floor_id;
  return {
    floors: Object.fromEntries(r.floors.map((f, i) => [f.floor_id, { floor_id: f.floor_id, name: f.name, level: i }])),
    areas: Object.fromEntries(r.areas.map((a) => [a.area_id, { area_id: a.area_id, name: a.name, floor_id: floorOf[a.area_id] ?? null }])),
    devices: Object.fromEntries(Object.entries(r.devices).map(([id, d]) => [id, { id, name: d.name, area_id: d.area_id }])),
    entities: Object.fromEntries(Object.entries(r.entities).map(([id, [area, device]]) => [id, {
      entity_id: id, area_id: area, device_id: device, entity_category: CATEGORY.test(id) ? 'config' : null,
    }])),
  };
}

function sampleFamilyEvents() {
  const tz = TZ;
  const local = (dayOff: number, h: number, m: number) =>
    new Date(zonedMidnight(dayKey(new Date(NOW.getTime() + dayOff * 86_400_000), tz), tz).getTime() + (h * 60 + m) * 60_000).toISOString();
  const ev = (d: number, h: number, m: number, mins: number, summary: string, location?: string) =>
    ({ summary, location, uid: `sample-${d}-${h}-${m}`, start: { dateTime: local(d, h, m) }, end: { dateTime: new Date(Date.parse(local(d, h, m)) + mins * 60_000).toISOString() } });
  return [
    ev(0, 8, 15, 30, 'School drop-off', 'Sample event'),
    { ...ev(0, 15, 30, 60, 'Swim lessons', 'Sample event'), description: 'Bring goggles and a towel.', uid: 'sample-swim' },
    ev(0, 17, 30, 45, 'Piano practice', 'Sample event'),
    ev(0, 19, 0, 30, 'Bath and stories', 'Sample event'),
    ev(1, 9, 30, 60, 'Dentist check-up', 'Sample event'),
    ev(2, 10, 0, 120, 'Birthday party', 'Sample event'),
  ];
}

/** Two made-up chore events on the Chores calendar; the first is the multi-item text tidySummary shortens. */
function sampleChoreEvents() {
  const day = (off: number) => dayKey(new Date(NOW.getTime() + off * 86_400_000), TZ);
  const next = (off: number) => dayKey(new Date(NOW.getTime() + (off + 1) * 86_400_000), TZ);
  const ev = (off: number, summary: string) => ({ summary, uid: `chore-${off}`, start: { date: day(off) }, end: { date: next(off) } });
  return [ev(0, 'Compost cart, trash cart, and recycling'), ev(7, 'Yard waste')];
}

async function boot() {
  const house: unknown = q.get('house') === 'sample' ? settings['./house.sample.json']
    : await json('/fixtures/house.config.json', settings['../../house.example.json']);
  /** The kid-safe tablet's own name: the first kidSafeUsers entry (so no house-specific id is written here). */
  const KID_NAME = String((house as { kidSafeUsers?: string[] } | undefined)?.kidSafeUsers?.[0] ?? 'Kiosk').toLowerCase();
  const list = await json<HassEntity[]>('/fixtures/states.json', []);
  const states: Record<string, HassEntity> = Object.fromEntries(list.map((e) => [e.entity_id, e]));
  if (q.get('update') === 'none') delete states['sensor.family_dash_latest']; // a house without the signed-update sensor, whatever the snapshot has
  else if (q.get('update')) states['sensor.family_dash_latest'] = { entity_id: 'sensor.family_dash_latest', state: q.get('update')!, attributes: {}, last_changed: '', last_updated: '' };
  else if (q.get('addparts')) states['sensor.family_dash_latest'] ??= { entity_id: 'sensor.family_dash_latest', state: 'v0.0.1', attributes: {}, last_changed: '', last_updated: '' }; // adding needs the signed updater
  delete states[FILES_SENSOR]; // a snapshot of a house that has it must not decide what this build is compared with
  if (states['sensor.family_dash_latest'] && q.get('hafiles') !== 'old') states[FILES_SENSOR] = { entity_id: FILES_SENSOR, state: haFiles().loaded, attributes: {}, last_changed: '', last_updated: '' };
  // What an install put in place runs now: the pretend build can't change, so that release is no longer offered.
  if (states['sensor.family_dash_latest'] && states['sensor.family_dash_latest'].state === haFiles().installed) states['sensor.family_dash_latest'] = { ...states['sensor.family_dash_latest'], state: 'v0.0.1' };
  if (q.get('sun')) states['sun.sun'] = { ...states['sun.sun'], state: q.get('sun') === 'up' ? 'above_horizon' : 'below_horizon' };
  const sample = q.get('sample') === '1' || q.get('hidelist') === '1';
  // Made-up calendars. The entity id of Chores says "trash" because discover.ts marks chore calendars by that kind of word.
  const FAMILY = 'calendar.family_example', CHORES = 'calendar.chores_trash_example';
  if (sample) {
    // Only the made-up calendars, so a check never meets the snapshot's own (and a name like "Family" is not there twice)
    for (const id of Object.keys(states)) if (id.startsWith('calendar.')) delete states[id];
    const mk = (id: string, name: string, supported_features: number) => {
      states[id] = { entity_id: id, state: 'off', attributes: { friendly_name: name, supported_features }, last_changed: '', last_updated: '' };
    };
    mk(FAMILY, 'Family', q.get('calfeat') ? Number(q.get('calfeat')) : 3);
    mk(CHORES, 'Chores', 1); // a second calendar that can take new events (last-calendar checks)
  }
  if (q.get('batteries') === 'long') { // three low batteries with long names: the strip chip's detail must stay inside it
    const names = ['Sample phone with a long name', 'Sample leak sensor downstairs', 'Back garden weather station sensor'];
    Object.keys(states).filter((id) => states[id].attributes.device_class === 'battery').slice(0, 3).forEach((id, i) => {
      states[id] = { ...states[id], state: String(14 + i * 9), attributes: { ...states[id].attributes, friendly_name: names[i] } };
    });
  }
  if (q.get('noadults') === '1') for (const id of Object.keys(states)) if (id.startsWith('person.')) {
    const { user_id: _u, ...attributes } = states[id].attributes;
    states[id] = { ...states[id], attributes };
  }
  const personNamed = (n: string) => Object.keys(states).find((id) => id.startsWith('person.') && String(states[id].attributes.friendly_name ?? '').toLowerCase() === n);
  if (q.get('nologin') === '1') { // the last person who is not the kid-safe tablet loses their login
    const ids = Object.keys(states).filter((id) => id.startsWith('person.') && id !== personNamed(KID_NAME));
    const last = ids[ids.length - 1];
    if (last) { const { user_id: _u, ...attributes } = states[last].attributes; states[last] = { ...states[last], attributes }; }
  }
  // ?hidefam and ?addperson work on the first two people with a login who are not the kid-safe tablet.
  const logins = Object.keys(states).filter((id) => id.startsWith('person.') && states[id].attributes.user_id && id !== personNamed(KID_NAME));
  const lockId = Object.keys(states).find((id) => id.startsWith('lock.'));
  if (q.get('hidefam') === '1' && lockId) states[lockId] = { ...states[lockId], state: 'unlocked' };
  if (q.get('addperson')) states['person.kai_example'] = { entity_id: 'person.kai_example', state: 'home', attributes: { friendly_name: 'Kai' }, last_changed: '', last_updated: '' };
  if (q.get('haskai')) states['person.kai_example'] = { entity_id: 'person.kai_example', state: 'home', attributes: { friendly_name: 'Kai Example', ...(q.get('haskai') === 'login' ? { user_id: 'u-kai-example' } : {}) }, last_changed: '', last_updated: '' };
  if (cams === 'snapshot') for (const id of Object.keys(states)) if (id.startsWith('camera.')) {
    const { access_token: _gone, ...attributes } = states[id].attributes;
    states[id] = { ...states[id], attributes };
  }
  // The players the flags below work on, picked by what they are and not by name, so any snapshot works.
  // The TV is the first media_player with device_class tv; the speaker is the first other one that mediaKind says is a speaker.
  const players = Object.keys(states).filter((id) => id.startsWith('media_player.'));
  const tvId = players.find((id) => states[id].attributes.device_class === 'tv');
  const speakerId = players.find((id) => id !== tvId && mediaKind(states[id], String(states[id].attributes.friendly_name ?? id)) === 'speaker');
  if (q.get('playing') === '1') {
    if (tvId) {
      const lr = states[tvId];
      states[tvId] = { ...lr, state: 'playing', attributes: { ...lr.attributes, friendly_name: 'Sample TV', media_title: 'Sample show', media_series_title: 'Season 2 · Episode 4', app_name: 'Sample app', volume_level: 0.32, supported_features: 24381 | 1 | 16384 } };
    }
    if (speakerId) {
      const pr = states[speakerId];
      states[speakerId] = { ...pr, state: 'paused', attributes: { ...pr.attributes, friendly_name: 'Sample speaker', media_title: 'Sample song', media_artist: 'Sample artist', app_name: 'Spotify', volume_level: 0.4 } };
    }
  }

  if (q.get('tv') && tvId) {
    const lr = states[tvId];
    const v = q.get('tv');
    const f = 24381 | (v === 'offon' ? 128 : 0); // a real TV's features (no turn_on) and the variant that has it
    states[tvId] = { ...lr, state: v === 'on' ? 'on' : v === 'unavailable' ? 'unavailable' : 'off',
      attributes: { friendly_name: 'Sample TV', device_class: 'tv', supported_features: f, ...(v === 'on' ? { volume_level: 0.2 } : {}) } };
  }

  const cal: Record<string, unknown[]> = {};
  for (const id of Object.keys(states)) if (id.startsWith('calendar.')) cal[id] = await json(`/fixtures/cal_${id.slice('calendar.'.length)}.json`, []);
  if (sample) { cal[FAMILY] = sampleFamilyEvents(); cal[CHORES] = sampleChoreEvents(); }
  let hourly = await forecast('hourly');
  let daily = await forecast('daily');
  if (q.get('rain') === '1') { // sample amounts across every drop band
    const h = [0, 0.2, 0.8, 1.5, 3, 8, 0.4, 55, 2, 0.1];
    const d = [0.3, 0, 7.1, 32.2, 44.3, 60, 12];
    hourly = hourly.map((f, i) => ({ ...f, precipitation: h[i] ?? 0 }));
    daily = daily.map((f, i) => ({ ...f, precipitation: d[i] ?? 0 }));
  }
  if (q.get('rainunit')) {
    const w = Object.keys(states).find((k) => k.startsWith('weather.'));
    if (w) states[w] = { ...states[w], attributes: { ...states[w].attributes, precipitation_unit: q.get('rainunit') } };
  }
  const reg = q.get('rooms') === '0' ? {} : registries(await json<RegFixture | null>('/fixtures/registry.json', null));

  // The first area that has a light, for the sample sensors and lights below.
  const lightArea = Object.entries(reg.entities ?? {}).find(([id, e]) => id.startsWith('light.') && e.area_id)?.[1].area_id ?? 'sample_area';
  if (q.get('air') === '1') {
    const aq = (id: string, device_class: string, state: string, unit: string) => {
      states[id] = { entity_id: id, state, attributes: { device_class, unit_of_measurement: unit, friendly_name: id }, last_changed: '', last_updated: '' };
    };
    aq('sensor.sample_area_pm25', 'pm25', '7', 'µg/m³');
    aq('sensor.sample_area_voc', 'volatile_organic_compounds_parts', '310', 'ppb');
    if (reg.entities) {
      reg.entities['sensor.sample_area_pm25'] = { entity_id: 'sensor.sample_area_pm25', area_id: lightArea };
      reg.entities['sensor.sample_area_voc'] = { entity_id: 'sensor.sample_area_voc', area_id: lightArea };
    }
  }
  if (q.get('busy') === '1' && reg.entities) {
    for (let i = 1; i <= 5; i++) {
      const id = `light.sample_area_${i}`;
      states[id] = { entity_id: id, state: i % 2 ? 'on' : 'off', attributes: { friendly_name: `Sample light ${i}`, supported_color_modes: ['brightness'], brightness: 128 }, last_changed: '', last_updated: '' };
      reg.entities[id] = { entity_id: id, area_id: lightArea };
    }
  }
  for (let i = 1; i <= Math.min(12, Number(q.get('climates')) || 0); i++) {
    const id = `climate.made_up_${i}_example`;
    states[id] = { entity_id: id, state: 'heat', attributes: { friendly_name: `Sample thermostat ${i}`, hvac_modes: ['off', 'heat', 'auto'], current_temperature: 19 + (i % 3), temperature: 20, hvac_action: i % 2 ? 'heating' : 'idle', min_temp: 5, max_temp: 30, target_temp_step: 0.5 }, last_changed: '', last_updated: '' };
  }
  if (q.get('hidelist') === '1') { // made-up scenes, lights, a fan and two rooms for the hide list (see HIDELIST)
    const mk = (id: string, name: string, state: string, area?: string) => {
      states[id] = { entity_id: id, state, attributes: { friendly_name: name }, last_changed: '', last_updated: '' };
      if (area) (reg.entities ??= {})[id] = { entity_id: id, area_id: area };
    };
    const floor = Object.keys(reg.floors ?? {})[0] ?? null;
    reg.areas = { ...reg.areas, hl_hall: { area_id: 'hl_hall', name: 'Hall', floor_id: floor }, hl_garage: { area_id: 'hl_garage', name: 'Garage', floor_id: floor } };
    mk('scene.hl_evening_example', 'Evening glow', '2026-12-10T20:00:00+00:00');
    mk('scene.hl_morning_example', 'Morning bright', '2026-12-10T20:00:00+00:00');
    mk('light.hl_porch_example', 'Porch lamp', 'on', 'hl_hall');
    mk('light.hl_den_example', 'Den lamp', 'off', 'hl_hall');
    mk('light.hl_garage_example', 'Garage light', 'off', 'hl_garage');
    mk('fan.hl_vent_example', 'Vent fan', 'off', 'hl_hall');
  }
  // The first N scenes and N lights stay; the others are gone, so Now's column holds that many (the made-up house has 5 scenes and 9 lights).
  const keep = (flag: string, ids: string[]) => {
    const n = Number(q.get(flag));
    if (q.get(flag) !== null && Number.isInteger(n) && n >= 0) for (const id of ids.slice(n)) delete states[id];
  };
  keep('scenes', Object.keys(states).filter((id) => id.startsWith('scene.')));
  keep('lights', Object.keys(states).filter((id) => id.startsWith('light.')));
  if (q.get('appliances') === '1' && reg.entities && reg.devices && reg.areas && reg.floors) {
    const floor = Object.keys(reg.floors)[0];
    reg.areas['sample_kitchen'] = { area_id: 'sample_kitchen', name: 'Sample kitchen', floor_id: floor };
    reg.areas['sample_laundry'] = { area_id: 'sample_laundry', name: 'Sample laundry', floor_id: floor };
    const ago = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
    type E = [string, string, Record<string, unknown>?, { tk?: string; changed?: string }?];
    const dev = (id: string, name: string, platform: string | undefined, area: string | null, ents: E[], manufacturer?: string) => {
      reg.devices![id] = { id, name, area_id: area, manufacturer, model: name };
      for (const [eid, state, attributes = {}, x = {}] of ents) {
        states[eid] = { entity_id: eid, state, attributes: { friendly_name: `${name} ${eid.split('.')[1].replace(/^sample_\w+?_/, '').replace(/_/g, ' ')}`, ...attributes }, last_changed: x.changed ?? ago(45), last_updated: x.changed ?? ago(45) };
        reg.entities![eid] = { entity_id: eid, device_id: id, area_id: null, platform, translation_key: x.tk ?? null };
      }
    };
    dev('sample_dw', 'Dishwasher', 'home_connect', 'sample_kitchen', [
      ['sensor.sample_dw_operation_state', 'run', {}, { tk: 'operation_state', changed: ago(50) }],
      ['sensor.sample_dw_program_finish_time', new Date(NOW.getTime() + 38 * 60_000).toISOString(), { device_class: 'timestamp' }, { tk: 'program_finish_time' }],
      ['sensor.sample_dw_program_progress', '57', { unit_of_measurement: '%' }, { tk: 'program_progress' }],
      ['select.sample_dw_selected_program', 'dishcare_dishwasher_program_eco_50', { options: ['dishcare_dishwasher_program_eco_50', 'dishcare_dishwasher_program_auto_2', 'dishcare_dishwasher_program_quick_45'] }, { tk: 'selected_program' }],
      ['binary_sensor.sample_dw_door', 'off', { device_class: 'door' }],
      ['binary_sensor.sample_dw_remote_start', 'on', {}, { tk: 'remote_start' }],
      ['button.sample_dw_start_program', 'unknown', {}, { tk: 'start_program' }],
      ['button.sample_dw_stop_program', 'unknown', {}, { tk: 'stop_program' }],
    ], 'Bosch');
    dev('sample_washer', 'Washer', 'whirlpool', 'sample_laundry', [
      ['sensor.sample_washer_machine_state', 'complete', {}, { tk: 'washer_state', changed: ago(20) }],
      ['sensor.sample_washer_time_remaining', '0', { device_class: 'duration', unit_of_measurement: 'min' }],
      ['binary_sensor.sample_washer_door', 'off', { device_class: 'door' }, { changed: ago(95) }],
    ], 'Maytag');
    dev('sample_dryer', 'Dryer', 'smartthings', 'sample_laundry', [
      ['sensor.sample_dryer_machine_state', 'stop'],
      ['sensor.sample_dryer_job_state', 'none'],
      ['binary_sensor.sample_dryer_remote_control', 'off'],
      ['button.sample_dryer_start', 'unknown'],
    ], 'Samsung');
    dev('sample_fridge', 'Fridge', 'lg_thinq', 'sample_kitchen', [
      ['binary_sensor.sample_fridge_door', 'on', { device_class: 'door' }, { changed: ago(3) }],
      ['sensor.sample_fridge_fridge_temperature', '4', { device_class: 'temperature', unit_of_measurement: '°C' }],
      ['sensor.sample_fridge_freezer_temperature', '-18', { device_class: 'temperature', unit_of_measurement: '°C' }],
    ], 'LG');
    dev('sample_oven', 'Wall oven', undefined, null, [
      ['switch.sample_oven_power', 'on', {}, { changed: ago(25) }],
      ['sensor.sample_oven_status', 'preheating', {}, { changed: ago(25) }],
      ['sensor.sample_oven_temperature', '165', { device_class: 'temperature', unit_of_measurement: '°C' }],
      ['number.sample_oven_setpoint', '180', { unit_of_measurement: '°C' }],
      ['button.sample_oven_start', 'unknown'],
      ['button.sample_oven_stop', 'unknown'],
    ]);
  }
  // HA listens for this on home-assistant-main; here it is only logged.
  window.addEventListener('hass-toggle-menu', (e) => console.info('[mock] hass-toggle-menu', JSON.stringify((e as CustomEvent).detail)));

  const el = document.createElement('family-dash-panel');
  const set = (patch: Record<string, Partial<HassEntity>>) => {
    for (const [id, p] of Object.entries(patch)) {
      const iso = new Date().toISOString();
      states[id] = { ...states[id], ...p, last_changed: iso, last_updated: iso } as HassEntity;
    }
    el.hass = { ...hass, states: { ...states } };
  };

  if (q.get('areaicons') === '1') {
    fakeHaIcon();
    for (const [id, [icon]] of Object.entries(AREA_ICONS)) if (reg.areas?.[id]) reg.areas[id] = { ...reg.areas[id], icon };
  }

  const arrMode = q.get('arr') ?? (q.get('addparts') && partsNow().started.arr ? 'nourl' : null);
  const arr = arrMode ? arrMock(arrMode, NOW) : null;
  const chores = q.get('chores') && q.get('chores') !== '0' ? choresMock(q.get('chores')!, NOW, TZ, reg.areas ?? {}, reg.floors ?? {}, () => hass.user) : null;
  // the helpers as the flags say, not as the house snapshot has them: its own could look like an older package
  if (arr) for (const id of Object.keys(states)) if (/^input_text\.family_dash_\w+_(url|address)$/.test(id)) delete states[id];
  if (arr) for (const [id, s] of Object.entries(arr.helpers)) states[id] = { entity_id: id, ...s, last_changed: '', last_updated: '' };
  // &arrtwins=0 is a package from before the _insecure twins: a snapshot of a house that has them must not show their switches
  if (arr && q.get('arrtwins') === '0') for (const id of Object.keys(states)) if (/^input_boolean\.family_dash_\w+_insecure$/.test(id)) delete states[id];
  if (arr) for (const [id, state] of Object.entries(arr.insecure)) states[id] = { entity_id: id, state, attributes: {}, last_changed: '', last_updated: '' };
  if (q.get('arrfast')) Object.assign(window, { __DASH_ARR_WAIT_MS__: 800, __DASH_ARR_ALL_MS__: 2000, __DASH_ARR_Q_MS__: 1000 });
  if (arr) { // Preview (v0.23): the stub stands in for YouTube. slow wins over arrfast, so "didn't load" shows before the stub's `load`.
    const pv = q.get('preview');
    if (pv !== 'real') window.__DASH_PREVIEW_BASE__ = `/src/dev/preview-stub.html?mode=${pv === 'slow' ? 'slow' : pv === 'error' ? 'error' : 'ok'}#`;
    if (pv === 'offline') window.__DASH_OFFLINE__ = true;
    const loadMs = pv === 'slow' ? 1 : q.get('arrfast') ? 1000 : undefined;
    if (loadMs !== undefined) window.__DASH_PREVIEW_LOAD_MS__ = loadMs;
  }
  // ---------- Home Assistant's own files: the updater, the check and the restart (I-063) ----------
  const listeners = { ready: new Set<() => void>(), disconnected: new Set<() => void>() };
  const socket = (up: boolean) => {
    hass.connected = up;
    el.hass = { ...hass, states: { ...states } };
    for (const cb of [...listeners[up ? 'ready' : 'disconnected']]) cb();
  };
  const drop = (ms: number) => { socket(false); window.setTimeout(() => socket(true), ms); };
  const haRestart = () => {
    socket(false);
    window.setTimeout(() => {
      const f = haFiles();
      if (q.get('restartha') !== 'same') saveHa({ ...f, loaded: f.disk, undone: false });
      const p = partsNow();
      if (q.get('addparts') && q.get('restartha') !== 'same') saveParts({ started: { arr: p.added.arr && lineThere() && p.keys, chores: p.added.chores } });
      if (states[FILES_SENSOR]) set({ [FILES_SENSOR]: { state: haFiles().loaded } });
      socket(true);
    }, 1500);
  };
  const ok = (stdout: string) => ({ returncode: 0, stdout, stderr: '' });
  const no = (returncode: number, stdout: string) => ({ returncode, stdout, stderr: '' });
  let statusDown = q.get('partsstatus') === 'fail';
  const partsStatus = (up: boolean) => { statusDown = !up; };
  const partsYaml = (line: boolean, keys: boolean) => saveParts({ line, keys });
  /** `add-arr`, `add-chores` (deploy/update.py), with &partsfail=<exit code>. */
  const addPart = (part: 'arr' | 'chores') => {
    const code = Number(q.get('partsfail'));
    if (code) return no(code, code === 8 ? 'Install failed: No space left on device. Nothing changed.' : 'Signature check FAILED for v0.0.1. Nothing installed.');
    const p = partsNow();
    if (p.added[part]) return no(3, 'Already installed.');
    if (part === 'arr' && q.get('addparts') !== '1' && !p.keys) return no(12, 'Add sonarr_api_key and radarr_api_key to secrets.yaml first.');
    saveParts({ added: { ...p.added, [part]: true } });
    return ok('Added.\n');
  };
  const updater = (word: string) => {
    const f = haFiles();
    if (word === 'status') {
      if (statusDown) return no(1, 'No answer.');
      return ok(`installed v0.0.1 disk ${f.disk} undo ${f.loaded !== f.disk ? 'yes' : 'no'}\n${q.get('addparts') ? partsLine() : ''}`);
    }
    if (q.get('addparts') && (word === 'add-arr' || word === 'add-chores')) return addPart(word === 'add-arr' ? 'arr' : 'chores');
    if (word === 'undo') {
      if (q.get('undo') === 'fail' || f.loaded === f.disk) return no(10, 'Nothing to take back.');
      saveHa({ loaded: __DASH_HA_FILES__, disk: __DASH_HA_FILES__, undone: true }); // the old dash.js is back, and it expects what is loaded
      return ok('Taken back.\n');
    }
    if (q.get('update_ok') !== '1') return no(6, `Signature check FAILED for ${word}. Nothing installed.`);
    if (q.get('update_ha') !== '1') { saveHa({ ...f, installed: word }); return ok('Installed'); }
    saveHa({ loaded: OLD_MARKER, disk: __DASH_HA_FILES__, installed: word }); // the new dash.js expects other files than Home Assistant has loaded
    return ok(`Installed ${word} (sha256 0123456789ab). Not running yet: open Home as an admin and hold Hold to restart.\nrestart\n`);
  };
  const meNth = Number(q.get('me'));
  const mine = meNth === 1 || meNth === 2 ? states[logins[meNth - 1] ?? ''] : undefined;
  const hass: Hass = {
    states,
    ...reg,
    ...(arr ? { services: arr.services } : {}),
    dockedSidebar: q.get('sidebar') === 'hidden' ? 'always_hidden' : 'docked',
    user: q.get('user') === 'kiosk' ? { id: 'k', name: 'Kiosk', is_admin: false }
      // a user whose name isn't on the list, linked to the kid-safe person (whose name is)
      : q.get('user') === 'tablet' ? { id: String(states[personNamed(KID_NAME) ?? '']?.attributes.user_id ?? 'k'), name: 'Wall tablet', is_admin: false }
      : q.get('user') === 'kioskadmin' ? { id: 'k', name: 'Kiosk', is_admin: true }
      : mine ? { id: String(mine.attributes.user_id), name: String(mine.attributes.friendly_name ?? 'Admin'), is_admin: true }
      : { id: 'd', name: 'Admin', is_admin: true },
    connected: true,
    config: { time_zone: TZ, unit_system: { temperature: '°C' }, state: 'RUNNING', ...(q.get('chores') ? { components: chores ? chores.components : ['light'] } : {}) },
    async callService(domain, service, data = {}) {
      const id = String(data.entity_id);
      console.info('[mock] callService', domain, service, data);
      await new Promise((r) => setTimeout(r, 250));
      if (domain === 'rest_command' && arr) return arr.call(service, data);
      if (domain === 'input_boolean' && (service === 'turn_on' || service === 'turn_off')) { set({ [id]: { state: service === 'turn_on' ? 'on' : 'off' } }); return []; }
      if (domain === 'input_text' && service === 'set_value') { set({ [id]: { state: String(data.value ?? '') } }); return []; }
      if (domain === 'calendar' && service === 'create_event') {
        const allDay = !!data.start_date;
        const iso = (v: unknown) => new Date(String(v).replace(' ', 'T') + 'Z').toISOString(); // the harness runs on GMT
        (cal[id] ??= []).push({
          summary: data.summary, location: data.location, description: data.description, uid: `added-${Date.now()}`,
          start: allDay ? { date: data.start_date } : { dateTime: iso(data.start_date_time) },
          end: allDay ? { date: data.end_date } : { dateTime: iso(data.end_date_time) },
        });
        return [];
      }
      if (domain === 'homeassistant' && service === 'update_entity') {
        if (q.get('checkfail') === '1') throw new Error('refused');
        set({ [id]: { state: q.get('checkto') ?? states[id]?.state ?? 'unknown', attributes: states[id]?.attributes ?? {} } });
        return [];
      }
      if (domain === 'shell_command') {
        // Home Assistant's frontend rejects a lost call with the whole result message, not with `{ code, message }`.
        if (q.get('update_ok') === 'lost' && data.version !== 'status') { drop(1500); throw { type: 'result', success: false, error: { code: 3, message: 'Connection lost' } }; }
        const adding = String(data.version).startsWith('add-');
        if (adding && q.get('partsfail') === 'refuse') throw { code: 'home_assistant_error', message: 'Service not found' };
        if (adding && q.get('partsfail') === 'lost') { updater(String(data.version)); drop(1500); throw new Error('Connection lost'); } // the updater goes on
        return { response: updater(String(data.version)) };
      }
      if (domain === 'homeassistant' && service === 'check_config') {
        const how = q.get('checkcfg');
        if (how === 'lost') { drop(1500); throw new Error('Connection lost'); }
        if (how === 'fail2' || (how === 'fail' && !haFiles().undone)) throw { code: 'home_assistant_error', message: 'Invalid config for the pretend house' };
        return { context: { id: 'mock' } };
      }
      if (domain === 'homeassistant' && service === 'restart') {
        const how = q.get('restartha');
        if (how === 'refuse') throw { code: 'home_assistant_error', message: 'The database is being upgraded' };
        if (how === 'never') { window.setTimeout(() => socket(false), 300); return { context: { id: 'mock' } }; }
        if (how === 'lost') { haRestart(); throw new Error('Connection lost'); }
        if (how === 'drop') { socket(false); return { context: { id: '' } }; }
        window.setTimeout(haRestart, 300);
        return { context: { id: 'mock' } };
      }
      if (service === 'turn_on' && domain === 'light' && data.brightness_pct != null) set({ [id]: { state: 'on', attributes: { ...states[id].attributes, brightness: Math.round(Number(data.brightness_pct) * 2.55) } } });
      else if (service === 'turn_on' && domain !== 'scene') set({ [id]: { state: 'on' } });
      else if (service === 'set_hvac_mode') set({ [id]: { state: String(data.hvac_mode) } });
      else if (service === 'select_source') set({ [id]: { attributes: { ...states[id].attributes, source: data.source } } });
      else if (service === 'turn_off') set({ [id]: { state: 'off' } });
      else if (domain === 'scene') set({ [id]: { state: new Date().toISOString() } });
      else if (domain === 'lock') set({ [id]: { state: service === 'lock' ? 'locked' : 'unlocked' } });
      else if (service === 'media_play_pause') set({ [id]: { state: states[id].state === 'playing' ? 'paused' : 'playing' } });
      else if (service === 'volume_set') set({ [id]: { attributes: { ...states[id].attributes, volume_level: data.volume_level } } });
      else if (service === 'set_temperature') set({ [id]: { attributes: { ...states[id].attributes, temperature: data.temperature } } });
      return [];
    },
    async callApi<T>(_m: string, path: string): Promise<T> {
      const id = path.split('?')[0].replace('calendars/', '');
      if (!(id in cal)) throw new Error('400');
      return cal[id] as T;
    },
    async callWS<T>(msg: Record<string, unknown>): Promise<T> {
      if (chores && String(msg.type).startsWith('house_chores/')) return chores.callWS(msg) as Promise<T>;
      if (arr && String(msg.type).startsWith('input_text/')) {
        console.info('[mock] callWS', JSON.stringify(msg));
        return await arr.ws(msg, !!hass.user?.is_admin, states, (id, p) => set({ [id]: p })) as T;
      }
      if (msg.type === 'manifest/get') { // Home Assistant lists custom integrations once, at start
        console.info('[mock] callWS', JSON.stringify(msg));
        if (msg.integration === 'house_chores' && q.get('addparts') && partsNow().started.chores) return { domain: 'house_chores' } as T;
        throw { code: 'not_found', message: 'Integration not found' };
      }
      if (msg.type === 'frontend/get_user_data' && q.get('pinsfail') === '1') throw new Error('unknown command');
      if (msg.type === 'frontend/get_user_data') return { value: userData()[String(msg.key)] ?? null } as T;
      if (msg.type === 'frontend/set_user_data') {
        console.info('[mock] set_user_data', String(msg.key)); // the value holds hashes only; not logged either way
        sessionStorage.setItem(USER_DATA, JSON.stringify({ ...userData(), [String(msg.key)]: msg.value }));
        userSubs.forEach((f) => f());
        return null as T;
      }
      if (String(msg.type).startsWith('frontend/') && String(msg.type).includes('system_data') && q.get('sysdata') === '0') throw new Error('unknown command');
      if (msg.type === 'frontend/get_system_data') return { value: sysData()[String(msg.key)] ?? null } as T;
      if (msg.type === 'frontend/set_system_data') {
        if (!hass.user?.is_admin) throw new Error('Unauthorized');
        console.info('[mock] set_system_data', String(msg.key));
        localStorage.setItem(SYS_DATA, JSON.stringify({ ...sysData(), [String(msg.key)]: msg.value }));
        sysSubs.forEach((f) => f());
        return null as T;
      }
      if (String(msg.type).startsWith('camera/')) {
        if (msg.type === 'camera/capabilities') {
          if (!cams) throw new Error('unknown command');
          return { frontend_stream_types: cams === 'webrtc' ? ['web_rtc'] : cams === 'hls' ? ['hls'] : [] } as T;
        }
        if (msg.type === 'camera/webrtc/get_client_config') return { configuration: { iceServers: [] } } as T;
        if (msg.type === 'camera/webrtc/candidate') { cam.sent.push(String(msg.session_id)); return null as T; }
        if (msg.type === 'camera/stream' && cams === 'hls') return { url: await clip() } as T;
        throw new Error('not supported');
      }
      console.info('[mock] callWS', JSON.stringify(msg));
      if (msg.type === 'calendar/event/delete') {
        const list = cal[String(msg.entity_id)] as Array<{ uid?: string }> | undefined;
        if (!list) throw new Error('not found');
        cal[String(msg.entity_id)] = list.filter((e) => e.uid !== msg.uid);
      }
      if (msg.type === 'calendar/event/update') {
        const list = cal[String(msg.entity_id)] as Array<Record<string, unknown>> | undefined;
        const i = list?.findIndex((e) => e.uid === msg.uid) ?? -1;
        if (!list || i < 0) throw new Error('Event not found');
        const e = msg.event as Record<string, string>;
        const at = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? { date: v } : { dateTime: new Date(v).toISOString() });
        list[i] = { ...list[i], summary: e.summary, start: at(e.dtstart), end: at(e.dtend),
          ...('location' in e ? { location: e.location } : {}), ...('description' in e ? { description: e.description } : {}) };
      }
      return null as T;
    },
    connection: {
      addEventListener(ev: 'ready' | 'disconnected', cb: () => void) { listeners[ev].add(cb); },
      removeEventListener(ev: 'ready' | 'disconnected', cb: () => void) { listeners[ev].delete(cb); },
      async subscribeMessage<T>(cb: (m: T) => void, msg: Record<string, unknown>) {
        if (chores && msg.type === 'house_chores/subscribe') return chores.subscribe(cb as (m: unknown) => void);
        if (msg.type === 'camera/webrtc/offer') {
          cam.subs++;
          let live = true;
          const say = (ms: number, m: unknown) => setTimeout(() => { if (live) cb(m as T); }, ms);
          say(60, { type: 'session', session_id: 'sess-1' });
          say(120, { type: 'answer', answer: 'v=0\r\nfake-answer\r\n' });
          say(160, { type: 'candidate', candidate: 'candidate:2 1 udp 1 192.0.2.2 9 typ host' }); // older HA: a string
          say(180, { type: 'candidate', candidate: { candidate: 'candidate:3 1 udp 1 192.0.2.3 9 typ host', sdpMLineIndex: 0 } });
          return async () => { if (live) { live = false; cam.subs--; } };
        }
        if (msg.type === 'frontend/subscribe_system_data' || msg.type === 'frontend/subscribe_user_data') {
          const sys = msg.type === 'frontend/subscribe_system_data';
          if (sys && q.get('sysdata') === '0') throw new Error('unknown command');
          const push = () => cb({ value: (sys ? sysData() : userData())[String(msg.key)] ?? null } as T);
          (sys ? sysSubs : userSubs).add(push);
          setTimeout(push, sys && msg.key === 'family-dash-settings' && q.get('hidecal') === '1' ? 400 : 10); // hidecal: the settings come after the first events
          return async () => { (sys ? sysSubs : userSubs).delete(push); };
        }
        if (msg.type === 'weather/subscribe_forecast') {
          setTimeout(() => cb({ forecast: msg.forecast_type === 'hourly' ? hourly : daily } as T), 50);
        }
        return async () => {};
      },
    },
  };

  const cfg = q.get('config') === '0' ? undefined : { ...(house as any) };
  if (cfg && q.get('hidelist') === '1') Object.assign(cfg, { calendars: [{ entity: FAMILY }, { entity: CHORES }], scenes: HIDELIST.scenes, lights: HIDELIST.lights });
  if (cfg && q.get('noadults') === '1') delete cfg.adults;
  if (cfg && q.get('setadults') === '0') cfg.settingsAdults = ['person.nobody']; // no adult may edit tablet settings
  // ?people=4: that many invented people (by name, no login), whatever the house settings list (Add's For bar)
  const peopleNames = q.get('names') === 'long' ? ['Christopher', 'Maximiliano-Sebastian', 'Alexandra', 'Bartholomew', 'Evangeline', 'Theodora']
    : ['Robin', 'Kai', 'Noor', 'Jules', 'Ari', 'Tess'];
  if (cfg && q.get('people')) cfg.people = peopleNames.slice(0, Math.min(6, Number(q.get('people')) || 0)).map((name) => ({ name }));
  // ?intl=1: names with accents (kept in the font) and in Cyrillic (the system font, letter by letter)
  // With ?kids the names are changed on the seeded list below instead: here the list may still be unset (discovered).
  if (cfg && q.get('intl') === '1' && !q.get('kids')) cfg.people = (cfg.people ?? []).map((p: { name?: string }, i: number) => ({ ...p, name: ['Zoë', 'Łukasz', 'Дарья', 'Søren', 'Ana-Lucía'][i] ?? p.name })); // no one to unlock, whatever the settings say
  if (cfg && q.get('hidefam') === '1') {
    cfg.people = logins.slice(0, 2).map((entity) => ({ entity }));
    cfg.adults = logins.slice(0, 2);
    cfg.frontDoor ??= { lock: lockId, contact: Object.keys(states).find((id) => id.startsWith('binary_sensor.') && states[id].attributes.device_class === 'door') };
  }
  if (cfg && q.get('addperson')) {
    cfg.people = logins.slice(0, 1).map((entity) => ({ entity }));
    if (q.get('addperson') === 'yaml') cfg.adults = logins.slice(0, 1);
    else if (q.get('addperson') === 'away') cfg.adults = logins.slice(0, 2); // the second is a grown-up who isn't on the list
    else delete cfg.adults;
  }
  el.panel = { config: cfg };
  applyConfig(el.panel.config);
  const [first, second] = adults(hass); // as the YAML lists them, before any kid is picked
  // ?kids (I-059): the people and the PIN kids go in as stored house data, so the panel reads them the way it reads a real save.
  const kids = q.get('kids');
  if (cfg && kids && !localStorage.getItem(KIDS_SEEDED)) {
    const data = sysData();
    const saved = (data['family-dash-settings'] ?? {}) as Record<string, unknown>;
    const two = [first, second].flatMap((a) => (a ? [{ entity: a.id }] : []));
    let list: Array<{ entity?: string; name?: string }> = [...two, { name: 'Kai' }, { name: 'Noor' }];
    if (q.get('intl') === '1') list = list.map((p, i) => ({ ...p, name: ['Zoë', 'Łukasz', 'Дарья', 'Søren'][i] ?? p.name }));
    const own = kids === 'login' ? { pinKids: second ? [second.id] : [] }
      : kids === 'setup' ? { people: list }
      : { people: list, pinKids: ['name:kai', 'name:noor'], arr: { ...(saved.arr as object | undefined), limits: { 'name:kai': 3, 'name:noor': 1 } } };
    localStorage.setItem(SYS_DATA, JSON.stringify({ ...data, 'family-dash-settings': { ...saved, ...own } }));
    localStorage.setItem(KIDS_SEEDED, '1');
  }
  const hidefam = q.get('hidefam') === '1';
  if (cfg && hidefam && !localStorage.getItem(HIDEFAM_SEEDED)) {
    const data = sysData();
    const saved = (data['family-dash-settings'] ?? {}) as Record<string, unknown>;
    localStorage.setItem(SYS_DATA, JSON.stringify({ ...data, 'family-dash-settings': { ...saved, hide: [logins[1], cfg.frontDoor.lock] } }));
    localStorage.setItem(HIDEFAM_SEEDED, '1');
  }
  // ?chores=people: assign to the first two grown-ups with logins, and to Kai when ?kids lists them
  chores?.assign([logins[0], logins[1], kids ? 'name:kai' : undefined]);
  const kidPinned = kids === '1' ? 'name:kai' : kids === 'login' ? second?.id : undefined;
  if ((q.get('pins') === '1' || kidPinned || hidefam) && !(PIN_KEY in userData())) {
    const grown = { ...(q.get('pins') === '1' && first ? { [first.id]: hashPin(TEST_PIN) } : {}), ...(hidefam && logins[1] ? { [logins[1]]: hashPin(TEST_PIN) } : {}) };
    sessionStorage.setItem(USER_DATA, JSON.stringify({ ...userData(), [PIN_KEY]: { v: 1, lock: { fails: 0, until: 0 },
      pins: grown, ...(kidPinned ? { kidPins: { [kidPinned]: hashPin(KID_PIN) } } : {}) } }));
  }
  if (q.get('ownlists') === '1' && !(SETTINGS_KEY in userData())) {
    const one = first?.id ?? Object.keys(states).find((id) => id.startsWith('person.'))!;
    const light = Object.keys(states).find((id) => id.startsWith('light.'))!;
    sessionStorage.setItem(USER_DATA, JSON.stringify({ ...userData(), [SETTINGS_KEY]: { people: [{ entity: one }], hide: [light] } }));
  }
  el.hass = hass;
  document.body.appendChild(el);
  if (q.get('view')) (el as any).view = q.get('view');
  /** Adult mode as if adult `i` (0 = first) had typed their PIN: tests use it instead of the pad. */
  const adult = (i = 0) => { const a = adults(hass)[i]; if (!a) return false; (el as any).signIn(a.id, false); return true; };
  if (q.get('adult')) window.setTimeout(() => adult(Number(q.get('adult')) - 1 || 0), 0);
  /** Signed in as PIN kid `i`, as if they had typed their PIN. */
  const kid = (i = 0) => { const k = pinKids(hass)[i]; if (!k) return false; (el as any).signIn(k.id, true); return true; };
  // &kid=1: once the stored settings have arrived (they name the PIN kids).
  const kidNow = (tries = 50) => { if (!kid(Number(q.get('kid')) - 1 || 0) && tries > 0) window.setTimeout(() => kidNow(tries - 1), 20); };
  if (q.get('kid')) window.setTimeout(kidNow, 0);
  /** System data as if an admin wrote it from their phone (tests). */
  const sysSet = (key: string, value: unknown) => { localStorage.setItem(SYS_DATA, JSON.stringify({ ...sysData(), [key]: value })); sysSubs.forEach((f) => f()); };
  (window as any).dash = { el, set, states, adult, kid, sysSet, socket, haRestart, partsYaml, partsStatus };
  const cut = q.get('cut');
  if (cut === 'disconnected') window.setTimeout(() => socket(false), 500);
  if (cut === 'offline') window.setTimeout(() => { window.__DASH_OFFLINE__ = true; window.dispatchEvent(new Event('offline')); }, 500);
}

boot();
