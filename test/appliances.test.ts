import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfig } from '../src/config.ts';
import { applianceActions, applianceVM, findAppliances } from '../src/appliances.ts';
import type { Hass, HassEntity } from '../src/types.ts';

const NOW = new Date('2026-12-11T15:00:00Z');
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
type Ent = [id: string, state: string, attrs?: Record<string, unknown>, extra?: { tk?: string; changed?: string }];

/** One device per entry: its registry entries, states and integration. */
function hass(devices: Array<{ id: string; name: string; platform?: string; area?: string; model?: string; ents: Ent[] }>): Hass {
  const states: Record<string, HassEntity> = {};
  const entities: NonNullable<Hass['entities']> = {};
  const devs: NonNullable<Hass['devices']> = {};
  for (const d of devices) {
    devs[d.id] = { id: d.id, name: d.name, area_id: d.area ?? 'kitchen', model: d.model };
    for (const [id, state, attributes = {}, x = {}] of d.ents) {
      states[id] = { entity_id: id, state, attributes, last_changed: x.changed ?? ago(30), last_updated: x.changed ?? ago(30) };
      entities[id] = { entity_id: id, device_id: d.id, platform: d.platform, translation_key: x.tk ?? null };
    }
  }
  return { states, entities, devices: devs, areas: { kitchen: { area_id: 'kitchen', name: 'Kitchen' } }, config: { time_zone: 'Etc/GMT', unit_system: { temperature: '°C' } } } as unknown as Hass;
}

const bosch = () => ({ id: 'bosch', name: 'Dishwasher', platform: 'home_connect', ents: [
  ['sensor.dishwasher_operation_state', 'run', {}, { tk: 'operation_state' }],
  ['sensor.dishwasher_program_finish_time', new Date(NOW.getTime() + 38 * 60_000).toISOString(), { device_class: 'timestamp' }, { tk: 'program_finish_time' }],
  ['sensor.dishwasher_program_progress', '40', { unit_of_measurement: '%' }, { tk: 'program_progress' }],
  ['binary_sensor.dishwasher_door', 'off', { device_class: 'door' }],
  ['binary_sensor.dishwasher_remote_start', 'on', {}, { tk: 'remote_start' }],
  ['button.dishwasher_stop_program', 'unknown', {}, { tk: 'stop_program' }],
  ['button.dishwasher_start_program', 'unknown', {}, { tk: 'start_program' }],
] as Ent[] });
const samsung = () => ({ id: 'samsung', name: 'Samsung DW80', model: 'Dishwasher', platform: 'smartthings', ents: [
  ['sensor.dw80_machine_state', 'run'],
  ['sensor.dw80_job_state', 'wash'],
  ['sensor.dw80_completion_time', new Date(NOW.getTime() + 38 * 60_000).toISOString(), { device_class: 'timestamp' }],
  ['binary_sensor.dw80_door', 'off', { device_class: 'door' }],
  ['binary_sensor.dw80_remote_control', 'on'],
  ['button.dw80_stop', 'unknown'],
  ['button.dw80_start', 'unknown'],
] as Ent[] });

test('each shape classifies', () => {
  applyConfig(undefined);
  const h = hass([
    bosch(), samsung(),
    { id: 'wp', name: 'Washer', platform: 'whirlpool', ents: [['sensor.washer_washer_state', 'cycle_finished', {}, { tk: 'washer_state' }]] },
    { id: 'lg', name: 'Fridge', platform: 'lg_thinq', ents: [['binary_sensor.fridge_door', 'off', { device_class: 'door' }], ['sensor.fridge_fridge_temp', '4', { device_class: 'temperature', unit_of_measurement: '°C' }]] },
    { id: 'oven', name: 'Wall oven', ents: [['switch.wall_oven_power', 'on'], ['sensor.wall_oven_status', 'preheating']] },
    { id: 'plug', name: 'Hair dryer plug', ents: [['switch.hair_dryer_plug', 'off']] },
  ]);
  const kinds = Object.fromEntries(findAppliances(h).map((a) => [a.id, a.kind]));
  assert.deepEqual(kinds, { bosch: 'dishwasher', samsung: 'dishwasher', wp: 'washer', lg: 'fridge', oven: 'oven' });
});

