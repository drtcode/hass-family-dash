// The media screen: the library, the show sheet and the Add popover: CSS rules, in the order they sit in the panel's sheet (the order is the cascade).
import { css } from 'lit';

export const mediaStyles = css`
  /* Media: TV and Movies (Sonarr, Radarr) */
  .page-h.mediah { align-items: center; justify-content: flex-start; flex-wrap: wrap; }
  .mediah .cnt { color: var(--muted); font-weight: 500; }
  /* The library bar's two switches, Watching and Missing only: label 16/600 (D10) */
  .libtoggle { min-height: var(--tap); padding: 0 16px; border-radius: 16px; background: var(--well); color: var(--ink); font: inherit; font-weight: 600; font-size: 16px; }
  .libtoggle[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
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
  .tagchips { display: flex; gap: 8px; flex-wrap: wrap; }
  .tagchip { min-height: var(--tap); min-width: var(--tap); justify-content: center; padding: 0 16px; border-radius: 999px; background: var(--well); color: var(--muted); font: inherit; font-size: 15px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; }
  .tagchip[aria-pressed='true'] { background: var(--ink); color: var(--bg); font-weight: 600; }
  .tagchip svg.i { width: 18px; height: 18px; }
  .tabwrap { overflow-x: auto; position: relative; } /* relative: the hidden labels in the cells scroll with the table, not the sheet */
  .foldtab { border-collapse: collapse; width: 100%; }
  .foldtab th, .foldtab td { padding: 6px 8px 6px 0; text-align: left; font-size: 14px; }
  .foldtab thead th { color: var(--muted); font-weight: 600; }
  .foldtab tbody th { font-weight: 600; white-space: nowrap; }
  .foldtab select { min-height: var(--tap); min-width: 160px; width: 100%; border-radius: 12px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 15px; padding: 0 10px; }
  .foldtab td:last-child { width: 1%; }
  .limtext { font-size: 13px; font-weight: 500; color: var(--muted); white-space: nowrap; }
  .who1 { display: inline-flex; align-items: center; gap: 8px; font-size: 16px; }
  .av.wav { width: 28px; height: 28px; font-size: 13px; }
  .av.wav svg.i { width: 18px; height: 18px; }
  .qone { min-height: var(--tap); padding: 0 16px; border-radius: 16px; background: var(--well); display: inline-flex; align-items: center; font-weight: 600; margin-left: auto; }
  .qualtab th[scope='row'] { font-size: 16px; color: var(--ink); }
  .arrdefq, .arrdefp { min-height: var(--tap); padding: 0 12px; border-radius: 12px; background: var(--well); color: var(--ink); font: inherit; font-size: 14px; font-weight: 600; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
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
  .tagrow input { flex: 1; min-height: var(--tap); padding: 0 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 15px; }
  .addsheet { display: flex; flex-direction: column; gap: 12px; }
  .addsearch { display: flex; gap: 8px; }
  .addsearch input { flex: 1; min-width: 0; min-height: var(--tap); padding: 0 14px; border-radius: 12px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 16px; }
  .addsearch .sbtn { display: inline-flex; align-items: center; gap: 6px; }
  .found { display: flex; flex-direction: column; gap: 8px; }
  .frow { display: grid; grid-template-columns: 44px 1fr auto; align-items: center; gap: 12px; padding: 8px; border-radius: 14px; background: var(--card); box-shadow: inset 0 0 0 1px var(--line); }
  .frow .fbar { display: flex; align-items: center; gap: 12px; } /* rating, Preview, Add: one cell on the tablet, row 2 on the phone (styles.ts) */
  .frow .previewbtn { margin-top: 0; padding: 0 var(--s3, 12px); }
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
  .addpop .who { gap: 8px; flex-wrap: nowrap; }
  .addpop .wholbl { margin: 0 2px 0 0; }
  /* 48 px wide, so the bar fits one row; the tap area reaches 4 px into the gap on each side (D18) */
  .addpop .wbtn { min-width: 48px; padding: 0 6px; flex: none; position: relative; }
  .addpop .wbtn::after { content: ''; position: absolute; inset: 0 -4px; }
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
  /* Tablet: the side column is taller than a short list, so its extra height goes to the list's row, not the bar's. The phone has three rows. */
  @container (min-width: 761px) { .lib { grid-template-rows: auto 1fr; } }
  .libbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .libfind { flex: 1 1 220px; min-width: 0; position: relative; display: flex; align-items: center; }
  .libfind > svg.i { position: absolute; left: 14px; width: 22px; height: 22px; color: var(--muted); pointer-events: none; }
  .libq { flex: 1; min-width: 0; min-height: var(--tap); padding: 0 calc(var(--tap) + 4px) 0 46px; border-radius: 16px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 16px; }
  .libq::-webkit-search-cancel-button { display: none; }
  .libx { position: absolute; right: 0; width: var(--tap); height: var(--tap); border-radius: 16px; display: grid; place-items: center; color: var(--muted); background: none; }
  .libx svg.i { width: 22px; height: 22px; }
  /* Find with no match (v0.30): Search for it (ink), then Clear (card with a line edge), stacked. Label 16/600, --tap tall (D10, D18). */
  .libacts { display: flex; flex-direction: column; gap: var(--s2); margin-top: var(--s3); width: min(100%, 320px); }
  .libacts button { min-height: var(--tap); padding: 0 var(--s4); border-radius: 16px; font: inherit; font-weight: 600; font-size: 16px; }
  .libmore { display: block; margin-top: var(--s2); font-size: 16px; font-weight: 400; color: var(--muted); }
  .libsearchfor { background: var(--ink); color: var(--bg); }
  .libclear { background: var(--card); color: var(--ink); box-shadow: inset 0 0 0 1px var(--line); }
  /* Add is off while Sonarr or Radarr isn't answering or the screen is offline (v0.30): the faded look Delete uses. */
  .sbtn:disabled, .arradd:disabled, .popadd:disabled, .libsearchfor:disabled, .qrepl:disabled { opacity: .6; cursor: default; }
  .addoffnote { margin: 0; }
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
  /* The column scrolls by itself (v0.32: a long queue pushes Find all missing and the "marked for delete" button under it). The 4 px of padding keeps focus outlines unclipped. */
  .libside { display: flex; flex-direction: column; gap: 12px; position: sticky; top: 8px; margin: -4px; padding: 4px; max-height: calc(100dvh - 16px); overflow-y: auto; }
  .libside > * { flex: none; }
  .dlq .hd { flex-wrap: wrap; } /* the count names each state, so it can be long */
  .qrow { padding: 10px 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; min-width: 0; }
  .qrow:first-of-type { border-top: 0; }
  .qrow b, .qrow > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .qrow b { font-size: 15px; } .qrow > span { font-size: 13px; }
  .qbar { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
  .qbar .prog { flex: 1; margin: 0; } .qbar small { font-size: 13px; color: var(--muted); white-space: nowrap; }
  /* Replace on a Downloading row (v0.30): an icon button at the right, the row's text in the first column. */
  .qrow.hasrep { display: grid; grid-template-columns: minmax(0, 1fr) var(--tap); column-gap: var(--s2); align-items: center; }
  .qrow.hasrep > * { grid-column: 1; min-width: 0; }
  .qrow.hasrep > .qrepl { grid-column: 2; grid-row: 1 / span 3; }
  .qrepl { width: var(--tap); height: var(--tap); border-radius: 16px; background: var(--well); color: var(--ink); display: grid; place-items: center; }
  .qrepl svg.i { width: 22px; height: 22px; }
  .repmsg { margin-top: 4px; font-size: 13px; font-weight: 500; color: var(--ink); }
  .repdone { margin: 0 0 var(--s2); font-size: 13px; font-weight: 500; }
  .qrow.reprow { gap: var(--s2); padding: var(--s3); margin: 4px 0; border-radius: 16px; background: var(--well); border-top: 0; }
  .reprow p { margin: 0; font-size: 16px; font-weight: 400; white-space: normal; }
  .repbtns { display: flex; gap: var(--s2); flex-wrap: wrap; }
  .repcancel { flex: 1 1 80px; min-height: var(--tap); border-radius: 16px; background: var(--card); color: var(--ink); font: inherit; font-weight: 600; font-size: 16px; }
  .repcancel:disabled { opacity: .6; cursor: default; }
  .repbtns hold-button { flex: 2 1 140px; --hold-radius: 16px; }
  /* Replace on a title's sheet (v0.32): the card's row, with D10 sizes scoped to the sheet's block. */
  .showdl { margin-bottom: var(--s3); }
  .showdl h3 { margin: 0; font-family: var(--font-head); font-size: 18px; font-weight: 600; }
  .showdl .qrow b { font-size: 16px; font-weight: 600; }
  .showdl .qbar small { font-weight: 500; }
  .showsheet .repdone { margin-bottom: var(--s3); }
  .prog i.done { background: var(--muted); }
  .missbox p { margin: 0; font-size: 15px; }
  .findall, .findshow, .markedbtn { margin-top: 10px; width: 100%; min-height: var(--tap); border-radius: 16px; display: flex; align-items: center; justify-content: center; gap: 8px; font: inherit; font-weight: 600; font-size: 16px; background: var(--well); color: var(--ink); }
  .findshow { background: var(--ink); color: var(--bg); font-size: 17px; }
  .markedbtn { margin: 0; }
  /* Marked for delete (v0.32): Add's result row, with D10 sizes scoped to this sheet. */
  .marked { display: flex; flex-direction: column; gap: var(--s3); }
  .marked section { display: flex; flex-direction: column; gap: var(--s2); }
  .marked h3 { margin: var(--s2) 0 0; font-family: var(--font-head); font-size: 18px; font-weight: 600; }
  .markedtop { font-size: 16px; font-weight: 400; }
  .markednote, .marked .backline { font-size: 13px; font-weight: 500; }
  .marked .frow .ftxt b { font-size: 16px; font-weight: 600; }
  .marked .frow .ftxt small { font-size: 13px; font-weight: 500; white-space: normal; }
  .marked .frow .repmsg { color: var(--ink); }
  .marked .undo { min-width: 96px; min-height: var(--tap); font-size: 16px; font-weight: 600; }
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
  .arrst, .arrask { font-size: 14px; color: var(--muted); overflow-wrap: anywhere; }
  .arrst.ok { color: var(--ink); font-weight: 600; }
  .arrst.bad { color: var(--alert); font-weight: 600; }
  .cmdbox { margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--well); font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; word-break: break-all; user-select: all; -webkit-user-select: all; -webkit-touch-callout: default; }
  /* The show sheet (v0.22): a bare dialog; only the seasons scroll. */
  .showsheet { display: flex; flex-direction: column; gap: 14px; flex: 1; min-height: 0; }
  .showsheet .arrstale { margin: 0; } /* the sheet's gap spaces it */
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
  .previewbtn:active { transform: scale(.98); }
  .qualrow { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0; }
  .qualrow .qlbl { font-size: 15px; font-weight: 600; color: var(--muted); }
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
`;

export const mediaTailStyles = css`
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

`;
