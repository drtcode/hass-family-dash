import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLinks, editMode, effective, mergeSection, validate, kidsToSave, splitTags, ART_DEFAULTS, ARR_DEFAULTS, KIDS_DEFAULTS } from '../src/settings.ts';

test('validate keeps known keys in range and drops the rest', () => {
  const v = validate({
    night: { fromHour: 22, toHour: 6, idleMinutes: 5 }, lowBattery: 30, fridgeDoorMinutes: 0, cooktopAlertMinutes: 90,
    kidSafeUsers: [], adults: ['person.x'], updateSensor: 'sensor.evil', extra: 1,
    calendars: [{ entity: 'calendar.family', color: '#e07', label: 'Family', chore: false, x: 1 }, { entity: 'light.x' }, 'bad'],
    names: { 'light.porch': ' Porch ', 'bad key!': 'x', 'switch.a': 5 },
    hide: ['media_player.*_group', 'DROP TABLE', 3],
  }, 'house');
  assert.deepEqual(v, {
    night: { fromHour: 22, toHour: 6, idleMinutes: 5 }, lowBattery: 30, cooktopAlertMinutes: 90,
    calendars: [{ entity: 'calendar.family', color: '#e07', label: 'Family', chore: false }],
    names: { 'light.porch': 'Porch' }, hide: ['media_player.*_group'],
  });
});

test('validate: who is kid-safe or an adult can never come from a stored layer', () => {
  for (const layer of ['house', 'tablet'] as const) {
    const v = validate({ kidSafeUsers: [], adults: ['person.kid'], settingsAdults: ['person.kid'], updateSensor: 'x' }, layer) as Record<string, unknown>;
    assert.deepEqual(Object.keys(v), [], layer);
  }
});

test('validate: the tablet layer can not change how long adult mode lasts', () => {
  assert.equal(validate({ grownUpSeconds: 600 }, 'house').grownUpSeconds, 600);
  assert.equal(validate({ grownUpSeconds: 600 }, 'tablet').grownUpSeconds, undefined);
  assert.equal(validate({ grownUpSeconds: 99999 }, 'house').grownUpSeconds, undefined, 'out of range');
});

test('validate: garbage in, nothing out', () => {
  for (const raw of [null, undefined, 'x', 3, [], [{}]]) assert.deepEqual(validate(raw, 'house'), {});
});

test('validate: art keeps only valid keys it holds (effective fills the defaults); style checked', () => {
  assert.deepEqual(validate({ art: { enabled: true } }, 'house').art, { enabled: true });
  assert.deepEqual(effective(undefined, validate({ art: { enabled: true } }, 'house'), {}).art, { ...ART_DEFAULTS, enabled: true });
  const a = validate({ art: { enabled: true, rate: 6, source: 'met', style: 'Japanese prints', idleMinutes: 15 } }, 'house').art!;
  assert.equal(a.rate, 6); assert.equal(a.source, 'met'); assert.equal(a.style, 'custom:Japanese prints'); assert.equal(a.fit, undefined); assert.equal(a.idleMinutes, 15);
  assert.equal(validate({ art: { style: '<script>' } }, 'house').art!.style, ART_DEFAULTS.style);
  assert.equal(validate({ art: { style: 'landscape', fit: 'cover' } }, 'house').art!.style, 'landscapes'); // old free text migrates
  assert.equal(validate({ art: { fit: 'cover' } }, 'house').art!.fit, 'cover');
  assert.equal(validate({ art: { fit: 'stretch' } }, 'house').art!.fit, undefined);
  assert.equal(validate({ art: { rate: 'secondly' } }, 'house').art!.rate, undefined);
  assert.equal(validate({ art: { source: 'cma' } }, 'house').art!.source, 'cma');
  assert.equal(validate({ art: { source: 'evil.example' } }, 'house').art!.source, undefined);
  // The bug: a tablet layer saved before "fit" existed must not override the house's "Fill the screen".
  const house = validate({ art: { ...ART_DEFAULTS, enabled: true, fit: 'cover' } }, 'house');
  const oldTablet = validate({ art: { enabled: true, idleMinutes: 10, rate: 'daily', source: 'auto', style: 'landscape', clock: true, allScreens: false } }, 'tablet');
  assert.equal(effective(undefined, house, oldTablet).art!.fit, 'cover');
  assert.equal(effective(undefined, validate({ art: { clock: false } }, 'house'), oldTablet).art!.clock, false); // old full copies are ignored
  assert.equal(oldTablet.art, undefined);
  const newTablet = validate({ art: { fit: 'contain', diff: true } }, 'tablet');
  assert.deepEqual(newTablet.art, { diff: true, fit: 'contain' });
  assert.equal(effective(undefined, house, newTablet).art!.fit, 'contain'); // a real tablet override still wins
  assert.equal('diff' in effective(undefined, house, newTablet).art!, false);
  assert.equal(effective(undefined, validate({ art: { details: false } }, 'house'), {}).art!.details, false);
  assert.equal(ART_DEFAULTS.details, true);
  assert.equal(ART_DEFAULTS.source, 'auto');
});

