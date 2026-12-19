import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  mdiCctv, mdiFire, mdiHomeOutline, mdiLightbulb, mdiLightbulbOutline, mdiLock,
  mdiLockOpenVariant, mdiMenu, mdiMinus, mdiPlus, mdiShieldHomeOutline, mdiThermometer, mdiWeatherNight,
  mdiWeatherSunny, mdiMusicNote, mdiPause, mdiPlay, mdiPower, mdiSkipNext,
  mdiSkipPrevious, mdiSpeaker, mdiSpeakerMultiple, mdiUpdate, mdiPalette, mdiExitToApp, mdiPowerSleep, mdiBlur, mdiMolecule,
  mdiChevronRight, mdiChevronLeft, mdiCalendarMonthOutline, mdiPlus as mdiAdd, mdiWaterOutline, mdiWeatherWindy, mdiBatteryOutline, mdiMapMarkerOutline, mdiCalendarOutline, mdiPencilOutline, mdiWater, mdiSofaOutline, mdiToggleSwitchOutline, mdiToggleSwitchOffOutline, mdiFan, mdiWaterPercent, mdiTelevision, mdiVolumeHigh, mdiVolumeMinus, mdiVolumePlus, mdiBackspaceOutline, mdiDialpad, mdiLockOutline, mdiCheck, mdiClockOutline, mdiMagnify, mdiBellOutline, mdiChevronDown, mdiCogOutline, mdiArrowUp, mdiArrowDown, mdiTelevisionOff, mdiRefresh, mdiClose, mdiVideoOffOutline, mdiDeleteOutline,
} from '@mdi/js';
import { applyConfig, config, type DashConfig } from './config';
import { house, type Item, type Room } from './discover';
import { active, applianceActions, applianceVM, duration, remoteOk, said, type Appliance, type ApplianceAction, type ApplianceVM } from './appliances';
import { floorIcon } from './icons';
import { arm as armExit } from './kiosk-guard';
import { injectFonts } from './fonts';
import './hold-button';
import './modal';
import './show-preview';
import { activeAt, previewNeedsPin, previewOf, PREVIEW_LABEL } from './preview';
import { classify, Gestures, SwipeNav, swipeBlocked } from './gestures';
import { isNewer, reloadTo, served } from './freshness';
import {
  applyReset, clearPin, emptyRecord, failed, hashPin, lockedFor, newId, parseAdmin, parseRecord, PIN_ADMIN_KEY, PIN_KEY, PIN_LEN, setPin,
  setupWindow, SETUP_MS, succeeded, verifyPin, type PinAdmin, type PinRecord, type SetupWindow,
} from './pin';
import {
  adults, air, alerts, APPLIANCE_ICON, applianceChips, applianceIcon, nowAppliances, type AlertVM, batteries, calendarsAvailable, deviceBattery, deviceDetails, lightCaps, mediaKind, MODE_LABEL, climate as climateVM, climates, toggle as toggleVM, isUnavailable, lights, media, parseEvents, people, round, scenes,
  eventTitle, weatherInfo, createData, eventToFields, fieldsError, updateMessage, NOTES_MAX, type EventFields, type AirVM, type ClimateVM, type MediaKind, type MediaVM,
} from './model';
import { rain, type RainPer } from './rain';
import { ART_KEY, ArtHistory, choose, nextCandidate, periodMs, pickIndex, provider, readPick, slotOf, type Art, type Candidates, type Pick, type Provider } from './art';
import { customStyle, customText, isCustom, normalizeStyle, STYLE_PRESETS, SURPRISE } from './art-styles';
import { ART_DEFAULTS, ARR_DEFAULTS, KIDS_DEFAULTS, type ArrCfg, type QualityTier, TAG_MODES, TAG_MODE_LABEL, type TagMode, type KidsCfg, type ArtCfg, type ArtSource, editMode, effective, mergeSection, SETTINGS_KEY, validate, type EditMode, type Stored } from './settings';
import { LiveStream } from './camera-stream';
import {
  ArrError, addedSince, isDown, listOf, nextHealth, type ArrHealth,
  folderFor, namedTags, personKey, TAG_CMD, type Tag,
  ADD_CMDS, addData, addDefaults, addNeedsPin, appOf, arrCanAdd, foundVMs, kidsMayAdd, LIMITS, MONITORS, profileFor, qualityOf, WHENS,
  chipTags, defaultTier, QUALITY_LABEL, tagsToSend, tiersFor, type ArrAppCfg,
  type AddOpt, type FoundVM, type Monitor, type Quality, type RootFolder, type When,
  ARR, ARR_URL, ARR_INSECURE, arrCall, arrMessage, arrSetup, arrStatus, arrTabs, arrUrl, chipOf, movieMissing, movieVMs, queueVMs, records, seasonsVM, seriesVMs, sortShows,
  airMeta, arrCanWatch, chunks, itemTags, movieMeta, ownerOf,
  DEL_CMDS, arrCanDelete, deleteTagId, deletedIds, hideDeleted, isDeleteTag, newDeleteTag, visibleFound, type ArrLib,
  AZ, bucket, filterShows, letters, type SortMode,
  type ArrApp, type ArrTab, type Episode, type Movie, type Profile, type Series, type ShowVM,
} from './arr';
import { styles } from './styles';
import {
  addDays, clock, dayKey, dayLabel, dayOffset, hour24, longDate, monthLabel, monthStart, rangeDays, shortDay, shortHour, since,
  zonedMidnight, type CalRange,
} from './time';
import type { CalEvent, Forecast, Hass } from './types';

type View = 'now' | 'rooms' | 'climate' | 'calendar' | 'security' | 'media';
/** What the detail sheet shows: one at a time. */
type Sheet =
  | { kind: 'batteries' } | { kind: 'forecast' } | { kind: 'camera'; id: string; name: string }
  | { kind: 'event'; ev: CalEvent } | { kind: 'device'; id: string; name: string } | { kind: 'room'; area: string }
  | { kind: 'add' } | { kind: 'pin' } | { kind: 'appliance'; id: string } | { kind: 'strip' }
  | { kind: 'scenes' } | { kind: 'lights' } | { kind: 'appliances' } | { kind: 'settings' } | { kind: 'show'; tab: ArrTab; id: number } | { kind: 'arradd'; tab: ArrTab };

/** The PIN pad: pick an adult, (first time) a grown-up's hold, then digits. */
interface Pad { step: 'info' | 'pick' | 'nopin' | 'enter' | 'new' | 'confirm' | 'manage'; person: string; digits: string; first: string; msg: string; busy: boolean }

/** "3:12 PM": a moment as the house's clock shows it. */
const atTime = (ms: number, tz: string) => { const c = clock(new Date(ms), tz); return `${c.time}${c.ampm ? ` ${c.ampm}` : ''}`; };

/** The add-event form. */
interface Draft extends EventFields { error: string; busy: boolean; editing?: CalEvent }

/** Calendar view state, remembered on this screen. */
const CAL_KEY = 'family-dash-calendar';
const LOADER_HINT_KEY = 'family-dash-loader-hint';
const SOURCE_NAME: Record<ArtSource, string> = { auto: 'Auto (first that answers)', cma: 'Cleveland Museum of Art', aic: 'Art Institute of Chicago', met: 'The Met' };
const SOURCE_SAYS: Record<ArtSource, string> = { auto: 'the Cleveland Museum of Art, the Art Institute of Chicago or The Met (the first that answers)', cma: 'the Cleveland Museum of Art', aic: 'the Art Institute of Chicago', met: 'The Met' };
const CAL_RANGES: Array<[CalRange, string]> = [['today', 'Today'], ['3days', '3 days'], ['week', 'Week'], ['month', 'Month']];
/** HA calendar features: create and delete events. */
const CAN_CREATE = 1, CAN_DELETE = 2, CAN_UPDATE = 4;

/** Idle limits (one clock: lastTouch). */
const SHEET_IDLE_MS = 2 * 60_000;
const RELOAD_IDLE_MS = 60_000;
const FRESH_CHECK_MS = 10 * 60_000;
/** Room cards show this many controls; the rest are one tap away. */
const ROOM_TOGGLES = 4;
/** Light colours offered in the details sheet: hue, saturation. */
const SWATCHES: Array<[string, number, number]> = [
  ['Red', 0, 85], ['Orange', 28, 90], ['Yellow', 50, 80], ['Green', 120, 70], ['Blue', 220, 80], ['Purple', 280, 70],
];
type Grade = 'day' | 'evening';

/** Kid-safe users, matched without regard to case ("Kiosk" or "kiosk"). */
/**
 * The signed-in user is on the kid-safe list: by their user name, or by the name or id of the person
 * linked to their login (HA's user name and person name can differ, e.g. "Kiosk" vs "Kiosk tablet").
 */
