// The settings sheet: open, edit, save and reset the settings, the PIN, update, media and Sonarr/Radarr sections, as functions of the panel.
import type { FamilyDashPanel } from '../panel';
import { pinKids, pinRows, type PinRow } from '../kids';
import { adults } from '../model';
import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { mdiCheck, mdiArrowUp, mdiArrowDown, mdiDotsVertical } from '@mdi/js';
import { config, type DashConfig, type PersonCfg } from '../config';
import { areaLookup, hiddenRows, house, houseEntry, isHidden } from '../discover';
import {
  addable, addedNote, fixColours, fromAfterAdd, fromAfterRemove, goneKeys, goneNote, joinPins, linkedRow, newPeopleUi, nextColor, PEOPLE_MAX, peopleToSave, putBack, removedKids, rowId, rowKey,
} from '../people-list';
import { duration } from '../appliances';
import { customStyle, customText, isCustom, normalizeStyle, STYLE_PRESETS, SURPRISE } from '../art-styles';
import {
  ART_DEFAULTS, ARR_DEFAULTS, KIDS_DEFAULTS, personKeys, type ArrCfg, type QualityTier, TAG_MODES, TAG_MODE_LABEL, type TagMode,
  type KidsCfg, type ArtCfg, type ArtSource, effective, kidsToSave, splitTags, mergeSection, SETTINGS_KEY, type EditMode, type Stored,
} from '../settings';
import {
  TAG_CMD, arrCanAdd, LIMITS, ARR_INSECURE, arrSetup, arrStatus, arrUrl, isDeleteTag, arrOld, arrAddress, arrOldPackage, saveArrAddress,
  type ArrApp,
} from '../arr';
import { choresAvailable } from '../chores-api';
import { installCmd, installLine, type InstallFacts } from '../install-line';
import { copyText } from '../copy';
import { askParts, newPartsUi, partSection, partViewOf, partsChores } from './settings-parts';
import { coded, focusRow, moreId, moreMenu, moreUnder, pinButtons, pinState, pinUnder, settingsPins } from './settings-pins';
import { closePersonSetup } from './kidsafe';
import { loadArrMeta, whoAv } from './media-arr';
import { RESTART_DETAIL, RESTART_TITLE, applyUpdate, availableUpdate, cutOff, icon, kidUser, restartHa } from './shared';

export const SOURCE_NAME: Record<ArtSource, string> = { auto: 'Auto (first that answers)', cma: 'Cleveland Museum of Art', aic: 'Art Institute of Chicago', met: 'The Met' };

export const SOURCE_SAYS: Record<ArtSource, string> = { auto: 'the Cleveland Museum of Art, the Art Institute of Chicago or The Met (the first that answers)', cma: 'the Cleveland Museum of Art', aic: 'the Art Institute of Chicago', met: 'The Met' };

export function openSettings(host: FamilyDashPanel, e: Event) {
  draftSettings(host);
  host.setMsg = '';
  host.artCustom = false;
  host.setFind = '';
  host.pinAsk = '';
  host.copied = null;
  host.partsUi = newPartsUi();
  host.openSheet({ kind: 'settings' }, e);
  void askParts(host);
  if (host.hass!.user?.is_admin) for (const app of ['sonarr', 'radarr'] as ArrApp[]) if (arrSetup(host.hass!)[app] === 'ready' && arrCanAdd(host.hass!, app)) loadArrMeta(host, app);
}

/**
 * The People list in force: the settings', else the people Home Assistant has (every one, hidden ones too). Each row holds the colour
 * on screen, so a move or an old sheet can't change anyone's (I-114).
 */
export function peopleInForce(host: FamilyDashPanel): PersonCfg[] {
  return fixColours(config.people ?? house(host.hass!).peopleAll.map((p) => ({ entity: p.entity, name: p.name, color: p.color }))).map((p) => ({ ...p }));
}

/** What the sheet edits: the settings in force now, for the keys the sheet knows. */
export function draftSettings(host: FamilyDashPanel) {
  const h = host.hass!;
  const H = house(h);
  host.setDraft = {
    night: { ...config.night }, lowBattery: config.lowBattery, fridgeDoorMinutes: config.fridgeDoorMinutes,
    cooktopAlertMinutes: config.cooktopAlertMinutes, grownUpSeconds: config.grownUpSeconds,
    calendars: H.calendarsAll.map((c) => ({ entity: c.entity, color: c.color, label: c.label, chore: c.chore })),
    people: peopleInForce(host),
    names: { ...config.names }, hide: [...config.hide], art: { ...ART_DEFAULTS, ...(config.art ?? {}) },
    kids: { ...KIDS_DEFAULTS, ...config.kids }, arr: structuredClone(config.arr ?? ARR_DEFAULTS), pinKids: personKeys(config.pinKids),
  };
  host.kidsFrom = { ...KIDS_DEFAULTS, ...config.kids };
  host.peopleUi = newPeopleUi(host.setDraft.people);
}

/** The removed rows as they are now linked (I-116). `peopleUi.gone` keeps the rows themselves: Put back finds one by identity. */
const linkedGone = (host: FamilyDashPanel) => host.peopleUi.gone.map((g) => ({ ...g, row: linkedRow(g.row, host.houseLayer.links) }));

/**
 * Save in People, house settings (I-082). The settings may have changed on another admin's screen since the sheet opened, so only the
 * rows Remove took out are removed, and someone added, linked or removed elsewhere stays that way. A removed person's kid PIN is turned
 * off, and `removedKids` keeps them from counting as a grown-up where a tablet's own list still holds them.
 */
export async function savePeople(host: FamilyDashPanel) {
  const d = host.setDraft;
  if (!d) return;
  const ui = host.peopleUi;
  const list = peopleToSave(d.people ?? [], peopleInForce(host), ui.from, host.houseLayer.links);
  const gone = goneKeys(linkedGone(host), list);
  const names = gone.filter((k) => k.startsWith('name:'));
  for (const k of gone) {
    if (!(await closePersonSetup(host, k))) { host.setMsgAt = 'people'; host.requestUpdate(); return; }
  }
  const patch: Stored = { people: list };
  if (gone.length) Object.assign(patch, { pinKids: personKeys(config.pinKids).filter((k) => !gone.includes(k)), hide: config.hide.filter((k) => !names.includes(k)) });
  const was = personKeys(config.removedKids), marked = removedKids(was, personKeys(config.pinKids), gone, list);
  if (marked.join() !== was.join()) patch.removedKids = marked;
  if (!(await saveSettings(host, Object.keys(patch) as Array<keyof Stored>, patch))) return;
  const now = host.setDraft!;
  host.setDraft = { ...now, people: list, pinKids: (now.pinKids ?? []).filter((k) => !gone.includes(k)), hide: (now.hide ?? []).filter((k) => !names.includes(k)) };
  host.peopleUi = { ...host.peopleUi, open: null, gone: [], from: list.map(rowKey) };
}

/**
 * The kid-safe tablet drops its own People list, or its own names and hide list, and follows the house's again (I-084, I-113).
 * Nothing else on it changes.
 */
