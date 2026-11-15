"use client";

import { useMemo, useState } from 'react';
import { Button, Dropdown } from '@heroui/react';
import { dueLabel, diffDays, formatDay, todayISO } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import { WORK_KIND_LABELS, type TaskCard, type TaskStatus, type Work } from '@/lib/core/types.ts';
import { DOC_KIND_LABELS } from '@/lib/documents.ts';
import { needsAttention, nextStepLabel } from '@/lib/scholarship/model.ts';
import { cardClass, Dialog, Empty, Icon, inputBase, linkClass, listClass, Meta, PageHeader, Panel, RowNumber, rowClass, Segmented, TaskStatusIcon, ToggleSection } from './ui';
import { useWorkspace } from './workspace-context';

type Progress = 'before' | 'active' | 'done';
type GroupBy = 'created' | 'due' | 'kind' | 'rate' | 'none';
const GROUPS: { id: GroupBy; label: string }[] = [
  { id: 'created', label: '등록일' }, { id: 'due', label: '기한' }, { id: 'kind', label: '종류' }, { id: 'rate', label: '진행률' }, { id: 'none', label: '전체' },
];
const STATUS_LABELS: Record<TaskStatus, string> = { todo: '진행 전', doing: '진행 중', done: '완료' };
const NEXT_STATUS: Record<TaskStatus, TaskStatus> = { todo: 'doing', doing: 'done', done: 'todo' };

function progressOf(tasks: TaskCard[]): Progress {
  if (tasks.length && tasks.every(task => task.status === 'done')) return 'done';
  return tasks.some(task => task.status !== 'todo') ? 'active' : 'before';
}

function groupKey(work: Work, tasks: TaskCard[], by: GroupBy): { key: string; label: string } {
  if (by === 'created') { const day = todayISO(new Date(work.createdAt)); return { key: day, label: day }; }
  if (by === 'due') return work.dueDate ? { key: work.dueDate, label: work.dueDate } : { key: '9999', label: '기한 없음' };
  if (by === 'kind') return { key: work.kind, label: WORK_KIND_LABELS[work.kind] };
  if (by === 'rate') {
    const rate = tasks.length ? tasks.filter(task => task.status === 'done').length / tasks.length : 0;
    return rate === 0 ? { key: '0', label: '0%' } : rate < 0.5 ? { key: '1', label: '1–49%' } : rate < 1 ? { key: '2', label: '50–99%' } : { key: '3', label: '100%' };
  }
  return { key: 'all', label: '전체' };
}