const kidMemo = new WeakMap<object, boolean>();
const kidUser = (h?: Hass) => {
  if (!h?.user) return false;
  const hit = kidMemo.get(h.states);
  if (hit !== undefined) return hit;
  const r = isKid(h);
  kidMemo.set(h.states, r);
  return r;
};
const isKid = (h: Hass) => {
  const list = new Set(config.kidSafeUsers.map((u) => u.trim().toLowerCase()));
  if (!h.user || !list.size) return false;
  const names = [h.user.name];
  const uid = h.user.id;
  for (const e of Object.values(h.states)) {
    if (uid && e.entity_id.startsWith('person.') && e.attributes.user_id === uid) names.push(String(e.attributes.friendly_name ?? ''), e.entity_id.slice(7));
  }
  return names.some((n) => !!n && list.has(n.trim().toLowerCase()));
};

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
  /** Adult mode on the kid-safe tablet: '' after a grown-up's hold, else the adult's person id. */
  @state() private adultBy: string | null = null;
  @state() private pins: PinRecord | null = null;
  /** The PIN record couldn't be read (older HA, or offline): say so instead of hiding the PIN way in. */
  @state() private pinsErr = false;
  @state() private pad: Pad | null = null;
  private pinSeq = 0;
  @state() private pending: Record<string, string> = {};
  @state() private targets: Record<string, number> = {};
  @state() private error = '';
  @state() private camTick = 0;
  @state() private updating = '';
  @state() private loaderHintSeen = (() => { try { return localStorage.getItem(LOADER_HINT_KEY) === '1'; } catch { return true; } })();
  @state() private phone = false;
  @state() private lastTouch = Date.now();
  /** A trailer open over a movie's sheet. `since` is on the `now` clock (lastTouch's), `sinceReal` on Date.now() (lastReal's). */
  @state() private preview: { key: string; src: string; title: string; since: number; sinceReal: number } | null = null;
  /** Is the browser online? (The harness can say no.) A trailer needs it. */
  @state() private online = !window.__DASH_OFFLINE__ && navigator.onLine;
  /** Sleep (rail button): the Night clock or art right away, until the next touch. */
  @state() private sleepNow = false;
  /** Settings sheet: Custom… picked, text not typed yet. */
  @state() private artCustom = false;
  @state() private sheet: Sheet | null = null;
  @state() private sliding: Record<string, number> = {};
  @state() private showAll = false;
  /** Rows of scenes and lights that fit in Now's right column (the wall tablet is short); null = all. */
  @state() private sceneRows: number | null = null;
  @state() private lightRows: number | null = null;
  @state() private nowTight = false;
  /** Settings from the ⚙ sheet: the house layer (system data) and this login's layer (kid-safe tablet). */
  @state() private houseLayer: Stored = {};
  @state() private tabletLayer: Stored = {};
  /** False when this Home Assistant has no system data store (older versions): YAML only. */
  @state() private sysOk = true;
  @state() private setDraft: Stored | null = null;
  @state() private setMsg = '';
  @state() private setFind = '';
  /** The painting on screen in art mode (kept per screen, so a reload keeps it). */
  @state() private artPick: Pick | null = null;
  private artBusy = false;
  /** Why no painting could be loaded (shown small on the fallback screen). */
  @state() private artWhy = '';
  private artRetryAt = 0;
  private artProviders: Record<string, Provider> = {};
  /** The section whose Save was pressed (its message shows there); '' = the top. */
  private setMsgAt = '';
  @state() private camLive = true;
  /** The camera sheet: connecting (snapshot shown), video (WebRTC/HLS), mjpeg (proxy stream; snapshot if it fails). */
  @state() private camMode: 'connecting' | 'video' | 'mjpeg' = 'connecting';
  private camStream?: LiveStream;
  private camGen = 0;
  private visTimer = 0;
  @state() private calRange: CalRange = 'week';
  @state() private calHidden: string[] = [];
  @state() private calMonth = 0;
  @state() private calDay = '';
  @state() private calEvents: CalEvent[] | null = null;
  @state() private draft: Draft | null = null;
  /** The calendar the last event was added to: the next form starts there. */
  private calLast = '';
  private calLoaded = '';
  private newer = '';
  /** Real time of the last touch (the dev harness may freeze `now`). */
  private lastReal = Date.now();
  private opener?: HTMLElement;
  private gest = new Gestures();
  private slideSent: Record<string, number> = {};
  /** Admin PIN controls (system data) and this tablet's own setup window. */
  @state() private pinAdmin: PinAdmin = {};
  @state() private setupWin: SetupWindow = { until: 0 };
  /** Per light, during a slide: the level it started from and whether anything was sent yet. */
  private slideFrom: Record<string, { start: number; sent: boolean }> = {};
  private swallowClick = false;
  /** Asleep (art or the Night clock): the finger that went down; what it did is decided when it comes up. */
  private wakeDown?: { id: number; x: number; y: number };
  /** Paintings swiped through this session (never stored), and this period's candidates for the next one. */
  private artHist = new ArtHistory();
  private artCands?: { slot: string; c: Candidates };
  private artStepping = false;
  /** A short nudge when there's nothing further back. */
  @state() private artBump = 0;
  /** The slide-in after a section swipe (two names, so the same direction twice still animates). */
  @state() private swipeIn = '';
  private swipeN = 0;
  private swipes = new SwipeNav(this, {
    blocked: (e) => this.sleeping || this.artOn || !!this.sheet
      || swipeBlocked(e.composedPath(), (el) => el.matches('nav.rail, dash-modal, .tile.light:not([disabled]), .azstrip')),
    fire: (dir) => this.swipeSection(dir),
  });
  /** Media's tabs: what's playing, and TV and Movies when Sonarr and Radarr are set up (deploy/family_dash_*arr.yaml). */
  @state() private mediaTab: 'play' | ArrTab = 'play';
  @state() private missOnly = false;
  /** The library's search and order, per tab, for this session only (v0.21). */
  @state() private arrQ: Record<ArrTab, string> = { tv: '', mv: '' };
  @state() private arrSort: Record<ArrTab, SortMode> = { tv: 'todo', mv: 'todo' };
  /** The A–Z strip under a finger: the letter in the bubble and where the finger is. */
  @state() private azAt: { letter: string; y: number; x: number } | null = null;
  private azDrag?: { id: number; moved: boolean; tab: ArrTab };
  @state() private arr: ArrLib = {};
  /** Ids of the shows (tv) and movies (mv) tagged "delete": hidden from every list (v0.24). */
  @state() private arrHidden: { tv: number[]; mv: number[] } = { tv: [], mv: [] };
  @state() private arrAll: 'idle' | 'searching' = 'idle';
  /** The open show's episodes and its search: searching, found N, or still looking. */
  @state() private arrShow: { key: string; eps?: Episode[]; state: 'idle' | 'searching' | 'found' | 'still'; found?: number; err?: string; del?: 'confirm' | 'busy' } | null = null;
  @state() private arrProfiles: Partial<Record<ArrApp, Profile[]>> = {};
  /** Library folders, per session (Add uses the one picked in Settings, else the first). */
  @state() private arrRoots: Partial<Record<ArrApp, RootFolder[]>> = {};
  @state() private arrTags: Partial<Record<ArrApp, Tag[]>> = {};
  /** The Add sheet: what was searched, what came back, and each result's add. */
  @state() private arrAddQ = '';
  @state() private arrFound: { tab: ArrTab; list: FoundVM[] | null; busy: boolean; err: string } | null = null;
  @state() private arrAdded: Record<string, { state: 'adding' | 'added' | 'err'; msg?: string }> = {};
  @state() private arrAddOpt: { monitor: Monitor; when: When; quality: Quality | null; person: string | null; tags: Partial<Record<ArrTab, number[]>> } =
    { monitor: 'firstSeason', when: 'released', quality: null, person: null, tags: {} };
  /** Add's popover: the result it's for, its picks, and the button it came from (focus goes back there). */
  @state() private arrPop: { tab: ArrTab; f: FoundVM; opt: AddOpt; btn: HTMLElement } | null = null;
  /** A Watching toggle while its calls run: which show, which season (0: the movie). */
  @state() private arrWatchBusy: { key: string; n: number } | null = null;
  /** The show sheet's HD/4K change. */
  @state() private arrQual: { key: string; busy: boolean; msg: string } | null = null;
  /** After a grown-up's PIN: carry on with what was tapped (add, find, quality). */
  private padThen: ((pinned: boolean) => void) | null = null;
  private arrLibAt = 0;
  /** How Sonarr and Radarr have been answering (the library card and a notice on Now when they're down). */
  @state() private arrHealth: Partial<Record<ArrApp, ArrHealth>> = {};
  private arrPingAt = 0;
  private arrQAt = 0;
  /** Settings → Updates: the check the admin asked for. */
  @state() private updCheck: 'idle' | 'checking' | 'done' | 'error' = 'idle';
  /** The page's own overscroll settings, put back when the dashboard goes. */
  private overscroll?: [string, string];
  private ro = new ResizeObserver(([e]) => { this.phone = e.contentRect.width <= 760; });

  private timers: number[] = [];
  private unsubs: Array<() => Promise<void>> = [];
  private started = false;
  private sendTimers: Record<string, number> = {};

  connectedCallback() {
    super.connectedCallback();
    injectFonts();
    document.addEventListener('visibilitychange', this.onVisibility);
    this.ro.observe(this);
    this.addEventListener('pointerdown', this.onActivity, { capture: true });
    this.addEventListener('keydown', this.onActivity, { capture: true });
    this.addEventListener('keydown', this.onPopKey, { capture: true });
    window.addEventListener('resize', this.onResize);
    window.addEventListener('online', this.onNet);
    window.addEventListener('offline', this.onNet);
    this.onNet(); // the dev harness sets its offline flag after the element is made
    this.addEventListener('pointerup', this.onWakeUp, { capture: true });
    this.addEventListener('pointercancel', this.onWakeCancel, { capture: true });
    this.swipes.attach();
    // A sideways swipe must never be the browser's back/forward (the kiosk flag is the main guard; this is the page's own).
    const de = document.documentElement, b = document.body;
    this.overscroll = [de.style.overscrollBehaviorX, b.style.overscrollBehaviorX];
    de.style.overscrollBehaviorX = 'none';
    b.style.overscrollBehaviorX = 'none';
    // Long-press on a touch screen opens the browser menu over the dashboard: never, except in text fields.
    this.addEventListener('contextmenu', (e) => {
      const t = e.composedPath()[0] as HTMLElement | undefined;
      if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) e.preventDefault();
    }, { capture: true });
    this.addEventListener('click', (e) => { if (this.swallowClick) { this.swallowClick = false; e.stopPropagation(); e.preventDefault(); } }, { capture: true });
    const t = (window as any).__DASH_NOW__ as string | undefined; // frozen clock for screenshots
    const tick = () => { const f = (window as any).__DASH_NOW__ as string | undefined; this.now = f ? new Date(f) : new Date(); };
    tick();
    // Idle since boot, on the same clock as `now` (a frozen dev clock counts as long idle).
    this.lastTouch = this.now.getTime() - (t ? 86_400_000 : 0);
    this.timers.push(window.setInterval(tick, 5_000));
    this.timers.push(window.setInterval(() => { if (this.view === 'security' || this.sheet?.kind === 'camera') this.camTick++; }, 10_000));
    this.timers.push(window.setInterval(() => this.loadEvents(), 15 * 60_000));
    this.timers.push(window.setInterval(() => this.idleTick(), 5_000));
    this.timers.push(window.setInterval(() => {
      if ((this.sheet?.kind === 'pin' && this.pins && lockedFor(this.pins, Date.now())) || this.setupWin.until) this.requestUpdate();
      if (this.setupWin.until && Date.now() >= this.setupWin.until) this.setupWin = { ...this.setupWin, until: 0 };
    }, 1_000));
    this.timers.push(window.setTimeout(() => this.checkFresh(), 5_000));
    this.timers.push(window.setInterval(() => this.checkFresh(), FRESH_CHECK_MS));
    try { this.gradeOverride = (localStorage.getItem('family-dash-grade') as Grade | null) || null; } catch { /* private mode */ }
    try {
      const c = JSON.parse(localStorage.getItem(CAL_KEY) ?? '{}');
      if (CAL_RANGES.some(([r]) => r === c.range)) this.calRange = c.range;
      if (Array.isArray(c.hidden)) this.calHidden = c.hidden.filter((x: unknown) => typeof x === 'string');
      if (typeof c.last === 'string') this.calLast = c.last;
    } catch { /* private mode, or bad JSON */ }
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('online', this.onNet);
    window.removeEventListener('offline', this.onNet);
    super.disconnectedCallback();
    this.ro.disconnect();
    this.colRo.disconnect();
    this.swipes.detach();
    if (this.overscroll) {
      document.documentElement.style.overscrollBehaviorX = this.overscroll[0];
      document.body.style.overscrollBehaviorX = this.overscroll[1];
      this.overscroll = undefined;
    }
    this.observedCol = undefined;
    document.removeEventListener('visibilitychange', this.onVisibility);
    clearTimeout(this.visTimer);
    this.stopCam();
    this.timers.forEach((t) => { clearInterval(t); clearTimeout(t); });
    this.timers = [];
    this.unsubs.forEach((u) => u().catch(() => {}));
    this.unsubs = [];
    this.started = false;
  }

  protected updated() {
    // One stream at most, and only while its sheet is open: closing, changing view, night and idle all end it.
    if (this.camStream && this.sheet?.kind !== 'camera') this.stopCam();
    if (this.arrPop) this.showPop();
    this.fitNow();
    if (this.artOn) this.ensureArt();
  }

  private colRo = new ResizeObserver(() => this.fitNow());
  private observedCol?: Element;

  /**
   * Now's right column fits without scrolling: scenes give up rows first (down to one), then lights.
   * Spare room gives rows back, scenes first. The rest is one tap away ("More").
   */
  private fitNow() {
    const col = this.renderRoot.querySelector('main.now .cols > .col.right') as HTMLElement | null;
    if (col !== this.observedCol) {
      if (this.observedCol) this.colRo.unobserve(this.observedCol);
      if (col) this.colRo.observe(col);
      this.observedCol = col ?? undefined;
    }
    if (!col) return;
    if (this.phone) { if (this.sceneRows !== null || this.lightRows !== null || this.nowTight) { this.sceneRows = null; this.lightRows = null; this.nowTight = false; } return; }
    const tile = col.querySelector('.grid3 .tile') as HTMLElement | null;
    const last = col.lastElementChild as HTMLElement | null;
    if (!tile || !last) return;
    const rowH = tile.offsetHeight + 8;
    const used = last.getBoundingClientRect().bottom - col.getBoundingClientRect().top + col.scrollTop;
    // The column may grow with its content (tall screens): the screen's bottom is the limit too.
    const main = col.closest('main') as HTMLElement;
    const pad = parseFloat(getComputedStyle(main).paddingBottom) || 0;
    const room = Math.min(col.clientHeight, window.innerHeight - pad - col.getBoundingClientRect().top);
    const free = room - used;
    const rowsOf = (sel: string) => Math.ceil((col.querySelectorAll(`${sel} .tile`).length || 0) / 3);
    const sc = this.sceneRows ?? rowsOf('.scenes'), li = this.lightRows ?? rowsOf('.lights');
    const allSc = Math.ceil(this.sceneCount / 3), allLi = Math.ceil(this.lightCount / 3);
    if (free < -1) {
      if (sc > 1) this.sceneRows = sc - 1;
      else if (li > 1) this.lightRows = li - 1;
      else this.nowTight = true; // last resort: the Scenes and Lights titles go (the tiles say what they are)
    } else if (this.nowTight && free >= 64) {
      this.nowTight = false;
    } else if (!this.nowTight && free >= rowH + 2) {
      if (this.lightRows !== null && li < allLi) this.lightRows = li + 1 >= allLi ? null : li + 1;
      else if (this.sceneRows !== null && sc < allSc) this.sceneRows = sc + 1 >= allSc ? null : sc + 1;
    }
  }

  private get sceneCount() { return scenes(this.hass!).filter((s) => !s.unavailable).length; }
  private get lightCount() { return lights(this.hass!).length; }

  // ---------- live camera ----------

  private startCam(id: string) {
    this.stopCam();
    const gen = ++this.camGen;
    this.camMode = 'connecting';
    this.camLive = true;
    const st = new LiveStream(this.hass!, id);
    this.camStream = st;
    st.start().then((kind) => {
      if (gen !== this.camGen) return;
      if (kind) { this.camMode = 'video'; return; }
      st.stop();
      this.camStream = undefined;
      this.camMode = 'mjpeg';
    });
  }

  private stopCam() {
    this.camGen++;
    this.camStream?.stop();
    this.camStream = undefined;
  }

  /** Hidden (screensaver, backgrounded phone): stop. Visible again with the sheet open: restart once, after ~1 s. */
  private onVisibility = () => {
    clearTimeout(this.visTimer);
    if (document.hidden) { this.stopCam(); this.camMode = 'connecting'; return; }
    this.visTimer = window.setTimeout(() => {
      const s = this.sheet;
      if (s?.kind === 'camera' && !document.hidden) this.startCam(s.id);
    }, 1000);
  };

  protected willUpdate(changed: PropertyValues) {
    if (changed.has('panel')) this.applyEffective();
    if (!this.hass) return;
    if (changed.has('hass')) {
      if (!this.started) { this.started = true; this.subscribe(); this.subscribeSettings(); this.loadEvents(); this.loadPins(); }
      // Drop optimistic states once HA agrees (or after they go stale)
      const p = { ...this.pending };
      let dirty = false;
      for (const [id, want] of Object.entries(p)) {
        if (this.hass.states[id]?.state === want) { delete p[id]; dirty = true; }
      }
      if (dirty) this.pending = p;
    }
    if (this.sheet && (this.sleeping || this.artOn)) { this.sheet = null; this.preview = null; }
    if (this.preview && this.sheet?.kind !== 'show') this.preview = null; // whatever swapped the sheet, no trailer starts on its own later
    if (changed.has('view') && this.view === 'calendar') this.loadCalendar();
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

  // ---------- settings (the ⚙ sheet) ----------

  /** defaults ← YAML ← house ← tablet; discovery rebuilds when settings change. */
  private applyEffective() {
    applyConfig(effective(this.panel?.config as Partial<DashConfig> | undefined, this.houseLayer, this.tabletLayer) as Partial<DashConfig>);
    this.requestUpdate();
  }

  /** Live: a change saved on one screen applies on every other at once. */
  private async subscribeSettings() {
    const h = this.hass!;
    try {
      const unsub = await h.connection.subscribeMessage<{ value: unknown }>((m) => {
        this.houseLayer = validate(m?.value, 'house');
        this.applyEffective();
      }, { type: 'frontend/subscribe_system_data', key: SETTINGS_KEY });
      this.unsubs.push(unsub);
      this.sysOk = true;
    } catch { this.sysOk = false; }
    try {
      const unsub = await h.connection.subscribeMessage<{ value: unknown }>((m) => this.onPinAdmin(parseAdmin(m?.value)),
        { type: 'frontend/subscribe_system_data', key: PIN_ADMIN_KEY });
      this.unsubs.push(unsub);
    } catch { /* older HA: PINs are set only while an adult is in adult mode */ }
    if (!kidUser(h)) return;
    try {
      const unsub = await h.connection.subscribeMessage<{ value: unknown }>((m) => {
        this.tabletLayer = validate(m?.value, 'tablet');
        this.applyEffective();
      }, { type: 'frontend/subscribe_user_data', key: SETTINGS_KEY });
      this.unsubs.push(unsub);
    } catch { /* no tablet layer */ }
  }

  private get settingsMode(): EditMode {
    const h = this.hass!;
    const mode = editMode({
      isAdmin: !!h.user?.is_admin, kidLogin: kidUser(h), adultActive: this.adultActive, adultBy: this.adultBy,
      settingsAdults: config.settingsAdults ?? adults(h).map((a) => a.id),
    });
    return mode === 'house' && !this.sysOk ? 'read' : mode;
  }

  private openSettings(e: Event) {
    this.draftSettings();
    this.setMsg = '';
    this.artCustom = false;
    this.setFind = '';
    this.openSheet({ kind: 'settings' }, e);
    if (this.hass!.user?.is_admin) for (const app of ['sonarr', 'radarr'] as ArrApp[]) if (arrSetup(this.hass!)[app] === 'ready' && arrCanAdd(this.hass!, app)) this.loadArrMeta(app);
  }

  /** What the sheet edits: the settings in force now, for the keys the sheet knows. */
  private draftSettings() {
    const h = this.hass!;
    const H = house(h);
    this.setDraft = {
      night: { ...config.night }, lowBattery: config.lowBattery, fridgeDoorMinutes: config.fridgeDoorMinutes,
      cooktopAlertMinutes: config.cooktopAlertMinutes, grownUpSeconds: config.grownUpSeconds,
      calendars: H.calendars.map((c) => ({ entity: c.entity, color: c.color, label: c.label, chore: c.chore })),
      people: (config.people ?? H.people.map((p) => ({ entity: p.entity, name: p.name, color: p.color }))).map((p) => ({ ...p })),
      names: { ...config.names }, hide: [...config.hide], art: { ...ART_DEFAULTS, ...(config.art ?? {}) },
      kids: { ...KIDS_DEFAULTS, ...config.kids }, arr: structuredClone(config.arr ?? ARR_DEFAULTS),
    };
  }

  /** Saves one section: read the latest, replace the section, write the whole key (set_* replaces it). */
  private async saveSettings(keys: Array<keyof Stored>) {
    const h = this.hass!;
    const mode = this.settingsMode;
    if (!this.setDraft || (mode !== 'house' && mode !== 'tablet')) return;
    const patch: Stored = {};
    for (const k of keys) (patch as Record<string, unknown>)[k] = this.setDraft[k];
    const sys = mode === 'house';
    if (!sys && patch.art) {
      // The tablet keeps only what differs from the house, so later house changes (say, the picture fit) still reach it.
      const house = { ...ART_DEFAULTS, ...(effective(this.panel?.config as Partial<DashConfig> | undefined, this.houseLayer, {}).art ?? {}) };
      patch.art = { ...Object.fromEntries(Object.entries(patch.art).filter(([k, v]) => house[k as keyof ArtCfg] !== v)), diff: true };
    }
    if (!sys && patch.kids) {
      const house = { ...KIDS_DEFAULTS, ...(effective(this.panel?.config as Partial<DashConfig> | undefined, this.houseLayer, {}).kids ?? {}) };
      patch.kids = Object.fromEntries(Object.entries(patch.kids).filter(([k, v]) => house[k as keyof KidsCfg] !== v));
    }
    this.setMsgAt = keys[0];
    try {
      const got = await h.callWS<{ value?: unknown } | null>({ type: sys ? 'frontend/get_system_data' : 'frontend/get_user_data', key: SETTINGS_KEY });
      const value = mergeSection(got?.value, patch, mode);
      await h.callWS({ type: sys ? 'frontend/set_system_data' : 'frontend/set_user_data', key: SETTINGS_KEY, value });
      if (sys) this.houseLayer = value; else this.tabletLayer = value;
      this.applyEffective();
      this.setMsg = sys ? 'Saved for every screen.' : 'Saved for this tablet login.';
    } catch {
      this.setMsg = 'Not saved: Home Assistant refused the change.';
    }
  }

  /** Admins: clear the house layer. Tablet: drop its own layer and follow the house settings. */
  private async resetSettings() {
    const h = this.hass!;
    const sys = this.settingsMode === 'house';
    this.setMsgAt = '';
    try {
      await h.callWS({ type: sys ? 'frontend/set_system_data' : 'frontend/set_user_data', key: SETTINGS_KEY, value: null });
      if (sys) this.houseLayer = {}; else this.tabletLayer = {};
      this.applyEffective();
      this.draftSettings();
      this.setMsg = sys ? 'Back to the YAML settings.' : 'This tablet follows the house settings again.';
    } catch { this.setMsg = 'Not reset: Home Assistant refused the change.'; }
  }

  /** Events from every calendar that's online, between two days of the house's calendar (end exclusive). */
  private async fetchEvents(from: string, to: string): Promise<CalEvent[]> {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const start = zonedMidnight(from, tz);
    const end = zonedMidnight(to, tz);
    const { ok } = calendarsAvailable(h);
    const lists = await Promise.all(ok.map(async (id) => {
      try {
        const raw = await h.callApi<any[]>('GET', `calendars/${id}?start=${start.toISOString()}&end=${end.toISOString()}`);
        return parseEvents(id, raw, (d) => zonedMidnight(d, tz));
      } catch { return []; }
    }));
    return lists.flat().sort((a, b) => a.start.getTime() - b.start.getTime() || Number(b.allDay) - Number(a.allDay));
  }

  private async loadEvents() {
    if (!this.hass) return;
    const today = dayKey(this.now, this.hass.config.time_zone);
    this.events = await this.fetchEvents(today, addDays(today, 8));
    if (this.view === 'calendar') this.loadCalendar(true);
  }

  /** The Calendar view's days: fetched when the range changes, and after every change to a calendar. */
  private async loadCalendar(force = false) {
    if (!this.hass) return;
    const days = rangeDays(this.calRange, dayKey(this.now, this.hass.config.time_zone), this.calMonth);
    const last = days[days.length - 1];
    const key = `${days[0]}|${last}`;
    if (!force && key === this.calLoaded && this.calEvents) return;
    this.calLoaded = key;
    if (!force) this.calEvents = null;
    const list = await this.fetchEvents(days[0], addDays(last, 1));
    if (this.calLoaded === key) this.calEvents = list;
  }

  private setCal(patch: { range?: CalRange; hidden?: string[]; month?: number }) {
    if (patch.range) { this.calRange = patch.range; this.calMonth = 0; this.calDay = ''; }
    if (patch.hidden) this.calHidden = patch.hidden;
    if (patch.month != null) { this.calMonth = patch.month; this.calDay = ''; }
    this.saveCal();
    this.loadCalendar();
  }

  private saveCal() {
    try { localStorage.setItem(CAL_KEY, JSON.stringify({ range: this.calRange, hidden: this.calHidden, last: this.calLast })); } catch { /* ignore */ }
  }

  // ---------- actions ----------

  /** Night mode: the kid-safe tablet, at night, left alone for a few minutes. */
  private get nightHours(): boolean {
    const hr = hour24(this.now, this.hass!.config.time_zone);
    const { fromHour, toHour } = config.night;
    return fromHour > toHour ? hr >= fromHour || hr < toHour : hr >= fromHour && hr < toHour;
  }

  /** Idle counts from here: the last touch, or `now` while a trailer plays (touches inside the video never reach us). */
  private activeSince(): number { return activeAt(this.lastTouch, this.preview?.since ?? null, this.now.getTime()); }

  private onNet = () => { this.online = !window.__DASH_OFFLINE__ && navigator.onLine; };

  private get sleeping(): boolean {
    const h = this.hass;
    if (!h || !kidUser(h)) return false;
    if (this.sleepNow && (this.nightHours || !config.art?.enabled)) return true; // Sleep: art off → the Night clock, day or night
    return this.nightHours && this.now.getTime() - this.activeSince() > config.night.idleMinutes * 60_000;
  }

  /** Art mode: after its idle time, outside night hours (the Night clock wins at night). Kid-safe screens unless "every screen". */
  private get artOn(): boolean {
    const h = this.hass;
    const a = config.art;
    if (!h || !a?.enabled || (!a.allScreens && !kidUser(h)) || this.nightHours) return false;
    return this.sleepNow || this.now.getTime() - this.activeSince() > a.idleMinutes * 60_000;
  }

  private artProvider(source: ArtSource): Provider {
    const injected = (window as any).__ART_PROVIDER__ as Provider | undefined; // dev harness
    if (injected) return injected;
    return (this.artProviders[source] ??= provider(source));
  }

  /** The painting for this period: the stored one if current, else a new pick; on failure the last one stays. */
  private async ensureArt() {
    const raw = config.art;
    if (!raw || this.artBusy) return;
    const a = { ...raw, style: normalizeStyle(raw.style) }; // YAML may still hold old free text
    const tz = this.hass!.config.time_zone;
    const slot = `${slotOf(this.now, a.rate, tz)}|${a.source}|${a.style}`;
    if (this.artPick?.slot === slot) return;
    if (!this.artPick) {
      let stored: Pick | null = null;
      try { stored = readPick(localStorage.getItem(ART_KEY)); } catch { /* private mode */ }
      if (stored) { this.artPick = stored; this.artHist.push(stored.art); if (stored.slot === slot) return; }
    }
    if (Date.now() < this.artRetryAt) return;
    this.artBusy = true;
    const loads = this.artLoads;
    try {
      const p = this.artProvider(a.source);
      const got = await choose(p, a, slot, loads, 5, (why) => { this.artWhy = why; console.warn('[family-dash] art mode:', why); }, (c) => { this.artCands = { slot, c }; });
      if (got) {
        this.artWhy = '';
        this.artPick = got;
        this.artHist.push(got.art); // the scheduled pick; anything swiped ahead of it is dropped
        try { localStorage.setItem(ART_KEY, JSON.stringify(got)); } catch { /* private mode */ }
        // Warm the browser cache with the next period's painting.
        const next = `${slotOf(new Date(this.now.getTime() + periodMs(a.rate)), a.rate, tz)}|${a.source}|${a.style}`;
        choose(p, a, next, loads).catch(() => {});
      } else this.artRetryAt = Date.now() + 10 * 60_000; // keep the last painting; try again later
    } finally { this.artBusy = false; }
  }

  /** Any touch or key while awake keeps the screen awake. Asleep, a key wakes at once; a finger is decided on the way up. */
  private onActivity = (e: Event) => {
    const asleep = this.sleeping || this.artOn;
    if (asleep && e.type === 'pointerdown') {
      e.stopPropagation(); e.preventDefault();
      const p = e as PointerEvent;
      if (p.isPrimary) this.wakeDown = { id: p.pointerId, x: p.clientX, y: p.clientY };
      return;
    }
    this.wake();
    // The waking key presses nothing. A later press clears the flag rather than letting it eat the next real tap.
    if (asleep) { e.stopPropagation(); e.preventDefault(); this.swallowClick = true; }
    else if (e.type === 'pointerdown') this.swallowClick = false;
  };

  private wake() {
    const frozen = (window as any).__DASH_NOW__ as string | undefined;
    this.now = frozen ? new Date(frozen) : new Date();
    this.lastTouch = this.now.getTime(); // same clock as `now`
    if (this.adultBy !== null && !this.adultActive) this.lock(); // idle ended it; the next touch doesn't bring it back
    this.lastReal = Date.now();
    this.sleepNow = false;
    this.artBump = 0;
  }

  /** Asleep: a tap wakes; a sideways swipe on art changes the painting and leaves it asleep; anything else does nothing. */
  private onWakeUp = (e: PointerEvent) => {
    const d = this.wakeDown;
    if (!d || e.pointerId !== d.id) return;
    this.wakeDown = undefined;
    e.stopPropagation(); e.preventDefault();
    const c = classify(e.clientX - d.x, e.clientY - d.y, null, this.getBoundingClientRect().width || window.innerWidth);
    if (c === 'tap') {
      if (!(this.sleeping || this.artOn)) return;
      this.wake();
      this.swallowClick = true; // its click, if one comes, presses nothing
    } else if ((c === 'left' || c === 'right') && this.artOn && !this.sleeping) {
      if (c === 'left') this.artNext(); else this.artBack();
    }
  };

  private onWakeCancel = () => { this.wakeDown = undefined; };

  /** The painting on screen: where the swipes are, else the scheduled one. */
  private get artShown(): Art | null {
    return this.artHist.current ?? this.artPick?.art ?? null;
  }

  private artLoads = (url: string) => new Promise<boolean>((res) => {
    const img = new Image();
    const t = window.setTimeout(() => res(false), 15_000);
    img.onload = () => { clearTimeout(t); res(true); };
    img.onerror = () => { clearTimeout(t); res(false); };
    img.src = url;
  });

  /** Swipe left: forward in this session's history, else the next of this period's candidates (no new search). */
  private async artNext() {
    if (this.artHist.forward()) { this.requestUpdate(); return; }
    const raw = config.art;
    const pick = this.artPick;
    if (!raw || !pick || this.artStepping) return;
    this.artStepping = true;
    try {
      const a = { ...raw, style: normalizeStyle(raw.style) };
      const p = this.artProvider(a.source);
      if (this.artCands?.slot !== pick.slot) {
        // After a reload only the stored pick is known: one list for this period, then it's cached.
        const ids = await p.list(a.style).catch(() => [] as string[]);
        if (!ids.length) return;
        const at = ids.indexOf(this.artShown?.id ?? '');
        this.artCands = { slot: pick.slot, c: { ids, pos: at >= 0 ? at : pickIndex(pick.slot, a.style, ids.length) } };
      }
      const art = await nextCandidate(p, this.artCands.c, this.artLoads);
      if (art) { this.artHist.push(art); this.requestUpdate(); }
    } finally { this.artStepping = false; }
  }

  /** Swipe right: back in this session's history, else a small nudge (none with reduced motion). */
  private artBack() {
    if (this.artHist.back()) { this.requestUpdate(); return; }
    this.artBump++;
  }

  /** The rail's sections, in order (Rooms and Calendar only when they exist). */
  private get sections(): Array<[View, string, string]> {
    const h = this.hass!;
    return [
      ['now', 'Now', mdiHomeOutline],
      ...(house(h).floors.length ? [['rooms', 'Rooms', mdiSofaOutline] as [View, string, string]] : []),
      ['climate', 'Climate', mdiThermometer],
      ...(house(h).calendars.length ? [['calendar', 'Calendar', mdiCalendarMonthOutline] as [View, string, string]] : []),
      ['security', 'Security', mdiShieldHomeOutline],
      ['media', 'Media', mdiMusicNote],
    ];
  }

  /** Swipe left: the next section; right: the previous one. Stops at the ends. */
  private swipeSection(dir: 'left' | 'right') {
    const list = this.sections.map(([v]) => v);
    const i = list.indexOf(this.view);
    const next = list[i + (dir === 'left' ? 1 : -1)];
    if (i < 0 || !next) return;
    this.go(next);
    this.swipeIn = `swipe-${dir === 'left' ? 'l' : 'r'}${this.swipeN++ % 2}`;
  }

  private get kidSafe(): boolean {
    return kidUser(this.hass) && !this.adultActive;
  }

  /** Adult mode lasts while someone keeps touching the screen (grownUpSeconds of idle ends it). */
  private get adultActive(): boolean {
    const limit = (window as any).__DASH_ADULT_MS__ ?? config.grownUpSeconds * 1000; // dev harness can shorten it
    return this.adultBy !== null && Date.now() - this.lastReal <= limit;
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

  /** One step up or down; sent once the taps stop. A range (heat_cool) moves one end and sends both. */
  private nudge(c: ClimateVM, dir: 1 | -1, end?: 'low' | 'high') {
    const key = end ? `${c.entity}|${end}` : c.entity;
    const cur = this.targets[key] ?? (end ? c[end] : c.target) ?? 20;
    let next = Math.min(c.max, Math.max(c.min, Math.round((cur + dir * c.step) * 10) / 10));
    if (end) { // keep the ends apart by at least one step
      const other = this.targets[`${c.entity}|${end === 'low' ? 'high' : 'low'}`] ?? c[end === 'low' ? 'high' : 'low'];
      if (other != null) next = end === 'low' ? Math.min(next, other - c.step) : Math.max(next, other + c.step);
    }
    this.targets = { ...this.targets, [key]: next };
    clearTimeout(this.sendTimers[c.entity]);
    this.sendTimers[c.entity] = window.setTimeout(async () => {
      const keys = end ? [`${c.entity}|low`, `${c.entity}|high`] : [c.entity];
      await this.call('climate', 'set_temperature', c.entity, end
        ? { target_temp_low: this.targets[keys[0]] ?? c.low, target_temp_high: this.targets[keys[1]] ?? c.high }
        : { temperature: next });
      window.setTimeout(() => { const t = { ...this.targets }; for (const k of keys) delete t[k]; this.targets = t; }, 4_000);
    }, 900);
  }

  // ---------- idle, sheets, freshness ----------

  /** The idle clock, every 5 s: close a forgotten sheet; reload to a newer install. */
  private idleTick() {
    this.arrTick();
    const idle = Date.now() - this.lastReal;
    if (this.adultBy !== null && (!this.adultActive || this.sleeping || this.artOn)) this.lock();
    const sheetIdle = Date.now() - activeAt(this.lastReal, this.preview?.sinceReal ?? null, Date.now()); // a playing trailer counts as activity
    if (this.sheet && sheetIdle > SHEET_IDLE_MS) this.closeSheet();
    const quiet = (window as any).__DASH_IDLE_MS__ ?? RELOAD_IDLE_MS; // dev harness can shorten it
    if (this.newer && idle > quiet && !this.sheet && !this.updating) reloadTo(this.newer);
  }

  /** Is a newer release installed on the server than the one running here? */
  private async checkFresh() {
    if (/-dev$/.test(__DASH_VERSION__) && !(window as any).__DASH_SERVED__) return;
    const url = import.meta.url.split('?')[0]; // this file: /local/family-dash/dash.js
    const v = await served(url);
    const running = (window as any).__DASH_RUNNING__ ?? __DASH_VERSION__; // dev harness
    if (v && isNewer(v, running)) { this.newer = v; this.idleTick(); }
  }

  private openSheet(s: Sheet, e?: Event) {
    this.opener = (e?.currentTarget as HTMLElement | undefined) ?? undefined;
    this.showAll = false;
    this.camLive = true;
    this.preview = null;
    this.sheet = s;
    if (s.kind === 'camera') this.startCam(s.id);
  }

  /** The trailer closed (Close, Esc, backdrop or its end): the sheet stays, focus goes back to Preview. */
  private closePreview = () => {
    if (!this.preview) return;
    this.preview = null;
    // The end of a trailer is not a touch, so count it as one: without this, a long trailer's idle time is already used up
    // and the sheet (2 min) or the night clock would go a few seconds after the sheet comes back.
    this.lastTouch = this.now.getTime();
    this.lastReal = Date.now();
    this.updateComplete.then(() => requestAnimationFrame(() => this.renderRoot.querySelector<HTMLElement>('.previewbtn')?.focus())); // queried: after a PIN the tapped button was rebuilt
  };

  private closeSheet = () => {
    if (this.sheet?.kind === 'pin') { this.pad = null; this.padThen = null; }
    this.sheet = null;
    this.preview = null;
    const o = this.opener;
    this.opener = undefined;
    if (o?.isConnected) requestAnimationFrame(() => o.focus());
  };

  private go(v: View) {
    this.view = v;
    this.sheet = null;
    this.preview = null;
    this.swipeIn = '';
    if (v === 'media') this.arrTick(true);
  }

  /** Grown-ups (and anyone not on the kid-safe profile) can add and delete events. */
  private get canWrite(): boolean { return !this.kidSafe; }

  private writable(flag: number) {
    const h = this.hass!;
    return house(h).calendars.filter((c) => !isUnavailable(h.states[c.entity]) && (Number(h.states[c.entity]?.attributes.supported_features ?? 0) & flag));
  }

  private openAdd(e?: Event) {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const today = dayKey(this.now, tz);
    const hr = Math.min(22, hour24(this.now, tz) + 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    const cals = this.writable(CAN_CREATE);
    const date = this.calDay && this.calDay >= today ? this.calDay : today;
    this.draft = {
      title: '', calendar: (cals.find((c) => c.entity === this.calLast) ?? cals[0])?.entity ?? '', allDay: false, date, endDate: date,
      start: `${pad(hr)}:00`, end: `${pad(hr + 1)}:00`, location: '', notes: '', error: '', busy: false,
    };
    this.openSheet({ kind: 'add' }, e);
  }

  private canEdit(ev: CalEvent): boolean {
    return this.canWrite && !!ev.uid && this.writable(CAN_UPDATE).some((c) => c.entity === ev.calendar);
  }

  private openEdit(ev: CalEvent, e?: Event) {
    this.draft = { ...eventToFields(ev, this.hass!.config.time_zone), error: '', busy: false, editing: ev };
    this.openSheet({ kind: 'add' }, e);
  }

  private async saveDraft() {
    const d = this.draft!;
    const fail = (error: string) => { this.draft = { ...d, error, busy: false }; };
    const bad = fieldsError(d);
    if (bad) return fail(bad);
    const h = this.hass!;
    const ev = d.editing;
    this.draft = { ...d, busy: true, error: '' };
    try {
      if (ev) await h.callWS(updateMessage(ev, d, h.config.time_zone));
      else {
        await h.callService('calendar', 'create_event', { entity_id: d.calendar, ...createData(d) });
        this.calLast = d.calendar;
        this.saveCal();
      }
    } catch (err) {
      return fail(`Couldn’t ${ev ? 'save' : 'add'} it: ${String((err as { message?: string })?.message ?? 'Home Assistant refused').slice(0, 100)}`);
    }
    this.draft = null;
    this.closeSheet();
    this.loadCalendar(true);
    await this.loadEvents();
    if (ev) this.reopenEdited(ev, d);
  }

  /** After an edit: show the event again, as it is now, if it's still in the days we have. */
  private async reopenEdited(ev: CalEvent, d: Draft) {
    const tz = this.hass!.config.time_zone;
    const from = d.date;
    const list = await this.fetchEvents(from, addDays(d.endDate, 1)).catch(() => [] as CalEvent[]);
    const same = (x: CalEvent) => x.calendar === ev.calendar && x.uid === ev.uid && (!ev.recurrenceId || dayKey(x.start, tz) === from);
    const now = list.find(same);
    if (now && !this.sheet) this.openSheet({ kind: 'event', ev: now });
  }

  private async deleteEvent(ev: CalEvent) {
    try {
      await this.hass!.callWS({ type: 'calendar/event/delete', entity_id: ev.calendar, uid: ev.uid, ...(ev.recurrenceId ? { recurrence_id: ev.recurrenceId } : {}) });
      this.closeSheet();
      this.loadEvents();
      this.loadCalendar(true);
    } catch {
      this.closeSheet();
      this.error = `Couldn’t delete “${eventTitle(this.hass!, ev)}”`;
    }
  }

  /** Dimming by slide: show the level at once, send at most ~4 a second, and always the last. */
  private dim(entity: string, pct: number, final: boolean, start = pct) {
    this.slideFrom[entity] ??= { start, sent: false };
    this.sliding = { ...this.sliding, [entity]: pct };
    const send = () => {
      this.slideSent[entity] = Date.now();
      this.slideFrom[entity].sent = true;
      this.pending = { ...this.pending, [entity]: pct > 0 ? 'on' : 'off' };
      if (pct > 0) this.call('light', 'turn_on', entity, { brightness_pct: pct });
      else this.call('light', 'turn_off', entity);
    };
    if (final) {
      send();
      delete this.slideFrom[entity];
      window.setTimeout(() => { const s = { ...this.sliding }; delete s[entity]; this.sliding = s; }, 1_500);
      window.setTimeout(() => { if (this.pending[entity]) { const p = { ...this.pending }; delete p[entity]; this.pending = p; } }, 6_000);
    } else if (Date.now() - (this.slideSent[entity] ?? 0) > 250) send();
  }

  /** A slide the browser cancelled: drop the live level, and if a step already went out, send the old one back. */
  private undim(entity: string) {
    const from = this.slideFrom[entity];
    delete this.slideFrom[entity];
    const s = { ...this.sliding }; delete s[entity]; this.sliding = s;
    if (!from?.sent) return;
    this.slideSent[entity] = Date.now();
    if (from.start > 0) this.call('light', 'turn_on', entity, { brightness_pct: from.start });
    else this.call('light', 'turn_off', entity);
  }

  private setMode(c: ClimateVM, mode: string) {
    this.pending = { ...this.pending, [c.entity]: mode };
    this.call('climate', 'set_hvac_mode', c.entity, { hvac_mode: mode });
    window.setTimeout(() => { if (this.pending[c.entity]) { const p = { ...this.pending }; delete p[c.entity]; this.pending = p; } }, 6_000);
  }

  private lock = () => { this.adultBy = null; if (this.sheet?.kind === 'pin') this.closeSheet(); };

  // ---------- PINs (frontend user data of the signed-in user) ----------

  private async loadPins() {
    if (!kidUser(this.hass)) return;
    const seq = this.pinSeq;
    try {
      const r = await this.hass!.callWS<{ value?: unknown } | null>({ type: 'frontend/get_user_data', key: PIN_KEY });
      if (seq === this.pinSeq) this.pins = parseRecord(r?.value); // a save since then wins
      this.pinsErr = false;
    } catch { this.pins = this.pins ?? null; this.pinsErr = !this.pins; } // older HA: no PINs, the hold still works
  }

  private async savePins(r: PinRecord): Promise<boolean> {
    this.pinSeq++;
    this.pins = r;
    try { await this.hass!.callWS({ type: 'frontend/set_user_data', key: PIN_KEY, value: r }); return true; } catch { return false; }
  }

  /** An admin's PIN controls changed: the tablet opens its own setup window, or clears its PINs once. */
  private async onPinAdmin(a: PinAdmin) {
    this.pinAdmin = a;
    if (!kidUser(this.hass)) return;
    this.setupWin = setupWindow(a, this.setupWin, Date.now());
    if (a.reset && a.reset.id !== this.pins?.resetSeen) {
      await this.loadPins();
      const next = this.pins && applyReset(a, this.pins);
      if (next) { await this.savePins(next); if (this.pad?.step === 'enter') this.pad = { ...this.pad, step: 'nopin', digits: '' }; }
    }
  }

  /** PIN setup is open on this tablet (an admin allowed it, 10 minutes by the tablet's clock). */
  private get setupOpen(): boolean { return kidUser(this.hass) && Date.now() < this.setupWin.until; }

  private setupLeft(): string {
    const s = Math.max(0, Math.ceil((this.setupWin.until - Date.now()) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  /** Admins (house Settings): open or close PIN setup on the tablet, or clear its PINs. Read, merge, write. */
  private async pinAdminWrite(change: 'open' | 'close' | 'reset') {
    const h = this.hass!;
    this.setMsgAt = 'pins';
    try {
      const got = await h.callWS<{ value?: unknown } | null>({ type: 'frontend/get_system_data', key: PIN_ADMIN_KEY });
      const cur = parseAdmin(got?.value);
      const now = Date.now();
      const value: PinAdmin = change === 'reset' ? { ...cur, reset: { id: newId(), at: now } }
        : { ...cur, setup: { nonce: newId(), at: now, forMs: change === 'open' ? SETUP_MS : 0 } };
      await h.callWS({ type: 'frontend/set_system_data', key: PIN_ADMIN_KEY, value });
      this.pinAdmin = value;
      this.setMsg = change === 'open' ? 'PIN setup is open on the tablet for 10 minutes.'
        : change === 'close' ? 'PIN setup is closed.' : 'The tablet’s PINs are cleared.';
    } catch { this.setMsg = 'Not changed: Home Assistant refused it.'; }
  }

  /** A name on Now: that adult's PIN pad; otherwise say why not, never nothing. */
  private tapPerson(e: Event, entity: string | undefined, name: string) {
    const h = this.hass!;
    if (!kidUser(h)) {
      this.pad = { step: 'info', person: '', digits: '', first: '', busy: false,
        msg: `You’re signed in as ${h.user?.name ?? 'a grown-up'}, so everything is already unlocked. Adult mode is for the kid-safe tablet.` };
      this.openSheet({ kind: 'pin' }, e);
      return;
    }
    const list = adults(h);
    if (!this.kidSafe || !list.length || (entity && list.some((a) => a.id === entity))) { this.openPad(e, entity); return; }
    this.openPad(e);
    this.pad = { ...this.pad!, step: 'pick', person: '', msg: `${name} has no Home Assistant login for a PIN.` };
  }

  /** The PIN pad; `person` (a tapped name on Now) skips the "who's unlocking?" step. */
  private openPad(e?: Event, person?: string) {
    const list = adults(this.hass!);
    const manage = !this.kidSafe;
    this.padThen = null;
    const one = person && list.some((a) => a.id === person) ? person : list.length === 1 ? list[0].id : '';
    this.pad = { step: manage ? 'manage' : one ? 'enter' : 'pick', person: '', digits: '', first: '', msg: '', busy: false };
    if (!manage && one) this.pickAdult(one);
    this.openSheet({ kind: 'pin' }, e);
    this.loadPins(); // another tablet may have changed them
  }

  private pickAdult(id: string) {
    const has = !!this.pins?.pins[id];
    this.pad = { ...this.pad!, person: id, digits: '', first: '', msg: '', step: has ? 'enter' : this.setupOpen ? 'new' : 'nopin' };
  }

  private padKey(k: string) {
    const p = this.pad;
    if (!p || p.busy || !['enter', 'new', 'confirm'].includes(p.step)) return;
    if (p.step === 'enter' && this.pins && lockedFor(this.pins, Date.now())) return;
    if (k === 'back') { this.pad = { ...p, digits: p.digits.slice(0, -1), msg: '' }; return; }
    if (!/^\d$/.test(k) || p.digits.length >= PIN_LEN) return;
    const digits = p.digits + k;
    this.pad = { ...p, digits, msg: '' };
    if (digits.length === PIN_LEN) window.setTimeout(() => this.padDone(digits), 120); // let the last dot show
  }

  private async padDone(digits: string) {
    const p = this.pad;
    if (!p) return;
    const rec = this.pins ?? emptyRecord();
    if (p.step === 'enter') {
      this.pad = { ...p, busy: true };
      if (verifyPin(digits, rec.pins[p.person])) {
        if (rec.lock.fails) await this.savePins(succeeded(rec)); else this.pins = rec;
        this.pad = null;
        this.lastReal = Date.now();
        this.adultBy = p.person;
        const then = this.padThen;
        this.closeSheet();
        then?.(true);
        return;
      }
      const next = failed(rec, Date.now());
      await this.savePins(next);
      const wait = lockedFor(next, Date.now());
      this.pad = { ...p, digits: '', busy: false, msg: wait ? '' : 'Wrong PIN. Try again.' };
    } else if (p.step === 'new') {
      this.pad = { ...p, step: 'confirm', first: digits, digits: '', msg: '' };
    } else if (p.step === 'confirm') {
      if (digits !== p.first) { this.pad = { ...p, step: 'new', first: '', digits: '', msg: 'Those didn’t match. Start again.' }; return; }
      this.pad = { ...p, busy: true };
      const ok = await this.savePins(succeeded(setPin(rec, p.person, hashPin(digits))));
      if (!ok) { this.pad = { ...p, step: 'new', first: '', digits: '', busy: false, msg: 'Couldn’t save the PIN. Try again.' }; return; }
      const name = adults(this.hass!).find((a) => a.id === p.person)?.name ?? '';
      if (this.kidSafe) { this.lastReal = Date.now(); this.adultBy = p.person; this.pad = null; const then = this.padThen; this.closeSheet(); then?.(true); }
      else this.pad = { step: 'manage', person: '', digits: '', first: '', busy: false, msg: `PIN saved for ${name}.` };
    }
  }

  private async clearAdultPin(id: string) {
    const name = adults(this.hass!).find((a) => a.id === id)?.name ?? '';
    const ok = await this.savePins(clearPin(this.pins ?? emptyRecord(), id));
    this.pad = { ...this.pad!, msg: ok ? `PIN cleared for ${name}.` : 'Couldn’t save. Try again.' };
  }

  /**
   * The way out to Home Assistant on the wall tablet: only where HA hides its
   * sidebar (the user's "Always hide the sidebar", HA kiosk mode, or a narrow
   * window). Phones keep the menu button in the header.
   */
  private get showExit(): boolean {
    const h = this.hass!;
    return !this.phone && (h.dockedSidebar === 'always_hidden' || !!h.kioskMode || this.narrow);
  }

  private exit = () => armExit({ kid: kidUser(this.hass), from: this });

  /** Sleep now: the Night clock (or art by day, when it's on). Ends adult mode and closes sheets (and their camera streams). */
  private sleep = () => {
    this.adultBy = null;
    this.pad = null;
    if (this.sheet) this.closeSheet();
    this.sleepNow = true;
    if (this.artOn) this.ensureArt();
  };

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
    const nav = this.sections;
    return html`<div class="shell">
      <nav class="rail" aria-label="Sections">
        ${nav.map(([v, label, ic]) => html`<button aria-current=${this.view === v ? 'page' : 'false'} @click=${() => this.go(v)}>${icon(ic)}${label}</button>`)}
        <span class="spacer"></span>
        ${this.settingsMode !== 'hidden' ? html`<button class="gear" aria-label="Settings" @click=${(e: Event) => this.openSettings(e)}>${icon(mdiCogOutline)}Settings</button>` : nothing}
        <button class="grade" @click=${this.cycleGrade} aria-label=${this.grade === 'day' ? 'Switch to evening colours' : 'Switch to day colours'}>
          ${icon(this.grade === 'day' ? mdiWeatherNight : mdiWeatherSunny)}${this.grade === 'day' ? 'Dim' : 'Bright'}
        </button>
        ${kidUser(this.hass) && !this.phone ? html`<button class="sleep" aria-label="Sleep: show the clock now" @click=${this.sleep}>${icon(mdiPowerSleep)}Sleep</button>` : nothing}
        ${!this.showExit ? nothing : kidUser(this.hass)
          ? (this.kidSafe ? nothing : html`<button class="exit" aria-label="Exit to the Home Assistant menu" @click=${this.exit}>${icon(mdiExitToApp)}Exit</button>`)
          : html`<hold-button class="exit" label="Exit" spoken="Open the Home Assistant menu, hold 4 seconds" duration="4000"
          .icon=${mdiExitToApp} @confirm=${this.exit}></hold-button>`}
      </nav>
      <main class="enter ${this.view} ${this.swipeIn} ${this.kidSafe || !kidUser(this.hass) ? '' : 'is-adult'}">
        ${this.renderAdultBar()}
        ${this.view === 'now' ? this.renderNow() : this.view === 'rooms' ? this.renderRooms() : this.view === 'climate' ? this.renderClimate()
          : this.view === 'calendar' ? this.renderCalendar() : this.view === 'media' ? this.renderMedia() : this.renderSecurity()}
      </main>
      <div class="ver" aria-hidden="true">${__DASH_VERSION__}</div>
      ${this.sleeping ? this.renderNight() : this.artOn ? this.renderArt() : nothing}
      ${this.renderSheet()}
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

  /** Art mode: the painting, small credits, an optional corner clock; drifts a few px against burn-in. */
  private renderArt(): TemplateResult {
    const h = this.hass!;
    const a = config.art!;
    const pick = this.artShown;
    const c = clock(this.now, h.config.time_zone);
    const drift = this.now.getMinutes() % 6;
    return html`<div class="artmode ${this.artBump ? `bump${this.artBump % 2}` : ''}" role="dialog" aria-label="Art. Tap to wake. Swipe for another painting." style="--dx:${drift * 3}px;--dy:${drift * 2}px">
      ${pick ? html`<img referrerpolicy="no-referrer" class="painting ${a.fit === 'cover' ? 'cover' : ''}" src=${pick.url} alt=${pick.title}>
        ${a.details === false ? nothing : html`<div class="artcap"><b>${pick.title}</b>${pick.artist ? html` · ${pick.artist}` : nothing}<small>${pick.credit}</small></div>`}` : nothing}
      ${a.clock || !pick ? html`<div class="artclock num ${pick ? '' : 'big'}">${c.time}<small>${c.ampm}</small></div>` : nothing}
      ${!pick ? html`<div class="artwhy">Art mode: ${this.artWhy || 'loading a painting…'}</div>` : nothing}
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
          ${ppl.map((p) => {
            const inner = html`<div class="av" style="background-color:${p.color};${p.picture ? `background-image:url('${p.picture}')` : ''}">${p.picture ? '' : p.initial}</div>
              <span>${p.name}</span>${p.where ? html`<small>${p.where}</small>` : nothing}`;
            // Tap your name for adult mode. Every name answers: the pad says what to do when it can't unlock.
            return html`<button class="person ${p.away ? 'away' : ''}" style="--ring:${p.color}" aria-label=${`${p.name}: adult mode`} @click=${(e: Event) => this.tapPerson(e, p.entity, p.name)}>${inner}</button>`;
          })}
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

  /**
   * Everything the strip could say, most urgent first: alerts (appliance trouble
   * included), running appliances (least time left first), done ones, the update,
   * then batteries and chores.
   */
  private stripItems(): AlertVM[] {
    const h = this.hass!;
    const base = alerts(h, this.now, this.events, new Set(this.calHidden));
    const urgent = base.filter((a) => a.level === 'alert');
    // The appliances card on Now shows running and done; the strip keeps only appliance alerts.
    const appl = house(h).appliances.length ? [] : applianceChips(h, this.now).filter((c) => !urgent.some((u) => u.id === c.id));
    const up = this.availableUpdate;
    const update: AlertVM[] = this.updating ? [{ id: 'update', level: 'info', icon: mdiUpdate, title: this.updating }]
      : up ? [{ id: 'update', level: 'info', icon: mdiUpdate, title: `Update ${up} ready`, detail: `You have ${__DASH_VERSION__}. Signed by you.`, action: { label: 'Hold to update', hold: true, domain: '', service: '', entity: up } }] : [];
    // Installs from before v0.10.0 have the old loader, which re-downloads dash.js every 10 minutes.
    const loader: AlertVM[] = h.user?.is_admin && (window as any).__FD_LOADER__ !== 2 && !this.loaderHintSeen
      ? [{ id: 'loader', level: 'info', icon: mdiUpdate, title: 'Re-run the installer to turn on caching', detail: 'Or copy loader.js from the release to www/family-dash. Reloads then skip the full download. Tap to hide.' }] : [];
    const tz = h.config.time_zone;
    const arrDown: AlertVM[] = (['sonarr', 'radarr'] as ArrApp[]).filter((a) => isDown(this.arrHealth[a]) && arrSetup(h)[a] === 'ready').map((a) => ({
      id: `arr:${a}`, level: 'info', icon: mdiTelevisionOff, title: this.arrHealth[a]!.msg,
      detail: `${a === 'sonarr' ? 'TV' : 'Movies'} may be out of date · since ${atTime(this.arrHealth[a]!.since, tz)}`,
    }));
    const err: AlertVM[] = this.error ? [{ id: 'err', level: 'alert', icon: mdiLightbulbOutline, title: this.error, detail: 'Try again in a moment' }] : [];
    return [...err, ...urgent, ...appl, ...update, ...arrDown, ...base.filter((a) => a.level !== 'alert'), ...loader];
  }

  private renderChip(a: AlertVM): TemplateResult {
    if (a.id === 'loader') {
      return html`<button class="chip ${a.level}" @click=${() => { this.loaderHintSeen = true; try { localStorage.setItem(LOADER_HINT_KEY, '1'); } catch { /* ignore */ } }}>
        ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span></button>`;
    }
    if (a.id === 'batteries') {
      return html`<button class="chip ${a.level} more" @click=${(e: Event) => this.openSheet({ kind: 'batteries' }, e)} aria-label=${`${a.title}: show all batteries`}>
        ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span>${icon(mdiChevronRight, 'i chev')}</button>`;
    }
    if (a.appliance && !a.action) {
      return html`<button class="chip ${a.level} more" @click=${(e: Event) => this.openSheet({ kind: 'appliance', id: a.appliance! }, e)}>
        ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span>${icon(mdiChevronRight, 'i chev')}</button>`;
    }
    return html`<div class="chip ${a.level}">
      ${icon(a.icon)}<b>${a.title}</b><span class="d">${a.detail ?? ''}</span>
      ${a.action ? html`<hold-button label=${a.action.label} @confirm=${() => (a.id === 'update' ? this.applyUpdate(a.action!.entity) : this.call(a.action!.domain, a.action!.service, a.action!.entity))}></hold-button>` : nothing}
    </div>`;
  }

  private renderStrip(): TemplateResult {
    const list = this.stripItems();
    if (!list.length) return html`<div class="allclear" role="status"><i></i>All clear: doors, water and batteries are fine.</div>`;
    // Three chips at most; on overflow the third says "+N more" and opens the whole list.
    const shown = list.length > 3 ? list.slice(0, 2) : list;
    const more = list.length - shown.length;
    return html`<div class="strip" role="status">
      ${shown.map((a) => this.renderChip(a))}
      ${more ? html`<button class="chip info more smore" @click=${(e: Event) => this.openSheet({ kind: 'strip' }, e)} aria-label=${`${more} more notices`}>
        ${icon(mdiBellOutline)}<b>+${more} more</b><span class="d">${list.slice(2).map((a) => a.title).join(' · ')}</span>${icon(mdiChevronRight, 'i chev')}</button>` : nothing}
    </div>`;
  }

  /** Calendars hidden in the Calendar view (this screen only) are hidden on Now and in the strip too. */
  private shownCal = (ev: CalEvent) => !this.calHidden.includes(ev.calendar);
  private get shownEvents(): CalEvent[] { return this.events.filter(this.shownCal); }

  private renderAgenda(): TemplateResult {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const { offline } = calendarsAvailable(h);
    const upcoming = this.shownEvents.filter((e) => e.end.getTime() > this.now.getTime() || dayOffset(e.start, this.now, tz) === 0);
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
      return html`<button class="ev ${past ? 'past' : ''}" @click=${(ev: Event) => this.openSheet({ kind: 'event', ev: e }, ev)}>
        ${e.allDay ? html`<div class="when allday">All day</div>` : html`<div class="when num">${t.time}<small>${t.ampm}</small></div>`}
        <div class="what"><b>${eventTitle(h, e)}</b>${e.location ? html`<span>${e.location}</span>` : nothing}</div>
        ${e === next && mins <= 180 ? html`<span class="pill">In ${mins} min</span>` : nothing}
        <span class="dot" style="background:${color(e.calendar)}"></span>
      </button>`;
    };

    let lastDay = '';
    return html`<section class="card agenda" aria-labelledby="ag">
      <div class="hd"><button class="hdlink" @click=${() => this.go('calendar')} aria-label="Today: open the calendar"><h2 id="ag">Today</h2>${icon(mdiChevronRight, 'i chev')}</button><span>${allToday.length ? `${allToday.length} on the calendar` : ''}</span></div>
      ${todays.length ? todays.map(row) : html`<div class="empty"><b>Nothing on the calendar today</b><span>${this.calHidden.length ? 'Some calendars are hidden.' : 'Enjoy the quiet.'}</span></div>`}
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
        ${list.map((c) => html`<button class="wcell" aria-label=${`${c.name}: ${c.current}°, open`}
          @click=${(e: Event) => this.openSheet({ kind: 'device', id: c.entity, name: c.name }, e)}>
          <span class="n">${c.name}</span>
          <span class="v">${icon(mdiFire, `i flame ${c.heating ? '' : 'idle'}`)}<b class="c num">${c.current}°</b>
          <span class="tg num">${c.off ? 'Off' : c.target != null ? `→ ${c.target}°` : c.low != null && c.high != null ? `${c.low}–${c.high}°` : ''}</span></span>
        </button>`)}
      </div>
    </section>`;
  }

  private renderForecast(): TemplateResult {
    const tz = this.hass!.config.time_zone;
    const hrs = (this.hourly ?? []).filter((f) => Date.parse(f.datetime) > this.now.getTime() - 30 * 60_000).slice(0, 8);
    const more = (this.hourly?.length ?? 0) > hrs.length || (this.daily?.length ?? 0) > 1;
    const unit = this.rainUnit;
    const wet = hrs.some((f) => (rain(f.precipitation, unit, 'hour')?.drops ?? 0) > 0); // a drops row only when rain is coming
    return html`<section class="card fc ${more ? 'link' : ''}" aria-labelledby="fc" @click=${more ? (e: Event) => this.openSheet({ kind: 'forecast' }, e) : nothing}
      role=${more ? 'button' : nothing} tabindex=${more ? '0' : nothing} @keydown=${more ? (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.openSheet({ kind: 'forecast' }, e); } } : nothing}>
      <div class="hd"><h2 id="fc">Next hours</h2>${more ? html`<span>${icon(mdiChevronRight, 'i chev')}</span>` : nothing}</div>
      ${this.hourly === null ? html`<div class="hours" style="min-height:76px"></div>`
        : hrs.length ? html`<div class="hours">${hrs.map((f) => {
          const d = new Date(f.datetime);
          const hr = hour24(d, tz);
          const wi = weatherInfo(f.condition, hr < 7 || hr >= 17);
          const r = wet ? rain(f.precipitation, unit, 'hour') : null;
          return html`<div><span>${shortHour(d, tz)}</span>${icon(wi.icon)}<b class="num">${round(f.temperature)}°</b>
            ${wet ? html`<i class="drops" role=${r?.drops ? 'img' : nothing} aria-label=${r?.drops ? r.label : nothing} title=${r?.drops ? r.label : nothing}>${r?.drops ? this.drops(r.drops, false) : nothing}</i>` : nothing}</div>`;
        })}</div>`
        : html`<p class="muted">The forecast isn’t available right now.</p>`}
    </section>`;
  }

  /** A card's tiles, cut to `rows` rows when the column is short; the last place then opens all of them. */
  private fitted<T>(list: T[], rows: number | null): { shown: T[]; more: number } {
    if (rows === null || list.length <= rows * 3) return { shown: list, more: 0 };
    const shown = list.slice(0, rows * 3 - 1);
    return { shown, more: list.length - shown.length };
  }

  private moreTile(n: number, what: string, kind: 'scenes' | 'lights'): TemplateResult {
    return html`<button class="tile moret" aria-label=${`${n} more ${what}: show all`} @click=${(e: Event) => this.openSheet({ kind }, e)}>
      ${icon(mdiChevronDown)}<span>${n} more</span></button>`;
  }

  private sceneTile(s: { entity: string; name: string }): TemplateResult {
    return html`<button class="tile ${this.pending[s.entity] ? 'recent' : ''}" title=${s.name} aria-label=${s.name} @click=${() => this.runScene(s.entity)}>
      ${icon(mdiPalette)}<span class="two">${s.name}</span>
    </button>`;
  }

  private renderScenes(full = false): TemplateResult {
    const list = scenes(this.hass!).filter((s) => !s.unavailable);
    const { shown, more } = this.fitted(list, full ? null : this.sceneRows);
    const grid = html`<div class="grid3">${shown.map((s) => this.sceneTile(s))}${more ? this.moreTile(more, 'scenes', 'scenes') : nothing}</div>`;
    if (full) return grid;
    return html`<section class="card scenes" aria-labelledby="sc">
      <div class="hd"><h2 id="sc">Scenes</h2></div>${grid}
    </section>`;
  }

  private renderLights(full = false): TemplateResult {
    const list = lights(this.hass!);
    const onCount = list.filter((l) => (this.pending[l.entity] ?? (l.on ? 'on' : 'off')) === 'on').length;
    const { shown, more } = this.fitted(list, full ? null : this.lightRows);
    const grid = html`<div class="grid3 lights-grid">${shown.map((l) => this.renderToggle(l.entity, l.name))}${more ? this.moreTile(more, 'lights', 'lights') : nothing}</div>`;
    if (full) return grid;
    return html`<section class="card lights" aria-labelledby="li">
      <div class="hd"><h2 id="li">Lights</h2><span>${onCount} on</span></div>${grid}
    </section>`;
  }

  /** Every appliance at a glance, like the forecast hours: amber while running, red when it needs a grown-up. */
  private renderAppliancesNow(): TemplateResult | typeof nothing {
    const h = this.hass!;
    if (!house(h).appliances.length) return nothing;
    const { shown, more } = nowAppliances(h, this.now, this.phone ? 4 : 6);
    const cell = (v: ApplianceVM) => {
      const problem = v.status === 'attention';
      const state = v.status === 'running' && v.minutes == null ? 'On' : v.line;
      return html`<button class="acell ${v.status}" aria-label=${`${v.name}: ${v.line}`} title=${`${v.name}: ${v.line}`}
        @click=${(e: Event) => this.openSheet({ kind: 'appliance', id: v.id }, e)}>
        <span class="an">${v.name}</span>
        <span class="ai">${icon(applianceIcon(v.kind, problem))}${problem && applianceIcon(v.kind, true) === APPLIANCE_ICON[v.kind] ? html`<b class="bang">!</b>` : nothing}</span>
        <b class="as num">${v.status === 'done' ? html`${icon(mdiCheck, 'i ok')}Done` : state}</b>
      </button>`;
    };
    return html`<section class="card appl-now" aria-labelledby="ap">
      <div class="hd"><h2 id="ap">Appliances</h2></div>
      <div class="acells" style=${`--n:${shown.length + (more ? 1 : 0)}`}>${shown.map(cell)}${more ? html`<button class="acell more" aria-label=${`${more} more appliances`} @click=${(e: Event) => this.openSheet({ kind: 'appliances' }, e)}>
        <span class="an">&nbsp;</span><span class="ai"><b class="plus num">+${more}</b></span><b class="as">More</b></button>` : nothing}</div>
    </section>`;
  }

  private renderNow(): TemplateResult {
    return html`${this.renderHeader()}${this.renderStrip()}
      <div class="cols">
        <div class="col">${this.renderAgenda()}${this.renderWarmth()}</div>
        <div class="col right ${this.nowTight ? 'tight' : ''}">${this.renderAppliancesNow()}${this.renderForecast()}${this.renderScenes()}${this.renderLights()}</div>
      </div>
      ${this.phone && this.settingsMode !== 'hidden' ? html`<button class="setlink" @click=${(e: Event) => this.openSettings(e)}>${icon(mdiCogOutline)}Settings</button>` : nothing}`;
  }

  /** Adult mode on the kid-safe tablet: a yellow bar across the top of every screen. Kid-safe is the quiet default. */
  private renderAdultBar(): TemplateResult | typeof nothing {
    const h = this.hass!;
    if (!kidUser(h) || this.kidSafe) return nothing;
    const who = this.adultBy ? adults(h).find((a) => a.id === this.adultBy)?.name : '';
    return html`<div class="adultbar" role="status">${icon(mdiLockOpenVariant)}<b>${who ? `Adult mode · ${who}` : 'Adult mode'}</b>
      <span class="sub">Locks after ${Math.round(config.grownUpSeconds / 60) || 1} min without a touch</span>
      <button class="abtn" @click=${(e: Event) => this.openPad(e)}>PINs</button>
      <button class="abtn lock" @click=${this.lock}>${icon(mdiLockOutline)}Lock</button></div>`;
  }

  /** The way in on Rooms, Climate, Calendar and Security (on Now, tap your name): the PIN pad, nothing else.
   *  Hidden in adult mode: the bar says it. */
  private renderGrownUp(): TemplateResult {
    const h = this.hass!;
    if (!kidUser(h) || !this.kidSafe) return html``;
    return html`<div class="grown">
      ${this.setupOpen ? html`<span class="setupnote" role="status">PIN setup open · <span class="num">${this.setupLeft()}</span> left</span>` : nothing}
      <button class="gbtn" @click=${(e: Event) => this.openPad(e)} aria-label="Unlock adult mode with a PIN">${icon(mdiDialpad)}PIN</button></div>`;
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
    const caps = d === 'light' ? lightCaps(this.hass!.states[id]) : undefined;
    const lvl = this.sliding[id];
    const pct = lvl ?? (on ? t.brightness : undefined);
    const gesture = {
      long: () => this.openSheet({ kind: 'device', id, name }),
      slide: caps?.dimmable ? (() => {
        const start = on ? t.brightness ?? 100 : 0;
        return { start, change: (p: number, final: boolean) => this.dim(id, p, final, start), revert: () => this.undim(id) };
      })() : undefined,
    };
    return html`<button class="tile light ${on || (lvl ?? 0) > 0 ? 'on' : ''} ${lvl != null ? 'sliding' : ''}" aria-pressed=${on ? 'true' : 'false'} ?disabled=${locked}
      style=${lvl != null ? `--lvl:${lvl}%` : ''}
      @pointerdown=${(e: PointerEvent) => this.gest.down(e, gesture)}
      @contextmenu=${(e: Event) => e.preventDefault()}
      @click=${() => { if (!this.gest.consumed()) this.toggle(id, on); }}>${icon(on || (lvl ?? 0) > 0 ? onIc : off)}<span>${name}${locked ? html`<small>Grown-up</small>`
        : pct != null && (lvl != null || (on && !this.pending[id])) ? html`<small class="num">${pct}%</small>` : nothing}</span></button>`;
  }

  /** A room: on the card, the first few controls (equal-size cards); in its sheet, everything. */
  private renderRoom(r: Room, full = false): TemplateResult {
    const h = this.hass!;
    const c = r.climate ? climateVM(h, r.climate, r.name) : undefined;
    const temp = c && !c.unavailable ? c.current : r.temperature ? round(Number(h.states[r.temperature]?.state)) : null;
    const hum = r.humidity ? round(Number(h.states[r.humidity]?.state)) : null;
    const aq = [r.pm25 ? air(h.states[r.pm25], 'pm25') : null, r.voc ? air(h.states[r.voc], 'voc') : null].filter((a): a is AirVM => !!a);
    const wet = r.leaks.filter((l) => h.states[l.entity]?.state === 'on');
    const playing = r.media.filter((m) => ['playing', 'paused', 'on'].includes(h.states[m.entity]?.state ?? ''));
    const media = r.media.filter((m) => !isUnavailable(h.states[m.entity])).sort((a, b) => Number(playing.includes(b)) - Number(playing.includes(a)));
    // Busy appliances take the first places on a card that is short of room; idle ones come after the switches.
    const apps = r.appliances.map((a) => ({ a, vm: applianceVM(h, a, this.now) }));
    const ctls: Array<Item | { a: Appliance; vm: ApplianceVM }> = [...apps.filter((x) => active(x.vm)), ...r.toggles, ...apps.filter((x) => !active(x.vm))];
    const toggles = full ? ctls : ctls.slice(0, ROOM_TOGGLES);
    // Room for "+N more" on an equal-size card: no media line when controls are cut.
    const shownMedia = full ? media : media.slice(0, ctls.length > ROOM_TOGGLES ? 0 : toggles.length > 2 ? 1 : 2);
    const hidden = ctls.length - toggles.length + media.length - shownMedia.length;
    const readings = html`<span class="rt num">${c?.heating ? icon(mdiFire, 'i flame') : nothing}${temp != null ? `${temp}°` : ''}${hum != null ? html`<em class="hum">${icon(mdiWaterPercent)}${hum}%</em>` : nothing}${aq.map((a) => html`<em class="aq" aria-label=${`${a.kind === 'pm25' ? 'Fine particles (PM2.5)' : 'Volatile organic compounds'} ${a.value} ${a.unit}${a.high ? ', high' : ''}`}>${icon(a.kind === 'pm25' ? mdiBlur : mdiMolecule)}${a.value}${a.high ? html`<small>High</small>` : nothing}</em>`)}</span>`;
    const open = (e: Event) => this.openSheet({ kind: 'room', area: r.area }, e);
    const body = html`
      ${wet.length ? html`<p class="rwarn">${icon(mdiWater)}Water detected</p>` : nothing}
      ${!full && (ctls.length || media.length) ? nothing : r.leaks.filter((l) => !wet.includes(l)).map((l) =>
        html`<p class="rmedia">${icon(mdiWater)}<span><b>${l.name}</b> · ${isUnavailable(h.states[l.entity]) ? 'Offline' : 'Dry'}</span></p>`)}
      ${toggles.length ? html`<div class="rtog ${full ? 'full' : ''}">${toggles.map((t) => ('a' in t ? this.renderAppliance(t.a, t.vm) : this.renderToggle(t.entity, t.name)))}</div>` : nothing}
      ${shownMedia.map((m) => {
        const e = h.states[m.entity];
        const live = playing.includes(m);
        const what = live ? e.attributes.media_title ?? (e.state === 'on' ? 'On' : e.state === 'paused' ? 'Paused' : 'Playing') : e.state === 'idle' ? 'Idle' : 'Off';
        return html`<p class="rmedia ${live ? 'live' : ''}">${icon(mediaKind(e, m.name) === 'device' ? mdiTelevision : mdiSpeaker)}<span><b>${m.name}</b> · ${what}</span></p>`;
      })}
      ${(full || (!ctls.length && !media.length)) && c && !c.unavailable ? html`<p class="muted rnote">${c.off ? 'Heat off' : c.target != null ? `Set to ${c.target}°` : ''}</p>` : nothing}`;
    if (full) return html`<div class="roomsheet"><div class="rsum">${readings}</div>${body}</div>`;
    return html`<section class="card room" aria-label=${r.name}>
      <button class="hd rhead" @click=${open} aria-label=${`${r.name}: everything in the room`}><h2>${r.name}</h2>${readings}</button>
      ${body}
      ${hidden > 0 ? html`<button class="rmore" @click=${open}>+${hidden} more${icon(mdiChevronRight, 'i chev')}</button>` : nothing}
    </section>`;
  }

  /** An appliance tile: what it's doing at a glance; a tap opens everything about it. */
  private renderAppliance(a: Appliance, vm: ApplianceVM): TemplateResult {
    return html`<button class="tile appl ${vm.status}" aria-label=${`${a.name}: ${vm.line}`} @click=${(e: Event) => this.openSheet({ kind: 'appliance', id: a.id }, e)}>
      ${icon(APPLIANCE_ICON[a.kind])}<span>${a.name}<small class="num">${vm.status === 'done' ? html`${icon(mdiCheck, 'i ck')}Done` : vm.line}</small></span></button>`;
  }

  private async runSteps(act: ApplianceAction) {
    for (const st of act.steps) await this.call(st.domain, st.service, st.entity, st.data);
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
    return html`<div class="page-h"><h1>Climate</h1>${this.renderGrownUp()}</div>
      <div class="cgrid">
        ${climates(this.hass!).map((c) => html`<section class="card cc" aria-label=${c.name}><h2>${c.name}</h2>${this.climateBody(c)}</section>`)}
      </div>`;
  }

  /** A thermostat's controls: on the Climate page and in its sheet (from a Warmth cell). Locked in kid-safe mode. */
  private climateBody(c: ClimateVM): TemplateResult {
    const locked = this.kidSafe;
    const mode = this.pending[c.entity] ?? c.mode;
    const off = mode === 'off';
    const range = !off && c.target == null && c.low != null && c.high != null;
    const target = this.targets[c.entity] ?? c.target;
    const stepper = (label: string, value: number | null, end?: 'low' | 'high') => value == null ? nothing : html`<div class="stepper">
      <button aria-label=${`Lower ${c.name}${end ? ` ${label.toLowerCase()}` : ''}`} ?disabled=${locked || value <= c.min} @click=${() => this.nudge(c, -1, end)}>${icon(mdiMinus)}</button>
      <b class="num">${value}°<small>${locked ? 'Locked' : this.targets[end ? `${c.entity}|${end}` : c.entity] != null ? 'Setting…' : label}</small></b>
      <button aria-label=${`Raise ${c.name}${end ? ` ${label.toLowerCase()}` : ''}`} ?disabled=${locked || value >= c.max} @click=${() => this.nudge(c, 1, end)}>${icon(mdiPlus)}</button>
    </div>`;
    const doing = c.heating ? 'Heating' : c.action === 'cooling' ? 'Cooling' : 'Holding';
    return html`<div class="now num">${c.current}°</div>
      <div class="st">${c.unavailable ? 'Offline' : off ? 'Off' : html`${icon(mdiFire, `i flame ${c.heating ? '' : 'idle'}`)}${doing}`}${c.humidity != null && !c.unavailable ? html` · <span class="num">${c.humidity}%</span> humidity` : nothing}</div>
      ${!c.unavailable && c.modes.length > 1 ? html`<div class="modes" role="radiogroup" aria-label=${`${c.name} mode`}>
        ${c.modes.map((m) => html`<button role="radio" aria-checked=${m === mode ? 'true' : 'false'} ?disabled=${locked}
          @click=${() => { if (m !== mode) this.setMode(c, m); }}>${MODE_LABEL[m] ?? m}</button>`)}
      </div>` : nothing}
      ${c.unavailable || off ? nothing : range
        ? html`<div class="range">${stepper('Heat to', this.targets[`${c.entity}|low`] ?? c.low, 'low')}${stepper('Cool to', this.targets[`${c.entity}|high`] ?? c.high, 'high')}</div>`
        : stepper('Target', target)}`;
  }

  // ---------- calendar ----------

  private renderCalendar(): TemplateResult {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const today = dayKey(this.now, tz);
    const cals = house(h).calendars;
    const list = (this.calEvents ?? []).filter(this.shownCal);
    const days = rangeDays(this.calRange, today, this.calMonth);
    /** Events on a day, including ones that started earlier and run into it (end is exclusive). */
    const onDay = (key: string) => list.filter((e) =>
      dayKey(e.start, tz) <= key && key <= dayKey(new Date(Math.max(e.start.getTime(), e.end.getTime() - 1)), tz));
    const color = (id: string) => cals.find((c) => c.entity === id)?.color ?? 'var(--muted)';
    const toggleCal = (id: string) => {
      const hidden = this.calHidden.includes(id) ? this.calHidden.filter((x) => x !== id) : [...this.calHidden, id];
      this.setCal({ hidden: hidden.length >= cals.length ? [] : hidden });
    };
    const add = this.canWrite && this.writable(CAN_CREATE).length
      ? html`<button class="addbtn" @click=${(e: Event) => this.openAdd(e)}>${icon(mdiAdd)}Add event</button>` : nothing;

    const row = (e: CalEvent, key: string) => {
      const t = clock(e.start, tz);
      const cont = !e.allDay && dayKey(e.start, tz) < key;
      return html`<button class="ev" @click=${(ev: Event) => this.openSheet({ kind: 'event', ev: e }, ev)}>
        ${e.allDay ? html`<div class="when allday">All day</div>` : cont ? html`<div class="when allday">Cont.</div>` : html`<div class="when num">${t.time}<small>${t.ampm}</small></div>`}
        <div class="what"><b>${eventTitle(h, e)}</b>${e.location ? html`<span>${e.location}</span>` : nothing}</div>
        <span class="dot" style="background:${color(e.calendar)}"></span>
      </button>`;
    };
    const dayList = (keys: string[], emptyDays: boolean) => {
      const groups = keys.map((k) => [k, onDay(k)] as const).filter(([, evs]) => emptyDays || evs.length);
      if (!groups.length) return html`<div class="empty"><b>Nothing on the calendar</b><span>${this.calHidden.length ? 'Some calendars are hidden.' : 'Enjoy the quiet.'}</span></div>`;
      return html`${groups.map(([k, evs]) => html`<div class="day">${k === today ? 'Today' : k === addDays(today, 1) ? 'Tomorrow' : shortDay(k)}</div>
        ${evs.length ? evs.map((e) => row(e, k)) : html`<p class="muted nothing">Nothing planned</p>`}`)}`;
    };

    let body: TemplateResult;
    if (this.calEvents === null) body = html`<section class="card calbody"><p class="muted">Loading…</p></section>`;
    else if (this.calRange !== 'month') body = html`<section class="card calbody agenda">${dayList(days, this.calRange !== 'week')}</section>`;
    else {
      const first = monthStart(today, this.calMonth);
      const sel = this.calDay || (this.calMonth === 0 ? today : first);
      const inMonth = (k: string) => k.slice(0, 7) === first.slice(0, 7);
      const nav = html`<div class="monthnav">
        <button aria-label="Previous month" @click=${() => this.setCal({ month: this.calMonth - 1 })}>${icon(mdiChevronLeft)}</button>
        <b>${monthLabel(first)}</b>
        <button aria-label="Next month" @click=${() => this.setCal({ month: this.calMonth + 1 })}>${icon(mdiChevronRight)}</button></div>`;
      body = this.phone
        ? html`<section class="card calbody agenda">${nav}${dayList(days.filter(inMonth), false)}</section>`
        : html`<div class="monthwrap">
          <section class="card month">${nav}
            <div class="mgrid7" role="grid" aria-label=${monthLabel(first)}>
              ${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => html`<span class="wd" aria-hidden="true">${d}</span>`)}
              ${days.map((k) => {
                const evs = onDay(k);
                return html`<button role="gridcell" class="mday ${inMonth(k) ? '' : 'out'} ${k === today ? 'today' : ''}" aria-selected=${k === sel ? 'true' : 'false'}
                  aria-label=${`${shortDay(k)}: ${evs.length ? `${evs.length} event${evs.length > 1 ? 's' : ''}` : 'nothing'}`} @click=${() => { this.calDay = k; }}>
                  <span class="num">${Number(k.slice(8))}</span>
                  <span class="dots">${evs.slice(0, 3).map((e) => html`<i style="background:${color(e.calendar)}"></i>`)}</span>
                </button>`;
              })}
            </div>
          </section>
          <section class="card calbody agenda">${dayList([sel], true)}</section>
        </div>`;
    }

    return html`<div class="page-h"><h1>Calendar</h1><div class="pgr">${this.renderGrownUp()}${add}</div></div>
      <div class="calbar">
        <div class="seg" role="tablist" aria-label="Range">${CAL_RANGES.map(([r, label]) => html`<button role="tab" aria-selected=${this.calRange === r ? 'true' : 'false'}
          @click=${() => this.setCal({ range: r })}>${label}</button>`)}</div>
        ${cals.length > 1 ? html`<div class="calchips" role="group" aria-label="Calendars">
          <button class="cchip" aria-pressed=${this.calHidden.length ? 'false' : 'true'} @click=${() => this.setCal({ hidden: [] })}>All</button>
          ${cals.map((c) => html`<button class="cchip" aria-pressed=${this.calHidden.length && !this.calHidden.includes(c.entity) ? 'true' : 'false'}
            @click=${() => (this.calHidden.length ? toggleCal(c.entity) : this.setCal({ hidden: cals.filter((x) => x.entity !== c.entity).map((x) => x.entity) }))}>
            <i style="background:${c.color}"></i>${c.label}</button>`)}
        </div>` : nothing}
      </div>
      ${body}`;
  }

  private sheetAdd(): TemplateResult {
    const d = this.draft;
    if (!d) return html``;
    const set = (patch: Partial<Draft>) => {
      const next = { ...this.draft!, ...patch, error: '' };
      if (patch.date && next.endDate < patch.date) next.endDate = patch.date; // moving the day carries the end along
      this.draft = next;
    };
    const val = (e: Event) => (e.target as HTMLInputElement).value;
    const editing = !!d.editing;
    const cals = editing ? house(this.hass!).calendars.filter((c) => c.entity === d.calendar) : this.writable(CAN_CREATE);
    if (!cals.length) return html`<p class="muted">None of the calendars here can take new events.</p>`;
    const spans = d.endDate !== d.date;
    return html`<form class="addform" @submit=${(e: Event) => { e.preventDefault(); this.saveDraft(); }}>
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
        <button class="save" type="submit" ?disabled=${d.busy}>${editing ? (d.busy ? 'Saving…' : 'Save changes') : d.busy ? 'Adding…' : 'Add event'}</button>
      </div>
    </form>`;
  }

  // ---------- detail sheets ----------

  private renderSheet(): TemplateResult | typeof nothing {
    const s = this.sheet;
    if (!s || !this.hass) return nothing;
    let label = '';
    let body: TemplateResult = html``;
    switch (s.kind) {
      case 'batteries': label = 'Batteries'; body = this.sheetBatteries(); break;
      case 'forecast': label = 'Forecast'; body = this.sheetForecast(); break;
      case 'camera': label = s.name; body = this.sheetCamera(s.id, s.name); break;
      case 'event': label = eventTitle(this.hass!, s.ev); body = this.sheetEvent(s.ev); break;
      case 'add': label = this.draft?.editing ? 'Edit event' : 'New event'; body = this.sheetAdd(); break;
      case 'settings': label = 'Settings'; body = this.sheetSettings(); break;
      case 'scenes': label = 'Scenes'; body = this.renderScenes(true); break;
      case 'lights': label = 'Lights'; body = this.renderLights(true); break;
      case 'appliances': label = 'Appliances'; body = html`<div class="rtog full">${house(this.hass).appliances.map((a) => this.renderAppliance(a, applianceVM(this.hass!, a, this.now)))}</div>`; break;
      case 'show': {
        const vm = this.arrVMs(s.tab).find((x) => x.id === s.id);
        if (!vm) return nothing;
        label = vm.title; body = this.sheetShow(vm); break;
      }
      case 'arradd': label = s.tab === 'tv' ? 'Add a show' : 'Add a movie'; body = this.sheetArrAdd(s.tab); break;
      case 'strip': label = 'Notices'; body = html`<div class="strip col">${this.stripItems().map((a) => this.renderChip(a))}</div>`; break;
      case 'appliance': {
        const a = house(this.hass).appliances.find((x) => x.id === s.id);
        if (!a) return nothing;
        label = a.name; body = this.sheetAppliance(a); break;
      }
      case 'pin': label = this.pad?.step === 'manage' ? 'PINs' : 'Adult mode'; body = this.sheetPin(); break;
      case 'device': label = s.name; body = this.sheetDevice(s.id, s.name); break;
      case 'room': {
        const r = house(this.hass).floors.flatMap((f) => f.rooms).find((x) => x.area === s.area);
        if (!r) return nothing;
        label = r.name; body = this.renderRoom(r, true); break;
      }
    }
    return html`<dash-modal open ?wide=${s.kind === 'camera'} ?bare=${s.kind === 'show'} label=${label} @close=${this.closeSheet} @bodyscroll=${() => this.closePop(false)}>${body}</dash-modal>`;
  }

  // ---------- the ⚙ sheet ----------

  /** Admins only (house settings): PIN setup on the tablet, and a reset. The tablet carries these out. */
  private settingsPins(): TemplateResult {
    const s = this.pinAdmin.setup;
    const left = s && s.forMs > 0 ? Math.ceil((s.at + s.forMs - Date.now()) / 60_000) : 0;
    return html`<h3 class="sh">PINs</h3>
      <p class="muted small">The kid-safe tablet only takes new PINs while you allow it. ${left > 0 ? html`<b>Open now, about ${left} min left.</b>` : 'Closed.'}</p>
      <div class="setrow pinadmin">
        <button class="sbtn" @click=${() => this.pinAdminWrite('open')}>Allow PIN setup on the tablet for 10 min</button>
        ${left > 0 ? html`<button class="sbtn" @click=${() => this.pinAdminWrite('close')}>Close PIN setup now</button>` : nothing}
        <hold-button style="--hold-h:56px;--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label="Hold: reset tablet PINs" duration="1500" @confirm=${() => this.pinAdminWrite('reset')}></hold-button>
      </div>
      ${this.setMsg && this.setMsgAt === 'pins' ? html`<p class="setmsg" role="status">${this.setMsg}</p>` : nothing}`;
  }

  /** Admins only: which version runs, the newest signed one, and a check right now (the sensor polls every 6 hours). */
  private settingsUpdates(): TemplateResult {
    const h = this.hass!;
    const sensor = h.states[config.updateSensor];
    if (!sensor) return html`<h3 class="sh">Updates</h3><p class="muted small updhint">You have ${__DASH_VERSION__}. Signed updates aren’t set up (see DEPLOY).</p>`;
    const up = this.availableUpdate;
    const at = Date.parse(sensor.last_updated);
    const checked = this.updCheck === 'done' ? 'checked just now' : Number.isFinite(at) ? `checked ${Date.now() - at < 60_000 ? 'just now' : `${duration(Math.round((Date.now() - at) / 60_000))} ago`}` : '';
    const latest = /^v\d/.test(sensor.state) ? sensor.state : 'not known yet';
    return html`<h3 class="sh">Updates</h3>
      <p class="muted small updinfo">You have <b>${__DASH_VERSION__}</b> · newest signed: <b>${latest}</b>${checked ? html` · ${checked}` : nothing}</p>
      <div class="setrow updrow">
        ${this.updating ? html`<p class="setmsg" role="status">${this.updating}</p>`
          : up ? html`<p class="setmsg upready" role="status">Update ${up} ready</p><hold-button label="Hold to update" @confirm=${() => this.applyUpdate(up)}></hold-button>`
          : this.updCheck === 'done' ? html`<p class="setmsg" role="status">You’re up to date · checked just now</p>`
          : this.updCheck === 'error' ? html`<p class="setmsg" role="status">Couldn’t check. Try again</p>` : nothing}
        ${up || this.updating ? nothing : html`<button class="sbtn updcheck" ?disabled=${this.updCheck === 'checking'} @click=${() => this.checkUpdate()}>${this.updCheck === 'checking' ? 'Checking…' : 'Check now'}</button>`}
      </div>`;
  }

  /** Admins: where Sonarr and Radarr live (input_text helpers), and a Test per app. Keys stay in secrets.yaml. */
  private settingsArr(): TemplateResult {
    const h = this.hass!;
    const setup = arrSetup(h);
    const cmd = this.arrInstallCmd;
    if (setup.sonarr === 'missing' && setup.radarr === 'missing') {
      return html`<h3 class="sh">Movies &amp; TV</h3>
        <p class="muted small">Not set up yet: run the installer once with <b>--arr</b> in the Terminal &amp; SSH add-on (see DEPLOY).</p>
        <pre class="cmdbox" tabindex="0" aria-label="Installer command">${cmd}</pre>`;
    }
    const row = (app: ArrApp) => {
      if (setup[app] === 'missing') return nothing;
      const name = app === 'sonarr' ? 'Sonarr' : 'Radarr';
      const saved = h.states[ARR_URL[app]]?.state ?? '';
      const draft = this.arrUrlDraft[app] ?? saved;
      const st = this.arrTest[app] ?? (setup[app] === 'ready' ? '' : 'Not set up');
      return html`<div class="arrconn">
        <div class="arrline">
          <label class="fld arrlbl"><span>${name} address</span><input type="url" class=${`arrurl ${app}`} inputmode="url" maxlength="255" placeholder=${app === 'sonarr' ? 'http://nas.local:8989' : 'http://nas.local:7878'}
            .value=${draft} @input=${(e: Event) => { this.arrUrlDraft = { ...this.arrUrlDraft, [app]: (e.target as HTMLInputElement).value }; }}></label>
          <button class="sbtn arrsave" ?disabled=${draft === saved} @click=${() => this.saveArrUrl(app, draft)}>Save</button>
          <button class="sbtn arrtest" ?disabled=${!arrUrl(saved) || st === 'Testing…'} @click=${() => this.testArr(app)}>Test</button>
        </div>
        ${st ? html`<span class=${`arrst ${/✓/.test(st) ? 'ok' : st !== 'Testing…' ? 'bad' : ''}`} role="status">${st}</span>` : html`<span class="arrst" role="status"></span>`}
        ${h.states[ARR_INSECURE[app]]
          ? html`<label class="fld chk"><input type="checkbox" class=${`arrinsecure ${app}`} .checked=${h.states[ARR_INSECURE[app]].state === 'on'}
              @change=${(e: Event) => this.setArrInsecure(app, (e.target as HTMLInputElement).checked)}><span>Accept self-signed certificate</span></label>`
          : /^https:/i.test(saved) ? html`<p class="muted small arrold">Self-signed certificate? Run the installer line again to get a switch for it:</p><pre class="cmdbox" tabindex="0" aria-label="Installer command">${cmd}</pre>` : nothing}
      </div>`;
    };
    const old = (['sonarr', 'radarr'] as ArrApp[]).some((a) => setup[a] !== 'missing' && (!arrCanAdd(h, a) || !arrCanWatch(h, a) || !arrCanDelete(h, a)));
    return html`<h3 class="sh">Movies &amp; TV</h3>
      ${row('sonarr')}${row('radarr')}
      <p class="muted small">API keys go in Home Assistant's secrets.yaml (see DEPLOY), never here.</p>
      ${old ? html`<p class="muted small arrnew">To get the latest TV &amp; Movies features, run the installer line again:</p><pre class="cmdbox" tabindex="0" aria-label="Installer command">${cmd}</pre>` : nothing}`;
  }

  /** The one-time (and after-a-change) TV & Movies installer line, for this release. */
  private get arrInstallCmd(): string {
    const tag = __DASH_VERSION__.replace(/-dev$/, '');
    return `curl -fsSL https://raw.githubusercontent.com/${__DASH_REPO__}/${tag}/install.sh | bash -s -- --arr ${__DASH_REPO__} ${__DASH_PUBKEY__} ${tag}`;
  }

  /** Movies & TV for kids (house or this tablet), then HD / 4K and library folders (admins). */
  private settingsMedia(d: Stored, upd: (p: Stored) => void, ro: boolean, mode: EditMode, save: (keys: Array<keyof Stored>) => TemplateResult | typeof nothing): TemplateResult | typeof nothing {
    const h = this.hass!;
    const setup = arrSetup(h);
    const apps = (['sonarr', 'radarr'] as ArrApp[]).filter((a) => setup[a] !== 'missing');
    if (!apps.length) return nothing;
    const kids: KidsCfg = { ...KIDS_DEFAULTS, ...d.kids };
    const arr: ArrCfg = d.arr ?? ARR_DEFAULTS;
    const chk = (e: Event) => (e.target as HTMLInputElement).checked;
    const admin = mode === 'house';
    const addApps = apps.filter((a) => arrCanAdd(h, a));
    const pick = (app: ArrApp, k: 'sd' | 'hd' | 'uhd' | 'root', v: string) => {
      const cur = { ...arr[app] };
      if (k === 'root') { if (v) cur.root = v; else delete cur.root; } else { const n = Number(v); if (n > 0) cur[k] = n; else delete cur[k]; }
      upd({ arr: { ...arr, [app]: cur } });
    };
    const setFolder = (app: ArrApp, person: string, v: string) => {
      if (!person) { pick(app, 'root', v); return; }
      const folders = { ...arr[app].folders };
      if (v) folders[person] = v; else delete folders[person];
      upd({ arr: { ...arr, [app]: { ...arr[app], folders } } });
    };
    const setTag = (app: ArrApp, id: number, v: string, mode?: TagMode) => {
      const tags = { ...arr[app].tags };
      const k = String(id);
      if (v.trim()) tags[k] = { name: v.trim().slice(0, 30), mode: mode ?? tags[k]?.mode ?? 'optional' }; else delete tags[k];
      upd({ arr: { ...arr, [app]: { ...arr[app], tags } } });
    };
    // Its own block, so an older --arr package (no Quality table) still has the switch (P3). One Save for `arr`: the last one on the page.
    const previews = admin && apps.includes('radarr') ? html`<h4 class="sub">Movie previews</h4>
      <label class="fld chk"><input class="arrpreview" type="checkbox" .checked=${arr.preview !== false} @change=${(e: Event) => upd({ arr: { ...arr, preview: chk(e) } })}><span>Movie previews (trailers from YouTube)</span></label>
      <p class="muted small">Adds a Preview button to a movie’s page. The tablet then asks YouTube for the trailer and sends it the trailer’s id and this dashboard’s address. Turn it off to stop that.</p>` : nothing;
    const TIERS: Array<[QualityTier, 'sd' | 'hd' | 'uhd', string]> = [['4k', 'uhd', '4K'], ['hd', 'hd', 'HD'], ['sd', 'sd', 'SD']];
    return html`${h.user?.is_admin ? nothing : html`<h3 class="sh">Movies &amp; TV</h3>`}
      <h4 class="sub">What kids can do</h4>
      <div class="setgrid">
        <label class="fld"><span>Kids can add or preview up to</span><select class="kidlimit" ?disabled=${ro} @change=${(e: Event) => upd({ kids: { ...kids, limit: Number((e.target as HTMLSelectElement).value) } })}>
          ${LIMITS.map((l, i) => html`<option value=${i} ?selected=${kids.limit === i}>${l}</option>`)}</select></label>
        <label class="fld chk"><input class="kidfind" type="checkbox" ?disabled=${ro} .checked=${kids.find} @change=${(e: Event) => upd({ kids: { ...kids, find: chk(e) } })}><span>Kids can find missing</span></label>
        <label class="fld chk"><input class="kidunrated" type="checkbox" ?disabled=${ro} .checked=${kids.unrated} @change=${(e: Event) => upd({ kids: { ...kids, unrated: chk(e) } })}><span>Kids can add or preview unrated</span></label>
      </div>
      <p class="muted small">Anything above the limit asks for a grown-up’s PIN. This is the dashboard’s rule; Home Assistant doesn’t enforce it.</p>
      ${save(['kids'])}
      ${admin && addApps.length ? html`<h4 class="sub">Quality</h4>
        <p class="muted small">What SD, HD and 4K mean in each app. ✓ Default: what new shows and movies get. If an app doesn’t offer this tier, it uses the nearest one.</p>
        <div class="tabwrap"><table class="foldtab qualtab">
          <thead><tr><th scope="col">Shown as</th>${addApps.map((app) => html`<th scope="col">${app === 'sonarr' ? 'Sonarr profile (TV)' : 'Radarr profile (movies)'}</th>`)}<th scope="col"><span class="vh">Default</span></th></tr></thead>
          <tbody>${TIERS.map(([tier, k, label]) => {
            const offered = tier === 'hd' || addApps.some((app) => arr[app][k]);
            const isDef = (arr.quality ?? 'hd') === tier;
            return html`<tr>
            <th scope="row">${label}</th>
            ${addApps.map((app) => {
              const profiles = this.arrProfiles[app] ?? [];
              const c = arr[app];
              return html`<td><select class=${`arr${k} ${app}`} aria-label=${`${label}: ${app === 'sonarr' ? 'Sonarr' : 'Radarr'} profile`} @change=${(e: Event) => pick(app, k, (e.target as HTMLSelectElement).value)}>
                <option value="" ?selected=${!c[k]}>${k === 'hd' ? 'The first profile' : 'Not offered'}</option>
                ${profiles.map((p) => html`<option value=${p.id} ?selected=${c[k] === p.id}>${p.name}</option>`)}</select></td>`;
            })}
            <td>${isDef
              ? html`<button class=${`arrdefq q${tier} on`} aria-pressed="true" aria-label=${`${label} is the default`}>${icon(mdiCheck)}Default</button>`
              : html`<button class=${`arrdefq q${tier}`} aria-pressed="false" aria-label=${`Make ${label} the default`} ?disabled=${!offered} @click=${() => upd({ arr: { ...arr, quality: tier } })}>Make default</button>`}</td>
          </tr>`;
          })}</tbody>
        </table></div>
        <h4 class="sub">Folders</h4>
        <p class="muted small">Where each person’s additions go. Someone without a folder uses Family’s. Default: who’s picked when Add opens.</p>
        <div class="tabwrap"><table class="foldtab">
          <thead><tr><th scope="col">For</th>${addApps.map((app) => html`<th scope="col">${app === 'sonarr' ? 'Sonarr folder (TV)' : 'Radarr folder (movies)'}</th>`)}<th scope="col"><span class="vh">Default</span></th></tr></thead>
          <tbody>${this.whoList().map((r) => html`<tr>
            <th scope="row"><span class="who1">${this.whoAv(r)}${r.name}</span></th>
            ${addApps.map((app) => {
              const roots = this.arrRoots[app] ?? [];
              const c = arr[app];
              const cur = r.key ? c.folders?.[r.key] ?? '' : c.root ?? '';
              return html`<td><select class=${`arrfold ${app}`} data-person=${r.key || 'everyone'} aria-label=${`${r.name}: ${app === 'sonarr' ? 'Sonarr' : 'Radarr'} folder`}
                @change=${(e: Event) => setFolder(app, r.key, (e.target as HTMLSelectElement).value)}>
                <option value="" ?selected=${!cur}>${r.key ? 'Same as Family' : roots[0] ? `The first (${roots[0].path})` : 'The first'}</option>
                ${roots.map((x) => html`<option value=${x.path} ?selected=${cur === x.path}>${x.path}</option>`)}</select></td>`;
            })}
            <td>${(arr.person ?? '') === r.key
              ? html`<button class="arrdefp on" aria-pressed="true" aria-label=${`${r.name} is the default`}>${icon(mdiCheck)}Default</button>`
              : html`<button class="arrdefp" aria-pressed="false" aria-label=${`Make ${r.name} the default`} @click=${() => upd({ arr: { ...arr, person: r.key || undefined } })}>Make default</button>`}</td>
          </tr>`)}</tbody>
        </table></div>
        <h4 class="sub">Tags on Add</h4>
        <p class="muted small">Name a tag to use it when adding (say “autostart” → “Auto Download”). Optional: a chip that starts off. Pre-selected: starts on. Always: no chip, always sent. Tags without a name stay hidden.</p>
        ${addApps.map((app) => {
          const tags = this.arrTags[app]?.filter((t) => !isDeleteTag(t)); // Delete's own tag can't be named, pre-selected or always
          const name = app === 'sonarr' ? 'Sonarr' : 'Radarr';
          return html`<div class="tagnames"><b>${name}</b>
            ${!tags ? html`<span class="muted small">${h.services?.rest_command?.[TAG_CMD[app]] ? 'Loading…' : 'Run the installer line again to use tags.'}</span>`
              : !tags.length ? html`<span class="muted small">No tags in ${name}.</span>`
              : tags.map((t) => {
                const c = arr[app].tags?.[String(t.id)];
                return html`<div class="tagrow"><label class="fld"><span><code>${t.label}</code></span><input type="text" class=${`arrtag ${app}`} data-tag=${t.id} maxlength="30" placeholder="Hidden"
                  .value=${c?.name ?? ''} @change=${(e: Event) => setTag(app, t.id, (e.target as HTMLInputElement).value)}></label>
                  <div class=${`seg tagmode ${app}`} data-tag=${t.id} role="group" aria-label=${`${t.label}: on Add`}>${TAG_MODES.map((m) => html`<button class=${`m-${m}`} ?disabled=${!c}
                    aria-pressed=${(c?.mode ?? 'optional') === m && c ? 'true' : 'false'} @click=${() => c && setTag(app, t.id, c.name, m)}>${TAG_MODE_LABEL[m]}</button>`)}</div></div>`;
              })}
          </div>`;
        })}
        ${previews}${save(['arr'])}` : previews === nothing ? nothing : html`${previews}${save(['arr'])}`}`;
  }

  @state() private arrUrlDraft: Partial<Record<ArrApp, string>> = {};
  @state() private arrTest: Partial<Record<ArrApp, string>> = {};

  private async saveArrUrl(app: ArrApp, raw: string) {
    const u = raw.trim() === '' ? '' : arrUrl(raw);
    if (u === null) { this.arrTest = { ...this.arrTest, [app]: 'Use http://host:port (or https), with an optional path' }; return; }
    try {
      await this.hass!.callService('input_text', 'set_value', { entity_id: ARR_URL[app], value: u });
      this.arrUrlDraft = { ...this.arrUrlDraft, [app]: undefined };
      this.arrTest = { ...this.arrTest, [app]: u ? 'Saved. Testing…' : 'Not set up' };
      if (u) window.setTimeout(() => this.testArr(app), 600); // let the new address reach HA's state first
      this.arrLibAt = 0;
    } catch { this.arrTest = { ...this.arrTest, [app]: 'Couldn’t save' }; }
  }

  private async setArrInsecure(app: ArrApp, on: boolean) {
    try {
      await this.hass!.callService('input_boolean', on ? 'turn_on' : 'turn_off', { entity_id: ARR_INSECURE[app] });
      this.arrLibAt = 0;
      window.setTimeout(() => this.testArr(app), 600); // let the switch reach HA's state first
    } catch { this.arrTest = { ...this.arrTest, [app]: 'Couldn’t save' }; }
  }

  private async testArr(app: ArrApp) {
    this.arrTest = { ...this.arrTest, [app]: 'Testing…' };
    const st = await arrStatus(this.hass!, app);
    this.arrTest = { ...this.arrTest, [app]: st };
  }

  /** Ask Home Assistant to refresh the updater's sensor now; the call returns once it has. */
  private async checkUpdate() {
    this.updCheck = 'checking';
    const ms = (window as any).__DASH_CHECK_MS__ ?? 30_000; // dev harness can shorten it
    let t = 0;
    try {
      await Promise.race([
        this.hass!.callService('homeassistant', 'update_entity', { entity_id: config.updateSensor }),
        new Promise((_, no) => { t = window.setTimeout(() => no(new Error('timeout')), ms); }),
      ]);
      this.updCheck = 'done';
    } catch { this.updCheck = 'error'; } finally { clearTimeout(t); }
  }

  private sheetSettings(): TemplateResult {
    const h = this.hass!;
    const d = this.setDraft;
    if (!d) return html``;
    const mode = this.settingsMode;
    const ro = mode !== 'house' && mode !== 'tablet';
    const upd = (patch: Stored) => { this.setDraft = { ...d, ...patch }; this.setMsg = ''; };
    const num = (e: Event) => Number((e.target as HTMLInputElement).value);
    const save = (keys: Array<keyof Stored>, label = 'Save') => ro ? nothing
      : html`<div class="setsave">${this.setMsg && this.setMsgAt === keys[0] ? html`<p class="setmsg" role="status">${this.setMsg}</p>` : nothing}<button class=${`sbtn save-${keys[0]}`} @click=${() => this.saveSettings(keys)}>${label}</button></div>`;
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const hourSel = (v: number, set: (n: number) => void) => html`<select ?disabled=${ro} @change=${(e: Event) => set(num(e))}>
      ${hours.map((n) => html`<option value=${n} ?selected=${n === v}>${String(n).padStart(2, '0')}:00</option>`)}</select>`;
    const hex = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#888888');
    const night = d.night!, art: ArtCfg = { ...ART_DEFAULTS, ...d.art };

    const note = mode === 'house' ? (this.sysOk ? 'Changes apply to every screen at once.' : '')
      : mode === 'tablet' ? 'Saved for this tablet login. Edit from your phone to apply everywhere.'
      : kidUser(h) ? 'Only a grown-up with a settings PIN can change these here.'
      : !this.sysOk ? 'This Home Assistant can’t store dashboard settings, so the YAML settings apply.'
      : 'Ask an admin to change these.';

    // Names and hiding: search any entity by id or name.
    const q = this.setFind.trim().toLowerCase();
    const found = q.length < 2 ? [] : Object.values(h.states)
      .filter((e) => e.entity_id.includes(q) || String(e.attributes.friendly_name ?? '').toLowerCase().includes(q)).slice(0, 25);
    const hidden = new Set(d.hide ?? []);

    // People: order and colour (who is an adult stays in the YAML).
    const ppl = d.people ?? [];
    const move = (i: number, by: number) => {
      const list = [...ppl];
      const [x] = list.splice(i, 1);
      list.splice(Math.max(0, Math.min(list.length, i + by)), 0, x);
      upd({ people: list });
    };

    return html`<div class="setsheet ${ro ? 'ro' : ''}">
      ${note ? html`<p class="pinhint">${note}</p>` : nothing}
      ${this.setMsg && !this.setMsgAt ? html`<p class="setmsg" role="status">${this.setMsg}</p>` : nothing}
      ${h.user?.is_admin ? this.settingsUpdates() : nothing}

      <h3 class="sh">Display</h3>
      <div class="setgrid">
        <label class="fld"><span>Night clock from</span>${hourSel(night.fromHour, (n) => upd({ night: { ...night, fromHour: n } }))}</label>
        <label class="fld"><span>until</span>${hourSel(night.toHour, (n) => upd({ night: { ...night, toHour: n } }))}</label>
        <label class="fld"><span>after idle <small>(min)</small></span><input type="number" min="1" max="120" ?disabled=${ro} .value=${String(night.idleMinutes)} @change=${(e: Event) => upd({ night: { ...night, idleMinutes: num(e) } })}></label>
        <label class="fld"><span>Low battery below <small>(%)</small></span><input type="number" min="5" max="90" ?disabled=${ro} .value=${String(d.lowBattery)} @change=${(e: Event) => upd({ lowBattery: num(e) })}></label>
        ${mode === 'house' || (ro && !kidUser(h)) ? html`<label class="fld"><span>Adult mode lasts <small>(min idle)</small></span><input type="number" min="1" max="30" ?disabled=${ro} .value=${String(Math.round((d.grownUpSeconds ?? 120) / 60))} @change=${(e: Event) => upd({ grownUpSeconds: num(e) * 60 })}></label>` : nothing}
      </div>
      ${save(mode === 'house' ? ['night', 'lowBattery', 'grownUpSeconds'] : ['night', 'lowBattery'])}

      <h3 class="sh">Art mode</h3>
      <p class="muted small">Full-screen public-domain paintings after a while without a touch, outside night hours. Images come from ${SOURCE_SAYS[art.source]}; only the style below is sent.</p>
      <div class="setgrid">
        <label class="fld chk"><input type="checkbox" ?disabled=${ro} .checked=${art.enabled} @change=${(e: Event) => upd({ art: { ...art, enabled: (e.target as HTMLInputElement).checked } })}><span>Art mode on</span></label>
        <label class="fld chk"><input type="checkbox" ?disabled=${ro} .checked=${art.allScreens} @change=${(e: Event) => upd({ art: { ...art, allScreens: (e.target as HTMLInputElement).checked } })}><span>On every screen <small>(not only the tablet)</small></span></label>
        <label class="fld"><span>After idle <small>(min)</small></span><input type="number" min="1" max="240" ?disabled=${ro} .value=${String(art.idleMinutes)} @change=${(e: Event) => upd({ art: { ...art, idleMinutes: num(e) } })}></label>
        <label class="fld"><span>New painting</span><select ?disabled=${ro} @change=${(e: Event) => { const v = (e.target as HTMLSelectElement).value; upd({ art: { ...art, rate: v === 'hourly' || v === 'daily' || v === 'weekly' ? v : Number(v) } }); }}>
          ${([['hourly', 'Every hour'], ['3', 'Every 3 hours'], ['6', 'Every 6 hours'], ['daily', 'Every day'], ['weekly', 'Every week']] as const).map(([v, l]) => html`<option value=${v} ?selected=${String(art.rate) === v}>${l}</option>`)}
        </select></label>
        <label class="fld"><span>Source</span><select ?disabled=${ro} @change=${(e: Event) => upd({ art: { ...art, source: (e.target as HTMLSelectElement).value as ArtSource } })}>
          ${(Object.keys(SOURCE_NAME) as ArtSource[]).map((k) => html`<option value=${k} ?selected=${art.source === k}>${SOURCE_NAME[k]}</option>`)}</select></label>
        ${(() => {
          const style = normalizeStyle(art.style);
          const custom = isCustom(style) || this.artCustom;
          return html`<label class="fld"><span>Style</span><select class="artstyle" ?disabled=${ro} @change=${(e: Event) => {
            const v = (e.target as HTMLSelectElement).value;
            this.artCustom = v === 'custom';
            if (v !== 'custom') upd({ art: { ...art, style: v } });
          }}>
            ${STYLE_PRESETS.map((p) => html`<option value=${p.id} ?selected=${!custom && style === p.id}>${p.label}</option>`)}
            <option value=${SURPRISE} ?selected=${!custom && style === SURPRISE}>Surprise me (changes each time)</option>
            <option value="custom" ?selected=${custom}>Custom…</option></select></label>
          ${custom ? html`<label class="fld"><span>Your own words <small>(sent to the museum)</small></span><input class="artcustom" type="text" maxlength="40" ?disabled=${ro}
            placeholder="e.g. lighthouses" .value=${customText(style)} @change=${(e: Event) => { const t = (e.target as HTMLInputElement).value.trim(); if (t) upd({ art: { ...art, style: normalizeStyle(customStyle(t)) } }); }}></label>` : nothing}`;
        })()}
        <label class="fld"><span>Picture</span><select class="artfit" ?disabled=${ro} @change=${(e: Event) => upd({ art: { ...art, fit: (e.target as HTMLSelectElement).value === 'cover' ? 'cover' : 'contain' } })}>
          <option value="contain" ?selected=${(art.fit ?? 'contain') === 'contain'}>Show the whole picture</option>
          <option value="cover" ?selected=${art.fit === 'cover'}>Fill the screen (may crop)</option></select></label>
        <label class="fld chk"><input type="checkbox" ?disabled=${ro} .checked=${art.clock} @change=${(e: Event) => upd({ art: { ...art, clock: (e.target as HTMLInputElement).checked } })}><span>Small clock in the corner</span></label>
        <label class="fld chk"><input class="artdetails" type="checkbox" ?disabled=${ro} .checked=${art.details} @change=${(e: Event) => upd({ art: { ...art, details: (e.target as HTMLInputElement).checked } })}><span>Show art details <small>(title, artist, museum)</small></span></label>
      </div>
      ${save(['art'])}

      <h3 class="sh">Calendars</h3>
      <div class="setlist">
        ${(d.calendars ?? []).map((c, i) => {
          const set = (patch: Partial<typeof c>) => { const list = [...d.calendars!]; list[i] = { ...c, ...patch }; upd({ calendars: list }); };
          return html`<div class="setrow">
            <input type="color" aria-label=${`Colour of ${c.label ?? c.entity}`} ?disabled=${ro} .value=${hex(c.color)} @change=${(e: Event) => set({ color: (e.target as HTMLInputElement).value })}>
            <input type="text" aria-label=${`Label of ${c.entity}`} maxlength="40" ?disabled=${ro} .value=${c.label ?? ''} placeholder=${c.entity} @change=${(e: Event) => set({ label: (e.target as HTMLInputElement).value || undefined })}>
            <label class="chk"><input type="checkbox" ?disabled=${ro} .checked=${!!c.chore} @change=${(e: Event) => set({ chore: (e.target as HTMLInputElement).checked })}>Chore</label>
          </div>`;
        })}
      </div>
      ${save(['calendars'])}

      ${h.user?.is_admin ? this.settingsArr() : nothing}
      ${this.settingsMedia(d, upd, ro, mode, save)}

      <h3 class="sh">People</h3>
      <div class="setlist">
        ${ppl.map((p, i) => html`<div class="setrow">
          <input type="color" aria-label=${`Colour of ${p.name ?? p.entity}`} ?disabled=${ro} .value=${hex(p.color)} @change=${(e: Event) => { const list = [...ppl]; list[i] = { ...p, color: (e.target as HTMLInputElement).value }; upd({ people: list }); }}>
          <span class="pname">${p.name ?? h.states[p.entity ?? '']?.attributes.friendly_name ?? p.entity}</span>
          <button class="iconbtn" aria-label=${`Move ${p.name ?? p.entity} up`} ?disabled=${ro || i === 0} @click=${() => move(i, -1)}>${icon(mdiArrowUp)}</button>
          <button class="iconbtn" aria-label=${`Move ${p.name ?? p.entity} down`} ?disabled=${ro || i === ppl.length - 1} @click=${() => move(i, 1)}>${icon(mdiArrowDown)}</button>
        </div>`)}
      </div>
      <p class="muted small">Who can unlock adult mode, and who is kid-safe, stay in the YAML.</p>
      ${save(['people'])}

      <h3 class="sh">Names and hiding</h3>
      <label class="fld"><span>Find a device or room</span><input type="text" .value=${this.setFind} placeholder="porch, light.kitchen…" @input=${(e: Event) => { this.setFind = (e.target as HTMLInputElement).value; }}></label>
      <div class="setlist">
        ${found.map((e) => {
          const id = e.entity_id;
          return html`<div class="setrow">
            <input type="text" aria-label=${`Name for ${id}`} maxlength="60" ?disabled=${ro} .value=${d.names?.[id] ?? ''} placeholder=${String(e.attributes.friendly_name ?? id)}
              @change=${(ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); const names = { ...d.names }; if (v) names[id] = v; else delete names[id]; upd({ names }); }}>
            <label class="chk"><input type="checkbox" ?disabled=${ro} .checked=${hidden.has(id)} @change=${(ev: Event) => { const on = (ev.target as HTMLInputElement).checked; upd({ hide: on ? [...(d.hide ?? []), id] : (d.hide ?? []).filter((x) => x !== id) }); }}>Hide</label>
          </div>`;
        })}
        ${q.length >= 2 && !found.length ? html`<p class="muted small">Nothing matches.</p>` : nothing}
      </div>
      ${save(['names', 'hide'])}

      <h3 class="sh">Appliances</h3>
      <div class="setgrid">
        <label class="fld"><span>Fridge door alert after <small>(min)</small></span><input type="number" min="1" max="60" ?disabled=${ro} .value=${String(d.fridgeDoorMinutes)} @change=${(e: Event) => upd({ fridgeDoorMinutes: num(e) })}></label>
        <label class="fld"><span>Oven or cooktop alert after <small>(min)</small></span><input type="number" min="10" max="600" ?disabled=${ro} .value=${String(d.cooktopAlertMinutes)} @change=${(e: Event) => upd({ cooktopAlertMinutes: num(e) })}></label>
      </div>
      ${save(['fridgeDoorMinutes', 'cooktopAlertMinutes'])}

      ${mode === 'house' ? this.settingsPins() : nothing}
      ${mode === 'house' ? html`<h3 class="sh">Reset</h3><p class="muted small">Clears everything saved here; the YAML settings apply again.</p>
        <hold-button label="Hold to reset" duration="2000" @confirm=${() => this.resetSettings()}></hold-button>`
      : mode === 'tablet' ? html`<div class="setsave"><button class="sbtn" @click=${() => this.resetSettings()}>Use house settings</button></div>` : nothing}
    </div>`;
  }

  private sheetAppliance(a: Appliance): TemplateResult {
    const h = this.hass!;
    const vm = applianceVM(h, a, this.now);
    const tz = h.config.time_zone;
    const acts = this.kidSafe ? [] : applianceActions(h, a, vm, true); // kid-safe: look, don't touch
    const could = applianceActions(h, a, vm, true).length > 0;
    const r = a.roles;
    const sel = r.programSelect ? h.states[r.programSelect] : undefined;
    const options: string[] = Array.isArray(sel?.attributes.options) ? sel!.attributes.options : [];
    const busy = vm.status === 'running' || vm.status === 'paused';
    const head = vm.status === 'running' ? (vm.minutes != null ? `Running · ${duration(vm.minutes)} left` : vm.line)
      : vm.status === 'attention' ? vm.reason ?? 'Needs attention' : vm.status === 'idle' && (a.kind === 'fridge' || a.kind === 'freezer') ? 'All good'
      : ({ done: 'Done', paused: 'Paused', idle: 'Ready', off: 'Off', unavailable: 'Offline' } as Record<string, string>)[vm.status] ?? vm.line;
    const facts: Array<[string, string]> = [];
    if (vm.program) facts.push(['Program', vm.program]);
    if (vm.phase) facts.push(['Now', vm.phase]);
    if (vm.endsAt) { const c = clock(vm.endsAt, tz); facts.push(['Ends', `${c.time} ${c.ampm}`]); }
    if (vm.door) facts.push(['Door', vm.door.open ? `Open ${since(vm.door.since, this.now, tz)}` : 'Closed']);
    for (const t of vm.temps) facts.push([t.label, `${t.value}${t.unit.startsWith('°') ? t.unit : ` ${t.unit}`}`]);
    const any = r.status ?? r.power ?? r.door ?? r.temps[0] ?? Object.keys(h.entities ?? {}).find((id) => h.entities![id].device_id === a.id);
    const shown = new Set([r.status, r.door, r.remaining, r.ends, r.progress, r.program, r.phase, ...r.temps]);
    const readings = any ? deviceDetails(h, any, a.name).readings.filter((x) => !shown.has(x.entity)) : [];
    const list = this.showAll ? readings : readings.slice(0, 12);
    return html`<div class="devsheet appsheet">
      ${a.area ? html`<p class="muted">${house(h).floors.flatMap((f) => f.rooms).find((x) => x.area === a.area)?.name ?? ''}</p>` : nothing}
      <div class="astat ${vm.status}">${icon(APPLIANCE_ICON[a.kind])}<b>${head}</b></div>
      ${vm.progress != null ? html`<div class="prog" role="progressbar" aria-valuenow=${vm.progress} aria-valuemin="0" aria-valuemax="100"><i style="width:${vm.progress}%"></i></div>` : nothing}
      ${facts.length ? html`<dl class="facts">${facts.map(([k, v]) => html`<div><dt>${k}</dt><dd class="num">${v}</dd></div>`)}</dl>` : nothing}
      ${!this.kidSafe && sel && options.length && !busy && remoteOk(h, a) ? html`<label class="fld"><span>Program</span>
        <select @change=${(e: Event) => this.call('select', 'select_option', r.programSelect!, { option: (e.target as HTMLSelectElement).value })}>
          ${options.map((o) => html`<option value=${o} ?selected=${sel!.state === o}>${said(o)}</option>`)}</select></label>` : nothing}
      ${acts.length ? html`<div class="aacts">${acts.map((x) => x.hold
        ? html`<hold-button style="--hold-h:56px;--hold-bg:var(--well)" label=${x.label} @confirm=${() => this.runSteps(x)}></hold-button>`
        : html`<button class="gbtn big" @click=${() => this.runSteps(x)}>${x.label}</button>`)}</div>`
        : this.kidSafe && could ? html`<p class="muted">Starting and stopping need a grown-up.</p>` : nothing}
      ${r.start && !remoteOk(h, a) && vm.status !== 'unavailable' && a.kind !== 'cooktop' ? html`<p class="muted">To start it from here, turn on remote start on the appliance.</p>` : nothing}
      ${list.length ? html`<h3 class="sh">Readings</h3><dl class="facts readings">${list.map((x) => html`<div><dt>${x.name}</dt><dd class="num">${x.value}</dd></div>`)}</dl>
        ${readings.length > 12 && !this.showAll ? html`<button class="tile showall" @click=${() => { this.showAll = true; }}>Show all ${readings.length}</button>` : nothing}` : nothing}
    </div>`;
  }

  private sheetPin(): TemplateResult {
    const p = this.pad;
    const h = this.hass!;
    if (!p) return html``;
    const list = adults(h);
    const who = list.find((a) => a.id === p.person);
    const rec = this.pins ?? emptyRecord();
    const stuck = !list.length ? html`No family member with a Home Assistant login found. Set <code>adults</code> in the dashboard settings.`
      : this.pinsErr ? html`PINs are unavailable right now.` : null;
    if (p.step === 'info') return html`<div class="pad"><p class="pinhint" role="status">${p.msg}</p></div>`;
    if (stuck) {
      return html`<div class="pad"><p class="pinhint" role="status">${stuck}</p></div>`;
    }
    const open = this.setupOpen ? html`<p class="setupnote" role="status">PIN setup open · <span class="num">${this.setupLeft()}</span> left</p>` : nothing;
    const askAdmin = 'An admin can allow PIN setup from their phone (Settings → PINs).';
    if (p.step === 'pick') {
      const none = !Object.keys(rec.pins).length && !this.setupOpen;
      return html`<div class="pad">${open}${p.msg ? html`<p class="pinhint" role="status">${p.msg}</p>` : nothing}
        ${none ? html`<p class="pinhint first" role="status">No PINs yet. ${askAdmin}</p>` : nothing}<p class="muted">Who’s unlocking?</p>
        <div class="who-list">${list.map((a) => html`<button class="adult" style="--pc:${a.color}" @click=${() => this.pickAdult(a.id)}>
          <span class="av" style="background:${a.color}">${a.initial}</span>${a.name}</button>`)}</div></div>`;
    }
    if (p.step === 'manage') {
      const wait = lockedFor(rec, Date.now());
      return html`<div class="pad manage">
        <ul class="pins">${list.map((a) => html`<li><span class="av" style="background:${a.color}">${a.initial}</span><b>${a.name}</b>
          <span class="muted">${rec.pins[a.id] ? 'PIN set' : 'No PIN'}</span>
          <button class="gbtn" @click=${() => { this.pad = { ...p, step: 'new', person: a.id, digits: '', first: '', msg: '' }; }}>${rec.pins[a.id] ? 'Change' : 'Set'}</button>
          ${rec.pins[a.id] ? html`<button class="gbtn" @click=${() => this.clearAdultPin(a.id)}>Clear</button>` : nothing}</li>`)}</ul>
        ${rec.lock.fails ? html`<p class="muted">${wait ? `The pad is paused for ${Math.ceil(wait / 1000)} s after wrong tries.` : `${rec.lock.fails} wrong ${rec.lock.fails === 1 ? 'try' : 'tries'}.`}
          <button class="gbtn" @click=${() => this.savePins(succeeded(rec))}>Reset tries</button></p>` : nothing}
        <p class="msg" role="status">${p.msg}</p></div>`;
    }
    const head = html`<div class="pad-who"><span class="av" style="background:${who?.color ?? 'var(--muted)'}">${who?.initial ?? '?'}</span><b>${who?.name ?? ''}</b></div>`;
    if (p.step === 'nopin') {
      if (this.setupOpen) { window.setTimeout(() => { if (this.pad?.step === 'nopin') this.pad = { ...this.pad, step: 'new' }; }, 0); return html``; }
      const first = !Object.keys(rec.pins).length;
      return html`<div class="pad">${head}<p class="pinhint ${first ? 'first' : ''}" role="status">${first ? 'No PINs yet.' : `No PIN yet for ${who?.name}.`} ${askAdmin}</p></div>`;
    }
    const wait = p.step === 'enter' ? lockedFor(rec, Date.now()) : 0;
    const prompt = p.step === 'enter' ? 'Enter your PIN' : p.step === 'new' ? `New PIN for ${who?.name}` : 'Enter it again';
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
    return html`<div class="pad" @keydown=${(e: KeyboardEvent) => { if (/^\d$/.test(e.key)) this.padKey(e.key); else if (e.key === 'Backspace') this.padKey('back'); }}>
      ${head}${p.step !== 'enter' && this.kidSafe ? open : nothing}<p class="prompt">${prompt}</p>
      <div class="dots" aria-label=${`${p.digits.length} of ${PIN_LEN} digits`}>${Array.from({ length: PIN_LEN }, (_, i) => html`<i class=${i < p.digits.length ? 'f' : ''}></i>`)}</div>
      <p class="msg" role="status">${wait ? `Too many tries. Try again in ${Math.ceil(wait / 1000)} s.` : p.msg}</p>
      <div class="keys">${keys.map((k) => k === '' ? html`<span></span>`
        : html`<button class="key" ?disabled=${!!wait || p.busy} aria-label=${k === 'back' ? 'Delete' : k} @click=${() => this.padKey(k)}>${k === 'back' ? icon(mdiBackspaceOutline) : k}</button>`)}</div>
    </div>`;
  }

  private sheetBatteries(): TemplateResult {
    const list = batteries(this.hass!);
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
  private get rainUnit(): string | undefined {
    return this.hass!.states[house(this.hass!).weather]?.attributes.precipitation_unit as string | undefined;
  }

  /** `n` filled drops; with `slots`, padded to 5 with faint outlines. */
  private drops(n: number, slots: boolean) {
    return [...Array(slots ? 5 : n)].map((_, i) => icon(i < n ? mdiWater : mdiWaterOutline, i < n ? 'i on' : 'i off'));
  }

  /** Drops when the forecast gives an amount; the chance of rain only when it doesn't. */
  private rainCell(f: Forecast, per: RainPer) {
    const r = rain(f.precipitation, this.rainUnit, per);
    if (r) return r.drops ? html`<small class="drops slots" role="img" aria-label=${r.label} title=${r.label}>${this.drops(r.drops, true)}</small>` : nothing;
    return f.precipitation_probability != null ? html`<small class="num">${icon(mdiWaterOutline, 'i tiny')}${round(f.precipitation_probability)}%</small>` : nothing;
  }

  private sheetForecast(): TemplateResult {
    const tz = this.hass!.config.time_zone;
    const hrs = (this.hourly ?? []).filter((f) => Date.parse(f.datetime) > this.now.getTime() - 30 * 60_000).slice(0, 24);
    const days = (this.daily ?? []).slice(0, 7);
    return html`
      ${hrs.length ? html`<h3 class="sh">Next 24 hours</h3><div class="hours24">${hrs.map((f) => {
        const d = new Date(f.datetime);
        const hr = hour24(d, tz);
        const wi = weatherInfo(f.condition, hr < 7 || hr >= 17);
        return html`<div><span>${shortHour(d, tz)}</span>${icon(wi.icon)}<b class="num">${round(f.temperature)}°</b>
          ${this.rainCell(f, 'hour')}
          ${f.wind_speed != null ? html`<small class="num">${icon(mdiWeatherWindy, 'i tiny')}${round(f.wind_speed)}</small>` : nothing}</div>`;
      })}</div>` : nothing}
      ${days.length ? html`<h3 class="sh">This week</h3><div class="days">${days.map((f) => {
        const d = new Date(f.datetime);
        const wi = weatherInfo(f.condition);
        return html`<div class="drow"><b>${dayLabel(d, this.now, tz)}</b>${icon(wi.icon)}<span class="muted dl">${wi.label}</span>
          <span class="num hl"><b>${round(f.temperature)}°</b> <span class="muted">${round(f.templow)}°</span></span>
          <span class="num muted pp">${this.rainCell(f, 'day')}</span></div>`;
      })}</div>` : nothing}`;
  }

  /** Live video (WebRTC, HLS), else HA's MJPEG proxy, else a snapshot every 10 s. */
  private sheetCamera(id: string, name: string): TemplateResult {
    const e = this.hass!.states[id];
    const token = e?.attributes.access_token as string | undefined; // read fresh at every open; never logged
    const pic = e?.attributes.entity_picture as string | undefined;
    const video = this.camMode === 'video';
    const mjpeg = this.camMode === 'mjpeg' && this.camLive && !!token;
    const live = video || mjpeg;
    const snap = !live && pic;
    const badge = live ? 'Live' : this.camMode === 'connecting' ? 'Connecting…' : 'Snapshot';
    return html`<div class="camsheet">
      <div class="camview" aria-label=${`${name} camera, ${badge.toLowerCase()}`} role="img">
        ${this.camStream ? html`<div class="vid ${video ? 'on' : ''}">${this.camStream.video}</div>` : nothing}
        ${mjpeg ? html`<img alt="" src=${`/api/camera_proxy_stream/${id}?token=${encodeURIComponent(token!)}`} @error=${() => { this.camLive = false; }}>` : nothing}
        ${snap ? html`<img alt="" src=${`${pic}${pic.includes('?') ? '&' : '?'}t=${this.camTick}`} @error=${(ev: Event) => { (ev.target as HTMLElement).style.visibility = 'hidden'; }}>` : nothing}
        <span class="cbadge ${live ? 'live' : ''}">${badge}</span>
        ${!live && this.camMode === 'mjpeg' ? html`<p class="cnote">Live view unavailable: showing a snapshot every 10 seconds.</p>` : nothing}
      </div>
    </div>`;
  }

  private sheetEvent(ev: CalEvent): TemplateResult {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const cal = house(h).calendars.find((c) => c.entity === ev.calendar);
    const day = (d: Date) => `${dayLabel(d, this.now, tz)}, ${longDate(d, tz)}`.replace(/^(Today|Tomorrow), (.*)$/, '$1 · $2');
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
      ${this.canEdit(ev) ? html`<button class="editbtn" @click=${(e: Event) => this.openEdit(ev, e)}>${icon(mdiPencilOutline)}Edit${ev.recurrenceId ? ' this time' : ''}</button>` : nothing}
      ${this.canWrite && ev.uid && this.writable(CAN_DELETE).some((c) => c.entity === ev.calendar)
        ? html`<hold-button class="del" style="--hold-h:56px;--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label="Hold to delete"
            spoken=${`Delete ${eventTitle(h, ev)}${ev.recurrenceId ? ', this time only' : ''}, hold`} duration="1200" @confirm=${() => this.deleteEvent(ev)}></hold-button>
          ${ev.recurrenceId ? html`<p class="muted note">Deletes this one only; the rest of the series stays.</p>` : nothing}` : nothing}
    </div>`;
  }

  private sheetDevice(id: string, name: string): TemplateResult {
    const h = this.hass!;
    const e = h.states[id];
    const d = id.split('.')[0];
    const vm = deviceDetails(h, id, name);
    const locked = d !== 'light' && this.kidSafe;
    const caps = d === 'light' ? lightCaps(e) : undefined;
    const on = (this.pending[id] ?? e?.state) === 'on';
    const t = toggleVM(h, id, name);
    const level = this.sliding[id] ?? (on ? t.brightness ?? 100 : 0);
    const list = this.showAll ? vm.readings : vm.readings.slice(0, 12);
    return html`<div class="devsheet">
      ${vm.room ? html`<p class="muted">${vm.room}</p>` : nothing}
      <div class="devctl">${isUnavailable(e) ? html`<p class="muted">Offline</p>` : html`
        ${d === 'climate' ? nothing : html`<div class="grid3">${this.renderToggle(id, name)}</div>`}
        ${caps?.dimmable ? html`<label class="slider"><span>Brightness <b class="num">${level}%</b></span>
          <input type="range" min="0" max="100" step="1" .value=${String(level)} aria-label=${`${name} brightness`}
            @input=${(ev: Event) => this.dim(id, Number((ev.target as HTMLInputElement).value), false)}
            @change=${(ev: Event) => this.dim(id, Number((ev.target as HTMLInputElement).value), true)}></label>` : nothing}
        ${caps?.temp ? html`<label class="slider warmth"><span>Colour temperature <b class="num">${caps.temp.now ?? '–'} K</b></span>
          <input type="range" min=${caps.temp.min} max=${caps.temp.max} step="50" .value=${String(caps.temp.now ?? caps.temp.min)} aria-label=${`${name} colour temperature`}
            @change=${(ev: Event) => this.call('light', 'turn_on', id, { color_temp_kelvin: Number((ev.target as HTMLInputElement).value) })}></label>
          <div class="presets">${([['Warm', 2700], ['Neutral', 4000], ['Cool', 6000]] as Array<[string, number]>).map(([n, k]) => html`<button class="tile"
            @click=${() => this.call('light', 'turn_on', id, { color_temp_kelvin: Math.min(caps.temp!.max, Math.max(caps.temp!.min, k)) })}>${n}</button>`)}</div>` : nothing}
        ${caps?.color ? html`<div class="swatches">${SWATCHES.map(([n, hue, sat]) => html`<button class="sw" aria-label=${n} style="background:hsl(${hue} ${sat}% 55%)"
          @click=${() => this.call('light', 'turn_on', id, { hs_color: [hue, sat] })}></button>`)}</div>` : nothing}
        ${d === 'media_player' ? this.mediaControls(id, name, locked) : nothing}
        ${d === 'climate' ? html`<div class="cc insheet">${this.climateBody(climateVM(h, id, name))}</div>` : nothing}`}
      </div>
      ${list.length ? html`<h3 class="sh">Readings</h3><dl class="facts readings">${list.map((r) => html`<div><dt>${r.name}</dt><dd class="num">${r.value}</dd></div>`)}</dl>
        ${vm.readings.length > 12 && !this.showAll ? html`<button class="tile showall" @click=${() => { this.showAll = true; }}>Show all ${vm.readings.length}</button>` : nothing}` : nothing}
    </div>`;
  }

  /** Sources for a screen or speaker (transport and volume live on the Media cards). */
  private mediaControls(id: string, _name: string, _locked: boolean): TemplateResult {
    const e = this.hass!.states[id];
    const list = (e?.attributes.source_list as string[] | undefined) ?? [];
    const m = media(this.hass!).find((x) => x.entity === id);
    const t = m && m.active ? this.transport(m) : nothing;
    if (!list.length) return html`${t}`;
    return html`${t}<h3 class="sh">Source</h3><div class="presets">${list.slice(0, 9).map((src) => html`<button class="tile ${e.attributes.source === src ? 'on' : ''}"
      @click=${() => this.call('media_player', 'select_source', id, { source: src })}>${src}</button>`)}</div>`;
  }

  private transport(m: MediaVM): TemplateResult {
    return html`<div class="mctl">
          ${m.can.prev ? html`<button aria-label="Previous" @click=${() => this.call('media_player', 'media_previous_track', m.entity)}>${icon(mdiSkipPrevious)}</button>` : nothing}
          ${m.can.playPause ? html`<button class="pp" aria-label=${m.playing ? 'Pause' : 'Play'} @click=${() => this.call('media_player', 'media_play_pause', m.entity)}>${icon(m.playing ? mdiPause : mdiPlay)}</button>` : nothing}
          ${m.can.next ? html`<button aria-label="Next" @click=${() => this.call('media_player', 'media_next_track', m.entity)}>${icon(mdiSkipNext)}</button>` : nothing}
          <span class="spacer"></span>
          ${m.can.volume ? html`<button aria-label=${`Quieter, ${m.volume}%`} @click=${() => this.vol(m, -1)}>${icon(mdiVolumeMinus)}</button>
            <span class="num vol">${icon(mdiVolumeHigh)}${m.volume}%</span>
            <button aria-label="Louder" @click=${() => this.vol(m, 1)}>${icon(mdiVolumePlus)}</button>` : nothing}
          ${m.can.off ? html`<button aria-label=${`Turn off ${m.name}`} @click=${() => this.call('media_player', 'turn_off', m.entity)}>${icon(mdiPower)}</button>` : nothing}
        </div>`;
  }

  private vol(m: MediaVM, dir: 1 | -1) {
    const v = Math.min(1, Math.max(0, ((m.volume ?? 0) + dir * 5) / 100));
    this.call('media_player', 'volume_set', m.entity, { volume_level: Math.round(v * 100) / 100 });
  }

  // ---------- TV & Movies (Sonarr, Radarr) ----------

  /** Only while Media is open and the screen is awake: the library on open and every 5 min, the queue every 15 s. */
  private arrTick(open = false) {
    const h = this.hass;
    if (!h || this.sleeping || this.artOn) return;
    const t = arrTabs(h);
    if (!t.tv && !t.mv) return;
    const now = Date.now();
    if (this.view !== 'media') {
      // Elsewhere: a light status check, so an outage shows on Now (more often while one is down, to see it come back).
      const down = Object.values(this.arrHealth).some((x) => x?.fails);
      const pingMs = (window as any).__DASH_ARR_PING_MS__ ?? (down ? 2 : 5) * 60_000;
      if (now - this.arrPingAt > pingMs) { this.arrPingAt = now; this.pingArr(); }
      return;
    }
    const libMs = (window as any).__DASH_ARR_LIB_MS__ ?? 5 * 60_000; // dev harness can shorten these
    const qMs = (window as any).__DASH_ARR_Q_MS__ ?? 15_000;
    if (open || now - this.arrLibAt > libMs) { this.arrLibAt = this.arrQAt = now; this.loadArr(true); }
    else if (now - this.arrQAt > qMs) { this.arrQAt = now; this.loadArr(false); }
  }

  private async pingArr() {
    const h = this.hass!;
    const t = arrTabs(h);
    const apps = ([t.tv && 'sonarr', t.mv && 'radarr'].filter(Boolean)) as ArrApp[];
    const res = await Promise.all(apps.map((app) => arrCall(h, app === 'sonarr' ? ARR.sStatus : ARR.mStatus).then(() => '', (e) => arrMessage(app, e))));
    const now = Date.now();
    const next = { ...this.arrHealth };
    apps.forEach((app, i) => { next[app] = nextHealth(next[app], res[i], now); });
    this.arrHealth = next;
  }

  private arrReloadTimers: number[] = [];
  /** After an add or a quality change: the library now, and again at 3 s and 10 s (Sonarr/Radarr fill in the new item, its missing list and queue a moment later). */
  private arrReloadSoon() {
    this.arrReloadTimers.forEach((t) => clearTimeout(t));
    this.loadArr(true);
    this.arrReloadTimers = [3000, 10000].map((ms) => window.setTimeout(() => { if (this.isConnected) this.loadArr(true); }, ms));
  }

  @state() private arrRefreshing = false;
  /** The Refresh button: the library and queue again now, and the profiles, folders and tags on the next use. */
  private async arrRefresh() {
    this.arrRefreshing = true;
    this.arrProfiles = {}; this.arrRoots = {}; this.arrTags = {};
    try { await Promise.all([this.loadArr(true), new Promise((r) => setTimeout(r, 600))]); } finally { this.arrRefreshing = false; }
  }

  private async loadArr(lib: boolean) {
    const h = this.hass!;
    const t = arrTabs(h);
    const next = { ...this.arr };
    let err = '';
    const errs: Partial<Record<ArrApp, string>> = {};
    // What this load fetched, before the hidden titles come out: Delete reads the tags from it
    const fresh: { series?: Series[]; movies?: Movie[] } = {};
    const hiddenAtStart = this.arrHidden; // Delete may add to arrHidden while the lists load
    const freshTags: Partial<Record<ArrApp, Tag[]>> = {};
    const get = async (app: ArrApp, cmd: (typeof ARR)[keyof typeof ARR], key: 'series' | 'missing' | 'sQueue' | 'movies' | 'mQueue') => {
      try {
        const list = listOf(await arrCall(h, cmd));
        if (!list) throw new ArrError('unexpected');
        (next as any)[key] = list;
        if (key === 'series') fresh.series = list as Series[]; else if (key === 'movies') fresh.movies = list as Movie[];
      } catch (e) { errs[app] ||= arrMessage(app, e); err ||= errs[app]!; }
    };
    // The app's tag list, each library load (not the copy loadArrMeta keeps for a session): a failure leaves the last good list in arrTags
    // and freshTags empty, so nothing is hidden or unhidden on a guess.
    const getTags = async (app: ArrApp) => {
      if (!lib || !(TAG_CMD[app] in (h.services?.rest_command ?? {}))) return; // a package without the tag list: nothing to read
      try {
        const l = listOf<Tag>(await arrCall(h, TAG_CMD[app]));
        if (!l) throw new ArrError('unexpected');
        freshTags[app] = l.filter((x) => Number.isInteger(x?.id) && typeof x?.label === 'string');
        this.arrTags = { ...this.arrTags, [app]: freshTags[app] };
      } catch { /* the last good tag list stays, and so do the hidden titles */ }
    };
    await Promise.all([
      ...(t.tv ? [lib && get('sonarr', ARR.series, 'series'), lib && get('sonarr', ARR.sMissing, 'missing'), get('sonarr', ARR.sQueue, 'sQueue'), getTags('sonarr')] : []),
      ...(t.mv ? [lib && get('radarr', ARR.movies, 'movies'), get('radarr', ARR.mQueue, 'mQueue'), getTags('radarr')] : []),
    ]);
    next.err = err;
    // Lists fetched before a Delete finished can lack its tag: keep the ids Delete added since this load began
    const hidden = {
      tv: addedSince(deletedIds(fresh.series, t.tv ? deleteTagId(freshTags.sonarr) : undefined, this.arrHidden.tv), hiddenAtStart.tv, this.arrHidden.tv),
      mv: addedSince(deletedIds(fresh.movies, t.mv ? deleteTagId(freshTags.radarr) : undefined, this.arrHidden.mv), hiddenAtStart.mv, this.arrHidden.mv),
    };
    this.arrHidden = hidden;
    this.arr = hideDeleted(next, hidden);
    const now = Date.now();
    const health = { ...this.arrHealth };
    if (t.tv) health.sonarr = nextHealth(health.sonarr, errs.sonarr ?? '', now);
    if (t.mv) health.radarr = nextHealth(health.radarr, errs.radarr ?? '', now);
    this.arrHealth = health;
  }

  private arrVMs(tab: ArrTab): ShowVM[] {
    const a = this.arr;
    return tab === 'tv' ? seriesVMs(a.series ?? [], a.missing ?? [], a.sQueue ?? [], this.hass!.config.time_zone) : movieVMs(a.movies ?? [], a.mQueue ?? []);
  }

  private get arrMissing(): { total: number; titles: number } {
    const a = this.arr;
    const tvIds = new Set((a.missing ?? []).map((m) => m.seriesId));
    const mv = (a.movies ?? []).filter(movieMissing).length;
    return { total: (a.missing ?? []).length + mv, titles: tvIds.size + mv };
  }

  /** Find all missing: both apps' own "search missing"; the queue is read again after ~10 s. */
  private async arrSearchAll() {
    const h = this.hass!;
    const t = arrTabs(h);
    this.arrAll = 'searching';
    try {
      await Promise.all([
        t.tv && (this.arr.missing ?? []).length ? arrCall(h, ARR.sSearchMissing) : null,
        t.mv && (this.arr.movies ?? []).some(movieMissing) ? arrCall(h, ARR.mSearchMissing) : null,
      ]);
    } catch (e) { this.error = arrMessage(t.tv ? 'sonarr' : 'radarr', e); this.arrAll = 'idle'; return; }
    window.setTimeout(() => this.loadArr(false), (window as any).__DASH_ARR_WAIT_MS__ ?? 10_000);
    window.setTimeout(() => { this.arrAll = 'idle'; }, (window as any).__DASH_ARR_ALL_MS__ ?? 60_000);
  }

  private openShow(vm: ShowVM, e: Event) {
    this.openSheet({ kind: 'show', tab: vm.kind, id: vm.id }, e);
    const key = `${vm.kind}${vm.id}`;
    this.arrShow = { key, state: 'idle' };
    const h = this.hass!;
    const app: ArrApp = vm.kind === 'tv' ? 'sonarr' : 'radarr';
    this.loadArrMeta(app); // profiles (quality), folders (whose it is), tags
    if (vm.kind === 'tv') {
      arrCall<Episode[]>(h, ARR.episodes, { series_id: vm.id })
        .then((eps) => { if (this.arrShow?.key === key) this.arrShow = { ...this.arrShow, eps: records<Episode>(eps) }; })
        .catch((err) => { if (this.arrShow?.key === key) this.arrShow = { ...this.arrShow, err: arrMessage('sonarr', err) }; });
    }
  }

  /** Find this show's missing episodes (or this movie); then look at the queue again. */
  private async arrSearchShow(vm: ShowVM, missingIds: number[]) {
    const h = this.hass!;
    const key = `${vm.kind}${vm.id}`;
    const inQueue = () => (vm.kind === 'tv' ? this.arr.sQueue ?? [] : this.arr.mQueue ?? []).filter((q) => (vm.kind === 'tv' ? q.seriesId : q.movieId) === vm.id).length;
    const before = inQueue();
    this.arrShow = { ...(this.arrShow ?? { key }), key, state: 'searching' };
    try {
      if (vm.kind === 'tv') await arrCall(h, ARR.episodeSearch, { episode_ids: missingIds });
      else await arrCall(h, ARR.movieSearch, { movie_id: vm.id });
    } catch (e) {
      if (this.arrShow?.key === key) this.arrShow = { ...this.arrShow, state: 'idle', err: arrMessage(vm.kind === 'tv' ? 'sonarr' : 'radarr', e) };
      return;
    }
    window.setTimeout(async () => {
      await this.loadArr(false);
      const found = inQueue() - before;
      if (this.arrShow?.key === key) this.arrShow = { ...this.arrShow, state: found > 0 ? 'found' : 'still', found };
    }, (window as any).__DASH_ARR_WAIT_MS__ ?? 10_000);
  }

  /**
   * Delete: tag the show or movie "delete" and hide it. Nothing is ever deleted. The tag list is read fresh (a tag the PM removed
   * must not send a stale id); a list that won't load stops here with nothing sent; no "delete" tag yet: make it, and check the answer.
   */
  private async arrDelete(vm: ShowVM) {
    const h = this.hass!;
    const app = appOf(vm.kind);
    const key = `${vm.kind}${vm.id}`;
    const here = () => this.arrShow?.key === key;
    this.arrShow = { ...(here() ? this.arrShow! : { key, state: 'idle' as const }), del: 'busy', err: undefined };
    try {
      const list = listOf<Tag>(await arrCall(h, TAG_CMD[app]));
      if (!list) throw new ArrError('unexpected');
      const tags = list.filter((x) => Number.isInteger(x?.id) && typeof x?.label === 'string');
      this.arrTags = { ...this.arrTags, [app]: tags };
      let tagId = deleteTagId(tags);
      if (tagId === undefined) throw new ArrError('unexpected'); // not reachable with a list in hand; never send on a guess
      if (tagId === null) {
        tagId = newDeleteTag(await arrCall(h, DEL_CMDS[app].make));
        if (tagId === null) throw new ArrError(`${app === 'sonarr' ? 'Sonarr' : 'Radarr'} didn’t make the tag`);
      }
      await arrCall(h, DEL_CMDS[app].mark, vm.kind === 'tv' ? { series_id: vm.id, tag_id: tagId } : { movie_id: vm.id, tag_id: tagId });
    } catch (e) {
      if (here()) this.arrShow = { ...this.arrShow!, del: undefined, err: arrMessage(app, e) };
      return;
    }
    this.arrHidden = { ...this.arrHidden, [vm.kind]: [...new Set([...this.arrHidden[vm.kind], vm.id])] };
    this.arr = hideDeleted(this.arr, this.arrHidden);
    this.closeSheet();
    this.arrShow = null;
    this.arrReloadSoon(); // the truth from the app, in a moment
  }

  /** Kid-safe and locked: a grown-up's PIN first, then carry on (pinned: the PIN pad replaced the sheet). Otherwise now. */
  private gate(locked: boolean, then: (pinned: boolean) => void, e?: Event) {
    if (!locked || !this.kidSafe) { then(false); return; }
    this.openPad(e);
    this.padThen = then;
  }

  /** Quality profiles and library folders, once a session. */
  private async loadArrMeta(app: ArrApp) {
    const h = this.hass!;
    const c = ADD_CMDS[app];
    await Promise.all([
      this.arrProfiles[app] ? null : arrCall(h, c.profiles).then((p) => { this.arrProfiles = { ...this.arrProfiles, [app]: records<Profile>(p) }; }).catch(() => {}),
      this.arrRoots[app] || !arrCanAdd(h, app) ? null
        : arrCall(h, c.roots).then((r) => { this.arrRoots = { ...this.arrRoots, [app]: records<RootFolder>(r).filter((x) => typeof x?.path === 'string') }; }).catch(() => {}),
      this.arrTags[app] || !(TAG_CMD[app] in (h.services?.rest_command ?? {})) ? null
        : arrCall(h, TAG_CMD[app]).then((t) => { this.arrTags = { ...this.arrTags, [app]: records<Tag>(t).filter((x) => Number.isInteger(x?.id) && typeof x?.label === 'string') }; }).catch(() => {}),
    ]);
  }

  /** The Add sheet. Opened fresh (the Media button) it forgets the last picks; `resume` (back from the PIN pad) keeps them. */
  private openArrAdd(tab: ArrTab, e?: Event, resume = false) {
    if (this.arrFound?.tab !== tab) { this.arrFound = null; this.arrAddQ = ''; }
    if (!resume) this.arrAddOpt = { monitor: 'firstSeason', when: 'released', quality: null, person: null, tags: {} };
    this.arrPop = null;
    this.openSheet({ kind: 'arradd', tab }, e);
    this.loadArrMeta(appOf(tab));
  }

  private async arrLookup(tab: ArrTab) {
    const term = this.arrAddQ.trim().slice(0, 100);
    if (!term) return;
    this.closePop(false);
    this.arrFound = { tab, list: this.arrFound?.tab === tab ? this.arrFound.list : null, busy: true, err: '' };
    try {
      const r = await arrCall(this.hass!, ADD_CMDS[appOf(tab)].lookup, { term });
      this.arrFound = { tab, list: visibleFound(foundVMs(tab, records(r)), this.arrHidden[tab]), busy: false, err: '' };
    } catch (e) { this.arrFound = { tab, list: null, busy: false, err: arrMessage(appOf(tab), e) }; }
  }

  /** The app's settings with HD's first-profile fallback filled in (to tell which tier an item is on). */
  private arrCfgEff(app: ArrApp): ArrAppCfg | undefined {
    const cfg = config.arr?.[app];
    const first = this.arrProfiles[app]?.[0]?.id;
    return cfg?.hd || !first ? cfg : { ...cfg, hd: first };
  }

  private async arrAddOne(tab: ArrTab, f: FoundVM, opt: AddOpt) {
    const h = this.hass!;
    const app = appOf(tab);
    this.arrAdded = { ...this.arrAdded, [f.key]: { state: 'adding' } };
    await this.loadArrMeta(app);
    const cfg = config.arr?.[app];
    try {
      const data = addData(tab, f, {
        profile: profileFor(opt.quality, cfg, this.arrProfiles[app]),
        root: folderFor(cfg, opt.person, this.arrRoots[app]),
        monitor: opt.monitor, when: opt.when,
        tags: tagsToSend(namedTags(cfg, this.arrTags[app]), opt.tags),
      });
      await arrCall(h, ADD_CMDS[app].add, data);
      this.arrAdded = { ...this.arrAdded, [f.key]: { state: 'added' } };
      this.arrReloadSoon();
    } catch (e) {
      const m = String((e as Error)?.message ?? '');
      this.arrAdded = { ...this.arrAdded, [f.key]: { state: 'err', msg: /answered 400/.test(m) ? 'Couldn’t add it. It may already be there.' : arrMessage(app, e) } };
    }
  }

  /** The show sheet's HD / 4K: change its quality profile (new downloads use it). */
  private async arrSetQuality(vm: ShowVM, q: Quality) {
    const app = appOf(vm.kind);
    const cfg = config.arr?.[app];
    const profile = tiersFor(cfg).includes(q) ? profileFor(q, cfg, this.arrProfiles[app]) : undefined;
    const key = `${vm.kind}${vm.id}`;
    if (!profile) return;
    this.arrQual = { key, busy: true, msg: '' };
    try {
      await arrCall(this.hass!, ADD_CMDS[app].setProfile, vm.kind === 'tv' ? { series_id: vm.id, profile_id: profile } : { movie_id: vm.id, profile_id: profile });
      await this.loadArr(true);
      this.arrQual = { key, busy: false, msg: `Now ${QUALITY_LABEL[q]}. New downloads use it.` };
    } catch (e) { this.arrQual = { key, busy: false, msg: arrMessage(app, e) }; }
  }

  /** SD | HD | 4K, only the tiers given; one tier is just its label. */
  private qualSeg(tiers: Quality[], cur: Quality | null, pick: (q: Quality, e: Event) => void, busy = false, lock: (q: Quality) => boolean = () => this.kidSafe, radio = false): TemplateResult {
    if (tiers.length < 2) return html`<span class="qone" aria-label="Quality">${QUALITY_LABEL[tiers[0] ?? 'hd']}</span>`;
    return html`<div class="seg qual" role=${radio ? 'radiogroup' : 'group'} aria-label="Quality">${tiers.map((v) => html`<button class=${`q${v}`}
      role=${radio ? 'radio' : nothing} aria-checked=${radio ? (cur === v ? 'true' : 'false') : nothing} aria-pressed=${radio ? nothing : cur === v ? 'true' : 'false'} ?disabled=${busy} @click=${(e: Event) => { if (v !== cur) pick(v, e); }}>${lock(v) ? icon(mdiLockOutline) : nothing}${QUALITY_LABEL[v]}</button>`)}</div>`;
  }

  /** Family (the shared folder, key '') and then each person on Now: the rows of the Folders table and the Add sheet's person bar. */
  private whoList(): { key: string; name: string; color: string; initial: string; picture?: string }[] {
    return [{ key: '', name: 'Family', color: 'var(--muted)', initial: '' },
      ...people(this.hass!).map((p) => ({ key: personKey(p), name: p.name, color: p.color, initial: p.initial, picture: p.picture }))];
  }

  private whoAv(w: { key: string; color: string; initial: string; picture?: string }): TemplateResult {
    return html`<span class="av wav" aria-hidden="true" style="background-color:${w.color};${w.picture ? `background-image:url('${w.picture}')` : ''}">${w.key ? (w.picture ? '' : w.initial) : icon(mdiHomeOutline)}</span>`;
  }

  /** Who an add is for when nothing was picked yet: the default from Settings if on the list, else Family (''). */
  private arrDefaultPerson(): string {
    const want = config.arr?.person ?? '';
    return people(this.hass!).map(personKey).includes(want) ? want : '';
  }

  private sheetArrAdd(tab: ArrTab): TemplateResult {
    const f = this.arrFound?.tab === tab ? this.arrFound : null;
    return html`<div class="addsheet">
      <form class="addsearch" role="search" @submit=${(e: Event) => { e.preventDefault(); this.arrLookup(tab); }}>
        <input class="arrq" type="search" enterkeyhint="search" maxlength="100" aria-label=${tab === 'tv' ? 'Find a show' : 'Find a movie'}
          placeholder=${tab === 'tv' ? 'Find a show' : 'Find a movie'} .value=${this.arrAddQ} @input=${(e: Event) => { this.arrAddQ = (e.target as HTMLInputElement).value; }}>
        <button class="sbtn" type="submit" ?disabled=${!!f?.busy || !this.arrAddQ.trim()}>${icon(mdiMagnify)}Search</button>
      </form>
      ${f?.err ? html`<p class="note" role="status">${f.err}</p>` : nothing}
      ${f?.busy && !f.list ? html`<p class="muted">Searching…</p>` : f?.list && !f.list.length ? html`<p class="muted">Nothing found. Try fewer words.</p>` : nothing}
      <div class="found">${(f?.list ?? []).map((x) => this.foundRow(tab, x))}</div>
      ${this.arrPop?.tab === tab ? this.addPop(this.arrPop) : nothing}
    </div>`;
  }

  private foundRow(tab: ArrTab, x: FoundVM): TemplateResult {
    const a = this.arrAdded[x.key];
    const locked = this.kidSafe && !kidsMayAdd(x.cert, config.kids);
    const act = x.inLib ? html`<span class="tag">In library</span>`
      : a?.state === 'added' ? html`<span class="tag added">Added ✓</span>`
      : html`<button class="sbtn addbtn ${locked ? 'locked' : ''}" ?disabled=${a?.state === 'adding'} aria-haspopup="dialog"
          @click=${(e: Event) => this.openArrPop(tab, x, e)}>${a?.state === 'adding' ? 'Adding…' : locked ? html`${icon(mdiLockOutline)}Grown-up` : 'Add'}</button>`;
    return html`<div class="frow">
      <span class="pimg tiny">${this.posterImg(x)}</span>
      <div class="ftxt"><b>${x.title}</b><small class="muted">${[x.year, x.sub].filter(Boolean).join(' · ')}</small>
        ${a?.state === 'err' ? html`<small class="ferr" role="status">${a.msg}</small>` : nothing}</div>
      <span class="rating ${x.cert ? '' : 'nr'}">${x.cert || 'Unrated'}</span>
      ${act}
    </div>`;
  }

  // ---------- Add's popover (v0.21): the choices for one result, anchored to its Add ----------

  /** Esc closes only Add's popover (the sheet stays): handled before the dialog sees it. */
  private onPopKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.arrPop) return;
    e.preventDefault(); e.stopPropagation();
    this.closePop(true);
  };
  private onResize = () => this.closePop(false);

  private openArrPop(tab: ArrTab, f: FoundVM, e: Event) {
    const app = appOf(tab);
    const cfg = config.arr?.[app];
    const m = this.arrAddOpt;
    const opt = addDefaults(cfg, namedTags(cfg, this.arrTags[app]), { person: this.arrDefaultPerson(), quality: config.arr?.quality },
      people(this.hass!).map(personKey), { person: m.person, monitor: m.monitor, when: m.when, quality: m.quality, tags: m.tags[tab] });
    this.arrPop = { tab, f, opt, btn: e.currentTarget as HTMLElement };
  }

  /** Close the popover (Cancel, a tap outside, Esc, a scroll). Cancel never changes what's remembered. */
  private closePop(refocus = true) {
    const pop = this.arrPop;
    if (!pop) return;
    for (const el of this.renderRoot.querySelectorAll<HTMLElement>('.addpop, .popcatch')) if (el.matches(':popover-open')) el.hidePopover();
    this.arrPop = null;
    const modal = this.renderRoot.querySelector('dash-modal');
    if (modal) modal.holdCancel = false;
    if (refocus && pop.btn.isConnected) requestAnimationFrame(() => pop.btn.focus());
  }

  /** Into the top layer (above the sheet): the catcher first (it takes the tap outside), then the popover, placed by its button. */
  private showPop() {
    const pop = this.renderRoot.querySelector<HTMLElement>('#addpop');
    const catcher = this.renderRoot.querySelector<HTMLElement>('.popcatch');
    if (!pop || !catcher || pop.matches(':popover-open')) return;
    catcher.showPopover();
    pop.showPopover();
    const modal = this.renderRoot.querySelector('dash-modal');
    if (modal) modal.holdCancel = true;
    this.placePop();
    pop.querySelector<HTMLElement>('button')?.focus();
  }

  /** Tablet: below its button, right edges lined up; above it when there's no room; beside it when neither fits; 8 px from every edge. The phone: a bottom sheet (CSS). */
  private placePop() {
    const pop = this.renderRoot.querySelector<HTMLElement>('#addpop');
    const btn = this.arrPop?.btn;
    if (!pop || !btn) return;
    if (matchMedia('(max-width: 760px)').matches) { pop.style.top = pop.style.left = ''; return; }
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const clampX = (x: number) => Math.max(8, Math.min(innerWidth - 8 - w, x));
    const clampY = (y: number) => Math.max(8, Math.min(innerHeight - 8 - h, y));
    let top: number, left: number;
    if (r.bottom + 8 + h <= innerHeight - 8) { top = r.bottom + 8; left = clampX(r.right - w); }
    else if (r.top - 8 - h >= 8) { top = r.top - 8 - h; left = clampX(r.right - w); }
    else { // no room above or below (a short screen): beside it, so the button stays in sight
      top = clampY(r.top + r.height / 2 - h / 2);
      left = r.left - 8 - w >= 8 ? r.left - 8 - w : clampX(r.right + 8);
    }
    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
  }

  /** Add in the popover: the lock is worked out now (adult mode may have ended), the picks are remembered, the popover goes, then the gate. */
  private popAdd(e: Event) {
    const pop = this.arrPop;
    if (!pop) return;
    const { tab, f, opt } = pop;
    const cfg = config.arr?.[appOf(tab)];
    const locked = addNeedsPin({ kidSafe: this.kidSafe, cert: f.cert, kids: config.kids, quality: opt.quality, dflt: defaultTier(config.arr?.quality, cfg) });
    this.arrAddOpt = { monitor: opt.monitor, when: opt.when, quality: opt.quality, person: opt.person, tags: { ...this.arrAddOpt.tags, [tab]: opt.tags } };
    this.closePop(false);
    this.gate(locked, (pinned) => { if (pinned) this.openArrAdd(tab, undefined, true); this.arrAddOne(tab, f, opt); }, e);
  }

  private addPop(pop: NonNullable<FamilyDashPanel['arrPop']>): TemplateResult {
    const { tab, f, opt } = pop;
    const app = appOf(tab);
    const cfg = config.arr?.[app];
    const dflt = defaultTier(config.arr?.quality, cfg);
    const set = (o: Partial<AddOpt>) => { if (this.arrPop) this.arrPop = { ...this.arrPop, opt: { ...this.arrPop.opt, ...o } }; };
    const locked = addNeedsPin({ kidSafe: this.kidSafe, cert: f.cert, kids: config.kids, quality: opt.quality, dflt });
    const who = this.whoList();
    const named = chipTags(namedTags(cfg, this.arrTags[app]));
    const on = new Set(opt.tags);
    return html`<div class="popcatch" popover="manual" aria-hidden="true" @click=${() => this.closePop(true)}></div>
      <div id="addpop" class="addpop" popover="manual" role="dialog" aria-label=${`Add ${f.title}`}>
        <div class="pophead"><b>${f.title}</b><small class="muted">${[f.year, f.cert || 'Unrated'].filter(Boolean).join(' · ')}</small></div>
        ${who.length > 1 ? html`<div class="who" role="group" aria-labelledby="wholbl"><span id="wholbl" class="wholbl">For</span>${who.map((w) => html`<button class=${w.key ? 'wbtn' : 'wbtn fam'} aria-label=${w.key ? w.name : 'Family (shared)'} title=${w.name}
          aria-pressed=${opt.person === w.key ? 'true' : 'false'} @click=${() => set({ person: w.key })}>${this.whoAv(w)}${w.key ? nothing : w.name}</button>`)}</div>` : nothing}
        ${tab === 'tv'
          ? html`<div class="seg" role="group" aria-label="Which episodes">${MONITORS.map(([v, l]) => html`<button aria-pressed=${opt.monitor === v ? 'true' : 'false'} @click=${() => set({ monitor: v })}>${l}</button>`)}</div>`
          : html`<div class="seg" role="group" aria-label="When">${WHENS.map(([v, l]) => html`<button aria-pressed=${opt.when === v ? 'true' : 'false'} @click=${() => set({ when: v })}>${l}</button>`)}</div>`}
        ${this.qualSeg(tiersFor(cfg), opt.quality, (q) => set({ quality: q }), false, (q) => this.kidSafe && q !== dflt)}
        ${named.length ? html`<div class="tagchips" role="group" aria-label="Tags">${named.map((t) => html`<button class="tagchip" aria-pressed=${on.has(t.id) ? 'true' : 'false'}
          @click=${() => set({ tags: on.has(t.id) ? opt.tags.filter((x) => x !== t.id) : [...opt.tags, t.id] })}>${on.has(t.id) ? icon(mdiCheck) : nothing}${t.name}</button>`)}</div>` : nothing}
        <div class="popfoot">
          <button class="popcancel" @click=${() => this.closePop(true)}>Cancel</button>
          <button class="popadd ${locked ? 'locked' : ''}" @click=${(e: Event) => this.popAdd(e)}>${locked ? html`${icon(mdiLockOutline)}Grown-up` : 'Add'}</button>
        </div>
      </div>`;
  }

  private posterImg(vm: { mono: string; poster: string }): TemplateResult {
    return html`<span class="pmono" aria-hidden="true">${vm.mono}</span>${vm.poster ? html`<img alt="" src=${vm.poster} loading="lazy" referrerpolicy="no-referrer"
      @error=${(e: Event) => { (e.target as HTMLElement).style.display = 'none'; }}>` : nothing}`;
  }

  private renderLibrary(tab: ArrTab): TemplateResult {
    if (arrSetup(this.hass!)[tab === 'tv' ? 'sonarr' : 'radarr'] !== 'ready') {
      return html`<div class="card empty arrsetup"><b>Not set up</b><span>Add the ${tab === 'tv' ? 'Sonarr' : 'Radarr'} address in Settings → Movies &amp; TV.</span>
        <button class="sbtn" @click=${(e: Event) => this.openSettings(e)}>Open Settings</button></div>`;
    }
    const a = this.arr;
    const loaded = tab === 'tv' ? a.series : a.movies;
    const app = appOf(tab);
    const hl = this.arrHealth[app];
    const retry = html`<button class="sbtn arrretry" @click=${() => { this.arrLibAt = this.arrQAt = Date.now(); this.loadArr(true); }}>Try again</button>`;
    if (hl?.fails && !loaded) {
      return html`<div class="card empty arrdown arrerr" role="status">${icon(mdiTelevisionOff)}<b>${hl.msg}</b>
        <span>We’ll keep trying while Media is open.${isDown(hl) ? ` Since ${atTime(hl.since, this.hass!.config.time_zone)}.` : ''}</span>${retry}</div>`;
    }
    const all = this.arrVMs(tab);
    const mode = this.arrSort[tab];
    const term = this.arrQ[tab];
    const list = filterShows(sortShows(all, this.missOnly, mode), term);
    const strip = all.length >= 20;
    const q = queueVMs(a.sQueue ?? [], a.mQueue ?? []);
    const waiting = q.filter((x) => x.waiting).length;
    const miss = this.arrMissing;
    const seen = new Set<string>();
    const empty = term.trim()
      ? html`<div class="empty"><b>${this.missOnly ? `Nothing missing matches “${term.trim()}”` : `Nothing matches “${term.trim()}”`}</b>
          <button class="sbtn libclear" @click=${() => this.libClear(tab)}>Clear</button></div>`
      : html`<div class="empty"><b>${this.missOnly ? 'Nothing missing' : 'Nothing here yet'}</b><span>${this.missOnly ? 'Everything is here.' : ''}</span></div>`;
    return html`${isDown(hl) ? html`<div class="arrstale" role="status">${icon(mdiTelevisionOff)}<span><b>${hl!.msg}.</b> Showing what was here at ${atTime(hl!.okAt, this.hass!.config.time_zone)}.</span>${retry}</div>` : nothing}
      <div class="lib ${strip ? 'az' : ''}">
        <div class="libbar">
          <div class="libfind">${icon(mdiMagnify)}
            <input class="libq" type="search" enterkeyhint="search" maxlength="100" placeholder=${tab === 'tv' ? 'Find in TV' : 'Find in Movies'}
              aria-label=${tab === 'tv' ? 'Find in TV' : 'Find in Movies'} .value=${term}
              @input=${(e: Event) => { this.arrQ = { ...this.arrQ, [tab]: (e.target as HTMLInputElement).value }; }}
              @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}>
            ${term ? html`<button class="libx" aria-label="Clear" @click=${() => this.libClear(tab)}>${icon(mdiClose)}</button>` : nothing}
          </div>
          <div class="seg libsort" role="group" aria-label="Order">
            ${([['todo', 'To do first'], ['az', 'A–Z']] as Array<[SortMode, string]>).map(([m, l]) => html`<button aria-pressed=${mode === m ? 'true' : 'false'}
              @click=${() => { this.arrSort = { ...this.arrSort, [tab]: m }; }}>${l}</button>`)}
          </div>
          <button class="missonly" aria-pressed=${this.missOnly ? 'true' : 'false'} @click=${() => { this.missOnly = !this.missOnly; }}>Missing only</button>
        </div>
        <section class="posters" aria-label="Library">
          ${!loaded ? html`<p class="muted">Loading…</p>` : !list.length ? empty : nothing}
          ${list.map((vm) => {
            const c = chipOf(vm, this.arrAll === 'searching' || (this.arrShow?.key === `${vm.kind}${vm.id}` && this.arrShow.state === 'searching'));
            const b = bucket(vm.key);
            const first = mode === 'az' && !seen.has(b) && !!seen.add(b);
            return html`<button class="poster" data-az=${first ? b : nothing} aria-label=${`${vm.title}: ${c.label}`} @click=${(e: Event) => this.openShow(vm, e)}>
              <span class="pimg">${this.posterImg(vm)}<span class="pchip ${c.kind}"><i aria-hidden="true"></i>${c.label}</span></span>
              <b>${vm.title}</b><small>${vm.sub}</small></button>`;
          })}
        </section>
        ${strip ? this.azStrip(tab, letters(list)) : nothing}
        <aside class="libside">
          <section class="card dlq" aria-labelledby="dlq">
            <div class="hd"><h2 id="dlq">Downloading</h2><span class="num">${q.length ? `${q.length - waiting} active${waiting ? ` · ${waiting} waiting` : ''}` : ''}</span></div>
            ${q.length ? q.map((x) => html`<div class="qrow">
              <b>${x.title}</b><span class="muted">${x.what}</span>
              <div class="qbar"><span class="prog" role="progressbar" aria-valuenow=${x.pct} aria-valuemin="0" aria-valuemax="100" aria-label=${`${x.title} downloaded`}><i style="width:${x.pct}%" class=${x.pct >= 100 ? 'done' : ''}></i></span><small class="num">${x.left}</small></div>
            </div>`) : html`<p class="muted">Nothing downloading.</p>`}
          </section>
          <section class="card missbox" aria-label="Missing">
            <p><b class="num">${miss.total} missing</b> <span class="muted">${miss.total ? `across ${miss.titles} ${miss.titles === 1 ? 'show or movie' : 'shows and movies'}` : ''}</span></p>
            <button class="findall ${this.arrAll}" ?disabled=${!miss.total || this.arrAll === 'searching'} @click=${(e: Event) => this.gate(!config.kids.find, () => this.arrSearchAll(), e)}>
              ${icon(this.arrAll === 'searching' ? mdiClockOutline : this.kidSafe && !config.kids.find ? mdiLockOutline : mdiMagnify)}${this.arrAll === 'searching' ? `Searching for ${miss.total}…` : miss.total ? 'Find all missing' : 'Nothing missing'}</button>
          </section>
        </aside>
      </div>`;
  }

  private libClear(tab: ArrTab) {
    this.arrQ = { ...this.arrQ, [tab]: '' };
    this.updateComplete.then(() => (this.renderRoot.querySelector('.libq') as HTMLInputElement | null)?.focus());
  }

  /**
   * The A–Z strip beside the posters (a library of 20 or more). Buttons for the keyboard and screen readers; a finger
   * anywhere on the column picks by height: a big bubble shows the letter, a drag jumps as it changes, a tap on lift.
   */
  private azStrip(tab: ArrTab, have: string[]): TemplateResult {
    const on = new Set(have);
    const at = this.azAt;
    return html`<nav class="azstrip" aria-label="Jump to letter"
        @pointerdown=${(e: PointerEvent) => this.azDown(tab, e)} @pointermove=${(e: PointerEvent) => this.azMove(e)}
        @pointerup=${(e: PointerEvent) => this.azUp(e)} @pointercancel=${() => { this.azDrag = undefined; this.azAt = null; }}>
        ${AZ.map((l) => html`<button aria-label=${`Jump to ${l === '#' ? 'numbers' : l.toUpperCase()}`} aria-disabled=${on.has(l) ? 'false' : 'true'} tabindex="0"
          @click=${(e: MouseEvent) => { if (!e.detail) this.azJump(tab, l); }}>${l === '#' ? '#' : l.toUpperCase()}</button>`)}
      </nav>
      ${at ? html`<div class="azbubble" aria-hidden="true" style=${`top:${at.y}px;left:${at.x}px`}>${at.letter === '#' ? '#' : at.letter.toUpperCase()}</div>` : nothing}`;
  }

  /** The letter under a finger at `y` on the strip: that one if it has titles, else the next one that has, else the one before. */
  private azPick(nav: HTMLElement, y: number): string | null {
    const r = nav.getBoundingClientRect();
    const i = Math.max(0, Math.min(AZ.length - 1, Math.floor(((y - r.top) / Math.max(1, r.height)) * AZ.length)));
    const btns = [...nav.querySelectorAll('button')];
    const ok = (k: number) => btns[k]?.getAttribute('aria-disabled') !== 'true';
    for (let k = i; k < AZ.length; k++) if (ok(k)) return AZ[k];
    for (let k = i - 1; k >= 0; k--) if (ok(k)) return AZ[k];
    return null;
  }

  private azBubble(nav: HTMLElement, letter: string, y: number) {
    const r = nav.getBoundingClientRect();
    this.azAt = { letter, y: Math.max(8, Math.min(innerHeight - 104, y - 48)), x: Math.max(8, r.left - 112) };
  }

  private azDown(tab: ArrTab, e: PointerEvent) {
    const nav = e.currentTarget as HTMLElement;
    e.preventDefault();
    nav.setPointerCapture?.(e.pointerId);
    const l = this.azPick(nav, e.clientY);
    this.azDrag = { id: e.pointerId, moved: false, tab };
    if (l) this.azBubble(nav, l, e.clientY);
  }

  private azMove(e: PointerEvent) {
    const d = this.azDrag;
    if (!d || d.id !== e.pointerId) return;
    const nav = e.currentTarget as HTMLElement;
    const l = this.azPick(nav, e.clientY);
    if (!l) return;
    const changed = l !== this.azAt?.letter;
    this.azBubble(nav, l, e.clientY);
    if (changed) { d.moved = true; this.azJump(d.tab, l); }
  }

  private azUp(e: PointerEvent) {
    const d = this.azDrag;
    if (!d || d.id !== e.pointerId) return;
    const l = this.azAt?.letter;
    this.azDrag = undefined;
    this.azAt = null;
    if (!d.moved && l) this.azJump(d.tab, l);
  }

  /** Switch to A–Z if needed, then put the first title under `letter` at the top. */
  private async azJump(tab: ArrTab, letter: string) {
    if (this.arrSort[tab] !== 'az') { this.arrSort = { ...this.arrSort, [tab]: 'az' }; await this.updateComplete; }
    const el = this.renderRoot.querySelector(`.poster[data-az="${letter}"]`) as HTMLElement | null;
    el?.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
  }

  /** Watching a season: its flag (future episodes) and its existing episodes, as Sonarr's own season toggle does. Then read Sonarr again. */
  private async arrSetSeason(vm: ShowVM, n: number, on: boolean) {
    const h = this.hass!;
    const key = `tv${vm.id}`;
    const ids = (this.arrShow?.key === key ? this.arrShow.eps ?? [] : []).filter((e) => e.seasonNumber === n).map((e) => e.id);
    this.arrWatchBusy = { key, n };
    let err = '';
    try {
      await arrCall(h, ARR.sSetSeason, { series_id: vm.id, season: n, monitored: on });
      for (const part of chunks(ids)) await arrCall(h, ARR.sSetEpisodes, { episode_ids: part, monitored: on });
    } catch (e) { err = arrMessage('sonarr', e); }
    await this.loadArr(true); // the truth comes from Sonarr, after an error too
    try {
      const eps = records<Episode>(await arrCall(h, ARR.episodes, { series_id: vm.id }));
      if (this.arrShow?.key === key) this.arrShow = { ...this.arrShow, eps, err };
    } catch (e) { if (this.arrShow?.key === key) this.arrShow = { ...this.arrShow, err: err || arrMessage('sonarr', e) }; }
    this.arrWatchBusy = null;
  }

  /** Watching a movie: its flag in Radarr. */
  private async arrSetMovie(vm: ShowVM, on: boolean) {
    const key = `mv${vm.id}`;
    this.arrWatchBusy = { key, n: 0 };
    let err = '';
    try { await arrCall(this.hass!, ARR.mSetMonitored, { movie_id: vm.id, monitored: on }); } catch (e) { err = arrMessage('radarr', e); }
    await this.loadArr(true);
    if (this.arrShow?.key === key) this.arrShow = { ...this.arrShow, err };
    this.arrWatchBusy = null;
  }

  /** A Watching toggle: on (glow, a lamp dot) or off; busy while saving; 🔒 on the kid-safe tablet (a grown-up either way). */
  private watchBtn(label: string, on: boolean, busy: boolean, act: (e: Event) => void): TemplateResult {
    return html`<button class="watch ${on ? 'on' : ''} ${busy ? 'busy' : ''}" aria-pressed=${on ? 'true' : 'false'} ?disabled=${busy || !!this.arrWatchBusy}
      aria-label=${`${label}: ${on ? 'watching' : 'not watching'}`} @click=${act}>${busy ? 'Saving…' : html`${this.kidSafe ? icon(mdiLockOutline) : on ? html`<i class="lampdot" aria-hidden="true"></i>` : nothing}${on ? 'Watching' : 'Not watching'}`}</button>`;
  }

  private sheetShow(vm: ShowVM): TemplateResult {
    const h = this.hass!;
    const tz = h.config.time_zone;
    const key = `${vm.kind}${vm.id}`;
    const st = this.arrShow?.key === key ? this.arrShow : null;
    const tv = vm.kind === 'tv';
    const app = appOf(vm.kind);
    const cfg = config.arr?.[app];
    const series = tv ? this.arr.series?.find((x) => x.id === vm.id) : undefined;
    const movie = tv ? undefined : this.arr.movies?.find((x) => x.id === vm.id);
    const item = series ?? movie;
    const sv = tv && st?.eps ? seasonsVM(st.eps, this.now, tz, series?.seasons) : null;
    const dlEps = new Set((this.arr.sQueue ?? []).filter((q) => q.seriesId === vm.id).map((q) => q.episodeId));
    const n = tv ? sv?.missingIds.length ?? vm.missing : vm.missing;
    const state = st?.state ?? 'idle';
    const btn = state === 'searching' ? { cls: 'searching', ic: mdiClockOutline, label: 'Searching… you can close this' }
      : state === 'found' ? { cls: 'found', ic: mdiCheck, label: `Found ${st!.found} · it’s in Downloading` }
      : state === 'still' ? { cls: 'still', ic: mdiClockOutline, label: 'Still looking. It will download when found.' }
      : { cls: '', ic: mdiMagnify, label: tv ? `Find the ${n} missing episode${n === 1 ? '' : 's'}` : 'Find this movie' };
    const meta = tv ? (series ? airMeta(series, this.now, tz) : vm.sub) : movie ? movieMeta(movie) : vm.sub;
    const who = this.whoList();
    const owner = item ? ownerOf(item, cfg, this.arrRoots[app], who.slice(1).map((w) => w.key)) : null;
    const w = owner === null ? null : who.find((x) => x.key === owner);
    const tags = itemTags(item?.tags, namedTags(cfg, this.arrTags[app]));
    const canWatch = arrCanWatch(h, app);
    const busy = this.arrWatchBusy?.key === key ? this.arrWatchBusy : null;
    const reopen = (pinned: boolean) => { if (pinned) this.openSheet({ kind: 'show', tab: vm.kind, id: vm.id }); };
    const watchNote = !canWatch ? html`<p class="muted small watchnote">To change Watching, run the installer line again (Settings → Movies &amp; TV).</p>` : nothing;
    const quality = (() => {
      const tiers = tiersFor(cfg);
      if (!arrCanAdd(h, app) || tiers.length < 2) return nothing;
      const qs = this.arrQual?.key === key ? this.arrQual : null;
      const cur = qualityOf(item?.qualityProfileId, this.arrCfgEff(app), config.arr?.quality);
      return html`<div class="qualrow showqual"><span class="qlbl">Quality</span>${this.qualSeg(tiers, cur, (q, e) => this.gate(true, (pinned) => {
        reopen(pinned);
        this.arrSetQuality(vm, q);
      }, e), !!qs?.busy, (q) => this.kidSafe && q !== cur, true)}${qs?.msg ? html`<small class="muted" role="status">${qs.msg}</small>` : nothing}</div>`;
    })();
    // Preview: movies only, and only while the house hasn't turned it off. No frame exists until a person taps.
    const pv = tv || config.arr?.preview === false ? null : (() => {
      const p = previewOf({ trailerId: movie?.youTubeTrailerId, online: this.online, down: isDown(this.arrHealth[app]), origin: location.origin, base: import.meta.env.DEV ? window.__DASH_PREVIEW_BASE__ : undefined });
      const locked = p.state === 'ready' && previewNeedsPin({ kidSafe: this.kidSafe, cert: movie?.certification, kids: config.kids });
      const ic = p.state === 'ready' ? (locked ? mdiLockOutline : mdiPlay) : p.state === 'offline' ? mdiVideoOffOutline : null;
      const tap = (e: Event) => {
        if (p.state !== 'ready') return;
        this.gate(locked, (pinned) => {
          reopen(pinned);
          this.preview = { key, src: p.src, title: vm.title, since: this.now.getTime(), sinceReal: Date.now() };
        }, e);
      };
      return html`<button class="previewbtn ${p.state}${locked ? ' locked' : ''}" ?disabled=${p.state !== 'ready'} @click=${tap}>${ic ? icon(ic) : nothing}${PREVIEW_LABEL[p.state]}</button>`;
    })();
    // Delete: tags the title "delete" in Sonarr or Radarr; the dashboard then hides it. Absent when the package lacks the calls;
    // off while the app is down or the tablet offline (HA4). Kid-safe: a lock, then the PIN, then the sheet comes back on the confirm row.
    const delState = st?.del;
    const setDel = (del: 'confirm' | undefined, focus: string) => {
      this.arrShow = { ...(st ?? { key, state: 'idle' as const }), del };
      this.updateComplete.then(() => requestAnimationFrame(() => this.renderRoot.querySelector<HTMLElement>(focus)?.focus())); // queried: the row was just swapped in
    };
    const delOff = isDown(this.arrHealth[app]) || !this.online; // HA4: also while the confirm row is open
    // The row shows only in adult mode (it ends after grownUpSeconds idle; the PIN opened it, not the screen's mode now), or while a
    // delete that was authorised is in flight. Otherwise the locked Delete button is back and the next tap asks for the PIN again.
    const deleteBlock = !item || !arrCanDelete(h, app) ? nothing
      : delState && (!this.kidSafe || delState === 'busy') ? html`<div class="delrow" role="group" aria-label=${`Delete ${vm.title}`}>
          <p>Delete “${vm.title}”? It leaves the dashboard now. A grown-up removes it for good later.</p>
          <div class="delbtns">
            <button class="delcancel" ?disabled=${delState === 'busy'} @click=${() => setDel(undefined, '.delshow')}>Cancel</button>
            <hold-button class="delhold" ?busy=${delState === 'busy'} ?disabled=${delOff} style="--hold-h:var(--tap);--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label=${delState === 'busy' ? 'Deleting…' : 'Hold to delete'}
              spoken=${`Delete ${vm.title}, hold`} duration="1200" @confirm=${() => this.kidSafe ? setDel(undefined, '.delshow') : this.arrDelete(vm)}></hold-button>
          </div></div>`
      : html`<button class="delshow" ?disabled=${delOff}
          @click=${(e: Event) => this.gate(true, (pinned) => { reopen(pinned); setDel('confirm', '.delcancel'); }, e)}>${icon(this.kidSafe ? mdiLockOutline : mdiDeleteOutline)}Delete</button>`;
    const pills = (m: { id: number; ep: string; name: string; aired: string }) => {
      const s = dlEps.has(m.id) ? 'Downloading' : state === 'searching' ? 'Searching…' : state === 'still' ? 'Still looking' : `Missing · aired ${m.aired}`;
      return html`<div class="mep"><b class="num">${m.ep}</b><span>${m.name}</span><small class=${s === `Missing · aired ${m.aired}` ? '' : 'busy'}>${s}</small></div>`;
    };
    return html`<div class="showsheet">
      <div class="showhead">
        <span class="pimg hd">${this.posterImg(vm)}</span>
        <div class="shtxt">
          <h2>${vm.title}</h2>
          ${meta ? html`<p class="muted">${meta}</p>` : nothing}
          ${w || tags.length ? html`<div class="shchips">
            ${w ? html`<span class="whochip">${this.whoAv(w)}${w.key ? `In ${w.name}’s folder` : 'In the family folder'}</span>` : nothing}
            ${tags.map((t) => html`<span class="itag">${t}</span>`)}
          </div>` : nothing}
          ${pv ?? nothing}
        </div>
        <button class="x" aria-label="Close" @click=${() => this.closeSheet()}>${icon(mdiClose)}</button>
      </div>
      ${quality}
      ${st?.err ? html`<p class="note" role="status">${st.err}</p>` : nothing}
      ${tv ? (!sv ? html`<p class="muted">Loading episodes…</p>` : html`<div class="seasons">
        ${series?.monitored === false ? html`<p class="muted small watchnote">Not watching this show. Turn it on in Sonarr first.</p>` : watchNote}
        ${sv.next ? html`<div class="season"><div class="srow"><b>Coming up</b><span class="muted num">${sv.next}</span></div></div>` : nothing}
        ${sv.seasons.map((se) => html`<div class="season">
          <div class="srow"><b>${se.name}</b><span class="prog"><i style="width:${Math.min(100, se.pct)}%" class="done"></i></span><span class="muted num have">${se.have}</span>
            ${series?.monitored !== false && canWatch ? this.watchBtn(se.name, se.watching, busy?.n === se.n, (e) => this.gate(this.kidSafe, (pinned) => {
              reopen(pinned);
              this.arrSetSeason(vm, se.n, !se.watching);
            }, e)) : nothing}</div>
          ${se.missing.map(pills)}
        </div>`)}
      </div>`)
      : html`<div class="seasons">${watchNote}<div class="season"><div class="srow"><b>This movie</b>
          <span class="muted mstatus">${vm.downloading ? 'Downloading' : movie?.hasFile ? 'Here' : vm.soon ? 'Not out yet' : vm.missing ? 'Missing' : movie?.monitored ? 'Watching for it' : 'Not watching'}</span>
          ${canWatch && movie ? this.watchBtn('This movie', !!movie.monitored, !!busy, (e) => this.gate(this.kidSafe, (pinned) => {
            reopen(pinned);
            this.arrSetMovie(vm, !movie.monitored);
          }, e)) : nothing}</div></div></div>`}
      ${n > 0 || state !== 'idle' ? html`<button class="findshow ${btn.cls}" ?disabled=${state === 'searching' || (tv && !sv)}
        @click=${(e: Event) => (state === 'idle' || state === 'still' ? this.gate(!config.kids.find, (pinned) => {
          reopen(pinned);
          this.arrSearchShow(vm, sv?.missingIds ?? []);
        }, e) : undefined)}>${icon(this.kidSafe && !config.kids.find && state === 'idle' ? mdiLockOutline : btn.ic)}${btn.label}</button>` : nothing}
      ${deleteBlock}
      ${this.preview?.key === key ? html`<dash-preview open .src=${this.preview.src} .label=${this.preview.title} @previewclose=${this.closePreview}></dash-preview>` : nothing}
    </div>`;
  }

  private renderMedia(): TemplateResult {
    const t = arrTabs(this.hass!, !!this.hass!.user?.is_admin);
    const tab = this.mediaTab === 'tv' && t.tv ? 'tv' : this.mediaTab === 'mv' && t.mv ? 'mv' : 'play';
    if (!t.tv && !t.mv) return this.renderPlaying(true);
    const tabs: Array<['play' | ArrTab, string, number | null]> = [['play', 'Playing', null],
      ...(t.tv ? [['tv', 'TV', this.arr.series?.length ?? null] as ['tv', string, number | null]] : []),
      ...(t.mv ? [['mv', 'Movies', this.arr.movies?.length ?? null] as ['mv', string, number | null]] : [])];
    return html`<div class="page-h mediah"><h1>Media</h1>
        <div class="seg" role="tablist" aria-label="Media">${tabs.map(([k, label, n]) => html`<button role="tab" aria-selected=${tab === k ? 'true' : 'false'}
          @click=${() => { this.mediaTab = k; }}>${label}${n != null ? html` <span class="num cnt">${n}</span>` : nothing}</button>`)}</div>
        ${tab !== 'play' ? html`<button class=${`arrrefresh ${this.arrRefreshing ? 'busy' : ''}`} aria-label=${tab === 'tv' ? 'Refresh TV' : 'Refresh movies'} title="Refresh"
          ?disabled=${this.arrRefreshing} @click=${() => this.arrRefresh()}>${icon(mdiRefresh)}</button>` : nothing}
        ${tab !== 'play' && arrCanAdd(this.hass!, appOf(tab)) && arrSetup(this.hass!)[appOf(tab)] === 'ready'
          ? html`<button class="arradd" @click=${(e: Event) => this.openArrAdd(tab, e)}>${icon(mdiAdd)}${tab === 'tv' ? 'Add a show' : 'Add a movie'}</button>` : nothing}
      </div>
      ${tab === 'play' ? this.renderPlaying(false) : this.renderLibrary(tab)}`;
  }

  private renderPlaying(head: boolean): TemplateResult {
    const kindOf = (m: MediaVM) => mediaKind(this.hass!.states[m.entity], m.name);
    // Screens stay listed when unavailable (a TV that is off at the wall reads that way), as a plain Off tile.
    const list = media(this.hass!).filter((m) => !m.unavailable || kindOf(m) === 'device');
    const active = list.filter((m) => m.active && !m.unavailable);
    const rest = list.filter((m) => !m.active || m.unavailable);
    const isTv = (m: MediaVM) => kindOf(m) === 'device';
    const says = active.length ? `${active.length} playing` : 'Nothing playing';
    return html`${head ? html`<div class="page-h"><h1>Media</h1><span class="muted">${says}</span></div>` : html`<p class="muted playing">${says}</p>`}
      ${active.length ? html`<div class="mgrid">${active.map((m) => html`<section class="card mcard" aria-label=${m.name}>
        <button class="art" aria-label=${`${m.name}: details`} style=${m.picture ? `background-image:url('${m.picture}')` : ''}
          @click=${(e: Event) => this.openSheet({ kind: 'device', id: m.entity, name: m.name }, e)}>${m.picture ? nothing : icon(isTv(m) ? mdiTelevision : mdiSpeaker)}</button>
        <div class="minfo">
          <span class="muted">${m.name}${m.app ? ` · ${m.app}` : ''}</span>
          <b>${m.title ?? (m.state === 'on' ? 'On' : m.state)}</b>
          ${m.artist && m.artist !== m.app ? html`<span class="muted">${m.artist}</span>` : nothing}
        </div>
        ${this.transport(m)}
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
              : html`<div class="tile off-line" style="border-style:solid">${icon(ic)}<span>${m.name}<small>${m.state === 'off' || m.unavailable ? 'Off' : 'Idle'}</small></span></div>`)}
          </div>
        </section>`;
      })}
`;
  }

  /** Every leak sensor: Dry, Wet (red) or Offline, with its battery when the device has one. */
  private renderWater(): TemplateResult | typeof nothing {
    const h = this.hass!;
    const leaks = house(h).leaks;
    if (!leaks.length) return nothing;
    const wet = leaks.filter((l) => h.states[l.entity]?.state === 'on').length;
    return html`<section class="card water" aria-labelledby="wt">
      <div class="hd"><h2 id="wt">Water</h2><span>${wet ? html`<b class="bad">${wet} wet</b>` : 'All dry'}</span></div>
      <dl class="facts leaks">
        ${leaks.map((l) => {
          const e = h.states[l.entity];
          const off = isUnavailable(e);
          const b = deviceBattery(h, l.entity);
          return html`<div><dt>${l.name}</dt><dd class=${off ? 'off' : e!.state === 'on' ? 'bad' : ''}>${off ? 'Offline' : e!.state === 'on' ? 'Wet' : 'Dry'}${b != null ? html` <small class="num bat" aria-label=${`battery ${b}%`}>${icon(mdiBatteryOutline)}${b}%</small>` : nothing}</dd></div>`;
        })}
      </dl>
    </section>`;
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
            </dl>
          </section>` : nothing}
          ${this.renderWater()}
        </div>
        <section class="card" aria-labelledby="cm">
          <div class="hd"><h2 id="cm">Cameras</h2><span>${icon(mdiCctv, 'i')}</span></div>
          <div class="cams">
            ${H.cameras.map((c) => {
              const e = h.states[c.entity];
              const motion = !!c.motion && h.states[c.motion]?.state === 'on';
              const pic = e?.attributes.entity_picture as string | undefined;
              return html`<button class="cam" aria-label=${`${c.name} camera: open live view`} ?disabled=${isUnavailable(e)}
                @click=${(ev: Event) => this.openSheet({ kind: 'camera', id: c.entity, name: c.name }, ev)}>
                ${pic && !isUnavailable(e) ? html`<img alt="" src=${`${pic}${pic.includes('?') ? '&' : '?'}t=${this.camTick}`} loading="lazy" @error=${(ev: Event) => { (ev.target as HTMLElement).style.display = 'none'; }}>` : nothing}
                <span class="lbl">${c.name}</span>${motion ? html`<span class="mo">Motion</span>` : nothing}
              </button>`;
            })}
          </div>
        </section>
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'family-dash-panel': FamilyDashPanel }
}
