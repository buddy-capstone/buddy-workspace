"use client";

import { addDays, diffDays, dueLabel, formatDay } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import { availableActions, missingDocs, nextStepLabel, PHASES, phaseOf, visibleCases } from '@/lib/scholarship/model.ts';
import { Icon, PageHeader, Panel, StateIcon, TaskStatusIcon, type IconName } from './ui';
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
  const approvals = cases.filter(record => record.state === 'APPROVAL_PENDING').length;

  const mine = data.tasks.filter(task => task.ownerRole === role && task.status !== 'done')
    .sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const thisWeek = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) <= 7).length;
  const upcoming = data.events.filter(event => diffDays(today, event.date) >= 0 && event.date <= addDays(today, 14)).length;
  const plans = info.canUseAssistant ? data.plans.filter(plan => plan.status === 'draft') : [];
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title ?? '';

  const shortcuts: { label: string; value: number; icon: IconName; view: ViewId; preset?: ScholarshipPreset }[] = [
    ...(showCases ? [{ label: '서류 누락', value: missing, icon: 'file' as IconName, view: 'scholarship' as ViewId, preset: { phase: 'intake' as const, attention: true } }] : []),
    ...(info.views.includes('approvals') ? [{ label: '결재 대기', value: approvals, icon: 'inbox' as IconName, view: 'approvals' as ViewId }] : []),
    ...(info.views.includes('tasks') ? [{ label: '이번 주 마감', value: thisWeek, icon: 'tasks' as IconName, view: 'tasks' as ViewId }] : []),
    ...(info.views.includes('calendar') ? [{ label: '2주 안 일정', value: upcoming, icon: 'calendar' as IconName, view: 'calendar' as ViewId }] : []),
  ];

  return (
    <>
      <PageHeader title="오늘" meta={formatDay(today)} />

      {shortcuts.length > 0 && (
        <nav aria-label="바로 가기" className="mb-8 grid grid-cols-2 overflow-hidden rounded-xl border border-border sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
          {shortcuts.map(item => (
            <button key={item.label} type="button" onClick={() => setView(item.view, item.preset)}
              className="group flex items-center gap-3 border-border px-5 py-4 text-left outline-none hover:bg-block focus-visible:bg-block [&:not(:last-child)]:border-r max-sm:[&:nth-child(2)]:border-r-0 max-sm:[&:nth-child(-n+2)]:border-b">
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] text-muted">{item.label}</span>
                <span className={`tabular block text-2xl font-semibold leading-tight ${item.value ? '' : 'text-muted/60'}`}>{item.value}</span>
              </span>
              <Icon name="chevron" size={16} className="text-muted opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          ))}
        </nav>
      )}

      {plans.length > 0 && (
        <button type="button" onClick={() => setPlanDraft(plans[0])} className="mb-8 flex w-full items-center gap-3 rounded-xl border border-accent/25 bg-accent-soft/40 px-4 py-3 text-left text-sm hover:bg-accent-soft/70">
          <Icon name="spark" size={16} className="text-accent" />
          <span className="min-w-0 flex-1 truncate">승인을 기다리는 계획 <strong>{plans.length}건</strong> · {plans[0].title}</span>
          <span className="shrink-0 font-medium text-accent">보기</span>
        </button>
      )}

      <div className={`grid grid-cols-1 gap-x-10 gap-y-8 ${showCases && info.views.includes('tasks') ? 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : ''}`}>
        {showCases && (
          <Panel title="처리할 신청 건" count={waiting.length}
            action={<button type="button" onClick={() => setView('scholarship')} className="flex items-center gap-1 text-[13px] text-muted hover:text-foreground">전체<Icon name="chevron" size={13} /></button>}>
            <ul>
              {waiting.slice(0, LIMIT).map(record => (
                <li key={record.id}>
                  <button type="button" onClick={() => openCase(record.id)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-block">
                    <StateIcon state={record.state} />
                    <span className="tabular w-[104px] shrink-0 text-sm font-semibold">{record.id}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">{nextStepLabel(record)}</span>
                    <span className="hidden shrink-0 text-[13px] text-muted sm:inline">{record.studentAlias}</span>
                  </button>
                </li>
              ))}
              {!waiting.length && <li className="py-6 text-sm text-muted">지금 처리할 신청 건이 없어요</li>}
            </ul>
            {waiting.length > LIMIT && <button type="button" onClick={() => setView('scholarship')} className="mt-1 text-[13px] text-muted hover:text-foreground">{waiting.length - LIMIT}건 더 보기</button>}
          </Panel>
        )}

        {info.views.includes('tasks') && (
          <Panel title="내 카드" count={mine.length}
            action={<button type="button" onClick={() => setView('tasks')} className="flex items-center gap-1 text-[13px] text-muted hover:text-foreground">업무함<Icon name="chevron" size={13} /></button>}>
            <ul>
              {mine.slice(0, LIMIT).map(task => {
                const late = task.dueDate !== null && diffDays(today, task.dueDate) <= 0;
                return (
                  <li key={task.id} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-block">
                    <button type="button" aria-label={`${task.title} 완료`} onClick={() => void setTaskStatus(task.id, 'done')} className="rounded-full outline-none hover:opacity-60 focus-visible:ring-2 focus-visible:ring-accent"><TaskStatusIcon status={task.status} /></button>
                    <button type="button" onClick={() => { if (task.workId) { setView('tasks'); openWork(task.workId); } }} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm">{task.title}</span>
                      <span className="block truncate text-xs text-muted">{workTitle(task.workId)}</span>
                    </button>
                    {task.dueDate && <span className={`tabular shrink-0 text-xs ${late ? 'font-semibold text-danger' : 'text-muted'}`}>{dueLabel(task.dueDate, today)}</span>}
                  </li>
                );
              })}
              {!mine.length && <li className="py-6 text-sm text-muted">남은 카드가 없어요</li>}
            </ul>
            {mine.length > LIMIT && <button type="button" onClick={() => setView('tasks')} className="mt-1 text-[13px] text-muted hover:text-foreground">{mine.length - LIMIT}개 더 보기</button>}
          </Panel>
        )}
      </div>
    </>
  );
}