export async function followHouse(host: FamilyDashPanel, key: 'people' | 'hide') {
  const h = host.hass!;
  const at = key === 'people' ? 'people' : 'names'; // the section's Save, beside which the message shows
  const what = key === 'people' ? 'People list' : host.tabletLayer.names === undefined ? 'hide list' : 'names and hide list';
  host.setMsgAt = at;
  try {
    const got = await h.callWS<{ value?: unknown } | null>({ type: 'frontend/get_user_data', key: SETTINGS_KEY });
    const value = mergeSection(got?.value, key === 'people' ? { people: undefined } : { names: undefined, hide: undefined }, 'tablet');
    await h.callWS({ type: 'frontend/set_user_data', key: SETTINGS_KEY, value });
    host.tabletLayer = value;
    host.applyEffective();
    host.setDraft = { ...host.setDraft!, ...(key === 'people' ? { people: peopleInForce(host) } : { names: { ...config.names }, hide: [...config.hide] }) };
    if (key === 'people') host.peopleUi = newPeopleUi(host.setDraft.people);
    host.setMsg = `This tablet follows the house’s ${what} again.`;
  } catch { host.setMsg = 'Not changed: Home Assistant refused it.'; }
  host.setMsgAt = at;
  host.updateComplete.then(() => host.renderRoot.querySelector<HTMLElement>(`.save-${at}`)?.focus());
}

/**
 * The one Save of Movies & TV with the Folders table (I-071): `arr`, and `kids` only when a kid control changed in this sheet.
 * A refused Save puts the draft's `kids` back as they were, so a later Save can't take another admin's values for this one's.
 */
export async function saveMedia(host: FamilyDashPanel) {
  const d = host.setDraft;
  if (!d) return;
  const from = host.kidsFrom, before: KidsCfg = { ...KIDS_DEFAULTS, ...d.kids };
  const kids = kidsToSave(from, before, { ...KIDS_DEFAULTS, ...config.kids });
  if (kids) host.setDraft = { ...d, kids };
  const ok = await saveSettings(host, kids ? ['arr', 'kids'] : ['arr']); // `arr` first: the message stays beside this Save
  if (!kids || host.kidsFrom !== from) return; // nothing of `kids` was written, or the sheet was opened again meanwhile
  if (ok) host.kidsFrom = kids;
  else host.setDraft = { ...host.setDraft!, kids: kidsToSave(kids, { ...KIDS_DEFAULTS, ...host.setDraft!.kids }, before) ?? before }; // keeps a change made while it was saving
}

/** Saves one section: read the latest, replace the section, write the whole key (set_* replaces it). */
export async function saveSettings(host: FamilyDashPanel, keys: Array<keyof Stored>, over?: Stored): Promise<boolean> {
  const h = host.hass!;
  const mode = host.settingsMode;
  if (!host.setDraft || (mode !== 'house' && mode !== 'tablet')) return false;
  const patch: Stored = {};
  for (const k of keys) (patch as Record<string, unknown>)[k] = over && k in over ? over[k] : host.setDraft[k];
  const sys = mode === 'house';
  if (!sys && patch.art) {
    // The tablet keeps only what differs from the house, so later house changes (say, the picture fit) still reach it.
    const house = { ...ART_DEFAULTS, ...(effective(host.panel?.config as Partial<DashConfig> | undefined, host.houseLayer, {}).art ?? {}) };
    patch.art = { ...Object.fromEntries(Object.entries(patch.art).filter(([k, v]) => house[k as keyof ArtCfg] !== v)), diff: true };
  }
  if (!sys && patch.kids) {
    const house = { ...KIDS_DEFAULTS, ...(effective(host.panel?.config as Partial<DashConfig> | undefined, host.houseLayer, {}).kids ?? {}) };
    patch.kids = Object.fromEntries(Object.entries(patch.kids).filter(([k, v]) => house[k as keyof KidsCfg] !== v));
  }
  host.setMsgAt = keys[0];
  try {
    const got = await h.callWS<{ value?: unknown } | null>({ type: sys ? 'frontend/get_system_data' : 'frontend/get_user_data', key: SETTINGS_KEY });
    const value = mergeSection(got?.value, patch, mode);
    await h.callWS({ type: sys ? 'frontend/set_system_data' : 'frontend/set_user_data', key: SETTINGS_KEY, value });
    if (sys) host.houseLayer = value; else host.tabletLayer = value;
    host.applyEffective();
    host.setMsg = sys ? 'Saved for every screen.' : 'Saved for this tablet login.';
    return true;
  } catch {
    host.setMsg = 'Not saved: Home Assistant refused the change.';
    return false;
  }
}

/** Admins: clear the house layer. Tablet: drop its own layer and follow the house settings. */
export async function resetSettings(host: FamilyDashPanel) {
  const h = host.hass!;
  const sys = host.settingsMode === 'house';
  // The house reset clears the kid PINs too.
  const closed = !sys || await closePersonSetup(host);
  host.setMsgAt = '';
  if (!closed) { host.setMsg = 'Not reset: Home Assistant refused the change.'; return; }
  try {
    await h.callWS({ type: sys ? 'frontend/set_system_data' : 'frontend/set_user_data', key: SETTINGS_KEY, value: null });
    if (sys) host.houseLayer = {}; else host.tabletLayer = {};
    host.applyEffective();
    draftSettings(host);
    host.setMsg = sys ? 'Back to the YAML settings.' : 'This tablet follows the house settings again.';
  } catch { host.setMsg = 'Not reset: Home Assistant refused the change.'; }
}

// ---------- the ⚙ sheet ----------

/** A line that says how something went. */
const said = (text: unknown, cls = '') => html`<p class=${`setmsg ${cls}`} role="status">${text}</p>`;

/** Admins only: which version runs, the newest signed one, and a check right now (the sensor polls every 6 hours). */
export function settingsUpdates(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const sensor = h.states[config.updateSensor];
  if (!sensor) return html`<h3 class="sh">Updates</h3><p class="muted small updhint">You have ${__DASH_VERSION__}. Signed updates aren’t set up (see DEPLOY).</p>`;
  const up = availableUpdate(host);
  const at = Date.parse(sensor.last_updated);
  const checked = host.updCheck === 'done' ? 'checked just now' : Number.isFinite(at) ? `checked ${Date.now() - at < 60_000 ? 'just now' : `${duration(Math.round((Date.now() - at) / 60_000))} ago`}` : '';
  const latest = /^v\d/.test(sensor.state) ? sensor.state : 'not known yet';
  return html`<h3 class="sh">Updates</h3>
      <p class="muted small updinfo">You have <b>${__DASH_VERSION__}</b> · newest signed: <b>${latest}</b>${checked ? html` · ${checked}` : nothing}</p>
      <div class="setrow updrow">
        ${host.updating ? said(host.updating)
        : up ? html`${said(`Update ${up} ready`, 'upready')}<hold-button label="Hold to update" ?disabled=${cutOff(host)} @confirm=${() => applyUpdate(host, up)}></hold-button>`
        : host.updCheck === 'done' ? said('You’re up to date · checked just now')
        : host.updCheck === 'error' ? said('Couldn’t check. Try again') : nothing}
        ${up || host.updating ? nothing : html`<button class="sbtn updcheck" ?disabled=${host.updCheck === 'checking' || cutOff(host)} @click=${() => checkUpdate(host)}>${host.updCheck === 'checking' ? 'Checking…' : 'Check now'}</button>`}
      </div>
      ${up && !host.updating ? html`<p class="muted small updnote">Home Assistant doesn’t restart until you say so.</p>` : nothing}
      ${host.filesMsg ? said(host.filesMsg) : nothing}
      ${restartWaits(host) ? restartRow(host) : installBlock(host)}`;
}

