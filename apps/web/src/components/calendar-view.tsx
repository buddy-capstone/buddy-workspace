"use client";

import { useMemo, useState } from 'react';
import { Button } from '@heroui/react';
import { addDays, diffDays, dueLabel, formatDay, weekdayOf } from '@/lib/core/dates.ts';
import { Dialog, Icon, inputClass, Panel } from './ui';
import { useWorkspace } from './workspace-context';

type Entry = { id: string; title: string; time: string | null; type: 'deadline' | 'meeting' | 'milestone' | 'task'; workId: string | null };
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DOT: Record<Entry['type'], string> = { deadline: 'bg-danger', meeting: 'bg-accent', milestone: 'bg-accent/45', task: 'bg-muted' };
const TYPE_LABELS: Record<Entry['type'], string> = { deadline: '마감', meeting: '회의', milestone: '일정', task: '카드' };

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
    const next = new Date(Date.UTC(year, value - 1 + delta, 1));
    setMonth(next.toISOString().slice(0, 7));
  };
  const sortEntries = (list: Entry[]) => [...list].sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  const selectedEntries = sortEntries(entries.get(selected) ?? []);
  const upcoming = [...entries.entries()].filter(([date]) => date > selected && diffDays(today, date) >= 0).sort(([a], [b]) => a.localeCompare(b)).slice(0, 6);
  const open = (entry: Entry) => { if (entry.workId) { setView('tasks'); openWork(entry.workId); } };
  const save = async () => {
    const result = await addEvent(form.title, form.date, form.time || null, null);
    if (result.ok) { setAdding(false); setForm({ title: '', date: selected, time: '' }); setError(''); setSelected(form.date); setMonth(form.date.slice(0, 7)); }
    else setError(result.error);
  };

  return (
    <div data-view="calendar" className="grid grid-cols-1 gap-4 lg:h-[calc(100dvh-72px)] lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="flex min-h-0 flex-col overflow-hidden rounded-3xl bg-surface shadow-soft">
        <header className="flex flex-wrap items-center gap-2 p-4 pl-6">
          <h1 className="tabular text-xl font-semibold">{month.slice(0, 4)}년 {Number(month.slice(5))}월</h1>
          <div className="ml-auto flex items-center gap-1">
            <Button isIconOnly size="sm" variant="ghost" aria-label="이전 달" onPress={() => shift(-1)}><Icon name="chevron" size={16} className="rotate-180" /></Button>
            <Button size="sm" variant="outline" onPress={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>오늘</Button>
            <Button isIconOnly size="sm" variant="ghost" aria-label="다음 달" onPress={() => shift(1)}><Icon name="chevron" size={16} /></Button>
            <Button size="sm" variant="primary" className="ml-2" onPress={() => { setForm({ title: '', date: selected, time: '' }); setAdding(true); }}><Icon name="plus" size={16} />일정</Button>
          </div>
        </header>
        <div className="grid grid-cols-7 px-3 text-center text-xs font-medium text-muted">
          {WEEKDAYS.map((day, index) => <div key={day} className={`pb-2 ${index === 0 ? 'text-danger' : ''}`}>{day}</div>)}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-7 gap-1 px-3 pb-3" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
          {days.slice(0, weeks * 7).map(day => {
            const items = sortEntries(entries.get(day) ?? []);
            const inMonth = day.startsWith(month);
            return (
              <button key={day} type="button" onClick={() => setSelected(day)} aria-label={`${formatDay(day)} 일정 ${items.length}건`} aria-pressed={selected === day}
                className={`flex min-h-14 flex-col items-stretch gap-1 overflow-hidden rounded-lg p-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent md:min-h-20 ${selected === day ? 'bg-stat' : inMonth ? 'bg-block hover:bg-stat' : 'hover:bg-block'} ${inMonth ? '' : 'text-muted/50'}`}>
                <span className={`tabular grid size-6 shrink-0 place-items-center self-start rounded-full text-xs font-medium ${day === today ? 'bg-accent text-accent-foreground' : selected === day ? 'text-accent' : ''}`}>{Number(day.slice(8))}</span>
                <span className="hidden min-h-0 flex-col gap-0.5 md:flex">
                  {items.slice(0, 3).map(item => <span key={item.id} className="flex items-center gap-1 truncate text-xs leading-4"><span className={`size-1.5 shrink-0 rounded-full ${DOT[item.type]}`} /><span className="truncate">{item.title.split(' · ').pop()}</span></span>)}
                  {items.length > 3 && <span className="text-xs text-muted">+{items.length - 3}</span>}
                </span>
                <span className="flex gap-0.5 md:hidden">{items.slice(0, 3).map(item => <span key={item.id} className={`size-1.5 rounded-full ${DOT[item.type]}`} />)}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="flex min-h-0 flex-col gap-4">
        <Panel title={formatDay(selected)} count={selectedEntries.length}>
          <ul>
            {selectedEntries.map(item => <EntryRow key={item.id} entry={item} onOpen={open} />)}
            {!selectedEntries.length && <li className="px-4 py-6 text-center text-sm text-muted">일정이 없어요</li>}
          </ul>
        </Panel>
        <Panel title="이후 일정" className="min-h-0 flex-1" bodyClassName="overflow-y-auto">
          <ol>
            {upcoming.map(([date, list]) => (
              <li key={date} className="py-1">
                <button type="button" onClick={() => { setSelected(date); setMonth(date.slice(0, 7)); }} className="tabular flex h-8 w-full items-center justify-between rounded-full px-4 text-xs font-semibold text-muted outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent">
                  <span>{formatDay(date)}</span><span className="text-accent">{dueLabel(date, today)}</span>
                </button>
                <ul>{sortEntries(list).map(item => <EntryRow key={item.id} entry={item} onOpen={open} compact />)}</ul>
              </li>
            ))}
            {!upcoming.length && <li className="px-3 py-6 text-center text-sm text-muted">이후 일정이 없어요</li>}
          </ol>
        </Panel>
      </div>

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

function EntryRow({ entry, onOpen, compact = false }: { entry: Entry; onOpen: (entry: Entry) => void; compact?: boolean }) {
  return (
    <li>
      <button type="button" disabled={!entry.workId} onClick={() => onOpen(entry)} className={`flex w-full items-center gap-3 rounded-full px-4 text-left text-sm outline-none transition-colors enabled:hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent ${compact ? 'min-h-9' : 'min-h-11'}`}>
        <span className={`size-2 shrink-0 rounded-full ${DOT[entry.type]}`} />
        <span className="min-w-0 flex-1 truncate font-medium">{entry.title.split(' · ').pop()}</span>
        <span className="tabular shrink-0 text-xs text-muted">{entry.time ?? TYPE_LABELS[entry.type]}</span>
      </button>
    </li>
  );
}
