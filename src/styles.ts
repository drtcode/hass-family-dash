import { css } from 'lit';
import { securityStyles } from './screens/security.css';
import { roomsStyles, appliancesStyles } from './screens/rooms.css';
import { choresStyles } from './screens/chores.css';
import { headerStyles, stripStyles, nowStyles, nowAppliancesStyles } from './screens/now.css';
import { mediaStyles, mediaTailStyles } from './screens/media.css';
import { settingsStyles } from './screens/settings.css';
import { calendarStyles } from './screens/calendar.css';
import { adultBarStyles, pinPadStyles } from './screens/kidsafe.css';

// One system: these tokens, one card, one radius family, one button shape.
// Day and evening grades swap the tokens; nothing else changes.

const base = css`
  :host {
    display: block; height: 100%; min-height: 100vh; container-type: inline-size;
    --s1: 4px; --s2: 8px; --s3: 12px; --s4: 16px; --s5: 24px; --s6: 32px;
    --r-card: 24px; --r-ctl: 16px; --r-sm: 12px;
    --tap: 56px;
    --font: 'Switzer', system-ui, -apple-system, 'Segoe UI', sans-serif;
    --font-head: 'General Sans', 'Switzer', system-ui, sans-serif;
    font-family: var(--font); font-size: 16px; line-height: 1.4;
    -webkit-font-smoothing: antialiased;
  }
  :host([grade='day']) {
    --bg: #F5F3EE; --card: #FFFFFF; --well: #ECE9E2; --ink: #1D1C1A; --muted: #67635B;
    --line: rgba(29, 28, 26, .10); --lamp: #E9A21F; --lamp-icon: #9A6100; --glow: #FBEBC4; --glow-ink: #5A3B00;
    --alert: #C2401E; --alert-bg: #FBE4DC; --heat: #C2401E; color-scheme: light;
  }
  :host([grade='evening']) {
    --bg: #131315; --card: #1D1D20; --well: #27272B; --ink: #F2EFE9; --muted: #A6A198;
    --line: rgba(242, 239, 233, .10); --lamp: #F2B33D; --lamp-icon: #F2B33D; --glow: #3B2F17; --glow-ink: #FFD98A;
    --alert: #FF8A66; --alert-bg: #3A211A; --heat: #FF8A66; color-scheme: dark;
  }
  * { box-sizing: border-box; min-width: 0; }
  button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; padding: 0; }
  button:focus-visible, a:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; }
  svg.i { width: 24px; height: 24px; fill: currentColor; flex: none; }
  h1, h2, h3, p { margin: 0; }
  h2 { font-family: var(--font-head); font-weight: 600; font-size: 18px; line-height: 1.2; }
  .num { font-variant-numeric: tabular-nums; }
  .muted { color: var(--muted); }

  .shell { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    min-height: 100vh; display: grid; grid-template-columns: 88px minmax(0, 1fr);
    background: var(--bg); color: var(--ink);
    transition: background-color .6s ease, color .6s ease;
  }

  /* Navigation: a rail on the tablet, a tab bar on the phone */
  nav.rail { display: flex; flex-direction: column; align-items: center; gap: var(--s2); padding: var(--s6) 0; position: sticky; top: 0; height: 100vh; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }
  nav.rail button {
    width: 72px; min-height: 64px; border-radius: var(--r-ctl); display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 4px; font-size: 13px; font-weight: 500; color: var(--muted);
    transition: background-color .2s ease, transform .15s ease;
  }
  nav.rail button[aria-current='page'] { background: var(--card); color: var(--ink); font-weight: 600; box-shadow: 0 1px 0 var(--line); }
  nav.rail .spacer { flex: 1; }
  nav.rail hold-button.exit { width: 72px; --hold-h: 64px; --hold-pad: 0; --hold-bg: transparent; --hold-radius: var(--r-ctl); }

  main { padding: 28px var(--s6) 24px var(--s2); display: flex; flex-direction: column; gap: var(--s4); min-height: 100vh; }
  .enter { animation: enter .5s cubic-bezier(.2, .7, .2, 1) both; }
  @keyframes enter { from { opacity: 0; transform: translateY(8px); } }
`;