/** The files are installed and wait: the hold stays until Home Assistant has started with them. It replaces the installer line. */
const restartWaits = (host: FamilyDashPanel) => host.files === 'restart' && !host.updating;
function restartRow(host: FamilyDashPanel): TemplateResult {
  return html`<div class="setrow updrow restartrow">${said(html`${RESTART_TITLE}<br><span class="small">${RESTART_DETAIL}</span>`)}
    <hold-button label="Hold to restart" ?disabled=${cutOff(host)} @confirm=${() => restartHa(host)}></hold-button></div>`;
}

/** What install-line.ts looks at. */
function installFacts(host: FamilyDashPanel): InstallFacts {
  const h = host.hass!;
  const setup = arrSetup(h);
  return {
    repo: __DASH_REPO__, pubkey: __DASH_PUBKEY__, commit: __DASH_COMMIT__, version: __DASH_VERSION__, loader: (window as any).__FD_LOADER__,
    arr: setup.sonarr === 'missing' && setup.radarr === 'missing' ? 'absent' : arrOld(h) ? 'old' : 'ok',
    chores: !choresAvailable(h) ? 'absent' : !host.chores ? 'unknown' : host.chores.boot ? 'ok' : 'old',
    updateReady: !!availableUpdate(host), files: host.files,
  };
}

/** A command or lines to type, and a Copy button. `at` names the box, so only the one that was tapped says "Copied.". */
export function cmdBox(host: FamilyDashPanel, cmd: string, at: string, label = 'Installer command'): TemplateResult {
  const copy = async (e: Event) => {
    const btn = e.currentTarget as HTMLElement;
    const box = btn.closest('.cmdwrap')!.querySelector<HTMLElement>('.cmdbox')!;
    const ok = await copyText(cmd, box, btn);
    if (!ok) getSelection()?.selectAllChildren(box);
    host.copied = { at, cmd, msg: ok ? 'Copied.' : 'Press and hold the line to copy it.' };
  };
  const said = host.copied?.at === at && host.copied.cmd === cmd ? host.copied.msg : '';
  return html`<div class="cmdwrap">
      <pre class="cmdbox" tabindex="0" aria-label=${label}>${cmd}</pre>
      <div class="copyrow"><button class="sbtn copybtn" @click=${copy}>Copy</button><span class="copymsg" role="status">${said}</span></div>
    </div>`;
}

/** Admins, under the Updates row (I-021): the one installer line, and why to run it now. */
function installBlock(host: FamilyDashPanel): TemplateResult {
  const line = installLine(installFacts(host));
  return html`<div class="instline">
      <h4 class="sub">Installer line</h4>
      <p class="instwhy" role="status">${line.why}</p>
      ${cmdBox(host, line.cmd, 'updates')}
    </div>`;
}

/** The whole offered address is in the line: the field can cut its end off, and the end says whose host it is. */
const checkAddress = (url: string) => `Check the address: ${url}. Then tap Save. After that, only an admin can change it.`;
const SAVED_TESTING = 'Saved. Testing…';
const AFTER_RESTART = 'Saved. Used after the restart.';

/** Admins: where Sonarr and Radarr live (input_text helpers), and a Test per app. Keys stay in secrets.yaml. */
export function settingsArr(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const setup = arrSetup(h);
  if (setup.sonarr === 'missing' && setup.radarr === 'missing') {
    // I-078: where this screen can add it, the section does; else the installer line.
    if (partViewOf(host, 'arr') !== 'installer') return html`<h3 class="sh">Movies &amp; TV</h3>${partSection(host, 'arr')}`;
    return html`<h3 class="sh">Movies &amp; TV</h3>
        <p class="muted small arrnone">Not set up yet: run the installer once with <b>--arr</b> in the Terminal &amp; SSH add-on (see DEPLOY).</p>
        ${cmdBox(host, installCmd(installFacts(host), '--arr'), 'arr-new')}`;
  }
  const cmd = installCmd(installFacts(host)); // an installed package: the one line updates it
  const waits = restartWaits(host); // the restart brings the new calls: no installer line beside it
  const row = (app: ArrApp) => {
    if (setup[app] === 'missing') return nothing;
    const name = app === 'sonarr' ? 'Sonarr' : 'Radarr';
    const { used, saved, offer } = arrAddress(h, app);
    const draft = host.arrUrlDraft[app] ?? saved ?? offer ?? '';
    // never saved without a tap: someone else may have set the offered address
    const confirm = !arrOldPackage(h, app) && offer !== null && draft === offer;
    const ask = confirm ? checkAddress(offer) : '';
    // the offered address has its own line, which no status replaces; nothing has tested that address, so no earlier ✓ under it
    const held = host.arrTest[app] ?? '';
    const st = ask ? (/✓/.test(held) ? '' : held) : held || (setup[app] === 'ready' ? '' : 'Not set up');
    const tone = /✓/.test(st) ? 'ok' : ['Testing…', SAVED_TESTING, AFTER_RESTART].includes(st) ? '' : 'bad';
    return html`<div class="arrconn">
        <div class="arrline">
          <label class="fld arrlbl"><span>${name} address</span><input type="url" class=${`arrurl ${app}`} inputmode="url" maxlength="255" placeholder=${app === 'sonarr' ? 'http://nas.local:8989' : 'http://nas.local:7878'}
            .value=${draft} @input=${(e: Event) => { host.arrUrlDraft = { ...host.arrUrlDraft, [app]: (e.target as HTMLInputElement).value }; }}></label>
          <button class="sbtn arrsave" ?disabled=${draft === (saved ?? '') || cutOff(host)} @click=${() => saveArrUrl(host, app, draft)}>Save</button>
          <button class="sbtn arrtest" ?disabled=${!used || st === 'Testing…' || cutOff(host)} @click=${() => testArr(host, app)}>Test</button>
        </div>
        ${ask ? html`<span class="arrask" role="status">${ask}</span>` : nothing}
        ${st ? html`<span class=${`arrst ${tone}`} role="status">${st}</span>` : html`<span class="arrst" role="status"></span>`}
        ${h.states[ARR_INSECURE[app]]
        ? html`<label class="fld chk"><input type="checkbox" class=${`arrinsecure ${app}`} .checked=${h.states[ARR_INSECURE[app]].state === 'on'} ?disabled=${cutOff(host)}
              @change=${(e: Event) => setArrInsecure(host, app, (e.target as HTMLInputElement).checked)}><span>Accept self-signed certificate</span></label>`
        : /^https:/i.test(used ?? '') && !waits ? html`<p class="muted small arrold">Self-signed certificate? Run the installer line again to get a switch for it:</p>${cmdBox(host, cmd, `arr-${app}`)}` : nothing}
      </div>`;
  };
  return html`<h3 class="sh">Movies &amp; TV</h3>
      ${row('sonarr')}${row('radarr')}
      <p class="muted small">API keys go in Home Assistant's secrets.yaml (see DEPLOY), never here.</p>
      ${waits ? html`<p class="muted small arrwait">${RESTART_TITLE}.</p>`
        : arrOld(h) ? html`<p class="muted small arrnew">To get the latest TV &amp; Movies features, run the installer line again:</p>${cmdBox(host, cmd, 'arr-old')}` : nothing}`;
}

