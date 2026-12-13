// Appliances (washers, dryers, dishwashers, fridges, ovens…), whatever the brand.
// Pure: finds appliance devices in HA's registries, assigns their entities to
// roles (status, time left, door…), and turns those into one view model, so a
// Samsung and a Bosch dishwasher look and behave the same on the dashboard.
// Integrations name things differently; the tables below hold every difference.

import { config } from './config.ts';
import type { Hass, HassEntity } from './types.ts';

export type Kind = 'washer' | 'dryer' | 'washer_dryer' | 'dishwasher' | 'fridge' | 'freezer' | 'oven' | 'speed_oven' | 'cooktop' | 'range_hood' | 'other';
export type Status = 'off' | 'idle' | 'running' | 'paused' | 'done' | 'attention' | 'unavailable';

export interface ApplianceCfg { device?: string; entity?: string; kind?: Kind; name?: string }

export interface Roles {
  status?: string; power?: string; program?: string; programSelect?: string; phase?: string;
  remaining?: string; ends?: string; progress?: string; door?: string; temps: string[]; setpoint?: string;
  attention: string[]; remote?: string; start?: string; stop?: string; pause?: string; resume?: string;
}
export interface Appliance { id: string; kind: Kind; name: string; area?: string; platform?: string; roles: Roles }

/** Integrations that only ever make appliances: their devices count without a status entity. */
const PLATFORMS = new Set(['home_connect', 'whirlpool', 'lg_thinq', 'smartthinq_sensors', 'smartthings', 'miele', 'electrolux', 'ge_home', 'subzero_wolf']);

/** Kinds by words in the device's name and model, then in its entities. Order matters. */
const KINDS: Array<[Kind, RegExp]> = [
  ['washer_dryer', /washer ?dryer|wash ?(and|&) ?dry|washer ?combo/],
  ['dishwasher', /dish ?washer/],
  ['dryer', /\bdryer|tumble/],
  ['washer', /\bwasher|washing machine|\blaundry\b/],
  ['fridge', /fridge|refrigerator/],
  ['freezer', /freezer/],
  ['speed_oven', /speed ?oven|microwave/],
  ['cooktop', /cooktop|\bhob\b|induction|rangetop/],
  ['oven', /\boven|\brange\b|\bstove\b/],
  ['range_hood', /range ?hood|cooker ?hood|\bhood\b|extractor/],
];

/** Raw states, per integration, to one status. Keys are lower case with no separators. */
const STATUS: Record<string, Status> = {
  run: 'running', running: 'running', active: 'running', inprogress: 'running', on: 'running',
  wash: 'running', washing: 'running', rinse: 'running', rinsing: 'running', spin: 'running', spinning: 'running',
  dry: 'running', drying: 'running', cooling: 'running', cooking: 'running', preheat: 'running', preheating: 'running',
  heating: 'running', delayedstart: 'running', delaywash: 'running', reserved: 'running', soak: 'running', prewash: 'running',
  pause: 'paused', paused: 'paused',
  finished: 'done', finish: 'done', complete: 'done', completed: 'done', end: 'done', ended: 'done', done: 'done',
  cyclefinished: 'done', cyclecomplete: 'done', endofcycle: 'done',
  error: 'attention', fault: 'attention', failure: 'attention', actionrequired: 'attention', alarm: 'attention', problem: 'attention',
  off: 'off', poweroff: 'off', poweredoff: 'off',
  ready: 'idle', idle: 'idle', standby: 'idle', inactive: 'idle', stop: 'idle', stopped: 'idle', none: 'idle', initial: 'idle',
  // Whirlpool / Maytag (sensor.<machine>_state)
  cyclewashing: 'running', cyclerinsing: 'running', cyclespinning: 'running', cyclefilling: 'running', cyclesoaking: 'running',
  cyclesensing: 'running', cycledrying: 'running', cyclecooldown: 'running', runningmaincycle: 'running', runningpostcycle: 'running', delaycountdown: 'running', smartdelay: 'running',
  delaypaused: 'paused', smartgridpause: 'paused',
  exception: 'attention', hardstoporerror: 'attention', powerfailure: 'attention',
  setting: 'idle', cancelled: 'idle', systeminitialize: 'idle',
};
/** Words people use, for raw states that say more than the status. */
const SAYS: Record<string, string> = {
  delayedstart: 'Starts later', delaywash: 'Starts later', reserved: 'Starts later', preheat: 'Preheating', preheating: 'Preheating',
  rinse: 'Rinsing', rinsing: 'Rinsing', spin: 'Spinning', spinning: 'Spinning', drying: 'Drying', dry: 'Drying', cooling: 'Cooling',
  actionrequired: 'Needs attention',
  cyclewashing: 'Washing', cyclerinsing: 'Rinsing', cyclespinning: 'Spinning', cyclefilling: 'Filling', cyclesoaking: 'Soaking',
  cyclesensing: 'Sensing load', cycledrying: 'Drying', cyclecooldown: 'Cooling down', runningpostcycle: 'Finishing', delaycountdown: 'Starts later', smartdelay: 'Starts later',
  hardstoporerror: 'Stopped: error', powerfailure: 'Power cut', exception: 'Needs attention',
};
/** Status entities, best first. */
const STATUS_KEYS = [/operation_?state/, /machine_?state/, /run_?state/, /appliance_?state/, /(washer|dryer|dishwasher|oven)_?state/, /job_?state/, /cycle_?state/, /current_?status|_status$|^status/];

