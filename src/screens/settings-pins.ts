// Settings → People, the PIN side (admins, house settings; I-058, I-073): what a person's row says and offers, then PIN setup for the
// whole tablet and the reset. The phone can't see who has a PIN (HA gives the tablet login's data to that login only), so it makes
// no claim about it. The tablet carries out what is asked here.
import type { FamilyDashPanel } from '../panel';
import { closePopMenu, placeMenu } from './shared';
import { html, nothing, type TemplateResult } from 'lit';
import { config } from '../config';
import { mdiKeyOutline, mdiKeyRemove } from '@mdi/js';
import { pinRows, type PinRow } from '../kids';
import { linkDefault, linkNote, linkPerson, linkTargets, movesText, pinAct, rowId, rowKey } from '../people-list';
import { isPersonKey, personKeys, type Stored } from '../settings';
import type { PersonCfg } from '../config';
import { isHidden } from '../discover';
import { choresAvailable, choresStale, movePerson, socketUp } from '../chores-api';
import { newId } from '../pin';
import { closePersonSetup, pinAdminWrite } from './kidsafe';
import { applySnap } from './chores';
import { peopleInForce, saveSettings } from './settings';
import { cutOff, icon } from './shared';

/** A message under one person's row. (`setMsgAt` isn't reactive: ask for the redraw.) */
function say(host: FamilyDashPanel, key: string, msg: string) {
  host.setMsg = msg;
  host.setMsgAt = `pins:${key}`;
  host.requestUpdate();
}

/** "Set PIN": PIN setup for that one person, and what to do at the tablet. `after`: one more thing to say, saved or not. */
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
  if (!(await closePersonSetup(host, r.key))) return say(host, r.key, host.setMsg);
  if (!(await savePinKids(host, r.key, false))) return;
  focusPin(host, r.key); // the hold button is gone
  // With no YAML `adults`, someone with a login is on the default list again.
  say(host, r.key, pinRows(host.hass!).find((x) => x.key === r.key)?.kind === 'adult' && r.login
    ? `${r.name} counts as a grown-up again, because they have a Home Assistant login.` : `${r.name}’s kid PIN is off.`);
}

/** `adults` in a why-line is a settings key: shown as code. */
export const coded = (s: string) => s.split('`').map((part, i) => (i % 2 ? html`<code>${part}</code>` : part));

const WHAT: Record<PinRow['kind'], string> = { adult: 'Grown-up', yaml: 'Grown-up (YAML)', kid: 'Kid PIN', none: '' };

/** The line under a name: what they are, or why they have no PIN. */
export const pinState = (r: PinRow) => (r.kind === 'none' ? coded(r.why) : WHAT[r.kind]);

/** Focus goes back to a row's PIN button, once it is drawn again. */
function focusPin(host: FamilyDashPanel, key: string) {
  host.updateComplete.then(() => host.renderRoot.querySelector<HTMLElement>(`.personrow[data-person="${key}"] .pinbtn`)?.focus());
}

/** On a kid PIN, Remove PIN (a hold), then the PIN button: before the row's up and down, so the PIN buttons line up on every row. */
export function pinButtons(host: FamilyDashPanel, r: PinRow): TemplateResult | typeof nothing {
  const act = pinAct(r);
  if (act === 'none') return nothing;
  const off = cutOff(host);
  const label = act === 'choose' ? `PIN options: ${r.name}` : act === 'give' ? `Give a kid PIN: ${r.name}` : `Set PIN: ${r.name}`;
  const tap = () => {
    host.peopleUi = { ...host.peopleUi, open: null }; // one line is open at a time
    if (act === 'choose') host.pinAsk = host.pinAsk === r.key ? '' : r.key;
    else {
      host.pinAsk = '';
      if (act === 'give') giveKidPin(host, r); else setNow(host, r, true);
    }
  };
  const remove = r.kind === 'kid' ? html`<hold-button class="unkid" style="--hold-h:var(--tap);--hold-bg:var(--alert-bg);--hold-fg:var(--alert);--hold-pad:0" label="Hold" icon=${mdiKeyRemove} duration="1200"
      spoken=${`Remove ${r.name}’s kid PIN`} title=${`Remove ${r.name}’s kid PIN`} ?disabled=${off} @confirm=${() => removeKidPin(host, r)}></hold-button>` : nothing;
  return html`${remove}
    <button class="iconbtn pinbtn" aria-label=${label} title=${label} aria-expanded=${act === 'choose' ? String(host.pinAsk === r.key) : nothing} ?disabled=${off} @click=${tap}>${icon(mdiKeyOutline)}</button>`;
}

