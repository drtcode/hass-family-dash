// The panel: the shell and the state of the family dashboard. It holds every @state and @property field, the timers and
// listeners, the lifecycle, navigation and swipes, idle, dim, wake, night and art, `call`, `toggle`, `openSheet` and
// `closeSheet`, and render() with the renderSheet() dispatcher.
// Each screen has its own pair in src/screens/: <screen>.ts (its code, as functions that take the panel as `host`) and
// <screen>.css.ts (its CSS). The screens are the only outside callers of the members here, so those members are not
// `private`. test:ui and the harness also reach some members from the page (loadArr, pingArr, whoList, stripItems,
// shownEvents, setCal, savePins and others): keep them here.
import { followMenus } from './screens/shared';
import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  mdiHomeOutline, mdiShieldHomeOutline, mdiThermometer, mdiWeatherNight, mdiWeatherSunny, mdiMusicNote, mdiExitToApp,
  mdiPowerSleep, mdiCalendarMonthOutline, mdiSofaOutline, mdiCogOutline,
} from '@mdi/js';
import { applyConfig, config, type DashConfig } from './config';
import { kidsFor, pinKids } from './kids';
import { house } from './discover';
import { Fitter, TodayFitter } from './fit';
import { applianceVM } from './appliances';
import { arm as armExit } from './kiosk-guard';
import { injectFonts } from './fonts';
import './hold-button';
import './modal';
import './show-preview';
import { activeAt, previewBelongs } from './preview';
import { classify, Gestures, SwipeNav, swipeBlocked } from './gestures';
import { isOther, reloadTo, served } from './freshness';
import { anyPause, parseAdmin, PIN_ADMIN_KEY, type PinAdmin, type PinRecord, type SetupWindow } from './pin';
import { adults, alerts, eventShown, isUnavailable, lights, people, round, scenes, eventTitle, type ClimateVM } from './model';
import { ART_KEY, ArtHistory, choose, nextCandidate, periodMs, pickIndex, provider, readPick, slotOf, type Art, type Candidates, type Pick, type Provider } from './art';
import { normalizeStyle } from './art-styles';
import { type ArtSource, editMode, effective, KIDS_DEFAULTS, SETTINGS_KEY, validate, type EditMode, type KidsCfg, type Stored } from './settings';
import { LiveStream } from './camera-stream';
import {
  type ArrHealth, personKey, type Tag, type AddOpt, type FoundVM, type Monitor, type Quality, type RootFolder, type When,
  type ArrLib, type ArrApp, type ArrTab, type Episode, type Profile, type LibView, type ShowVM, LIB_DEFAULT, LIB_KEY, readLibView,
} from './arr';
import { styles } from './styles';
import { clock, hour24, longDate, type CalRange } from './time';
import type { CalEvent, Forecast, Hass } from './types';
import { type Draft, type Grade, LOADER_HINT_KEY, type Pad, type Sheet, type View, cutOff, icon, kidUser, reloadFresh, renderCutLine, takeFilesMsg, watchFiles } from './screens/shared';
import type { FilesState, StatusAnswer } from './updater';
import { followLinks, loadPins, onPinAdmin, padKids, recallSetup, recheckPad, renderAdultBar, savePins, sheetPin } from './screens/kidsafe';
import { CAL_KEY, CAL_RANGES, loadCalendar, loadEvents, renderCalendar, setCal, sheetAdd, sheetEvent } from './screens/calendar';
import { openSettings, sheetSettings } from './screens/settings';
import { askAgain, newPartsUi, type PartsUi } from './screens/settings-parts';
import { newPeopleUi, type PeopleUi } from './people-list';
import { arrTick, arrVMs, closePop, closeStaleReplace, loadArr, pingArr, sheetArrAdd, sheetMarked, showPop } from './screens/media-arr';
import { renderMedia, sheetShow } from './screens/media';
import {
  fitToday, renderChip, renderLights, renderNow, renderScenes, sheetBatteries, sheetForecast, shownEvents, stripItems,
} from './screens/now';
import { renderAppliance, renderClimate, renderRoom, renderRooms, sheetAppliance, sheetDevice } from './screens/rooms';
import {
  choresHass, choresStrip, formTitle, newChoresUi, placeLabel, renderChoreToast, sheetChoreForm, sheetManage, sheetPlace, sheetSnooze, snoozeLabel, startChores, writeSheet, sheetWhoDid,
  type ChoresUi,
} from './screens/chores';
import { photoLabel, sheetPhoto } from './screens/chores-photo';
import { choresAvailable } from './chores-api';
import type { ChoresSnapshot } from './chores-types';
import { renderSecurity, sheetCamera } from './screens/security';

