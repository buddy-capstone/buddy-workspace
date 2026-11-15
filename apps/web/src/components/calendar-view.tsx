"use client";

import { useMemo, useState } from 'react';
import { Button } from '@heroui/react';
import { addDays, diffDays, dueLabel, formatDay, weekdayOf } from '@/lib/core/dates.ts';
import { Dialog, Icon, inputClass } from './ui';
import { useWorkspace } from './workspace-context';

/*
 * Month calendar in the usual calendar-app shape: a ruled grid, the day number
 * in the corner, each entry as a short bar. The chosen day's agenda sits on the right.
 */

type Entry = { id: string; title: string; time: string | null; type: 'deadline' | 'meeting' | 'milestone' | 'task'; workId: string | null };
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const TYPE_LABELS: Record<Entry['type'], string> = { deadline: '마감', meeting: '회의', milestone: '일정', task: '할 일' };
/** Bar look per kind: a meeting is solid, a deadline is marked red, the rest are quiet. */
const BAR: Record<Entry['type'], string> = {
  meeting: 'bg-accent text-accent-foreground',
  deadline: 'border-l-2 border-danger bg-danger/8 text-danger',
  milestone: 'bg-stat text-accent',
  task: 'bg-block-strong text-foreground/70',
};
const DOT: Record<Entry['type'], string> = { deadline: 'bg-danger', meeting: 'bg-accent', milestone: 'bg-accent/45', task: 'bg-control-hover' };