/** Movies & TV for kids (house or this tablet), then HD / 4K and library folders (admins). */
export function settingsMedia(host: FamilyDashPanel, d: Stored, upd: (p: Stored) => void, ro: boolean, mode: EditMode,
  save: (keys: Array<keyof Stored>, run?: () => unknown) => TemplateResult | typeof nothing): TemplateResult | typeof nothing {
  const h = host.hass!;
  const setup = arrSetup(h);
  const apps = (['sonarr', 'radarr'] as ArrApp[]).filter((a) => setup[a] !== 'missing');
  if (!apps.length) return nothing;
  const kids: KidsCfg = { ...KIDS_DEFAULTS, ...d.kids };
  const arr: ArrCfg = d.arr ?? ARR_DEFAULTS;
  const chk = (e: Event) => (e.target as HTMLInputElement).checked;
  const admin = mode === 'house';
  const addApps = apps.filter((a) => arrCanAdd(h, a));
  const pick = (app: ArrApp, k: 'sd' | 'hd' | 'uhd' | 'root', v: string) => {
    const cur = { ...arr[app] };
    if (k === 'root') { if (v) cur.root = v; else delete cur.root; } else { const n = Number(v); if (n > 0) cur[k] = n; else delete cur[k]; }
    upd({ arr: { ...arr, [app]: cur } });
  };
  const setFolder = (app: ArrApp, person: string, v: string) => {
    if (!person) { pick(app, 'root', v); return; }
    const folders = { ...arr[app].folders };
    if (v) folders[person] = v; else delete folders[person];
    upd({ arr: { ...arr, [app]: { ...arr[app], folders } } });
  };
  const kidIds = new Set(pinKids(h).map((k) => k.id));
  const grown = new Set(adults(h).map((a) => a.id));
  const setLimit = (person: string, v: string) => {
    const limits = { ...arr.limits };
    if (v === '') delete limits[person]; else limits[person] = Number(v);
    upd({ arr: { ...arr, limits } });
  };
  // The kids' three controls sit in Folders when that table shows (I-071), else in their own block: one source for both.
  const folders = admin && addApps.length > 0;
  const limitSelect = (label?: string) => html`<select class="kidlimit" aria-label=${label ?? nothing} ?disabled=${ro} @change=${(e: Event) => upd({ kids: { ...kids, limit: Number((e.target as HTMLSelectElement).value) } })}>
      ${LIMITS.map((l, i) => html`<option value=${i} ?selected=${kids.limit === i}>${l}</option>`)}</select>`;
  const kidChecks = html`<label class="fld chk"><input class="kidfind" type="checkbox" ?disabled=${ro} .checked=${kids.find} @change=${(e: Event) => upd({ kids: { ...kids, find: chk(e) } })}><span>Kids can find missing</span></label>
      <label class="fld chk"><input class="kidunrated" type="checkbox" ?disabled=${ro} .checked=${kids.unrated} @change=${(e: Event) => upd({ kids: { ...kids, unrated: chk(e) } })}><span>Kids can add or preview unrated</span></label>`;
  const kidTexts = (nobody: string) => html`${kidIds.size ? html`<p class="muted small kidnone">${nobody}</p>` : nothing}
      <p class="muted small kidpin">Anything above the limit asks for a grown-up’s PIN. This is the dashboard’s rule; Home Assistant doesn’t enforce it.</p>`;
  /** Folders' second column (I-043): Family holds the house limit, a PIN kid picks their own, everyone else is told which rule covers them. */
  const limitCell = (r: { key: string; name: string }) => {
    if (!r.key) return limitSelect(`${r.name}: add or preview up to`);
    if (kidIds.has(r.key)) {
      const own = arr.limits?.[r.key];
      return html`<select class="arrlimit" data-person=${r.key} aria-label=${`${r.name}: add or preview up to`} ?disabled=${ro} @change=${(e: Event) => setLimit(r.key, (e.target as HTMLSelectElement).value)}>
          <option value="" ?selected=${own === undefined}>Same as the house (${LIMITS[kids.limit]})</option>
          ${LIMITS.map((l, i) => html`<option value=${i} ?selected=${own === i}>${l}</option>`)}</select>`;
    }
    return html`<span class="limtext">${grown.has(r.key) ? 'No limit' : 'House limit'}</span>`;
  };
  const setTag = (app: ArrApp, id: number, v: string, mode?: TagMode) => {
    const tags = { ...arr[app].tags };
    const k = String(id);
    if (v.trim()) tags[k] = { name: v.trim().slice(0, 30), mode: mode ?? tags[k]?.mode ?? 'optional' }; else delete tags[k];
    upd({ arr: { ...arr, [app]: { ...arr[app], tags } } });
  };
  // Its own block, so an older --arr package (no Quality table) still has the switch (P3). One Save for `arr`: the last one on the page.
  const previews = admin && apps.includes('radarr') ? html`<h4 class="sub">Movie previews</h4>
      <label class="fld chk"><input class="arrpreview" type="checkbox" .checked=${arr.preview !== false} @change=${(e: Event) => upd({ arr: { ...arr, preview: chk(e) } })}><span>Movie previews (trailers from YouTube)</span></label>
      <p class="muted small">Adds a Preview button to a movie’s page. The tablet then asks YouTube for the trailer and sends it the trailer’s id and this dashboard’s address. Turn it off to stop that.</p>` : nothing;
  const TIERS: Array<[QualityTier, 'sd' | 'hd' | 'uhd', string]> = [['4k', 'uhd', '4K'], ['hd', 'hd', 'HD'], ['sd', 'sd', 'SD']];
  return html`${h.user?.is_admin ? nothing : html`<h3 class="sh">Movies &amp; TV</h3>`}
      ${folders ? nothing : html`<h4 class="sub">What kids can do</h4>
      <div class="setgrid">
        <label class="fld"><span>Kids can add or preview up to</span>${limitSelect()}</label>
        ${kidChecks}
      </div>
      ${kidTexts('This applies when no kid is signed in.')}
      ${save(['kids'])}`}
      ${folders ? html`<h4 class="sub">Quality</h4>
        <p class="muted small">What SD, HD and 4K mean in each app. ✓ Default: what new shows and movies get. If an app doesn’t offer this tier, it uses the nearest one.</p>
        <div class="tabwrap"><table class="foldtab qualtab">
          <thead><tr><th scope="col">Shown as</th>${addApps.map((app) => html`<th scope="col">${app === 'sonarr' ? 'Sonarr profile (TV)' : 'Radarr profile (movies)'}</th>`)}<th scope="col"><span class="vh">Default</span></th></tr></thead>
          <tbody>${TIERS.map(([tier, k, label]) => {
          const offered = tier === 'hd' || addApps.some((app) => arr[app][k]);
          const isDef = (arr.quality ?? 'hd') === tier;
          return html`<tr>
            <th scope="row">${label}</th>
            ${addApps.map((app) => {
            const profiles = host.arrProfiles[app] ?? [];
            const c = arr[app];
            return html`<td><select class=${`arr${k} ${app}`} aria-label=${`${label}: ${app === 'sonarr' ? 'Sonarr' : 'Radarr'} profile`} @change=${(e: Event) => pick(app, k, (e.target as HTMLSelectElement).value)}>
                <option value="" ?selected=${!c[k]}>${k === 'hd' ? 'The first profile' : 'Not offered'}</option>
                ${profiles.map((p) => html`<option value=${p.id} ?selected=${c[k] === p.id}>${p.name}</option>`)}</select></td>`;
          })}
            <td>${isDef
            ? html`<button class=${`arrdefq q${tier} on`} aria-pressed="true" aria-label=${`${label} is the default`}>${icon(mdiCheck)}Default</button>`
            : html`<button class=${`arrdefq q${tier}`} aria-pressed="false" aria-label=${`Make ${label} the default`} ?disabled=${!offered} @click=${() => upd({ arr: { ...arr, quality: tier } })}>Make default</button>`}</td>
          </tr>`;
        })}</tbody>
        </table></div>
        <h4 class="sub">Folders</h4>
        <p class="muted small">Where each person’s additions go. Someone without a folder uses Family’s. Default: who’s picked when Add opens. A signed-in kid’s Add starts on them.</p>
        <div class="tabwrap"><table class="foldtab">
          <thead><tr><th scope="col">For</th><th scope="col">Add or preview up to</th>${addApps.map((app) => html`<th scope="col">${app === 'sonarr' ? 'Sonarr folder (TV)' : 'Radarr folder (movies)'}</th>`)}<th scope="col"><span class="vh">Default</span></th></tr></thead>
          <tbody>${host.whoList().map((r) => html`<tr>
            <th scope="row"><span class="who1">${whoAv(host, r)}${r.name}</span></th>
            <td>${limitCell(r)}</td>
            ${addApps.map((app) => {
            const roots = host.arrRoots[app] ?? [];
            const c = arr[app];
            const cur = r.key ? c.folders?.[r.key] ?? '' : c.root ?? '';
            return html`<td><select class=${`arrfold ${app}`} data-person=${r.key || 'everyone'} aria-label=${`${r.name}: ${app === 'sonarr' ? 'Sonarr' : 'Radarr'} folder`}
                @change=${(e: Event) => setFolder(app, r.key, (e.target as HTMLSelectElement).value)}>
                <option value="" ?selected=${!cur}>${r.key ? 'Same as Family' : roots[0] ? `The first (${roots[0].path})` : 'The first'}</option>
                ${roots.map((x) => html`<option value=${x.path} ?selected=${cur === x.path}>${x.path}</option>`)}</select></td>`;
          })}
            <td>${(arr.person ?? '') === r.key
            ? html`<button class="arrdefp on" aria-pressed="true" aria-label=${`${r.name} is the default`}>${icon(mdiCheck)}Default</button>`
            : html`<button class="arrdefp" aria-pressed="false" aria-label=${`Make ${r.name} the default`} @click=${() => upd({ arr: { ...arr, person: r.key || undefined } })}>Make default</button>`}</td>
          </tr>`)}</tbody>
        </table></div>
        <div class="setgrid">${kidChecks}</div>
        ${host.whoList().some((r) => r.key && !kidIds.has(r.key) && !grown.has(r.key)) ? html`<p class="muted small limhint">To give a kid their own limit, give them a kid PIN first (Settings → People).</p>` : nothing}
        ${kidTexts('Family’s limit applies when no kid is signed in.')}
        <h4 class="sub">Tags on Add</h4>
        <p class="muted small">Name a tag to use it when adding (say “autostart” → “Auto Download”). Optional: a chip that starts off. Pre-selected: starts on. Always: no chip, always sent. Tags without a name are under Hidden tags.</p>
        ${addApps.map((app) => {
        const tags = host.arrTags[app]?.filter((t) => !isDeleteTag(t)); // Delete's own tag can't be named, pre-selected or always
        const name = app === 'sonarr' ? 'Sonarr' : 'Radarr';
        // Which side a tag is on follows the saved names, so a row moves at Save and never under someone's typing.
        const { shown, hidden } = splitTags(tags, config.arr?.[app]?.tags);
        const tagRow = (t: { id: number; label: string }) => {
          const c = arr[app].tags?.[String(t.id)];
          return html`<div class="tagrow"><label class="fld"><span><code>${t.label}</code></span><input type="text" class=${`arrtag ${app}`} data-tag=${t.id} maxlength="30" placeholder="Hidden"
              .value=${c?.name ?? ''} @change=${(e: Event) => setTag(app, t.id, (e.target as HTMLInputElement).value)}></label>
              <div class=${`seg tagmode ${app}`} data-tag=${t.id} role="group" aria-label=${`${t.label}: on Add`}>${TAG_MODES.map((m) => html`<button class=${`m-${m}`} ?disabled=${!c}
                aria-pressed=${(c?.mode ?? 'optional') === m && c ? 'true' : 'false'} @click=${() => c && setTag(app, t.id, c.name, m)}>${TAG_MODE_LABEL[m]}</button>`)}</div></div>`;
        };
        return html`<div class="tagnames"><b>${name}</b>
            ${!tags ? html`<span class="muted small">${h.services?.rest_command?.[TAG_CMD[app]] ? 'Loading…' : 'Run the installer line again to use tags.'}</span>`
            : !tags.length ? html`<span class="muted small">No tags in ${name}.</span>`
            : html`${repeat(shown, (t) => t.id, tagRow)}
              ${hidden.length ? html`<details class="pinoff tagmore"><summary>Hidden tags (${hidden.length})</summary><div class="setlist">${repeat(hidden, (t) => t.id, tagRow)}</div></details>` : nothing}`}
          </div>`;
      })}
        ${previews}${save(['arr'], () => saveMedia(host))}` : previews === nothing ? nothing : html`${previews}${save(['arr'])}`}`;
}

