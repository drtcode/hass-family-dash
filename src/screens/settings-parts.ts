// Settings → Movies & TV and House chores while a part isn't set up (I-078): Hold to install from the signed release that is
// installed, the line and keys TV & Movies needs, and Hold to restart. parts.ts decides; this renders and makes the calls.
import type { FamilyDashPanel } from '../panel';
import { html, nothing, type TemplateResult } from 'lit';
import { config } from '../config';
import { arrSetup } from '../arr';
import { choresAvailable, socketUp } from '../chores-api';
import {
  KEYS_FIRST, LOST_ADD, NO_CHECK, PART_NAME, addLost, addSaid, keysFirst, missing, notThere, partView, seen,
  type AddResult, type PartName, type PartView, type PartsAnswer, type PartsSeen,
} from '../parts';
import { ADDED_BAD, FILES_SENSOR } from '../updater';
import { cmdBox } from './settings';
import { RESTART_DETAIL, RESTART_TITLE, cutOff, restartHa, updater } from './shared';

/** What the two sections keep while Settings is open; a failed call leaves the last answer on screen. */
export interface PartsUi {
  answer: PartsSeen | null;
  failed: boolean;
  /** An add was started and no `status` has answered since: the last answer may be wrong. */
  stale: boolean;
  /** `manifest/get` found House chores, so Home Assistant has restarted with its files. */
  entry: boolean;
  /** The part whose hold was used, its message, and which of its holds the message answers. */
  used: PartName | null;
  msg: string;
  at: 'add' | 'restart';
  /** The connection came back: ask once it shows as up. */
  again: boolean;
}

export const newPartsUi = (): PartsUi => ({ answer: null, failed: false, stale: false, entry: false, used: null, msg: '', at: 'add', again: false });

const PARTS: PartName[] = ['arr', 'chores'];
const KEYS = 'sonarr_api_key: "paste-the-sonarr-key"\nradarr_api_key: "paste-the-radarr-key"';
/** Four spaces in front, as under `homeassistant:` → `packages:` in the README's layout. */
const LINE = '    family_dash_arr: !include packages/family_dash_arr.yaml';

const loaded = (host: FamilyDashPanel, part: PartName): boolean =>
  (part === 'arr' ? Object.values(arrSetup(host.hass!)).some((s) => s !== 'missing') : choresAvailable(host.hass!));

export function partViewOf(host: FamilyDashPanel, part: PartName): PartView {
  const states = host.hass!.states;
  const ui = host.partsUi;
  return partView(part, {
    loaded: loaded(host, part), mode: host.settingsMode, updateSensor: !!states[config.updateSensor], markerSensor: !!states[FILES_SENSOR],
    files: host.files, answer: ui.answer, failed: ui.failed, cut: cutOff(host), entry: ui.entry,
  });
}

/**
 * Runs `status`, and says whether it answered with a `parts` line. Only for a screen that can add: the house's Settings, the
 * signed updater in place, and a part not loaded.
 */
export async function askParts(host: FamilyDashPanel): Promise<boolean> {
  const states = host.hass!.states;
  if (host.settingsMode !== 'house' || !states[config.updateSensor] || !states[FILES_SENSOR] || PARTS.every((p) => loaded(host, p)) || cutOff(host)) return false;
  host.partsUi = { ...host.partsUi, failed: false };
  let answer: PartsSeen | null = null;
  try { answer = seen(await updater(host, 'status')); } catch { /* no answer: `failed`, asked again on Check again or a reconnect */ }
  if (!answer) { host.partsUi = { ...host.partsUi, failed: true, answer: host.partsUi.stale ? null : host.partsUi.answer }; return false; }
  let entry = false;
  if (answer !== 'older' && answer.chores && !loaded(host, 'chores')) {
    try {
      await host.hass!.callWS({ type: 'manifest/get', integration: 'house_chores' });
      entry = true;
    } catch { /* not_found: no restart since the files came. Anything else (HA5): the steps end with the same Add integration step */ }
  }
  host.partsUi = { ...host.partsUi, answer, stale: false, entry, msg: host.partsUi.msg === LOST_ADD ? '' : host.partsUi.msg };
  return answer !== 'older';
}

/** After a reconnect with Settings open. Waits until `hass` says the socket is up, which can be a moment after `ready`. */
export function askAgain(host: FamilyDashPanel) {
  if (!host.partsUi.again || cutOff(host)) return;
  host.partsUi = { ...host.partsUi, again: false };
  if (host.sheet?.kind === 'settings') void askParts(host);
}

async function add(host: FamilyDashPanel, part: PartName) {
  if (host.updating || cutOff(host)) return;
  host.partsUi = { ...host.partsUi, used: part, msg: '', at: 'add', stale: true };
  host.updating = `Installing ${PART_NAME[part]}…`;
  let res: AddResult;
  try { res = await updater(host, `add-${part}`); } catch (e) { res = { threw: e, up: socketUp(host.hass!) }; }
  host.updating = '';
  host.partsUi = { ...host.partsUi, used: part, msg: addSaid(res), at: 'add' };
  if (!addLost(res)) await askParts(host);
}

