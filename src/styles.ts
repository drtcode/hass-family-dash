import { css } from 'lit';

// One system: these tokens, one card, one radius family, one button shape.
// Day and evening grades swap the tokens; nothing else changes.
export const styles = css`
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
  /* Media: TV and Movies (Sonarr, Radarr) */
  .page-h.mediah { align-items: center; justify-content: flex-start; flex-wrap: wrap; }
  .mediah .seg button { min-height: 48px; }
  .mediah .cnt { color: var(--muted); font-weight: 500; }
  .missonly { min-height: var(--tap); padding: 0 16px; border-radius: 16px; background: var(--well); color: var(--ink); font: inherit; font-weight: 600; font-size: 15px; }
  .missonly[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
  .mediah .arrrefresh { margin-left: auto; }
  .mediah .arrrefresh + .arradd { margin-left: 0; }
  .arrrefresh { width: var(--tap); height: var(--tap); border-radius: 16px; background: var(--well); color: var(--ink); display: inline-grid; place-items: center; }
  .arrrefresh svg.i { width: 22px; height: 22px; }
  .arrrefresh.busy svg.i { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .arrrefresh.busy svg.i { animation: none; } }
  .arradd { min-height: var(--tap); padding: 0 16px; border-radius: 16px; background: var(--ink); color: var(--bg); font: inherit; font-weight: 600; font-size: 15px; display: inline-flex; align-items: center; gap: 6px; }
  .arradd svg.i { width: 20px; height: 20px; }
  .seg button[aria-pressed='true'], .seg button[aria-checked='true'] { background: var(--card); color: var(--ink); font-weight: 600; box-shadow: 0 1px 0 var(--line); }
  .seg.qual button svg.i { width: 16px; height: 16px; }
  .arrdown { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px 20px; text-align: center; }
  .arrdown svg.i { width: 36px; height: 36px; color: var(--muted); }
  .arrdown span { color: var(--muted); max-width: 44ch; }
  .arrdown .sbtn { margin-top: 6px; }
  .arrstale { display: flex; align-items: center; gap: 12px; padding: 10px 14px; margin-bottom: 12px; border-radius: 14px; background: var(--well); }
  .arrstale svg.i { width: 22px; height: 22px; flex: none; color: var(--muted); }
  .arrstale span { flex: 1; min-width: 0; }
  .arrstale .sbtn { min-height: 40px; }
  .tagchips { display: flex; gap: 8px; flex-wrap: wrap; }
  .tagchip { min-height: 44px; padding: 0 16px; border-radius: 999px; background: var(--well); color: var(--muted); font: inherit; font-size: 15px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; }
  .tagchip[aria-pressed='true'] { background: var(--ink); color: var(--bg); font-weight: 600; }
  .tagchip svg.i { width: 18px; height: 18px; }
  .tabwrap { overflow-x: auto; }
  .foldtab { border-collapse: collapse; width: 100%; }
  .foldtab th, .foldtab td { padding: 6px 8px 6px 0; text-align: left; font-size: 14px; }
  .foldtab thead th { color: var(--muted); font-weight: 600; }
  .foldtab tbody th { font-weight: 600; white-space: nowrap; }
  .foldtab select { min-height: 44px; min-width: 160px; width: 100%; border-radius: 12px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 15px; padding: 0 10px; }
  .foldtab td:last-child { width: 1%; }
  .who1 { display: inline-flex; align-items: center; gap: 8px; font-size: 16px; }
  .av.wav { width: 28px; height: 28px; font-size: 13px; }
  .av.wav svg.i { width: 18px; height: 18px; }
  .qone { min-height: 48px; padding: 0 16px; border-radius: 16px; background: var(--well); display: inline-flex; align-items: center; font-weight: 600; margin-left: auto; }
  .qualtab th[scope='row'] { font-size: 16px; color: var(--ink); }
  .arrdefq, .arrdefp { min-height: 44px; padding: 0 12px; border-radius: 12px; background: var(--well); color: var(--ink); font: inherit; font-size: 14px; font-weight: 600; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
  .arrdefq:disabled { opacity: .45; cursor: default; }
  .arrdefq.on, .arrdefp.on { background: var(--glow); color: var(--glow-ink); cursor: default; }
  .arrdefq svg.i, .arrdefp svg.i { width: 16px; height: 16px; }
  .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .who { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .wholbl { margin: 0 2px 0 4px; font-size: 14px; font-weight: 600; color: var(--muted); }
  .wbtn { min-height: var(--tap); min-width: var(--tap); padding: 0 12px; border-radius: 16px; background: var(--well); color: var(--ink); font: inherit; font-size: 15px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
  .wbtn.fam { padding: 0 16px 0 10px; }
  .wbtn[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
  .wbtn .av.wav { width: 32px; height: 32px; font-size: 14px; }
  .tagnames { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
  .tagrow { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .tagrow .fld { flex: 1 1 260px; flex-direction: row; align-items: center; gap: 12px; }
  .tagrow .fld span { min-width: 120px; }
  .tagrow .seg.tagmode { margin-left: auto; }
  .tagrow .seg button:disabled { opacity: .45; cursor: default; }
  .tagrow input { flex: 1; min-height: 44px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 15px; }
  .addsheet { display: flex; flex-direction: column; gap: 12px; }
  .addsearch { display: flex; gap: 8px; }
  .addsearch input { flex: 1; min-width: 0; min-height: 48px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 16px; }
  .addsearch .sbtn { display: inline-flex; align-items: center; gap: 6px; }
  .found { display: flex; flex-direction: column; gap: 8px; }
  .frow { display: grid; grid-template-columns: 44px 1fr auto auto; align-items: center; gap: 12px; padding: 8px; border-radius: 14px; background: var(--card); box-shadow: inset 0 0 0 1px var(--line); }
  .frow .ftxt { display: flex; flex-direction: column; min-width: 0; }
  .frow .ftxt b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .frow .ferr { color: var(--alert); }
  .pimg.tiny { width: 44px; border-radius: 8px; }
  .pimg.tiny .pmono { font-size: 14px; left: 6px; bottom: 4px; }
  .rating { min-width: 44px; text-align: center; padding: 3px 8px; border-radius: 8px; box-shadow: inset 0 0 0 1.5px var(--ink); font-size: 12px; font-weight: 700; letter-spacing: .02em; }
  .rating.nr { box-shadow: inset 0 0 0 1.5px var(--line); color: var(--muted); font-weight: 600; }
  .addbtn { min-width: 96px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
  .addbtn.locked { background: var(--well); color: var(--ink); }
  .addbtn svg.i { width: 18px; height: 18px; }
  .frow .tag { padding: 6px 12px; border-radius: 999px; background: var(--well); font-size: 14px; font-weight: 600; color: var(--muted); white-space: nowrap; }
  .frow .tag.added { color: var(--ink); }
  /* Add's popover (v0.21): in the top layer, above the sheet; a transparent catcher under it takes the tap outside. */
  .popcatch { position: fixed; inset: 0; width: auto; height: auto; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: transparent; }
  .popcatch::backdrop, .addpop::backdrop { background: transparent; }
  .addpop { position: fixed; inset: auto; top: 8px; left: 8px; margin: 0; width: min(420px, 100vw - 16px); max-height: calc(100vh - 16px); overflow-y: auto; overscroll-behavior: contain;
    padding: 16px; border: 0; border-radius: 20px; background: var(--card); color: var(--ink); box-shadow: 0 16px 48px rgba(0, 0, 0, .3), inset 0 0 0 1px var(--line);
    display: none; flex-direction: column; gap: 12px; font: inherit; }
  .addpop:popover-open { display: flex; animation: popfade .12s ease both; }
  @keyframes popfade { from { opacity: 0; } }
  .addpop .pophead { display: flex; flex-direction: column; gap: 2px; }
  .addpop .pophead b { font-size: 17px; }
  .addpop .seg { align-self: stretch; }
  .addpop .seg button, .addpop .tagchip, .addpop .wbtn { min-height: var(--tap); }
  .addpop .seg button { flex: 1 0 auto; justify-content: center; padding: 0 12px; }
  .addpop .qone { align-self: flex-start; margin: 0; }
  /* The For bar on one row in the 420 px popover: compact avatar buttons (Family keeps its label). */
  .addpop .who { gap: 6px; flex-wrap: nowrap; }
  .addpop .wholbl { margin: 0 2px 0 0; }
  .addpop .wbtn { min-width: 48px; padding: 0 6px; flex: none; }
  .addpop .wbtn.fam { padding: 0 12px 0 8px; }
  .addpop .popfoot { display: flex; gap: 10px; margin-top: 4px; }
  .addpop .popfoot button { flex: 1; min-height: var(--tap); border-radius: var(--r-ctl); font: inherit; font-weight: 600; font-size: 16px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
  .popcancel { background: var(--well); color: var(--ink); }
  .popadd { background: var(--ink); color: var(--bg); }
  .popadd.locked { background: var(--well); color: var(--ink); }
  .popadd svg.i { width: 18px; height: 18px; }
  @media (max-width: 760px) {
    .addpop { inset: auto 0 0 0; top: auto; left: 0; width: 100vw; max-width: 100vw; border-radius: 24px 24px 0 0; padding-bottom: calc(16px + env(safe-area-inset-bottom)); }
    .popcatch { background: rgba(10, 10, 12, .35); }
  }
  @media (prefers-reduced-motion: reduce) { .addpop:popover-open { animation: none; } }
  .showqual { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 10px; }
  .setsheet h4.sub { font-size: 14px; font-weight: 600; margin: 12px 0 6px; color: var(--ink); }
  .playing { margin: -6px 0 0; }
  .lib { display: grid; grid-template-columns: minmax(0, 1fr) 300px; grid-template-areas: 'bar side' 'list side'; gap: 16px; align-items: start; }
  .lib.az { grid-template-columns: minmax(0, 1fr) 56px 300px; grid-template-areas: 'bar bar side' 'list az side'; }
  .lib .libbar { grid-area: bar; } .lib .posters { grid-area: list; } .lib .libside { grid-area: side; } .lib .azstrip { grid-area: az; }
  .libbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .libfind { flex: 1 1 220px; min-width: 0; position: relative; display: flex; align-items: center; }
  .libfind > svg.i { position: absolute; left: 14px; width: 22px; height: 22px; color: var(--muted); pointer-events: none; }
  .libq { flex: 1; min-width: 0; min-height: var(--tap); padding: 0 calc(var(--tap) + 4px) 0 46px; border-radius: 16px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 16px; }
  .libq::-webkit-search-cancel-button { display: none; }
  .libx { position: absolute; right: 0; width: var(--tap); height: var(--tap); border-radius: 16px; display: grid; place-items: center; color: var(--muted); background: none; }
  .libx svg.i { width: 22px; height: 22px; }
  .libsort button { min-height: 46px; }
  .posters .empty .libclear { margin-top: 10px; }
  .poster { scroll-margin-top: 12px; }
  .azstrip { position: sticky; top: 12px; align-self: start; height: calc(100dvh - 24px); display: flex; flex-direction: column; justify-content: space-between;
    border-radius: 16px; background: var(--well); padding: 6px 0; touch-action: none; user-select: none; -webkit-user-select: none; }
  .azstrip button { flex: 1; min-height: 0; width: 100%; padding: 0; background: none; color: var(--ink); font: inherit; font-size: 13px; font-weight: 600; line-height: 1; display: grid; place-items: center; }
  .azstrip button[aria-disabled='true'] { color: var(--muted); opacity: .45; }
  .azbubble { position: fixed; z-index: 20; width: 96px; height: 96px; border-radius: 24px; display: grid; place-items: center; background: var(--ink); color: var(--bg);
    font-family: var(--font-head); font-size: 48px; font-weight: 600; box-shadow: 0 8px 32px rgba(0, 0, 0, .3); pointer-events: none; }
  .posters { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px 12px; align-content: start; }
  .posters .empty, .posters > p { grid-column: 1 / -1; }
  .poster { display: flex; flex-direction: column; gap: 6px; padding: 0; background: none; text-align: left; min-width: 0; font: inherit; color: inherit; }
  .poster b { font-size: 14px; font-weight: 600; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 2px; }
  .poster small { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 2px; margin-top: -4px; }
  .pimg { position: relative; display: block; width: 100%; aspect-ratio: 2 / 3; border-radius: 14px; overflow: hidden; background: var(--well); box-shadow: inset 0 0 0 1px var(--line); }
  .pimg img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .pmono { position: absolute; left: 12px; bottom: 10px; font-family: var(--font-head); font-weight: 600; font-size: 34px; line-height: 1; color: var(--ink); opacity: .22; }
  .pimg.small { width: 60px; flex: none; border-radius: 10px; }
  .pimg.small .pmono { font-size: 20px; left: 8px; bottom: 6px; }
  .pchip { position: absolute; left: 8px; top: 8px; display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: var(--card); color: var(--muted); box-shadow: 0 1px 2px rgba(0,0,0,.18); }
  .pchip i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .pchip.miss { background: var(--ink); color: var(--bg); }
  .pchip.dl, .pchip.search { background: var(--glow); color: var(--glow-ink); }
  .pchip.dl i, .pchip.search i { background: var(--lamp); }
  .libside { display: flex; flex-direction: column; gap: 12px; position: sticky; top: 12px; }
  .qrow { padding: 10px 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; min-width: 0; }
  .qrow:first-of-type { border-top: 0; }
  .qrow b, .qrow > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .qrow b { font-size: 15px; } .qrow > span { font-size: 13px; }
  .qbar { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
  .qbar .prog { flex: 1; margin: 0; } .qbar small { font-size: 13px; color: var(--muted); white-space: nowrap; }
  .prog i.done { background: var(--muted); }
  .missbox p { margin: 0; font-size: 15px; }
  .findall, .findshow { margin-top: 10px; width: 100%; min-height: var(--tap); border-radius: 16px; display: flex; align-items: center; justify-content: center; gap: 8px; font: inherit; font-weight: 600; font-size: 16px; background: var(--well); color: var(--ink); }
  .findshow { background: var(--ink); color: var(--bg); font-size: 17px; }
  .findall.searching, .findshow.searching, .findshow.still { background: var(--glow); color: var(--glow-ink); }
  .findshow.found { background: var(--well); color: var(--ink); }
  /* Delete on a show's or movie's page (v0.24): one button shape (like Find), then a confirm row with Cancel and a hold. Red only on the hold, as on the calendar's delete. */
  .delshow { margin-top: var(--s3); width: 100%; min-height: var(--tap); border-radius: 16px; display: flex; align-items: center; justify-content: center; gap: var(--s2); font: inherit; font-weight: 600; font-size: 16px; background: var(--well); color: var(--ink); }
  .delshow:disabled { opacity: .6; }
  .delrow { margin-top: var(--s3); padding: var(--s3); border-radius: 16px; background: var(--well); }
  .delrow p { margin: 0 0 var(--s3); font-size: 16px; font-weight: 400; }
  .delbtns { display: flex; gap: var(--s2); }
  .delcancel { flex: 1; min-height: var(--tap); border-radius: 16px; background: var(--card); color: var(--ink); font: inherit; font-weight: 600; font-size: 16px; }
  .delbtns hold-button { flex: 1; --hold-radius: 16px; }
  .findall:disabled:not(.searching) { opacity: .6; }
  .arrerr { margin: 0; }
  .arrsetup { align-items: flex-start; gap: 8px; }
  .arrconn { display: flex; flex-direction: column; gap: 8px; }
  .arrline { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .arrline .arrlbl { flex-direction: row; align-items: center; gap: 12px; }
  .arrline .arrlbl span { min-width: 120px; white-space: nowrap; }
  .setsheet .arrline .arrlbl input.arrurl { width: 28ch; max-width: 100%; }
  .arrline .sbtn { min-height: var(--tap); }
  .arrconn .arrst:empty { display: none; }
  .arrst { font-size: 14px; color: var(--muted); }
  .arrst.ok { color: var(--ink); font-weight: 600; }
  .arrst.bad { color: var(--alert); font-weight: 600; }
  .cmdbox { margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--well); font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; word-break: break-all; user-select: all; -webkit-user-select: all; }
  /* The show sheet (v0.22): a bare dialog; only the seasons scroll. */
  .showsheet { display: flex; flex-direction: column; gap: 14px; flex: 1; min-height: 0; }
  .showhead { display: grid; grid-template-columns: 60px minmax(0, 1fr) 56px; gap: 16px; align-items: start; }
  .showhead .pimg.hd { width: 60px; height: 88px; aspect-ratio: auto; border-radius: 10px; }
  .showhead .pimg.hd .pmono { font-size: 20px; left: 8px; bottom: 6px; }
  .showhead h2 { margin: 0; font-family: var(--font-head); font-size: 26px; font-weight: 600; line-height: 1.15; overflow-wrap: anywhere; }
  .showhead p { margin: 4px 0 0; font-size: 15px; }
  .showhead .x { width: 56px; height: 56px; border-radius: 16px; background: var(--well); color: var(--ink); display: grid; place-items: center; }
  .showhead .x svg.i { width: 24px; height: 24px; }
  .shchips { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  .whochip { display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px 0 4px; border-radius: 999px; background: var(--well); font-size: 14px; font-weight: 600; }
  .whochip .av.wav { width: 22px; height: 22px; font-size: 11px; }
  .whochip .av.wav svg.i { width: 14px; height: 14px; }
  .itag { display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 999px; box-shadow: inset 0 0 0 1.5px var(--muted); color: var(--muted); font-size: 13px; font-weight: 600; }
  .previewbtn { margin-top: var(--s2, 8px); min-height: var(--tap); padding: 0 var(--s4, 16px); border-radius: 16px; display: inline-flex; align-items: center; justify-content: center; gap: var(--s2, 8px); background: var(--well); color: var(--ink); font: inherit; font-weight: 600; font-size: 16px; transition: transform .15s ease; }
  .previewbtn svg.i { width: 20px; height: 20px; }
  .previewbtn:active:not(:disabled) { transform: scale(.98); }
  .previewbtn:disabled { color: var(--muted); cursor: default; }
  .previewbtn.offline:disabled { background: transparent; border: 1px dashed var(--line); } /* the offline look (D13), as an offline tile */
  .qualrow { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0; }
  .qualrow .qlbl { font-size: 15px; font-weight: 600; color: var(--muted); }
  .qualrow .seg button { min-height: 48px; }
  .seasons { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
  .watchnote { margin: 4px 0 8px; }
  .watch { flex: none; width: 132px; min-height: 56px; border-radius: 16px; background: var(--well); color: var(--muted); font: inherit; font-size: 15px; font-weight: 600;
    display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
  .watch.on { background: var(--glow); color: var(--glow-ink); }
  .watch .lampdot { width: 8px; height: 8px; border-radius: 50%; background: var(--lamp); }
  .watch svg.i { width: 18px; height: 18px; }
  .watch:disabled { cursor: default; }
  .watch.busy { opacity: .7; }
  .srow .mstatus { flex: 1; font-size: 15px; }
  .season { border-top: 1px solid var(--line); padding: 10px 0; }
  .srow { display: flex; align-items: center; gap: 12px; }
  .srow b { width: 96px; flex: none; font-size: 17px; }
  .srow .prog { flex: 1; margin: 0; }
  .srow > span:last-child, .srow > span.have { width: 120px; text-align: right; font-size: 14px; }
  .season:last-child .srow > span.num:only-of-type { width: auto; }
  .mep { display: flex; align-items: center; gap: 12px; margin-top: 8px; padding: 8px 12px; border-radius: 12px; background: var(--well); }
  .mep b { width: 52px; flex: none; font-size: 14px; }
  .mep span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 15px; }
  .mep small { font-size: 13px; color: var(--muted); white-space: nowrap; }
  .mep small.busy { color: var(--glow-ink); font-weight: 600; }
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

  /* Header */
  header.top { display: flex; align-items: center; justify-content: space-between; gap: var(--s6); min-height: 80px; flex-wrap: wrap; }
  .clockrow { display: flex; align-items: flex-end; gap: 20px; }
  .clock { font-size: 84px; font-weight: 300; letter-spacing: -0.04em; line-height: .9; }
  .clock small { font-size: 22px; font-weight: 500; letter-spacing: 0; margin-left: 6px; color: var(--muted); }
  .greet h1 { font-family: var(--font-head); font-weight: 600; font-size: 28px; line-height: 1.1; letter-spacing: -0.01em; }
  .greet p { color: var(--muted); font-size: 17px; margin-top: 4px; }
  .topright { display: flex; align-items: center; gap: 28px; }
  .wx { display: flex; align-items: center; gap: 14px; }
  .wx svg.i { width: 44px; height: 44px; }
  .wx .t { font-size: 40px; line-height: 1; }
  .wx .d { color: var(--muted); font-size: 14px; margin-top: 4px; white-space: nowrap; }
  .vr { width: 1px; height: 56px; background: var(--line); }
  .people { display: flex; gap: 18px; }
  .person { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 76px; }
  .person.away { opacity: .55; }
  button.person { padding: 0; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; border-radius: 14px; }
  button.person:focus-visible { outline: 2px solid var(--lamp); outline-offset: 4px; }
  button.person:active .av { transform: scale(.94); }
  /* Adult mode: amber bar across the top (kid-safe is the quiet default) */
  .adultbar { display: flex; align-items: center; gap: 12px; margin-top: -28px; min-height: 52px; padding: 4px 6px 4px 18px; border-radius: 0 0 16px 16px;
    background: var(--lamp); color: #1D1C1A; flex: none; }
  .adultbar svg.i { width: 22px; height: 22px; flex: none; }
  .adultbar b { font-weight: 700; font-size: 16px; white-space: nowrap; }
  .adultbar .sub { flex: 1; font-size: 13px; opacity: .75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .abtn { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 16px; border: 0; border-radius: 12px; font: inherit; font-weight: 600;
    background: rgba(29, 28, 26, .12); color: #1D1C1A; cursor: pointer; flex: none; }
  .abtn.lock { background: #1D1C1A; color: #FBEBC4; padding: 0 20px; }
  .abtn svg.i { width: 20px; height: 20px; }
  .abtn:focus-visible { outline: 2px solid #1D1C1A; outline-offset: 2px; }
  .pinhint { font-weight: 600; }
  .pinhint code { font-size: .95em; padding: 1px 6px; border-radius: 6px; background: var(--well); }
  .av {
    width: 48px; height: 48px; border-radius: 50%; color: #fff; display: grid; place-items: center;
    font-weight: 600; font-size: 19px; overflow: hidden; background-size: cover; background-position: center;
  }
  .person:not(.away) .av { box-shadow: 0 0 0 3px var(--bg), 0 0 0 5px var(--ring); }
  .person span, .person small { white-space: nowrap; max-width: 76px; overflow: hidden; text-overflow: ellipsis; line-height: 1.15; }
  .person span { font-size: 14px; font-weight: 600; color: var(--ink); }
  .person small { font-size: 12px; color: var(--muted); margin-top: -5px; }
  .menu { display: none; }

  /* Attention strip */
  .strip { display: flex; gap: var(--s3); }
  .chip {
    flex: 1 1 0; display: flex; align-items: center; gap: var(--s3); min-height: 56px; padding: 6px 8px 6px 18px;
    border-radius: var(--r-ctl); background: var(--card); box-shadow: 0 1px 0 var(--line);
  }
  .chip.alert { background: var(--alert-bg); box-shadow: none; flex-grow: 1.5; }
  .chip.alert svg.i { color: var(--alert); }
  .chip svg.i { color: var(--muted); width: 22px; height: 22px; }
  .chip b { font-weight: 600; white-space: nowrap; }
  button.chip { text-align: left; transition: transform .15s ease; }
  button.chip:active { transform: scale(.98); }
  svg.chev { width: 20px; height: 20px; color: var(--muted); flex: none; }
  .card.link { cursor: pointer; transition: transform .15s ease; }
  .card.link:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; }
  .chip .d { color: var(--muted); flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .allclear { display: flex; align-items: center; gap: var(--s2); color: var(--muted); min-height: 24px; font-size: 15px; }
  .allclear i { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); opacity: .6; }

  /* Cards */
  .cols { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 20px; }
  .col { display: flex; flex-direction: column; gap: var(--s4); min-height: 0; }
  .card { background: var(--card); border-radius: var(--r-card); padding: 18px 22px; box-shadow: 0 1px 0 var(--line); }
  .card > .hd { display: flex; align-items: baseline; justify-content: space-between; gap: var(--s3); margin-bottom: var(--s3); }
  .card > .hd span { color: var(--muted); font-size: 14px; }

  /* Agenda */
  .agenda { flex: 1 1 auto; display: flex; flex-direction: column; }
  .day { font-size: 13px; font-weight: 600; color: var(--muted); margin: 10px 0 2px; }
  .ev { display: flex; align-items: center; gap: 20px; min-height: 60px; border-top: 1px solid var(--line); width: 100%; text-align: left; }
  .ev:active { background: var(--well); }
  .day + .ev { border-top: 0; }
  .ev.past { opacity: .42; }
  .ev .when { width: 92px; font-size: 20px; font-weight: 500; white-space: nowrap; }
  .ev .when small { font-size: 13px; color: var(--muted); margin-left: 3px; }
  .ev .when.allday { font-size: 14px; color: var(--muted); font-weight: 500; }
  .ev .what { flex: 1; }
  .ev .what b { display: block; font-size: 18px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ev .what span { font-size: 14px; color: var(--muted); }
  .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .pill { padding: 6px 12px; border-radius: 999px; background: var(--glow); color: var(--glow-ink); font-size: 13px; font-weight: 600; white-space: nowrap; }
  .empty { display: flex; flex-direction: column; justify-content: center; gap: 6px; flex: 1; min-height: 120px; color: var(--muted); }
  .empty b { color: var(--ink); font-size: 18px; }
  .note { margin-top: auto; padding-top: var(--s3); font-size: 13px; color: var(--muted); }

  /* Climate summary + climate view */
  .warm { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px 18px; }
  .wcell { display: flex; flex-direction: column; gap: 2px; min-height: var(--tap); justify-content: center; text-align: left; width: 100%; border-radius: 12px; padding: 4px 6px; margin: -4px -6px; color: inherit; }
  .wcell:active { background: var(--well); }
  .wcell .n { font-size: 14px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .wcell .v { display: flex; align-items: center; gap: 6px; }
  .wcell .c { font-size: 22px; font-weight: 500; }
  .wcell .tg { color: var(--muted); font-size: 13px; white-space: nowrap; margin-left: auto; }
  .flame { width: 18px; height: 18px; color: var(--heat); }
  .flame.idle { color: var(--muted); opacity: .35; }

  /* Forecast */
  .hours { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); text-align: center; }
  .hours div { display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .hours span { font-size: 13px; color: var(--muted); white-space: nowrap; }
  .hours svg.i { width: 24px; height: 24px; }
  .hours b { font-size: 17px; font-weight: 500; }
  /* Rain drops: neutral ink, never lamp amber; empty slots are faint outlines */
  .drops { display: flex; justify-content: center; gap: 1px; height: 12px; font-style: normal; color: var(--ink); }
  .drops svg.i { width: 12px; height: 12px; fill: currentColor; }
  .drops svg.off { opacity: .28; }
  .hours24 small.drops, .drow small.drops { color: var(--ink); gap: 1px; }
  .drow .pp small.drops { justify-content: flex-end; }

  /* Buttons: scenes, lights */
  .grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .tile {
    min-height: var(--tap); border-radius: var(--r-ctl); background: var(--well); color: var(--ink);
    display: flex; align-items: center; gap: 10px; padding: 8px 14px; font-size: 15px; font-weight: 600; text-align: left;
    transition: transform .15s ease, background-color .2s ease, color .2s ease;
  }
  .tile span { overflow: hidden; text-overflow: ellipsis; line-height: 1.2; }
  .tile small { display: block; font-size: 13px; font-weight: 500; color: inherit; opacity: .75; }
  .tile.on { background: var(--glow); color: var(--glow-ink); }
  /* Every part of a tile, so the finger never lands on something that lets the browser take a sideways move. */
  .tile.light, .tile.light * { touch-action: pan-y; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
  .tile.sliding small.num { font-size: 1.6em; font-weight: 700; color: var(--glow-ink); line-height: 1.1; }
  .tile.sliding { background: linear-gradient(90deg, var(--glow) var(--lvl), var(--well) var(--lvl)); transform: none !important; }
  .tile.on svg.i { color: var(--lamp-icon); }
  .tile.light:not(.on) { color: var(--muted); font-weight: 500; }
  .tile.recent { background: var(--ink); color: var(--bg); }
  .tile.off-line { background: transparent; border: 1px dashed var(--line); color: var(--muted); font-weight: 500; cursor: default; }
  .tile:not(.off-line):hover, .card.link:hover { transform: translateY(-2px); }
  .tile:not(.off-line):active { transform: scale(.97); }

  /* Rooms view */
  .seg { display: flex; gap: 6px; background: var(--well); border-radius: 999px; padding: 5px; align-self: flex-start; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
  .seg button { flex-shrink: 0; min-height: 46px; padding: 0 18px; border-radius: 999px; font-size: 15px; font-weight: 500; color: var(--muted); white-space: nowrap; display: flex; align-items: center; gap: 8px; }
  .seg button small { font-size: 13px; color: var(--lamp-icon); font-weight: 600; }
  .seg button[aria-selected='true'] { background: var(--card); color: var(--ink); font-weight: 600; box-shadow: 0 1px 0 var(--line); }
  .rgrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s4); grid-auto-rows: 248px; }
  .room h2 { font-size: 19px; }
  .room .rt { display: flex; align-items: center; gap: 4px; color: var(--ink); font-size: 19px; font-weight: 500; }
  .room .rt em { font-style: normal; color: var(--muted); font-size: 14px; display: flex; align-items: center; margin-left: 8px; }
  .room .rt em svg.i { width: 16px; height: 16px; }
  .room .rt em small { font-size: 12px; font-weight: 600; margin-left: 4px; padding: 1px 6px; border-radius: 999px; background: var(--well); color: var(--ink); }
  .seg button svg.i { width: 20px; height: 20px; }
  .room .rt .flame { width: 18px; height: 18px; }
  .rtog { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .rtog.full { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .room { display: flex; flex-direction: column; overflow: hidden; }
  .room > .rhead { width: 100%; text-align: left; min-height: 44px; align-items: center; margin-bottom: 8px; }
  .rmore { margin-top: auto; align-self: flex-start; display: flex; align-items: center; gap: 2px; min-height: 36px; padding: 0 6px 0 2px; color: var(--muted); font-size: 14px; font-weight: 600; }
  .roomsheet .rsum { margin-bottom: 14px; }
  .roomsheet .rsum .rt { font-size: 22px; }
  .rtog .tile[disabled] { cursor: default; opacity: .7; }
  .rmedia { display: flex; align-items: center; gap: 10px; margin-top: 10px; font-size: 14px; color: var(--muted); min-width: 0; }
  .rmedia span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rmedia b { color: var(--ink); font-weight: 500; }
  .rmedia.live b { font-weight: 600; }
  .rmedia.live svg.i { color: var(--lamp-icon); }
  .rtog + .rmedia { margin-top: 14px; }
  .rmedia + .rmedia { margin-top: 6px; }
  .rwarn { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; padding: 8px 12px; border-radius: var(--r-ctl); background: var(--alert-bg); color: var(--alert); font-weight: 600; }
  .rnote { font-size: 14px; }

  /* Climate view */
  .page-h { display: flex; align-items: baseline; justify-content: space-between; gap: var(--s4); }
  .page-h h1 { font-family: var(--font-head); font-weight: 600; font-size: 34px; }
  .cgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s4); }
  .cc { display: flex; flex-direction: column; gap: 10px; min-height: 200px; }
  .cc .now { font-size: 52px; font-weight: 300; letter-spacing: -0.03em; line-height: 1; }
  .cc .st { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 14px; }
  .cc.insheet { min-height: 0; }
  .setupnote { display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; border-radius: 999px; background: var(--glow); color: var(--glow-ink); font-size: 14px; font-weight: 600; margin: 0; }
  .pad .setupnote { align-self: center; }
  .setrow.pinadmin { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .cc .range { margin-top: auto; display: grid; gap: 8px; }
  .modes { display: flex; gap: 4px; background: var(--well); border-radius: var(--r-ctl); padding: 4px; flex-wrap: wrap; }
  .modes button { flex: 1 1 auto; min-height: 48px; padding: 0 10px; border-radius: 12px; font-size: 14px; font-weight: 500; color: var(--muted); white-space: nowrap; }
  .modes button[aria-checked='true'] { background: var(--card); color: var(--ink); font-weight: 600; box-shadow: 0 1px 0 var(--line); }
  .modes button:disabled { cursor: default; }
  .stepper { margin-top: auto; display: grid; grid-template-columns: var(--tap) 1fr var(--tap); align-items: center; gap: 6px; background: var(--well); border-radius: var(--r-ctl); }
  .stepper button { height: var(--tap); border-radius: var(--r-ctl); display: grid; place-items: center; transition: transform .15s ease; }
  .stepper button:active { transform: scale(.94); }
  .stepper button:disabled { opacity: .35; cursor: default; }
  .stepper b { text-align: center; font-size: 20px; font-weight: 600; }
  .stepper small { display: block; font-size: 12px; color: var(--muted); font-weight: 500; }

  /* Security view */
  .sgrid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 20px; align-items: start; }
  .door { display: flex; flex-direction: column; gap: var(--s4); }
  .door .big { display: flex; align-items: center; gap: var(--s4); }
  .door .big svg.i { width: 52px; height: 52px; }
  .door .big b { display: block; font-size: 28px; font-family: var(--font-head); font-weight: 600; }
  .facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 var(--s5); }
  .facts div { display: flex; justify-content: space-between; min-height: 44px; align-items: center; border-top: 1px solid var(--line); }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; font-weight: 600; }
  .ok { color: var(--muted); }
  .bad { color: var(--alert); }
  .facts dd.off { color: var(--muted); font-weight: 500; }
  .facts.leaks { grid-template-columns: minmax(0, 1fr); }
  .facts .bat { color: var(--muted); font-weight: 500; font-size: 13px; margin-left: 8px; display: inline-flex; align-items: center; gap: 1px; }
  .facts .bat .i { width: 15px; height: 15px; }
  .cams { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  button.cam:disabled { cursor: default; }
  .cam { display: block; width: 100%; position: relative; aspect-ratio: 16 / 9; border-radius: var(--r-sm); overflow: hidden; background: var(--well); }
  .cam img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .cam .lbl { position: absolute; left: 8px; bottom: 8px; padding: 3px 8px; border-radius: 8px; background: rgba(19, 19, 21, .62); color: #F2EFE9; font-size: 13px; font-weight: 500; }
  .cam .mo { position: absolute; right: 8px; top: 8px; padding: 3px 8px; border-radius: 8px; background: var(--alert); color: #fff; font-size: 12px; font-weight: 600; }
  .grown { display: flex; align-items: center; gap: 10px; }
  .gbtn { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 16px; border: 0; border-radius: 12px;
    background: var(--card); color: var(--ink); font: inherit; font-weight: 600; font-size: 15px; cursor: pointer; }
  .gbtn svg.i { width: 20px; height: 20px; }
  .gbtn:focus-visible, .key:focus-visible, .adult:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; }

  /* Appliances */
  .tile.appl.running, .tile.appl.paused { background: var(--glow); color: var(--glow-ink); box-shadow: none; }
  .tile.appl.running svg.i, .tile.appl.paused svg.i { color: var(--lamp-icon); }
  .tile.appl.attention { background: var(--alert-bg); }
  .tile.appl.attention svg.i, .tile.appl.attention small { color: var(--alert); opacity: 1; }
  /* Appliances on Now: one column each, like the forecast hours; each says its name, so no visible title */
  .card.appl-now > .hd { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .card.appl-now { padding-top: 10px; padding-bottom: 10px; }
  .acells { display: grid; grid-template-columns: repeat(var(--n, 6), minmax(0, 1fr)); gap: 6px; }
  .acell { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 2px; border-radius: var(--r-sm); text-align: center; min-height: var(--tap); color: var(--muted); }
  .acell .an { font-size: 12px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .acell .ai { position: relative; display: flex; }
  .acell .ai svg.i { width: 26px; height: 26px; }
  .acell .as { font-size: 13px; font-weight: 600; color: var(--ink); display: flex; align-items: center; gap: 2px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .acell .as svg.i.ok { width: 16px; height: 16px; }
  .acell.running, .acell.paused { background: var(--glow); color: var(--glow-ink); box-shadow: none; }
  .acell.running .ai svg.i, .acell.paused .ai svg.i { color: var(--lamp-icon); }
  .acell.running .as, .acell.paused .as { color: var(--glow-ink); }
  .acell.attention { background: var(--alert-bg); }
  .acell.attention .ai svg.i, .acell.attention .as { color: var(--alert); }
  .acell .bang { position: absolute; right: -8px; top: -4px; font-size: 14px; color: var(--alert); }
  .acell.more .plus { font-size: 20px; color: var(--ink); line-height: 26px; }
  .acell.off .ai, .acell.idle .ai, .acell.unavailable .ai { opacity: .7; }
  /* Long scene names: two lines, then … (the full name is the tooltip and label) */
  .tile span.two { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; white-space: normal; }
  .tile.moret { color: var(--muted); font-weight: 500; }
  .col.right.tight .card.scenes > .hd, .col.right.tight .card.lights > .hd { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .tile.appl.unavailable, .tile.appl.off, .tile.appl.idle { color: var(--muted); font-weight: 500; }
  .tile.appl.unavailable { background: transparent; border: 1px dashed var(--line); }
  .tile.appl small { display: flex; align-items: center; gap: 3px; }
  .tile.appl svg.ck { width: 14px; height: 14px; }
  .astat { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 16px; background: var(--well); font-size: 20px; }
  .astat svg.i { width: 32px; height: 32px; color: var(--muted); }
  .astat.running { background: var(--glow); color: var(--glow-ink); }
  .astat.running svg.i { color: var(--lamp-icon); }
  .astat.attention { background: var(--alert-bg); }
  .astat.attention svg.i { color: var(--alert); }
  .prog { height: 8px; border-radius: 4px; background: var(--well); overflow: hidden; margin-top: 10px; }
  .prog i { display: block; height: 100%; background: var(--lamp); }
  .aacts { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
  .aacts > * { flex: 1 1 180px; }
  .gbtn.big { min-height: 56px; justify-content: center; background: var(--well); }
  .appsheet .fld select { width: 100%; min-height: 48px; border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font: inherit; padding: 0 12px; }
  .appsheet .facts { margin-top: 12px; }
  .strip.col { flex-direction: column; }
  .chip.smore .d { font-size: 13px; }

  /* PIN pad */
  .pad { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
  .pad p { margin: 0; }
  .pad .av, .pins .av { display: inline-grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: #fff; font-weight: 700; flex: none; }
  .pad-who { display: flex; align-items: center; gap: 10px; font-size: 20px; }
  .prompt { font-size: 17px; }
  .dots { display: flex; gap: 16px; padding: 4px 0; }
  .dots i { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--ink); }
  .dots i.f { background: var(--ink); }
  .pad .msg { min-height: 22px; color: var(--alert); font-weight: 500; }
  .manage .msg { color: var(--muted); }
  .keys { display: grid; grid-template-columns: repeat(3, 72px); gap: 10px; }
  .key { height: 56px; border: 0; border-radius: 14px; background: var(--well); color: var(--ink); font: inherit; font-size: 24px; font-weight: 600; cursor: pointer; display: grid; place-items: center; }
  .key:active { transform: scale(.96); }
  .key:disabled { opacity: .4; cursor: default; }
  .key svg.i { width: 26px; height: 26px; }
  .who-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
  .adult { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 0 22px 0 12px; border: 0; border-radius: 16px; background: var(--well);
    color: var(--ink); font: inherit; font-size: 18px; font-weight: 600; cursor: pointer; }
  .pins { list-style: none; margin: 0; padding: 0; width: 100%; display: flex; flex-direction: column; gap: 10px; }
  .pins li { display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-radius: 14px; background: var(--well); text-align: left; }
  .pins li b { flex: 1; }
  .pins .gbtn { background: var(--card); }

  /* Media */
  .mgrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s4); }
  .mcard { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 6px 18px; align-items: center; }
  button.art { cursor: pointer; }
  .art { width: 96px; height: 96px; border-radius: var(--r-ctl); background: var(--well) center / cover; display: grid; place-items: center; color: var(--muted); grid-row: span 1; }
  .art svg.i { width: 40px; height: 40px; }
  .minfo { display: flex; flex-direction: column; gap: 2px; }
  .minfo b { font-size: 20px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .minfo span { font-size: 14px; }
  .mctl { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; margin-top: 6px; }
  .mctl button { width: var(--tap); height: var(--tap); border-radius: var(--r-ctl); background: var(--well); display: grid; place-items: center; transition: transform .15s ease; }
  .mctl button:active { transform: scale(.94); }
  .mctl button.pp { background: var(--ink); color: var(--bg); }
  .mctl .spacer { flex: 1; }
  .mctl .vol { display: flex; align-items: center; gap: 4px; font-weight: 600; color: var(--muted); padding: 0 4px; }
  .mctl .vol svg.i { width: 18px; height: 18px; }
  .mrest { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .mrest .tile.off-line { border-color: var(--line); }

  /* Version, quietly, bottom right */
  .ver { position: fixed; right: 10px; bottom: 6px; z-index: 4; font-size: 11px; color: var(--muted); opacity: .4; pointer-events: none; font-variant-numeric: tabular-nums; }

  /* Calendar view */
  .hdlink { display: flex; align-items: center; gap: 2px; min-height: 32px; }
  .pgr { display: flex; align-items: center; gap: var(--s3); }
  .addbtn { display: flex; align-items: center; gap: 6px; min-height: var(--tap); padding: 0 18px 0 14px; border-radius: var(--r-ctl); background: var(--ink); color: var(--bg); font-weight: 600; }
  .calbar { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; }
  .calchips { display: flex; gap: 8px; flex-wrap: wrap; }
  .cchip { display: flex; align-items: center; gap: 8px; min-height: 46px; padding: 0 16px; border-radius: 999px; background: var(--well); color: var(--muted); font-size: 15px; font-weight: 500; }
  .cchip i { width: 10px; height: 10px; border-radius: 50%; opacity: .45; }
  .cchip[aria-pressed='true'] { background: var(--card); color: var(--ink); font-weight: 600; box-shadow: 0 1px 0 var(--line), inset 0 0 0 1px var(--line); }
  .cchip[aria-pressed='true'] i { opacity: 1; }
  .calbody { min-height: 120px; }
  .calbody .nothing { font-size: 14px; padding: 6px 0 10px; }
  .monthwrap { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 20px; align-items: start; }
  .monthnav { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .monthnav b { font-family: var(--font-head); font-size: 18px; font-weight: 600; }
  .monthnav button { width: var(--tap); height: var(--tap); border-radius: var(--r-ctl); display: grid; place-items: center; background: var(--well); }
  .mgrid7 { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
  .mgrid7 .wd { text-align: center; font-size: 12px; font-weight: 600; color: var(--muted); padding-bottom: 2px; }
  .mday { min-height: 56px; border-radius: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-size: 16px; font-weight: 500; }
  .mday.out { color: var(--muted); opacity: .45; }
  .mday.today .num { color: var(--lamp-icon); font-weight: 700; }
  .mday[aria-selected='true'] { background: var(--glow); color: var(--glow-ink); }
  .mday .dots { display: flex; gap: 3px; height: 6px; }
  .mday .dots i { width: 6px; height: 6px; border-radius: 50%; }

  /* Add-event form */
  .addform { display: flex; flex-direction: column; gap: 14px; }
  .fld { display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 600; color: var(--muted); }
  .fld small { font-weight: 400; }
  .fld input[type='text'], .fld input[type='date'], .fld input[type='time'] {
    min-height: var(--tap); padding: 0 14px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: var(--well);
    color: var(--ink); font: inherit; font-size: 17px; font-weight: 500;
  }
  .fld textarea {
    min-height: 96px; padding: 12px 14px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: var(--well);
    color: var(--ink); font: inherit; font-size: 17px; font-weight: 500; resize: vertical; line-height: 1.4;
  }
  .fld textarea:focus-visible { outline: 2px solid var(--lamp); outline-offset: 1px; }
  /* Settings sheet */
  .setsheet { display: flex; flex-direction: column; gap: 10px; max-width: 720px; }
  .setsheet .sh { margin-top: 14px; }
  .setsheet .small { font-size: 14px; margin: 0; }
  .setgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; align-items: end; }
  .setsheet .fld input[type='number'], .setsheet .fld select, .setrow input[type='text'], .setsheet .fld input.arrurl {
    min-height: 48px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 16px; font-weight: 500; width: 100%; box-sizing: border-box;
  }
  .setsheet .fld input[type='text'] { min-height: 48px; font-size: 16px; }
  .setsheet .chk, .setrow .chk { flex-direction: row; align-items: center; gap: 10px; min-height: 48px; color: var(--ink); font-weight: 500; }
  .setsheet input[type='checkbox'] { width: 22px; height: 22px; accent-color: var(--lamp-icon); }
  .setlist { display: flex; flex-direction: column; gap: 8px; }
  .setrow { display: flex; align-items: center; gap: 10px; }
  .updrow { flex-wrap: wrap; min-height: 56px; }
  .updrow .sbtn, .updrow hold-button { min-height: 56px; }
  .updrow .setmsg { flex: 1 1 auto; margin: 0; }
  .setrow input[type='text'] { flex: 1; min-width: 0; }
  .setrow input[type='color'] { width: 48px; height: 48px; border: 0; border-radius: 12px; padding: 0; background: none; flex: none; }
  .setrow .pname { flex: 1; font-weight: 600; }
  .iconbtn { width: 48px; height: 48px; border-radius: 12px; display: grid; place-items: center; background: var(--well); color: var(--ink); }
  .iconbtn:disabled { opacity: .35; }
  .setsave { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
  .sbtn { min-height: 48px; padding: 0 22px; border-radius: 12px; background: var(--ink); color: var(--bg); font: inherit; font-weight: 600; }
  .setmsg { font-weight: 600; color: var(--glow-ink); background: var(--glow); padding: 10px 14px; border-radius: 12px; margin: 0; }
  .setsheet.ro input, .setsheet.ro select { opacity: .7; }
  .setlink { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: var(--tap); border-radius: var(--r-ctl); background: var(--well); color: var(--muted); font: inherit; font-weight: 600; margin-top: var(--s4); width: 100%; }
  .calfixed { display: flex; align-items: center; gap: 10px; min-height: 40px; margin: 0; color: var(--ink); font-size: 16px; font-weight: 500; }
  .calfixed i { width: 12px; height: 12px; border-radius: 50%; }
  /* Save stays in reach while the form scrolls (the modal body pads 24px below) */
  .formfoot { position: sticky; bottom: -24px; margin-bottom: -24px; padding: 10px 0 24px; background: var(--card); display: flex; flex-direction: column; gap: 10px; }
  .formfoot .save { width: 100%; }
  .editbtn { display: inline-flex; align-items: center; gap: 10px; min-height: var(--tap); padding: 0 20px; margin-top: 14px; border-radius: var(--r-ctl);
    background: var(--well); color: var(--ink); font-weight: 600; font-size: 16px; }
  .editbtn svg { width: 22px; height: 22px; fill: currentColor; }
  .fld input, .fld textarea { user-select: text; -webkit-user-select: text; -webkit-touch-callout: default; }
  .fld input:focus-visible { outline: 2px solid var(--lamp); outline-offset: 1px; }
  .row2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; align-items: end; }
  .fld.chk { flex-direction: row; align-items: center; gap: 12px; min-height: var(--tap); color: var(--ink); font-size: 16px; cursor: pointer; }
  .fld.chk input { width: 24px; height: 24px; accent-color: var(--lamp); }
  .ferr { color: var(--alert); font-weight: 600; }
  .save { min-height: var(--tap); border-radius: var(--r-ctl); background: var(--ink); color: var(--bg); font-weight: 600; font-size: 16px; }
  .save:disabled { opacity: .5; cursor: default; }
  hold-button.del { display: flex; margin-top: 18px; }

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
  details.others summary { min-height: 48px; display: flex; align-items: center; color: var(--muted); font-weight: 600; cursor: pointer; }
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
  .slider input { width: 100%; height: 48px; accent-color: var(--lamp); cursor: pointer; }
  .slider.warmth input { accent-color: #E9A21F; }
  .presets { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .presets .tile { justify-content: center; }
  .swatches { display: flex; gap: 10px; flex-wrap: wrap; }
  .sw { width: 56px; height: 56px; border-radius: 50%; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, .25); }
  .facts.readings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .showall { margin-top: 10px; }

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

  /* Phone */
  @container (max-width: 760px) {
    .lib { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'bar' 'list' 'side'; }
    .lib.az { grid-template-columns: minmax(0, 1fr) 44px; grid-template-areas: 'bar bar' 'list az' 'side side'; }
    .azstrip { height: calc(100dvh - 24px - 76px - env(safe-area-inset-bottom)); }
    .libsort { order: 3; }
    .posters { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .libside { position: static; }
    .srow b { width: 80px; } .srow > span:last-child { width: auto; }
    :host { --tap: 48px; }
    .delbtns { flex-direction: column; }
    .shell { grid-template-columns: minmax(0, 1fr); padding-bottom: calc(76px + env(safe-area-inset-bottom)); }
    nav.rail {
      position: fixed; left: 0; right: 0; bottom: 0; top: auto; height: auto; overflow: visible; z-index: 5; flex-direction: row; justify-content: space-around;
      padding: 6px 8px calc(6px + env(safe-area-inset-bottom)); background: var(--card); border-top: 1px solid var(--line);
    }
    nav.rail .spacer, nav.rail .grade { display: none; }
    nav.rail button { width: auto; flex: 1; min-height: 56px; }
    nav.rail button[aria-current='page'] { background: none; box-shadow: none; }
    main { padding: 20px 16px; gap: 14px; }
    header.top { gap: 12px; min-height: 0; }
    .menu { display: grid; place-items: center; width: 44px; height: 44px; margin: -6px 0 0 -10px; color: var(--muted); }
    .clock { font-size: 52px; }
    .clock small { font-size: 16px; }
    .greet h1 { font-size: 20px; }
    .greet p { font-size: 14px; }
    .topright { width: 100%; justify-content: space-between; gap: 12px; }
    .adultbar { margin: -20px -16px 0; padding: calc(4px + env(safe-area-inset-top)) 6px 4px 14px; gap: 8px; border-radius: 0; }
    .adultbar .sub { display: none; }
    .adultbar b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 15px; }
    .abtn { padding: 0 12px; }
    .abtn.lock { padding: 0 14px; }
    .vr { display: none; }
    .wx svg.i { width: 32px; height: 32px; }
    .wx .t { font-size: 28px; }
    .people { gap: 4px; }
    .person { width: 58px; }
    .av { width: 36px; height: 36px; font-size: 15px; }
    .strip { flex-direction: column; gap: 8px; }
    .chip { flex-wrap: wrap; row-gap: 0; padding: 8px 8px 8px 16px; }
    /* #28: the detail wraps to 2 lines at most inside the chip (the chip grows); the full list is one tap away */
    .chip { flex: 0 0 auto; height: auto; } /* a column strip: basis 0 pinned chips at min-height */
    .chip .d { white-space: normal; flex-basis: 100%; padding-left: 34px; font-size: 14px; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
    .chip hold-button { margin-left: auto; }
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
    .mctl button { width: 44px; height: 44px; }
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
    .hours24 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .drow { grid-template-columns: 86px 24px 1fr auto; }
    .drow .pp { display: none; }
    .facts.readings { grid-template-columns: minmax(0, 1fr); }
    .brow .bar { width: 64px; }
    .seg button { padding: 0 14px; }
    .frow { grid-template-columns: 44px 1fr auto; }
    .frow .rating { grid-column: 2; justify-self: start; grid-row: 2; }
    .addsheet .seg button { padding: 0 10px; font-size: 14px; }
    .who { gap: 6px; }
    .wholbl { margin: 0 2px 0 0; }
    .wbtn { min-width: 48px; min-height: 48px; padding: 0 6px; }
    .wbtn.fam { padding: 0 12px 0 6px; }
    .arrline .arrlbl { flex: 1 1 100%; flex-direction: column; align-items: stretch; gap: 6px; }
    .setsheet .arrline .arrlbl input.arrurl { width: 100%; }
    .arrline .sbtn { min-height: 56px; flex: 1; }
    .tagrow .seg.tagmode { margin-left: 0; }
    nav.rail button { font-size: 12px; }
    .ver { bottom: calc(80px + env(safe-area-inset-bottom)); }
    .monthwrap { grid-template-columns: minmax(0, 1fr); }
    .page-h { flex-wrap: wrap; }
    .calbar { flex-direction: column; align-items: stretch; }
    .cchip { min-height: 40px; padding: 0 12px; font-size: 14px; }
  }
  @container (max-width: 360px) {
    nav.rail button { font-size: 0; gap: 0; }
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
      .person { width: 60px; gap: 4px; }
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
      .ev { min-height: 50px; gap: 16px; }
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
      .monthnav button { height: 44px; }
      .rgrid { grid-auto-rows: 224px; gap: 12px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .room { padding: 12px 14px; }
      .room > .rhead { margin-bottom: 4px; }
      .night .nclock { font-size: min(20vw, 40vh); }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *, .enter { animation: none !important; transition: none !important; }
  }
`;
