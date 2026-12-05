import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarItems, HOLIDAYS, layoutWeek, periodProgress } from '../apps/web/src/lib/core/calendar.ts';
import { createSeed } from '../apps/web/src/lib/core/seed.ts';
import { formatGroupOf } from '../apps/web/src/lib/documents.ts';

const item = (id, start, end, type = 'period') => ({ id, title: id, start, end, time: null, type, calendarId: 'mine', workId: null, done: false });

test('calendar: each work with a due day is one period from the day it opened to its due day', () => {
  const seed = createSeed();
  const items = calendarItems(seed, 'SCHOLARSHIP_OFFICER');
  const regional = items.find(entry => entry.id === 'period-work-seed-regional');
  assert.deepEqual([regional.start, regional.end, regional.type], ['2026-03-09', '2026-03-20', 'period']);
  assert.equal(items.filter(entry => entry.type === 'period').length, seed.works.length);
  assert.ok(items.some(entry => entry.type === 'deadline' && entry.start === '2026-03-20'));
  assert.equal(calendarItems(seed, 'STAFF').filter(entry => entry.type === 'task').length, 0);
});

test('calendar: an event with an end day becomes a period; one without stays a one-day entry', () => {
  const events = [
    { id: 'e1', workId: null, title: '출장', date: '2026-03-10', endDate: '2026-03-12', time: '09:00', kind: 'milestone', createdAt: '' },
    { id: 'e2', workId: null, title: '회의', date: '2026-03-10', time: '14:00', kind: 'meeting', createdAt: '' },
  ];
  const [trip, meeting] = calendarItems({ works: [], tasks: [], events }, 'SCHOLARSHIP_OFFICER');
  assert.deepEqual([trip.type, trip.end, trip.time], ['period', '2026-03-12', null]);
  assert.deepEqual([meeting.type, meeting.end, meeting.time], ['meeting', '2026-03-10', '14:00']);
});

test('calendar: a week lays periods first, keeps one lane per bar and cuts bars at the week edge', () => {
  // Week of Sunday 2026-03-15.
  const placements = layoutWeek([
    item('long', '2026-03-09', '2026-03-20'),
    item('short', '2026-03-16', '2026-03-17'),
    item('one', '2026-03-16', '2026-03-16', 'deadline'),
    item('next', '2026-03-21', '2026-03-24'),
    item('outside', '2026-03-01', '2026-03-02'),
  ], '2026-03-15');
  const by = Object.fromEntries(placements.map(entry => [entry.item.id, entry]));
  assert.equal(by.outside, undefined);
  assert.deepEqual([by.long.column, by.long.span, by.long.lane, by.long.fromBefore, by.long.toAfter], [0, 6, 0, true, false]);
  assert.deepEqual([by.short.column, by.short.span, by.short.lane], [1, 2, 1]);
  assert.equal(by.one.lane, 2);
  assert.deepEqual([by.next.column, by.next.span, by.next.lane, by.next.toAfter], [6, 1, 0, true]);
});

test('calendar: progress through a period and the 2026 holidays', () => {
  assert.deepEqual(periodProgress(item('p', '2026-03-09', '2026-03-20'), '2026-03-16'), { day: 8, total: 12, left: 4 });
  assert.equal(HOLIDAYS['2026-03-01'], '삼일절');
  assert.equal(HOLIDAYS['2026-03-02'], '대체공휴일');
});

test('documents: formats fall into writing, tables, PDF, pictures and the rest', () => {
  assert.equal(formatGroupOf('HWP'), 'doc');
  assert.equal(formatGroupOf('xlsx'), 'sheet');
  assert.equal(formatGroupOf('csv'), 'sheet');
  assert.equal(formatGroupOf('pdf'), 'pdf');
  assert.equal(formatGroupOf('jpeg'), 'image');
  assert.equal(formatGroupOf('zip'), 'other');
});