export async function saveArrUrl(host: FamilyDashPanel, app: ArrApp, raw: string) {
  const u = raw.trim() === '' ? '' : arrUrl(raw);
  const say = (st: string) => { host.arrTest = { ...host.arrTest, [app]: st }; };
  if (u === null) { say('Use http://host:port (or https), with an optional path'); return; }
  const old = arrOldPackage(host.hass!, app); // it calls the old helper until the restart: nothing to test yet
  try {
    await saveArrAddress(host.hass!, app, u);
    host.arrUrlDraft = { ...host.arrUrlDraft, [app]: undefined };
    host.arrLibAt = 0;
    if (old) { say(AFTER_RESTART); return; }
    if (!u) { say('Not set up'); return; }
    say(SAVED_TESTING);
    if (await addressShown(host, app, u)) await testArr(host, app);
    else say('Couldn’t save');
  } catch { say('Couldn’t save'); }
}

/** Waits up to 5 seconds for Home Assistant's state to carry the new address, which the Test call reads. */
async function addressShown(host: FamilyDashPanel, app: ArrApp, url: string): Promise<boolean> {
  for (let i = 0; i < 50; i++) {
    if (arrAddress(host.hass!, app).saved === url) return true;
    await new Promise((done) => window.setTimeout(done, 100));
  }
  return arrAddress(host.hass!, app).saved === url;
}

export async function setArrInsecure(host: FamilyDashPanel, app: ArrApp, on: boolean) {
  try {
    await host.hass!.callService('input_boolean', on ? 'turn_on' : 'turn_off', { entity_id: ARR_INSECURE[app] });
    host.arrLibAt = 0;
    window.setTimeout(() => testArr(host, app), 600); // let the switch reach HA's state first
  } catch { host.arrTest = { ...host.arrTest, [app]: 'Couldn’t save' }; }
}

export async function testArr(host: FamilyDashPanel, app: ArrApp) {
  host.arrTest = { ...host.arrTest, [app]: 'Testing…' };
  const st = await arrStatus(host.hass!, app);
  host.arrTest = { ...host.arrTest, [app]: st };
}

/** Ask Home Assistant to refresh the updater's sensor now; the call returns once it has. */
export async function checkUpdate(host: FamilyDashPanel) {
  host.updCheck = 'checking';
  const ms = (window as any).__DASH_CHECK_MS__ ?? 30_000; // dev harness can shorten it
  let t = 0;
  try {
    await Promise.race([
      host.hass!.callService('homeassistant', 'update_entity', { entity_id: config.updateSensor }),
      new Promise((_, no) => { t = window.setTimeout(() => no(new Error('timeout')), ms); }),
    ]);
    host.updCheck = 'done';
  } catch { host.updCheck = 'error'; } finally { clearTimeout(t); }
}

