// House chores: CSS rules for the chore line, the chore-only cards, the rows, All chores, the report, Manage chores, the form, the snooze
// prompt and the toast. Tokens only (D5); type sizes from D10 (13, 16, 18, 28); red only on overdue pills, the Archive hold and a "lo" report cell (D3).
// Included at the end of roomsStyles (rooms.css.ts), so it sits in the panel's sheet after the rules for the Rooms view.
import { css } from 'lit';

export const choresStyles = css`
  /* Rooms: the second bar, and cards that carry a chore line (taller, equal in the row) */
  .ch-bars { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; }
  .ch-bars > .seg { flex: 0 1 auto; min-width: 0; }
  @container (min-width: 761px) {
    .rgrid.ch { grid-auto-rows: 266px; }
  }
  @media (max-height: 700px) {
    @container (min-width: 761px) { .rgrid.ch { grid-auto-rows: 250px; } }
  }
  .rmore.ch { margin-top: 0; }
  .roomsheet .rsum { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); flex-wrap: wrap; }
  .seg button[role='tab'] small.num { font-weight: 600; }

  /* The chore line at the foot of a card */
  .ch-line { margin-top: auto; border-top: 1px solid var(--line); padding-top: 8px; display: flex; align-items: center; gap: 10px; min-height: 56px; flex: none; }
  .ch-tick { width: 56px; height: 56px; border-radius: 50%; border: 2px solid var(--muted); color: var(--muted); display: grid; place-items: center; flex: none; transition: background-color .2s ease, transform .15s ease; }
  .ch-tick svg.i { width: 24px; height: 24px; }
  .ch-tick:hover:not(:disabled) { background: var(--glow); border-color: var(--lamp); color: var(--glow-ink); }
  .ch-tick:active:not(:disabled) { transform: scale(.94); }
  .ch-tick:disabled, .ch-ibtn:disabled, .ch-btn:disabled, .ch-add:disabled { opacity: .45; cursor: default; }
  .ch-in:focus-visible { outline: 2px solid var(--lamp); outline-offset: 2px; } /* buttons: the global rule in styles.ts */
  .ch-open { flex: 1; min-width: 0; min-height: var(--tap); display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 3px; text-align: left; }
  .ch-open b { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; font-size: 16px; }
  .ch-open.none { color: var(--muted); font-size: 13px; font-weight: 500; }
  .ch-sum { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .ch-more { color: var(--muted); font-size: 13px; white-space: nowrap; }
  .ch-sub { font-size: 13px; color: var(--muted); }
  .ch-extra { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 6px; font-size: 13px; }
  .ch-extra b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ch-note { font-size: 13px; margin-top: 6px; }

  /* Badges: the tokens, never the mockup's hexes (red only for overdue) */
  .ch-pill { padding: 2px 10px; border-radius: 999px; font-size: 13px; font-weight: 600; white-space: nowrap; flex: none; }
  .ch-pill.alert { background: var(--alert-bg); color: var(--alert); }
  .ch-pill.today { background: var(--glow); color: var(--glow-ink); }
  .ch-pill.soon { background: var(--well); color: var(--ink); }
  .ch-pill.muted { color: var(--muted); box-shadow: inset 0 0 0 1px var(--line); }

  /* Rows (room sheet, All chores): tick | text | Snooze, Skip, Edit; on a phone the icon buttons drop under the text */
  .ch-row { display: grid; grid-template-columns: 56px minmax(0, 1fr) auto; column-gap: 14px; row-gap: 8px; align-items: center; min-height: 76px; padding: 10px 0; border-top: 1px solid var(--line); transition: opacity .2s ease; }
  .ch-row.ro { grid-template-columns: minmax(0, 1fr); }
  .ch-row.dim { opacity: .6; }
  .ch-row.leaving { opacity: 0; }
  .ch-row .ch-tick { width: 56px; height: 56px; }
  .ch-t { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .ch-t b { font-size: 18px; font-weight: 600; }
  .ch-meta { font-size: 13px; color: var(--muted); margin-top: 2px; }
  .ch-ci { width: 16px; height: 16px; color: var(--muted); vertical-align: -3px; margin-right: 4px; }
  .ch-link { color: var(--lamp-icon); font-weight: 600; font-size: 13px; min-height: 24px; position: relative; }
  /* The room's name in a row: a finger reaches up over the chore's name, which isn't a button, and 10 px or more to each side (D18) */
  .ch-link::after { content: ''; position: absolute; inset: -32px auto 0 50%; width: max(100% + 20px, var(--tap)); transform: translateX(-50%); }
  .ch-acts { display: flex; gap: 8px; }
  .ch-ibtn { width: 56px; height: 56px; border-radius: var(--r-sm); background: var(--well); color: var(--ink); display: grid; place-items: center; transition: transform .15s ease; }
  .ch-ibtn:active:not(:disabled) { transform: scale(.94); }
  .ch-none { padding: 16px 0; }
  .ch-side { display: flex; flex-direction: column; gap: 14px; }
  .ch-bar { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); flex-wrap: wrap; }
  .ch-stale { padding: 10px 14px; border-radius: var(--r-sm); background: var(--well); color: var(--ink); font-size: 16px; font-weight: 600; }

  /* Buttons, fields */
  .ch-btn { min-height: 56px; padding: 0 18px; border-radius: var(--r-ctl); background: var(--well); color: var(--ink); font-size: 16px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
  .ch-btn.sq { width: 56px; padding: 0; }
  .ch-btn[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
  .ch-go { background: var(--lamp); color: var(--ink); }
  .ch-in { min-height: 56px; padding: 0 14px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 16px; font-weight: 500; width: 100%; user-select: text; -webkit-user-select: text; }
  textarea.ch-in { padding: 12px 14px; min-height: 80px; resize: vertical; line-height: 1.4; }
  .ch-in.auto { width: auto; min-width: 200px; }
  .ch-form .fld { font-size: 13px; }
  .ch-form .fld.chk span { font-size: 16px; font-weight: 500; }
  .ch-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; align-items: end; }
  .ch-three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .ch-err { color: var(--ink); background: var(--glow); padding: 10px 14px; border-radius: var(--r-sm); font-weight: 600; }
  .ch-arch { display: flex; }

  /* All chores */
  .ch-filters { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; }
  .ch-sel { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: var(--muted); }
  .ch-sel select { min-height: 56px; padding: 0 12px; border-radius: var(--r-ctl); border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 16px; max-width: 240px; }
  .ch-manage { margin-left: auto; }
  .ch-gh { display: flex; align-items: baseline; gap: 10px; margin-bottom: 4px; justify-content: space-between; }
  .ch-gh > .num { margin-right: auto; }
  .ch-gh > h2 { margin-right: 0; }

  /* Report */
  .ch-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--s3); }
  .ch-tile { padding: 16px 18px; }
  .ch-tl { font-size: 13px; color: var(--muted); font-weight: 500; }
  .ch-tv { font-size: 28px; font-weight: 600; line-height: 1.2; }
  .ch-h { margin-bottom: 8px; }
  .ch-scroll { overflow-x: auto; }
  .ch-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 16px; min-width: 560px; }
  .ch-table.wide { min-width: 820px; }
  .ch-table th, .ch-table td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--line); vertical-align: middle; font-weight: 400; }
  .ch-table thead th { font-size: 13px; color: var(--muted); font-weight: 600; }
  .ch-table tbody th { font-weight: 500; }
  .ch-table tbody tr:last-child > * { border-bottom: 0; }
  .ch-b { display: inline-flex; align-items: center; gap: 6px; }
  .ch-b.hi { color: var(--ink); font-weight: 600; }
  .ch-b.mid { color: var(--lamp-icon); font-weight: 600; }
  .ch-b.lo { color: var(--alert); font-weight: 600; }
  .ch-b.none { color: var(--muted); }
  .ch-bi { width: 18px; height: 18px; }
  .ch-lists { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: var(--s4); align-items: start; }
  .ch-li { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 48px; border-top: 1px solid var(--line); }
  .ch-li:first-of-type { border-top: 0; }
  .ch-showall { margin-top: 10px; }
  .ch-vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ch-cn { display: inline-flex; align-items: center; gap: 6px; }
  .ch-catrow { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
  .ch-catrow input { flex: 1; min-width: 0; }
  .ch-catrow .ch-save { min-width: 80px; } /* Save and + Add the same width, so the columns line up */
  .ch-catrow .ch-pick { display: flex; align-items: center; justify-content: center; gap: 2px; padding: 0 8px; flex: none; }
  .popmenu.ch-icons { width: auto; }
  .ch-icons:popover-open { display: grid; grid-template-columns: repeat(5, 56px); gap: 8px; }
  .ch-icons .ch-btn { display: grid; place-items: center; padding: 0; }
  .ch-icons .ch-btn[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--ink); }

  /* The Add form's tick boxes (several places), Manage chores' fields in the table, export and import */
  .ch-places { border: 1px solid var(--line); border-radius: var(--r-ctl); padding: 4px 12px; margin: 0; min-width: 0; }
  .ch-places > div { max-height: 240px; overflow-y: auto; }
  .ch-places legend { font-size: 13px; font-weight: 600; color: var(--muted); padding: 0 6px; }
  .ch-places .fld.chk.in { padding-left: 28px; }
  .ch-places hr { border: 0; border-top: 1px solid var(--line); margin: 4px 0; }
  .ch-hb { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; justify-content: flex-end; }
  /* Five buttons and the count share a row on the wall tablet */
  .ch-hb .ch-btn, .ch-hb .addbtn { padding-inline: var(--s3); white-space: nowrap; }
  .ch-manage > .ch-gh > p { white-space: nowrap; }
  .popmenu { position: fixed; inset: auto; margin: 0; width: 240px; max-height: calc(100vh - 16px); overflow-y: auto; padding: 12px; border: 0; border-radius: 20px;
    background: var(--card); color: var(--ink); box-shadow: 0 16px 48px rgba(0, 0, 0, .3), inset 0 0 0 1px var(--line); }
  .popmenu::backdrop { background: transparent; }
  .ch-io [role="group"] { display: flex; flex-direction: column; gap: 8px; }
  .ch-io [role="group"] + [role="group"] { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
  .ch-io p { margin: 0; font-size: 13px; font-weight: 600; }
  .ch-file { cursor: pointer; position: relative; }
  .ch-file:focus-within { outline: 2px solid var(--lamp); outline-offset: 2px; }
  .ch-table.wide:has(.ch-ri) { min-width: 0; }
  .ch-table.wide:has(.ch-ri) .ch-cn-h { width: 100%; }
  .ch-table.wide:has(.ch-ri) .ch-cat-h { min-width: 64px; }
  /* Manage chores: narrow cells, so the name has the room and nothing scrolls sideways on the wall tablet (block 49 checks it) */
  .ch-table.wide:has(.ch-ri) th, .ch-table.wide:has(.ch-ri) td { padding: 8px 2px; }
  .ch-ri { width: 100%; min-width: 0; padding: 0 8px; }
  .ch-ri[type='number'] { width: 58px; padding: 0 6px; }
  .ch-ri.ch-di { min-width: 150px; padding: 0 8px; }
  /* A face over its select: the select is invisible but takes the tap, the keys and the label */
  .ch-face { position: relative; display: flex; align-items: center; justify-content: center; gap: var(--s1); min-width: 56px; min-height: 56px; padding: 0 6px;
    border: 1px solid var(--line); border-radius: var(--r-ctl); background: var(--well); }
  .ch-face ha-icon { flex: none; }
  .ch-face .av { width: 32px; height: 32px; font-size: 16px; }
  .ch-ab { font-size: 16px; font-weight: 600; white-space: nowrap; }
  .ch-face > select.ch-ri { position: absolute; inset: -1px; width: calc(100% + 2px); height: calc(100% + 2px); padding: 0; opacity: 0; cursor: pointer; }
  .ch-face:has(select:focus-visible) { outline: 2px solid var(--lamp); outline-offset: 2px; }
  .ch-face:has(select:disabled) { opacity: .45; }
  .ch-face > select.ch-ri:disabled { cursor: default; }
  /* The name grows with its text: the ::after prints the same words in the same cell, and the field takes its height */
  .ch-grow { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 160px; }
  .ch-grow > textarea, .ch-grow::after { grid-area: 1 / 1; }
  .ch-grow textarea.ch-in { min-height: 56px; height: 100%; padding: 16.5px 8px; line-height: 1.3; resize: none; overflow: hidden; overflow-wrap: anywhere; }
  .ch-grow::after { content: attr(data-v) ' '; visibility: hidden; font-size: 16px; font-weight: 500; line-height: 1.3; padding: 16.5px 8px; border: 1px solid transparent; white-space: pre-wrap; overflow-wrap: anywhere; }
  /* Save and Cancel: their own row under the changed one */
  .ch-table tbody tr:has(+ .ch-rowsave) > * { border-bottom: 0; }
  .ch-rowsave td { padding-top: 0; }
  .ch-rowsave div { display: flex; justify-content: flex-end; gap: 8px; }
  .ch-rowerr td { padding-top: 0; }
  .ch-rowerr .ch-err { position: sticky; left: 8px; width: max-content; max-width: 520px; }
  .ch-imp { background: var(--well); border-radius: var(--r-ctl); padding: 12px 16px; margin: 8px 0; display: flex; flex-direction: column; gap: 8px; }
  .ch-imp p { font-weight: 600; }
  .ch-imp ul { padding-left: 20px; font-size: 13px; }

  /* Snooze prompt */
  .ch-snooze { display: flex; flex-direction: column; gap: 16px; }
  .ch-step { display: flex; align-items: center; gap: 12px; }
  .ch-step .ch-in { width: 96px; text-align: center; font-size: 28px; font-weight: 600; }
  .ch-chips { display: flex; gap: 10px; flex-wrap: wrap; }
  .ch-foot { display: flex; justify-content: flex-end; gap: 10px; }

  /* The Done toast: Undo for 8 s */
  .ch-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 40; background: var(--ink); color: var(--bg); border-radius: var(--r-ctl);
    padding: 8px 8px 8px 20px; display: flex; align-items: center; gap: 12px; width: max-content; max-width: calc(100% - 32px); font-size: 16px; }
  .ch-toast > span { overflow-wrap: anywhere; }
  .ch-un, .ch-x { min-height: var(--tap); border-radius: var(--r-sm); background: color-mix(in srgb, currentColor 18%, transparent); color: var(--bg); font-weight: 600; flex: none; }
  .ch-un { padding: 0 16px; }
  .ch-x { width: var(--tap); display: grid; place-items: center; }
  .ch-x svg.i { width: 20px; height: 20px; }

  /* People (v0.36.0): the name on a card, the empty place of a tick, "Who did it?" */
  .ch-sum { max-width: 100%; }
  .ch-pn { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 500; }
  .ch-notick { width: 56px; height: 56px; flex: none; }
  .ch-whodid { display: flex; flex-direction: column; align-items: center; gap: var(--s4); text-align: center; }
  .ch-wholist { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s3); }
  .ch-streaks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s1); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
  .ch-row.ro.ph { grid-template-columns: minmax(0, 1fr) auto; }
  .ch-photof { display: flex; flex-direction: column; gap: var(--s2); }
  .ch-prow { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; }
  .ch-thumb { width: 96px; height: 72px; object-fit: cover; border-radius: var(--r-sm); }
  .ch-picsheet { display: flex; flex-direction: column; align-items: center; gap: var(--s3); }
  .ch-pic { max-width: 100%; max-height: 60vh; object-fit: contain; border-radius: var(--r-ctl); }
  .ch-nopic { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; }

  /* A phone: 48 px taps (--tap), the icon buttons under the text, the table and the filters wrap */
  @container (max-width: 760px) {
    .ch-tick, .ch-row .ch-tick { width: var(--tap); height: var(--tap); }
    .ch-tick svg.i { width: 22px; height: 22px; }
    .ch-line { margin-top: 12px; }
    .ch-notick { width: var(--tap); height: var(--tap); }
    .ch-ibtn { width: var(--tap); height: var(--tap); }
    .ch-btn, .ch-btn.sq, .ch-in, .ch-sel select { min-height: var(--tap); }
    .ch-btn.sq { width: var(--tap); }
    .ch-link::after { top: -24px; }
    .ch-row { grid-template-columns: var(--tap) minmax(0, 1fr); column-gap: 12px; align-items: start; }
    .ch-row.ro, .ch-row.ro.ph { grid-template-columns: minmax(0, 1fr); }
    .ch-row.ro .ch-acts { grid-column: 1; }
    .ch-row .ch-acts { grid-column: 2; justify-self: start; }
    .ch-three { grid-template-columns: minmax(0, 1fr); }
    .ch-two { grid-template-columns: minmax(0, 1fr); }
    .ch-manage { margin-left: 0; }
    .ch-sel select { max-width: 100%; }
    .ch-face { min-width: var(--tap); min-height: var(--tap); }
    .ch-grow textarea.ch-in { min-height: var(--tap); padding-block: 12.5px; }
    .ch-grow::after { padding-block: 12.5px; }
    .ch-rowsave div { position: sticky; left: 8px; width: max-content; }
    .ch-toast { bottom: calc(88px + env(safe-area-inset-bottom)); }
    .ch-toast.in { bottom: calc(16px + env(safe-area-inset-bottom)); }
    /* Manage chores (I-111): the chore's name stays at the left while the table scrolls, and a focused field isn't left under it (D20) */
    .ch-table.wide:has(.ch-ri) thead th:first-child, .ch-table.wide:has(.ch-ri) tbody th { position: sticky; left: 0; z-index: 1; background: var(--card); box-shadow: 1px 0 0 var(--line); }
    .ch-scroll:has(.ch-ri) { scroll-padding-left: 176px; }
    .ch-manage > .ch-gh { flex-wrap: wrap; } /* the count gets its own line, not under Export chores */
  }
  @media (prefers-reduced-motion: reduce) { .ch-row { transition: none; } }
`;