test('effective: tablet beats house beats YAML; night and art merge key by key', () => {
  const yaml = { lowBattery: 40, night: { fromHour: 21, toHour: 6, idleMinutes: 3 }, kidSafeUsers: ['Kiosk'] };
  const e = effective(yaml, { lowBattery: 25, night: { fromHour: 22, toHour: 6, idleMinutes: 3 }, art: { ...ART_DEFAULTS, enabled: true } }, { lowBattery: 15, art: { ...ART_DEFAULTS, style: 'abstract' } });
  assert.equal(e.lowBattery, 15);
  assert.equal(e.night!.fromHour, 22);
  assert.deepEqual(e.kidSafeUsers, ['Kiosk'], 'YAML-only keys untouched');
  assert.equal(e.art!.style, 'abstract');
  assert.equal(e.art!.enabled, false, 'the tablet art object (with defaults) wins whole keys it carries');
  assert.equal(effective(yaml, {}, {}).lowBattery, 40, 'reset: back to YAML');
});

test('mergeSection: keeps the other sections someone else saved', () => {
  const latest = { lowBattery: 20, names: { 'light.a': 'A' } };
  assert.deepEqual(mergeSection(latest, { hide: ['light.b'] }, 'house'), { lowBattery: 20, names: { 'light.a': 'A' }, hide: ['light.b'] });
  assert.deepEqual(mergeSection('garbage', { lowBattery: 10 }, 'house'), { lowBattery: 10 });
});

test('editMode: admins edit the house; the kid-safe login edits its own layer only with a settings adult\'s PIN', () => {
  const base = { isAdmin: false, kidLogin: false, adultActive: false, adultBy: null, settingsAdults: ['person.dad'] };
  assert.equal(editMode({ ...base, isAdmin: true }), 'house');
  assert.equal(editMode(base), 'read');
  assert.equal(editMode({ ...base, kidLogin: true }), 'hidden');
  assert.equal(editMode({ ...base, kidLogin: true, adultActive: true, adultBy: 'person.mum' }), 'read', 'not a settings adult');
  assert.equal(editMode({ ...base, kidLogin: true, adultActive: true, adultBy: 'person.dad' }), 'tablet');
});

test('kids (TV & Movies): both layers, key by key, defaults filled; arr profiles are house-only and checked', () => {
  const h = validate({ kids: { limit: 3, find: false, extra: 1 }, arr: { quality: '4k', sonarr: { hd: 4, uhd: 7, root: '/data/tv' }, radarr: { hd: -1, uhd: 1.5, root: 'relative/path' } } }, 'house');
  assert.deepEqual(h.kids, { limit: 3, find: false });
  assert.deepEqual(h.arr, { quality: '4k', sonarr: { hd: 4, uhd: 7, root: '/data/tv' }, radarr: {} });
  assert.deepEqual(validate({ kids: { limit: 9, unrated: 'yes' } }, 'house').kids, {});
  assert.deepEqual(validate({ arr: { quality: 'x', sonarr: { root: 'C:\\Media\\TV' } } }, 'house').arr, { quality: 'hd', sonarr: { root: 'C:\\Media\\TV' }, radarr: {} });
  assert.equal(validate({ arr: { quality: '4k' } }, 'tablet').arr, undefined);
  const t = validate({ kids: { unrated: true } }, 'tablet');
  const e = effective({}, h, t);
  assert.deepEqual(e.kids, { limit: 3, find: false, unrated: true });
  assert.deepEqual(effective({}, {}, {}).kids, { limit: 2, find: true, unrated: false });
});