export function sheetSettings(host: FamilyDashPanel): TemplateResult {
  const h = host.hass!;
  const d = host.setDraft;
  if (!d) return html``;
  const mode = host.settingsMode;
  const ro = mode !== 'house' && mode !== 'tablet';
  const upd = (patch: Stored) => { host.setDraft = { ...d, ...patch }; host.setMsg = ''; };
  const num = (e: Event) => Number((e.target as HTMLInputElement).value);
  const save = (keys: Array<keyof Stored>, run: () => unknown = () => saveSettings(host, keys)) => ro ? nothing
    : html`<div class="setsave">${host.setMsg && host.setMsgAt === keys[0] ? said(host.setMsg) : nothing}<button class=${`sbtn save-${keys[0]}`} ?disabled=${cutOff(host)} @click=${run}>Save</button></div>`;
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const hourSel = (v: number, set: (n: number) => void) => html`<select ?disabled=${ro} @change=${(e: Event) => set(num(e))}>
      ${hours.map((n) => html`<option value=${n} ?selected=${n === v}>${String(n).padStart(2, '0')}:00</option>`)}</select>`;
  const hex = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#888888');
  const night = d.night!, art: ArtCfg = { ...ART_DEFAULTS, ...d.art };

  const note = mode === 'house' ? (host.sysOk ? 'Changes apply to every screen at once.' : '')
    : mode === 'tablet' ? 'Saved for this tablet login. Edit from your phone to apply everywhere.'
    : kidUser(h) ? 'Only a grown-up with a settings PIN can change these here.'
    : !host.sysOk ? 'This Home Assistant can’t store dashboard settings, so the YAML settings apply.'
    : 'Ask an admin to change these.';

  // Calendars the settings hide still show here (muted "Hidden"), so saving this list keeps them and unhiding brings them back.
  const shownCals = new Set(house(h).calendars.map((c) => c.entity));

  // Names and hiding: what is hidden now (the applied list; the checkboxes edit the draft), then search any entity by id or name.
  const q = host.setFind.trim().toLowerCase();
  const found = q.length < 2 ? [] : Object.values(h.states)
    .filter((e) => e.entity_id.includes(q) || String(e.attributes.friendly_name ?? '').toLowerCase().includes(q)).slice(0, 25);
  const hidden = new Set(d.hide ?? []);
  // People are hidden for the whole house (effective()), so their entries come from the house's list, not this login's.
  const isPerson = (key: string) => key.startsWith('person.') || key.startsWith('name:');
  const hiddenNow = hiddenRows(h, [...config.hide.filter((x) => !isPerson(x)), ...(config.hidePeople ?? config.hide).filter(isPerson)], config.names, areaLookup(h));
  const houseOnly = (key: string) => mode !== 'house' && houseEntry(h, key);
  const showsPerson = hiddenNow.some((r) => houseEntry(h, r.key)) || found.some((e) => isPerson(e.entity_id));

  // People: order, colour, and adding someone (who is an adult stays in the YAML).
  const ppl = d.people ?? [];
  const saved = config.people ?? house(h).peopleAll;
  const savedPeople = new Set(saved.map((p) => p.entity));
  const canAdd = mode === 'house' ? addable(h, ppl) : [];
  const personName = (p: { name?: string; entity?: string }) => p.name ?? h.states[p.entity ?? '']?.attributes.friendly_name ?? p.entity;
  const move = (i: number, by: number) => {
    const list = [...ppl];
    const [x] = list.splice(i, 1);
    list.splice(Math.max(0, Math.min(list.length, i + by)), 0, x);
    upd({ people: list });
  };
  // PINs are the admin's, on the house settings only (I-073): a state and buttons per person, and rows for grown-ups not on the list.
  const ui = host.peopleUi;
  const pins = mode === 'house' ? joinPins(ppl, pinRows(h), new Set(saved.map(rowKey)), new Set(goneKeys(linkedGone(host), ppl))) : undefined;
  const state = (r: PinRow | undefined, more = '') => (r ? html`<small class="pstate">${pinState(r)}${more}</small>` : nothing);
  // The kid-safe tablet keeping its own list says so (I-084); only a grown-up with a settings PIN gets the button.
  const ownNames = host.tabletLayer.names !== undefined; // its names replace the house's, like its hide list (I-113)
  const ownList = (key: 'people' | 'hide', text: string, label: string) => (!kidUser(h) || (host.tabletLayer[key] === undefined && !(key === 'hide' && ownNames)) ? nothing
    : html`<div class="ownlist" data-own=${key}><p class="muted small">${text}</p>
        ${mode === 'tablet' ? html`<button class="sbtn ownbtn" ?disabled=${cutOff(host)} @click=${() => followHouse(host, key)}>${label}</button>` : nothing}</div>`);
  const removeRow = (i: number) => () => {
    const list = fixColours(ppl), row = list[i];
    host.setMsg = '';
    host.peopleUi = { ...host.peopleUi, open: null, gone: [...host.peopleUi.gone, { row, at: i }], from: fromAfterRemove(host.peopleUi.from, row) };
    host.setDraft = { ...d, people: list.filter((_, j) => j !== i) };
    focusRow(host, rowId(row), '.putback');
  };
  const restore = (g: (typeof ui.gone)[number]) => {
    host.setMsg = '';
    host.peopleUi = { ...ui, gone: ui.gone.filter((x) => x !== g) };
    host.setDraft = { ...d, people: putBack(ppl, g) };
    focusRow(host, rowId(g.row));
  };
  const add = (entity: string) => {
    const g = ui.gone.find((x) => x.row.entity === entity);
    if (g) restore(g); else upd({ people: [...ppl, { entity, color: nextColor(ppl.map((p) => p.color)) }] });
    host.peopleUi = { ...host.peopleUi, from: fromAfterAdd(host.peopleUi.from, entity, host.houseLayer.links) };
  };

  return html`<div class="setsheet ${ro ? 'ro' : ''}">
      ${note ? html`<p class="pinhint">${note}</p>` : nothing}
      ${host.setMsg && !host.setMsgAt ? said(host.setMsg) : nothing}
      ${h.user?.is_admin ? settingsUpdates(host) : nothing}

      <h3 class="sh">Display</h3>
      <div class="setgrid">
        <label class="fld"><span>Night clock from</span>${hourSel(night.fromHour, (n) => upd({ night: { ...night, fromHour: n } }))}</label>
        <label class="fld"><span>until</span>${hourSel(night.toHour, (n) => upd({ night: { ...night, toHour: n } }))}</label>
        <label class="fld"><span>after idle <small>(min)</small></span><input type="number" min="1" max="120" ?disabled=${ro} .value=${String(night.idleMinutes)} @change=${(e: Event) => upd({ night: { ...night, idleMinutes: num(e) } })}></label>
        <label class="fld"><span>Low battery below <small>(%)</small></span><input type="number" min="5" max="90" ?disabled=${ro} .value=${String(d.lowBattery)} @change=${(e: Event) => upd({ lowBattery: num(e) })}></label>
        ${mode === 'house' || (ro && !kidUser(h)) ? html`<label class="fld"><span>Adult mode lasts <small>(min idle)</small></span><input type="number" min="1" max="30" ?disabled=${ro} .value=${String(Math.round((d.grownUpSeconds ?? 120) / 60))} @change=${(e: Event) => upd({ grownUpSeconds: num(e) * 60 })}></label>` : nothing}
      </div>
      ${save(mode === 'house' ? ['night', 'lowBattery', 'grownUpSeconds'] : ['night', 'lowBattery'])}

      <h3 class="sh">Art mode</h3>
      <p class="muted small">Full-screen public-domain paintings after a while without a touch, outside night hours. Images come from ${SOURCE_SAYS[art.source]}; only the style below is sent.</p>
      <div class="setgrid">
        <label class="fld chk"><input type="checkbox" ?disabled=${ro} .checked=${art.enabled} @change=${(e: Event) => upd({ art: { ...art, enabled: (e.target as HTMLInputElement).checked } })}><span>Art mode on</span></label>
        <label class="fld chk"><input type="checkbox" ?disabled=${ro} .checked=${art.allScreens} @change=${(e: Event) => upd({ art: { ...art, allScreens: (e.target as HTMLInputElement).checked } })}><span>On every screen <small>(not only the tablet)</small></span></label>
        <label class="fld"><span>After idle <small>(min)</small></span><input type="number" min="1" max="240" ?disabled=${ro} .value=${String(art.idleMinutes)} @change=${(e: Event) => upd({ art: { ...art, idleMinutes: num(e) } })}></label>
        <label class="fld"><span>New painting</span><select ?disabled=${ro} @change=${(e: Event) => { const v = (e.target as HTMLSelectElement).value; upd({ art: { ...art, rate: v === 'hourly' || v === 'daily' || v === 'weekly' ? v : Number(v) } }); }}>
          ${([['hourly', 'Every hour'], ['3', 'Every 3 hours'], ['6', 'Every 6 hours'], ['daily', 'Every day'], ['weekly', 'Every week']] as const).map(([v, l]) => html`<option value=${v} ?selected=${String(art.rate) === v}>${l}</option>`)}
        </select></label>
        <label class="fld"><span>Source</span><select ?disabled=${ro} @change=${(e: Event) => upd({ art: { ...art, source: (e.target as HTMLSelectElement).value as ArtSource } })}>
          ${(Object.keys(SOURCE_NAME) as ArtSource[]).map((k) => html`<option value=${k} ?selected=${art.source === k}>${SOURCE_NAME[k]}</option>`)}</select></label>
        ${(() => {
        const style = normalizeStyle(art.style);
        const custom = isCustom(style) || host.artCustom;
        return html`<label class="fld"><span>Style</span><select class="artstyle" ?disabled=${ro} @change=${(e: Event) => {
          const v = (e.target as HTMLSelectElement).value;
          host.artCustom = v === 'custom';
          if (v !== 'custom') upd({ art: { ...art, style: v } });
        }}>
            ${STYLE_PRESETS.map((p) => html`<option value=${p.id} ?selected=${!custom && style === p.id}>${p.label}</option>`)}
            <option value=${SURPRISE} ?selected=${!custom && style === SURPRISE}>Surprise me (changes each time)</option>
            <option value="custom" ?selected=${custom}>Custom…</option></select></label>
          ${custom ? html`<label class="fld"><span>Your own words <small>(sent to the museum)</small></span><input class="artcustom" type="text" maxlength="40" ?disabled=${ro}
            placeholder="e.g. lighthouses" .value=${customText(style)} @change=${(e: Event) => { const t = (e.target as HTMLInputElement).value.trim(); if (t) upd({ art: { ...art, style: normalizeStyle(customStyle(t)) } }); }}></label>` : nothing}`;
      })()}
        <label class="fld"><span>Picture</span><select class="artfit" ?disabled=${ro} @change=${(e: Event) => upd({ art: { ...art, fit: (e.target as HTMLSelectElement).value === 'cover' ? 'cover' : 'contain' } })}>
          <option value="contain" ?selected=${(art.fit ?? 'contain') === 'contain'}>Show the whole picture</option>
          <option value="cover" ?selected=${art.fit === 'cover'}>Fill the screen (may crop)</option></select></label>
        <label class="fld chk"><input type="checkbox" ?disabled=${ro} .checked=${art.clock} @change=${(e: Event) => upd({ art: { ...art, clock: (e.target as HTMLInputElement).checked } })}><span>Small clock in the corner</span></label>
        <label class="fld chk"><input class="artdetails" type="checkbox" ?disabled=${ro} .checked=${art.details} @change=${(e: Event) => upd({ art: { ...art, details: (e.target as HTMLInputElement).checked } })}><span>Show art details <small>(title, artist, museum)</small></span></label>
      </div>
      ${save(['art'])}

      <h3 class="sh">Calendars</h3>
      <div class="setlist">
        ${(d.calendars ?? []).map((c, i) => {
        const set = (patch: Partial<typeof c>) => { const list = [...d.calendars!]; list[i] = { ...c, ...patch }; upd({ calendars: list }); };
        return html`<div class="setrow">
            <input type="color" aria-label=${`Colour of ${c.label ?? c.entity}`} ?disabled=${ro} .value=${hex(c.color)} @change=${(e: Event) => set({ color: (e.target as HTMLInputElement).value })}>
            <input type="text" aria-label=${`Label of ${c.entity}`} maxlength="40" ?disabled=${ro} .value=${c.label ?? ''} placeholder=${c.entity} @change=${(e: Event) => set({ label: (e.target as HTMLInputElement).value || undefined })}>
            <label class="chk"><input type="checkbox" ?disabled=${ro} .checked=${!!c.chore} @change=${(e: Event) => set({ chore: (e.target as HTMLInputElement).checked })}>Chore</label>
            ${shownCals.has(c.entity) ? nothing : html`<span class="calhid">Hidden</span>`}
          </div>`;
      })}
      </div>
      ${save(['calendars'])}

      ${h.user?.is_admin ? settingsArr(host) : nothing}
      ${settingsMedia(host, d, upd, ro, mode, save)}
      ${mode === 'house' ? partsChores(host) : nothing}

      <h3 class="sh">People</h3>
      ${ownList('people', 'This tablet has its own People list. Changes made for the house don’t show here.', 'Use the house’s People list')}
      <div class="setlist">
        ${ppl.map((p, i) => {
        // Not saved yet. A row the sheet opened with and another admin removed since isn't "added": Save leaves it out.
        const added = mode === 'house' && !!p.entity && !savedPeople.has(p.entity) && !ui.from.includes(p.entity);
        const pin = pins?.mine[i];
        const name = personName(p);
        const key = rowKey(p);
        return html`<div class="setrow personrow" data-person=${key} data-row=${rowId(p)}>
          <input type="color" aria-label=${`Colour of ${name}`} ?disabled=${ro} .value=${hex(p.color)} @change=${(e: Event) => { const list = [...ppl]; list[i] = { ...p, color: (e.target as HTMLInputElement).value }; upd({ people: list }); }}>
          <span class="pname"><b>${name}</b>${state(pin)}${added ? html`<small class="addnote">${coded(addedNote(h, p.entity!))}</small>` : nothing}</span>
          ${isHidden(h, p.entity || key) ? html`<span class="calhid">Hidden</span>` : nothing}
          <span class="pbtns">
            ${pin ? pinButtons(host, pin) : nothing}
            ${added ? html`<button class="sbtn premove" aria-label=${`Remove: ${name}`} @click=${() => upd({ people: ppl.filter((_, j) => j !== i) })}>Remove</button>` : nothing}
            <button class="iconbtn" aria-label=${`Move ${name} up`} title=${`Move ${name} up`} ?disabled=${ro || i === 0} @click=${() => move(i, -1)}>${icon(mdiArrowUp)}</button>
            <button class="iconbtn" aria-label=${`Move ${name} down`} title=${`Move ${name} down`} ?disabled=${ro || i === ppl.length - 1} @click=${() => move(i, 1)}>${icon(mdiArrowDown)}</button>
            ${mode === 'house' && !added ? html`<button class="iconbtn pmore" aria-label=${`More: ${name}`} title=${`More: ${name}`} popovertarget=${moreId(rowId(p))}>${icon(mdiDotsVertical)}</button>` : nothing}
            ${added ? html`<span class="pspace"></span>` : nothing}
          </span>
          ${mode === 'house' && !added ? [moreMenu(host, p, ppl, removeRow(i)), moreUnder(host, p, ppl)] : nothing}
          ${pin ? pinUnder(host, pin) : nothing}
        </div>`;
      })}
        ${pins?.extra.map((r) => html`<div class="setrow personrow" data-person=${r.key}>
          ${whoAv(host, r)}
          <span class="pname"><b>${r.name}</b>${state(r, ' · not on this list')}</span>
          <span class="pbtns">${pinButtons(host, r)}<span class="pspace"></span><span class="pspace"></span><span class="pspace"></span></span>
          ${pinUnder(host, r)}
        </div>`)}
      </div>
      ${canAdd.length ? html`<details class="pinoff padd"><summary>Add a person (${canAdd.length})</summary>
          <p class="muted small">Kids need to be on the list to get a PIN.</p>
          <div class="setlist">
            ${canAdd.map((c) => html`<div class="setrow addrow"><span class="pname">${c.name}</span>
              <button class="sbtn paddbtn" aria-label=${`Add: ${c.name}`} ?disabled=${ppl.length >= PEOPLE_MAX} @click=${() => add(c.entity)}>Add</button></div>`)}
          </div></details>` : nothing}
      ${mode === 'tablet' ? html`<p class="muted small paddtab">To add, link, hide or remove someone, an admin does it from their phone.</p>` : nothing}
      <p class="muted small">Who can unlock adult mode, and who is kid-safe, stay in the YAML.</p>
      ${mode === 'house' ? html`<p class="muted small pinsaves">PIN changes, Link and Hide save at once. Order, colours, new and removed people wait for Save.</p>` : nothing}
      ${mode === 'house' ? ui.gone.map((g) => {
    const row = linkedRow(g.row, host.houseLayer.links);
    return html`<div class="setrow goneline" data-row=${rowId(g.row)}>
          <span class="pname">${coded(goneNote(h, row, personName(g.row), ppl.some((p) => rowKey(p) === rowKey(row))))}</span>
          <button class="sbtn putback" aria-label=${`Put back: ${personName(g.row)}`} @click=${() => restore(g)}>Put back</button></div>`;
  }) : nothing}
      ${save(['people'], () => (mode === 'house' ? savePeople(host) : saveSettings(host, ['people'])))}
      ${mode === 'house' ? settingsPins(host) : nothing}

      <h3 class="sh">Names and hiding</h3>
      ${ownNames ? ownList('hide', 'This tablet has its own names and hide list. What the house names or hides doesn’t count here, except hidden people.', 'Use the house’s names and hide list')
    : ownList('hide', 'This tablet has its own hide list. What the house hides doesn’t count here, except people.', 'Use the house’s hide list')}
      <h4 class="sub hidhead">Hidden now (${hiddenNow.length})</h4>
      <div class="setlist hidlist">
        ${hiddenNow.map((r) => html`<div class="setrow hidrow" data-kind=${r.kind}>
            <div class="hidtxt"><span class="hidlbl">${r.label}</span>${r.kind === 'pattern' ? html`<code class="hidsub">${r.sub}</code>` : html`<span class="hidsub">${r.sub}</span>`}</div>
            <label class="chk"><input type="checkbox" aria-label=${`Hide ${r.label}`} ?disabled=${ro || houseOnly(r.key)} .checked=${houseOnly(r.key) || hidden.has(r.key)} @change=${(ev: Event) => { const on = (ev.target as HTMLInputElement).checked; upd({ hide: on ? [...(d.hide ?? []).filter((x) => x !== r.key), r.key] : (d.hide ?? []).filter((x) => x !== r.key) }); }}>Hide</label>
          </div>`)}
        ${hiddenNow.length ? nothing : html`<p class="muted small hidnone">Nothing is hidden.</p>`}
      </div>
      <label class="fld"><span>Find a device or room</span><input type="text" .value=${host.setFind} placeholder="porch, light.kitchen…" @input=${(e: Event) => { host.setFind = (e.target as HTMLInputElement).value; }}></label>
      <div class="setlist">
        ${found.map((e) => {
        const id = e.entity_id;
        return html`<div class="setrow">
            <input type="text" aria-label=${`Name for ${id}`} maxlength="60" ?disabled=${ro} .value=${d.names?.[id] ?? ''} placeholder=${String(e.attributes.friendly_name ?? id)}
              @change=${(ev: Event) => { const v = (ev.target as HTMLInputElement).value.trim(); const names = { ...d.names }; if (v) names[id] = v; else delete names[id]; upd({ names }); }}>
            <label class="chk"><input type="checkbox" ?disabled=${ro || houseOnly(id)} .checked=${houseOnly(id) ? isHidden(h, id) : hidden.has(id)} @change=${(ev: Event) => { const on = (ev.target as HTMLInputElement).checked; upd({ hide: on ? [...(d.hide ?? []), id] : (d.hide ?? []).filter((x) => x !== id) }); }}>Hide</label>
          </div>`;
      })}
        ${q.length >= 2 && !found.length ? html`<p class="muted small">Nothing matches.</p>` : nothing}
      </div>
      ${showsPerson ? html`<p class="muted small hidpeople">${mode === 'house' ? 'Hiding a person removes them everywhere, also from the PIN pad. They can’t unlock the tablet until you show them again.'
        : 'People are hidden for the whole house. An admin does that from their phone.'}</p>` : nothing}
      ${mode === 'tablet' && !ownNames && host.tabletLayer.hide === undefined ? html`<p class="muted small ownfirst">Saving gives this tablet its own names and hide list.</p>` : nothing}
      ${save(['names', 'hide'])}

      <h3 class="sh">Appliances</h3>
      <div class="setgrid">
        <label class="fld"><span>Fridge door alert after <small>(min)</small></span><input type="number" min="1" max="60" ?disabled=${ro} .value=${String(d.fridgeDoorMinutes)} @change=${(e: Event) => upd({ fridgeDoorMinutes: num(e) })}></label>
        <label class="fld"><span>Oven or cooktop alert after <small>(min)</small></span><input type="number" min="10" max="600" ?disabled=${ro} .value=${String(d.cooktopAlertMinutes)} @change=${(e: Event) => upd({ cooktopAlertMinutes: num(e) })}></label>
      </div>
      ${save(['fridgeDoorMinutes', 'cooktopAlertMinutes'])}

      ${mode === 'house' ? html`<h3 class="sh">Reset</h3><p class="muted small resetnote">${coded('Clears everything saved here; the YAML settings apply again. Kid PINs given here end too: a kid with a Home Assistant login then counts as a grown-up, unless `adults` in the YAML settings says who is one.')}</p>
        <hold-button label="Hold to reset" duration="2000" ?disabled=${cutOff(host)} @confirm=${() => resetSettings(host)}></hold-button>`
    : mode === 'tablet' ? html`<div class="setsave"><button class="sbtn" ?disabled=${cutOff(host)} @click=${() => resetSettings(host)}>Use house settings</button></div>` : nothing}
    </div>`;
}
