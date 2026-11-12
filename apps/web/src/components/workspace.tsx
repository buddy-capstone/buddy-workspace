"use client";

import { useState, type Key } from 'react';
import { Alert, Button, Dropdown, Kbd, Spinner, Toast } from '@heroui/react';
import { formatDay } from '@/lib/core/dates.ts';
import type { ActionPlan } from '@/lib/core/planner.ts';
import { HUMAN_ROLES, roleInfo, type ViewId } from '@/lib/core/roles.ts';
import { WORK_KIND_LABELS, type RoleCode } from '@/lib/core/types.ts';
import { availableActions, visibleCases } from '@/lib/scholarship/model.ts';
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

const NAV: { id: ViewId; label: string; icon: IconName; group: number }[] = [
  { id: 'home', label: '홈', icon: 'home', group: 0 },
  { id: 'assistant', label: 'AI 채팅', icon: 'chat', group: 0 },
  { id: 'tasks', label: '업무함', icon: 'tasks', group: 1 },
  { id: 'calendar', label: '캘린더', icon: 'calendar', group: 1 },
  { id: 'documents', label: '문서', icon: 'folder', group: 1 },
  { id: 'scholarship', label: '장학', icon: 'award', group: 2 },
  { id: 'approvals', label: '확정·결재', icon: 'inbox', group: 2 },
  { id: 'audit', label: '이력', icon: 'history', group: 3 },
];

