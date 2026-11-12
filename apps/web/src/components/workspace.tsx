"use client";

import { useState } from 'react';
import { Alert, Button, Chip, Kbd, Spinner, Toast } from '@heroui/react';
import { formatDay } from '@/lib/core/dates.ts';
import type { ActionPlan } from '@/lib/core/planner.ts';
import { HUMAN_ROLES, roleInfo, type ViewId } from '@/lib/core/roles.ts';
import { WORK_KIND_LABELS, type RoleCode } from '@/lib/core/types.ts';
import { visibleCases } from '@/lib/scholarship/model.ts';
import { ApprovalsView } from './approvals-view';
import { AuditView } from './audit-view';
import { CalendarView } from './calendar-view';
import { CaseWorkbench } from './case-workbench';
import { DocumentsView } from './documents-view';
import { HomeView } from './home-view';
import { ScholarshipView } from './scholarship-view';
import { SettingsView } from './settings-view';
import { TasksView } from './tasks-view';
import { Dialog, Icon, inputClass, type IconName } from './ui';
import { useWorkspace, WorkspaceProvider } from './workspace-context';

const NAV: { id: ViewId; label: string; icon: IconName }[] = [
  { id: 'home', label: '홈', icon: 'home' },
  { id: 'tasks', label: '업무함', icon: 'tasks' },
  { id: 'calendar', label: '캘린더', icon: 'calendar' },
  { id: 'documents', label: '문서', icon: 'folder' },
  { id: 'scholarship', label: '장학', icon: 'award' },
  { id: 'approvals', label: '승인함', icon: 'inbox' },
  { id: 'audit', label: '이력', icon: 'history' },
  { id: 'settings', label: '설정', icon: 'settings' },
];

const EXAMPLES = [
  '공모전 입상 학과추천 장학금 접수 시작, 11월 28일 마감, 대상 10명',
  '다음 주 금요일 오후 2시 장학위원회 회의 준비',
  '12월 5일까지 2학기 장학 집행 현황 보고서 제출',
];

export function Workspace() {
  return (
    <WorkspaceProvider fallback={({ error }) => (
      <div className="grid min-h-dvh place-items-center p-6">
        {error
          ? <Alert status="danger" className="max-w-md"><Alert.Indicator /><Alert.Content><Alert.Title>불러오지 못했어요</Alert.Title><Alert.Description>{error}</Alert.Description></Alert.Content></Alert>
          : <div className="flex items-center gap-3 text-sm text-muted"><Spinner size="sm" />업무 공간을 불러오는 중</div>}
        {/* Server-rendered text for the connected smoke test. */}
        <span className="sr-only">BUDDY 문서·업무 워크스페이스</span>
      </div>
    )}>
      <Shell />
      <Toast.Provider placement="bottom end" />
    </WorkspaceProvider>
  );
}