const swipes = css`
  /* After a section swipe: the new section slides in from the side it came from. */
  main.swipe-l0 { animation: swl0 .15s ease-out both; } main.swipe-l1 { animation: swl1 .15s ease-out both; }
  main.swipe-r0 { animation: swr0 .15s ease-out both; } main.swipe-r1 { animation: swr1 .15s ease-out both; }
  @keyframes swl0 { from { opacity: .4; transform: translateX(40px); } } @keyframes swl1 { from { opacity: .4; transform: translateX(40px); } }
  @keyframes swr0 { from { opacity: .4; transform: translateX(-40px); } } @keyframes swr1 { from { opacity: .4; transform: translateX(-40px); } }
  /* Sideways swipes are ours (sections, art); the page only scrolls up and down. Sideways scrollers keep both. */
  .shell { touch-action: pan-y; }
  .seg { touch-action: pan-x pan-y; overscroll-behavior-x: contain; }
  .night, .artmode { touch-action: none; }
  /* Nothing further back: a small nudge. */
  .artmode.bump0 .painting { animation: bump0 .3s ease; } .artmode.bump1 .painting { animation: bump1 .3s ease; }
  @keyframes bump0 { 30% { transform: translate(calc(var(--dx) + 18px), var(--dy)); } } @keyframes bump1 { 30% { transform: translate(calc(var(--dx) + 18px), var(--dy)); } }

`;

const cards = css`
  /* Cards */
  .cols { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 20px; }
  .col { display: flex; flex-direction: column; gap: var(--s4); min-height: 0; }
  .card { background: var(--card); border-radius: var(--r-card); padding: 18px 22px; box-shadow: 0 1px 0 var(--line); }
  .card > .hd { display: flex; align-items: baseline; justify-content: space-between; gap: var(--s3); margin-bottom: var(--s3); }
  .card > .hd span { color: var(--muted); font-size: 14px; }

`;

const version = css`
  /* Version, quietly, bottom right */
  .ver { position: fixed; right: 10px; bottom: 6px; z-index: 4; font-size: 11px; color: var(--muted); opacity: .4; background: none; border: 0; padding: 6px; margin: -6px; font-family: inherit; cursor: pointer; font-variant-numeric: tabular-nums; }

  /* Cut off from the screen's network or from Home Assistant (I-105): the line says why, and what is off dims. Colours stay, so an "on" light stays amber.
     The select over a room or person in Manage chores is invisible on purpose, so it stays that way. */
  .cutline { padding: 8px 14px; border-radius: var(--r-sm); background: var(--well); color: var(--ink); font-size: 16px; font-weight: 600; }
  .shell.cut :is(button, select, input, textarea):disabled:not(.ch-face > select) { opacity: .6; cursor: default; transform: none; }
  .shell.cut .ch-file:has(input:disabled) { opacity: .6; }

`;

