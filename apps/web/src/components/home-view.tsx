"use client";

import { addDays, diffDays, dueLabel, formatDay } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import { availableActions, missingDocs, nextStepLabel, PHASES, phaseOf, visibleCases } from '@/lib/scholarship/model.ts';
import { cardClass, Icon, linkClass, listClass, RowNumber, PageHeader, Panel, rowClass, StateIcon, TaskStatusIcon } from './ui';
import { useWorkspace, type ScholarshipPreset } from './workspace-context';
import type { ViewId } from '@/lib/core/roles.ts';

const LIMIT = 7;

/**
 * Home answers one question: what do I open next? Four ways in, then the two
 * lists of things waiting on this role. Everything else lives on its own screen.
 */
export function HomeView() {
  const { data, today, role, setView, setTaskStatus, openWork, openCase, caseContext, setPlanDraft } = useWorkspace();
  const info = roleInfo(role);
  const program = data.programs[0];
  const showCases = info.views.includes('scholarship');

  const cases = showCases ? visibleCases(data.cases, role) : [];
  const phaseIndex = (state: Parameters<typeof phaseOf>[0]) => PHASES.findIndex(phase => phase.id === phaseOf(state));
  const waiting = cases.filter(record => availableActions(record, role, caseContext(record)).some(action => !action.blockedBy))
    .sort((a, b) => phaseIndex(a.state) - phaseIndex(b.state) || a.id.localeCompare(b.id));
  const missing = cases.filter(record => phaseOf(record.state) === 'intake' && missingDocs(record, program).length > 0).length;
  const approvals = cases.filter(record => record.state === 'RECOMMENDED').length;

  const mine = data.tasks.filter(task => task.ownerRole === role && task.status !== 'done')
    .sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const thisWeek = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) <= 7).length;
  const upcoming = data.events.filter(event => diffDays(today, event.date) >= 0 && event.date <= addDays(today, 14)).length;
  const plans = info.canUseAssistant ? data.plans.filter(plan => plan.status === 'draft') : [];
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title ?? '';

  const shortcuts: { label: string; value: number; view: ViewId; preset?: ScholarshipPreset }[] = [
    ...(showCases ? [{ label: '서류 누락', value: missing, view: 'scholarship' as ViewId, preset: { phase: 'intake' as const, attention: true } }] : []),
    ...(info.views.includes('approvals') ? [{ label: '결재 결과 기록', value: approvals, view: 'approvals' as ViewId }] : []),
    ...(info.views.includes('tasks') ? [{ label: '이번 주 마감', value: thisWeek, view: 'tasks' as ViewId }] : []),
    ...(info.views.includes('calendar') ? [{ label: '2주 안 일정', value: upcoming, view: 'calendar' as ViewId }] : []),
  ];

  return (
    <>
      <PageHeader title="오늘" meta={formatDay(today)} />

      {shortcuts.length > 0 && (
        <nav aria-label="바로 가기" className="mb-6 grid grid-cols-2 gap-4 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
          {shortcuts.map(item => (
            <button key={item.label} type="button" onClick={() => setView(item.view, item.preset)} aria-label={`${item.label} ${item.value}건`}
              className={`flex flex-col items-center justify-center gap-3 px-4 pb-5 pt-4 text-center outline-none transition-shadow hover:shadow-nav focus-visible:ring-2 focus-visible:ring-accent ${cardClass}`}>
              <span className={`tabular text-[40px] font-semibold leading-none tracking-[-0.01em] ${item.value ? '' : 'text-muted/50'}`}>{item.value}</span>
              <span className="max-w-full truncate text-xs text-muted">{item.label}</span>
            </button>
          ))}
        </nav>
      )}

      {plans.length > 0 && (
        <button type="button" onClick={() => setPlanDraft(plans[0])} className="mb-6 flex min-h-13 w-full items-center gap-3 rounded-full bg-stat py-2 pl-5 pr-2 text-left text-sm outline-none transition-colors hover:bg-accent-soft focus-visible:ring-2 focus-visible:ring-accent">
          <Icon name="tasks" size={18} className="text-accent" />
          <span className="min-w-0 flex-1 truncate font-medium">승인을 기다리는 계획 {plans.length}건 · {plans[0].title}</span>
          <span className="grid h-9 shrink-0 place-items-center rounded-full bg-accent px-4 text-xs font-medium text-accent-foreground">보기</span>
        </button>
      )}

      <div className={`grid grid-cols-1 gap-4 ${showCases && info.views.includes('tasks') ? 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : ''}`}>
        {showCases && (
          <Panel title="처리할 신청 건" count={waiting.length}
            action={<button type="button" onClick={() => setView('scholarship')} className={linkClass}>전체<Icon name="chevron" size={14} /></button>}>
            <ul className={listClass}>
              {waiting.slice(0, LIMIT).map((record, index) => (
                <li key={record.id}>
                  <button type="button" onClick={() => openCase(record.id)} className={rowClass}>
                    <RowNumber n={index + 1} />
                    <StateIcon state={record.state} size={18} />
                    <span className="tabular w-[104px] shrink-0 font-semibold">{record.id}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{nextStepLabel(record)}</span>
                    <span className="hidden shrink-0 text-[13px] text-muted sm:inline">{record.studentAlias}</span>
                  </button>
                </li>
              ))}
              {!waiting.length && <li className="px-4 py-6 text-sm text-muted">지금 처리할 신청 건이 없어요</li>}
            </ul>
            {waiting.length > LIMIT && <button type="button" onClick={() => setView('scholarship')} className={`${linkClass} ml-1 mt-2`}>{waiting.length - LIMIT}건 더 보기</button>}
          </Panel>
        )}

        {info.views.includes('tasks') && (
          <Panel title="내 카드" count={mine.length}
            action={<button type="button" onClick={() => setView('tasks')} className={linkClass}>업무함<Icon name="chevron" size={14} /></button>}>
            <ul className={listClass}>
              {mine.slice(0, LIMIT).map((task, index) => {
                const late = task.dueDate !== null && diffDays(today, task.dueDate) <= 0;
                return (
                  <li key={task.id} className={`${rowClass} py-1.5`}>
                    <RowNumber n={index + 1} />
                    <button type="button" aria-label={`${task.title} 완료`} onClick={() => void setTaskStatus(task.id, 'done')} className="rounded-full outline-none hover:opacity-60 focus-visible:ring-2 focus-visible:ring-accent"><TaskStatusIcon status={task.status} size={18} /></button>
                    <button type="button" onClick={() => { if (task.workId) { setView('tasks'); openWork(task.workId); } }} className="min-w-0 flex-1 text-left outline-none">
                      <span className="block truncate font-medium">{task.title}</span>
                      <span className="block truncate text-xs text-muted">{workTitle(task.workId)}</span>
                    </button>
                    {task.dueDate && <span className={`tabular shrink-0 text-xs font-medium ${late ? 'text-danger' : 'text-muted'}`}>{dueLabel(task.dueDate, today)}</span>}
                  </li>
                );
              })}
              {!mine.length && <li className="px-4 py-6 text-sm text-muted">남은 카드가 없어요</li>}
            </ul>
            {mine.length > LIMIT && <button type="button" onClick={() => setView('tasks')} className={`${linkClass} ml-1 mt-2`}>{mine.length - LIMIT}개 더 보기</button>}
          </Panel>
        )}
      </div>
    </>
  );
}
