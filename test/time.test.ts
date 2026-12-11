import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clock, dayKey, dayLabel, dayOffset, hour24, since, zonedMidnight } from '../src/time.ts';

// GMT, plus a fixed UTC−7 zone (Etc/GMT+7) so the offset logic is exercised. Results must agree with Intl.
const TZ = 'Etc/GMT+7';
const offsetHours = (d: Date) => {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(d)) % 24;
  return ((h - d.getUTCHours() + 36) % 24) - 12;
};

test('clock and hour24 follow the house zone', () => {
  const d = new Date('2026-12-11T15:42:00Z');
  const local = (15 + offsetHours(d) + 24) % 24;
  assert.equal(hour24(d, TZ), local);
  assert.equal(clock(d, TZ).time, `${((local + 11) % 12) + 1}:42`);
  assert.equal(clock(d, TZ).ampm, local < 12 ? 'am' : 'pm');
});

test('zonedMidnight is midnight in the house zone', () => {
  for (const day of ['2026-03-01', '2026-07-15', '2026-12-17']) {
    const m = zonedMidnight(day, TZ);
    assert.equal(dayKey(m, TZ), day);
    assert.equal(hour24(m, TZ), 0);
    assert.equal(new Intl.DateTimeFormat('en-US', { timeZone: TZ, minute: 'numeric' }).format(m), '0');
  }
});

test('GMT: the clock and day are UTC\'s', () => {
  const d = new Date('2026-12-11T15:42:00Z');
  assert.equal(hour24(d, 'Etc/GMT'), 15);
  assert.equal(dayKey(d, 'Etc/GMT'), '2026-12-11');
  assert.equal(zonedMidnight('2026-12-11', 'Etc/GMT').toISOString(), '2026-12-11T00:00:00.000Z');
});

test('an evening at UTC−7 is still "today" though UTC has moved on', () => {
  const now = new Date('2026-12-11T03:55:00Z'); // Dec 10, 8:55 pm at UTC−7
  assert.equal(dayKey(now, TZ), '2026-12-10');
  assert.equal(dayOffset(zonedMidnight('2026-12-10', TZ), now, TZ), 0);
  assert.equal(dayLabel(zonedMidnight('2026-12-11', TZ), now, TZ), 'Tomorrow');
  assert.equal(dayOffset(zonedMidnight('2026-12-17', TZ), now, TZ), 7);
});

test('since() reads naturally', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  assert.equal(since('2026-12-11T11:59:40Z', now, TZ), 'just now');
  assert.equal(since('2026-12-11T11:42:00Z', now, TZ), 'for 18 min');
  assert.equal(since('2026-12-11T09:00:00Z', now, TZ), 'for 3 h');
  assert.match(since('2026-12-08T12:00:00Z', now, TZ), /^since \w{3}$/);
});

test('calendar days: weeks start Sunday, months fill whole weeks', async () => {
  const t = await import('../src/time.ts');
  assert.equal(t.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(t.weekday('2026-12-11'), 5); // a Friday
  assert.equal(t.weekStart('2026-12-11'), '2026-12-06');
  assert.equal(t.monthStart('2026-12-11', 1), '2027-01-01');
  assert.equal(t.monthStart('2026-01-31', -1), '2025-12-01');
  const g = t.monthGrid('2026-12-11');
  assert.equal(g[0][0], '2026-11-29');
  assert.equal(g.at(-1)!.at(-1), '2027-01-02');
  assert.ok(g.every((w) => w.length === 7));
  assert.equal(t.monthLabel('2026-12-11'), 'December 2026');
  assert.deepEqual(t.rangeDays('3days', '2026-12-30'), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.equal(t.rangeDays('month', '2026-12-11').length, 35);
});
