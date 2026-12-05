"use client";

import { useState, type ReactNode } from 'react';
import { addDays, diffDays, dueLabel, formatDay, weekdayOf } from '@/lib/core/dates.ts';
import { roleInfo, type ViewId } from '@/lib/core/roles.ts';
import type { TaskCard } from '@/lib/core/types.ts';
import { INBOX_FOLDER_ID } from '@/lib/documents.ts';
import { FileGlyph } from './file-glyph';
import { useLinked } from './linked';
import { Fold, Icon, TaskStatusIcon } from './ui';
import { useWorkspace } from './workspace-context';

/*
 * Morning briefing: what is due, what is coming and what arrived, for any
 * department. The department's own tools get a separate block underneath.
 */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** One group of tasks under a head that opens and closes it. Only what is due now starts open. */
function TaskGroup({ label, count, late, startOpen, children }: { label: string; count: number; late: boolean; startOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`group-head tabular w-full text-left outline-none hover:bg-[var(--toss-blue-50)] focus-visible:underline ${late ? 'group-head--late' : ''}`}>
        <Icon name="chevron" size={14} className={`text-accent transition-transform ${open ? 'rotate-90' : ''}`} />{label} <b>{count}건</b>
      </button>
      {open && <ul className="divide-y divide-border/70">{children}</ul>}
    </li>
  );
}
const LIMIT = 6;

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col ios-card">
      <header className="flex h-12 items-center gap-2 border-b border-border pl-5 pr-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {action && <div className="ml-auto">{action}</div>}
      </header>
      {children}
    </section>
  );
}

function More({ label, onPress }: { label: string; onPress: () => void }) {
  return <button type="button" onClick={onPress} className="flex h-8 items-center gap-1 rounded-lg px-3 text-[13px] text-muted outline-none transition-colors hover:bg-stat hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent">{label}<Icon name="chevron" size={14} /></button>;
}

/** One row of numbers in a single box, split by lines. */
function Figures({ items }: { items: { label: string; value: number; urgent?: boolean; onPress: () => void }[] }) {
  return (
    <nav aria-label="바로 가기" className="grid grid-cols-2 overflow-hidden ios-card sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
      {items.map(item => (
        <button key={item.label} type="button" onClick={item.onPress} aria-label={`${item.label} ${item.value}건`}
          className="flex flex-col gap-2 border-[var(--line)] px-5 py-4 text-left outline-none transition-colors hover:bg-block focus-visible:bg-block max-sm:[&:nth-child(even)]:border-l max-sm:[&:nth-child(n+3)]:border-t sm:[&+&]:border-l">
          <span className="text-[13px] text-muted">{item.label}</span>
          <span className={`tabular text-[24px] font-semibold leading-none ${!item.value ? 'text-[var(--ios-label-3)]' : item.urgent ? 'text-danger' : 'text-foreground'}`}>{item.value}<span className="ml-0.5 text-sm font-medium">건</span></span>
        </button>
      ))}
    </nav>
  );
}

type TodayItem = { key: string; view: ViewId; label: string; value: string; note: string; tone: 'must' | 'ready' | 'done'; action: string; ref?: string };