const detail = css`
  /* Detail sheets (inside <dash-modal>) */
  .sh { font-family: var(--font-head); font-size: 15px; font-weight: 600; color: var(--muted); margin: 18px 0 8px; }
  .sh:first-child { margin-top: 4px; }
  .sheet-list { display: flex; flex-direction: column; }
  .brow { display: flex; align-items: center; gap: 14px; min-height: 56px; border-top: 1px solid var(--line); }
  .brow:first-child { border-top: 0; }
  .brow .bn { flex: 1; display: flex; flex-direction: column; }
  .brow .bn small { color: var(--muted); font-size: 13px; }
  .brow .bar { width: 120px; height: 8px; border-radius: 4px; background: var(--well); overflow: hidden; }
  .brow .bar i { display: block; height: 100%; background: var(--muted); border-radius: 4px; }
  .brow.low .bar i { background: var(--lamp); }
  .brow .bl { width: 48px; text-align: right; }
  details.others { margin-top: 10px; }
  details.others summary { min-height: var(--tap); display: flex; align-items: center; color: var(--muted); font-weight: 600; cursor: pointer; }
  .hours24 { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 14px 6px; text-align: center; }
  .hours24 div { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .hours24 span { font-size: 13px; color: var(--muted); }
  .hours24 b { font-size: 17px; font-weight: 500; }
  .hours24 small { display: flex; align-items: center; gap: 2px; font-size: 12px; color: var(--muted); }
  svg.tiny { width: 14px; height: 14px; }
  .drow { display: grid; grid-template-columns: 110px 28px 1fr auto 72px; align-items: center; gap: 12px; min-height: 52px; border-top: 1px solid var(--line); }
  .drow:first-child { border-top: 0; }
  .drow .pp { text-align: right; white-space: nowrap; }
  .camsheet { flex: 1; display: flex; width: 100%; min-height: 0; }
  .camview { position: relative; flex: 1; min-height: 0; background: #000; overflow: hidden; }
  .camview img, .camview video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; display: block; }
  .camview .vid { position: absolute; inset: 0; opacity: 0; }
  .camview .vid.on { opacity: 1; z-index: 1; }
  .cbadge { position: absolute; z-index: 2; left: 16px; bottom: 16px; padding: 5px 12px; border-radius: 10px; background: rgba(19, 19, 21, .7); color: #F2EFE9; font-size: 14px; font-weight: 600; }
  .cbadge.live::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px; border-radius: 50%; background: #E5484D; vertical-align: 1px; }
  .cnote { position: absolute; z-index: 2; right: 16px; bottom: 16px; left: 140px; margin: 0; text-align: right; color: #F2EFE9; font-size: 14px; text-shadow: 0 1px 4px #000; }
  .erow { display: flex; align-items: center; gap: 12px; min-height: 44px; font-size: 17px; }
  .erow .dot { margin: 0 7px; }
  .edesc { margin-top: 12px; white-space: pre-line; color: var(--muted); line-height: 1.5; }
  .devsheet .devctl { display: flex; flex-direction: column; gap: 14px; margin-top: 6px; }
  .devsheet .grid3 { grid-template-columns: minmax(0, 1fr); max-width: 320px; }
  .slider { display: flex; flex-direction: column; gap: 8px; font-size: 15px; color: var(--muted); }
  .slider b { color: var(--ink); }
  .slider input { width: 100%; height: var(--tap); accent-color: var(--lamp); cursor: pointer; }
  .slider.warmth input { accent-color: #E9A21F; }
  .presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .presets .tile { justify-content: center; }
  .swatches { display: flex; gap: 10px; flex-wrap: wrap; }
  .sw { width: 56px; height: 56px; border-radius: 50%; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, .25); }
  .facts.readings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .showall { margin-top: 10px; }

`;

const nightArt = css`
  /* Night clock (wall tablet) */
  /* Art mode */
  .artmode { position: fixed; inset: 0; z-index: 20; background: #0b0b0c; display: grid; place-items: center; animation: fade 1.2s ease both; overflow: hidden; }
  .artmode .painting { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; transform: translate(var(--dx), var(--dy)); }
  .artmode .painting.cover { object-fit: cover; }
  .artcap { position: absolute; left: 24px; bottom: 18px; max-width: 60%; color: rgba(255,255,255,.62); font-size: 13px; line-height: 1.4; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
  .artcap b { font-weight: 600; color: rgba(255,255,255,.78); }
  .artcap small { display: block; font-size: 11px; opacity: .8; }
  .artclock { position: absolute; right: calc(28px + var(--dx)); bottom: calc(18px + var(--dy)); color: rgba(255,255,255,.7); font-size: 34px; font-weight: 300; text-shadow: 0 1px 3px rgba(0,0,0,.6); }
  .artclock small { font-size: 15px; margin-left: 4px; }
  .artwhy { position: absolute; left: 0; right: 0; bottom: 18px; text-align: center; color: #5A5650; font-size: 13px; }
  .artclock.big { position: static; font-size: clamp(72px, 14vw, 160px); font-weight: 200; color: #7A766F; }
  .night {
    position: fixed; inset: 0; z-index: 20; background: #050505; color: #7A766F;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
    transform: translate(var(--dx), var(--dy)); animation: fade 1.2s ease both;
  }
  .nclock { font-size: clamp(96px, 20vw, 220px); font-weight: 200; letter-spacing: -0.05em; line-height: 1; }
  .nsub { font-size: 22px; }
  .nalert { display: flex; align-items: center; gap: 10px; margin-top: 18px; padding: 10px 18px; border-radius: 14px; background: #2A130D; color: #FF8A66; font-size: 20px; font-weight: 600; }
  @keyframes fade { from { opacity: 0; } }

`;