test('Samsung and Bosch dishwashers make the same view model', () => {
  applyConfig(undefined);
  const h = hass([bosch(), samsung()]);
  const [b, s] = ['bosch', 'samsung'].map((id) => findAppliances(h).find((a) => a.id === id)!);
  const strip = (v: ReturnType<typeof applianceVM>) => ({ ...v, id: '', name: '', changed: '', program: undefined, phase: undefined, progress: undefined, endsAt: undefined });
  const vb = applianceVM(h, b, NOW), vs = applianceVM(h, s, NOW);
  assert.equal(vb.status, 'running');
  assert.equal(vb.line, '38 min');
  assert.deepEqual(strip(vs), strip(vb));
  assert.deepEqual(applianceActions(h, b, vb, true).map((x) => x.id), applianceActions(h, s, vs, true).map((x) => x.id));
  assert.deepEqual(applianceActions(h, b, vb, true).map((x) => x.id), ['stop']);
});

test('unknown status is idle, never a throw; missing roles stay hidden', () => {
  applyConfig(undefined);
  const h = hass([{ id: 'x', name: 'Dryer', platform: 'miele', ents: [['sensor.dryer_status', 'something_new']] }]);
  const a = findAppliances(h)[0];
  const vm = applianceVM(h, a, NOW);
  assert.equal(vm.status, 'idle');
  assert.equal(vm.minutes, undefined);
  assert.equal(vm.door, undefined);
  assert.equal(vm.progress, undefined);
  assert.deepEqual(applianceActions(h, a, vm, true), []);
});

test('"Done" lasts 2 h from last_changed, or until the door opens', () => {
  applyConfig(undefined);
  const w = (changed: string, door?: string) => hass([{ id: 'w', name: 'Washer', platform: 'whirlpool', ents: [
    ['sensor.washer_machine_state', 'complete', {}, { changed }],
    ...(door ? [['binary_sensor.sample_washer_door', 'off', { device_class: 'door' }, { changed: door }] as Ent] : []),
  ] }]);
  const st = (h: Hass) => applianceVM(h, findAppliances(h)[0], NOW).status;
  assert.equal(st(w(ago(20))), 'done');
  assert.equal(st(w(ago(130))), 'idle');
  assert.equal(st(w(ago(20), ago(5))), 'idle');
  assert.equal(st(w(ago(20), ago(40))), 'done');
});

test('ovens preheat only in adult mode; cooktops never start', () => {
  applyConfig(undefined);
  const h = hass([
    { id: 'o', name: 'Oven', platform: 'home_connect', ents: [['sensor.oven_operation_state', 'ready', {}, { tk: 'operation_state' }], ['button.oven_start_program', 'unknown'], ['number.oven_setpoint_temperature', '180']] },
    { id: 'c', name: 'Cooktop', platform: 'home_connect', ents: [['sensor.cooktop_operation_state', 'ready', {}, { tk: 'operation_state' }], ['button.cooktop_start_program', 'unknown'], ['switch.cooktop_power', 'on']] },
  ]);
  const [c, o] = findAppliances(h);
  const ids = (a: typeof o, adult: boolean) => applianceActions(h, a, applianceVM(h, a, NOW), adult).map((x) => x.id);
  assert.deepEqual(ids(o, false), []);
  assert.deepEqual(ids(o, true), ['preheat']);
  assert.ok(!ids(c, true).some((x) => x === 'start' || x === 'preheat' || x === 'power_on'));
  assert.deepEqual(ids(c, true), ['power_off']);
});

test('remote start off: no start', () => {
  applyConfig(undefined);
  const b = bosch();
  b.ents = b.ents.map((e) => (e[0] === 'sensor.dishwasher_operation_state' ? ['sensor.dishwasher_operation_state', 'ready', {}, { tk: 'operation_state' }] : e[0] === 'binary_sensor.dishwasher_remote_start' ? [e[0], 'off', {}, { tk: 'remote_start' }] : e) as Ent);
  const h = hass([b]);
  const a = findAppliances(h)[0];
  assert.deepEqual(applianceActions(h, a, applianceVM(h, a, NOW), true).map((x) => x.id), []);
});

test('fridge door open past the limit, and a warm freezer, need attention', () => {
  applyConfig(undefined);
  const h = hass([{ id: 'f', name: 'Fridge', platform: 'lg_thinq', ents: [
    ['binary_sensor.fridge_door', 'on', { device_class: 'door' }, { changed: ago(3) }],
    ['sensor.fridge_freezer_temp', '-2', { device_class: 'temperature', unit_of_measurement: '°C' }],
  ] }]);
  const vm = applianceVM(h, findAppliances(h)[0], NOW);
  assert.equal(vm.status, 'attention');
  assert.equal(vm.reason, 'Door open');
  assert.ok(vm.temps[0].warm);
});

