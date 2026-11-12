"use client";

import { useState } from 'react';
import { Button, Card } from '@heroui/react';
import { addDays, diffDays, dueLabel, formatDay } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import { needsAttention, PHASES, phaseOf, visibleCases } from '@/lib/scholarship/model.ts';
import { Icon, PageHeader } from './ui';
import { Composer } from './workspace';
import { useWorkspace } from './workspace-context';

export function HomeView({ examples }: { examples: string[] }) {
  const { data, today, role, proposePlan, setView, setTaskStatus, openWork } = useWorkspace();
  const [text, setText] = useState('');
  const info = roleInfo(role);
  const briefing = data.settings.briefing;

  const mine = data.tasks.filter(task => task.status !== 'done' && task.ownerRole === role);
  const dueTasks = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) <= 0).sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  const nextTasks = mine.filter(task => !task.dueDate || diffDays(today, task.dueDate) > 0).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')).slice(0, 5);
  const upcoming = data.events.filter(event => diffDays(today, event.date) >= 0 && event.date <= addDays(today, 14)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  const cases = visibleCases(data.cases, role);
  const program = data.programs[0];
  const attention = cases.filter(record => needsAttention(record, program)).length;
  const submit = () => { if (text.trim()) { proposePlan(text); setText(''); } };

  return (
    <>
      <PageHeader title="오늘" meta={formatDay(today)} />

      {info.canUseAssistant && (
        <Card className="mb-5">
          <Card.Content className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="spark" size={16} />업무 등록</div>
            <Composer value={text} onChange={setText} onSubmit={submit} examples={examples} />
            <div className="flex justify-end"><Button variant="primary" isDisabled={!text.trim()} onPress={submit}>계획 만들기</Button></div>
          </Card.Content>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {briefing !== 'off' && (
          <Card>
            <Card.Header><Card.Title>할 일</Card.Title></Card.Header>
            <Card.Content className="flex flex-col">
              {[...dueTasks, ...(briefing === 'all' ? nextTasks : [])].map(task => (
                <div key={task.id} className="flex items-center gap-3 border-b border-border/60 py-2.5 last:border-0">
                  <button type="button" aria-label={`${task.title} 완료`} onClick={() => void setTaskStatus(task.id, 'done')} className="grid size-5 shrink-0 place-items-center rounded-full border border-border text-transparent hover:border-accent hover:text-accent"><Icon name="check" size={12} /></button>
                  <button type="button" onClick={() => { if (task.workId) { setView('tasks'); openWork(task.workId); } }} className="min-w-0 flex-1 truncate text-left text-[15px] hover:text-accent">{task.title}</button>
                  {task.dueDate && <span className={`tabular shrink-0 text-xs font-medium ${diffDays(today, task.dueDate) <= 0 ? 'text-danger' : 'text-muted'}`}>{dueLabel(task.dueDate, today)}</span>}
                </div>
              ))}
              {!dueTasks.length && !(briefing === 'all' && nextTasks.length) && <p className="py-6 text-center text-sm text-muted">오늘 할 일이 없어요</p>}
            </Card.Content>
          </Card>
        )}

        {briefing !== 'off' && (
          <Card>
            <Card.Header><Card.Title>다가오는 일정</Card.Title></Card.Header>
            <Card.Content className="flex flex-col">
              {upcoming.map(event => (
                <button key={event.id} type="button" onClick={() => setView('calendar')} className="flex items-center gap-3 border-b border-border/60 py-2.5 text-left last:border-0 hover:text-accent">
                  <span className="tabular w-12 shrink-0 text-xs font-semibold text-accent">{dueLabel(event.date, today)}</span>
                  <span className="min-w-0 flex-1 truncate text-[15px]">{event.title}</span>
                  <span className="tabular shrink-0 text-xs text-muted">{formatDay(event.date)}{event.time ? ` ${event.time}` : ''}</span>
                </button>
              ))}
              {!upcoming.length && <p className="py-6 text-center text-sm text-muted">2주 안에 일정이 없어요</p>}
            </Card.Content>
          </Card>
        )}

        {info.views.includes('scholarship') && cases.length > 0 && (
          <Card className="lg:col-span-2">
            <Card.Header className="flex-row items-center justify-between">
              <Card.Title>{program.name}</Card.Title>
              <Button size="sm" variant="tertiary" onPress={() => setView('scholarship')}>열기<Icon name="chevron" size={14} /></Button>
            </Card.Header>
            <Card.Content>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {PHASES.map(phase => (
                  <div key={phase.id} className="rounded-lg bg-default px-3 py-2.5">
                    <div className="text-xs text-muted">{phase.label}</div>
                    <div className="tabular text-xl font-bold">{cases.filter(record => phaseOf(record.state) === phase.id).length}</div>
                  </div>
                ))}
                <div className="rounded-lg bg-accent-soft px-3 py-2.5">
                  <div className="text-xs text-accent-soft-foreground">확인 필요</div>
                  <div className="tabular text-xl font-bold text-accent">{attention}</div>
                </div>
              </div>
            </Card.Content>
          </Card>
        )}
      </div>
    </>
  );
}
