// Settings → PINs (admins, house settings; I-058): one row per person saying what they are and what to do, then PIN setup for the
// whole tablet and the reset. The phone can't see who has a PIN (HA gives the tablet login's data to that login only), so it makes
// no claim about it. The tablet carries out what is asked here.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import { config } from '../config';
import { offDashboard, pinRows, type PinRow } from '../kids';
import { personKeys } from '../settings';
import { pinAdminWrite } from './kidsafe';
import { saveSettings } from './settings';
import { whoAv } from './media-arr';

/** A message under one person's row. (`setMsgAt` isn't reactive: ask for the redraw.) */
function say(host: FamilyDashPanel, key: string, msg: string) {
  host.setMsg = msg;
  host.setMsgAt = `pins:${key}`;
  host.requestUpdate();
}

/** "Set now": PIN setup for that one person, and what to do at the tablet. `after`: one more thing to say, saved or not. */
async function setNow(host: FamilyDashPanel, r: PinRow, again: boolean, after = '') {
  const ok = await pinAdminWrite(host, 'open', r.key);
  say(host, r.key, ok ? `On the tablet, in the next 10 minutes: tap ${r.onNow ? `${r.name} on Now` : `PIN, then ${r.name},`} and choose a PIN.${again ? ' If they already have a PIN, the tablet asks for it.' : ''}${after}` : `${host.setMsg}${after}`);
}

/** Saves the PIN kids for the house. Says so under the person's row when it can't. */
async function savePinKids(host: FamilyDashPanel, key: string, on: boolean): Promise<boolean> {
  if (!host.setDraft) return false;
  // From the list in force now, not the draft made when the sheet opened: another admin may have changed it since.
  const others = personKeys(config.pinKids).filter((k) => k !== key);
  host.setDraft = { ...host.setDraft, pinKids: on ? [...others, key] : others };
  const ok = await saveSettings(host, ['pinKids']);
  say(host, key, ok ? '' : 'Not saved: Home Assistant refused the change.');
  return ok;
}

/** One tap: the kid is saved, then setup opens for them. A save that fails opens nothing. */
async function giveKidPin(host: FamilyDashPanel, r: PinRow) {
  const lost = r.kind === 'adult' ? ` ${r.name} no longer counts as a grown-up on the tablet.` : '';
  if (await savePinKids(host, r.key, true)) await setNow(host, r, false, lost);
}

async function removeKidPin(host: FamilyDashPanel, r: PinRow) {
  if (!(await savePinKids(host, r.key, false))) return;
  // With no YAML `adults`, someone with a login is on the default list again.
  say(host, r.key, pinRows(host.hass!).find((x) => x.key === r.key)?.kind === 'adult' && r.login
    ? `${r.name} counts as a grown-up again, because they have a Home Assistant login.` : `${r.name}’s kid PIN is off.`);
}

/** `adults` in the why-line is a settings key: shown as code. */
const coded = (s: string) => s.split('`').map((part, i) => (i % 2 ? html`<code>${part}</code>` : part));

const WHAT: Record<PinRow['kind'], string> = { adult: 'Grown-up', yaml: 'Grown-up (YAML)', kid: 'Kid PIN', none: '' };

function row(host: FamilyDashPanel, r: PinRow): TemplateResult {
  const btn = (cls: string, label: string, run: () => void) => html`<button class="sbtn ${cls}" aria-label=${`${label}: ${r.name}`} @click=${run}>${label}</button>`;
  return html`<li class="pinrow" data-person=${r.key}>
      ${whoAv(host, r)}
      <span class="pwho"><b>${r.name}</b><small>${r.kind === 'none' ? coded(r.why) : WHAT[r.kind]}</small></span>
      <span class="pacts">
        ${r.kind === 'none' ? nothing : btn('setnow', 'Set now', () => setNow(host, r, true))}
        ${r.kind === 'kid' ? btn('unkid', 'Remove kid PIN', () => removeKidPin(host, r))
        : r.pick ? btn('mkkid', r.kind === 'adult' ? 'Make this a kid PIN' : 'Give a kid PIN', () => giveKidPin(host, r)) : nothing}
      </span>
      ${host.setMsg && host.setMsgAt === `pins:${r.key}` ? html`<p class="setmsg pinmsg" role="status">${host.setMsg}</p>` : nothing}
    </li>`;
}

export function settingsPins(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const s = host.pinAdmin.setup;
  const left = s && s.forMs > 0 ? Math.ceil((s.at + s.forMs - Date.now()) / 60_000) : 0;
  const rows = pinRows(h);
  const off = offDashboard(h);
  const forWhom = s?.person ? rows.find((r) => r.key === s.person)?.name : '';
  return html`<h3 class="sh">PINs</h3>
      <p class="muted small pinwhere">To see who has a PIN: on the tablet, enter a grown-up’s PIN, then tap PINs.</p>
      <ul class="pinrows">${rows.map((r) => row(host, r))}</ul>
      ${off.length ? html`<details class="pinoff"><summary>Not on the dashboard (${off.length})</summary>
          <p class="muted small">${off.join(', ')}</p>
          <p class="muted small">Not on the People list, so no PIN. Add them to <code>people</code> (README → Settings).</p></details>` : nothing}
      <p class="muted small">The kid-safe tablet only takes new PINs while you allow it. ${left > 0 ? html`<b>Open now${forWhom ? ` for ${forWhom}` : ''}, about ${left} min left.</b>` : 'Closed.'}</p>
      <div class="setrow pinadmin">
        <button class="sbtn" @click=${() => pinAdminWrite(host, 'open')}>Allow PIN setup on the tablet for 10 min</button>
        ${left > 0 ? html`<button class="sbtn" @click=${() => pinAdminWrite(host, 'close')}>Close PIN setup now</button>` : nothing}
      </div>
      <div class="setrow pinreset">
        <hold-button style="--hold-h:56px;--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label="Hold: reset tablet PINs" duration="1500" @confirm=${() => pinAdminWrite(host, 'reset')}></hold-button>
      </div>
      ${host.setMsg && host.setMsgAt === 'pins' ? html`<p class="setmsg" role="status">${host.setMsg}</p>` : nothing}`;
}
