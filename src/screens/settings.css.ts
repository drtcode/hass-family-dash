// The settings sheet and its sticky Save: CSS rules, in the order they sit in the panel's sheet (the order is the cascade).
import { css } from 'lit';

export const settingsStyles = css`
  /* Settings sheet */
  .setsheet { display: flex; flex-direction: column; gap: 10px; max-width: 720px; }
  .setsheet .sh { margin-top: 14px; }
  .setsheet .small { font-size: 14px; margin: 0; }
  .setgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; align-items: end; }
  .setsheet .fld input[type='number'], .setsheet .fld select, .setrow input[type='text'], .setsheet .fld input.arrurl {
    min-height: var(--tap); padding: 0 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--well); color: var(--ink); font: inherit; font-size: 16px; font-weight: 500; width: 100%; box-sizing: border-box;
  }
  .setsheet .fld input[type='text'] { min-height: var(--tap); font-size: 16px; }
  .setsheet .chk, .setrow .chk { flex-direction: row; align-items: center; gap: 10px; min-height: var(--tap); color: var(--ink); font-weight: 500; }
  .setsheet input[type='checkbox'] { width: 22px; height: 22px; accent-color: var(--lamp-icon); }
  .setsheet .foldtab select { min-height: var(--tap); }
  /* Folders: tighter cells, so Radarr's "The first (/data/movies)" reads in full and the table still fits the tablet's sheet */
  .setsheet .foldtab:not(.qualtab) th, .setsheet .foldtab:not(.qualtab) td { padding-right: var(--s1); }
  .setsheet .foldtab select.kidlimit, .setsheet .foldtab select.arrlimit { min-width: 138px; padding: 0 var(--s2); } /* "PG-13 · TV-14" whole */
  .setsheet .foldtab .arrdefp { padding: 0 var(--s2); }
  .setsheet .foldtab select.arrfold { padding: 0 var(--s1) 0 var(--s2); }
  .setsheet .foldtab select.arrfold.radarr { min-width: 190px; }
  /* A long name ("Christopher") or wider text still fits the sheet (I-104) */
  .setsheet .foldtab select.arrfold.sonarr { min-width: 144px; }
  .setsheet .foldtab:not(.qualtab) td:last-child { padding-right: 0; }
  .setsheet .foldtab:not(.qualtab) .who1 { gap: var(--s1); }
  .setlist { display: flex; flex-direction: column; gap: 8px; }
  .setrow { display: flex; align-items: center; gap: 10px; }
  .updrow { flex-wrap: wrap; min-height: 56px; }
  .updrow .sbtn, .updrow hold-button { min-height: 56px; }
  .updrow .setmsg { flex: 1 1 auto; margin: 0; }
  .pinoff summary { min-height: var(--tap); display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600; font-size: 14px; }
  .instline, .cmdwrap { display: flex; flex-direction: column; gap: 8px; }
  .instline .sub { margin: 4px 0 0; }
  .instline .seg button { min-height: var(--tap); }
  .instwhy { margin: 0; font-size: 16px; }
  .copyrow { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s3); }
  .copyrow .sbtn { min-height: var(--tap); }
  /* TV & Movies and House chores, added from here (I-078): text, the hold or what it is doing, and the numbered steps */
  .partsec, .partfirst { display: flex; flex-direction: column; gap: var(--s2); }
  .partsec p { margin: 0; }
  .partsteps { display: flex; flex-direction: column; gap: var(--s4); margin: 0; padding-left: var(--s5); }
  .partsteps li { min-width: 0; } /* stays a list item: a flex one would lose its number */
  .partsec .partsteps li > * + * { margin-top: var(--s2); }
  .partsec code { overflow-wrap: anywhere; }
  .partrow { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s3); }
  .partrow .sbtn, .partrow hold-button, .partrow .setmsg { min-height: var(--tap); }
  .partrow .setmsg { flex: 1 1 auto; display: flex; align-items: center; box-sizing: border-box; }
  .setrow input[type='text'] { flex: 1; min-width: 0; }
  .setrow input[type='color'] { width: var(--tap); height: var(--tap); border: 0; border-radius: 12px; padding: 0; background: none; flex: none; }
  .setrow .pname { flex: 1; font-weight: 600; }
  .addnote { display: block; font-size: 13px; font-weight: 500; color: var(--muted); }
  .personrow { flex-wrap: wrap; }
  .personrow .pname { flex: 1 1 120px; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
  .personrow .pname b { font-weight: 600; } /* the browser's bolder would make it 900 (D10) */
  .pstate { font-size: 13px; font-weight: 500; color: var(--muted); }
  .personrow > .av { flex: none; margin: 0 var(--s2); }
  .personrow .pbtns { display: flex; gap: var(--s2); }
  .personrow .iconbtn, .personrow hold-button { width: var(--tap); height: var(--tap); flex: none; }
  .personrow .pspace { width: var(--tap); flex: none; } /* where up, down or More would be, so this row's buttons line up */
  .personrow .premove, .addrow .paddbtn { min-height: var(--tap); }
  .personrow .pinmsg, .pinchoice { flex: 1 0 100%; margin: 0; }
  .pinchoice { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); }
  .pinchoice p { flex: 1 0 100%; }
  .pinchoice .sbtn { min-height: var(--tap); }
  .morepop:popover-open { display: flex; flex-direction: column; gap: var(--s2); }
  .morepop .sbtn { min-height: var(--tap); background: var(--well); color: var(--ink); }
  .linkline .fld { flex: 1 0 100%; }
  .personrow .linkline hold-button { --hold-h: var(--tap); width: auto; height: auto; } /* a labelled hold, not one of the row's square ones */
  .goneline { flex-wrap: wrap; }
  .goneline .pname { flex: 1 1 200px; min-width: 0; font-size: 14px; overflow-wrap: anywhere; }
  .goneline .sbtn { min-height: var(--tap); }
  .ownlist { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s2); }
  .ownlist p { flex: 1 1 260px; }
  .ownlist .sbtn { min-height: var(--tap); }
  .hidrow { min-height: var(--tap); }
  .hidtxt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .hidlbl { font-weight: 600; overflow-wrap: anywhere; }
  .hidsub { font-size: 13px; font-weight: 500; color: var(--muted); overflow-wrap: anywhere; }
  .calhid { font-size: 13px; font-weight: 500; color: var(--muted); flex: none; }
  .iconbtn { width: var(--tap); height: var(--tap); border-radius: 12px; display: grid; place-items: center; background: var(--well); color: var(--ink); }
  .iconbtn:disabled { opacity: .35; }
  .setsave { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
  .sbtn { min-height: var(--tap); padding: 0 22px; border-radius: 12px; background: var(--ink); color: var(--bg); font: inherit; font-weight: 600; }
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

`;
