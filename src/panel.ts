import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  mdiCctv, mdiFire, mdiHomeOutline, mdiLightbulb, mdiLightbulbOutline, mdiLock, mdiLockOpenVariant, mdiMenu, mdiMinus, mdiPlus,
  mdiShieldHomeOutline, mdiThermometer, mdiWeatherNight, mdiWeatherSunny, mdiMusicNote, mdiSpeaker, mdiUpdate, mdiPalette,
  mdiExitToApp, mdiPowerSleep, mdiBlur, mdiMolecule, mdiChevronRight, mdiCalendarMonthOutline, mdiWaterOutline,
  mdiWeatherWindy, mdiBatteryOutline, mdiWater, mdiSofaOutline, mdiToggleSwitchOutline, mdiToggleSwitchOffOutline, mdiFan,
  mdiWaterPercent, mdiTelevision, mdiCheck, mdiBellOutline, mdiChevronDown, mdiCogOutline, mdiTelevisionOff,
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
import { activeAt } from './preview';
import { classify, Gestures, SwipeNav, swipeBlocked } from './gestures';
import { isNewer, reloadTo, served } from './freshness';
import { lockedFor, parseAdmin, PIN_ADMIN_KEY, type PinAdmin, type PinRecord, type SetupWindow } from './pin';
import {
  adults, air, alerts, APPLIANCE_ICON, applianceChips, applianceIcon, nowAppliances, type AlertVM, batteries,
  calendarsAvailable, deviceBattery, deviceDetails, lightCaps, mediaKind, MODE_LABEL, climate as climateVM, climates,
  toggle as toggleVM, isUnavailable, lights, people, round, scenes, eventTitle, weatherInfo, type AirVM, type ClimateVM,
} from './model';
import { rain, type RainPer } from './rain';
import { ART_KEY, ArtHistory, choose, nextCandidate, periodMs, pickIndex, provider, readPick, slotOf, type Art, type Candidates, type Pick, type Provider } from './art';
import { normalizeStyle } from './art-styles';
import { type ArtSource, editMode, effective, SETTINGS_KEY, validate, type EditMode, type Stored } from './settings';
import { LiveStream } from './camera-stream';
import {
  isDown, type ArrHealth, personKey, type Tag, type AddOpt, type FoundVM, type Monitor, type Quality, type RootFolder,
  type When, arrSetup, type ArrLib, type SortMode, type ArrApp, type ArrTab, type Episode, type Profile,
} from './arr';
import { styles } from './styles';
import { clock, dayLabel, dayOffset, hour24, longDate, shortHour, since, type CalRange } from './time';
import type { CalEvent, Forecast, Hass } from './types';
import {
  type Draft, type Grade, LOADER_HINT_KEY, type Pad, type Sheet, type View, atTime, icon, kidUser,
} from './screens/shared';
import { loadPins, onPinAdmin, renderAdultBar, renderGrownUp, savePins, sheetPin, tapPerson } from './screens/kidsafe';
import { CAL_KEY, CAL_RANGES, loadCalendar, loadEvents, renderCalendar, setCal, sheetAdd, sheetEvent } from './screens/calendar';
import { openSettings, sheetSettings } from './screens/settings';
import { arrTick, arrVMs, closePop, loadArr, pingArr, sheetArrAdd, showPop } from './screens/media-arr';
import { mediaControls, renderMedia, sheetShow } from './screens/media';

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

@customElement('family-dash-panel')
export class FamilyDashPanel extends LitElement {
  static styles = styles;

  @property({ attribute: false }) hass?: Hass;
  @property({ type: Boolean }) narrow = false;
  /** Set by panel_custom: `panel.config` holds the house settings from YAML. */
  @property({ attribute: false }) panel?: { config?: Partial<DashConfig> };
  @property({ reflect: true }) grade: Grade = 'day';