/** Under a person's row: what happened, and the two choices for a grown-up who could be a PIN kid. */
export function pinUnder(host: FamilyDashPanel, r: PinRow): TemplateResult {
  const choose = host.pinAsk === r.key && pinAct(r) === 'choose';
  const pickOne = (run: () => void) => () => { host.pinAsk = ''; focusPin(host, r.key); run(); };
  return html`${choose ? html`<div class="pinchoice" role="group" aria-label=${`PIN options: ${r.name}`}>
        <p class="muted small">With a kid PIN, ${r.name} no longer counts as a grown-up on the tablet.</p>
        <button class="sbtn setnow" aria-label=${`Set PIN: ${r.name}`} ?disabled=${cutOff(host)} @click=${pickOne(() => setNow(host, r, true))}>Set PIN</button>
        <button class="sbtn mkkid" aria-label=${`Make kid PIN: ${r.name}`} ?disabled=${cutOff(host)} @click=${pickOne(() => giveKidPin(host, r))}>Make kid PIN</button>
      </div>` : nothing}
    ${host.setMsg && host.setMsgAt === `pins:${r.key}` ? html`<p class="setmsg pinmsg" role="status">${host.setMsg}</p>` : nothing}`;
}

// ---------- the More line: Link, Hide, Remove (I-082, I-083) ----------

/** A message under a row (`rowId`), also for a hidden person, who has no PIN row. */
function sayRow(host: FamilyDashPanel, row: string, msg: string) {
  host.setMsg = msg;
  host.setMsgAt = `row:${row}`;
  host.requestUpdate();
}

/** Focus goes to a row's More button, or (after Remove) to its Put back, once it is drawn again (D20). */
export function focusRow(host: FamilyDashPanel, row: string, button = '.pmore') {
  host.updateComplete.then(() => [...host.renderRoot.querySelectorAll<HTMLElement>('[data-row]')].find((e) => e.dataset.row === row)?.querySelector<HTMLElement>(button)?.focus());
}

/** The More menu opening: any open line or message goes, and the menu is put under its button. */
function openMore(host: FamilyDashPanel, e: Event) {
  if ((e as ToggleEvent).newState !== 'open') return;
  host.pinAsk = '';
  host.setMsg = '';
  host.peopleUi = { ...host.peopleUi, open: null };
  placeMenu(e);
}
/** The id of a row's More menu (its button names it in popovertarget). */
export const moreId = (row: string) => `more-${row}`;

/** Hide or show a name-only person for the whole house, at once. */
async function hidePerson(host: FamilyDashPanel, p: PersonCfg, on: boolean) {
  const key = rowKey(p), row = rowId(p);
  const others = config.hide.filter((k) => k !== key);
  host.peopleUi = { ...host.peopleUi, open: null };
  focusRow(host, row);
  const kid = personKeys(config.pinKids).includes(key);
  const ok = await saveSettings(host, ['hide'], { hide: on ? [...others, key] : others });
  if (!ok) return sayRow(host, row, 'Not saved: Home Assistant refused the change.');
  const d = host.setDraft!;
  const draft = (d.hide ?? []).filter((k) => k !== key);
  host.setDraft = { ...d, hide: on ? [...draft, key] : draft };
  sayRow(host, row, on ? `${p.name} is hidden everywhere.${kid ? ' Their kid PIN is kept.' : ''}` : '');
}