export function CalendarView() {
  const { data, today, role, addEvent, setView, openWork } = useWorkspace();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: '', date: today, time: '' });
  const [error, setError] = useState('');

  const entries = useMemo(() => {
    const map = new Map<string, Entry[]>();
    const push = (date: string, entry: Entry) => map.set(date, [...(map.get(date) ?? []), entry]);
    for (const event of data.events) push(event.date, { id: event.id, title: event.title, time: event.time, type: event.kind, workId: event.workId });
    for (const task of data.tasks) if (task.dueDate && task.status !== 'done' && task.ownerRole === role) push(task.dueDate, { id: task.id, title: task.title, time: null, type: 'task', workId: task.workId });
    return map;
  }, [data.events, data.tasks, role]);

  const first = `${month}-01`;
  const start = addDays(first, -weekdayOf(first));
  const days = Array.from({ length: 42 }, (_, index) => addDays(start, index));
  const weeks = days.slice(35).some(day => day.startsWith(month)) ? 6 : 5;
  const shift = (delta: number) => {
    const [year, value] = month.split('-').map(Number);
    setMonth(new Date(Date.UTC(year, value - 1 + delta, 1)).toISOString().slice(0, 7));
  };
  const sortEntries = (list: Entry[]) => [...list].sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  const selectedEntries = sortEntries(entries.get(selected) ?? []);
  const upcoming = [...entries.entries()].filter(([date]) => date > selected && diffDays(today, date) >= 0).sort(([a], [b]) => a.localeCompare(b)).slice(0, 5);
  const open = (entry: Entry) => { if (entry.workId) { setView('tasks'); openWork(entry.workId); } };
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title ?? '';
  const save = async () => {
    const result = await addEvent(form.title, form.date, form.time || null, null);
    if (result.ok) { setAdding(false); setForm({ title: '', date: selected, time: '' }); setError(''); setSelected(form.date); setMonth(form.date.slice(0, 7)); }
    else setError(result.error);
  };

  return (
    <div data-view="calendar" className="grid grid-cols-1 gap-5 lg:h-[calc(100dvh-72px)] lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
        <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <Button size="sm" variant="outline" onPress={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>오늘</Button>
          <Button isIconOnly size="sm" variant="ghost" aria-label="이전 달" onPress={() => shift(-1)}><Icon name="chevron" size={16} className="rotate-180" /></Button>
          <Button isIconOnly size="sm" variant="ghost" aria-label="다음 달" onPress={() => shift(1)}><Icon name="chevron" size={16} /></Button>
          <h1 className="tabular ml-1 text-xl font-semibold">{month.slice(0, 4)}년 {Number(month.slice(5))}월</h1>
          <Button size="sm" variant="primary" className="ml-auto" onPress={() => { setForm({ title: '', date: selected, time: '' }); setAdding(true); }}><Icon name="plus" size={16} />일정</Button>
        </header>
        <div className="grid grid-cols-7 border-b border-border text-xs font-medium text-muted">
          {WEEKDAYS.map((day, index) => <div key={day} className={`px-2 py-1.5 ${index === 0 ? 'text-danger' : ''}`}>{day}</div>)}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-7" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
          {days.slice(0, weeks * 7).map((day, index) => {
            const items = sortEntries(entries.get(day) ?? []);
            const inMonth = day.startsWith(month);
            return (
              <button key={day} type="button" onClick={() => setSelected(day)} aria-label={`${formatDay(day)} 일정 ${items.length}건`} aria-pressed={selected === day}
                className={`flex min-h-16 flex-col items-stretch gap-0.5 overflow-hidden border-border p-1 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent md:min-h-24 ${index % 7 ? 'border-l' : ''} ${index >= 7 ? 'border-t' : ''} ${selected === day ? 'bg-stat/70' : 'hover:bg-block'} ${inMonth ? '' : 'bg-block/60 text-muted/60'}`}>
                <span className={`tabular grid size-6 shrink-0 place-items-center rounded-full text-xs ${day === today ? 'bg-accent font-semibold text-accent-foreground' : index % 7 === 0 && inMonth ? 'text-danger' : ''}`}>{Number(day.slice(8))}</span>
                <span className="hidden min-h-0 flex-col gap-0.5 md:flex">
                  {items.slice(0, 3).map(item => (
                    <span key={item.id} className={`truncate rounded px-1.5 text-[11px] font-medium leading-[18px] ${BAR[item.type]}`}>{item.time ? `${item.time} ` : ''}{item.title.split(' · ').pop()}</span>
                  ))}
                  {items.length > 3 && <span className="px-1.5 text-[11px] text-muted">+{items.length - 3}</span>}
                </span>
                <span className="flex gap-0.5 px-1 md:hidden">{items.slice(0, 3).map(item => <span key={item.id} className={`size-1.5 rounded-full ${DOT[item.type]}`} />)}</span>
              </button>
            );
          })}
        </div>
      </section>

      <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface">
        <header className="border-b border-border px-5 py-4">
          <p className="text-xs text-muted">{selected === today ? '오늘' : dueLabel(selected, today)}</p>
          <h2 className="text-lg font-semibold">{formatDay(selected)}</h2>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul className="p-2">
            {selectedEntries.map(item => <EntryRow key={item.id} entry={item} work={workTitle(item.workId)} onOpen={open} />)}
            {!selectedEntries.length && <li className="px-3 py-6 text-sm text-muted">일정이 없어요</li>}
          </ul>
          {upcoming.length > 0 && (
            <div className="border-t border-border p-2">
              <p className="px-3 pb-1 pt-2 text-xs font-medium text-muted">이후</p>
              {upcoming.map(([date, list]) => (
                <div key={date}>
                  <button type="button" onClick={() => { setSelected(date); setMonth(date.slice(0, 7)); }} className="tabular flex h-8 w-full items-center justify-between rounded-lg px-3 text-xs font-medium outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
                    <span>{formatDay(date)}</span><span className="text-muted">{dueLabel(date, today)}</span>
                  </button>
                  <ul>{sortEntries(list).map(item => <EntryRow key={item.id} entry={item} work="" onOpen={open} />)}</ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      <Dialog title="일정 추가" open={adding} onClose={() => setAdding(false)} size="sm"
        footer={<><Button variant="tertiary" onPress={() => setAdding(false)}>취소</Button><Button variant="primary" isDisabled={!form.title.trim() || !form.date} onPress={() => void save()}>추가</Button></>}>
        <div className="flex flex-col gap-3">
          <input aria-label="일정 이름" autoFocus placeholder="일정 이름" maxLength={80} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} className={inputClass} />
          <div className="grid grid-cols-2 gap-2">
            <input aria-label="날짜" type="date" value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} className={inputClass} />
            <input aria-label="시간" type="time" value={form.time} onChange={event => setForm({ ...form, time: event.target.value })} className={inputClass} />
          </div>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
      </Dialog>
    </div>
  );
}

function EntryRow({ entry, work, onOpen }: { entry: Entry; work: string; onOpen: (entry: Entry) => void }) {
  return (
    <li>
      <button type="button" disabled={!entry.workId} onClick={() => onOpen(entry)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left text-sm outline-none transition-colors enabled:hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent">
        <span className={`h-8 w-1 shrink-0 rounded-full ${DOT[entry.type]}`} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{entry.title.split(' · ').pop()}</span>
          {work && <span className="block truncate text-xs text-muted">{work}</span>}
        </span>
        <span className="tabular shrink-0 text-xs text-muted">{entry.time ?? TYPE_LABELS[entry.type]}</span>
      </button>
    </li>
  );
}
