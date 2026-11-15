"use client";

import type { ReactNode } from 'react';
import { addDays, diffDays, dueLabel, formatDay, weekdayOf } from '@/lib/core/dates.ts';
import { roleInfo, type ViewId } from '@/lib/core/roles.ts';
import type { TaskCard } from '@/lib/core/types.ts';
import { INBOX_FOLDER_ID } from '@/lib/documents.ts';
import { availableActions, missingDocs, nextStepLabel, PHASES, phaseOf, visibleCases } from '@/lib/scholarship/model.ts';
import { FileGlyph } from './file-glyph';
import { Icon, StateIcon, TaskStatusIcon } from './ui';
import { useWorkspace, type ScholarshipPreset } from './workspace-context';

/*
 * Morning briefing: what is due, what is coming and what arrived, for any
 * department. The department's own tools get a separate block underneath.
 */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const LIMIT = 6;

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-border bg-surface">
      <header className="flex h-12 items-center gap-2 border-b border-border pl-5 pr-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {action && <div className="ml-auto">{action}</div>}
      </header>
      {children}
    </section>
  );
}

function More({ label, onPress }: { label: string; onPress: () => void }) {
  return <button type="button" onClick={onPress} className="flex h-8 items-center gap-1 rounded-full px-3 text-[13px] text-muted outline-none transition-colors hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent">{label}<Icon name="chevron" size={14} /></button>;
}

/** One row of numbers in a single box, split by lines. */
function Figures({ items }: { items: { label: string; value: number; onPress: () => void }[] }) {
  return (
    <nav aria-label="바로 가기" className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-surface sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
      {items.map(item => (
        <button key={item.label} type="button" onClick={item.onPress} aria-label={`${item.label} ${item.value}건`}
          className="flex flex-col gap-1 border-border px-5 py-4 text-left outline-none transition-colors hover:bg-stat focus-visible:bg-stat max-sm:[&:nth-child(even)]:border-l max-sm:[&:nth-child(n+3)]:border-t sm:[&+&]:border-l">
          <span className="text-xs text-muted">{item.label}</span>
          <span className={`tabular text-[28px] font-semibold leading-none ${item.value ? '' : 'text-muted/50'}`}>{item.value}</span>
        </button>
      ))}
    </nav>
  );
}

