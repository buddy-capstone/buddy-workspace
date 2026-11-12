"use client";

import { useState } from 'react';
import { Button } from '@heroui/react';
import { addDays, diffDays, dueLabel, formatDay } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import { needsAttention, PHASES, phaseOf, visibleCases } from '@/lib/scholarship/model.ts';
import { Icon, PageHeader, Panel, StatCard, TaskStatusIcon } from './ui';
import { useWorkspace } from './workspace-context';

const PHASE_OPACITY = [1, 0.75, 0.55, 0.38, 0.22];

export function HomeView({ examples }: { examples: string[] }) {
  const { data, today, role, proposePlan, setView, setTaskStatus, openWork } = useWorkspace();
  const [text, setText] = useState('');
  const info = roleInfo(role);
  const briefing = data.settings.briefing;

  const mine = data.tasks.filter(task => task.status !== 'done' && task.ownerRole === role);
  const dueTasks = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) <= 0).sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  const weekTasks = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) <= 7);
  const nextTasks = mine.filter(task => !task.dueDate || diffDays(today, task.dueDate) > 0).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')).slice(0, 6);
  const shownTasks = [...dueTasks, ...(briefing === 'all' ? nextTasks : [])];
  const upcoming = data.events.filter(event => diffDays(today, event.date) >= 0 && event.date <= addDays(today, 14)).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '')).slice(0, 7);
  const cases = visibleCases(data.cases, role);
  const program = data.programs[0];
  const attention = cases.filter(record => needsAttention(record, program)).length;
  const waitingPlans = data.plans.filter(plan => plan.status === 'draft').length;
  const approvals = cases.filter(record => record.state === 'APPROVAL_PENDING').length;
  const works = data.works.map(work => ({ work, tasks: data.tasks.filter(task => task.workId === work.id) })).filter(item => item.tasks.some(task => task.status !== 'done')).sort((a, b) => (a.work.dueDate ?? '9').localeCompare(b.work.dueDate ?? '9'));
  const submit = () => { if (text.trim()) { proposePlan(text); setText(''); } };
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title;
  const showCases = info.views.includes('scholarship') && cases.length > 0;

  return (
    <>
      <PageHeader title="오늘" meta={formatDay(today)} />

      {info.canUseAssistant && (
        <div className="mb-5">
          <form className="flex items-center gap-2 rounded-2xl bg-stat p-2 pl-4 focus-within:ring-2 focus-within:ring-accent/30" onSubmit={event => { event.preventDefault(); submit(); }}>
            <Icon name="spark" size={18} className="text-accent" />
            <input aria-label="업무 설명" value={text} maxLength={500} onChange={event => setText(event.target.value)} placeholder="어떤 업무가 들어왔나요? 기한과 함께 적어 주세요."
              className="h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted" />
            <Button type="submit" variant="primary" isDisabled={!text.trim()}>계획 만들기</Button>
          </form>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-2">
            {examples.map(example => (
              <button key={example} type="button" onClick={() => setText(example)} className="flex min-w-0 max-w-full items-center gap-1.5 text-[13px] text-muted hover:text-foreground">
                <Icon name="plus" size={12} /><span className="truncate">{example}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="오늘 할 일" value={dueTasks.length} note={`남은 카드 ${mine.length}`} onClick={info.views.includes('tasks') ? () => setView('tasks') : undefined} />
        <StatCard tone="gray" label="7일 안 마감" value={weekTasks.length} note={weekTasks[0]?.dueDate ? `가장 빠른 ${dueLabel(weekTasks.sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))[0].dueDate!, today)}` : undefined} onClick={info.views.includes('calendar') ? () => setView('calendar') : undefined} />
        {showCases
          ? <StatCard label="확인 필요" value={attention} note={`신청 ${cases.length}건`} onClick={() => setView('scholarship')} />
          : <StatCard label="진행 중 업무" value={works.length} />}
        {info.views.includes('approvals')
          ? <StatCard tone="gray" label={role === 'FINAL_APPROVER' ? '결재 대기' : '승인 대기'} value={role === 'FINAL_APPROVER' ? approvals : waitingPlans + approvals} note={role === 'FINAL_APPROVER' ? undefined : `계획 ${waitingPlans} · 결재 ${approvals}`} onClick={() => setView('approvals')} />
          : <StatCard tone="gray" label="다가오는 일정" value={upcoming.length} note="2주 안" />}
      </div>

      <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {briefing !== 'off' && (
          <Panel title="할 일" count={shownTasks.length} action={info.views.includes('tasks') && <Button size="sm" variant="ghost" onPress={() => setView('tasks')}>업무함<Icon name="chevron" size={14} /></Button>}>
            <ul className="px-2 pb-2">
              {shownTasks.map(task => (
                <li key={task.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface">
                  <button type="button" aria-label={`${task.title} 완료`} onClick={() => void setTaskStatus(task.id, 'done')} className="rounded-full outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-accent"><TaskStatusIcon status={task.status} /></button>
                  <button type="button" onClick={() => { if (task.workId) { setView('tasks'); openWork(task.workId); } }} className="min-w-0 flex-1 text-left hover:text-accent">
                    <span className="block truncate text-[15px]">{task.title}</span>
                    {workTitle(task.workId) && <span className="block truncate text-xs text-muted">{workTitle(task.workId)}</span>}
                  </button>
                  {task.dueDate && <span className={`tabular shrink-0 text-xs font-medium ${diffDays(today, task.dueDate) <= 0 ? 'text-danger' : 'text-muted'}`}>{dueLabel(task.dueDate, today)}</span>}
                </li>
              ))}
              {!shownTasks.length && <li className="px-3 py-8 text-center text-sm text-muted">오늘 할 일이 없어요</li>}
            </ul>
          </Panel>
        )}

        {briefing !== 'off' && (
          <Panel title="다가오는 일정" count={upcoming.length} action={info.views.includes('calendar') && <Button size="sm" variant="ghost" onPress={() => setView('calendar')}>캘린더<Icon name="chevron" size={14} /></Button>}>
            <ul className="px-2 pb-2">
              {upcoming.map(event => (
                <li key={event.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
                  <span className="grid w-11 shrink-0 place-items-center rounded-lg bg-surface py-1 leading-tight">
                    <span className="tabular text-[11px] text-muted">{Number(event.date.slice(5, 7))}월</span>
                    <span className="tabular text-base font-semibold">{Number(event.date.slice(8))}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{event.title.split(' · ').pop()}</span>
                    <span className="block truncate text-xs text-muted">{event.time ? `${event.time} · ` : ''}{event.title.includes(' · ') ? event.title.split(' · ')[0] : ''}</span>
                  </span>
                  <span className="tabular shrink-0 text-xs font-medium text-accent">{dueLabel(event.date, today)}</span>
                </li>
              ))}
              {!upcoming.length && <li className="px-3 py-8 text-center text-sm text-muted">2주 안에 일정이 없어요</li>}
            </ul>
          </Panel>
        )}

        {showCases && (
          <Panel title={program.name} className="2xl:col-span-2" action={<Button size="sm" variant="ghost" onPress={() => setView('scholarship')}>열기<Icon name="chevron" size={14} /></Button>}>
            <div className="flex flex-col gap-4 px-5 pb-5">
              <div className="flex h-2.5 gap-1 overflow-hidden rounded-full" aria-hidden="true">
                {PHASES.map((phase, index) => {
                  const count = cases.filter(record => phaseOf(record.state) === phase.id).length;
                  return count ? <span key={phase.id} style={{ flexGrow: count, opacity: PHASE_OPACITY[index] }} className="rounded-full bg-accent" /> : null;
                })}
              </div>
              <div className="grid grid-cols-3 gap-y-3 sm:grid-cols-5">
                {PHASES.map((phase, index) => (
                  <button key={phase.id} type="button" onClick={() => setView('scholarship')} className="flex flex-col gap-0.5 text-left hover:text-accent">
                    <span className="flex items-center gap-1.5 text-xs text-muted"><span className="size-2 rounded-full bg-accent" style={{ opacity: PHASE_OPACITY[index] }} />{phase.label}</span>
                    <span className="tabular text-2xl font-semibold">{cases.filter(record => phaseOf(record.state) === phase.id).length}</span>
                  </button>
                ))}
              </div>
            </div>
          </Panel>
        )}

        {works.length > 0 && info.views.includes('tasks') && (
          <Panel title="진행 중인 업무" count={works.length} className="2xl:col-span-2">
            <ul className="grid grid-cols-1 gap-2 px-3 pb-3 sm:grid-cols-2">
              {works.map(({ work, tasks }) => {
                const done = tasks.filter(task => task.status === 'done').length;
                return (
                  <li key={work.id}>
                    <button type="button" onClick={() => { setView('tasks'); openWork(work.id); }} className="flex w-full flex-col gap-2 rounded-xl bg-surface px-4 py-3 text-left hover:ring-1 hover:ring-border">
                      <span className="flex items-center justify-between gap-3"><span className="truncate text-[15px] font-medium">{work.title}</span>{work.dueDate && <span className="tabular shrink-0 text-xs text-muted">{dueLabel(work.dueDate, today)}</span>}</span>
                      <span className="flex items-center gap-2"><span className="h-1 flex-1 overflow-hidden rounded-full bg-block-strong"><span className="block h-full bg-accent" style={{ width: `${(done / tasks.length) * 100}%` }} /></span><span className="tabular text-xs text-muted">{done}/{tasks.length}</span></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}