/** Hold to link: close an open PIN setup, move the chores, then the settings in one write (chores first: the row is still there if refused). */
async function linkNow(host: FamilyDashPanel, from: PersonCfg, to: string) {
  const h = host.hass!, key = rowKey(from), row = rowId(from);
  const say = (msg: string) => sayRow(host, row, msg);
  if (host.peopleUi.busy) return;
  const listed = () => peopleInForce(host).some((p) => !p.entity && rowId(p) === row);
  if (!listed()) return say('Not linked: the People list changed. Close Settings and try again.');
  host.peopleUi = { ...host.peopleUi, busy: true };
  try {
    if (isPersonKey(key)) {
      if (!(await closePersonSetup(host, key))) return say(host.setMsg);
      if (choresAvailable(h)) {
        const snap = host.chores;
        if (!snap || choresStale(host.choresAt, Date.now(), !host.choresErr && socketUp(h))) return say('Couldn’t reach the chore list. Try again in a moment.');
        if (snap.chores.some((c) => c.person === key) || key in (snap.streaks ?? {})) {
          try { applySnap(host, (await movePerson(h, key, to)).snapshot); } catch (e) { return say((e as Error).message); }
        }
      }
    }
    const link = { id: newId(), yamlAdult: !!config.adults?.includes(to) };
    const inForce: Stored = { people: peopleInForce(host), pinKids: personKeys(config.pinKids), arr: config.arr, hide: config.hide, links: host.houseLayer.links,
      removedKids: personKeys(config.removedKids) };
    const patch = linkPerson(inForce, from, to, link);
    if (!patch.people) return say('Not linked: the People list changed. Close Settings and try again.');
    const ok = await saveSettings(host, Object.keys(patch) as Array<keyof Stored>, patch);
    if (!ok) return say('Not linked: Home Assistant refused the change. Hold again to finish.');
    // The same move on the draft, so unsaved order and colour changes survive.
    const { links: _, ...draft } = linkPerson(host.setDraft!, from, to, link);
    host.setDraft = { ...host.setDraft!, ...draft };
    const ui = host.peopleUi;
    host.peopleUi = { ...ui, open: null, from: [...new Set(ui.from.map((k) => (k === key ? to : k)))], gone: ui.gone.filter((g) => g.row.entity !== to) };
    focusRow(host, to);
    sayRow(host, to, `Linked.${patch.links?.[patch.links.length - 1].pin ? ' The tablet moves their kid PIN when it is online.' : ''}`);
  } finally { host.peopleUi = { ...host.peopleUi, busy: false }; }
}

/** The Link line: who `p` can be linked to, what moves, what they will be, and the hold. */
function linkLine(host: FamilyDashPanel, p: PersonCfg, list: PersonCfg[]): TemplateResult {
  const h = host.hass!;
  const open = host.peopleUi.open!;
  const targets = linkTargets(h, list.filter((x) => x !== p), p.name ?? '');
  const to = targets.some((t) => t.entity === open.to) ? open.to : '';
  if (!targets.length) return html`<div class="pinchoice linkline"><p class="muted small">Nobody to link to. Add a person in Home Assistant first (Settings → People).</p></div>`;
  return html`<div class="pinchoice linkline" role="group" aria-label=${`Link: ${p.name}`}>
      <label class="fld"><span>Link ${p.name} to</span><select class="linkto" @change=${(e: Event) => { host.setMsg = ''; host.peopleUi = { ...host.peopleUi, open: { ...open, to: (e.target as HTMLSelectElement).value } }; }}>
        <option value="" ?selected=${!to}>Pick a person</option>
        ${targets.map((t) => html`<option value=${t.entity} ?selected=${to === t.entity}>${t.name}${t.listed ? ' (on the list)' : ''}</option>`)}</select></label>
      <p class="muted small linkmoves">${movesText(p, to, choresAvailable(h))}</p>
      ${to ? html`<p class="muted small linkrole">${coded(linkNote(h, p, to))}</p>` : nothing}
      <hold-button class="linkhold" label="Hold to link" duration="1200" ?busy=${!!host.peopleUi.busy} ?disabled=${!to || cutOff(host)} @confirm=${() => linkNow(host, p, host.peopleUi.open!.to)}></hold-button>
    </div>`;
}