function Shell() {
  const { view, setView, role, data, setCommandOpen, openCaseId, openCase } = useWorkspace();
  const [menuOpen, setMenuOpen] = useState(false);
  const info = roleInfo(role);
  const items = NAV.filter(item => info.views.includes(item.id));
  const pendingPlans = data.plans.filter(plan => plan.status === 'draft').length;
  const pendingApprovals = role === 'FINAL_APPROVER' ? data.cases.filter(record => record.state === 'APPROVAL_PENDING').length : 0;
  const badge = (id: ViewId) => (id === 'approvals' ? pendingPlans + pendingApprovals : 0);

  return (
    <div className="min-h-dvh md:pl-60">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">본문으로 이동</a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface md:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <span className="grid size-8 place-items-center rounded-lg bg-accent text-base font-bold text-accent-foreground">b.</span>
          <strong className="text-lg tracking-tight">BUDDY</strong>
          <Chip size="sm" variant="soft" className="ml-auto">합성 데모</Chip>
        </div>
        {info.canUseAssistant && (
          <div className="px-3 pb-3">
            <Button fullWidth variant="primary" onPress={() => setCommandOpen(true)}><Icon name="spark" size={16} />업무 등록<Kbd className="ml-auto opacity-80">Ctrl K</Kbd></Button>
          </div>
        )}
        <nav aria-label="주 메뉴" className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
          {items.map(item => (
            <button key={item.id} type="button" aria-current={view === item.id ? 'page' : undefined} onClick={() => setView(item.id)}
              className={`flex h-10 items-center gap-3 rounded-lg px-3 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-accent ${view === item.id ? 'bg-accent-soft font-semibold text-accent-soft-foreground' : 'text-foreground/80 hover:bg-default'}`}>
              <Icon name={item.icon} />{item.label}
              {badge(item.id) > 0 && <span className="tabular ml-auto rounded-full bg-accent px-1.5 text-xs font-semibold leading-5 text-accent-foreground">{badge(item.id)}</span>}
            </button>
          ))}
        </nav>
        <RoleSwitch />
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-surface/90 px-4 backdrop-blur md:hidden">
        <span className="grid size-7 place-items-center rounded-md bg-accent text-sm font-bold text-accent-foreground">b.</span>
        <strong className="tracking-tight">BUDDY</strong>
        <span className="ml-1 truncate text-xs text-muted">{info.label}</span>
        <Button isIconOnly variant="ghost" size="sm" className="ml-auto" aria-label="메뉴" onPress={() => setMenuOpen(true)}><Icon name="more" /></Button>
      </header>

      <main id="main" className="mx-auto w-full max-w-[1200px] px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-8">
        {view === 'home' && <HomeView examples={EXAMPLES} />}
        {view === 'tasks' && <TasksView />}
        {view === 'calendar' && <CalendarView />}
        {view === 'documents' && <DocumentsView />}
        {view === 'scholarship' && <ScholarshipView />}
        {view === 'approvals' && <ApprovalsView />}
        {view === 'audit' && <AuditView />}
        {view === 'settings' && <SettingsView />}
      </main>

      {info.canUseAssistant && (
        <Button isIconOnly variant="primary" aria-label="업무 등록" onPress={() => setCommandOpen(true)} className="fixed bottom-20 right-4 z-30 size-13 rounded-full shadow-lg md:hidden"><Icon name="spark" size={22} /></Button>
      )}
      <nav aria-label="주 메뉴" className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-border bg-surface/95 backdrop-blur md:hidden">
        {items.slice(0, 5).map(item => (
          <button key={item.id} type="button" aria-current={view === item.id ? 'page' : undefined} onClick={() => setView(item.id)}
            className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] outline-none ${view === item.id ? 'font-semibold text-accent' : 'text-muted'}`}>
            <Icon name={item.icon} size={22} />{item.label}
            {badge(item.id) > 0 && <span className="absolute right-[calc(50%-18px)] top-1.5 size-2 rounded-full bg-accent" />}
          </button>
        ))}
      </nav>

      <Dialog title="메뉴" open={menuOpen} onClose={() => setMenuOpen(false)} size="sm">
        <div className="flex flex-col gap-1">
          {items.map(item => (
            <button key={item.id} type="button" onClick={() => { setView(item.id); setMenuOpen(false); }} className={`flex h-11 items-center gap-3 rounded-lg px-3 text-left ${view === item.id ? 'bg-accent-soft font-semibold text-accent-soft-foreground' : 'hover:bg-default'}`}>
              <Icon name={item.icon} />{item.label}
            </button>
          ))}
          <div className="mt-2 border-t border-border pt-3"><RoleSwitch compact /></div>
        </div>
      </Dialog>

      <CommandPalette />
      <PlanDialog />
      <CaseWorkbench caseId={openCaseId} onClose={() => openCase(null)} />
    </div>
  );
}

function RoleSwitch({ compact = false }: { compact?: boolean }) {
  const { role, setRole } = useWorkspace();
  return (
    <label className={compact ? 'block' : 'block border-t border-border p-3'}>
      <span className="mb-1 flex items-center gap-1.5 px-1 text-xs text-muted"><Icon name="user" size={13} />역할 미리보기</span>
      <select aria-label="역할 미리보기" value={role} onChange={event => setRole(event.target.value as RoleCode)} className={`${inputClass} cursor-pointer font-medium`}>
        {HUMAN_ROLES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
      </select>
    </label>
  );
}

function CommandPalette() {
  const { commandOpen, setCommandOpen, proposePlan, data, role, setView, openWork, openCase } = useWorkspace();
  const [text, setText] = useState('');
  const query = text.trim().toLowerCase();
  const allowed = roleInfo(role).views;
  // Search only what this role's screens already show.
  const hits = query.length < 2 ? [] : [
    ...(allowed.includes('tasks') ? data.works.filter(work => work.title.toLowerCase().includes(query)).map(work => ({ key: work.id, icon: 'tasks' as IconName, label: work.title, meta: '업무', go: () => { setView('tasks'); openWork(work.id); } })) : []),
    ...(allowed.includes('scholarship') ? visibleCases(data.cases, role).filter(record => `${record.id} ${record.studentAlias}`.toLowerCase().includes(query)).map(record => ({ key: record.id, icon: 'award' as IconName, label: `${record.id} · ${record.studentAlias}`, meta: '신청 건', go: () => openCase(record.id) })) : []),
    ...(allowed.includes('documents') ? data.documents.filter(document => document.isLatest && document.name.toLowerCase().includes(query)).map(document => ({ key: document.id, icon: 'file' as IconName, label: document.name, meta: '문서', go: () => setView('documents') })) : []),
  ].slice(0, 6);
  const submit = () => { if (text.trim()) { proposePlan(text); setText(''); } };
  return (
    <Dialog title="업무 등록 · 검색" open={commandOpen} onClose={() => setCommandOpen(false)} size="md"
      footer={<><Button variant="tertiary" onPress={() => setCommandOpen(false)}>닫기</Button><Button variant="primary" isDisabled={!text.trim()} onPress={submit}>계획 만들기</Button></>}>
      <Composer value={text} onChange={setText} onSubmit={submit} examples={EXAMPLES} autoFocus />
      {hits.length > 0 && (
        <ul className="mt-3 overflow-hidden rounded-xl border border-border">
          {hits.map(hit => (
            <li key={hit.key} className="border-b border-border/60 last:border-0">
              <button type="button" onClick={() => { setCommandOpen(false); setText(''); hit.go(); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-default/60">
                <Icon name={hit.icon} size={15} className="text-muted" /><span className="min-w-0 flex-1 truncate">{hit.label}</span><span className="shrink-0 text-xs text-muted">{hit.meta}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

export function Composer({ value, onChange, onSubmit, examples, autoFocus = false }: { value: string; onChange: (value: string) => void; onSubmit: () => void; examples: string[]; autoFocus?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <textarea aria-label="업무 설명" autoFocus={autoFocus} rows={3} maxLength={500} value={value} placeholder="어떤 업무가 들어왔나요? 기한과 함께 적어 주세요."
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); onSubmit(); } }}
        className="w-full resize-none rounded-xl border border-border bg-surface p-3.5 text-[15px] outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20" />
      <div className="flex flex-wrap gap-1.5">
        {examples.map(example => (
          <button key={example} type="button" onClick={() => onChange(example)} className="max-w-full truncate rounded-full border border-border bg-surface px-3 py-1 text-[13px] text-muted hover:border-accent/40 hover:text-foreground">{example}</button>
        ))}
      </div>
    </div>
  );
}

function PlanDialog() {
  const { planDraft, setPlanDraft, approvePlan, discardPlan } = useWorkspace();
  return (
    <Dialog title="실행 계획" open={planDraft !== null} onClose={() => setPlanDraft(null)} size="lg"
      footer={planDraft && <>
        <Button variant="tertiary" onPress={() => void discardPlan(planDraft)}>버리기</Button>
        <Button variant="primary" onPress={() => void approvePlan(planDraft)}><Icon name="check" size={16} />승인하고 만들기</Button>
      </>}>
      {planDraft && <PlanPreview plan={planDraft} onChange={setPlanDraft} />}
    </Dialog>
  );
}

export function PlanPreview({ plan, onChange }: { plan: ActionPlan; onChange?: (plan: ActionPlan) => void }) {
  const editable = Boolean(onChange) && plan.status === 'draft';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chip size="sm" variant="soft" color="accent">{WORK_KIND_LABELS[plan.kind]}</Chip>
        {plan.dueDate && <Chip size="sm" variant="soft">{formatDay(plan.dueDate)}{plan.time ? ` ${plan.time}` : ''}</Chip>}
        {plan.headcount != null && <Chip size="sm" variant="soft">{plan.headcount}명</Chip>}
      </div>
      {editable
        ? <input aria-label="업무 이름" value={plan.title} maxLength={60} onChange={event => onChange?.({ ...plan, title: event.target.value })} className={`${inputClass} text-base font-semibold`} />
        : <p className="text-base font-semibold">{plan.title}</p>}

      {plan.blocked.map(message => (
        <Alert key={message} status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{message}</Alert.Description></Alert.Content></Alert>
      ))}
      {plan.unresolved.map(message => (
        <Alert key={message} status="warning"><Alert.Indicator /><Alert.Content><Alert.Description>{message}</Alert.Description></Alert.Content></Alert>
      ))}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <PlanList icon="folder" title="폴더" items={plan.folders.map(folder => ({ key: folder.key, title: folder.name }))} />
        <PlanList icon="tasks" title="카드" items={plan.tasks.map(task => ({ key: task.key, title: task.title, meta: task.dueDate ? formatDay(task.dueDate) : '기한 없음' }))}
          onRemove={editable ? key => onChange?.({ ...plan, tasks: plan.tasks.filter(task => task.key !== key) }) : undefined} />
        <PlanList icon="calendar" title="일정" items={plan.events.map(event => ({ key: event.key, title: event.title.split(' · ').pop() || event.title, meta: `${formatDay(event.date)}${event.time ? ` ${event.time}` : ''}` }))}
          onRemove={editable ? key => onChange?.({ ...plan, events: plan.events.filter(event => event.key !== key) }) : undefined} />
      </div>
      {plan.checklist.length > 0 && <p className="text-sm text-muted">필수 서류 · {plan.checklist.join(' · ')}</p>}
    </div>
  );
}

function PlanList({ icon, title, items, onRemove }: { icon: IconName; title: string; items: { key: string; title: string; meta?: string }[]; onRemove?: (key: string) => void }) {
  return (
    <div className="rounded-xl border border-border bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-sm font-semibold"><Icon name={icon} size={15} />{title}<span className="tabular ml-auto text-muted">{items.length}</span></div>
      <ul className="flex flex-col">
        {items.map(item => (
          <li key={item.key} className="flex items-center gap-2 border-b border-border/60 px-3 py-2 last:border-0">
            <span className="min-w-0 flex-1"><span className="block truncate text-sm">{item.title}</span>{item.meta && <span className="tabular block text-xs text-muted">{item.meta}</span>}</span>
            {onRemove && <button type="button" aria-label={`${item.title} 빼기`} onClick={() => onRemove(item.key)} className="rounded p-1 text-muted hover:bg-default hover:text-foreground"><Icon name="close" size={14} /></button>}
          </li>
        ))}
        {!items.length && <li className="px-3 py-3 text-sm text-muted">없음</li>}
      </ul>
    </div>
  );
}