test('arr folders, default person and tag names: typed, unknown shapes dropped', () => {
  const a = validate({ arr: { person: 'person.alex', sonarr: { root: '/tv', folders: { 'person.alex': '/tv-kids', 'bad key': '/x', 'name:sam': 'relative', 'person.lee': '/tv' }, tags: { '1': ' Auto Download ', '0': 'Zero', 'x': 'X', '2': '', '3': 'y'.repeat(31) } }, radarr: { folders: [] } } }, 'house').arr!;
  assert.equal(a.person, 'person.alex');
  assert.deepEqual(a.sonarr.folders, { 'person.alex': '/tv-kids', 'person.lee': '/tv' });
  assert.deepEqual(a.sonarr.tags, { '1': { name: 'Auto Download', mode: 'optional' } });
  assert.deepEqual(a.radarr, {});
  assert.equal(validate({ arr: { person: 'everyone!' } }, 'house').arr!.person, undefined);
});

test('arr tags (v0.20): a v0.19 bare name reads as Optional; {name, mode} kept; a bad mode → optional; nameless dropped', () => {
  const t = validate({ arr: { sonarr: { tags: {
    '1': 'Old', '2': { name: ' Kids ', mode: 'preselect' }, '3': { name: 'Auto', mode: 'always' }, '4': { name: 'Odd', mode: 'sometimes' },
    '5': { name: '', mode: 'always' }, '6': { mode: 'always' }, '7': ['x'], '8': { name: 'z'.repeat(31) } } } } }, 'house').arr!.sonarr.tags;
  assert.deepEqual(t, { '1': { name: 'Old', mode: 'optional' }, '2': { name: 'Kids', mode: 'preselect' }, '3': { name: 'Auto', mode: 'always' }, '4': { name: 'Odd', mode: 'optional' } });
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [String(i + 1), { name: 't' + i, mode: 'optional' }]));
  assert.equal(Object.keys(validate({ arr: { sonarr: { tags: many } } }, 'house').arr!.sonarr.tags!).length, 50);
});

test('arr quality (v0.20): sd profile and an sd default are kept; junk dropped', () => {
  const a = validate({ arr: { quality: 'sd', sonarr: { sd: 8, hd: 4 }, radarr: { sd: 0, uhd: 5 } } }, 'house').arr!;
  assert.equal(a.quality, 'sd');
  assert.deepEqual(a.sonarr, { sd: 8, hd: 4 });
  assert.deepEqual(a.radarr, { uhd: 5 });
  assert.equal(validate({ arr: { quality: 'SD' } }, 'house').arr!.quality, 'hd');
});

test('arr.preview (v0.23): a boolean from the house layer is kept, anything else dropped, default on, house-only', () => {
  assert.equal(validate({ arr: { preview: false } }, 'house').arr!.preview, false);
  assert.equal(validate({ arr: { preview: true } }, 'house').arr!.preview, true);
  for (const bad of ['no', 0, null, [], {}]) assert.equal(validate({ arr: { preview: bad } }, 'house').arr!.preview, undefined, JSON.stringify(bad));
  assert.equal('preview' in validate({ arr: { quality: 'hd' } }, 'house').arr!, false, 'unset stays unset');
  assert.equal(ARR_DEFAULTS.preview, true);
  assert.equal(validate({ arr: { preview: false } }, 'tablet').arr, undefined, 'a tablet layer cannot set it');
  assert.equal(mergeSection({ arr: { preview: false } }, { arr: { quality: 'hd', preview: true, sonarr: {}, radarr: {} } }, 'house').arr!.preview, true);
});