/** A row's More menu. `list`: the draft's rows. `remove`: takes this row off the list. */
export function moreMenu(host: FamilyDashPanel, p: PersonCfg, list: PersonCfg[], remove: () => void): TemplateResult {
  const h = host.hass!;
  const row = rowId(p), key = rowKey(p);
  const name = p.name ?? String(h.states[p.entity ?? '']?.attributes.friendly_name ?? p.entity);
  const nameOnly = !p.entity;
  const hidden = nameOnly && isPersonKey(key) && isHidden(h, key);
  // Two rows with one key can't be told apart, so neither is linked.
  const shared = isPersonKey(key) && list.filter((x) => rowKey(x) === key).length > 1;
  // The Link line: focus goes to its select, or back to More when there is nobody to link to (D20).
  const link = () => {
    const targets = linkTargets(h, list.filter((x) => x !== p), p.name ?? '');
    host.peopleUi = { ...host.peopleUi, open: { row, line: 'link', to: linkDefault(targets, p.name ?? '') } };
    focusRow(host, row, targets.length ? '.linkto' : '.pmore');
  };
  return html`<div id=${moreId(row)} class="popmenu morepop moreline" popover role="group" aria-label=${`More: ${name}`} @toggle=${(e: Event) => openMore(host, e)}>
      ${nameOnly && !shared ? html`<button class="sbtn mlink" aria-label=${`Link to Home Assistant: ${name}`} ?disabled=${cutOff(host)} @click=${(e: Event) => { closePopMenu(e); link(); }}>Link to Home Assistant</button>` : nothing}
      ${nameOnly && isPersonKey(key) ? html`<button class="sbtn mhide" aria-label=${`${hidden ? 'Show' : 'Hide'}: ${name}`} ?disabled=${cutOff(host)} @click=${(e: Event) => { closePopMenu(e); hidePerson(host, p, !hidden); }}>${hidden ? 'Show' : 'Hide'}</button>` : nothing}
      <button class="sbtn mremove" aria-label=${`Remove: ${name}`} @click=${(e: Event) => { closePopMenu(e); remove(); }}>Remove</button>
    </div>`;
}

/** Under a person's row: the Link line, and what happened. */
export function moreUnder(host: FamilyDashPanel, p: PersonCfg, list: PersonCfg[]): TemplateResult {
  const row = rowId(p);
  const open = host.peopleUi.open?.row === row ? host.peopleUi.open : null;
  return html`${open?.line === 'link' ? linkLine(host, p, list) : nothing}
    ${host.setMsg && host.setMsgAt === `row:${row}` ? html`<p class="setmsg pinmsg" role="status">${host.setMsg}</p>` : nothing}`;
}

/** The sub-section for the whole tablet: who has a PIN, setup for everyone, and the reset. */
export function settingsPins(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const s = host.pinAdmin.setup;
  const left = s && s.forMs > 0 ? Math.ceil((s.at + s.forMs - Date.now()) / 60_000) : 0;
  const forWhom = s?.person ? pinRows(h).find((r) => r.key === s.person)?.name : '';
  return html`<h4 class="sub">PINs</h4>
      <p class="muted small pinwhere">To see who has a PIN: on the tablet, enter a grown-up’s PIN, then tap PINs.</p>
      <p class="muted small">The kid-safe tablet only takes new PINs while you allow it. ${left > 0 ? html`<b>Open now${forWhom ? ` for ${forWhom}` : ''}, about ${left} min left.</b>` : 'Closed.'}</p>
      <div class="setrow pinadmin">
        <button class="sbtn" ?disabled=${cutOff(host)} @click=${() => pinAdminWrite(host, 'open')}>Allow PIN setup on the tablet for 10 min</button>
        ${left > 0 ? html`<button class="sbtn" ?disabled=${cutOff(host)} @click=${() => pinAdminWrite(host, 'close')}>Close PIN setup now</button>` : nothing}
      </div>
      <div class="setrow pinreset">
        <hold-button style="--hold-h:56px;--hold-bg:var(--alert-bg);--hold-fg:var(--alert)" label="Hold: reset tablet PINs" duration="1500" ?disabled=${cutOff(host)} @confirm=${() => pinAdminWrite(host, 'reset')}></hold-button>
      </div>
      ${host.setMsg && host.setMsgAt === 'pins' ? html`<p class="setmsg" role="status">${host.setMsg}</p>` : nothing}`;
}
