"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { calendarItems, compareItems, covers, DEADLINE_TONE, HOLIDAYS, layoutWeek, MINE_TONE, periodProgress, TONES, type CalendarItem, type ItemType, type Tone } from '@/lib/core/calendar.ts';
import { addDays, diffDays, dueLabel, formatDay, weekdayOf } from '@/lib/core/dates.ts';
import type { EventKind } from '@/lib/core/types.ts';
import { Checkbox, Dialog, Icon, inputClass, Segmented } from './ui';
import { useWorkspace } from './workspace-context';

/*
 * Talk-calendar layout inside BUDDY's colours: one white panel split by lines.
 * Left: a small month and the colour calendars (one per work, plus 내 일정)
 * that switch on and off. Middle: the month, where a work's whole period and
 * any multi-day event is one continuous bar across the days it covers, and
 * one-day entries sit under it as a dot and a title. 기간표 lays the month's
 * periods out as rows. Right: the chosen day, or the chosen entry.
 */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const TYPE_LABELS: Record<ItemType, string> = { period: '기간', deadline: '마감', meeting: '회의', milestone: '일정', task: '할 일' };
type Shown = 'period' | 'deadline' | 'event' | 'task';
const SHOWN: { id: Shown; label: string }[] = [{ id: 'period', label: '업무 기간' }, { id: 'deadline', label: '마감' }, { id: 'event', label: '회의·일정' }, { id: 'task', label: '내 할 일' }];
const shownOf = (type: ItemType): Shown => (type === 'meeting' || type === 'milestone' ? 'event' : type);
const HEAD = 28; // day number row inside a week
const LANE = 22; // one bar and its gap
const MORE = 18; // "+n" line
const short = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
const monthLabel = (month: string) => `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;
const shiftMonth = (month: string, delta: number) => { const [year, value] = month.split('-').map(Number); return new Date(Date.UTC(year, value - 1 + delta, 1)).toISOString().slice(0, 7); };
const monthDays = (month: string) => { const first = `${month}-01`; const start = addDays(first, -weekdayOf(first)); return Array.from({ length: 42 }, (_, index) => addDays(start, index)); };

export function CalendarView() {
  const { data, today, role, addEvent, setView, openWork } = useWorkspace();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [mode, setMode] = useState<'month' | 'timeline'>('month');
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [shown, setShown] = useState<Set<Shown>>(() => new Set(SHOWN.map(item => item.id)));
  const [holidays, setHolidays] = useState(true);
  const [adding, setAdding] = useState(false);

  /** Colour calendars: every work, oldest first, then entries tied to no work. */
  const calendars = useMemo(() => {
    const works = [...data.works].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const map = new Map<string, { id: string; name: string; tone: Tone; closed: boolean }>();
    works.forEach((work, index) => map.set(work.id, { id: work.id, name: work.title, tone: TONES[index % TONES.length], closed: work.closedAt !== null }));
    map.set('mine', { id: 'mine', name: '내 일정', tone: MINE_TONE, closed: false });
    return map;
  }, [data.works]);
  const toneOf = (item: CalendarItem) => (item.type === 'deadline' ? DEADLINE_TONE : calendars.get(item.calendarId)?.tone ?? MINE_TONE);

  const all = useMemo(() => calendarItems(data, role), [data, role]);
  const items = useMemo(() => all.filter(item => !hidden.has(item.calendarId) && shown.has(shownOf(item.type))), [all, hidden, shown]);
  const focus = all.find(item => item.id === focusId) ?? null;

  const pick = (day: string) => { setSelected(day); setFocusId(null); if (!day.startsWith(month)) setMonth(day.slice(0, 7)); };
  const choose = (item: CalendarItem, day?: string) => { setFocusId(item.id); if (day) setSelected(day); };
  const openWorkPage = (id: string) => { setView('tasks'); openWork(id); };
  const toggle = <T,>(set: Set<T>, value: T) => { const next = new Set(set); if (next.has(value)) next.delete(value); else next.add(value); return next; };

  return (
    <div data-view="calendar" className="flex flex-col overflow-hidden ios-card lg:h-[calc(100dvh-72px)] lg:flex-row">
      {/* Left: small month and colour calendars */}
      <aside aria-label="캘린더 목록" className="hidden w-60 shrink-0 flex-col overflow-y-auto border-r border-[var(--line)] lg:flex">
        <MiniMonth today={today} selected={selected} onPick={pick} />
        <div className="flex flex-col gap-4 border-t border-border px-3 py-4">
          <CalendarGroup title="업무 캘린더" count={[...calendars.values()].filter(item => item.id !== 'mine').length}>
            {[...calendars.values()].filter(item => item.id !== 'mine').map(item => (
              <ColorCheck key={item.id} label={item.name} tone={item.tone} checked={!hidden.has(item.id)} faded={item.closed} onChange={() => setHidden(toggle(hidden, item.id))} />
            ))}
            <ColorCheck label="내 일정" tone={MINE_TONE} checked={!hidden.has('mine')} onChange={() => setHidden(toggle(hidden, 'mine'))} />
          </CalendarGroup>
          <CalendarGroup title="표시할 것">
            {SHOWN.map(item => <ColorCheck key={item.id} label={item.label} tone={item.id === 'deadline' ? DEADLINE_TONE : MINE_TONE} checked={shown.has(item.id)} onChange={() => setShown(toggle(shown, item.id))} />)}
          </CalendarGroup>
          <CalendarGroup title="구독 캘린더">
            <ColorCheck label="대한민국 공휴일" tone={DEADLINE_TONE} checked={holidays} onChange={() => setHolidays(!holidays)} />
          </CalendarGroup>
        </div>
      </aside>

      {/* Middle: the month */}
      <section aria-label="달력" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-3">
          <div className="flex items-center rounded-md border border-[var(--line)]">
            <button type="button" aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))} className="grid size-8 place-items-center text-muted outline-none hover:bg-block hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"><Icon name="chevron" size={14} className="rotate-180" /></button>
            <button type="button" aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))} className="grid size-8 place-items-center border-l border-[var(--line)] text-muted outline-none hover:bg-block hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"><Icon name="chevron" size={14} /></button>
          </div>
          <button type="button" onClick={() => { setMonth(today.slice(0, 7)); pick(today); }} className="act act--sm act--grey">오늘</button>
          <h1 className="tabular ml-2 text-xl font-semibold">{monthLabel(month)}</h1>
          <div className="ml-auto flex items-center gap-2">
            <Segmented label="보기" value={mode} onChange={setMode} options={[{ id: 'month', label: '월' }, { id: 'timeline', label: '기간표' }]} />
            <Button size="sm" variant="primary" onPress={() => setAdding(true)}><Icon name="plus" size={16} />일정 만들기</Button>
          </div>
        </header>
        {mode === 'month'
          ? <MonthGrid month={month} today={today} selected={selected} focusId={focusId} items={items} holidays={holidays} toneOf={toneOf} onPick={pick} onChoose={choose} />
          : <Timeline month={month} today={today} items={items} holidays={holidays} toneOf={toneOf} calendars={calendars} focusId={focusId} onChoose={choose} onPick={pick} />}
      </section>

      {/* Right: chosen entry or chosen day */}
      <aside aria-label={focus ? '일정 정보' : '선택한 날'} className="flex min-h-0 w-full shrink-0 flex-col overflow-y-auto border-t border-[var(--line)] lg:w-80 lg:border-l lg:border-t-0">
        {focus
          ? <EntryDetail item={focus} today={today} tone={toneOf(focus)} calendar={calendars.get(focus.calendarId)?.name ?? '내 일정'} related={all.filter(item => item.workId && item.workId === focus.workId && item.id !== focus.id && item.type !== 'period').sort((a, b) => a.start.localeCompare(b.start))}
              onClose={() => setFocusId(null)} onOpenWork={focus.workId ? () => openWorkPage(focus.workId!) : null} onChoose={item => choose(item, item.start)} toneOf={toneOf} />
          : <DayAgenda day={selected} today={today} items={items} holiday={holidays ? HOLIDAYS[selected] : undefined} toneOf={toneOf} onChoose={item => choose(item)} onPick={pick} />}
      </aside>

      <AddEventDialog open={adding} day={selected} works={[...calendars.values()].filter(item => item.id !== 'mine' && !item.closed)} onClose={() => setAdding(false)}
        onSave={async form => {
          const result = await addEvent(form.title, form.date, form.time || null, form.workId || null, { endDate: form.span ? form.endDate : null, kind: form.kind });
          if (result.ok) { setAdding(false); pick(form.date); }
          return result;
        }} />
    </div>
  );
}

function MonthGrid({ month, today, selected, focusId, items, holidays, toneOf, onPick, onChoose }: {
  month: string; today: string; selected: string; focusId: string | null; items: CalendarItem[]; holidays: boolean; toneOf: (item: CalendarItem) => Tone;
  onPick: (day: string) => void; onChoose: (item: CalendarItem, day: string) => void;
}) {
  const days = monthDays(month);
  const weeks = days.slice(35).some(day => day.startsWith(month)) ? 6 : 5;
  const body = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ height: 640, width: 900 });
  useEffect(() => {
    const element = body.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ height: entry.contentRect.height, width: entry.contentRect.width }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const compact = size.width < 640;
  const lane = compact ? 8 : LANE;
  const rowHeight = compact ? 84 : Math.max(112, size.height / weeks);
  const maxLanes = Math.max(1, Math.floor((rowHeight - HEAD - MORE) / lane));

  return (
    <>
      <div className="grid grid-cols-7 border-b border-[var(--line)] bg-[var(--band)] text-xs font-medium text-[var(--band-text)]">
        {WEEKDAYS.map((day, index) => <div key={day} className={`px-2.5 py-1.5 ${index === 0 ? 'text-danger' : ''}`}>{day}</div>)}
      </div>
      <div ref={body} className="min-h-0 flex-1 overflow-y-auto">
        {Array.from({ length: weeks }, (_, week) => {
          const start = days[week * 7];
          const placements = layoutWeek(items, start);
          const visible = placements.filter(item => item.lane < maxLanes);
          const extra = Array.from({ length: 7 }, (_, column) => placements.filter(item => item.lane >= maxLanes && item.column <= column && column < item.column + item.span).length);
          return (
            <div key={start} className={`relative grid grid-cols-7 ${week ? 'border-t border-border' : ''}`} style={{ height: rowHeight }}>
              {days.slice(week * 7, week * 7 + 7).map((day, column) => {
                const inMonth = day.startsWith(month);
                const holiday = holidays ? HOLIDAYS[day] : undefined;
                const red = column === 0 || Boolean(holiday);
                return (
                  <button key={day} type="button" onClick={() => onPick(day)} aria-label={`${formatDay(day)}${holiday ? ` ${holiday}` : ''}`} aria-pressed={selected === day}
                    className={`flex flex-col items-stretch px-1.5 pt-1 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${column ? 'border-l border-border' : ''} ${selected === day ? 'bg-[var(--toss-blue-50)]/60' : 'hover:bg-block'} ${inMonth ? '' : 'bg-block/70'}`}>
                    <span className="flex h-6 items-center gap-1">
                      <span className={`tabular grid size-6 shrink-0 place-items-center rounded-full text-[13px] ${day === today ? 'bg-accent font-semibold text-accent-foreground' : red ? 'text-danger' : ''} ${inMonth ? '' : 'opacity-45'}`}>{Number(day.slice(8))}</span>
                      {holiday && !compact && <span className={`truncate text-[11px] text-danger ${inMonth ? '' : 'opacity-45'}`}>{holiday}</span>}
                    </span>
                  </button>
                );
              })}
              <div className="pointer-events-none absolute inset-x-0 grid grid-cols-7" style={{ top: HEAD, gridAutoRows: lane }}>
                {visible.map(placement => <Bar key={placement.item.id} placement={placement} tone={toneOf(placement.item)} compact={compact} active={focusId === placement.item.id} today={today} onChoose={() => onChoose(placement.item, addDays(start, placement.column))} />)}
                {extra.map((count, column) => count > 0 && (
                  <button key={column} type="button" onClick={() => onPick(addDays(start, column))} className="pointer-events-auto mx-1 self-start truncate rounded px-1 text-left text-[11px] font-medium text-muted outline-none hover:bg-stat hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"
                    style={{ gridColumn: `${column + 1}`, gridRow: `${maxLanes + 1}`, height: MORE - 2, lineHeight: `${MORE - 2}px` }}>+{count}개</button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** One entry in the month: a period is a tinted bar across its days; a one-day entry is a dot, time and title. */
function Bar({ placement, tone, compact, active, today, onChoose }: { placement: ReturnType<typeof layoutWeek>[number]; tone: Tone; compact: boolean; active: boolean; today: string; onChoose: () => void }) {
  const { item, column, span, lane, fromBefore, toAfter } = placement;
  const spans = item.start !== item.end;
  const style: CSSProperties = { gridColumn: `${column + 1} / span ${span}`, gridRow: `${lane + 1}` };
  const ring = active ? 'ring-2 ring-offset-1 ring-[var(--ios-label)]' : '';
  const label = `${item.title} · ${spans ? `${short(item.start)} ~ ${short(item.end)}` : TYPE_LABELS[item.type]}`;
  if (compact) {
    return <button type="button" aria-label={label} onClick={onChoose} style={{ ...style, background: spans || item.type === 'deadline' ? tone.solid : 'transparent' }}
      className={`pointer-events-auto my-[1px] ${fromBefore ? '' : 'ml-1 rounded-l-full'} ${toAfter ? '' : 'mr-1 rounded-r-full'} ${spans || item.type === 'deadline' ? '' : 'mx-auto size-1.5 rounded-full !bg-[var(--ios-label-3)]'} ${item.done ? 'opacity-40' : ''}`} />;
  }
  if (spans || item.type === 'deadline') {
    const ending = !toAfter && item.end >= today && spans ? dueLabel(item.end, today) : null;
    return (
      <button type="button" aria-label={label} title={label} onClick={onChoose} style={{ ...style, background: tone.soft, color: tone.text, height: LANE - 3 }}
        className={`pointer-events-auto flex min-w-0 items-center gap-1 overflow-hidden px-1.5 text-left text-[12px] font-semibold outline-none transition-[filter] hover:brightness-[0.97] focus-visible:ring-2 focus-visible:ring-accent ${fromBefore ? '' : 'ml-1 rounded-l'} ${toAfter ? '' : 'mr-1 rounded-r'} ${item.done ? 'opacity-50' : ''} ${ring}`}>
        {fromBefore && <Icon name="chevron" size={12} className="-ml-0.5 rotate-180 opacity-60" />}
        {item.type === 'deadline' && <Icon name="flag" size={12} />}
        {!fromBefore && spans && <span className="size-1.5 shrink-0 rounded-full" style={{ background: tone.solid }} />}
        <span className={`min-w-0 flex-1 truncate ${item.done ? 'line-through' : ''}`}>{item.title}</span>
        {ending && <span className="tabular shrink-0 text-[11px] font-medium opacity-80">{ending}</span>}
        {toAfter && <Icon name="chevron" size={12} className="-mr-0.5 opacity-60" />}
      </button>
    );
  }
  return (
    <button type="button" aria-label={label} title={label} onClick={onChoose} style={{ ...style, height: LANE - 3 }}
      className={`pointer-events-auto mx-1 flex min-w-0 items-center gap-1.5 rounded px-1 text-left text-[12px] outline-none hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent ${ring}`}>
      {item.type === 'task'
        ? <span className={`grid size-3 shrink-0 place-items-center rounded-full border-[1.5px] ${item.done ? 'border-transparent' : ''}`} style={{ borderColor: item.done ? undefined : tone.solid, background: item.done ? tone.solid : undefined }} />
        : <span className="size-2 shrink-0 rounded-full" style={{ background: tone.solid }} />}
      {item.time && <span className="tabular shrink-0 text-muted">{item.time}</span>}
      <span className={`min-w-0 flex-1 truncate ${item.type === 'task' ? 'text-foreground/75' : 'font-medium'} ${item.done ? 'text-muted line-through' : ''}`}>{item.title}</span>
    </button>
  );
}

/** 기간표: the month's periods as rows, each bar from its first to its last day, deadlines flagged on their day. */
function Timeline({ month, today, items, holidays, toneOf, calendars, focusId, onChoose, onPick }: {
  month: string; today: string; items: CalendarItem[]; holidays: boolean; toneOf: (item: CalendarItem) => Tone; calendars: Map<string, { name: string; tone: Tone }>;
  focusId: string | null; onChoose: (item: CalendarItem, day: string) => void; onPick: (day: string) => void;
}) {
  const first = `${month}-01`;
  const count = diffDays(first, `${shiftMonth(month, 1)}-01`);
  const last = addDays(first, count - 1);
  const days = Array.from({ length: count }, (_, index) => addDays(first, index));
  const rows = items.filter(item => item.start !== item.end && item.start <= last && item.end >= first).sort(compareItems);
  const marks = items.filter(item => item.start === item.end && item.type !== 'task' && item.start.startsWith(month));
  const columns = { gridTemplateColumns: `repeat(${count}, minmax(22px, 1fr))` };
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="min-w-[860px]">
        <div className="sticky top-0 z-10 flex border-b border-[var(--line)] bg-[var(--band)] text-[11px] font-medium text-[var(--band-text)]">
          <div className="w-56 shrink-0 border-r border-[var(--line)] px-4 py-1.5">업무 · 기간</div>
          <div className="grid flex-1" style={columns}>
            {days.map(day => {
              const red = weekdayOf(day) === 0 || (holidays && HOLIDAYS[day]);
              return (
                <button key={day} type="button" onClick={() => onPick(day)} title={holidays ? HOLIDAYS[day] : undefined}
                  className={`tabular flex flex-col items-center py-1 outline-none hover:text-foreground ${red ? 'text-danger' : ''}`}>
                  <span>{WEEKDAYS[weekdayOf(day)]}</span>
                  <span className={`grid size-5 place-items-center rounded-full ${day === today ? 'bg-accent font-semibold text-accent-foreground' : ''}`}>{Number(day.slice(8))}</span>
                </button>
              );
            })}
          </div>
        </div>
        {!rows.length && <p className="px-4 py-10 text-center text-sm text-muted">이달에 걸친 기간이 없어요</p>}
        {rows.map(item => {
          const tone = toneOf(item);
          const from = item.start < first ? first : item.start;
          const to = item.end > last ? last : item.end;
          const progress = periodProgress(item, today);
          const flags = marks.filter(mark => mark.workId && mark.workId === item.workId);
          return (
            <div key={item.id} className="flex border-b border-border">
              <button type="button" onClick={() => onChoose(item, from)} className="flex w-56 shrink-0 items-center gap-2 border-r border-[var(--line)] px-4 py-2 text-left outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: tone.solid }} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[13px] font-semibold ${item.done ? 'text-muted line-through' : ''}`}>{item.title}</span>
                  <span className="tabular block text-[11px] text-muted">{short(item.start)} ~ {short(item.end)} · {progress.total}일</span>
                </span>
              </button>
              <div className="relative grid flex-1 items-center py-2" style={columns}>
                {days.map((day, index) => day === today && <span key={day} aria-hidden="true" className="absolute inset-y-0 w-px bg-accent/50" style={{ left: `calc(${(index + 0.5) / count * 100}%)` }} />)}
                <button type="button" onClick={() => onChoose(item, from)} title={`${item.title} · ${short(item.start)} ~ ${short(item.end)}`}
                  style={{ gridColumn: `${diffDays(first, from) + 1} / span ${diffDays(from, to) + 1}`, gridRow: 1, background: tone.soft, color: tone.text }}
                  className={`relative flex h-6 min-w-0 items-center gap-1 overflow-hidden px-2 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent ${item.start < first ? '' : 'rounded-l'} ${item.end > last ? '' : 'rounded-r'} ${item.done ? 'opacity-50' : ''} ${focusId === item.id ? 'ring-2 ring-[var(--ios-label)]' : ''}`}>
                  <span className="absolute inset-y-0 left-0 opacity-25" style={{ background: tone.solid, width: `${Math.round(progress.day / progress.total * 100)}%` }} />
                  <span className="relative truncate">{item.end >= today && item.start <= today ? `${progress.day}/${progress.total}일 · ${dueLabel(item.end, today)}` : item.end < today ? '끝남' : `${dueLabel(item.start, today)} 시작`}</span>
                </button>
                {flags.map(flag => (
                  <button key={flag.id} type="button" onClick={() => onChoose(flag, flag.start)} title={`${flag.title} · ${formatDay(flag.start)}`} aria-label={`${flag.title} ${formatDay(flag.start)}`}
                    style={{ gridColumn: `${diffDays(first, flag.start) + 1}`, gridRow: 1, color: toneOf(flag).solid }}
                    className="z-[1] grid h-6 place-items-center justify-self-center outline-none focus-visible:ring-2 focus-visible:ring-accent">
                    <Icon name={flag.type === 'deadline' ? 'flag' : 'clock'} size={14} />
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        {calendars.size > 0 && rows.length > 0 && <p className="px-4 py-3 text-xs text-muted">막대의 진한 부분은 지난 날, 깃발은 마감이에요</p>}
      </div>
    </div>
  );
}

function MiniMonth({ today, selected, onPick }: { today: string; selected: string; onPick: (day: string) => void }) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  const [seen, setSeen] = useState(selected);
  if (seen !== selected) { setSeen(selected); setMonth(selected.slice(0, 7)); }
  const days = monthDays(month);
  return (
    <div className="px-3 py-3">
      <div className="mb-1 flex items-center justify-between px-1">
        <button type="button" aria-label="이전 달" onClick={() => setMonth(shiftMonth(month, -1))} className="grid size-7 place-items-center rounded text-muted outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent"><Icon name="chevron" size={14} className="rotate-180" /></button>
        <span className="tabular text-[13px] font-semibold">{monthLabel(month)}</span>
        <button type="button" aria-label="다음 달" onClick={() => setMonth(shiftMonth(month, 1))} className="grid size-7 place-items-center rounded text-muted outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent"><Icon name="chevron" size={14} /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px]">
        {WEEKDAYS.map((day, index) => <span key={day} className={`py-1 ${index === 0 ? 'text-danger' : 'text-muted'}`}>{day}</span>)}
        {days.map((day, index) => {
          const inMonth = day.startsWith(month);
          return (
            <button key={day} type="button" aria-label={formatDay(day)} onClick={() => onPick(day)}
              className={`tabular mx-auto grid size-7 place-items-center rounded-full text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-accent ${day === today ? 'bg-accent font-semibold text-accent-foreground' : day === selected ? 'bg-[var(--ios-label)] font-semibold text-white' : 'hover:bg-block'} ${day !== today && day !== selected && (index % 7 === 0 || HOLIDAYS[day]) ? 'text-danger' : ''} ${inMonth ? '' : 'opacity-40'}`}>
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CalendarGroup({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <div>
      <h2 className="mb-1 flex items-center gap-1 px-1 text-xs font-semibold text-muted">{title}{count != null && <span className="tabular font-medium">{count}</span>}</h2>
      <div className="flex flex-col">{children}</div>
    </div>
  );
}

/** Calendar switch: a square in the calendar's own colour, checked when the calendar shows. */
function ColorCheck({ label, tone, checked, faded, onChange }: { label: string; tone: Tone; checked: boolean; faded?: boolean; onChange: () => void }) {
  return (
    <label className="flex h-8 cursor-pointer items-center gap-2.5 rounded px-1 text-[13px] hover:bg-block">
      <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
      <span className="grid size-4 shrink-0 place-items-center rounded-[4px] border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent" style={{ borderColor: tone.solid, background: checked ? tone.solid : 'transparent' }}>
        {checked && <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 6.2 2.3 2.3L9.5 3.8" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </span>
      <span className={`min-w-0 flex-1 truncate ${faded ? 'text-muted' : ''}`} title={label}>{label}</span>
    </label>
  );
}

function DayAgenda({ day, today, items, holiday, toneOf, onChoose, onPick }: { day: string; today: string; items: CalendarItem[]; holiday?: string; toneOf: (item: CalendarItem) => Tone; onChoose: (item: CalendarItem) => void; onPick: (day: string) => void }) {
  const periods = items.filter(item => item.start !== item.end && covers(item, day)).sort(compareItems);
  const single = items.filter(item => item.start === item.end && item.start === day).sort(compareItems);
  const coming = items.filter(item => item.type === 'deadline' && item.start > day && diffDays(day, item.start) <= 14).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 6);
  return (
    <>
      <header className="border-b border-[var(--line)] px-5 py-4">
        <p className="text-xs text-muted">{day === today ? '오늘' : dueLabel(day, today)}{holiday && <span className="text-danger"> · {holiday}</span>}</p>
        <h2 className="text-lg font-semibold">{formatDay(day)}</h2>
      </header>
      <AgendaGroup title={`이날 걸쳐 있는 기간 ${periods.length}건`}>
        {periods.map(item => {
          const tone = toneOf(item);
          const progress = periodProgress(item, day);
          return (
            <li key={item.id}>
              <button type="button" onClick={() => onChoose(item)} className="flex w-full flex-col gap-1.5 rounded-md px-3 py-2 text-left outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
                <span className="flex w-full items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-sm" style={{ background: tone.solid }} />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{item.title}</span>
                  <span className="tabular shrink-0 text-xs font-semibold" style={{ color: progress.left <= 3 ? DEADLINE_TONE.text : tone.text }}>{progress.left === 0 ? '오늘 끝' : `${progress.left}일 남음`}</span>
                </span>
                <span className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: tone.soft }}><span className="block h-full rounded-full" style={{ background: tone.solid, width: `${Math.round(progress.day / progress.total * 100)}%` }} /></span>
                <span className="tabular text-[11px] text-muted">{short(item.start)} ~ {short(item.end)} · {progress.day}일째 / {progress.total}일</span>
              </button>
            </li>
          );
        })}
      </AgendaGroup>
      <AgendaGroup title={`이날 일정 ${single.length}건`}>
        {single.map(item => <AgendaRow key={item.id} item={item} tone={toneOf(item)} onChoose={() => onChoose(item)} meta={item.time ?? TYPE_LABELS[item.type]} />)}
      </AgendaGroup>
      {coming.length > 0 && (
        <AgendaGroup title={`2주 안에 다가오는 마감 ${coming.length}건`}>
          {coming.map(item => <AgendaRow key={item.id} item={item} tone={toneOf(item)} onChoose={() => { onPick(item.start); onChoose(item); }} meta={dueLabel(item.start, today)} sub={formatDay(item.start)} />)}
        </AgendaGroup>
      )}
    </>
  );
}

function AgendaGroup({ title, children }: { title: string; children: ReactNode }) {
  const empty = !(Array.isArray(children) ? children.length : children);
  return (
    <section className="border-b border-border px-2 py-3">
      <h3 className="px-3 pb-1 text-xs font-semibold text-muted">{title}</h3>
      {empty ? <p className="px-3 py-2 text-[13px] text-muted">없어요</p> : <ul className="flex flex-col">{children}</ul>}
    </section>
  );
}

function AgendaRow({ item, tone, meta, sub, onChoose }: { item: CalendarItem; tone: Tone; meta: string; sub?: string; onChoose: () => void }) {
  return (
    <li>
      <button type="button" onClick={onChoose} className="flex min-h-10 w-full items-center gap-2.5 rounded-md px-3 py-1.5 text-left outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
        {item.type === 'deadline' ? <span style={{ color: tone.solid }}><Icon name="flag" size={14} /></span> : <span className={`size-2.5 shrink-0 ${item.type === 'task' ? 'rounded-full border-[1.5px]' : 'rounded-full'}`} style={item.type === 'task' ? { borderColor: tone.solid, background: item.done ? tone.solid : undefined } : { background: tone.solid }} />}
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[13px] font-medium ${item.done ? 'text-muted line-through' : ''}`}>{item.title}</span>
          {sub && <span className="tabular block text-[11px] text-muted">{sub}</span>}
        </span>
        <span className="tabular shrink-0 text-xs" style={{ color: item.type === 'deadline' ? tone.text : undefined }}>{meta}</span>
      </button>
    </li>
  );
}

function EntryDetail({ item, today, tone, calendar, related, onClose, onOpenWork, onChoose, toneOf }: {
  item: CalendarItem; today: string; tone: Tone; calendar: string; related: CalendarItem[]; onClose: () => void; onOpenWork: (() => void) | null; onChoose: (item: CalendarItem) => void; toneOf: (item: CalendarItem) => Tone;
}) {
  const spans = item.start !== item.end;
  const progress = periodProgress(item, today);
  const running = covers(item, today);
  return (
    <>
      <header className="flex items-start gap-2 border-b border-[var(--line)] px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs text-muted"><span className="size-2.5 rounded-sm" style={{ background: tone.solid }} /><span className="truncate">{calendar}</span><span>· {TYPE_LABELS[item.type]}</span></p>
          <h2 className={`mt-1 text-lg font-semibold ${item.done ? 'text-muted line-through' : ''}`}>{item.title}</h2>
        </div>
        <button type="button" aria-label="닫기" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded text-muted outline-none hover:bg-block hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"><Icon name="close" size={16} /></button>
      </header>
      <div className="flex flex-col gap-4 px-5 py-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
          <dt className="text-muted">{spans ? '기간' : '날짜'}</dt>
          <dd className="tabular text-right">{spans ? `${formatDay(item.start)} ~ ${formatDay(item.end)}` : formatDay(item.start)}</dd>
          {spans && <><dt className="text-muted">길이</dt><dd className="tabular text-right">{progress.total}일</dd></>}
          {item.time && <><dt className="text-muted">시간</dt><dd className="tabular text-right">{item.time}</dd></>}
          <dt className="text-muted">{spans ? '끝나는 날까지' : '남은 날'}</dt>
          <dd className="tabular text-right font-semibold" style={{ color: diffDays(today, item.end) <= 3 && item.end >= today ? DEADLINE_TONE.text : undefined }}>{dueLabel(item.end, today)}</dd>
        </dl>
        {spans && (
          <div className="flex flex-col gap-1.5">
            <span className="h-2 w-full overflow-hidden rounded-full" style={{ background: tone.soft }}><span className="block h-full rounded-full" style={{ background: tone.solid, width: `${Math.round(progress.day / progress.total * 100)}%` }} /></span>
            <span className="tabular text-xs text-muted">{running ? `${progress.day}일째 / ${progress.total}일` : item.end < today ? '끝난 기간' : `${dueLabel(item.start, today)}에 시작`}</span>
          </div>
        )}
        {onOpenWork && <button type="button" onClick={onOpenWork} className="act act--soft act--wide">업무 열기</button>}
      </div>
      {related.length > 0 && (
        <AgendaGroup title={`같은 업무의 일정 ${related.length}건`}>
          {related.map(entry => <AgendaRow key={entry.id} item={entry} tone={toneOf(entry)} onChoose={() => onChoose(entry)} meta={dueLabel(entry.start, today)} sub={`${formatDay(entry.start)} · ${TYPE_LABELS[entry.type]}`} />)}
        </AgendaGroup>
      )}
    </>
  );
}

type EventForm = { title: string; date: string; endDate: string; time: string; span: boolean; kind: EventKind; workId: string };

function AddEventDialog({ open, day, works, onClose, onSave }: { open: boolean; day: string; works: { id: string; name: string }[]; onClose: () => void; onSave: (form: EventForm) => Promise<{ ok: true } | { ok: false; error: string }> }) {
  return (
    <Dialog title="일정 만들기" open={open} onClose={onClose} size="sm">
      {open && <EventFormBody key={day} day={day} works={works} onClose={onClose} onSave={onSave} />}
    </Dialog>
  );
}

function EventFormBody({ day, works, onClose, onSave }: { day: string; works: { id: string; name: string }[]; onClose: () => void; onSave: (form: EventForm) => Promise<{ ok: true } | { ok: false; error: string }> }) {
  const [form, setForm] = useState<EventForm>({ title: '', date: day, endDate: addDays(day, 2), time: '', span: false, kind: 'milestone', workId: '' });
  const [error, setError] = useState('');
  const badRange = form.span && form.endDate < form.date;
  return (
    <form className="flex flex-col gap-3" onSubmit={event => { event.preventDefault(); void onSave(form).then(result => { if (!result.ok) setError(result.error); }); }}>
      <Segmented label="종류" value={form.kind} onChange={kind => setForm({ ...form, kind })} options={[{ id: 'milestone', label: '일정' }, { id: 'meeting', label: '회의' }, { id: 'deadline', label: '마감' }]} />
      <input aria-label="일정 이름" autoFocus placeholder="일정 이름" maxLength={80} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} className={inputClass} />
      <Checkbox label="여러 날에 걸친 기간" checked={form.span} onChange={span => setForm({ ...form, span, endDate: form.endDate < form.date ? addDays(form.date, 2) : form.endDate })} />
      {form.span ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <input aria-label="시작하는 날" type="date" value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} className={inputClass} />
          <span className="text-muted">~</span>
          <input aria-label="끝나는 날" type="date" value={form.endDate} min={form.date} onChange={event => setForm({ ...form, endDate: event.target.value })} className={inputClass} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <input aria-label="날짜" type="date" value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} className={inputClass} />
          <input aria-label="시간" type="time" value={form.time} onChange={event => setForm({ ...form, time: event.target.value })} className={inputClass} />
        </div>
      )}
      <select aria-label="업무 캘린더" value={form.workId} onChange={event => setForm({ ...form, workId: event.target.value })} className={inputClass}>
        <option value="">내 일정 (업무 없음)</option>
        {works.map(work => <option key={work.id} value={work.id}>{work.name}</option>)}
      </select>
      {form.span && !badRange && form.date && form.endDate && <p className="tabular text-[13px] text-muted">{formatDay(form.date)} ~ {formatDay(form.endDate)} · {diffDays(form.date, form.endDate) + 1}일</p>}
      {(error || badRange) && <p role="alert" className="text-sm text-danger">{badRange ? '끝나는 날이 시작하는 날보다 빨라요.' : error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="tertiary" onPress={onClose}>취소</Button>
        <Button type="submit" variant="primary" isDisabled={!form.title.trim() || !form.date || badRange}>만들기</Button>
      </div>
    </form>
  );
}