test('choresHouseArea (v0.31): an area id or "none", house layer only, anything else dropped; it reaches the effective settings', () => {
  assert.equal(validate({ choresHouseArea: 'general_example' }, 'house').choresHouseArea, 'general_example');
  assert.equal(validate({ choresHouseArea: 'none' }, 'house').choresHouseArea, 'none');
  for (const bad of ['', 'Kitchen', 'a b', 'x'.repeat(101), 5, null, ['kitchen']]) assert.equal(validate({ choresHouseArea: bad }, 'house').choresHouseArea, undefined, String(bad));
  assert.equal(validate({ choresHouseArea: 'kitchen' }, 'tablet').choresHouseArea, undefined, 'the tablet layer can not set it');
  assert.equal(effective(undefined, validate({ choresHouseArea: 'kitchen' }, 'house'), {}).choresHouseArea, 'kitchen');
  assert.equal(mergeSection({ choresHouseArea: 'kitchen', lowBattery: 30 }, { lowBattery: 20 }, 'house').choresHouseArea, 'kitchen', 'saving another section keeps it');
});

test('pinKids (I-059): person keys only, no doubles, 30 at most; house only, over the YAML', () => {
  const many = Array.from({ length: 40 }, (_, i) => `name:kid-${i}`);
  assert.deepEqual(validate({ pinKids: ['person.kai', 'name:noor', 'person.kai', 'name:', 'light.lamp', 7] }, 'house').pinKids, ['person.kai', 'name:noor']);
  assert.equal(validate({ pinKids: many }, 'house').pinKids!.length, 30);
  assert.equal(validate({ pinKids: 'person.kai' }, 'house').pinKids, undefined);
  assert.equal(validate({ pinKids: ['person.kai'] }, 'tablet').pinKids, undefined, 'the tablet layer can not add a kid');
  assert.deepEqual(effective({ pinKids: ['name:yaml'] }, validate({ pinKids: ['name:house'] }, 'house'), {}).pinKids, ['name:house']);
});

test('arr.limits (I-043): good keys and whole numbers 0 to 4, 30 at most; house only', () => {
  const limits = (v: unknown, layer: 'house' | 'tablet' = 'house') => validate({ arr: { limits: v } }, layer).arr?.limits;
  assert.deepEqual(limits({ 'person.kai': 0, 'name:noor': 4, 'light.x': 2, 'name:ari': 5, 'name:jules': 1.5, 'name:tess': '2' }), { 'person.kai': 0, 'name:noor': 4 });
  assert.equal(limits({ 'name:ari': 5 }), undefined);
  assert.equal(Object.keys(limits(Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`name:kid-${i}`, 1])))!).length, 30);
  assert.equal(limits({ 'person.kai': 2 }, 'tablet'), undefined);
});

test('effective: hidePeople is the house’s hide list (YAML, then house); a tablet’s own list changes `hide` only (I-045)', () => {
  assert.deepEqual(effective({ hide: ['person.a'] }, {}, {}).hidePeople, ['person.a']);
  assert.deepEqual(effective({ hide: ['person.a'] }, { hide: ['person.b'] }, {}).hidePeople, ['person.b']);
  const t = effective({}, { hide: ['person.b'] }, { hide: ['light.x'] });
  assert.deepEqual([t.hide, t.hidePeople], [['light.x'], ['person.b']]);
  assert.deepEqual(effective({}, {}, { hide: ['person.a'] }).hidePeople, [], 'no list in YAML or house: nobody is hidden');
  assert.deepEqual(effective(undefined, {}, {}).hidePeople, []);
  assert.deepEqual(effective({ hidePeople: ['person.z'] }, {}, {}).hidePeople, [], 'a YAML hidePeople is ignored');
  for (const layer of ['house', 'tablet'] as const) assert.equal('hidePeople' in validate({ hidePeople: ['person.z'] }, layer), false, layer);
});

test('kidsToSave: nothing to write unless this sheet changed a kid control', () => {
  const from = { ...KIDS_DEFAULTS };
  assert.equal(kidsToSave(from, { ...from }, { ...from }), null);
  assert.equal(kidsToSave(from, { ...from }, { ...from, limit: 1 }), null, 'another admin tightened the limit: a folder Save leaves it');
});

test('kidsToSave: only the changed fields go on top of what is in force now', () => {
  const from = { ...KIDS_DEFAULTS };
  assert.deepEqual(kidsToSave(from, { ...from, find: false }, { ...from, limit: 1 }), { limit: 1, find: false, unrated: false });
  assert.deepEqual(kidsToSave(from, { ...from, limit: 3 }, { ...from }), { ...from, limit: 3 });
});

