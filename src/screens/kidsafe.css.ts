// The kid-safe screens: the adult bar and the PIN pad: CSS rules, in the order they sit in the panel's sheet (the order is the cascade).
import { css } from 'lit';

export const adultBarStyles = css`
  /* Adult mode: amber bar across the top (kid-safe is the quiet default) */
  .adultbar { display: flex; align-items: center; gap: 12px; margin-top: -28px; min-height: 52px; padding: 4px 6px 4px 18px; border-radius: 0 0 16px 16px;
    background: var(--lamp); color: #1D1C1A; flex: none; }
  .adultbar svg.i { width: 22px; height: 22px; flex: none; }
  .adultbar b { font-weight: 700; font-size: 16px; white-space: nowrap; }
  .adultbar .sub { flex: 1; font-size: 13px; opacity: .75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .abtn { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 16px; border: 0; border-radius: 12px; font: inherit; font-weight: 600;
    background: rgba(29, 28, 26, .12); color: #1D1C1A; cursor: pointer; flex: none; }
  /* Every button in the bar looks 44 px high; its tap area is 56 px, without a taller bar (it ends 6 px below the bar) */
  .abtn { position: relative; }
  .abtn::after { content: ''; position: absolute; inset: -2px 0 -10px; }
  .abtn.lock { background: #1D1C1A; color: #FBEBC4; padding: 0 20px; }
  .abtn svg.i { width: 20px; height: 20px; }
  .abtn:disabled { opacity: .45; cursor: default; }
  @container (max-width: 760px) {
    .adultbar b .si { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  }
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

`;

export const pinPadStyles = css`
  /* PIN pad */
  .pad { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
  .pad p { margin: 0; }
  .pad .av, .pins .av, .ch-wholist .av { display: inline-grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: #fff; font-weight: 700; flex: none; }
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

`;
