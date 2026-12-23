// The Now screen: header, attention strip, agenda, forecast, tiles and appliances: CSS rules, in the order they sit in the panel's sheet (the order is the cascade).
import { css } from 'lit';

export const headerStyles = css`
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
`;

export const stripStyles = css`
  /* Attention strip */
  .strip { display: flex; gap: var(--s3); }
  .chip {
    flex: 1 1 0; display: flex; align-items: center; gap: var(--s3); min-height: 56px; padding: 6px 8px 6px 18px;
    border-radius: var(--r-ctl); background: var(--card); box-shadow: 0 1px 0 var(--line);
  }
  .chip.alert { background: var(--alert-bg); box-shadow: none; flex-grow: 1.5; }
  .chip.alert svg.i { color: var(--alert); }
  /* A hold is --tap high (56 px on the tablet, 48 on a phone); on the tablet it reaches into the chip's own padding, so the strip grows 4 px */
  @container (min-width: 761px) { .chip hold-button { margin-block: -4px; --hold-pad: 12px; } .chip:has(hold-button) { flex-grow: 1.5; } }
  /* The hold keeps its width ("Hold to update" was cut on the wall tablet): its chip is wider there, and the title takes two lines if it must */
  .chip hold-button { flex: none; }
  .chip:has(hold-button) b { white-space: normal; }
  .chip.alert hold-button { --hold-bg: var(--card); } /* a red chip is not --card, so its hold stays card */
  .chip svg.i { color: var(--muted); width: 22px; height: 22px; }
  .chip b { font-weight: 600; white-space: nowrap; }
  /* A long title takes two lines at most, then "…", and stays in its chip (I-107); a red chip still says for how long (D16).
     The Notices sheet shows the whole title, and a .wide chip wraps as before. */
  @container (min-width: 761px) {
    .strip:not(.col) .chip:not(.wide) b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; line-height: 1.25; white-space: normal; overflow: hidden; }
    .strip:not(.col) .chip.alert:not(.wide) .d:not(:empty) { min-width: 88px; }
    .strip.col .chip b { white-space: normal; }
  }
  button.chip { text-align: left; transition: transform .15s ease; }
  /* 52 px on the short tablet: the tap area makes it 56. Not on a phone, where the chip wraps and clips its detail. */
  @container (min-width: 761px) { button.chip { position: relative; } button.chip::after { content: ''; position: absolute; inset: -2px 0; } }
  button.chip:active { transform: scale(.98); }
  svg.chev { width: 20px; height: 20px; color: var(--muted); flex: none; }
  .card.link { cursor: pointer; transition: transform .15s ease; }
  .card.link:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; }
  .chip .d { color: var(--muted); flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* A sentence (an update running, a restart waiting, what it came to): it wraps, and the detail takes its own line */
  .chip.wide { flex-grow: 3; flex-wrap: wrap; row-gap: 0; }
  .chip.wide b { white-space: normal; flex: 1; }
  .strip.col .chip { flex: none; } /* the Notices sheet: as tall as its lines and its hold, not pinned at min-height */
  @container (min-width: 761px) { .chip.wide .d { order: 1; flex-basis: 100%; padding-left: 34px; margin-top: -6px; } }
  .allclear { display: flex; align-items: center; gap: var(--s2); color: var(--muted); min-height: 24px; font-size: 15px; }
  .allclear i { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); opacity: .6; }

`;

export const nowStyles = css`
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
  .card.lights .tile .nm { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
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

`;

export const nowAppliancesStyles = css`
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
  .appsheet .fld select { width: 100%; min-height: var(--tap); border-radius: 12px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font: inherit; padding: 0 12px; }
  .appsheet .facts { margin-top: 12px; }
  .strip.col { flex-direction: column; }
  .chip.smore .d { font-size: 13px; }

`;
