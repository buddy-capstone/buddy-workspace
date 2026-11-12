"use client";

import { useState, type Key } from 'react';
import { Alert, Button, Dropdown, Kbd, Spinner, Toast } from '@heroui/react';
import { diffDays, dueLabel, formatDateTime, formatDay } from '@/lib/core/dates.ts';
import type { ActionPlan } from '@/lib/core/planner.ts';
import { HUMAN_ROLES, roleInfo, type ViewId } from '@/lib/core/roles.ts';
import { WORK_KIND_LABELS, type RoleCode } from '@/lib/core/types.ts';
import { visibleCases } from '@/lib/scholarship/model.ts';
import { ApprovalsView } from './approvals-view';
import { AssistantView } from './assistant-view';
import { AuditView } from './audit-view';
import { CalendarView } from './calendar-view';
import { CaseWorkbench } from './case-workbench';
import { DocumentsView } from './documents-view';
import { HomeView } from './home-view';
import { ScholarshipView } from './scholarship-view';
import { SettingsView } from './settings-view';
import { TasksView } from './tasks-view';
import { Dialog, Icon, Meta, type IconName } from './ui';
import { useWorkspace, WorkspaceProvider } from './workspace-context';

const NAV: { id: ViewId; label: string; icon: IconName; section: string }[] = [
  { id: 'home', label: '홈', icon: 'home', section: '업무' },
  { id: 'assistant', label: 'AI 채팅', icon: 'chat', section: '업무' },
  { id: 'tasks', label: '업무함', icon: 'tasks', section: '업무' },
  { id: 'calendar', label: '캘린더', icon: 'calendar', section: '업무' },
  { id: 'documents', label: '문서', icon: 'folder', section: '업무' },
  { id: 'scholarship', label: '장학', icon: 'award', section: '장학' },
  { id: 'approvals', label: '승인함', icon: 'inbox', section: '장학' },
  { id: 'audit', label: '이력', icon: 'history', section: '관리' },
];

const VIEW_LABELS: Record<ViewId, string> = { home: '홈', assistant: 'AI 채팅', tasks: '업무함', calendar: '캘린더', documents: '문서', scholarship: '장학', approvals: '승인함', audit: '이력', settings: '설정' };