  @state() view: View = 'now';
  @state() private floor = '';
  @state() now = new Date();
  @state() private gradeOverride: Grade | null = null;
  @state() private hourly: Forecast[] | null = null;
  @state() private daily: Forecast[] | null = null;
  @state() events: CalEvent[] = [];
  /** Adult mode on the kid-safe tablet: '' after a grown-up's hold, else the adult's person id. */
  @state() adultBy: string | null = null;
  @state() pins: PinRecord | null = null;
  /** The PIN record couldn't be read (older HA, or offline): say so instead of hiding the PIN way in. */
  @state() pinsErr = false;
  @state() pad: Pad | null = null;
  pinSeq = 0;
  @state() private pending: Record<string, string> = {};
  @state() private targets: Record<string, number> = {};
  @state() error = '';
  @state() private camTick = 0;
  @state() updating = '';
  @state() private loaderHintSeen = (() => { try { return localStorage.getItem(LOADER_HINT_KEY) === '1'; } catch { return true; } })();
  @state() phone = false;
  @state() private lastTouch = Date.now();
  /** A trailer open over a movie's sheet. `since` is on the `now` clock (lastTouch's), `sinceReal` on Date.now() (lastReal's). */
  @state() preview: { key: string; src: string; title: string; since: number; sinceReal: number } | null = null;
  /** Is the browser online? (The harness can say no.) A trailer needs it. */
  @state() online = !window.__DASH_OFFLINE__ && navigator.onLine;
  /** Sleep (rail button): the Night clock or art right away, until the next touch. */
  @state() private sleepNow = false;
  /** Settings sheet: Custom… picked, text not typed yet. */
  @state() artCustom = false;
  @state() sheet: Sheet | null = null;
  @state() private sliding: Record<string, number> = {};
  @state() private showAll = false;
  /** Rows of scenes and lights that fit in Now's right column (the wall tablet is short); null = all. */
  @state() private sceneRows: number | null = null;
  @state() private lightRows: number | null = null;
  @state() private nowTight = false;
  /** Settings from the ⚙ sheet: the house layer (system data) and this login's layer (kid-safe tablet). */
  @state() houseLayer: Stored = {};
  @state() tabletLayer: Stored = {};
  /** False when this Home Assistant has no system data store (older versions): YAML only. */
  @state() sysOk = true;
  @state() setDraft: Stored | null = null;
  @state() setMsg = '';
  @state() setFind = '';
  /** The painting on screen in art mode (kept per screen, so a reload keeps it). */
  @state() private artPick: Pick | null = null;
  private artBusy = false;
  /** Why no painting could be loaded (shown small on the fallback screen). */
  @state() private artWhy = '';
  private artRetryAt = 0;
  private artProviders: Record<string, Provider> = {};
  /** The section whose Save was pressed (its message shows there); '' = the top. */
  setMsgAt = '';
  @state() private camLive = true;
  /** The camera sheet: connecting (snapshot shown), video (WebRTC/HLS), mjpeg (proxy stream; snapshot if it fails). */
  @state() private camMode: 'connecting' | 'video' | 'mjpeg' = 'connecting';
  private camStream?: LiveStream;
  private camGen = 0;
  private visTimer = 0;
  @state() calRange: CalRange = 'week';
  @state() calHidden: string[] = [];
  @state() calMonth = 0;
  @state() calDay = '';
  @state() calEvents: CalEvent[] | null = null;
  @state() draft: Draft | null = null;
  /** The calendar the last event was added to: the next form starts there. */
  calLast = '';
  calLoaded = '';
  private newer = '';
  /** Real time of the last touch (the dev harness may freeze `now`). */
  lastReal = Date.now();
  private opener?: HTMLElement;
  private gest = new Gestures();
  private slideSent: Record<string, number> = {};
  /** Admin PIN controls (system data) and this tablet's own setup window. */
  @state() pinAdmin: PinAdmin = {};
  @state() setupWin: SetupWindow = { until: 0 };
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
  @state() mediaTab: 'play' | ArrTab = 'play';
  @state() missOnly = false;
  /** The library's search and order, per tab, for this session only (v0.21). */
  @state() arrQ: Record<ArrTab, string> = { tv: '', mv: '' };
  @state() arrSort: Record<ArrTab, SortMode> = { tv: 'todo', mv: 'todo' };
  /** The A–Z strip under a finger: the letter in the bubble and where the finger is. */
  @state() azAt: { letter: string; y: number; x: number } | null = null;
  azDrag?: { id: number; moved: boolean; tab: ArrTab };
  @state() arr: ArrLib = {};
  /** Ids of the shows (tv) and movies (mv) tagged "delete": hidden from every list (v0.24). */
  @state() arrHidden: { tv: number[]; mv: number[] } = { tv: [], mv: [] };
  @state() arrAll: 'idle' | 'searching' = 'idle';
  /** The open show's episodes and its search: searching, found N, or still looking. */
  @state() arrShow: { key: string; eps?: Episode[]; state: 'idle' | 'searching' | 'found' | 'still'; found?: number; err?: string; del?: 'confirm' | 'busy' } | null = null;
  @state() arrProfiles: Partial<Record<ArrApp, Profile[]>> = {};
  /** Library folders, per session (Add uses the one picked in Settings, else the first). */
  @state() arrRoots: Partial<Record<ArrApp, RootFolder[]>> = {};
  @state() arrTags: Partial<Record<ArrApp, Tag[]>> = {};
  /** The Add sheet: what was searched, what came back, and each result's add. */
  @state() arrAddQ = '';
  @state() arrFound: { tab: ArrTab; list: FoundVM[] | null; busy: boolean; err: string } | null = null;
  @state() arrAdded: Record<string, { state: 'adding' | 'added' | 'err'; msg?: string }> = {};
  @state() arrAddOpt: { monitor: Monitor; when: When; quality: Quality | null; person: string | null; tags: Partial<Record<ArrTab, number[]>> } =
    { monitor: 'firstSeason', when: 'released', quality: null, person: null, tags: {} };
  /** Add's popover: the result it's for, its picks, and the button it came from (focus goes back there). */
  @state() arrPop: { tab: ArrTab; f: FoundVM; opt: AddOpt; btn: HTMLElement } | null = null;
  /** A Watching toggle while its calls run: which show, which season (0: the movie). */
  @state() arrWatchBusy: { key: string; n: number } | null = null;
  /** The show sheet's HD/4K change. */
  @state() arrQual: { key: string; busy: boolean; msg: string } | null = null;
  /** After a grown-up's PIN: carry on with what was tapped (add, find, quality). */
  padThen: ((pinned: boolean) => void) | null = null;
  arrLibAt = 0;
  /** How Sonarr and Radarr have been answering (the library card and a notice on Now when they're down). */
  @state() arrHealth: Partial<Record<ArrApp, ArrHealth>> = {};
  arrPingAt = 0;
  arrQAt = 0;
  /** Settings → Updates: the check the admin asked for. */
  @state() updCheck: 'idle' | 'checking' | 'done' | 'error' = 'idle';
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
    this.timers.push(window.setInterval(() => loadEvents(this), 15 * 60_000));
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
    if (this.arrPop) showPop(this);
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
      if (!this.started) { this.started = true; this.subscribe(); this.subscribeSettings(); loadEvents(this); loadPins(this); }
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
    if (changed.has('view') && this.view === 'calendar') loadCalendar(this);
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
  applyEffective() {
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
      const unsub = await h.connection.subscribeMessage<{ value: unknown }>((m) => onPinAdmin(this, parseAdmin(m?.value)),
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

  get settingsMode(): EditMode {
    const h = this.hass!;
    const mode = editMode({
      isAdmin: !!h.user?.is_admin, kidLogin: kidUser(h), adultActive: this.adultActive, adultBy: this.adultBy,
      settingsAdults: config.settingsAdults ?? adults(h).map((a) => a.id),
    });
    return mode === 'house' && !this.sysOk ? 'read' : mode;
  }

  setCal(patch: { range?: CalRange; hidden?: string[]; month?: number }) { return setCal(this, patch); }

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

  get sleeping(): boolean {
    const h = this.hass;
    if (!h || !kidUser(h)) return false;
    if (this.sleepNow && (this.nightHours || !config.art?.enabled)) return true; // Sleep: art off → the Night clock, day or night
    return this.nightHours && this.now.getTime() - this.activeSince() > config.night.idleMinutes * 60_000;
  }

  /** Art mode: after its idle time, outside night hours (the Night clock wins at night). Kid-safe screens unless "every screen". */
  get artOn(): boolean {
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

  get kidSafe(): boolean {
    return kidUser(this.hass) && !this.adultActive;
  }

  /** Adult mode lasts while someone keeps touching the screen (grownUpSeconds of idle ends it). */
  private get adultActive(): boolean {
    const limit = (window as any).__DASH_ADULT_MS__ ?? config.grownUpSeconds * 1000; // dev harness can shorten it
    return this.adultBy !== null && Date.now() - this.lastReal <= limit;
  }

  async call(domain: string, service: string, entity: string, data: Record<string, unknown> = {}) {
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
    arrTick(this);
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

  openSheet(s: Sheet, e?: Event) {
    this.opener = (e?.currentTarget as HTMLElement | undefined) ?? undefined;
    this.showAll = false;
    this.camLive = true;
    this.preview = null;
    this.sheet = s;
    if (s.kind === 'camera') this.startCam(s.id);
  }

  /** The trailer closed (Close, Esc, backdrop or its end): the sheet stays, focus goes back to Preview. */
  closePreview = () => {
    if (!this.preview) return;
    this.preview = null;
    // The end of a trailer is not a touch, so count it as one: without this, a long trailer's idle time is already used up
    // and the sheet (2 min) or the night clock would go a few seconds after the sheet comes back.
    this.lastTouch = this.now.getTime();
    this.lastReal = Date.now();
    this.updateComplete.then(() => requestAnimationFrame(() => this.renderRoot.querySelector<HTMLElement>('.previewbtn')?.focus())); // queried: after a PIN the tapped button was rebuilt
  };

  closeSheet = () => {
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
    if (v === 'media') arrTick(this, true);
  }

  /** Grown-ups (and anyone not on the kid-safe profile) can add and delete events. */
  get canWrite(): boolean { return !this.kidSafe; }

  writable(flag: number) {
    const h = this.hass!;
    return house(h).calendars.filter((c) => !isUnavailable(h.states[c.entity]) && (Number(h.states[c.entity]?.attributes.supported_features ?? 0) & flag));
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

  lock = () => { this.adultBy = null; if (this.sheet?.kind === 'pin') this.closeSheet(); };

  savePins(r: PinRecord) { return savePins(this, r); }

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
        ${this.settingsMode !== 'hidden' ? html`<button class="gear" aria-label="Settings" @click=${(e: Event) => openSettings(this, e)}>${icon(mdiCogOutline)}Settings</button>` : nothing}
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
        ${renderAdultBar(this)}
        ${this.view === 'now' ? this.renderNow() : this.view === 'rooms' ? this.renderRooms() : this.view === 'climate' ? this.renderClimate()
          : this.view === 'calendar' ? renderCalendar(this) : this.view === 'media' ? renderMedia(this) : this.renderSecurity()}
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
            return html`<button class="person ${p.away ? 'away' : ''}" style="--ring:${p.color}" aria-label=${`${p.name}: adult mode`} @click=${(e: Event) => tapPerson(this, e, p.entity, p.name)}>${inner}</button>`;
          })}
        </div>` : nothing}
      </div>
    </header>`;
  }

  /** Admins only: a newer signed release, from the updater's sensor. */
  get availableUpdate(): string | null {
    const h = this.hass!;
    if (!h.user?.is_admin) return null;
    const latest = h.states[config.updateSensor]?.state ?? '';
    const v = (s: string) => /^v(\d+)\.(\d+)\.(\d+)/.exec(s)?.slice(1).map(Number);
    const a = v(latest), b = v(__DASH_VERSION__);
    if (!a || !b || !/^v\d+\.\d+\.\d+$/.test(latest)) return null;
    const newer = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    return newer > 0 ? latest : null;
  }

  async applyUpdate(version: string) {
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
  shownCal = (ev: CalEvent) => !this.calHidden.includes(ev.calendar);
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
      ${this.phone && this.settingsMode !== 'hidden' ? html`<button class="setlink" @click=${(e: Event) => openSettings(this, e)}>${icon(mdiCogOutline)}Settings</button>` : nothing}`;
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
    return html`<div class="page-h"><h1>Rooms</h1>${renderGrownUp(this)}</div>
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
    return html`<div class="page-h"><h1>Climate</h1>${renderGrownUp(this)}</div>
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
      case 'event': label = eventTitle(this.hass!, s.ev); body = sheetEvent(this, s.ev); break;
      case 'add': label = this.draft?.editing ? 'Edit event' : 'New event'; body = sheetAdd(this); break;
      case 'settings': label = 'Settings'; body = sheetSettings(this); break;
      case 'scenes': label = 'Scenes'; body = this.renderScenes(true); break;
      case 'lights': label = 'Lights'; body = this.renderLights(true); break;
      case 'appliances': label = 'Appliances'; body = html`<div class="rtog full">${house(this.hass).appliances.map((a) => this.renderAppliance(a, applianceVM(this.hass!, a, this.now)))}</div>`; break;
      case 'show': {
        const vm = arrVMs(this, s.tab).find((x) => x.id === s.id);
        if (!vm) return nothing;
        label = vm.title; body = sheetShow(this, vm); break;
      }
      case 'arradd': label = s.tab === 'tv' ? 'Add a show' : 'Add a movie'; body = sheetArrAdd(this, s.tab); break;
      case 'strip': label = 'Notices'; body = html`<div class="strip col">${this.stripItems().map((a) => this.renderChip(a))}</div>`; break;
      case 'appliance': {
        const a = house(this.hass).appliances.find((x) => x.id === s.id);
        if (!a) return nothing;
        label = a.name; body = this.sheetAppliance(a); break;
      }
      case 'pin': label = this.pad?.step === 'manage' ? 'PINs' : 'Adult mode'; body = sheetPin(this); break;
      case 'device': label = s.name; body = this.sheetDevice(s.id, s.name); break;
      case 'room': {
        const r = house(this.hass).floors.flatMap((f) => f.rooms).find((x) => x.area === s.area);
        if (!r) return nothing;
        label = r.name; body = this.renderRoom(r, true); break;
      }
    }
    return html`<dash-modal open ?wide=${s.kind === 'camera'} ?bare=${s.kind === 'show'} label=${label} @close=${this.closeSheet} @bodyscroll=${() => closePop(this, false)}>${body}</dash-modal>`;
  }

  @state() arrUrlDraft: Partial<Record<ArrApp, string>> = {};
  @state() arrTest: Partial<Record<ArrApp, string>> = {};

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
        ${d === 'media_player' ? mediaControls(this, id, name, locked) : nothing}
        ${d === 'climate' ? html`<div class="cc insheet">${this.climateBody(climateVM(h, id, name))}</div>` : nothing}`}
      </div>
      ${list.length ? html`<h3 class="sh">Readings</h3><dl class="facts readings">${list.map((r) => html`<div><dt>${r.name}</dt><dd class="num">${r.value}</dd></div>`)}</dl>
        ${vm.readings.length > 12 && !this.showAll ? html`<button class="tile showall" @click=${() => { this.showAll = true; }}>Show all ${vm.readings.length}</button>` : nothing}` : nothing}
    </div>`;
  }

  pingArr() { return pingArr(this); }

  arrReloadTimers: number[] = [];

  @state() arrRefreshing = false;

  loadArr(lib: boolean) { return loadArr(this, lib); }

  /** Family (the shared folder, key '') and then each person on Now: the rows of the Folders table and the Add sheet's person bar. */
  whoList(): { key: string; name: string; color: string; initial: string; picture?: string }[] {
    return [{ key: '', name: 'Family', color: 'var(--muted)', initial: '' },
      ...people(this.hass!).map((p) => ({ key: personKey(p), name: p.name, color: p.color, initial: p.initial, picture: p.picture }))];
  }

  // ---------- Add's popover (v0.21): the choices for one result, anchored to its Add ----------

  /** Esc closes only Add's popover (the sheet stays): handled before the dialog sees it. */
  private onPopKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.arrPop) return;
    e.preventDefault(); e.stopPropagation();
    closePop(this, true);
  };
  private onResize = () => closePop(this, false);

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
    return html`<div class="page-h"><h1>Security</h1>${renderGrownUp(this)}</div>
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