export function HomeView() {
  const { data, today, role, views, department, setView, setTaskStatus, openWork, openCase, caseContext, openPlan, openInDocuments } = useWorkspace();
  const info = roleInfo(role);
  const program = data.programs[0];
  const showCases = views.includes('scholarship');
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
  const recent = data.documents.filter(document => document.isLatest && !document.caseId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title ?? '';
  const folderName = (id: string | null) => data.folders.find(folder => folder.id === id)?.name ?? '내 드라이브';

  const cases = showCases ? visibleCases(data.cases, role) : [];
  const phaseIndex = (state: Parameters<typeof phaseOf>[0]) => PHASES.findIndex(phase => phase.id === phaseOf(state));
  const waiting = cases.filter(record => availableActions(record, role, caseContext(record)).some(action => !action.blockedBy)).sort((a, b) => phaseIndex(a.state) - phaseIndex(b.state) || a.id.localeCompare(b.id));
  const go = (view: ViewId, preset?: ScholarshipPreset) => () => setView(view, preset);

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
  const group = (label: string, tasks: TaskCard[]) => tasks.length > 0 && (
    <li key={label}>
      <p className="tabular flex h-8 items-center gap-2 bg-block px-5 text-xs font-medium text-muted">{label}<span>{tasks.length}</span></p>
      <ul className="divide-y divide-border/70">{tasks.slice(0, LIMIT).map(taskRow)}</ul>
    </li>
  );

  if (!views.includes('tasks')) return <p className="py-10 text-center text-sm text-muted">이 역할에서 볼 수 있는 홈 내용이 없어요</p>;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-sm text-muted">{today.slice(0, 4)}년 {formatDay(today)}</p>
        <h1 className="mt-0.5 text-2xl font-semibold">오늘</h1>
      </div>

      {drafts.length > 0 && (
        <button type="button" onClick={() => openPlan(drafts[0].id)} className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-dashed border-accent/50 bg-stat/60 px-5 text-left text-sm outline-none transition-colors hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent">
          <Icon name="edit" size={18} className="text-accent" />
          <span className="min-w-0 flex-1 truncate"><span className="font-medium">확인할 업무 카드 초안 {drafts.length}건</span><span className="ml-2 text-muted">{drafts[0].title}</span></span>
          <span className="shrink-0 text-[13px] font-medium text-accent">열기</span>
        </button>
      )}

      <Figures items={[
        { label: '지난 할 일', value: overdue.length, onPress: go('tasks') },
        { label: '오늘 마감', value: dueToday.length, onPress: go('tasks') },
        { label: '2주 안 일정', value: upcoming.length, onPress: go('calendar') },
        { label: '받은 문서함', value: inbox.length, onPress: () => openInDocuments({ folderId: INBOX_FOLDER_ID }) },
      ]} />

      {briefing !== 'off' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Section title="내 할 일" action={<More label="업무함" onPress={go('tasks')} />}>
            {mine.length ? (
              <ul>
                {group('지남', overdue)}
                {group('오늘', dueToday)}
                {group('이번 주', thisWeek)}
                {group('이후', later.slice(0, 4))}
              </ul>
            ) : <p className="px-5 py-8 text-sm text-muted">남은 할 일이 없어요</p>}
          </Section>

          <div className="flex min-w-0 flex-col gap-5">
            <Section title="다가오는 일정" action={<More label="캘린더" onPress={go('calendar')} />}>
              {upcoming.length ? (
                <ul className="divide-y divide-border/70">
                  {upcoming.slice(0, 4).map(event => (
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
              <Section title="최근 문서" action={<More label="문서" onPress={go('documents')} />}>
                <ul className="divide-y divide-border/70">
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
              </Section>
            )}
          </div>
        </div>
      )}

      {showCases && (
        <div className="flex flex-col gap-3">
          <h2 className="mt-2 flex items-center gap-2 text-sm font-medium text-muted"><Icon name="building" size={16} />{department.label} · 장학</h2>
          <Figures items={[
            { label: '처리할 신청 건', value: waiting.length, onPress: go('scholarship') },
            { label: '서류 누락', value: cases.filter(record => phaseOf(record.state) === 'intake' && missingDocs(record, program).length > 0).length, onPress: go('scholarship', { phase: 'intake', attention: true }) },
            { label: '결재 결과 기록 대기', value: cases.filter(record => record.state === 'RECOMMENDED').length, onPress: go('approvals') },
            { label: '명세 준비', value: cases.filter(record => record.state === 'STATEMENT_READY').length, onPress: go('scholarship', { phase: 'statement' }) },
          ]} />
          <Section title="처리할 신청 건" action={<More label="전체" onPress={go('scholarship')} />}>
            <ul className="divide-y divide-border/70">
              {waiting.slice(0, LIMIT).map((record, index) => (
                <li key={record.id}>
                  <button type="button" onClick={() => openCase(record.id)} className="flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm outline-none transition-colors hover:bg-stat focus-visible:bg-stat">
                    <span className="tabular w-5 shrink-0 text-right text-[13px] text-muted">{index + 1}</span>
                    <StateIcon state={record.state} size={18} />
                    <span className="tabular w-[104px] shrink-0 font-semibold">{record.id}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{nextStepLabel(record)}</span>
                    <span className="hidden shrink-0 text-[13px] text-muted sm:inline">{record.studentAlias}</span>
                  </button>
                </li>
              ))}
              {!waiting.length && <li className="px-5 py-8 text-sm text-muted">지금 처리할 신청 건이 없어요</li>}
            </ul>
            {waiting.length > LIMIT && <button type="button" onClick={go('scholarship')} className="h-10 border-t border-border px-5 text-left text-[13px] text-muted outline-none hover:text-accent">{waiting.length - LIMIT}건 더 보기</button>}
          </Section>
        </div>
      )}
    </div>
  );
}