function readRail(): boolean {
  try { return window.localStorage.getItem('buddy.rail') !== 'off'; } catch { return true; }
}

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
  const { view, setView, role, data, setCommandOpen, openCaseId, openCase, openWorkId } = useWorkspace();
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [rail, setRailState] = useState(readRail);
  const setRail = (next: boolean) => { setRailState(next); try { window.localStorage.setItem('buddy.rail', next ? 'on' : 'off'); } catch { /* per-viewer convenience only */ } };
  const openWorkTitle = view === 'tasks' && openWorkId ? data.works.find(work => work.id === openWorkId)?.title : undefined;
  const info = roleInfo(role);
  const items = NAV.filter(item => info.views.includes(item.id));
  const pendingPlans = data.plans.filter(plan => plan.status === 'draft').length;
  const pendingApprovals = role === 'FINAL_APPROVER' ? data.cases.filter(record => record.state === 'APPROVAL_PENDING').length : 0;
  const badge = (id: ViewId) => (id === 'approvals' ? pendingPlans + pendingApprovals : 0);
  const tabItems = items.length > 5 ? items.slice(0, 4) : items;
  const fullBleed = view === 'assistant';
  const railShown = rail && view !== 'documents';

  return (
    <div className={`min-h-dvh md:pl-60 ${railShown ? 'xl:pr-[300px]' : ''}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">본문으로 이동</a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface md:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <span className="grid size-8 place-items-center rounded-lg bg-accent text-base font-bold text-accent-foreground">b.</span>
          <strong className="text-lg tracking-tight">BUDDY</strong>
        </div>
        {info.canUseAssistant && (
          <div className="px-3 pb-3">
            <Button fullWidth variant="primary" onPress={() => setCommandOpen(true)}><Icon name="spark" size={16} />업무 등록<Kbd className="ml-auto opacity-80">Ctrl K</Kbd></Button>
          </div>
        )}
        <nav aria-label="주 메뉴" className="flex flex-1 flex-col overflow-y-auto px-3">
          {items.map((item, index) => (
            <div key={item.id} className="contents">
              {item.section !== items[index - 1]?.section && <span className="px-3 pb-1.5 pt-4 text-xs text-muted first:pt-1">{item.section}</span>}
              <button type="button" aria-current={view === item.id ? 'page' : undefined} onClick={() => setView(item.id)}
                className={`relative flex h-10 shrink-0 items-center gap-3 rounded-xl px-3 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-accent ${view === item.id ? 'bg-block-strong font-semibold' : 'text-foreground/80 hover:bg-block'}`}>
                {view === item.id && <span aria-hidden="true" className="absolute left-0 top-2.5 h-5 w-1 rounded-full bg-accent" />}
                <Icon name={item.icon} className={view === item.id ? 'text-accent' : ''} />{item.label}
                {badge(item.id) > 0 && <span className="tabular ml-auto text-xs font-semibold text-accent">{badge(item.id)}</span>}
              </button>
            </div>
          ))}
        </nav>
        <div className="border-t border-border p-2"><ProfileMenu onReset={() => setResetOpen(true)} /></div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-surface/90 px-4 backdrop-blur md:hidden">
        <span className="grid size-7 place-items-center rounded-md bg-accent text-sm font-bold text-accent-foreground">b.</span>
        <strong className="tracking-tight">BUDDY</strong>
        <div className="ml-auto"><ProfileMenu compact onReset={() => setResetOpen(true)} /></div>
      </header>

      <div className="sticky top-0 z-20 hidden h-14 items-center gap-3 border-b border-border bg-surface/90 px-6 backdrop-blur md:flex">
        <nav aria-label="현재 위치" className="flex min-w-0 items-center gap-2 text-sm">
          <span className="text-muted">BUDDY</span>
          <span className="text-muted/60">/</span>
          {openWorkTitle
            ? <><button type="button" onClick={() => setView('tasks')} className="text-muted hover:text-foreground">{VIEW_LABELS.tasks}</button><span className="text-muted/60">/</span><span className="truncate font-medium">{openWorkTitle}</span></>
            : <span className="font-medium">{VIEW_LABELS[view]}</span>}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => setCommandOpen(true)} className="mr-2 flex h-9 w-56 items-center gap-2 rounded-xl bg-block px-3 text-sm text-muted outline-none hover:bg-block-strong focus-visible:ring-2 focus-visible:ring-accent lg:w-64">
            <Icon name="search" size={15} />{info.canUseAssistant ? '검색 · 업무 등록' : '검색'}<Kbd className="ml-auto text-[11px]">Ctrl K</Kbd>
          </button>
          {info.views.includes('audit') && <Button isIconOnly size="sm" variant="ghost" aria-label="이력" onPress={() => setView('audit')}><Icon name="history" size={17} /></Button>}
          <Button isIconOnly size="sm" variant="ghost" aria-label="설정" onPress={() => setView('settings')}><Icon name="settings" size={17} /></Button>
          <Button isIconOnly size="sm" variant="ghost" aria-label={rail ? '오른쪽 패널 닫기' : '오른쪽 패널 열기'} aria-pressed={rail} isDisabled={view === 'documents'} onPress={() => setRail(!rail)} className="hidden xl:inline-flex"><Icon name="panel" size={17} /></Button>
        </div>
      </div>

      {railShown && <RightRail />}

      <main id="main" className={fullBleed ? 'w-full' : 'mx-auto w-full max-w-[1400px] px-4 pb-28 pt-5 md:px-7 md:pb-10 md:pt-6'}>
        {view === 'home' && <HomeView examples={EXAMPLES} />}
        {view === 'assistant' && <AssistantView />}
        {view === 'tasks' && <TasksView />}
        {view === 'calendar' && <CalendarView />}
        {view === 'documents' && <DocumentsView />}
        {view === 'scholarship' && <ScholarshipView />}
        {view === 'approvals' && <ApprovalsView />}
        {view === 'audit' && <AuditView />}
        {view === 'settings' && <SettingsView onReset={() => setResetOpen(true)} />}
      </main>

      {info.canUseAssistant && view !== 'assistant' && (
        <Button isIconOnly variant="primary" aria-label="업무 등록" onPress={() => setCommandOpen(true)} className="fixed bottom-20 right-4 z-30 size-13 rounded-full shadow-lg md:hidden"><Icon name="spark" size={22} /></Button>
      )}
      <nav aria-label="주 메뉴" className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-border bg-surface/95 backdrop-blur md:hidden">
        {tabItems.map(item => (
          <button key={item.id} type="button" aria-current={view === item.id ? 'page' : undefined} onClick={() => setView(item.id)}
            className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] outline-none ${view === item.id ? 'font-semibold text-accent' : 'text-muted'}`}>
            <Icon name={item.icon} size={22} />{item.label}
            {badge(item.id) > 0 && <span className="absolute right-[calc(50%-18px)] top-1.5 size-2 rounded-full bg-accent" />}
          </button>
        ))}
        {items.length > 5 && (
          <button type="button" onClick={() => setMenuOpen(true)} className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] outline-none ${tabItems.some(item => item.id === view) ? 'text-muted' : 'font-semibold text-accent'}`}>
            <Icon name="grid" size={22} />전체
          </button>
        )}
      </nav>

      <Dialog title="전체 메뉴" open={menuOpen} onClose={() => setMenuOpen(false)} size="sm">
        <div className="flex flex-col gap-1">
          {items.map(item => (
            <button key={item.id} type="button" onClick={() => { setView(item.id); setMenuOpen(false); }} className={`flex h-11 items-center gap-3 rounded-lg px-3 text-left ${view === item.id ? 'bg-accent-soft font-semibold text-accent-soft-foreground' : 'hover:bg-block'}`}>
              <Icon name={item.icon} />{item.label}
              {badge(item.id) > 0 && <span className="tabular ml-auto text-xs font-semibold text-accent">{badge(item.id)}</span>}
            </button>
          ))}
        </div>
      </Dialog>

      <ResetDialog open={resetOpen} onClose={() => setResetOpen(false)} />
      <CommandPalette />
      <PlanDialog />
      <CaseWorkbench caseId={openCaseId} onClose={() => openCase(null)} />
    </div>
  );
}

function Avatar({ label, size = 32 }: { label: string; size?: number }) {
  return <span aria-hidden="true" style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-full bg-accent text-[13px] font-semibold text-accent-foreground">{label.slice(0, 1)}</span>;
}

/** Account-style menu: the previewed role, role switch, settings and reset. */
function ProfileMenu({ compact = false, onReset }: { compact?: boolean; onReset: () => void }) {
  const { role, setRole, setView } = useWorkspace();
  const info = roleInfo(role);
  const onAction = (key: Key) => {
    if (key === 'settings') setView('settings');
    else if (key === 'audit') setView('audit');
    else if (key === 'reset') onReset();
  };
  return (
    <Dropdown>
      <Button variant="ghost" aria-label={`프로필 · ${info.label}`} className={compact ? 'h-9 min-w-0 rounded-full p-0.5' : 'h-auto w-full justify-start gap-2.5 rounded-lg px-2 py-2'}>
        <Avatar label={info.label} size={compact ? 30 : 32} />
        {!compact && <>
          <span className="min-w-0 flex-1 text-left">
            <span className="block truncate text-sm font-semibold">{info.label}</span>
            <span className="block truncate text-xs font-normal text-muted">합성 데모</span>
          </span>
          <Icon name="updown" size={15} className="text-muted" />
        </>}
      </Button>
      <Dropdown.Popover placement={compact ? 'bottom end' : 'top start'} className="min-w-[264px]">
        <div className="flex items-center gap-2.5 border-b border-border px-3 py-3">
          <Avatar label={info.label} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{info.label}</span>
            <span className="block truncate text-xs text-muted">{info.scope}</span>
          </span>
        </div>
        <Dropdown.Menu aria-label="프로필 메뉴" onAction={onAction}>
          <Dropdown.SubmenuTrigger>
            <Dropdown.Item id="role" textValue="역할 전환"><Icon name="users" size={16} className="text-muted" />역할 전환<Dropdown.SubmenuIndicator /></Dropdown.Item>
            <Dropdown.Popover className="min-w-[220px]">
              <Dropdown.Menu aria-label="역할 전환" selectionMode="single" selectedKeys={new Set([role])} onAction={key => setRole(key as RoleCode)}>
                {HUMAN_ROLES.map(item => <Dropdown.Item key={item.code} id={item.code} textValue={item.label}>{item.label}<Dropdown.ItemIndicator /></Dropdown.Item>)}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown.SubmenuTrigger>
          <Dropdown.Item id="settings" textValue="설정"><Icon name="settings" size={16} className="text-muted" />설정<Kbd className="ml-auto">Ctrl ,</Kbd></Dropdown.Item>
          {info.views.includes('audit') ? <Dropdown.Item id="audit" textValue="이력"><Icon name="history" size={16} className="text-muted" />이력</Dropdown.Item> : null}
          <Dropdown.Item id="reset" textValue="데모 데이터 초기화"><Icon name="reset" size={16} className="text-muted" />데모 데이터 초기화</Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

function ResetDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { reset } = useWorkspace();
  return (
    <Dialog title="데모 데이터 초기화" open={open} onClose={onClose} size="sm"
      footer={<><Button variant="tertiary" onPress={onClose}>취소</Button><Button variant="danger" onPress={() => void reset()}>초기화</Button></>}>
      <p className="text-sm">이 브라우저에 저장된 업무·문서·이력을 모두 지우고 처음 상태로 되돌려요. 되돌릴 수 없어요.</p>
    </Dialog>
  );
}

const PEOPLE: RoleCode[] = ['SCHOLARSHIP_OFFICER', 'DEPT_NOMINATOR', 'FINAL_APPROVER', 'FINANCE_OFFICER', 'STUDENT', 'AUDITOR'];

/** Right sidebar (SnowUI): notifications, activity timeline, people in the flow. */
function RightRail() {
  const { data, role, today, setView, openWork, setPlanDraft, openCase, setRole } = useWorkspace();
  const info = roleInfo(role);
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title ?? '';
  const notices: { id: string; icon: IconName; title: string; meta: string; go: () => void }[] = [
    ...data.tasks.filter(task => task.ownerRole === role && task.status !== 'done' && task.dueDate && diffDays(today, task.dueDate) <= 1)
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
      .map(task => ({ id: task.id, icon: 'clock' as IconName, title: `${task.title} · ${dueLabel(task.dueDate!, today)}`, meta: workTitle(task.workId), go: () => { if (task.workId) { setView('tasks'); openWork(task.workId); } } })),
    ...(info.canUseAssistant ? data.plans.filter(plan => plan.status === 'draft').map(plan => ({ id: plan.id, icon: 'spark' as IconName, title: `계획 승인 대기 · ${plan.title}`, meta: formatDateTime(plan.createdAt), go: () => setPlanDraft(plan) })) : []),
    ...(role === 'FINAL_APPROVER' ? data.cases.filter(record => record.state === 'APPROVAL_PENDING').map(record => ({ id: record.id, icon: 'inbox' as IconName, title: `${record.id} 결재 대기`, meta: record.studentAlias, go: () => openCase(record.id) })) : []),
    ...(info.views.includes('audit') ? data.audit.filter(entry => entry.result === 'blocked').slice(0, 2).map(entry => ({ id: entry.id, icon: 'lock' as IconName, title: entry.summary, meta: formatDateTime(entry.at), go: () => setView('audit') })) : []),
  ].slice(0, 5);
  const activity = (info.views.includes('audit') ? data.audit : data.audit.filter(entry => entry.role === role)).slice(0, 6);

  return (
    <aside aria-label="알림과 활동" className="fixed inset-y-0 right-0 z-20 hidden w-[300px] flex-col gap-7 overflow-y-auto border-l border-border bg-surface px-5 py-5 xl:flex">
      <section>
        <h2 className="mb-3 text-sm font-semibold">알림</h2>
        <ul className="flex flex-col gap-1">
          {notices.map(notice => (
            <li key={notice.id}>
              <button type="button" onClick={notice.go} className="flex w-full gap-3 rounded-xl p-2 text-left hover:bg-block">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-stat text-accent"><Icon name={notice.icon} size={15} /></span>
                <span className="min-w-0"><span className="block truncate text-sm">{notice.title}</span><span className="tabular block truncate text-xs text-muted">{notice.meta}</span></span>
              </button>
            </li>
          ))}
          {!notices.length && <li className="p-2 text-sm text-muted">새 알림이 없어요</li>}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold">활동</h2>
        <ol className="px-2">
          {activity.map((entry, index) => (
            <li key={entry.id} className="relative flex gap-3 pb-4 last:pb-0">
              {index < activity.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[13px] top-8 w-px bg-border" />}
              <span className="z-10 grid size-7 shrink-0 place-items-center rounded-full bg-block-strong text-[11px] font-semibold">{roleInfo(entry.role).label.slice(0, 1)}</span>
              <span className="min-w-0 pt-0.5"><span className={`block truncate text-sm ${entry.result === 'blocked' ? 'text-danger' : ''}`}>{entry.summary}</span><span className="tabular block text-xs text-muted">{formatDateTime(entry.at)}</span></span>
            </li>
          ))}
          {!activity.length && <li className="text-sm text-muted">기록이 없어요</li>}
        </ol>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold">담당자</h2>
        <ul className="flex flex-col gap-1">
          {PEOPLE.map(code => (
            <li key={code}>
              <button type="button" onClick={() => setRole(code)} aria-pressed={code === role} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-block">
                <Avatar label={roleInfo(code).label} size={28} />
                <span className="min-w-0 flex-1 truncate text-sm">{roleInfo(code).label}</span>
                {code === role && <span className="text-xs font-medium text-accent">나</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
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
              <button type="button" onClick={() => { setCommandOpen(false); setText(''); hit.go(); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-block">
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
    <div className="flex flex-col gap-2">
      <textarea aria-label="업무 설명" autoFocus={autoFocus} rows={3} maxLength={500} value={value} placeholder="어떤 업무가 들어왔나요? 기한과 함께 적어 주세요."
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); onSubmit(); } }}
        className="w-full resize-none rounded-xl border border-border bg-surface p-3.5 text-[15px] outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20" />
      <div className="flex flex-col">
        {examples.map(example => (
          <button key={example} type="button" onClick={() => onChange(example)} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1 text-left text-[13px] text-muted hover:text-foreground">
            <Icon name="plus" size={13} /><span className="truncate">{example}</span>
          </button>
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
      <div className="text-sm text-muted">
        <Meta items={[<span key="kind" className="font-semibold text-accent">{WORK_KIND_LABELS[plan.kind]}</span>, plan.dueDate ? `${formatDay(plan.dueDate)}${plan.time ? ` ${plan.time}` : ''}` : '날짜 없음', plan.headcount != null ? `${plan.headcount}명` : null]} />
      </div>
      {editable
        ? <input aria-label="업무 이름" value={plan.title} maxLength={60} onChange={event => onChange?.({ ...plan, title: event.target.value })} className="h-11 w-full rounded-lg border border-border bg-surface px-3 text-base font-semibold outline-none focus:border-accent focus:ring-2 focus:ring-accent/20" />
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
            {onRemove && <button type="button" aria-label={`${item.title} 빼기`} onClick={() => onRemove(item.key)} className="rounded p-1 text-muted hover:bg-block hover:text-foreground"><Icon name="close" size={14} /></button>}
          </li>
        ))}
        {!items.length && <li className="px-3 py-3 text-sm text-muted">없음</li>}
      </ul>
    </div>
  );
}