test('Whirlpool/Maytag laundry: real state names', () => {
  applyConfig(undefined);
  const enumA = { device_class: 'enum' };
  const end = new Date(NOW.getTime() + 42 * 60_000).toISOString();
  const machine = (name: string, state: string, extra: Ent[] = []) => ({ id: name, name, platform: 'whirlpool', ents: [
    [`sensor.sample_${name.toLowerCase()}_state`, state, enumA],
    [`sensor.sample_${name.toLowerCase()}_end_time`, end, { device_class: 'timestamp' }],
    [`binary_sensor.sample_${name.toLowerCase()}_door`, 'off', { device_class: 'door' }],
    [`binary_sensor.sample_${name.toLowerCase()}_fault`, 'off', { device_class: 'problem', friendly_name: `Sample ${name} Fault` }],
    [`sensor.sample_${name.toLowerCase()}_fault_code`, 'none'],
    ...extra,
  ] as Ent[] });
  const vmOf = (m: ReturnType<typeof machine>) => { const h = hass([m]); return applianceVM(h, findAppliances(h)[0], NOW); };
  const w = vmOf(machine('Washer', 'cycle_washing', [['binary_sensor.sample_washer_door_lock', 'on', { device_class: 'lock' }]]));
  assert.equal(w.status, 'running');
  assert.equal(w.kind, 'washer');
  assert.equal(w.minutes, 42);
  assert.equal(vmOf(machine('Washer', 'cycle_spinning')).status, 'running');
  assert.equal(vmOf(machine('Dryer', 'running_maincycle')).status, 'running');
  assert.equal(vmOf(machine('Dryer', 'cycle_drying')).status, 'running');
  assert.equal(vmOf(machine('Dryer', 'cycle_cool_down')).status, 'running');
  assert.equal(vmOf(machine('Dryer', 'pause')).status, 'paused');
  assert.equal(vmOf(machine('Dryer', 'standby')).status, 'idle');
  assert.equal(vmOf(machine('Dryer', 'cancelled')).status, 'idle');
  const lo = vmOf(machine('Dryer', 'running_maincycle', [['binary_sensor.sample_dryer_low_airflow', 'on', { device_class: 'problem', friendly_name: 'Dryer Low airflow' }]]));
  assert.equal(lo.status, 'attention');
  assert.equal(lo.reason, 'Low airflow');
  const f = vmOf(machine('Washer', 'hard_stop_or_error'));
  assert.equal(f.status, 'attention');
  assert.equal(f.reason, 'Stopped: error');
});

test('Now card: needs a grown-up first, then running (least time left), then done; "+N" past the limit', async () => {
  const { nowAppliances, applianceIcon, APPLIANCE_ICON } = await import('../src/model.ts');
  applyConfig(undefined);
  const h = hass([
    { id: 'wp', name: 'Washer', platform: 'whirlpool', ents: [['sensor.washer_washer_state', 'cycle_finished', {}, { tk: 'washer_state', changed: ago(5) }]] },
    bosch(),
    { id: 'oven', name: 'Wall oven', ents: [['switch.wall_oven_power', 'on'], ['sensor.wall_oven_status', 'preheating']] },
    { id: 'lg', name: 'Fridge', platform: 'lg_thinq', ents: [['binary_sensor.fridge_door', 'on', { device_class: 'door' }], ['sensor.fridge_fridge_temp', '4', { device_class: 'temperature', unit_of_measurement: '°C' }]] },
  ]);
  const all = nowAppliances(h, NOW, 6);
  assert.deepEqual(all.shown.map((v) => [v.name, v.status]), [['Fridge', 'attention'], ['Dishwasher', 'running'], ['Wall oven', 'running'], ['Washer', 'done']]);
  assert.equal(all.more, 0);
  const cut = nowAppliances(h, NOW, 3);
  assert.deepEqual(cut.shown.map((v) => v.name), ['Fridge', 'Dishwasher']);
  assert.equal(cut.more, 2);
  assert.notEqual(applianceIcon('dryer', true), APPLIANCE_ICON.dryer, 'dryer has an alert icon');
  assert.equal(applianceIcon('oven', true), APPLIANCE_ICON.oven, 'no alert icon: the card adds "!"');
});