const SIDEBAR_KEY = 'buddy.sidebar.collapsed';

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
  const { view, setView, role, data, setCommandOpen, openCaseId, openCase, caseContext } = useWorkspace();
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const info = roleInfo(role);
  const items = NAV.filter(item => info.views.includes(item.id));
  const pendingPlans = info.canUseAssistant ? data.plans.filter(plan => plan.status === 'draft').length : 0;
  const pendingApprovals = info.views.includes('approvals') ? visibleCases(data.cases, role).filter(record => record.state === 'RECOMMENDED').length : 0;
  const actionable = info.views.includes('scholarship') ? visibleCases(data.cases, role).filter(record => availableActions(record, role, caseContext(record)).some(action => !action.blockedBy)).length : 0;
  const badge = (id: ViewId) => (id === 'approvals' ? pendingPlans + pendingApprovals : id === 'scholarship' ? actionable : 0);
  const tabItems = items.length > 5 ? items.slice(0, 4) : items;
  const fullBleed = view === 'assistant';
  // Shell renders only on the client (after IndexedDB loads), so storage is readable here.
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === '1'; } catch { return false; }
  });
  const toggleSidebar = () => setCollapsed(previous => {
    try { localStorage.setItem(SIDEBAR_KEY, previous ? '0' : '1'); } catch { /* storage unavailable */ }
    return !previous;
  });
  // Last group (이력) sits under a divider, like the secondary nav in the sidebar design.
  const lastGroup = Math.max(...items.map(item => item.group));
  const mainItems = items.filter(item => item.group !== lastGroup || items.every(other => other.group === lastGroup));
  const secondaryItems = items.filter(item => !mainItems.includes(item));
  const navItem = (item: (typeof NAV)[number]) => {
    const active = view === item.id;
    const count = badge(item.id);
    return (
      <button key={item.id} type="button" aria-current={active ? 'page' : undefined} onClick={() => setView(item.id)}
        aria-label={collapsed ? `${item.label}${count > 0 ? ` ${count}건` : ''}` : undefined} title={collapsed ? item.label : undefined}
        className={`group relative flex h-11 shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${collapsed ? 'w-11 justify-center' : 'w-full px-4'} ${active ? 'bg-stat text-accent' : 'text-muted hover:bg-stat hover:text-foreground'}`}>
        <Icon name={item.icon} size={18} />
        {!collapsed && <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>}
        {count > 0 && (collapsed
          ? <span aria-hidden="true" className="absolute left-3 top-6 size-2 rounded-full border border-surface bg-accent" />
          : <span className="tabular text-xs font-semibold text-accent">{count}</span>)}
      </button>
    );
  };

  return (
    <div className={`min-h-dvh transition-[padding] duration-300 ${collapsed ? 'md:pl-19' : 'md:pl-70'}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">본문으로 이동</a>

      <aside className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border bg-surface shadow-nav transition-[width] duration-300 md:flex ${collapsed ? 'w-19' : 'w-70'}`}>
        <div className={`relative flex items-center gap-2 py-6 ${collapsed ? 'justify-center px-4' : 'px-6'}`}>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">b.</span>
          {!collapsed && <strong className="whitespace-nowrap text-xl font-semibold">BUDDY</strong>}
          <button type="button" onClick={toggleSidebar} aria-label={collapsed ? '사이드바 펼치기' : '사이드바 접기'} aria-expanded={!collapsed}
            className="absolute -right-3 top-7 grid place-items-center rounded-full border border-border bg-surface p-1 text-foreground outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
            <Icon name="chevron" size={16} className={`transition-transform duration-300 ${collapsed ? '' : 'rotate-180'}`} />
          </button>
        </div>
        <div className={`pb-4 ${collapsed ? 'flex justify-center px-4' : 'px-6'}`}>
          <button type="button" onClick={() => setCommandOpen(true)} aria-label={collapsed ? (info.canUseAssistant ? '업무 등록 · 검색' : '검색') : undefined} title={collapsed ? 'Ctrl K' : undefined}
            className={`flex h-11 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full border border-border bg-surface text-sm text-muted outline-none hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-accent ${collapsed ? 'w-11 justify-center' : 'w-full px-4'}`}>
            <Icon name={info.canUseAssistant ? 'plus' : 'search'} size={18} className={info.canUseAssistant ? 'text-accent' : ''} />
            {!collapsed && <>
              <span className={info.canUseAssistant ? 'font-medium text-foreground' : ''}>{info.canUseAssistant ? '업무 등록 · 검색' : '검색'}</span>
              <Kbd className="ml-auto text-xs">Ctrl K</Kbd>
            </>}
          </button>
        </div>
        <nav aria-label="주 메뉴" className="flex flex-1 flex-col gap-6 overflow-y-auto overflow-x-hidden">
          <div className={`flex flex-col gap-1 ${collapsed ? 'items-center px-4' : 'px-6'}`}>{mainItems.map(navItem)}</div>
          {secondaryItems.length > 0 && <>
            <hr className="border-border" />
            <div className={`flex flex-col gap-1 ${collapsed ? 'items-center px-4' : 'px-6'}`}>{secondaryItems.map(navItem)}</div>
          </>}
        </nav>
        <div className={`border-t border-border ${collapsed ? 'flex justify-center px-4 py-6' : 'p-6'}`}><ProfileMenu collapsed={collapsed} onReset={() => setResetOpen(true)} /></div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 bg-surface/90 px-4 shadow-soft backdrop-blur md:hidden">
        <span className="grid size-8 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">b.</span>
        <strong className="tracking-tight">BUDDY</strong>
        <div className="ml-auto"><ProfileMenu compact onReset={() => setResetOpen(true)} /></div>
      </header>

      <main id="main" className={fullBleed ? 'w-full' : 'mx-auto w-full max-w-[1240px] px-4 pb-28 pt-5 md:px-10 md:pb-10 md:pt-8'}>
        {view === 'home' && <HomeView />}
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
        <Button isIconOnly variant="primary" aria-label="업무 등록" onPress={() => setCommandOpen(true)} className="fixed bottom-20 right-4 z-30 size-13 w-13 rounded-full shadow-nav md:hidden"><Icon name="plus" size={18} /></Button>
      )}
      <nav aria-label="주 메뉴" className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col bg-surface/95 shadow-[0_-8px_24px_rgb(0_0_0/0.05)] backdrop-blur md:hidden">
        {tabItems.map(item => (
          <button key={item.id} type="button" aria-current={view === item.id ? 'page' : undefined} onClick={() => setView(item.id)}
            className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs outline-none ${view === item.id ? 'font-semibold text-accent' : 'text-muted'}`}>
            <Icon name={item.icon} size={18} />{item.label}
            {badge(item.id) > 0 && <span className="absolute right-[calc(50%-18px)] top-1.5 size-2 rounded-full bg-accent" />}
          </button>
        ))}
        {items.length > 5 && (
          <button type="button" onClick={() => setMenuOpen(true)} className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs outline-none ${tabItems.some(item => item.id === view) ? 'text-muted' : 'font-semibold text-accent'}`}>
            <Icon name="grid" size={18} />전체
          </button>
        )}
      </nav>

      <Dialog title="전체 메뉴" open={menuOpen} onClose={() => setMenuOpen(false)} size="sm">
        <div className="flex flex-col gap-1">
          {items.map(item => (
            <button key={item.id} type="button" onClick={() => { setView(item.id); setMenuOpen(false); }} className={`flex h-11 items-center gap-3 rounded-full px-4 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${view === item.id ? 'bg-stat text-accent' : 'text-muted hover:bg-stat hover:text-foreground'}`}>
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
function ProfileMenu({ compact = false, collapsed = false, onReset }: { compact?: boolean; collapsed?: boolean; onReset: () => void }) {
  const { role, setRole, setView } = useWorkspace();
  const info = roleInfo(role);
  const onAction = (key: Key) => {
    if (key === 'settings') setView('settings');
    else if (key === 'audit') setView('audit');
    else if (key === 'reset') onReset();
  };
  return (
    <Dropdown>
      <Button variant="ghost" aria-label={`프로필 · ${info.label}`} className={compact ? 'h-9 min-w-0 rounded-full p-0.5' : collapsed ? 'size-10 min-w-0 rounded-full p-0' : 'h-auto w-full justify-start gap-3 rounded-xl p-0 hover:bg-transparent'}>
        <Avatar label={info.label} size={compact ? 30 : 40} />
        {!compact && !collapsed && <>
          <span className="min-w-0 flex-1 text-left font-medium leading-5">
            <span className="block truncate text-xs text-muted">합성 데모</span>
            <span className="block truncate text-sm text-foreground">{info.label}</span>
          </span>
          <Icon name="chevron" size={18} className="text-foreground" />
        </>}
      </Button>
      <Dropdown.Popover placement={compact ? 'bottom end' : collapsed ? 'end bottom' : 'top start'} className="min-w-[264px]">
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
        <ul className="mt-3 rounded-2xl bg-block p-1">
          {hits.map(hit => (
            <li key={hit.key}>
              <button type="button" onClick={() => { setCommandOpen(false); setText(''); hit.go(); }} className="flex h-11 w-full items-center gap-3 rounded-full px-4 text-left text-sm font-medium outline-none transition-colors hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent">
                <Icon name={hit.icon} size={18} className="text-muted" /><span className="min-w-0 flex-1 truncate">{hit.label}</span><span className="shrink-0 text-xs text-muted">{hit.meta}</span>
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
      <textarea aria-label="업무 설명" autoFocus={autoFocus} rows={3} maxLength={500} value={value} placeholder="업무와 기한"
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); onSubmit(); } }}
        className="w-full resize-none rounded-2xl border border-border bg-surface p-4 text-[15px] outline-none transition-colors placeholder:text-muted hover:border-foreground/20 focus:border-accent focus:ring-2 focus:ring-accent/20" />
      <div className="flex flex-col">
        {examples.map(example => (
          <button key={example} type="button" onClick={() => onChange(example)} className="flex h-9 min-w-0 items-center gap-2 rounded-full px-3 text-left text-[13px] font-medium text-muted outline-none transition-colors hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent">
            <Icon name="plus" size={14} /><span className="truncate">{example}</span>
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
        ? <input aria-label="업무 이름" value={plan.title} maxLength={60} onChange={event => onChange?.({ ...plan, title: event.target.value })} className="h-11 w-full rounded-full border border-border bg-surface px-4 text-base font-semibold outline-none transition-colors hover:border-foreground/20 focus:border-accent focus:ring-2 focus:ring-accent/20" />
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
    <div className="rounded-2xl bg-block p-1">
      <div className="flex h-10 items-center gap-2 px-3 text-sm font-semibold"><Icon name={icon} size={16} className="text-accent" />{title}<span className="tabular ml-auto text-muted">{items.length}</span></div>
      <ul className="flex flex-col">
        {items.map(item => (
          <li key={item.key} className="flex items-center gap-2 rounded-lg bg-surface px-3 py-2 [&+&]:mt-1">
            <span className="min-w-0 flex-1"><span className="block truncate text-sm">{item.title}</span>{item.meta && <span className="tabular block text-xs text-muted">{item.meta}</span>}</span>
            {onRemove && <button type="button" aria-label={`${item.title} 빼기`} onClick={() => onRemove(item.key)} className="rounded-full p-1 text-muted hover:bg-stat hover:text-accent"><Icon name="close" size={14} /></button>}
          </li>
        ))}
        {!items.length && <li className="px-3 py-3 text-sm text-muted">없음</li>}
      </ul>
    </div>
  );
}
