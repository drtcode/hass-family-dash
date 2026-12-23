// The rooms and climate views and their appliance tiles: CSS rules, in the order they sit in the panel's sheet (the order is the cascade).
import { css } from 'lit';

export const roomsStyles = css`
  /* Rooms view */
  .seg { display: flex; gap: 6px; background: var(--well); border-radius: 999px; padding: 5px; align-self: flex-start; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
  .seg button { flex-shrink: 0; min-height: var(--tap); min-width: var(--tap); justify-content: center; padding: 0 18px; border-radius: 999px; font-size: 15px; font-weight: 500; color: var(--muted); white-space: nowrap; display: flex; align-items: center; gap: 8px; }
  .seg button small { font-size: 13px; color: var(--lamp-icon); font-weight: 600; }
  .seg button[aria-selected='true'] { background: var(--card); color: var(--ink); font-weight: 600; box-shadow: 0 1px 0 var(--line); }
  .rgrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s4); grid-auto-rows: 200px; }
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
  .room > .rhead { width: 100%; text-align: left; min-height: 44px; align-items: center; margin-bottom: 8px; position: relative; }
  /* The heading keeps its height; a finger reaches 12 px up, inside the card's padding (D18) */
  .room > .rhead::after { content: ''; position: absolute; inset: -12px 0 0; }
  .rmore { margin-top: auto; align-self: flex-start; display: flex; align-items: center; gap: 2px; min-height: var(--tap); padding: 0 6px 0 2px; color: var(--muted); font-size: 14px; font-weight: 600; }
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
  .modes button { flex: 1 1 auto; min-width: var(--tap); min-height: var(--tap); padding: 0 10px; border-radius: 12px; font-size: 14px; font-weight: 500; color: var(--muted); white-space: nowrap; }
  .modes button[aria-checked='true'] { background: var(--card); color: var(--ink); font-weight: 600; box-shadow: 0 1px 0 var(--line); }
  .modes button:disabled { cursor: default; }
  .stepper { margin-top: auto; display: grid; grid-template-columns: var(--tap) 1fr var(--tap); align-items: center; gap: 6px; background: var(--well); border-radius: var(--r-ctl); }
  .stepper button { height: var(--tap); border-radius: var(--r-ctl); display: grid; place-items: center; transition: transform .15s ease; }
  .stepper button:active { transform: scale(.94); }
  .stepper button:disabled { opacity: .35; cursor: default; }
  .stepper b { text-align: center; font-size: 20px; font-weight: 600; }
  .stepper small { display: block; font-size: 12px; color: var(--muted); font-weight: 500; }
`;

export const appliancesStyles = css`
  /* Appliances */
  .tile.appl.running, .tile.appl.paused { background: var(--glow); color: var(--glow-ink); box-shadow: none; }
  .tile.appl.running svg.i, .tile.appl.paused svg.i { color: var(--lamp-icon); }
  .tile.appl.attention { background: var(--alert-bg); }
  .tile.appl.attention svg.i, .tile.appl.attention small { color: var(--alert); opacity: 1; }
`;