const responsive = css`
  /* Phone */
  @container (max-width: 760px) {
    .lib { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'bar' 'list' 'side'; }
    .lib.az { grid-template-columns: minmax(0, 1fr) 44px; grid-template-areas: 'bar bar' 'list az' 'side side'; }
    .azstrip { height: calc(100dvh - 24px - 76px - env(safe-area-inset-bottom)); }
    .libfind { flex-basis: 100%; } /* Find on its own row; the sort pair, Watching and Missing only follow in that order and wrap */
    .posters { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    /* A poster is about 110 px wide here, and "Downloading" filled it to the edge: less room around the chip keeps it inside. */
    .pchip { left: 6px; top: 6px; gap: 4px; padding: 0 5px; }
    .libside { position: static; margin: 0; padding: 0; max-height: none; overflow: visible; }
    .srow b { width: 80px; } .srow > span:last-child { width: auto; }
    /* On .shell, not :host: a container rule doesn't reach the host. Every screen, sheet and popover is inside it (D18). */
    .shell { --tap: 48px; }
    .delbtns { flex-direction: column; }
    .shell { grid-template-columns: minmax(0, 1fr); padding-bottom: calc(76px + env(safe-area-inset-bottom)); }
    nav.rail {
      position: fixed; left: 0; right: 0; bottom: 0; top: auto; height: auto; overflow: visible; z-index: 5; flex-direction: row; justify-content: space-around;
      /* No gap and 2 px at the sides: seven buttons stay 48 px wide down to 360 (D18) */
      gap: 0; padding: 6px 2px calc(6px + env(safe-area-inset-bottom)); background: var(--card); border-top: 1px solid var(--line);
    }
    nav.rail .spacer, nav.rail .grade { display: none; }
    nav.rail button { width: auto; flex: 1; min-height: 56px; }
    nav.rail button[aria-current='page'] { background: none; box-shadow: none; }
    main { padding: 20px 16px; gap: 14px; }
    header.top { gap: 12px; min-height: 0; }
    .menu { display: grid; place-items: center; flex: none; width: var(--tap); height: var(--tap); margin: -8px 0 0 -12px; color: var(--muted); }
    .clock { font-size: 52px; }
    .clock small { font-size: 16px; }
    .greet h1 { font-size: 20px; }
    .greet p { font-size: 14px; }
    /* Weather and names on one row when they fit; else the names get their own row below */
    .topright { width: 100%; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .adultbar { margin: -20px -16px 0; padding: calc(4px + env(safe-area-inset-top)) 6px 4px 14px; gap: 8px; border-radius: 0; }
    .adultbar .sub { display: none; }
    .adultbar b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 15px; }
    .abtn { padding: 0 12px; }
    .abtn.lock { padding: 0 14px; }
    .vr { display: none; }
    .wx svg.i { width: 32px; height: 32px; }
    .wx .t { font-size: 28px; }
    .people { gap: 4px; }
    /* A column is as wide as its name, 58 px to 76 px, then "…"; the 76 px sits on .person too, because the browser ignores the
       100% below while it sizes the column. So two names never touch (I-086). */
    .person { width: auto; max-width: 76px; }
    .person .av { margin-inline: 11px; }
    .person span, .person small { max-width: min(76px, 100%); }
    .av { width: 36px; height: 36px; font-size: 15px; }
    .strip { flex-direction: column; gap: 8px; }
    .chip { flex-wrap: wrap; row-gap: 0; padding: 8px 8px 8px 16px; }
    /* #28: the detail wraps to 2 lines at most inside the chip (the chip grows); the full list is one tap away */
    .chip { flex: 0 0 auto; height: auto; } /* a column strip: basis 0 pinned chips at min-height */
    .chip .d { white-space: normal; flex-basis: 100%; padding-left: 34px; font-size: 14px; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
    .chip hold-button { margin-left: auto; }
    .chip b { display: block; max-width: calc(100% - 34px); white-space: normal; overflow: visible; } /* a long title wraps beside its icon (I-107) */
    .warm { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ev .what b { white-space: normal; }
    .lights-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .cols, .sgrid { grid-template-columns: minmax(0, 1fr); }
    .card { padding: 16px; border-radius: 20px; }
    .ev { gap: 12px; min-height: 56px; }
    .ev .when { width: 66px; font-size: 17px; }
    .ev .what b { font-size: 16px; }
    .hours { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .hours div:nth-child(n + 7) { display: none; }
    .grid3 { gap: 8px; }
    .acells { grid-template-columns: repeat(min(var(--n, 4), 4), minmax(0, 1fr)); }
    .tile { padding: 8px 10px; font-size: 14px; gap: 8px; }
    .cgrid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .cc .now { font-size: 38px; }
    .cams { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .mgrid, .mrest { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .mgrid { grid-template-columns: minmax(0, 1fr); }
    .mctl { gap: 4px; }
    .mctl button { flex: none; } /* 48 px wide, never squeezed (D18) */
    .mctl button[aria-label="Previous"] { display: none; }
    .mctl .vol svg.i { display: none; }
    .mcard { grid-template-columns: 72px minmax(0, 1fr); }
    .art { width: 72px; height: 72px; }
    .facts { grid-template-columns: minmax(0, 1fr); }
    .page-h h1 { font-size: 26px; }
    .rgrid { grid-template-columns: minmax(0, 1fr); gap: 10px; grid-auto-rows: auto; }
    .rtog.full { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .modes button { padding: 0 6px; font-size: 13px; }
    /* Climate (I-110): the words wrap as text, a long mode takes two lines, and the value gets its own row above − and + */
    .cc .st { display: block; }
    .cc .st svg.i { display: inline-block; vertical-align: -3px; margin-right: 6px; }
    .cgrid .modes button { white-space: normal; line-height: 1.2; }
    .cgrid .stepper { grid-template-columns: repeat(2, minmax(0, 1fr)); justify-items: center; }
    .cgrid .stepper b { grid-column: 1 / -1; grid-row: 1; }
    .cgrid .stepper button { width: var(--tap); }
    .hours24 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .drow { grid-template-columns: 86px 24px 1fr auto; }
    .drow .pp { display: none; }
    .facts.readings { grid-template-columns: minmax(0, 1fr); }
    .brow .bar { width: 64px; }
    .seg button { padding: 0 14px; }
    .frow { grid-template-columns: 44px minmax(0, 1fr); }
    .frow .fbar { grid-column: 1 / -1; grid-row: 2; flex-wrap: wrap; gap: 8px; } /* under the poster and the title, so rating, Preview and Add fit on one line */
    .frow .fbar > :last-child { margin-left: auto; }
    .frow .addbtn { min-width: 80px; }
    .addsheet .seg button { padding: 0 10px; font-size: 14px; }
    .who { gap: 6px; }
    .wholbl { margin: 0 2px 0 0; }
    .wbtn { min-width: 48px; min-height: 48px; padding: 0 6px; }
    .wbtn.fam { padding: 0 12px 0 6px; }
    .arrline .arrlbl { flex: 1 1 100%; flex-direction: column; align-items: stretch; gap: 6px; }
    .setsheet .arrline .arrlbl input.arrurl { width: 100%; }
    .arrline .sbtn { min-height: 56px; flex: 1; }
    .tagrow .seg.tagmode { margin-left: 0; }
    .personrow .pbtns { flex: 1 0 100%; justify-content: flex-end; }
    nav.rail button { font-size: 12px; }
    .ver { bottom: calc(80px + env(safe-area-inset-bottom)); }
    .monthwrap { grid-template-columns: minmax(0, 1fr); }
    .page-h { flex-wrap: wrap; }
    .calbar { flex-direction: column; align-items: stretch; }
    .cchip { padding: 0 12px; font-size: 14px; }
    /* Taps that are smaller on the tablet's own rules (D18) */
    .room > .rhead { min-height: var(--tap); }
    /* "Today" keeps its height in the card; a finger reaches 8 px above and below it */
    .hdlink { position: relative; }
    .hdlink::after { content: ''; position: absolute; inset: -8px 0; }
  }
  @container (max-width: 360px) {
    nav.rail button { font-size: 0; gap: 0; }
    /* The media controls have just enough room for 48 px buttons */
    .mctl { gap: 2px; }
    .mctl .vol { padding: 0; }
  }
  @container (min-width: 761px) and (max-width: 1100px) {
    .cgrid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .rgrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }


  /* The wall tablet at 1920×1080 and 175% scaling is about 1097×617: wide but
     short. Tighten everything vertical so Now fits without scrolling; taps stay 56px. */
  @media (max-height: 700px) {
    @container (min-width: 761px) {
      nav.rail { padding: 8px 0; gap: 2px; }
      nav.rail button { min-height: 56px; gap: 2px; }
      nav.rail hold-button.exit { --hold-h: 56px; }
      main { padding: 14px var(--s5) 14px var(--s2); gap: 12px; }
      main.now { height: 100vh; min-height: 0; overflow: hidden; }
      .adultbar { margin-top: -14px; min-height: 48px; }
      main.is-adult { gap: 10px; }
      main.now .cols { gap: 12px; }
      main.now .col { gap: 10px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }
      header.top { min-height: 0; flex-wrap: nowrap; gap: var(--s4); }
      .clockrow { gap: 14px; align-items: center; }
      .clock { font-size: 56px; }
      .clock small { font-size: 17px; }
      .greet h1 { font-size: 21px; }
      .greet p { font-size: 14px; margin-top: 2px; }
      .topright { gap: 18px; }
      .wx svg.i { width: 34px; height: 34px; }
      .wx .t { font-size: 30px; }
      .wx .d { font-size: 13px; }
      .vr { height: 44px; }
      .people { gap: 8px; }
      /* A column is as wide as its name, 60 px to 76 px, then "…", as on a phone (I-086, I-102) */
      .person { width: auto; min-width: 60px; max-width: 76px; gap: 4px; }
      .person span, .person small { max-width: min(76px, 100%); }
      .av { width: 38px; height: 38px; font-size: 16px; }
      .person span { font-size: 13px; }
      .person small { font-size: 11px; margin-top: -4px; }
      .chip { min-height: 52px; }
      .card { padding: 10px 16px; border-radius: 20px; }
      .card > .hd { margin-bottom: 6px; }
      main.now .card.fc > .hd { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      .acell { padding: 4px 2px; gap: 2px; }
      .acell .ai svg.i { width: 22px; height: 22px; }
      .tile { padding: 8px 10px; gap: 8px; font-size: 14px; }
      .tile svg.i { width: 20px; height: 20px; }
      .ev { min-height: 56px; gap: 16px; }
      main.now .ev { min-height: 50px; } /* at 56 px the made-up house's left column is cut; a tap only opens the event */
      /* "Today": 48 px here, because the column cuts anything more than 10 px above it */
      .hdlink::after { inset: -10px 0 -6px; }
      .ev .when { font-size: 18px; width: 84px; }
      .ev .what b { font-size: 16px; }
      .ev .what span { font-size: 13px; }
      .day { margin: 6px 0 0; }
      .hours { grid-template-columns: repeat(6, minmax(0, 1fr)); }
      .hours div { gap: 3px; }
      .hours div:nth-child(n + 7) { display: none; }
      .grid3 { gap: 8px; }
      .warm { gap: 8px 14px; }
      .wcell .c { font-size: 19px; }
      .page-h h1 { font-size: 28px; }
      .mday { min-height: 56px; gap: 2px; }
      .monthnav { margin-bottom: 2px; }
      .rgrid { grid-auto-rows: 180px; gap: 12px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .room { padding: 12px 14px; }
      .room > .rhead { margin-bottom: 0; } /* room for the 56 px "+N more" in the 180 px card */
      .night .nclock { font-size: min(20vw, 40vh); }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *, .enter { animation: none !important; transition: none !important; }
  }
`;

// The order here is the cascade: the slices sit in the order the rules always had. Do not reorder them.
// No slice may end in a `${...}` placeholder: the build's template minifier writes `;` after it, and the next slice's first
// rule then starts with that `;` and the browser drops it. Put a slice in the list below instead.
export const styles = css`${base}${mediaStyles}${swipes}${headerStyles}${adultBarStyles}${stripStyles}${cards}${nowStyles}${roomsStyles}${choresStyles}${securityStyles}${appliancesStyles}${nowAppliancesStyles}${pinPadStyles}${mediaTailStyles}${version}${calendarStyles}${settingsStyles}${detail}${nightArt}${responsive}`;