const domain = (id: string) => id.slice(0, id.indexOf('.'));
const norm = (s: string) => s.toLowerCase().split('.').pop()!.replace(/[^a-z]/g, '');
const live = (e?: HassEntity) => !!e && e.state !== 'unavailable' && e.state !== 'unknown';

/** Every appliance in the house: by device, from the registries; `appliances` settings add or rename. */
export function findAppliances(h: Hass, nameOf: (id: string) => string = (id) => id): Appliance[] {
  const reg = h.entities ?? {};
  const byDevice = new Map<string, string[]>();
  for (const [id, e] of Object.entries(reg)) if (e.device_id && h.states[id]) (byDevice.get(e.device_id) ?? byDevice.set(e.device_id, []).get(e.device_id)!).push(id);
  const over = new Map<string, ApplianceCfg>();
  for (const c of config.appliances ?? []) {
    const dev = c.device ?? (c.entity ? reg[c.entity]?.device_id ?? undefined : undefined);
    if (dev) over.set(dev, c);
  }
  const out: Appliance[] = [];
  for (const [dev, ids] of byDevice) {
    const d = h.devices?.[dev];
    const ov = over.get(dev);
    if (ids.some((id) => ['light', 'media_player', 'camera', 'lock', 'climate', 'vacuum'].includes(domain(id))) && !ov) continue;
    const platform = ids.map((id) => reg[id]?.platform).find(Boolean) ?? undefined;
    const devText = [d?.name_by_user, d?.name, d?.model].filter(Boolean).join(' ').toLowerCase();
    const entText = ids.map((id) => `${id} ${reg[id]?.translation_key ?? ''}`).join(' ').toLowerCase().replace(/_/g, ' ');
    const kind = ov?.kind ?? KINDS.find(([, re]) => re.test(devText))?.[0] ?? KINDS.find(([, re]) => re.test(entText))?.[0];
    const roles = assign(h, ids);
    const known = !!platform && PLATFORMS.has(platform);
    if (!ov && (!kind || !(known || roles.status || roles.remaining || roles.program || roles.ends))) continue;
    const area = d?.area_id ?? ids.map((id) => reg[id]?.area_id).find(Boolean) ?? undefined;
    const name = ov?.name ?? config.names[dev] ?? (d?.name_by_user || d?.name ? nameOf(String(d.name_by_user || d.name)) : label(kind ?? 'other'));
    out.push({ id: dev, kind: kind ?? 'other', name, area: area ?? undefined, platform, roles });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export const label = (k: Kind) => ({
  washer: 'Washer', dryer: 'Dryer', washer_dryer: 'Washer-dryer', dishwasher: 'Dishwasher', fridge: 'Fridge', freezer: 'Freezer',
  oven: 'Oven', speed_oven: 'Speed oven', cooktop: 'Cooktop', range_hood: 'Range hood', other: 'Appliance',
})[k];

/** Each entity of the device to the role it plays. */
export function assign(h: Hass, ids: string[]): Roles {
  const reg = h.entities ?? {};
  const r: Roles = { temps: [], attention: [] };
  const statusOf: Array<[number, string]> = [];
  for (const id of [...ids].sort()) {
    const e = h.states[id];
    if (!e) continue;
    const d = domain(id);
    const key = `${reg[id]?.translation_key ?? ''} ${id.slice(d.length + 1)}`.toLowerCase();
    const dc = e.attributes.device_class as string | undefined;
    const numeric = e.state.trim() !== '' && isFinite(Number(e.state));
    if (d === 'sensor') {
      if (dc === 'timestamp') { if (/finish|end|complet|remain|done|ready/.test(key)) r.ends ??= id; }
      else if (dc === 'duration' || /remain|time_?left|left_?time|time_?to_?end/.test(key)) r.remaining ??= id;
      else if (/progress/.test(key) && (e.attributes.unit_of_measurement === '%' || numeric)) r.progress ??= id;
      else if (dc === 'temperature') r.temps.push(id);
      else if (/error|fault|alarm/.test(key) && !numeric) r.attention.push(id);
      else if (!numeric && STATUS_KEYS.some((re) => re.test(key))) statusOf.push([STATUS_KEYS.findIndex((re) => re.test(key)), id]);
      else if (/program|cycle|course/.test(key) && !numeric) r.program ??= id;
      else if (/phase|stage|sub_?state|program_?progress/.test(key)) r.phase ??= id;
    } else if (d === 'select') {
      if (/program|cycle|course/.test(key)) r.programSelect ??= id;
    } else if (d === 'binary_sensor') {
      if (/remote/.test(key)) r.remote ??= id;
      else if (dc === 'door' || dc === 'opening' || /door|lid/.test(key)) r.door ??= id;
      else if (dc === 'problem' || /error|fault|alarm/.test(key)) r.attention.push(id);
    } else if (d === 'button') {
      if (/pause/.test(key)) r.pause ??= id;
      else if (/resume|continue/.test(key)) r.resume ??= id;
      else if (/stop|cancel|abort/.test(key)) r.stop ??= id;
      else if (/start|run/.test(key)) r.start ??= id;
    } else if (d === 'switch') {
      if (/power/.test(key) || !r.power) r.power = /power/.test(key) ? id : r.power ?? id;
    } else if (d === 'number') {
      if (/setpoint|target|temp/.test(key)) r.setpoint ??= id;
    }
  }
  statusOf.sort((a, b) => a[0] - b[0]);
  r.status = statusOf[0]?.[1];
  return r;
}

export interface Temp { entity: string; label: string; value: number; unit: string; warm: boolean }
export interface ApplianceVM {
  id: string; kind: Kind; name: string; status: Status;
  /** What the tile says under the name: "38 min", "Done", "Door open", "Offline". */
  line: string;
  minutes?: number; endsAt?: Date; program?: string; phase?: string; progress?: number;
  door?: { open: boolean; since: string }; temps: Temp[]; reason?: string;
  /** When the status last changed (for "on for 2 h"). */
  changed?: string;
}

/** "38 min", "1 h 5 min" */
export const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);

function minutesOf(e?: HassEntity): number | undefined {
  if (!live(e)) return undefined;
  const s = e!.state;
  const hms = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (hms) return Math.round(Number(hms[1]) * 60 + Number(hms[2]) + Number(hms[3] ?? 0) / 60);
  const n = Number(s);
  if (!isFinite(n)) return undefined;
  const u = String(e!.attributes.unit_of_measurement ?? 'min').toLowerCase();
  return Math.max(0, Math.round(u.startsWith('h') ? n * 60 : u === 's' ? n / 60 : u === 'd' ? n * 1440 : n));
}

/** A raw value as people say it: "Dishcare.Dishwasher.Program.Eco50" or "dishcare_dishwasher_program_eco_50" → "Eco 50". */
/** A problem sensor's own name, without the appliance's ("Dryer Low airflow" → "Low airflow"). */
function problemName(e: HassEntity, device: string): string {
  const n = String(e.attributes.friendly_name ?? '').replace(new RegExp(`^${device.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '').trim();
  return !n || /^(problem|fault|error|alarm)$/i.test(n) ? 'Needs attention' : n.charAt(0).toUpperCase() + n.slice(1);
}

export function said(s: string): string {
  const t = s.split('.').pop()!.replace(/^.*?program_/i, '').replace(/_/g, ' ').replace(/([a-z])(\d)/gi, '$1 $2').trim();
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

/** Too warm: fridges above 7 °C (45 °F), freezers above −10 °C (14 °F). */
function warm(t: number, unit: string, freezer: boolean): boolean {
  const c = /f/i.test(unit) ? (t - 32) * 5 / 9 : t;
  return freezer ? c > -10 : c > 7;
}

export function applianceVM(h: Hass, a: Appliance, now: Date): ApplianceVM {
  const S = (id?: string) => (id ? h.states[id] : undefined);
  const r = a.roles;
  const st = S(r.status), pw = S(r.power);
  const vm: ApplianceVM = { id: a.id, kind: a.kind, name: a.name, status: 'idle', line: '', temps: [] };
  const all = [r.status, r.power, r.door, r.remaining, ...r.temps].filter(Boolean).map((id) => S(id));
  if (all.length && all.every((e) => !live(e) && e?.state === 'unavailable')) return { ...vm, status: 'unavailable', line: 'Offline' };

  let raw = '';
  if (live(st)) { raw = norm(st!.state); vm.status = STATUS[raw] ?? 'idle'; vm.changed = st!.last_changed; }
  else if (pw && live(pw)) { vm.status = pw.state === 'on' ? (['fridge', 'freezer'].includes(a.kind) ? 'idle' : 'running') : 'off'; vm.changed = pw.last_changed; }
  if (vm.status === 'running' && pw?.state === 'off') vm.status = 'off';

  const door = S(r.door);
  if (live(door)) vm.door = { open: door!.state === 'on', since: door!.last_changed };
  // "Done" lasts until the door opens, a new cycle starts, or two hours pass.
  if (vm.status === 'done' && st) {
    const at = Date.parse(st.last_changed);
    if (now.getTime() - at > 2 * 3_600_000 || (door && Date.parse(door.last_changed) > at)) vm.status = 'idle';
  }
  for (const id of r.attention) {
    const e = S(id);
    if (!live(e)) continue;
    const bad = domain(id) === 'binary_sensor' ? e!.state === 'on' : !['none', 'no_error', 'noerror', 'ok', 'normal', 'off', ''].includes(norm(e!.state));
    // A problem sensor says what's wrong by its name ("Dryer Low airflow" → "Low airflow")
    if (bad) { vm.status = 'attention'; vm.reason = domain(id) === 'binary_sensor' ? problemName(e!, a.name) : said(e!.state); }
  }
  if (vm.status === 'attention' && !vm.reason) vm.reason = SAYS[raw] ?? (st ? said(st.state) : 'Needs attention');

  vm.minutes = minutesOf(S(r.remaining));
  const ends = S(r.ends);
  if (live(ends) && !isNaN(Date.parse(ends!.state))) {
    vm.endsAt = new Date(ends!.state);
    vm.minutes ??= Math.max(0, Math.round((vm.endsAt.getTime() - now.getTime()) / 60_000));
  }
  if (vm.status !== 'running' && vm.status !== 'paused') { vm.minutes = undefined; vm.endsAt = undefined; }
  const prog = S(r.program) ?? S(r.programSelect);
  if (live(prog) && !['none', 'off'].includes(norm(prog!.state))) vm.program = said(prog!.state);
  const ph = S(r.phase);
  if (live(ph) && vm.status === 'running') vm.phase = said(ph!.state);
  const pr = S(r.progress);
  if (live(pr) && isFinite(Number(pr!.state)) && vm.status === 'running') vm.progress = Math.round(Number(pr!.state));

  for (const id of r.temps) {
    const e = S(id);
    if (!live(e) || !isFinite(Number(e!.state))) continue;
    const unit = String(e!.attributes.unit_of_measurement ?? '°C');
    const freezer = a.kind === 'freezer' || /freez/.test(id);
    const cold = a.kind === 'fridge' || a.kind === 'freezer';
    vm.temps.push({ entity: id, label: cold ? (freezer ? 'Freezer' : 'Fridge') : 'Temperature', value: Math.round(Number(e!.state)), unit, warm: cold && warm(Number(e!.state), unit, freezer) });
  }

  if (a.kind === 'fridge' || a.kind === 'freezer') {
    const openMin = vm.door?.open ? (now.getTime() - Date.parse(vm.door.since)) / 60_000 : 0;
    if (vm.door?.open && openMin >= config.fridgeDoorMinutes) { vm.status = 'attention'; vm.reason = 'Door open'; }
    else if (vm.temps.some((t) => t.warm)) { vm.status = 'attention'; vm.reason = 'Too warm'; }
    else if (vm.status !== 'attention') vm.status = 'idle';
  }

  vm.line = vm.status === 'unavailable' ? 'Offline'
    : vm.status === 'attention' ? vm.reason ?? 'Needs attention'
    : vm.status === 'done' ? 'Done'
    : vm.status === 'paused' ? 'Paused'
    : vm.status === 'running' ? (vm.minutes != null ? duration(vm.minutes) : SAYS[raw] ?? (a.kind === 'oven' || a.kind === 'cooktop' || a.kind === 'speed_oven' ? 'On' : 'Running'))
    : vm.temps.length && (a.kind === 'fridge' || a.kind === 'freezer') ? vm.temps.map((t) => `${t.value}°`).join(' · ')
    : vm.status === 'off' ? 'Off' : 'Idle';
  return vm;
}

export type ActionId = 'start' | 'preheat' | 'pause' | 'resume' | 'stop' | 'power_on' | 'power_off';
export interface Step { domain: string; service: string; entity: string; data?: Record<string, unknown> }
export interface ApplianceAction { id: ActionId; label: string; hold: boolean; steps: Step[] }

/** Whether the appliance takes a remote start: its own setting if it has one, else whether there is a start button. */
export function remoteOk(h: Hass, a: Appliance): boolean {
  const e = a.roles.remote ? h.states[a.roles.remote] : undefined;
  return a.roles.remote ? e?.state === 'on' : !!a.roles.start;
}

/**
 * What can be done from the dashboard. Cooktops never start or heat up from
 * here; ovens preheat only in adult mode. Starting and stopping need a hold.
 */
export function applianceActions(h: Hass, a: Appliance, vm: ApplianceVM, adult: boolean): ApplianceAction[] {
  const r = a.roles;
  const out: ApplianceAction[] = [];
  if (vm.status === 'unavailable') return out;
  const press = (entity: string): Step => ({ domain: 'button', service: 'press', entity });
  const busy = vm.status === 'running' || vm.status === 'paused';
  const heats = a.kind === 'oven' || a.kind === 'speed_oven' || a.kind === 'cooktop';
  if (!busy && r.start && remoteOk(h, a)) {
    if (a.kind === 'oven' || a.kind === 'speed_oven') {
      const sp = r.setpoint ? h.states[r.setpoint] : undefined;
      if (adult && sp && isFinite(Number(sp.state))) {
        out.push({ id: 'preheat', label: `Hold to preheat to ${Math.round(Number(sp.state))}°`, hold: true,
          steps: [{ domain: 'number', service: 'set_value', entity: r.setpoint!, data: { value: Number(sp.state) } }, press(r.start)] });
      }
    } else if (a.kind !== 'cooktop') out.push({ id: 'start', label: 'Hold to start', hold: true, steps: [press(r.start)] });
  }
  if (vm.status === 'running' && r.pause) out.push({ id: 'pause', label: 'Pause', hold: false, steps: [press(r.pause)] });
  if (vm.status === 'paused' && (r.resume ?? r.start) && !heats) out.push({ id: 'resume', label: 'Resume', hold: false, steps: [press((r.resume ?? r.start)!)] });
  if (busy && r.stop) out.push({ id: 'stop', label: 'Hold to stop', hold: true, steps: [press(r.stop)] });
  const pw = r.power ? h.states[r.power] : undefined;
  if (pw?.state === 'on' && (heats || !busy)) out.push({ id: 'power_off', label: heats ? 'Hold to turn off' : 'Turn off', hold: heats, steps: [{ domain: 'switch', service: 'turn_off', entity: r.power! }] });
  if (pw?.state === 'off' && !heats && a.kind !== 'fridge' && a.kind !== 'freezer') out.push({ id: 'power_on', label: 'Turn on', hold: false, steps: [{ domain: 'switch', service: 'turn_on', entity: r.power! }] });
  return out;
}

/** Shown before the idle ones when a card is short of room. */
export const active = (vm: ApplianceVM) => vm.status === 'running' || vm.status === 'attention' || vm.status === 'paused' || vm.status === 'done';
