/**
 * Calendar model for the month view: what goes on the calendar, which colour
 * calendar it belongs to, and how bars that run over several days are laid out
 * in a week row (a period is one bar from its first to its last day, the way
 * a talk-style calendar draws a trip). Pure functions; the screen only draws.
 */
import { addDays, diffDays } from './dates.ts';
import type { CalendarEvent, RoleCode, TaskCard, Work } from './types.ts';

export type ItemType = 'period' | 'deadline' | 'meeting' | 'milestone' | 'task';

export interface CalendarItem {
  id: string;
  title: string;
  /** First and last day, both included. Equal for a one-day item. */
  start: string;
  end: string;
  time: string | null;
  type: ItemType;
  /** Colour calendar it belongs to: a work id, or `mine` for entries not tied to a work. */
  calendarId: string;
  workId: string | null;
  done: boolean;
}

export interface Tone { solid: string; soft: string; text: string }

/** Calendar colours, kept inside BUDDY's palette: blue first, then calm tones. Red is kept for deadlines and holidays. */
export const TONES: Tone[] = [
  { solid: '#3182f6', soft: '#e8f3ff', text: '#1b64da' },
  { solid: '#03a86b', soft: '#e6f7ef', text: '#028a58' },
  { solid: '#e8730c', soft: '#fff2e5', text: '#b85a08' },
  { solid: '#1aa3d9', soft: '#e5f6fd', text: '#0b7fad' },
  { solid: '#5b6af0', soft: '#eef0fe', text: '#4350d4' },
  { solid: '#c99400', soft: '#fff8db', text: '#8f6a00' },
  { solid: '#4e5968', soft: '#f2f4f6', text: '#333d4b' },
];
export const MINE_TONE: Tone = { solid: '#6b7684', soft: '#f2f4f6', text: '#4e5968' };
export const DEADLINE_TONE: Tone = { solid: '#f04452', soft: '#fff0f1', text: '#e42939' };

/** 2026 public holidays in Korea (substitute days included). */
export const HOLIDAYS: Record<string, string> = {
  '2026-01-01': '신정', '2026-02-16': '설날 연휴', '2026-02-17': '설날', '2026-02-18': '설날 연휴',
  '2026-03-01': '삼일절', '2026-03-02': '대체공휴일', '2026-05-05': '어린이날', '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일',
  '2026-06-03': '지방선거', '2026-06-06': '현충일', '2026-08-15': '광복절', '2026-08-17': '대체공휴일',
  '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴', '2026-10-03': '개천절', '2026-10-05': '대체공휴일',
  '2026-10-09': '한글날', '2026-12-25': '성탄절',
};

const dayOf = (at: string) => at.slice(0, 10);

/**
 * Everything the calendar can show: each work as a period from the day it was
 * opened to its due day, the events (one day or a span), and the role's open tasks.
 */
export function calendarItems(data: { works: Work[]; events: CalendarEvent[]; tasks: TaskCard[] }, role: RoleCode): CalendarItem[] {
  const items: CalendarItem[] = [];
  for (const work of data.works) {
    if (!work.dueDate) continue;
    const start = dayOf(work.createdAt);
    items.push({ id: `period-${work.id}`, title: work.title, start: start <= work.dueDate ? start : work.dueDate, end: work.dueDate, time: null, type: 'period', calendarId: work.id, workId: work.id, done: work.closedAt !== null });
  }
  for (const event of data.events) {
    const end = event.endDate && event.endDate > event.date ? event.endDate : event.date;
    const span = end !== event.date;
    items.push({ id: event.id, title: event.title.split(' · ').pop() || event.title, start: event.date, end, time: span ? null : event.time, type: span ? 'period' : event.kind, calendarId: event.workId ?? 'mine', workId: event.workId, done: false });
  }
  for (const task of data.tasks) {
    if (!task.dueDate || task.ownerRole !== role) continue;
    items.push({ id: task.id, title: task.title, start: task.dueDate, end: task.dueDate, time: null, type: 'task', calendarId: task.workId ?? 'mine', workId: task.workId, done: task.status === 'done' });
  }
  return items;
}

const TYPE_ORDER: Record<ItemType, number> = { period: 0, deadline: 1, meeting: 2, milestone: 3, task: 4 };

/** Order inside a day or a week: long spans first, then deadlines, timed entries, the rest. */
export function compareItems(a: CalendarItem, b: CalendarItem): number {
  const spanA = diffDays(a.start, a.end); const spanB = diffDays(b.start, b.end);
  if ((spanA > 0) !== (spanB > 0)) return spanA > 0 ? -1 : 1;
  if (spanA > 0) return a.start.localeCompare(b.start) || spanB - spanA || a.title.localeCompare(b.title, 'ko');
  return TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || (a.time ?? '99').localeCompare(b.time ?? '99') || a.title.localeCompare(b.title, 'ko');
}

export const covers = (item: CalendarItem, day: string) => item.start <= day && day <= item.end;

export interface Placement {
  item: CalendarItem;
  /** Column of the first visible day (0 = Sunday) and how many days the bar covers in this week. */
  column: number;
  span: number;
  lane: number;
  /** The item started before this week / goes on after it, so the bar's edge is cut. */
  fromBefore: boolean;
  toAfter: boolean;
}

/** Lays one week's items into lanes so that no two bars overlap; every bar keeps one lane for the whole week. */
export function layoutWeek(items: CalendarItem[], weekStart: string): Placement[] {
  const weekEnd = addDays(weekStart, 6);
  const lanes: boolean[][] = [];
  const placements: Placement[] = [];
  for (const item of items.filter(entry => entry.start <= weekEnd && entry.end >= weekStart).sort(compareItems)) {
    const first = item.start < weekStart ? weekStart : item.start;
    const last = item.end > weekEnd ? weekEnd : item.end;
    const column = diffDays(weekStart, first);
    const span = diffDays(first, last) + 1;
    let lane = 0;
    while (lanes[lane]?.slice(column, column + span).some(Boolean)) lane++;
    lanes[lane] ??= Array(7).fill(false);
    for (let day = column; day < column + span; day++) lanes[lane][day] = true;
    placements.push({ item, column, span, lane, fromBefore: item.start < weekStart, toAfter: item.end > weekEnd });
  }
  return placements;
}

/** How far into a period a day is: day n of total, and the days left to its end. */
export function periodProgress(item: CalendarItem, day: string): { day: number; total: number; left: number } {
  const total = diffDays(item.start, item.end) + 1;
  return { day: Math.min(total, Math.max(0, diffDays(item.start, day) + 1)), total, left: diffDays(day, item.end) };
}