/** The scholarship office's block: only what needs a person today, two lines at most. The rest is on the 장학금 screen. */
function TodayBlock({ onOpen }: { onOpen: (view: ViewId) => void }) {
  const { data } = useLinked<{ items: TodayItem[] }>('/api/backend/buddy/today');
  const must = data?.items.filter(item => item.tone === 'must') ?? [];
  if (!data || !must.length) return null;
  return (
    <section className="overflow-hidden ios-card">
      <ul>
        {must.slice(0, 2).map((item, index) => (
          <li key={`${item.key}${item.ref ?? ''}`} className="flex items-center gap-4 border-b border-[var(--line)] px-6 py-4">
            <span className="min-w-0 flex-1"><span className="block truncate text-[17px] font-semibold">{item.label} <span className="tabular">{item.value}</span></span><span className="block truncate text-xs text-muted">{item.note}</span></span>
            <button type="button" onClick={() => onOpen(item.view)} className={`act ${index === 0 ? 'act--primary' : 'act--soft'}`}>{item.action}</button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => onOpen('scholarship')} className="flex w-full items-center justify-center gap-1 px-6 py-3 text-sm font-semibold text-accent outline-none hover:bg-[var(--toss-blue-50)] focus-visible:underline">
        장학금 할 일 {data.items.filter(item => item.tone !== 'done').length}건 모두 보기<Icon name="chevron" size={14} />
      </button>
    </section>
  );
}

export function HomeView() {
  const { data, today, role, views, setView, setTaskStatus, openWork, openPlan, openInDocuments } = useWorkspace();
  const info = roleInfo(role);
  const briefing = data.settings.briefing;

  const mine = data.tasks.filter(task => task.ownerRole === role && task.status !== 'done').sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const overdue = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) < 0);
  const dueToday = mine.filter(task => task.dueDate === today);
  const thisWeek = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) > 0 && diffDays(today, task.dueDate) <= 7);
  const later = briefing === 'deadlines' ? [] : mine.filter(task => !overdue.includes(task) && !dueToday.includes(task) && !thisWeek.includes(task));
  const upcoming = data.events.filter(event => diffDays(today, event.date) >= 0 && event.date <= addDays(today, 14) && (briefing !== 'deadlines' || event.kind === 'deadline'))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
  const drafts = info.canUseAssistant ? data.plans.filter(plan => plan.status === 'draft') : [];
  const inbox = data.documents.filter(document => document.isLatest && document.folderId === INBOX_FOLDER_ID);
  const recent = data.documents.filter(document => document.isLatest).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title ?? '';
  const folderName = (id: string | null) => data.folders.find(folder => folder.id === id)?.name ?? '내 드라이브';

  const go = (view: ViewId) => () => setView(view);

  const taskRow = (task: TaskCard) => {
    const late = task.dueDate !== null && diffDays(today, task.dueDate) < 0;
    return (
      <li key={task.id} className="flex min-h-12 items-center gap-3 px-4">
        <button type="button" aria-label={`${task.title} 완료`} onClick={() => void setTaskStatus(task.id, 'done')} className="grid size-7 shrink-0 place-items-center rounded-full outline-none hover:opacity-60 focus-visible:ring-2 focus-visible:ring-accent"><TaskStatusIcon status={task.status} size={18} /></button>
        <button type="button" onClick={() => { if (task.workId) { setView('tasks'); openWork(task.workId); } }} className="min-w-0 flex-1 text-left outline-none">
          <span className="block truncate text-sm font-medium">{task.title}</span>
          <span className="block truncate text-xs text-muted">{workTitle(task.workId)}</span>
        </button>
        {task.dueDate && <span className={`tabular shrink-0 text-xs font-medium ${late ? 'text-danger' : 'text-muted'}`}>{dueLabel(task.dueDate, today)}</span>}
      </li>
    );
  };
  const group = (label: string, tasks: TaskCard[], startOpen = false) => tasks.length > 0 && (
    <TaskGroup key={label} label={label} count={tasks.length} late={label.includes('지난')} startOpen={startOpen}>{tasks.slice(0, LIMIT).map(taskRow)}</TaskGroup>
  );

  if (!views.includes('tasks')) return <p className="py-10 text-center text-sm text-muted">이 역할에서 볼 수 있는 홈 내용이 없어요</p>;

  return (
    <div className="flex flex-col gap-5">
      <div className="border-b-2 border-foreground pb-4">
        <p className="text-xs text-muted">{today.slice(0, 4)}년 {formatDay(today)}</p>
        <h1 className="mt-0.5 ios-title">오늘</h1>
      </div>

      {views.includes('scholarship') && <TodayBlock onOpen={setView} />}

      {drafts.length > 0 && (
        <button type="button" onClick={() => openPlan(drafts[0].id)} className="flex min-h-12 w-full items-center gap-3 rounded-lg border border-[var(--line)] bg-surface px-5 text-left text-sm outline-none transition-colors hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
          <Icon name="edit" size={18} className="text-muted" />
          <span className="min-w-0 flex-1 truncate"><span className="font-medium">확인할 업무 카드 초안 {drafts.length}건</span><span className="ml-2 text-muted">{drafts[0].title}</span></span>
          <span className="shrink-0 text-[13px] font-medium text-accent">열기</span>
        </button>
      )}

      <Figures items={[
        { label: '지난 할 일', value: overdue.length, urgent: true, onPress: go('tasks') },
        { label: '오늘 마감', value: dueToday.length, urgent: true, onPress: go('tasks') },
        { label: '2주 안 일정', value: upcoming.length, onPress: go('calendar') },
        { label: '받은 문서함', value: inbox.length, onPress: () => openInDocuments({ folderId: INBOX_FOLDER_ID }) },
      ]} />

      {briefing !== 'off' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Section title="내 할 일" action={<More label="업무함" onPress={go('tasks')} />}>
            {mine.length ? (
              <ul>
                {group('기한이 지난 일', overdue, true)}
                {group('오늘 마감인 일', dueToday, true)}
                {group('이번 주에 마감인 일', thisWeek)}
                {group('그 뒤에 할 일', later.slice(0, 4))}
              </ul>
            ) : <p className="px-5 py-8 text-sm text-muted">남은 할 일이 없어요</p>}
          </Section>

          <div className="flex min-w-0 flex-col gap-5">
            <Section title="다가오는 일정" action={<More label="캘린더" onPress={go('calendar')} />}>
              {upcoming.length ? (
                <ul className="divide-y divide-border/70">
                  {upcoming.slice(0, 3).map(event => (
                    <li key={event.id}>
                      <button type="button" onClick={() => { if (event.workId) { setView('tasks'); openWork(event.workId); } else setView('calendar'); }} className="flex min-h-14 w-full items-center gap-3 px-4 text-left outline-none transition-colors hover:bg-stat focus-visible:bg-stat">
                        <span className={`tabular grid size-10 shrink-0 place-items-center rounded-xl text-center leading-none ${event.date === today ? 'bg-accent text-accent-foreground' : 'bg-block'}`}>
                          <span><span className="block text-[10px]">{WEEKDAYS[weekdayOf(event.date)]}</span><span className="block text-[15px] font-semibold">{Number(event.date.slice(8))}</span></span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{event.title.split(' · ').pop()}</span>
                          <span className="block truncate text-xs text-muted">{workTitle(event.workId) || '개인 일정'}</span>
                        </span>
                        <span className={`tabular shrink-0 text-xs ${event.kind === 'deadline' ? 'font-medium text-danger' : 'text-muted'}`}>{event.time ?? dueLabel(event.date, today)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-5 py-8 text-sm text-muted">2주 안에 일정이 없어요</p>}
            </Section>

            {views.includes('documents') && (
              <Fold label={`최근 문서 ${recent.length}건`}>
                <ul className="-mx-5 -my-4 divide-y divide-border/70">
                  {recent.map(document => (
                    <li key={document.id}>
                      <button type="button" onClick={() => openInDocuments({ documentId: document.id })} className="flex min-h-12 w-full items-center gap-3 px-4 text-left outline-none transition-colors hover:bg-stat focus-visible:bg-stat">
                        <FileGlyph extension={document.extension} size={24} />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{document.name}</span>
                        <span className="max-w-[40%] shrink-0 truncate text-xs text-muted">{folderName(document.folderId)}</span>
                      </button>
                    </li>
                  ))}
                  {!recent.length && <li className="px-5 py-8 text-sm text-muted">문서가 없어요</li>}
                </ul>
              </Fold>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
