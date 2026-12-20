import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createData, eventToFields, fieldsError, updateMessage, type EventFields } from '../src/model.ts';
import { hhmm, zonedIso, zonedMidnight } from '../src/time.ts';
import type { CalEvent } from '../src/types.ts';

const TZ = 'Etc/GMT+7'; // fixed UTC−7
const NY = 'America/New_York'; // has DST

const timed: CalEvent = {
  calendar: 'calendar.family', summary: 'Swim', allDay: false, uid: 'u1',
  start: new Date('2026-12-17T22:30:00Z'), end: new Date('2026-12-17T23:30:00Z'), location: 'Pool',
};

test('zonedIso carries the house offset, DST included', () => {
  assert.equal(zonedIso('2026-12-17', '15:30', TZ), '2026-12-17T15:30:00-07:00');
  assert.equal(zonedIso('2026-12-17', '09:00', NY), '2026-12-17T09:00:00-05:00');
  assert.equal(zonedIso('2026-07-04', '09:00', NY), '2026-07-04T09:00:00-04:00');
  assert.equal(zonedIso('2026-12-17', '09:00', 'UTC'), '2026-12-17T09:00:00+00:00');
  assert.equal(new Date(zonedIso('2026-07-04', '09:00', NY)).toISOString(), '2026-07-04T13:00:00.000Z');
  assert.equal(hhmm(new Date('2026-12-17T22:30:00Z'), TZ), '15:30');
});

test('a timed event maps to the form and back', () => {
  const f = eventToFields(timed, TZ);
  assert.deepEqual([f.date, f.endDate, f.start, f.end, f.allDay, f.location, f.notes], ['2026-12-17', '2026-12-17', '15:30', '16:30', false, 'Pool', '']);
  const m = updateMessage(timed, { ...f, title: 'Swim lessons', notes: 'Goggles' }, TZ);
  assert.deepEqual(m, {
    type: 'calendar/event/update', entity_id: 'calendar.family', uid: 'u1',
    event: { summary: 'Swim lessons', dtstart: '2026-12-17T15:30:00-07:00', dtend: '2026-12-17T16:30:00-07:00', location: 'Pool', description: 'Goggles' },
  });
});

test('one-day all-day: HA end is exclusive; the form shows the same day', () => {
  const ev: CalEvent = { calendar: 'calendar.family', summary: 'No school', allDay: true, uid: 'u2',
    start: zonedMidnight('2026-12-18', TZ), end: zonedMidnight('2026-12-19', TZ) };
  const f = eventToFields(ev, TZ);
  assert.equal(f.date, '2026-12-18');
  assert.equal(f.endDate, '2026-12-18');
  const e = updateMessage(ev, f, TZ).event as Record<string, string>;
  assert.equal(e.dtstart, '2026-12-18');
  assert.equal(e.dtend, '2026-12-19');
});

test('multi-day all-day keeps its span', () => {
  const ev: CalEvent = { calendar: 'calendar.family', summary: 'Camp', allDay: true, uid: 'u3',
    start: zonedMidnight('2026-12-21', TZ), end: zonedMidnight('2026-12-24', TZ) };
  const f = eventToFields(ev, TZ);
  assert.equal(f.endDate, '2026-12-23');
  const e = updateMessage(ev, f, TZ).event as Record<string, string>;
  assert.deepEqual([e.dtstart, e.dtend], ['2026-12-21', '2026-12-24']);
  assert.deepEqual(createData(f), { summary: 'Camp', start_date: '2026-12-21', end_date: '2026-12-24' });
});

test('an occurrence edit changes that one only: recurrence_id, never rrule or range', () => {
  const ev: CalEvent = { ...timed, recurrenceId: '20261217T223000Z', description: 'old note' };
  const m = updateMessage(ev, { ...eventToFields(ev, TZ), notes: '' }, TZ);
  assert.equal(m.recurrence_id, '20261217T223000Z');
  assert.ok(!('recurrence_range' in m));
  assert.ok(!('rrule' in (m.event as object)));
  assert.equal((m.event as Record<string, string>).description, '', 'a cleared note is sent empty, so it clears');
});

test('no recurrence_id for a one-off; empty optional fields stay out', () => {
  const ev: CalEvent = { ...timed, location: undefined };
  const m = updateMessage(ev, eventToFields(ev, TZ), TZ);
  assert.ok(!('recurrence_id' in m));
  assert.ok(!('location' in (m.event as object)) && !('description' in (m.event as object)));
});

test('create sends notes as description', () => {
  const f: EventFields = { title: ' Picnic ', calendar: 'c', allDay: false, date: '2026-12-17', endDate: '2026-12-17', start: '10:00', end: '11:30', location: '', notes: ' Bring a blanket ' };
  assert.deepEqual(createData(f), { summary: 'Picnic', description: 'Bring a blanket', start_date_time: '2026-12-17 10:00:00', end_date_time: '2026-12-17 11:30:00' });
});

test('form checks', () => {
  const ok: EventFields = { title: 'x', calendar: 'c', allDay: false, date: '2026-12-17', endDate: '2026-12-17', start: '10:00', end: '11:00', location: '', notes: '' };
  assert.equal(fieldsError(ok), '');
  assert.match(fieldsError({ ...ok, title: ' ' }), /name/);
  assert.match(fieldsError({ ...ok, end: '10:00' }), /after/);
  assert.equal(fieldsError({ ...ok, endDate: '2026-12-18', end: '01:00' }), '', 'overnight across days is fine');
  assert.match(fieldsError({ ...ok, allDay: true, endDate: '2026-12-16' }), /before/);
  assert.match(fieldsError({ ...ok, notes: 'a'.repeat(1001) }), /1000/);
});
