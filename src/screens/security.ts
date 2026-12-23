// The security view: cameras, doors and leaks, and the camera sheet, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import { mdiCctv, mdiLock, mdiLockOpenVariant, mdiBatteryOutline } from '@mdi/js';
import { house } from '../discover';
import { deviceBattery, isUnavailable, round } from '../model';
import { since } from '../time';
import { socketUp } from '../chores-api';
import { renderGrownUp } from './kidsafe';
import { icon } from './shared';

/** Live video (WebRTC, HLS), else HA's MJPEG proxy, else a snapshot every 10 s. */
export function sheetCamera(host: FamilyDashPanel, id: string, name: string): TemplateResult {
  const e = host.hass!.states[id];
  const token = e?.attributes.access_token as string | undefined; // read fresh at every open; never logged
  const pic = e?.attributes.entity_picture as string | undefined;
  const video = host.camMode === 'video';
  const mjpeg = host.camMode === 'mjpeg' && host.camLive && !!token;
  const live = video || mjpeg;
  const snap = !live && pic;
  const badge = live ? 'Live' : host.camMode === 'connecting' ? 'Connecting…' : 'Snapshot';
  return html`<div class="camsheet">
      <div class="camview" aria-label=${`${name} camera, ${badge.toLowerCase()}`} role="img">
        ${host.camStream ? html`<div class="vid ${video ? 'on' : ''}">${host.camStream.video}</div>` : nothing}
        ${mjpeg ? html`<img alt="" src=${`/api/camera_proxy_stream/${id}?token=${encodeURIComponent(token!)}`} @error=${() => { host.camLive = false; }}>` : nothing}
        ${snap ? html`<img alt="" src=${`${pic}${pic.includes('?') ? '&' : '?'}t=${host.camTick}`} @error=${(ev: Event) => { (ev.target as HTMLElement).style.visibility = 'hidden'; }}>` : nothing}
        <span class="cbadge ${live ? 'live' : ''}">${badge}</span>
        ${!live && host.camMode === 'mjpeg' ? html`<p class="cnote">Live view unavailable: showing a snapshot every 10 seconds.</p>` : nothing}
      </div>
    </div>`;
}

/** Every leak sensor: Dry, Wet (red) or Offline, with its battery when the device has one. */
export function renderLeaks(host: FamilyDashPanel): TemplateResult | typeof nothing {
  const h = host.hass!;
  const leaks = house(h).leaks;
  if (!leaks.length) return nothing;
  const wet = leaks.filter((l) => h.states[l.entity]?.state === 'on').length;
  return html`<section class="card leaks" aria-labelledby="lk">
      <div class="hd"><h2 id="lk">Leaks</h2><span>${wet ? html`<b class="bad">${wet} wet</b>` : 'All dry'}</span></div>
      <dl class="facts leaks">
        ${leaks.map((l) => {
        const e = h.states[l.entity];
        const off = isUnavailable(e);
        const b = deviceBattery(h, l.entity);
        return html`<div><dt>${l.name}</dt><dd class=${off ? 'off' : e!.state === 'on' ? 'bad' : ''}>${off ? 'Offline' : e!.state === 'on' ? 'Wet' : 'Dry'}${b != null ? html` <small class="num bat" aria-label=${`battery ${b}%`}>${icon(mdiBatteryOutline)}${b}%</small>` : nothing}</dd></div>`;
      })}
      </dl>
    </section>`;
}

export function renderSecurity(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const tz = h.config.time_zone;
  const H = house(h);
  const fd = H.door;
  const lock = fd ? h.states[fd.lock] : undefined;
  const contact = fd?.contact ? h.states[fd.contact] : undefined;
  const locked = lock?.state === 'locked';
  const battery = fd?.battery ? h.states[fd.battery] : undefined;
  // With no door and no leak sensor the left column goes, so the cameras don't sit beside an empty one.
  const side = !!fd || H.leaks.length > 0;
  return html`<div class="page-h"><h1>Security</h1>${renderGrownUp(host)}</div>
      <div class=${side ? 'sgrid' : 'sgrid one'}>
        ${side ? html`<div class="col">
          ${fd ? html`<section class="card door" aria-labelledby="fd">
            <div class="big">${icon(locked ? mdiLock : mdiLockOpenVariant)}
              <div><b id="fd">${isUnavailable(lock) ? `${fd.name} lock offline` : `${fd.name} ${locked ? 'locked' : lock!.state === 'jammed' ? 'jammed' : 'unlocked'}`}</b>
              <span class="muted">${lock ? since(lock.last_changed, host.now, tz) : ''}</span></div>
            </div>
            ${isUnavailable(lock) ? nothing : locked
            ? (host.kidSafe ? html`<p class="muted">Unlocking needs a grown-up.</p>`
              : html`<hold-button style="--hold-h:56px;--hold-bg:var(--well)" label="Hold to unlock" ?disabled=${!socketUp(host.hass!)} @confirm=${() => host.call('lock', 'unlock', fd.lock)}></hold-button>`)
            : html`<hold-button style="--hold-h:56px;--hold-bg:var(--ink);--hold-fg:var(--bg)" label="Hold to lock" ?disabled=${!socketUp(host.hass!)} @confirm=${() => host.call('lock', 'lock', fd.lock)}></hold-button>`}
            <dl class="facts">
              <div><dt>Door</dt><dd class=${contact?.state === 'on' ? 'bad' : ''}>${contact ? (contact.state === 'on' ? 'Open' : 'Closed') : '–'}</dd></div>
              <div><dt>Lock battery</dt><dd class="num">${battery ? `${round(Number(battery.state))}%` : '–'}</dd></div>
            </dl>
          </section>` : nothing}
          ${renderLeaks(host)}
        </div>` : nothing}
        <section class="card" aria-labelledby="cm">
          <div class="hd"><h2 id="cm">Cameras</h2><span>${icon(mdiCctv, 'i')}</span></div>
          <div class="cams">
            ${H.cameras.map((c) => {
            const e = h.states[c.entity];
            const motion = !!c.motion && h.states[c.motion]?.state === 'on';
            const pic = e?.attributes.entity_picture as string | undefined;
            return html`<button class="cam" aria-label=${`${c.name} camera: open live view`} ?disabled=${isUnavailable(e)}
                @click=${(ev: Event) => host.openSheet({ kind: 'camera', id: c.entity, name: c.name }, ev)}>
                ${pic && !isUnavailable(e) ? html`<img alt="" src=${`${pic}${pic.includes('?') ? '&' : '?'}t=${host.camTick}`} loading="lazy" @error=${(ev: Event) => { (ev.target as HTMLElement).style.display = 'none'; }}>` : nothing}
                <span class="lbl">${c.name}</span>${motion ? html`<span class="mo">Motion</span>` : nothing}
              </button>`;
          })}
          </div>
        </section>
      </div>`;
}