/** Idle limits (one clock: lastTouch). */
const SHEET_IDLE_MS = 2 * 60_000;
const RELOAD_IDLE_MS = 60_000;
const FRESH_CHECK_MS = 10 * 60_000;

@customElement('family-dash-panel')
export class FamilyDashPanel extends LitElement {
  static styles = styles;

  @property({ attribute: false }) hass?: Hass;
  @property({ type: Boolean }) narrow = false;
  /** Set by panel_custom: `panel.config` holds the house settings from YAML. */
  @property({ attribute: false }) panel?: { config?: Partial<DashConfig> };
  @property({ reflect: true }) grade: Grade = 'day';

  @state() view: View = 'now';
  @state() floor = '';
  @state() now = new Date();
  @state() private gradeOverride: Grade | null = null;
  @state() hourly: Forecast[] | null = null;
  @state() daily: Forecast[] | null = null;
  @state() events: CalEvent[] = [];
  /** Adult mode on the kid-safe tablet: '' after a grown-up's hold, else the adult's person id. */
  @state() adultBy: string | null = null;
  /** A PIN kid signed in on the kid-safe tablet: their person key. The tablet stays kid-safe; this adds their limit and the chore tick. */
  @state() kidBy: string | null = null;
  @state() pins: PinRecord | null = null;
  /** The PIN record couldn't be read (older HA, or offline): say so instead of hiding the PIN way in. */
  @state() pinsErr = false;
  @state() pad: Pad | null = null;
  pinSeq = 0;
  /** The newest PIN save failed: the next read keeps this screen's wrong tries (I-128). */
  pinsUnsaved = false;
  @state() pending: Record<string, string> = {};
  @state() targets: Record<string, number> = {};
  @state() error = '';
  @state() camTick = 0;
  @state() updating = '';
  /** Home Assistant's own files (I-063): the judgement, the updater's last `status` answer, and what to say about the last update. */
  @state() files: FilesState = 'ok';
  @state() filesStatus: { loaded: string; answer: StatusAnswer | null } | null = null;
  @state() filesMsg = takeFilesMsg();
  /** Settings → TV & Movies and House chores, added from the dashboard (I-078). */
  @state() partsUi: PartsUi = newPartsUi();
  /** The loaded marker `status` was asked for; '' after a reconnect, so it is asked again. */
  filesAsked = '';
  @state() loaderHintSeen = (() => { try { return localStorage.getItem(LOADER_HINT_KEY) === '1'; } catch { return true; } })();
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
  /** House chores (v0.31.0): the last snapshot from the integration, when it arrived (Date.now()), why the socket dropped, and what the chore screens keep. */
  @state() chores: ChoresSnapshot | null = null;
  choresAt = 0;
  @state() choresErr = '';
  @state() choresUi: ChoresUi = newChoresUi();
  @state() sliding: Record<string, number> = {};
  @state() showAll = false;
  /** Rows of scenes and lights that fit in Now's right column (the wall tablet is short); null = all. */
  @state() sceneRows: number | null = null;
  @state() lightRows: number | null = null;
  @state() nowTight = false;
  /** Most events Today shows where Now's left column scrolls by itself (the short wall tablet); null = all. */
  @state() todayRows: number | null = null;
  todayFit = new TodayFitter();
  /** Settings from the ⚙ sheet: the house layer (system data) and this login's layer (kid-safe tablet). */
  @state() houseLayer: Stored = {};
  @state() tabletLayer: Stored = {};
  /** False when this Home Assistant has no system data store (older versions): YAML only. */
  @state() sysOk = true;
  @state() setDraft: Stored | null = null;
  /** The `kids` the draft started with: a Save writes only what this sheet changed (I-071). */
  kidsFrom: KidsCfg = KIDS_DEFAULTS;
  @state() setMsg = '';
  @state() setFind = '';
  /** Settings → People: the person key whose "Set PIN or Make kid PIN" line is open ('' none). */
  @state() pinAsk = '';
  /** Settings → People: the open More or Link line, the removed rows and the keys the sheet opened with (I-082, I-083). */
  @state() peopleUi: PeopleUi = newPeopleUi();
  /** Settings → Updates: what the last Copy said, under which box. */
  @state() copied: { at: string; cmd: string; msg: string } | null = null;
  /** The painting on screen in art mode (kept per screen, so a reload keeps it). */
  @state() private artPick: Pick | null = null;
  private artBusy = false;
  /** Why no painting could be loaded (shown small on the fallback screen). */
  @state() private artWhy = '';
  private artRetryAt = 0;
  private artProviders: Record<string, Provider> = {};
  /** The section whose Save was pressed (its message shows there); '' = the top. */
  setMsgAt = '';
  @state() camLive = true;
  /** The camera sheet: connecting (snapshot shown), video (WebRTC/HLS), mjpeg (proxy stream; snapshot if it fails). */
  @state() camMode: 'connecting' | 'video' | 'mjpeg' = 'connecting';
  camStream?: LiveStream;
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
  /** The number of the last loadEvents call, so a reply that is older than it is dropped. */
  eventsCall = 0;
  private newer = '';
  /** Real time of the last touch (the dev harness may freeze `now`). */
  lastReal = Date.now();
  private opener?: HTMLElement;
  gest = new Gestures();
  private slideSent: Record<string, number> = {};
  /** Admin PIN controls (system data) and this tablet's own setup window. */
  @state() pinAdmin: PinAdmin = {};
  @state() setupWin: SetupWindow = recallSetup();
  /** Per light, during a slide: the level it started from and whether anything was sent yet. */
  private slideFrom: Record<string, { start: number; sent: boolean }> = {};
  private wasCut = false;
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
  /** The library's two switches (v0.30) and its order (v0.32), per tab, kept in localStorage (LIB_KEY) on this screen. Watching on shows the titles the app watches, off the others. */
  @state() libView: Record<ArrTab, LibView> = LIB_DEFAULT;
  /**
   * Replace on a download (the Downloading card v0.30, a title's sheet v0.32): which row, and where it is. One row at a time. `done`
   * shows "Looking for another copy" for a while. `place` is where the row was opened (none once done: the card says so, and so does
   * the title's own sheet; a failure after that sheet closed moves to the card). `item` is its show or movie.
   */
  @state() arrRep: { key: string; state: 'confirm' | 'busy' | 'done' | 'err'; msg?: string; title?: string; place?: 'card' | 'sheet'; item?: number } | null = null;
  /** The library's search words, per tab, for this session only (v0.21). */
  @state() arrQ: Record<ArrTab, string> = { tv: '', mv: '' };
  /** The A–Z strip under a finger: the letter in the bubble and where the finger is. */
  @state() azAt: { letter: string; y: number; x: number } | null = null;
  azDrag?: { id: number; moved: boolean; tab: ArrTab };
  @state() arr: ArrLib = {};
  /** Ids of the shows (tv) and movies (mv) tagged "delete": hidden from every list (v0.24). */
  @state() arrHidden: { tv: number[]; mv: number[] } = { tv: [], mv: [] };
  /** The titles Delete hid, for the Marked for delete list (v0.32), and the one Undo in progress there. */
  @state() arrMarked: Record<ArrTab, ShowVM[]> = { tv: [], mv: [] };
  @state() arrUndo: { key: string; state: 'busy' | 'err' | 'done'; title: string; msg?: string } | null = null;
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
  /** Add's popover: the result it's for, its picks, the person it started on, and the button it came from (focus goes back there). */
  @state() arrPop: { tab: ArrTab; f: FoundVM; opt: AddOpt; start: string; btn: HTMLElement } | null = null;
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
      if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t?.classList?.contains('cmdbox'))) e.preventDefault(); // the installer line is copied by hand when Copy can't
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
      if ((this.sheet?.kind === 'pin' && this.pins && anyPause(this.pins, Date.now())) || this.setupWin.until) this.requestUpdate();
      if (this.setupWin.until && Date.now() >= this.setupWin.until) this.setupWin = { ...this.setupWin, until: 0 };
    }, 1_000));
    this.timers.push(window.setTimeout(() => this.checkFresh(), 5_000));
    this.timers.push(window.setInterval(() => this.checkFresh(), FRESH_CHECK_MS));
    try { this.gradeOverride = (localStorage.getItem('family-dash-grade') as Grade | null) || null; } catch { /* private mode */ }
    try { this.libView = readLibView(localStorage.getItem(LIB_KEY)); } catch { /* private mode */ }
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
    fitToday(this);
    if (this.artOn) this.ensureArt();
  }

  private colRo = new ResizeObserver(() => { this.fitNow(); fitToday(this); });
  private observedCol?: Element;

  /**
   * Now's right column fits without scrolling: scenes give up rows first (down to one), then lights, then the card titles.
   * Spare room gives them back. The rest is one tap away ("More"). fitNow only measures and sets: the rule is fitStep in fit.ts.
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
    const rowOf = (sel: string) => { const t = col.querySelector<HTMLElement>(`${sel} .tile`); return t ? t.offsetHeight + 8 : null; }; // 8: the grid's gap
    const sceneRowH = rowOf('.scenes'), lightRowH = rowOf('.lights');
    const last = col.lastElementChild as HTMLElement | null;
    if ((sceneRowH === null && lightRowH === null) || !last) return; // no tile in either card: nothing to fit
    const used = last.getBoundingClientRect().bottom - col.getBoundingClientRect().top + col.scrollTop;
    // The column may grow with its content (tall screens): the screen's bottom is the limit too.
    const main = col.closest('main') as HTMLElement;
    const pad = parseFloat(getComputedStyle(main).paddingBottom) || 0;
    // The column's top from main's, not from the screen's: the entrance animation moves both, so it can't make the room 8 px short.
    const limit = Math.round(window.innerHeight - pad - main.offsetTop - (col.getBoundingClientRect().top - main.getBoundingClientRect().top));
    const room = Math.min(col.clientHeight, limit);
    // The forecast and appliances load after the first draw: the column starts again when their height changes (fit.ts).
    const others = Array.from(col.children as HTMLCollectionOf<HTMLElement>)
      .filter((el) => !el.matches('.scenes, .lights')).reduce((n, el) => n + el.offsetHeight, 0);
    // The titles' height is measured while they show; once they are gone (they take 1 px) the last measure stands.
    if (!this.nowTight) {
      const hds = Array.from(col.querySelectorAll<HTMLElement>('.card.scenes > .hd, .card.lights > .hd'));
      if (hds.length) this.titlesH = hds.reduce((n, el) => n + el.offsetHeight + (parseFloat(getComputedStyle(el).marginBottom) || 0), 0);
    }
    const rowsOf = (sel: string) => Math.ceil((col.querySelectorAll(`${sel} .tile`).length || 0) / 3);
    const r = this.fitter.step(
      { sceneRows: this.sceneRows, lightRows: this.lightRows, tight: this.nowTight },
      { room, limit, others, free: room - used, sceneRowH, lightRowH, titlesH: this.titlesH, sceneRows: rowsOf('.scenes'), lightRows: rowsOf('.lights'),
        allSceneRows: Math.ceil(this.sceneCount / 3), allLightRows: Math.ceil(this.lightCount / 3) });
    if (r.stopped) console.warn('Now: fitting stopped after too many changes'); // once per stop: the fitter halts until an input changes
    if (r.state.sceneRows !== this.sceneRows) this.sceneRows = r.state.sceneRows;
    if (r.state.lightRows !== this.lightRows) this.lightRows = r.state.lightRows;
    if (r.state.tight !== this.nowTight) this.nowTight = r.state.tight;
  }

  private fitter = new Fitter();
  private titlesH = 64;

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
    // All chores' Who filter starts on whoever is at the screen, so another person (or nobody) drops the last pick.
    if (changed.has('adultBy') || changed.has('kidBy')) this.choresUi = { ...this.choresUi, who: null };
    if (!this.hass) return;
    // A slide the cut catches in mid-air gets no `change` from a range input that just went off: drop it, so the real level shows (I-105).
    // A stepper's unsent value too (I-129): the card shows the thermostat's real target at once, and a short drop sends nothing late.
    const cut = cutOff(this);
    if (cut && !this.wasCut) {
      this.sliding = {}; this.slideFrom = {}; this.targets = {};
      Object.values(this.sendTimers).forEach((t) => clearTimeout(t));
      this.sendTimers = {};
    }
    this.wasCut = cut;
    if (changed.has('hass')) {
      if (!this.started) { this.started = true; this.watchConnection(); this.subscribe(); this.subscribeSettings(); this.subscribeChores(); loadEvents(this); loadPins(this); }
      choresHass(this);
      // Drop optimistic states once HA agrees (or after they go stale)
      const p = { ...this.pending };
      let dirty = false;
      for (const [id, want] of Object.entries(p)) {
        if (this.hass.states[id]?.state === want) { delete p[id]; dirty = true; }
      }
      if (dirty) this.pending = p;
    }
    watchFiles(this);
    askAgain(this);
    closeStaleReplace(this);
    if (this.sheet && (this.sleeping || this.artOn)) { this.sheet = null; this.preview = null; }
    if (this.preview && !previewBelongs(this.preview.key, this.sheet)) this.preview = null; // whatever swapped the sheet, no trailer starts on its own later
    if (changed.has('view') && this.view === 'calendar') loadCalendar(this);
    const sun = this.hass.states['sun.sun']?.state;
    this.grade = this.gradeOverride ?? (sun === 'below_horizon' ? 'evening' : 'day');
  }

  // ---------- data ----------

  /** A socket that comes back means Home Assistant may have restarted: ask the updater again, also for an open Settings (I-078). */
  private watchConnection() {
    const c = this.hass!.connection;
    const ready = () => {
      this.filesAsked = ''; if (this.sheet?.kind === 'settings') this.partsUi = { ...this.partsUi, again: true }; this.requestUpdate();
      if (this.pinsUnsaved) void loadPins(this); // wrong tries made while disconnected are stored now, without opening the pad
    };
    c.addEventListener?.('ready', ready);
    this.unsubs.push(async () => { c.removeEventListener?.('ready', ready); });
  }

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

  /** House chores: one snapshot at once, then one after every change. Absent integration: nothing happens (HA5). */
  private subscribeChores() {
    const h = this.hass!;
    if (!choresAvailable(h)) return;
    this.unsubs.push(startChores(this)); // the live feed, and the poll that keeps "fresh" true while the list is quiet
  }

  /** The Now strip's chores chip opens Rooms on All chores. */
  openChores() { this.floor = '_chores'; this.go('rooms'); }

  // ---------- settings (the ⚙ sheet) ----------

  /** defaults ← YAML ← house ← tablet; discovery rebuilds when settings change. */
  applyEffective() {
    const before = this.started ? this.calendarIds().join('|') : '';
    applyConfig(effective(this.panel?.config as Partial<DashConfig> | undefined, this.houseLayer, this.tabletLayer) as Partial<DashConfig>);
    // A calendar shown or hidden in Settings changes which calendars Now reads: fetch again now, not at the next 15 minutes.
    if (this.started && this.calendarIds().join('|') !== before) loadEvents(this);
    // Someone made a PIN kid while adult mode is on in their name, or a signed-in kid taken off: that ends now.
    const h = this.hass;
    if (h && ((this.adultBy && !adults(h).some((a) => a.id === this.adultBy)) || (this.kidBy && !pinKids(h).some((k) => k.id === this.kidBy)))) this.lock();
    if (h) recheckPad(this); // an open PIN pad may have picked its person in a role they no longer have
    this.requestUpdate();
  }

  /** The calendars the house lists (hidden ones are left out by discovery). */
  private calendarIds(): string[] { return this.hass ? house(this.hass).calendars.map((c) => c.entity) : []; }

  /** Live: a change saved on one screen applies on every other at once. */
  private async subscribeSettings() {
    const h = this.hass!;
    try {
      const unsub = await h.connection.subscribeMessage<{ value: unknown }>((m) => {
        this.houseLayer = validate(m?.value, 'house');
        this.applyEffective();
        followLinks(this);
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
    if (this.signedOut) this.lock(); // idle ended it; the next touch doesn't bring it back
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

  /** Adult mode and a kid's sign-in last while someone keeps touching the screen (grownUpSeconds of idle ends them). */
  private get inTime(): boolean {
    const limit = (window as any).__DASH_ADULT_MS__ ?? config.grownUpSeconds * 1000; // dev harness can shorten it
    return Date.now() - this.lastReal <= limit;
  }

  private get adultActive(): boolean { return this.adultBy !== null && this.inTime; }

  /** A kid is signed in: in time, on a kid-safe login, and still a PIN kid (an admin who takes them off ends it at once). */
  get kidActive(): boolean {
    return this.kidBy !== null && this.inTime && kidUser(this.hass) && pinKids(this.hass!).some((k) => k.id === this.kidBy);
  }

  /** The kids' rating rules on this screen now: the house's, with the signed-in kid's own limit. */
  get kidsNow() { return kidsFor(config.kids, config.arr, this.kidActive ? this.kidBy : null); }

  /** After a right PIN. One person at a time. */
  signIn(id: string, kid: boolean) {
    this.lastReal = Date.now();
    this.adultBy = kid ? null : id;
    this.kidBy = kid ? id : null;
  }

  /** Somebody signed in whose time is over. */
  private get signedOut(): boolean { return (this.adultBy !== null || this.kidBy !== null) && !this.adultActive && !this.kidActive; }

  async call(domain: string, service: string, entity: string, data: Record<string, unknown> = {}) {
    // Nothing goes out while cut (I-105): this catches what waited, such as a slide that ends now. The line already says why.
    // (A stepper's send doesn't wait here: the cut drops it, in willUpdate.)
    if (cutOff(this)) { const p = { ...this.pending }; delete p[entity]; this.pending = p; return; }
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

  toggle(entity: string, on: boolean) {
    this.pending = { ...this.pending, [entity]: on ? 'off' : 'on' };
    const domain = entity.split('.')[0];
    this.call(domain, on ? 'turn_off' : 'turn_on', entity);
    window.setTimeout(() => { if (this.pending[entity]) { const p = { ...this.pending }; delete p[entity]; this.pending = p; } }, 6_000);
  }

  runScene(entity: string) {
    this.pending = { ...this.pending, [entity]: 'run' };
    this.call('scene', 'turn_on', entity);
    window.setTimeout(() => { const p = { ...this.pending }; delete p[entity]; this.pending = p; }, 2_500);
  }

  /** One step up or down; sent once the taps stop. A range (heat_cool) moves one end and sends both. */
  nudge(c: ClimateVM, dir: 1 | -1, end?: 'low' | 'high') {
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

  /** The idle clock, every 5 s: close a forgotten sheet; reload to another install. */
  private idleTick() {
    arrTick(this);
    const idle = Date.now() - this.lastReal;
    if (this.signedOut || ((this.adultBy !== null || this.kidBy !== null) && (this.sleeping || this.artOn))) this.lock();
    const sheetIdle = Date.now() - activeAt(this.lastReal, this.preview?.sinceReal ?? null, Date.now()); // a playing trailer counts as activity
    if (this.sheet && sheetIdle > SHEET_IDLE_MS) this.closeSheet();
    const quiet = (window as any).__DASH_IDLE_MS__ ?? RELOAD_IDLE_MS; // dev harness can shorten it
    if (this.newer && idle > quiet && !this.sheet && !this.updating) reloadTo(this.newer);
  }

  /** Is another release installed on the server than the one running here? */
  private async checkFresh() {
    if (/-dev$/.test(__DASH_VERSION__) && !(window as any).__DASH_SERVED__) return;
    const url = import.meta.url.split('?')[0]; // this file: /local/family-dash/dash.js
    const v = await served(url);
    const running = (window as any).__DASH_RUNNING__ ?? __DASH_VERSION__; // dev harness
    if (!v) return;
    this.newer = isOther(v, running) ? v : ''; // '' again when an update was taken back before the reload
    if (this.newer) this.idleTick();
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
    const key = this.preview.key;
    this.preview = null;
    // The end of a trailer is not a touch, so count it as one: without this, a long trailer's idle time is already used up
    // and the sheet (2 min) or the night clock would go a few seconds after the sheet comes back.
    this.lastTouch = this.now.getTime();
    this.lastReal = Date.now();
    this.updateComplete.then(() => requestAnimationFrame(() => this.renderRoot.querySelector<HTMLElement>(`.previewbtn[data-pv="${key}"]`)?.focus())); // queried: after a PIN the tapped button was rebuilt; data-pv is the row's own on Add
  };

  closeSheet = () => {
    if (this.sheet?.kind === 'pin') { this.pad = null; this.padThen = null; }
    const marked = this.sheet?.kind === 'marked';
    const back = this.sheet && 'back' in this.sheet ? this.sheet.back : undefined; // the chore form and the snooze prompt return to the sheet they came from
    this.sheet = back ?? null;
    this.preview = null;
    const o = this.opener;
    this.opener = undefined;
    if (o?.isConnected) requestAnimationFrame(() => o.focus());
    // The button that opens Marked for delete goes with the last Undo, and a PIN pad in between forgets it: the Media tab takes focus.
    else if (marked) requestAnimationFrame(() => this.renderRoot.querySelector<HTMLElement>('.mediah [role=tab][aria-selected="true"]')?.focus());
  };

  go(v: View) {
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
  dim(entity: string, pct: number, final: boolean, start = pct) {
    if (cutOff(this)) return;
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
  undim(entity: string) {
    const from = this.slideFrom[entity];
    delete this.slideFrom[entity];
    const s = { ...this.sliding }; delete s[entity]; this.sliding = s;
    if (!from?.sent) return;
    this.slideSent[entity] = Date.now();
    if (from.start > 0) this.call('light', 'turn_on', entity, { brightness_pct: from.start });
    else this.call('light', 'turn_off', entity);
  }

  lock = () => { this.adultBy = null; this.kidBy = null; if (this.sheet?.kind === 'pin' || this.sheet?.kind === 'marked') this.closeSheet(); else if (writeSheet(this.sheet)) this.sheet = null; };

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
    this.kidBy = null;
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
    return html`<div class="shell ${cutOff(this) ? 'cut' : ''}">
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
      <main class="enter ${this.view} ${this.swipeIn} ${(this.kidSafe && !this.kidActive) || !kidUser(this.hass) ? '' : 'is-adult'}">
        ${renderAdultBar(this)}
        ${renderCutLine(this)}
        ${this.view === 'now' ? renderNow(this) : this.view === 'rooms' ? renderRooms(this) : this.view === 'climate' ? renderClimate(this)
          : this.view === 'calendar' ? renderCalendar(this) : this.view === 'media' ? renderMedia(this) : renderSecurity(this)}
      </main>
      <button class="ver" aria-label=${`Reload the dashboard, version ${__DASH_VERSION__}`} @click=${reloadFresh}>↻ ${__DASH_VERSION__}</button>
      ${this.sleeping ? this.renderNight() : this.artOn ? this.renderArt() : nothing}
      ${this.renderSheet()}
      ${this.sheet ? nothing : renderChoreToast(this)}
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

  /**
   * Everything the strip could say, most urgent first: alerts (appliance trouble
   * included), running appliances (least time left first), done ones, the update,
   * then batteries and chores.
   */
  stripItems() { const c = choresStrip(this); return c ? [...stripItems(this), c] : stripItems(this); }

  /** Calendars hidden in the Calendar view (this screen only) are hidden on Now and in the strip too. */
  shownCal = (ev: CalEvent) => eventShown(ev, this.calendarIds(), this.calHidden);
  get shownEvents() { return shownEvents(this); }

  // ---------- detail sheets ----------

  private renderSheet(): TemplateResult | typeof nothing {
    const s = this.sheet;
    if (!s || !this.hass) return nothing;
    let label = '';
    let body: TemplateResult = html``;
    switch (s.kind) {
      case 'batteries': label = 'Batteries'; body = sheetBatteries(this); break;
      case 'forecast': label = 'Forecast'; body = sheetForecast(this); break;
      case 'camera': label = s.name; body = sheetCamera(this, s.id, s.name); break;
      case 'event': label = eventTitle(this.hass!, s.ev); body = sheetEvent(this, s.ev); break;
      case 'add': label = this.draft?.editing ? 'Edit event' : 'New event'; body = sheetAdd(this); break;
      case 'settings': label = 'Settings'; body = sheetSettings(this); break;
      case 'scenes': label = 'Scenes'; body = renderScenes(this, true); break;
      case 'lights': label = 'Lights'; body = renderLights(this, true); break;
      case 'appliances': label = 'Appliances'; body = html`<div class="rtog full">${house(this.hass).appliances.map((a) => renderAppliance(this, a, applianceVM(this.hass!, a, this.now)))}</div>`; break;
      case 'show': {
        const vm = arrVMs(this, s.tab).find((x) => x.id === s.id);
        if (!vm) return nothing;
        label = vm.title; body = sheetShow(this, vm); break;
      }
      case 'arradd': label = s.tab === 'tv' ? 'Add a show' : 'Add a movie'; body = sheetArrAdd(this, s.tab); break;
      case 'marked': label = 'Marked for delete'; body = sheetMarked(this); break;
      case 'strip': label = 'Notices'; body = html`<div class="strip col">${this.stripItems().map((a) => renderChip(this, a))}</div>`; break;
      case 'appliance': {
        const a = house(this.hass).appliances.find((x) => x.id === s.id);
        if (!a) return nothing;
        label = a.name; body = sheetAppliance(this, a); break;
      }
      case 'pin': label = this.pad?.step === 'manage' ? 'PINs' : this.pad && padKids(this, this.pad).length ? 'PIN' : 'Adult mode'; body = sheetPin(this); break;
      case 'device': label = s.name; body = sheetDevice(this, s.id, s.name); break;
      case 'room': {
        const r = house(this.hass).floors.flatMap((f) => f.rooms).find((x) => x.area === s.area);
        if (!r) return nothing;
        label = r.name; body = renderRoom(this, r, true); break;
      }
      case 'place': label = placeLabel(this, s.key); body = sheetPlace(this, s.key); break;
      case 'chore': label = formTitle(this); body = sheetChoreForm(this); break;
      case 'snooze': label = snoozeLabel(this, s.occ); body = sheetSnooze(this, s.occ); break;
      case 'chores': label = 'Manage chores'; body = sheetManage(this); break;
      case 'whodid': label = 'Who did it?'; body = sheetWhoDid(this, s.occ); break;
      case 'photo': label = photoLabel(this, s.id); body = sheetPhoto(this, s.id); break;
    }
    return html`<dash-modal open ?wide=${s.kind === 'camera'} ?bare=${s.kind === 'show'} ?cut=${cutOff(this)} label=${label} @close=${this.closeSheet} @bodyscroll=${() => { closePop(this, false); followMenus(this.renderRoot); }}>${renderCutLine(this, 'top')}${body}${renderChoreToast(this, true)}</dash-modal>`;
  }

  @state() arrUrlDraft: Partial<Record<ArrApp, string>> = {};
  @state() arrTest: Partial<Record<ArrApp, string>> = {};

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

}

declare global {
  interface HTMLElementTagNameMap { 'family-dash-panel': FamilyDashPanel }
}
