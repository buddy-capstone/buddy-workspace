"use client";

import { useMemo, useState, type ReactNode } from 'react';
import { Button, toast } from '@heroui/react';
import { dueLabel, diffDays, formatDay } from '@/lib/core/dates.ts';
import type { ActionPlan } from '@/lib/core/planner.ts';
import { memberById, roleInfo } from '@/lib/core/roles.ts';
import { WORK_KIND_LABELS, type TaskCard, type TaskStatus, type Work } from '@/lib/core/types.ts';
import { needsAttention, nextStepLabel } from '@/lib/scholarship/model.ts';
import { FileGlyph } from './file-glyph';
import { AvatarStack, Dialog, Empty, Icon, inlineBase, inlineInput, Segmented, TaskStatusIcon } from './ui';
import { AttachButton, CardFields, CommitInput, FieldMenu, newCustomField, type CardValue } from './work-card';
import { useWorkspace } from './workspace-context';

/*
 * Notion-style work space: a board of work cards by progress (or the same
 * works as a table), and each work as a page — title, the card's rows, then
 * the to-do list, the dates and the files.
 */

type Progress = 'before' | 'active' | 'done';
const COLUMNS: { id: Progress; label: string }[] = [{ id: 'before', label: '진행 전' }, { id: 'active', label: '진행 중' }, { id: 'done', label: '완료' }];
const STATUS_LABELS: Record<TaskStatus, string> = { todo: '진행 전', doing: '진행 중', done: '완료' };
const NEXT_STATUS: Record<TaskStatus, TaskStatus> = { todo: 'doing', doing: 'done', done: 'todo' };

function progressOf(work: Work, tasks: TaskCard[]): Progress {
  if (work.closedAt || (tasks.length > 0 && tasks.every(task => task.status === 'done'))) return 'done';
  return tasks.some(task => task.status !== 'todo') ? 'active' : 'before';
}

