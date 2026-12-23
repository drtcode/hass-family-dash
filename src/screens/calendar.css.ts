// The calendar view and the add-event form: CSS rules, in the order they sit in the panel's sheet (the order is the cascade).
import { css } from 'lit';

export const calendarStyles = css`
  /* Calendar view */
  .hdlink { display: flex; align-items: center; gap: 2px; min-height: 32px; position: relative; }
  /* "Today" keeps its height in the card; a finger reaches 12 px above and below it (D18) */
  .hdlink::after { content: ''; position: absolute; inset: -12px 0; }
  .pgr { display: flex; align-items: center; gap: var(--s3); }
  .addbtn { display: flex; align-items: center; gap: 6px; min-height: var(--tap); padding: 0 18px 0 14px; border-radius: var(--r-ctl); background: var(--ink); color: var(--bg); font-weight: 600; }
  .calbar { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; }
  .calchips { display: flex; gap: 8px; flex-wrap: wrap; }
  .cchip { display: flex; align-items: center; justify-content: center; gap: 8px; min-width: var(--tap); min-height: var(--tap); padding: 0 16px; border-radius: 999px; background: var(--well); color: var(--muted); font-size: 15px; font-weight: 500; }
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
`;
