"use client";

import { useMemo, useState } from 'react';
import { Button } from '@heroui/react';
import { addDays, formatDay, weekdayOf } from '@/lib/core/dates.ts';
import { Dialog, Icon, inputClass, PageHeader } from './ui';
import { useWorkspace } from './workspace-context';

type Entry = { id: string; title: string; time: string | null; type: 'deadline' | 'meeting' | 'milestone' | 'task'; workId: string | null };
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DOT: Record<Entry['type'], string> = { deadline: 'bg-danger', meeting: 'bg-accent', milestone: 'bg-accent/50', task: 'bg-muted' };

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
  const selectedEntries = (entries.get(selected) ?? []).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  const save = async () => {
    const result = await addEvent(form.title, form.date, form.time || null, null);
    if (result.ok) { setAdding(false); setForm({ title: '', date: selected, time: '' }); setError(''); setSelected(form.date); setMonth(form.date.slice(0, 7)); }
    else setError(result.error);
  };

  return (
    <>
      <PageHeader title="캘린더" meta={`${month.slice(0, 4)}년 ${Number(month.slice(5))}월`}
        actions={<>
          <Button isIconOnly variant="outline" aria-label="이전 달" onPress={() => shift(-1)}><Icon name="chevron" size={16} className="rotate-180" /></Button>
          <Button variant="outline" onPress={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>오늘</Button>
          <Button isIconOnly variant="outline" aria-label="다음 달" onPress={() => shift(1)}><Icon name="chevron" size={16} /></Button>
          <Button variant="primary" onPress={() => { setForm({ title: '', date: selected, time: '' }); setAdding(true); }}><Icon name="plus" size={16} />일정</Button>
        </>} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="grid grid-cols-7 border-b border-border text-center text-xs font-medium text-muted">
            {WEEKDAYS.map((day, index) => <div key={day} className={`py-2 ${index === 0 ? 'text-danger' : ''}`}>{day}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.slice(0, weeks * 7).map(day => {
              const items = entries.get(day) ?? [];
              const inMonth = day.startsWith(month);
              return (
                <button key={day} type="button" onClick={() => setSelected(day)} aria-label={`${formatDay(day)} 일정 ${items.length}건`} aria-pressed={selected === day}
                  className={`flex min-h-14 flex-col items-stretch gap-1 border-b border-r border-border/60 p-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent md:min-h-24 ${selected === day ? 'bg-accent-soft' : 'hover:bg-default/60'} ${inMonth ? '' : 'text-muted/50'}`}>
                  <span className={`tabular grid size-6 place-items-center self-start rounded-full text-xs ${day === today ? 'bg-accent font-bold text-accent-foreground' : ''}`}>{Number(day.slice(8))}</span>
                  <span className="hidden flex-col gap-0.5 md:flex">
                    {items.slice(0, 2).map(item => <span key={item.id} className="flex items-center gap-1 truncate text-[11px] leading-4"><span className={`size-1.5 shrink-0 rounded-full ${DOT[item.type]}`} /><span className="truncate">{item.title.split(' · ').pop()}</span></span>)}
                    {items.length > 2 && <span className="text-[11px] text-muted">+{items.length - 2}</span>}
                  </span>
                  <span className="flex gap-0.5 md:hidden">{items.slice(0, 3).map(item => <span key={item.id} className={`size-1.5 rounded-full ${DOT[item.type]}`} />)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <section className="rounded-xl border border-border bg-surface">
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">{formatDay(selected)}</h2>
          <ul>
            {selectedEntries.map(item => (
              <li key={item.id} className="border-b border-border/60 last:border-0">
                <button type="button" disabled={!item.workId} onClick={() => { if (item.workId) { setView('tasks'); openWork(item.workId); } }} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm enabled:hover:bg-default/60">
                  <span className={`size-2 shrink-0 rounded-full ${DOT[item.type]}`} />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  <span className="tabular shrink-0 text-xs text-muted">{item.time ?? (item.type === 'task' ? '카드' : '')}</span>
                </button>
              </li>
            ))}
            {!selectedEntries.length && <li className="px-4 py-8 text-center text-sm text-muted">일정이 없어요</li>}
          </ul>
        </section>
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
    </>
  );
}