function ProgressDot({ progress }: { progress: Progress | 'draft' }) {
  return <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${progress === 'done' ? 'bg-accent' : progress === 'active' ? 'bg-accent/50' : progress === 'draft' ? 'border border-dashed border-muted' : 'bg-control-off'}`} />;
}

export function TasksView() {
  const { data, today, openWorkId, openWork, startManual, openPlan, role, setView } = useWorkspace();
  const [layout, setLayout] = useState<'board' | 'table'>('board');

  const byWork = useMemo(() => {
    const map = new Map<string, TaskCard[]>();
    for (const task of data.tasks) if (task.workId) map.set(task.workId, [...(map.get(task.workId) ?? []), task]);
    return map;
  }, [data.tasks]);

  const work = data.works.find(item => item.id === openWorkId);
  if (work) return <WorkPage key={work.id} work={work} tasks={byWork.get(work.id) ?? []} onBack={() => openWork(null)} />;

  const canWork = roleInfo(role).canUseAssistant;
  const works = data.works.map(item => ({ work: item, tasks: byWork.get(item.id) ?? [] })).map(item => ({ ...item, progress: progressOf(item.work, item.tasks) }))
    .sort((a, b) => (a.work.dueDate ?? '9').localeCompare(b.work.dueDate ?? '9'));
  const drafts = canWork ? data.plans.filter(plan => plan.status === 'draft').sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
  const docCount = (id: string) => data.documents.filter(document => document.workId === id && document.isLatest).length;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">업무함</h1>
        <span className="tabular text-sm text-muted">{data.works.length}</span>
        <div className="ml-auto flex items-center gap-2">
          <Segmented label="보기" value={layout} onChange={setLayout} options={[{ id: 'board', label: '보드' }, { id: 'table', label: '표' }]} />
          {canWork && <Button variant="outline" className="hidden sm:inline-flex" onPress={() => setView('assistant')}><Icon name="chat" size={16} />AI와 만들기</Button>}
          {canWork && <Button variant="primary" className="hidden sm:inline-flex" onPress={startManual}><Icon name="plus" size={16} />새 업무</Button>}
        </div>
      </div>

      {layout === 'board' ? (
        <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-4 md:-mx-10 md:px-10">
          {drafts.length > 0 && (
            <Column label="초안" count={drafts.length} progress="draft">
              {drafts.map(plan => <DraftCard key={plan.id} plan={plan} onOpen={() => openPlan(plan.id)} />)}
            </Column>
          )}
          {COLUMNS.map(column => {
            const items = works.filter(item => item.progress === column.id);
            return (
              <Column key={column.id} label={column.label} count={items.length} progress={column.id}>
                {items.map(({ work: item, tasks }) => <WorkCard key={item.id} work={item} tasks={tasks} documents={docCount(item.id)} today={today} onOpen={() => openWork(item.id)} />)}
                {!items.length && <p className="px-1 py-3 text-[13px] text-muted">없음</p>}
                {canWork && column.id === 'before' && <button type="button" onClick={startManual} className="flex h-9 items-center gap-2 rounded-lg px-2 text-[13px] text-muted outline-none transition-colors hover:bg-block-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"><Icon name="plus" size={16} />새 업무</button>}
              </Column>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-4 py-2.5 font-medium">업무</th><th className="w-24 px-3 py-2.5 font-medium">상태</th><th className="w-36 px-3 py-2.5 font-medium">기한</th>
                <th className="w-32 px-3 py-2.5 font-medium">할 일</th><th className="w-28 px-3 py-2.5 font-medium">함께</th><th className="w-24 px-3 py-2.5 font-medium">종류</th>
              </tr>
            </thead>
            <tbody>
              {works.map(({ work: item, tasks, progress }) => {
                const done = tasks.filter(task => task.status === 'done').length;
                return (
                  <tr key={item.id} tabIndex={0} onClick={() => openWork(item.id)} onKeyDown={event => { if (event.key === 'Enter') openWork(item.id); }}
                    className="cursor-pointer border-b border-border/60 outline-none transition-colors last:border-0 hover:bg-block focus-visible:bg-stat">
                    <td className="px-4 py-2.5 font-medium">{item.title}</td>
                    <td className="px-3 py-2.5"><span className="inline-flex items-center gap-2 text-[13px]"><ProgressDot progress={progress} />{COLUMNS.find(column => column.id === progress)?.label}</span></td>
                    <td className="tabular whitespace-nowrap px-3 py-2.5 text-[13px] text-muted">{item.dueDate && item.fields.includes('due') ? `${formatDay(item.dueDate)} · ${dueLabel(item.dueDate, today)}` : ''}</td>
                    <td className="px-3 py-2.5"><Bar done={done} total={tasks.length} /></td>
                    <td className="px-3 py-2.5"><AvatarStack names={item.memberIds.map(id => memberById(id)?.name ?? '').filter(Boolean)} /></td>
                    <td className="px-3 py-2.5 text-[13px] text-muted">{WORK_KIND_LABELS[item.kind]}</td>
                  </tr>
                );
              })}
              {!works.length && <tr><td colSpan={6}><Empty icon="board">업무가 없어요</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Column({ label, count, progress, children }: { label: string; count: number; progress: Progress | 'draft'; children: ReactNode }) {
  return (
    <section aria-label={label} className="flex w-[280px] shrink-0 flex-col gap-2 rounded-2xl bg-block-strong/60 p-2">
      <h2 className="flex h-8 items-center gap-2 px-2 text-[13px] font-medium"><ProgressDot progress={progress} />{label}<span className="tabular text-muted">{count}</span></h2>
      {children}
    </section>
  );
}

function Bar({ done, total }: { done: number; total: number }) {
  if (!total) return <span className="text-xs text-muted">할 일 없음</span>;
  return (
    <span className="flex items-center gap-2" aria-label={`할 일 ${done}/${total}`}>
      <span className="h-1 flex-1 overflow-hidden rounded-full bg-block-strong"><span className="block h-full rounded-full bg-accent" style={{ width: `${(done / total) * 100}%` }} /></span>
      <span className="tabular text-xs text-muted">{done}/{total}</span>
    </span>
  );
}

function WorkCard({ work, tasks, documents, today, onOpen }: { work: Work; tasks: TaskCard[]; documents: number; today: string; onOpen: () => void }) {
  const done = tasks.filter(task => task.status === 'done').length;
  const late = work.dueDate !== null && !work.closedAt && done < tasks.length && diffDays(today, work.dueDate) < 0;
  const conditions = work.requirements.length;
  return (
    <button type="button" onClick={onOpen} aria-label={`${work.title} 열기`}
      className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface p-3 text-left outline-none transition-colors hover:border-accent/40 focus-visible:ring-2 focus-visible:ring-accent">
      <strong className="line-clamp-2 text-sm font-medium leading-snug">{work.title}</strong>
      <Bar done={done} total={tasks.length} />
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {work.fields.includes('due') && work.dueDate && <span className={`tabular flex items-center gap-1 ${late ? 'font-medium text-danger' : ''}`}><Icon name="calendar" size={14} />{formatDay(work.dueDate).replace(/ \(.\)$/, '')} · {dueLabel(work.dueDate, today)}</span>}
        {work.fields.includes('requirements') && conditions > 0 && <span className="tabular flex items-center gap-1"><Icon name="flag" size={14} />{work.requirements.filter(item => item.done).length}/{conditions}</span>}
        {work.fields.includes('documents') && documents > 0 && <span className="tabular flex items-center gap-1"><Icon name="clip" size={14} />{documents}</span>}
      </span>
      <span className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{WORK_KIND_LABELS[work.kind]}</span>
        {work.fields.includes('members') && <AvatarStack names={work.memberIds.map(id => memberById(id)?.name ?? '').filter(Boolean)} size={22} />}
      </span>
    </button>
  );
}

function DraftCard({ plan, onOpen }: { plan: ActionPlan; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`${plan.title} 초안 열기`}
      className="flex flex-col gap-2 rounded-xl border border-dashed border-control-hover bg-surface p-3 text-left outline-none transition-colors hover:border-accent focus-visible:ring-2 focus-visible:ring-accent">
      <strong className="line-clamp-2 text-sm font-medium leading-snug">{plan.title || '이름 없는 업무'}</strong>
      <span className="tabular text-xs text-muted">할 일 {plan.tasks.length} · 일정 {plan.events.length} · 폴더 {plan.folders.length}{plan.files.length ? ` · 문서 ${plan.files.length}` : ''}</span>
      <span className="flex items-center justify-between text-xs"><span className="text-muted">{plan.dueDate ? formatDay(plan.dueDate) : '기한 없음'}</span><span className="font-medium text-accent">AI 초안 · 확인 필요</span></span>
    </button>
  );
}

function WorkPage({ work, tasks, onBack }: { work: Work; tasks: TaskCard[]; onBack: () => void }) {
  const { data, today, me, setTaskStatus, addTask, setView, updateWork, uploadFiles, openInDocuments } = useWorkspace();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [handover, setHandover] = useState(false);
  const events = data.events.filter(event => event.workId === work.id).sort((a, b) => a.date.localeCompare(b.date));
  const documents = data.documents.filter(document => document.workId === work.id && document.isLatest).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rootFolder = data.folders.find(folder => folder.workId === work.id && folder.parentId === null);
  const folderName = (id: string | null) => data.folders.find(folder => folder.id === id)?.name ?? '';
  const program = data.programs.find(item => item.id === work.programId);
  const cases = program ? data.cases.filter(record => record.programId === program.id) : [];
  const sorted = [...tasks].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const done = tasks.filter(task => task.status === 'done').length;
  const progress = progressOf(work, tasks);
  const save = async (patch: Parameters<typeof updateWork>[1], summary: string) => { const result = await updateWork(work.id, patch, summary); if (!result.ok) toast.danger(result.error); };
  const submit = async () => { const result = await addTask(title, due || null, work.id); if (result.ok) { setTitle(''); setDue(''); } else toast.danger(result.error); };
  const copyInvite = () => {
    const link = `${window.location.origin}${window.location.pathname}#/invite/${work.inviteCode}`;
    void navigator.clipboard?.writeText(link).then(() => toast.success('초대 링크를 복사했어요. 이 브라우저에서만 열려요.'), () => toast.danger('복사하지 못했어요.'));
  };

  const value: CardValue = {
    kind: work.kind, dueDate: work.dueDate, requester: work.requester, requirements: work.requirements,
    memberIds: [work.ownerId, ...work.memberIds.filter(id => id !== work.ownerId)], ownerId: work.ownerId, customFields: work.customFields, fields: work.fields, description: work.description,
  };

  const summary = [
    `업무: ${work.title} (${WORK_KIND_LABELS[work.kind]})`,
    work.dueDate ? `기한: ${formatDay(work.dueDate)} (${dueLabel(work.dueDate, today)})` : '기한: 없음',
    work.requester ? `요청자: ${work.requester}` : null,
    `함께하는 사람: ${work.memberIds.map(id => memberById(id)?.name).filter(Boolean).join(', ')}`,
    ...(work.requirements.length ? ['', `필수 조건 ${work.requirements.filter(item => item.done).length}/${work.requirements.length}`, ...work.requirements.map(item => `- [${item.done ? '확인' : '미확인'}] ${item.text}`)] : []),
    '',
    `남은 할 일 ${tasks.length - done}개`,
    ...sorted.filter(task => task.status !== 'done').map(task => `- [${STATUS_LABELS[task.status]}] ${task.title}${task.dueDate ? ` · ${formatDay(task.dueDate)}` : ''}`),
    '',
    `다가오는 일정 ${events.filter(event => diffDays(today, event.date) >= 0).length}건`,
    ...events.filter(event => diffDays(today, event.date) >= 0).map(event => `- ${formatDay(event.date)} ${event.title}`),
    '',
    `문서 ${documents.length}건 (최신본 기준)`,
    ...(program ? ['', `장학 신청 ${cases.length}건 · 확인 필요 ${cases.filter(record => needsAttention(record, program)).length}건`, ...cases.filter(record => needsAttention(record, program)).map(record => `- ${record.id}: ${nextStepLabel(record)}`)] : []),
  ].filter(line => line !== null).join('\n');

  return (
    <div className="mx-auto w-full max-w-[920px]">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={onBack} className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-muted outline-none transition-colors hover:bg-block-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"><Icon name="back" size={16} />업무함</button>
        <span className="text-border">/</span>
        <span className="min-w-0 max-w-[40vw] truncate text-muted">{work.title}</span>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" onPress={() => setHandover(true)}>인계 요약</Button>
          <Button size="sm" variant={work.closedAt ? 'secondary' : 'ghost'} onPress={() => void save({ closedAt: work.closedAt ? null : new Date().toISOString() }, work.closedAt ? '업무 다시 열기' : '업무 완료 표시')}><Icon name="check" size={16} />{work.closedAt ? '완료됨' : '완료로 표시'}</Button>
          <FieldMenu fields={work.fields} onChange={fields => void save({ fields }, '카드 항목 변경')} onAddCustom={() => void save({ customFields: [...work.customFields, newCustomField()] }, '직접 입력 항목 추가')} />
        </div>
      </div>

      <article className="rounded-3xl bg-surface px-5 py-6 shadow-soft md:px-12 md:py-10">
        <CommitInput label="업무 이름" value={work.title} maxLength={60} onCommit={next => void save({ title: next.trim() }, '업무 이름 변경')}
          className={`${inlineBase} -mx-2.5 w-[calc(100%+20px)] py-1 text-[28px] font-semibold leading-tight`} />
        <p className="mb-5 mt-1 flex items-center gap-2 text-[13px] text-muted">
          <ProgressDot progress={progress} />{COLUMNS.find(column => column.id === progress)?.label}
          {tasks.length > 0 && <span className="tabular">· 할 일 {done}/{tasks.length}</span>}
          {work.source === 'ai' && <span>· AI 초안으로 만듦</span>}
        </p>

        <CardFields value={value} today={today} checkable onPatch={(patch, text) => void save(patch, text)}
          membersExtra={<Button size="sm" variant="ghost" className="h-7 gap-1.5 px-2 text-xs text-muted" onPress={copyInvite}><Icon name="link" size={14} />초대 링크 복사</Button>}
          documents={
            <div className="flex flex-col">
              {documents.slice(0, 6).map(document => (
                <button key={document.id} type="button" onClick={() => openInDocuments({ documentId: document.id })} className="flex min-h-9 items-center gap-2 rounded-lg pl-2.5 pr-2 text-left outline-none transition-colors hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
                  <FileGlyph extension={document.extension} size={20} />
                  <span className="min-w-0 flex-1 truncate text-sm">{document.name}</span>
                  <span className="shrink-0 text-xs text-muted">{document.folderId === rootFolder?.id ? '' : folderName(document.folderId)}</span>
                </button>
              ))}
              <div className="flex flex-wrap items-center">
                <AttachButton label="파일 올리기" onFiles={files => void uploadFiles(files, { folderId: rootFolder?.id ?? null, workId: work.id })} />
                {rootFolder && <button type="button" onClick={() => openInDocuments({ folderId: rootFolder.id })} className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted outline-none transition-colors hover:bg-block hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"><Icon name="folder" size={16} />폴더 열기{documents.length > 6 ? ` · 전체 ${documents.length}건` : ''}</button>}
              </div>
            </div>
          } />

        {program && (
          <button type="button" onClick={() => setView('scholarship')} className="mt-4 flex h-11 w-full items-center gap-3 rounded-xl bg-block px-4 text-left text-sm outline-none transition-colors hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent">
            <Icon name="award" size={18} className="text-accent" /><span className="flex-1 font-medium">장학 신청 건 {cases.length}</span>
            <span className="tabular text-xs text-muted">확인 필요 {cases.filter(record => needsAttention(record, program)).length}</span><Icon name="chevron" size={14} className="text-muted" />
          </button>
        )}

        <hr className="my-6 border-border" />

        <section aria-label="할 일">
          <h2 className="mb-1 flex items-center gap-2 text-base font-semibold">할 일<span className="tabular text-sm font-normal text-muted">{done}/{tasks.length}</span></h2>
          <ul>
            {sorted.map(task => (
              <li key={task.id} className="flex min-h-10 items-center gap-2.5 rounded-lg px-1.5 transition-colors hover:bg-block">
                <button type="button" onClick={() => void setTaskStatus(task.id, NEXT_STATUS[task.status])} aria-label={`${task.title}: ${STATUS_LABELS[task.status]}. 눌러서 변경`} className="grid size-7 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"><TaskStatusIcon status={task.status} size={18} /></button>
                <span className={`min-w-0 flex-1 truncate text-sm ${task.status === 'done' ? 'text-muted line-through' : ''}`}>{task.title}</span>
                {task.status === 'doing' && <span className="shrink-0 text-xs font-medium text-accent">진행 중</span>}
                {task.dueDate && <span className={`tabular w-16 shrink-0 text-right text-xs ${task.status !== 'done' && diffDays(today, task.dueDate) < 0 ? 'font-medium text-danger' : 'text-muted'}`}>{dueLabel(task.dueDate, today)}</span>}
              </li>
            ))}
          </ul>
          <form className="mt-1 flex flex-wrap items-center gap-1 pl-1.5" onSubmit={event => { event.preventDefault(); void submit(); }}>
            <Icon name="plus" size={16} className="mx-1.5 text-muted" />
            <input aria-label="새 할 일" value={title} onChange={event => setTitle(event.target.value)} placeholder="할 일 추가" maxLength={80} className={`${inlineInput} min-w-40 flex-1`} />
            <input aria-label="기한" type="date" value={due} onChange={event => setDue(event.target.value)} className={`${inlineInput} tabular w-40 text-muted`} />
            <Button type="submit" size="sm" variant="secondary" isDisabled={!title.trim()}>추가</Button>
          </form>
        </section>

        {events.length > 0 && (
          <section aria-label="일정" className="mt-8">
            <h2 className="mb-1 flex items-center gap-2 text-base font-semibold">일정<span className="tabular text-sm font-normal text-muted">{events.length}</span></h2>
            <ul>
              {events.map(event => (
                <li key={event.id} className="flex min-h-10 items-center gap-3 px-1.5 text-sm">
                  <span className={`tabular w-28 shrink-0 text-[13px] ${diffDays(today, event.date) < 0 ? 'text-muted' : 'font-medium'}`}>{formatDay(event.date)}</span>
                  <span className={`min-w-0 flex-1 truncate ${diffDays(today, event.date) < 0 ? 'text-muted' : ''}`}>{event.title.split(' · ').pop()}</span>
                  <span className="tabular shrink-0 text-xs text-muted">{event.time ?? (diffDays(today, event.date) >= 0 ? dueLabel(event.date, today) : '지남')}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-8 text-xs text-muted">{me.name} 님 화면 · 합성자료</p>
      </article>

      <Dialog title="인계 요약" open={handover} onClose={() => setHandover(false)} size="md"
        footer={<Button variant="primary" onPress={() => { void navigator.clipboard?.writeText(summary); setHandover(false); }}>복사</Button>}>
        <pre className="whitespace-pre-wrap rounded-2xl bg-block p-4 font-sans text-sm leading-relaxed">{summary}</pre>
      </Dialog>
    </div>
  );
}