test('splitTags: named tags show, the rest are hidden, each in the app’s order', () => {
  const tags = [{ id: 1, label: 'a' }, { id: 2, label: 'b' }, { id: 3, label: 'c' }];
  const ids = (x: { shown: Array<{ id: number }>; hidden: Array<{ id: number }> }) => [x.shown.map((t) => t.id), x.hidden.map((t) => t.id)];
  const name = { name: 'N', mode: 'optional' };
  assert.deepEqual(ids(splitTags(tags, { 3: name, 1: name })), [[1, 3], [2]]);
  assert.deepEqual(ids(splitTags(tags, {})), [[], [1, 2, 3]], 'none named');
  assert.deepEqual(ids(splitTags(tags, undefined)), [[], [1, 2, 3]], 'no saved names at all');
  assert.deepEqual(ids(splitTags(tags, { 1: name, 2: name, 3: name })), [[1, 2, 3], []], 'all named');
  assert.deepEqual(ids(splitTags(tags, { 9: name })), [[], [1, 2, 3]], 'a saved name whose tag is gone');
  assert.deepEqual(ids(splitTags(undefined, { 1: name })), [[], []], 'no tags yet');
});

test('removedKids: person keys only; house only', () => {
  assert.deepEqual(validate({ removedKids: ['person.kai', 'person.kai', 'light.lamp', 7] }, 'house').removedKids, ['person.kai']);
  assert.equal(validate({ removedKids: ['person.kai'] }, 'tablet').removedKids, undefined);
  assert.deepEqual(effective({}, validate({ removedKids: ['person.kai'] }, 'house'), validate({ removedKids: [] }, 'tablet')).removedKids, ['person.kai'], 'a tablet can not clear it');
});

test('links (I-083): good ones kept, bad ones dropped, 30 at most; house only', () => {
  const good = { id: 'linkid01', from: 'name:kai', to: 'person.kai_example', pin: true };
  const bad = [{ ...good, id: 'x' }, { ...good, from: 'person.kai' }, { ...good, to: 'name:kai' }, { ...good, pin: 'yes' }, null, 'junk'];
  assert.deepEqual(validate({ links: [good, ...bad] }, 'house').links, [good]);
  assert.equal(validate({ links: [good] }, 'tablet').links, undefined);
  const many = Array.from({ length: 40 }, (_, i) => ({ ...good, id: `linkid${String(i).padStart(2, '0')}`, from: `name:kid-${i}` }));
  assert.deepEqual(validate({ links: many }, 'house').links!.map((l) => l.id)[0], 'linkid10', 'the newest 30');
});

test('hide keeps name-only person keys (I-082) and drops bad ones', () => {
  assert.deepEqual(validate({ hide: ['name:kai', 'name:', 'name:Kai B', 'person.sam'] }, 'house').hide, ['name:kai', 'person.sam']);
});

test('applyLinks: a name-only row becomes the person, without a double; effective() does it to a tablet’s own list', () => {
  const links = [{ id: 'linkid01', from: 'name:kai', to: 'person.kai_example', pin: true }];
  assert.deepEqual(applyLinks([{ name: 'Kai', color: '#123456' }, { name: 'Noor' }], links), [{ entity: 'person.kai_example', name: 'Kai', color: '#123456' }, { name: 'Noor' }]);
  assert.deepEqual(applyLinks([{ entity: 'person.kai_example' }, { name: 'Kai' }], links), [{ entity: 'person.kai_example', name: 'Kai' }]);
  const same = [{ name: 'Noor' }];
  assert.equal(applyLinks(same, links), same);
  assert.deepEqual(effective({}, { links }, { people: [{ name: 'Kai' }] }).people, [{ entity: 'person.kai_example', name: 'Kai' }]);
  assert.equal(effective({}, { links }, {}).people, undefined);
});

test('mergeSection with an undefined people or hide drops only that key (I-084)', () => {
  const tablet = { people: [{ name: 'Robin' }], hide: ['light.x'], lowBattery: 30, art: { diff: true, clock: false } };
  assert.deepEqual(mergeSection(tablet, { people: undefined }, 'tablet'), { hide: ['light.x'], lowBattery: 30, art: { diff: true, clock: false } });
  assert.deepEqual(mergeSection(tablet, { hide: undefined }, 'tablet'), { people: [{ name: 'Robin' }], lowBattery: 30, art: { diff: true, clock: false } });
});