/** Restarts only when `status` answers now and says nothing is missing: without the keys, Home Assistant would start in recovery mode. */
async function restart(host: FamilyDashPanel, part: PartName) {
  if (host.updating || cutOff(host)) return;
  host.partsUi = { ...host.partsUi, used: part, msg: '', at: 'restart' };
  host.updating = 'Checking the configuration…';
  const answered = await askParts(host);
  host.updating = '';
  const a = host.partsUi.answer;
  if (!answered || !a || a === 'older') { host.partsUi = { ...host.partsUi, msg: NO_CHECK }; return; }
  if (!a[part]) return; // the files went meanwhile: the section offers Hold to install again
  const what = missing(part, a);
  if (what) { host.partsUi = { ...host.partsUi, msg: notThere(what) }; return; }
  await restartHa(host, 'added');
}

// ---------- what shows ----------

const said = (text: string) => html`<p class="setmsg" role="status">${text}</p>`;
const note = (text: unknown, cls = '') => html`<p class=${`muted small ${cls}`}>${text}</p>`;

function keysStep(host: FamilyDashPanel, a: PartsAnswer) {
  return a.keys ? html`<p>Your keys are in <code>secrets.yaml</code>.</p>`
    : html`<p>In <code>secrets.yaml</code>, add your keys. Each app shows its own under Settings → General → API Key. Only one app? Leave the other line as it is.</p>
      ${cmdBox(host, KEYS, 'part-keys', 'Lines for secrets.yaml')}`;
}

function lineStep(host: FamilyDashPanel, a: PartsAnswer) {
  if (a.line === 'yes') return html`<p><code>configuration.yaml</code> loads it already.</p>`;
  if (a.line === 'other') return html`<p>Load <code>packages/family_dash_arr.yaml</code> the way your other packages load.</p>`;
  return html`<p>In <code>configuration.yaml</code>, add this right under the <code>family_dash_updater</code> line, with the same spaces in front.</p>
    ${cmdBox(host, LINE, 'part-line', 'Line for configuration.yaml')}`;
}

/** One part's section, under its heading. */
export function partSection(host: FamilyDashPanel, part: PartName): TemplateResult {
  const view = partViewOf(host, part);
  const ui = host.partsUi;
  const a = ui.answer as PartsAnswer; // read only in the views an answer leads to
  const mine = ui.used === part;
  const off = cutOff(host) || !!host.updating;
  /** The hold, or what is happening where it was. */
  const slot = (label: string, run: () => unknown) => html`<div class="partrow">${mine && host.updating ? said(host.updating)
    : html`<hold-button label=${label} ?disabled=${off} @confirm=${run}></hold-button>`}</div>`;
  const msg = mine && ui.msg && !host.updating
    ? said(ui.msg !== ADDED_BAD ? ui.msg : `${ADDED_BAD} ${part === 'arr' ? 'Check the line and the keys, then try again.' : 'See its logs.'}`) : nothing;
  // Under its hold. Once Hold to install has made way for the steps, or for Check again after a failed check, its answer goes above.
  const above = view === 'failed' || (view === 'steps' && ui.at === 'add');
  const restartHold = () => slot('Hold to restart', () => restart(host, part));
  const body = view === 'wait' ? note(`${RESTART_TITLE}.`, 'partwait')
    : view === 'asking' ? note('Checking what’s installed…', 'partask')
    : view === 'failed' ? html`${note('Couldn’t check what’s installed.', 'partfail')}
      <div class="partrow"><button class="sbtn partagain" ?disabled=${off} @click=${() => askParts(host)}>Check again</button></div>`
    : view === 'add' ? html`${note(part === 'arr'
      ? 'Shows, movies and downloads from Sonarr and Radarr. After this you add one line and two keys to Home Assistant’s files.'
      : 'A chore list for each room, kept in Home Assistant.', 'partwhat')}
      ${keysFirst(part, a) ? html`<div class="partfirst">${keysStep(host, a)}${mine && ui.msg === KEYS_FIRST ? nothing : html`<p>${KEYS_FIRST}</p>`}</div>` : nothing}
      ${slot('Hold to install', () => add(host, part))}`
    : view === 'entry' ? html`<p class="partentry">In Home Assistant: Settings → Devices &amp; services → Add integration → House chores. Then reload this page.</p>`
    : view !== 'steps' ? nothing
    : part === 'arr' ? html`<ol class="partsteps">
      <li>${keysStep(host, a)}</li>
      <li>${lineStep(host, a)}</li>
      <li>${note(RESTART_DETAIL)}${restartHold()}${above ? nothing : msg}</li></ol>`
    : html`<ol class="partsteps">
      <li><p>Restart Home Assistant.</p>${restartHold()}${above ? nothing : msg}</li>
      <li><p>In Home Assistant: Settings → Devices &amp; services → Add integration → House chores. Then reload this page.</p></li></ol>`;
  return html`<div class="partsec" data-part=${part} data-view=${view}>${above ? msg : nothing}${body}${above || view === 'steps' ? nothing : msg}</div>`;
}

/** House chores has a section of its own, only while there is something to do here. */
export function partsChores(host: FamilyDashPanel): TemplateResult | typeof nothing {
  const view = partViewOf(host, 'chores');
  return view === 'none' || view === 'installer' ? nothing : html`<h3 class="sh">House chores</h3>${partSection(host, 'chores')}`;
}
