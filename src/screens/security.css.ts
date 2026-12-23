// The security view: CSS rules, in the order they sit in the panel's sheet (the order is the cascade).
import { css } from 'lit';

export const securityStyles = css`
  /* Security view */
  .sgrid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 20px; align-items: start; }
  .sgrid.one { grid-template-columns: minmax(0, 1fr); }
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
  .gbtn { display: inline-flex; align-items: center; gap: 6px; min-height: var(--tap); padding: 0 16px; border: 0; border-radius: 12px;
    background: var(--card); color: var(--ink); font: inherit; font-weight: 600; font-size: 15px; cursor: pointer; }
  .gbtn svg.i { width: 20px; height: 20px; }
  .gbtn:focus-visible, .key:focus-visible, .adult:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; }

`;