export function TasksView() {
  const { data, today, openWorkId, openWork, setCommandOpen, role, setTaskStatus } = useWorkspace();
  const [tab, setTab] = useState<Progress>('active');
  const [groupBy, setGroupBy] = useState<GroupBy>('none');
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  const byWork = useMemo(() => {
    const map = new Map<string, TaskCard[]>();
    for (const task of data.tasks) if (task.workId) map.set(task.workId, [...(map.get(task.workId) ?? []), task]);
    return map;
  }, [data.tasks]);

  const work = data.works.find(item => item.id === openWorkId);
  if (work) return <WorkDetail work={work} tasks={byWork.get(work.id) ?? []} onBack={() => openWork(null)} />;

  const works = data.works.map(item => ({ work: item, tasks: byWork.get(item.id) ?? [] })).map(item => ({ ...item, progress: progressOf(item.tasks) }));
  const counts = { before: 0, active: 0, done: 0 };
  works.forEach(item => { counts[item.progress]++; });
  const sections = new Map<string, { label: string; items: typeof works }>();
  for (const item of works.filter(entry => entry.progress === tab)) {
    const { key, label } = groupKey(item.work, item.tasks, groupBy);
    const section = sections.get(key) ?? { label, items: [] };
    section.items.push(item);
    sections.set(key, section);
  }
  const ordered = [...sections.entries()].sort(([a], [b]) => (groupBy === 'created' ? b.localeCompare(a) : a.localeCompare(b)));
  const toggle = (key: string) => setOpen(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  // Sections start open; the set remembers the ones the user folded.
  const isOpen = (key: string) => !open.has(`${tab}:${groupBy}:${key}`);
  const allOpen = ordered.every(([key]) => isOpen(key));
  const tabWorkIds = new Set(works.filter(entry => entry.progress === tab).map(entry => entry.work.id));
  const tabTasks = data.tasks.filter(task => task.workId && tabWorkIds.has(task.workId))
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));

  return (
    <>
      <PageHeader title="업무함" meta={`업무 ${data.works.length}개`}
        actions={roleInfo(role).canUseAssistant && <Button variant="primary" onPress={() => setCommandOpen(true)}><Icon name="plus" size={16} />업무 등록</Button>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented label="진행 상태" value={tab} onChange={setTab} options={[{ id: 'before', label: '진행 전', count: counts.before }, { id: 'active', label: '진행 중', count: counts.active }, { id: 'done', label: '완료', count: counts.done }]} />
        <div className="flex items-center gap-2">
          {groupBy !== 'none' && ordered.length > 1 && (
            <Button size="sm" variant="ghost" onPress={() => setOpen(previous => { const next = new Set(previous); ordered.forEach(([key]) => { const id = `${tab}:${groupBy}:${key}`; if (allOpen) next.add(id); else next.delete(id); }); return next; })}>{allOpen ? '모두 접기' : '모두 펼치기'}</Button>
          )}
          <Dropdown>
            <Button variant="outline" aria-label="보기 기준"><Icon name="list" size={16} />{GROUPS.find(item => item.id === groupBy)?.label}</Button>
            <Dropdown.Popover placement="bottom end">
              <Dropdown.Menu aria-label="보기 기준" selectionMode="single" selectedKeys={new Set([groupBy])} onAction={key => setGroupBy(key as GroupBy)}>
                {GROUPS.map(item => <Dropdown.Item key={item.id} id={item.id} textValue={item.label}>{item.label}<Dropdown.ItemIndicator /></Dropdown.Item>)}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </div>
      </div>

      {!ordered.length && <Empty icon="tasks">{STATUS_LABELS[tab === 'before' ? 'todo' : tab === 'active' ? 'doing' : 'done']} 업무가 없어요</Empty>}
      {groupBy === 'none'
        ? <WorkGrid items={ordered.flatMap(([, section]) => section.items)} today={today} onOpen={openWork} />
        : ordered.map(([key, section]) => (
            <ToggleSection key={key} label={section.label} count={section.items.length} open={isOpen(key)} onToggle={() => toggle(`${tab}:${groupBy}:${key}`)}>
              <WorkGrid items={section.items} today={today} onOpen={openWork} />
            </ToggleSection>
          ))}

      {tabTasks.length > 0 && (
        <Panel title="카드" count={tabTasks.length} className="mt-6">
          <ul className={listClass}>
            {tabTasks.map((task, index) => (
              <li key={task.id}>
                <div className={rowClass}>
                  <RowNumber n={index + 1} />
                  <button type="button" onClick={() => void setTaskStatus(task.id, NEXT_STATUS[task.status])} aria-label={`${task.title}: ${STATUS_LABELS[task.status]}. 눌러서 변경`} className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"><TaskStatusIcon status={task.status} size={18} /></button>
                  <button type="button" onClick={() => task.workId && openWork(task.workId)} className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none">
                    <span className={`min-w-0 flex-1 truncate font-medium ${task.status === 'done' ? 'text-muted line-through' : ''}`}>{task.title}</span>
                    <span className="hidden max-w-[40%] truncate text-xs text-muted sm:inline">{data.works.find(item => item.id === task.workId)?.title}</span>
                    <span className="tabular w-14 shrink-0 text-right text-xs text-muted">{task.dueDate ? dueLabel(task.dueDate, today) : ''}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function WorkGrid({ items, today, onOpen }: { items: { work: Work; tasks: TaskCard[] }[]; today: string; onOpen: (id: string) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(180px,200px))]">
      {items.map(({ work, tasks }) => {
        const done = tasks.filter(task => task.status === 'done').length;
        const next = tasks.filter(task => task.status !== 'done').sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'))[0];
        return (
          <button key={work.id} type="button" onClick={() => onOpen(work.id)} aria-label={`${work.title} 열기`}
            className={`flex min-w-0 flex-col gap-4 p-6 text-left outline-none transition-shadow hover:shadow-nav focus-visible:ring-2 focus-visible:ring-accent ${cardClass}`}>
            <strong className="line-clamp-2 text-base font-semibold leading-snug">{work.title}</strong>
            <span className="flex flex-col gap-1" aria-label={`완료 ${done}/${tasks.length}`}>
              <span className="h-1.5 overflow-hidden rounded-full bg-block-strong"><span className="block h-full rounded-full bg-accent" style={{ width: `${tasks.length ? (done / tasks.length) * 100 : 0}%` }} /></span>
              <span className="tabular text-xs text-muted">{done}/{tasks.length}</span>
            </span>
            <span className="flex min-h-0 flex-1 flex-col gap-1">
              <span className="text-[13px] font-medium text-foreground/80">{next ? '다음 할 일' : '완료'}</span>
              <span className="line-clamp-2 text-[13px] text-muted">{next ? next.title : '모든 카드를 마쳤어요'}</span>
            </span>
            {work.dueDate && <span className="tabular w-fit rounded-full bg-foreground px-3 py-1.5 text-xs text-background">{dueLabel(work.dueDate, today)}</span>}
          </button>
        );
      })}
    </div>
  );
}

function WorkDetail({ work, tasks, onBack }: { work: Work; tasks: TaskCard[]; onBack: () => void }) {
  const { data, today, setTaskStatus, addTask, setView } = useWorkspace();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [handover, setHandover] = useState(false);
  const events = data.events.filter(event => event.workId === work.id).sort((a, b) => a.date.localeCompare(b.date));
  const documents = data.documents.filter(document => document.workId === work.id && document.isLatest);
  const program = data.programs.find(item => item.id === work.programId);
  const cases = program ? data.cases.filter(record => record.programId === program.id) : [];
  const sorted = [...tasks].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const submit = async () => { const result = await addTask(title, due || null, work.id); if (result.ok) { setTitle(''); setDue(''); } };

  const summary = [
    `업무: ${work.title} (${WORK_KIND_LABELS[work.kind]})`,
    work.dueDate ? `기한: ${formatDay(work.dueDate)} (${dueLabel(work.dueDate, today)})` : '기한: 없음',
    '',
    `남은 카드 ${tasks.filter(task => task.status !== 'done').length}개`,
    ...sorted.filter(task => task.status !== 'done').map(task => `- [${STATUS_LABELS[task.status]}] ${task.title}${task.dueDate ? ` · ${formatDay(task.dueDate)}` : ''} · ${roleInfo(task.ownerRole).label}`),
    '',
    `다가오는 일정 ${events.filter(event => diffDays(today, event.date) >= 0).length}건`,
    ...events.filter(event => diffDays(today, event.date) >= 0).map(event => `- ${formatDay(event.date)} ${event.title}`),
    '',
    `문서 ${documents.length}건 (최신본 기준)`,
    ...(program ? ['', `장학 신청 ${cases.length}건 · 확인 필요 ${cases.filter(record => needsAttention(record, program)).length}건`, ...cases.filter(record => needsAttention(record, program)).map(record => `- ${record.id}: ${nextStepLabel(record)}`)] : []),
  ].join('\n');

  return (
    <>
      <button type="button" onClick={onBack} className={`${linkClass} -ml-3 mb-2`}><Icon name="back" size={16} />업무함</button>
      <PageHeader title={work.title}
        meta={<Meta items={[<span key="kind" className="font-medium text-accent">{WORK_KIND_LABELS[work.kind]}</span>, work.dueDate ? `${formatDay(work.dueDate)} · ${dueLabel(work.dueDate, today)}` : null, `카드 ${tasks.filter(task => task.status === 'done').length}/${tasks.length}`]} />}
        actions={<>
          {program && <Button variant="outline" onPress={() => setView('scholarship')}><Icon name="award" size={16} />신청 건 {cases.length}</Button>}
          <Button variant="outline" onPress={() => setHandover(true)}>인계 요약</Button>
        </>} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="카드" count={tasks.length} className="self-start">
          <ul className={listClass}>
            {sorted.map((task, index) => (
              <li key={task.id} className={rowClass}>
                <RowNumber n={index + 1} />
                <button type="button" onClick={() => void setTaskStatus(task.id, NEXT_STATUS[task.status])} aria-label={`${task.title}: ${STATUS_LABELS[task.status]}. 눌러서 변경`}
                  className="flex w-20 shrink-0 items-center gap-2 rounded-md py-1 text-left text-xs text-muted outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"><TaskStatusIcon status={task.status} size={18} />{STATUS_LABELS[task.status]}</button>
                <span className={`min-w-0 flex-1 truncate font-medium ${task.status === 'done' ? 'text-muted line-through' : ''}`}>{task.title}</span>
                <span className="hidden shrink-0 text-xs text-muted sm:inline">{roleInfo(task.ownerRole).label}</span>
                {task.dueDate && <span className={`tabular w-14 shrink-0 text-right text-xs font-medium ${task.status !== 'done' && diffDays(today, task.dueDate) <= 0 ? 'text-danger' : 'text-muted'}`}>{dueLabel(task.dueDate, today)}</span>}
              </li>
            ))}
            {!tasks.length && <li className="px-4 py-6 text-center text-sm text-muted">카드가 없어요</li>}
          </ul>
          <form className="flex flex-wrap gap-2 p-2 pt-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
            <input aria-label="새 카드 이름" value={title} onChange={event => setTitle(event.target.value)} placeholder="카드 추가" maxLength={80} className={`${inputBase} h-11 min-w-40 flex-1`} />
            <input aria-label="기한" type="date" value={due} onChange={event => setDue(event.target.value)} className={`${inputBase} h-11 w-44`} />
            <Button type="submit" variant="secondary" isDisabled={!title.trim()}>추가</Button>
          </form>
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel title="일정" count={events.length}>
            <ul className={listClass}>
              {events.map((event, index) => (
                <li key={event.id} className="flex min-h-11 items-center gap-3 px-4 text-sm">
                  <RowNumber n={index + 1} />
                  <span className="min-w-0 flex-1 truncate font-medium">{event.title.split(' · ').pop()}</span>
                  <span className="tabular shrink-0 text-xs text-muted">{formatDay(event.date)}{event.time ? ` ${event.time}` : ''}</span>
                </li>
              ))}
              {!events.length && <li className="px-3 py-5 text-center text-sm text-muted">일정이 없어요</li>}
            </ul>
          </Panel>
          <Panel title="문서" count={documents.length} action={<Button size="sm" variant="ghost" onPress={() => setView('documents')}>문서<Icon name="chevron" size={14} /></Button>}>
            <ul className={listClass}>
              {documents.slice(0, 5).map((document, index) => (
                <li key={document.id} className="flex min-h-11 items-center gap-3 px-4 text-sm"><RowNumber n={index + 1} /><Icon name="file" size={18} className="text-muted" /><span className="min-w-0 flex-1 truncate font-medium">{document.name}</span><span className="shrink-0 text-xs text-muted">{DOC_KIND_LABELS[document.kind]}</span></li>
              ))}
              {!documents.length && <li className="px-3 py-5 text-center text-sm text-muted">문서가 없어요</li>}
            </ul>
          </Panel>
        </div>
      </div>

      <Dialog title="인계 요약" open={handover} onClose={() => setHandover(false)} size="md"
        footer={<Button variant="primary" onPress={() => { void navigator.clipboard?.writeText(summary); setHandover(false); }}>복사</Button>}>
        <pre className="whitespace-pre-wrap rounded-2xl bg-block p-4 font-sans text-sm leading-relaxed">{summary}</pre>
      </Dialog>
    </>
  );
}
