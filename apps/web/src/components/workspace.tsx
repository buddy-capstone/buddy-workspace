"use client";

import { useRef, useState, type Key } from 'react';
import { Alert, Button, Dropdown, Kbd, Spinner, Toast, toast } from '@heroui/react';
import { COMMON_VIEWS, DEPARTMENTS, HUMAN_ROLES, memberById, roleInfo, seatLabel, type ViewId } from '@/lib/core/roles.ts';
import type { DepartmentId, RoleCode } from '@/lib/core/types.ts';
import { INBOX_FOLDER_ID } from '@/lib/documents.ts';
import { availableActions, visibleCases } from '@/lib/scholarship/model.ts';
import { ApprovalsView } from './approvals-view';
import { AssistantView } from './assistant-view';
import { AuditView } from './audit-view';
import { CalendarView } from './calendar-view';
import { CaseWorkbench } from './case-workbench';
import { DocumentsView } from './documents-view';
import { FileGlyph, FolderGlyph } from './file-glyph';
import { HomeView } from './home-view';
import { ScholarshipView } from './scholarship-view';
import { SettingsView } from './settings-view';
import { TasksView } from './tasks-view';
import { Avatar, AvatarStack, Dialog, Icon, type IconName } from './ui';
import { WorkCardEditor } from './work-card';
import { useWorkspace, WorkspaceProvider } from './workspace-context';

const NAV: Record<ViewId, { label: string; icon: IconName }> = {
  home: { label: '홈', icon: 'home' },
  assistant: { label: 'AI 채팅', icon: 'chat' },
  tasks: { label: '업무함', icon: 'board' },
  calendar: { label: '캘린더', icon: 'calendar' },
  documents: { label: '문서', icon: 'folder' },
  scholarship: { label: '장학', icon: 'award' },
  approvals: { label: '결재 기록', icon: 'inbox' },
  audit: { label: '이력', icon: 'history' },
  settings: { label: '설정', icon: 'settings' },
};

const SIDEBAR_KEY = 'buddy.sidebar.collapsed';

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
  const { view, views, setView, role, data, department, setCommandOpen, openCaseId, openCase, caseContext, updateSettings } = useWorkspace();
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const canWork = roleInfo(role).canUseAssistant;
  const common = COMMON_VIEWS.filter(id => views.includes(id));
  const modules = department.modules.filter(id => views.includes(id));
  const drafts = canWork ? data.plans.filter(plan => plan.status === 'draft').length : 0;
  const inbox = data.documents.filter(document => document.isLatest && document.folderId === INBOX_FOLDER_ID).length;
  const cases = views.includes('scholarship') ? visibleCases(data.cases, role) : [];
  const badges: Partial<Record<ViewId, number>> = {
    tasks: drafts, documents: views.includes('documents') ? inbox : 0,
    scholarship: cases.filter(record => availableActions(record, role, caseContext(record)).some(action => !action.blockedBy)).length,
    approvals: cases.filter(record => record.state === 'RECOMMENDED').length,
  };
  const all: ViewId[] = [...common, ...modules, ...(views.includes('audit') ? ['audit' as ViewId] : [])];
  const tabItems = all.length > 5 ? all.slice(0, 4) : all;
  const fullBleed = view === 'assistant';
  // Shell renders only on the client (after IndexedDB loads), so storage is readable here.
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) === '1'; } catch { return false; }
  });
  const toggleSidebar = () => setCollapsed(previous => {
    try { localStorage.setItem(SIDEBAR_KEY, previous ? '0' : '1'); } catch { /* storage unavailable */ }
    return !previous;
  });
  const navItem = (id: ViewId) => {
    const item = NAV[id];
    const active = view === id;
    const count = badges[id] ?? 0;
    return (
      <button key={id} type="button" aria-current={active ? 'page' : undefined} onClick={() => setView(id)}
        aria-label={collapsed ? `${item.label}${count > 0 ? ` ${count}건` : ''}` : undefined} title={collapsed ? item.label : undefined}
        className={`group relative flex h-10 shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${collapsed ? 'w-10 justify-center' : 'w-full px-4'} ${active ? 'bg-stat text-accent' : 'text-foreground hover:bg-block'}`}>
        <Icon name={item.icon} size={18} />
        {!collapsed && <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>}
        {count > 0 && (collapsed
          ? <span aria-hidden="true" className="absolute left-6 top-2 size-2 rounded-full border border-surface bg-accent" />
          : <span className="tabular text-xs font-semibold text-accent">{count}</span>)}
      </button>
    );
  };
  const pad = collapsed ? 'items-center px-4' : 'px-5';

  return (
    <div className={`min-h-dvh transition-[padding] duration-300 ${collapsed ? 'md:pl-23' : 'md:pl-74'}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">본문으로 이동</a>

      <aside className={`fixed inset-y-2 left-2 z-30 hidden flex-col rounded-3xl bg-surface shadow-nav transition-[width] duration-300 md:flex ${collapsed ? 'w-19' : 'w-70'}`}>
        <div className={`relative flex items-center gap-2 pb-5 pt-6 ${collapsed ? 'justify-center px-4' : 'px-6'}`}>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">b.</span>
          {!collapsed && <strong className="whitespace-nowrap text-xl font-semibold">BUDDY</strong>}
          <button type="button" onClick={toggleSidebar} aria-label={collapsed ? '사이드바 펼치기' : '사이드바 접기'} aria-expanded={!collapsed}
            className="absolute -right-3 top-7 grid place-items-center rounded-full border border-border bg-surface p-1 text-foreground outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
            <Icon name="chevron" size={16} className={`transition-transform duration-300 ${collapsed ? '' : 'rotate-180'}`} />
          </button>
        </div>

        <div className={`flex flex-col gap-2 pb-5 ${pad}`}>
          {canWork && <NewMenu collapsed={collapsed} />}
          <button type="button" onClick={() => setCommandOpen(true)} aria-label={collapsed ? '검색' : undefined} title={collapsed ? '검색 (Ctrl K)' : undefined}
            className={`flex h-10 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full bg-block-strong text-sm text-muted outline-none transition-colors hover:bg-[var(--ios-fill-2)] focus-visible:ring-2 focus-visible:ring-accent ${collapsed ? 'w-10 justify-center' : 'w-full px-4'}`}>
            <Icon name="search" size={18} />
            {!collapsed && <><span>검색</span><Kbd className="ml-auto text-xs">Ctrl K</Kbd></>}
          </button>
        </div>

        <nav aria-label="주 메뉴" className="flex flex-1 flex-col gap-5 overflow-y-auto overflow-x-hidden pb-4">
          {common.length > 0 && <div className={`flex flex-col gap-0.5 ${pad}`}>{common.map(navItem)}</div>}

          {common.length > 0 && (
            <div className={`flex flex-col gap-0.5 ${pad}`}>
              {collapsed
                ? <hr className="mb-2 w-8 border-border" />
                : <DepartmentSwitch value={department.id} onChange={id => void updateSettings({ ...data.settings, department: id })} />}
              {modules.map(navItem)}
              {!modules.length && !collapsed && <p className="px-4 py-2 text-xs text-muted">전용 기능 없음 · 공통 기능 사용</p>}
            </div>
          )}

          {views.includes('audit') && (
            <div className={`mt-auto flex flex-col gap-0.5 ${pad}`}>{navItem('audit')}</div>
          )}
        </nav>
        <div className={`border-t border-border ${collapsed ? 'flex justify-center px-4 py-5' : 'px-5 py-4'}`}><ProfileMenu collapsed={collapsed} onReset={() => setResetOpen(true)} /></div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 bg-background/80 px-4 backdrop-blur-xl md:hidden">
        <span className="grid size-8 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">b.</span>
        <strong>BUDDY</strong>
        <div className="ml-auto flex items-center gap-1">
          <Button isIconOnly size="sm" variant="ghost" aria-label="검색" onPress={() => setCommandOpen(true)}><Icon name="search" size={18} /></Button>
          <ProfileMenu compact onReset={() => setResetOpen(true)} />
        </div>
      </header>

      <main id="main" className={fullBleed ? 'w-full' : 'mx-auto w-full max-w-[1280px] px-4 pb-28 pt-5 md:px-10 md:pb-10 md:pt-8'}>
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

      {canWork && view !== 'assistant' && <div className="fixed bottom-24 right-4 z-30 md:hidden"><NewMenu floating /></div>}
      <nav aria-label="주 메뉴" className="fixed inset-x-3 bottom-3 z-30 grid auto-cols-fr grid-flow-col rounded-full bg-surface/85 p-1 shadow-nav backdrop-blur-xl md:hidden">
        {tabItems.map(id => (
          <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}
            className={`relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium outline-none ${view === id ? 'bg-stat text-accent' : 'text-foreground'}`}>
            <Icon name={NAV[id].icon} size={18} />{NAV[id].label}
            {(badges[id] ?? 0) > 0 && <span className="absolute right-[calc(50%-18px)] top-1.5 size-2 rounded-full bg-accent" />}
          </button>
        ))}
        {all.length > 5 && (
          <button type="button" onClick={() => setMenuOpen(true)} className={`relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium outline-none ${tabItems.includes(view) ? 'text-foreground' : 'bg-stat text-accent'}`}>
            <Icon name="grid" size={18} />전체
          </button>
        )}
      </nav>

      <Dialog title="전체 메뉴" open={menuOpen} onClose={() => setMenuOpen(false)} size="sm">
        <div className="flex flex-col gap-4">
          <MenuGroup label="공통" ids={common} onPick={() => setMenuOpen(false)} badges={badges} />
          {modules.length > 0 && <MenuGroup label={department.label} ids={modules} onPick={() => setMenuOpen(false)} badges={badges} />}
          {views.includes('audit') && <MenuGroup label="기록" ids={['audit']} onPick={() => setMenuOpen(false)} badges={badges} />}
        </div>
      </Dialog>

      <ResetDialog open={resetOpen} onClose={() => setResetOpen(false)} />
      <SearchPalette />
      <PlanDialog />
      <InviteDialog />
      <CaseWorkbench caseId={openCaseId} onClose={() => openCase(null)} />
    </div>
  );
}

function MenuGroup({ label, ids, onPick, badges }: { label: string; ids: ViewId[]; onPick: () => void; badges: Partial<Record<ViewId, number>> }) {
  const { view, setView } = useWorkspace();
  return (
    <div className="flex flex-col gap-1">
      <span className="px-4 text-xs font-medium text-muted">{label}</span>
      {ids.map(id => (
        <button key={id} type="button" onClick={() => { setView(id); onPick(); }} className={`flex h-11 items-center gap-3 rounded-full px-4 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${view === id ? 'bg-stat text-accent' : 'text-muted hover:bg-stat hover:text-foreground'}`}>
          <Icon name={NAV[id].icon} />{NAV[id].label}
          {(badges[id] ?? 0) > 0 && <span className="tabular ml-auto text-xs font-semibold text-accent">{badges[id]}</span>}
        </button>
      ))}
    </div>
  );
}

/** The one way in for new things: a work by chat, a work by hand, or files. */
function NewMenu({ collapsed = false, floating = false }: { collapsed?: boolean; floating?: boolean }) {
  const { setView, startManual, uploadFiles, openInDocuments, views } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const onAction = (key: Key) => {
    if (key === 'ai') setView('assistant');
    else if (key === 'manual') startManual();
    else if (key === 'upload') input.current?.click();
  };
  return (
    <>
      <input ref={input} type="file" multiple hidden onChange={event => {
        const files = [...(event.target.files ?? [])];
        event.target.value = '';
        if (files.length) void uploadFiles(files, { folderId: INBOX_FOLDER_ID, workId: null }).then(() => openInDocuments({ folderId: INBOX_FOLDER_ID }));
      }} />
      <Dropdown>
        {floating
          ? <Button isIconOnly variant="primary" aria-label="새로 만들기" className="size-13 w-13 rounded-full shadow-nav"><Icon name="plus" size={18} /></Button>
          : <Button variant="primary" aria-label="새로 만들기" className={collapsed ? 'size-10 w-10 min-w-0 p-0' : 'h-11 w-full justify-start gap-3 px-4'}><Icon name="plus" size={18} />{!collapsed && '새로 만들기'}</Button>}
        <Dropdown.Popover placement={floating ? 'top end' : collapsed ? 'end top' : 'bottom start'} className="min-w-[248px]">
          <Dropdown.Menu aria-label="새로 만들기" onAction={onAction}>
            {views.includes('assistant') ? <Dropdown.Item id="ai" textValue="AI와 업무 만들기"><Icon name="chat" size={16} className="text-muted" /><span className="flex-1">AI와 업무 만들기</span><span className="text-xs text-muted">채팅</span></Dropdown.Item> : null}
            <Dropdown.Item id="manual" textValue="업무 카드 직접 만들기"><Icon name="edit" size={16} className="text-muted" /><span className="flex-1">업무 카드 직접 만들기</span></Dropdown.Item>
            {views.includes('documents') ? <Dropdown.Item id="upload" textValue="파일 올리기"><Icon name="upload" size={16} className="text-muted" /><span className="flex-1">파일 올리기</span><span className="text-xs text-muted">받은 문서함</span></Dropdown.Item> : null}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    </>
  );
}

/** Department picker above the department's own tools. */
function DepartmentSwitch({ value, onChange }: { value: DepartmentId; onChange: (id: DepartmentId) => void }) {
  const current = DEPARTMENTS.find(item => item.id === value) ?? DEPARTMENTS[0];
  return (
    <Dropdown>
      <Button variant="ghost" aria-label={`부서 · ${current.label}`} className="mb-0.5 h-9 w-full justify-start gap-2 px-4 text-xs font-medium text-muted">
        <Icon name="building" size={16} /><span className="min-w-0 flex-1 truncate text-left">{current.label}</span><Icon name="updown" size={14} />
      </Button>
      <Dropdown.Popover placement="bottom start" className="min-w-[232px]">
        <Dropdown.Menu aria-label="부서" selectionMode="single" selectedKeys={new Set([value])} onAction={key => onChange(key as DepartmentId)}>
          {DEPARTMENTS.map(item => (
            <Dropdown.Item key={item.id} id={item.id} textValue={item.label}>
              <span className="flex-1">{item.label}</span>
              <span className="text-xs text-muted">{item.modules.length ? item.modules.map(id => NAV[id].label).join(' · ') : '공통 기능'}</span>
              <Dropdown.ItemIndicator />
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

/** Account-style menu: the previewed seat, seat switch, settings and reset. */
function ProfileMenu({ compact = false, collapsed = false, onReset }: { compact?: boolean; collapsed?: boolean; onReset: () => void }) {
  const { role, me, department, views, setRole, setView } = useWorkspace();
  const seat = seatLabel(role, department.id);
  const onAction = (key: Key) => {
    if (key === 'settings') setView('settings');
    else if (key === 'audit') setView('audit');
    else if (key === 'reset') onReset();
  };
  return (
    <Dropdown>
      <Button variant="ghost" aria-label={`프로필 · ${me.name} ${seat}`} className={compact ? 'h-9 min-w-0 rounded-full p-0.5' : collapsed ? 'size-10 min-w-0 rounded-full p-0' : 'h-auto w-full justify-start gap-3 rounded-xl p-0 hover:bg-transparent'}>
        <Avatar name={me.name} size={compact ? 30 : 36} accent />
        {!compact && !collapsed && <>
          <span className="min-w-0 flex-1 text-left leading-5">
            <span className="block truncate text-sm font-medium text-foreground">{me.name}</span>
            <span className="block truncate text-xs text-muted">{seat} · 합성 계정</span>
          </span>
          <Icon name="updown" size={14} className="text-muted" />
        </>}
      </Button>
      <Dropdown.Popover placement={compact ? 'bottom end' : collapsed ? 'end bottom' : 'top start'} className="min-w-[264px]">
        <div className="flex items-center gap-2.5 border-b border-border px-3 py-3">
          <Avatar name={me.name} size={36} accent />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{me.name}</span>
            <span className="block truncate text-xs text-muted">{department.label} · {seat}</span>
          </span>
        </div>
        <Dropdown.Menu aria-label="프로필 메뉴" onAction={onAction}>
          <Dropdown.SubmenuTrigger>
            <Dropdown.Item id="role" textValue="역할 미리보기"><Icon name="users" size={16} className="text-muted" />역할 미리보기<Dropdown.SubmenuIndicator /></Dropdown.Item>
            <Dropdown.Popover className="min-w-[220px]">
              <Dropdown.Menu aria-label="역할 미리보기" selectionMode="single" selectedKeys={new Set([role])} onAction={key => setRole(key as RoleCode)}>
                {HUMAN_ROLES.map(item => <Dropdown.Item key={item.code} id={item.code} textValue={seatLabel(item.code, department.id)}>{seatLabel(item.code, department.id)}<Dropdown.ItemIndicator /></Dropdown.Item>)}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown.SubmenuTrigger>
          <Dropdown.Item id="settings" textValue="설정"><Icon name="settings" size={16} className="text-muted" />설정<Kbd className="ml-auto">Ctrl ,</Kbd></Dropdown.Item>
          {views.includes('audit') ? <Dropdown.Item id="audit" textValue="이력"><Icon name="history" size={16} className="text-muted" />이력</Dropdown.Item> : null}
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

type Hit = { key: string; icon: 'work' | 'case' | 'folder' | string; label: string; meta: string; go: () => void };

/** Ctrl+K: find a work, file, folder or application, or hand the sentence to the AI chat. */
function SearchPalette() {
  const { commandOpen, setCommandOpen, askAssistant, data, role, views, setView, openWork, openCase, openInDocuments } = useWorkspace();
  const [text, setText] = useState('');
  const query = text.trim().toLowerCase();
  // Search only what this seat's screens already show.
  const hits: Hit[] = query.length < 2 ? [] : [
    ...(views.includes('tasks') ? data.works.filter(work => work.title.toLowerCase().includes(query)).map(work => ({ key: work.id, icon: 'work', label: work.title, meta: '업무', go: () => { setView('tasks'); openWork(work.id); } })) : []),
    ...(views.includes('scholarship') ? visibleCases(data.cases, role).filter(record => `${record.id} ${record.studentAlias}`.toLowerCase().includes(query)).map(record => ({ key: record.id, icon: 'case', label: `${record.id} · ${record.studentAlias}`, meta: '신청 건', go: () => openCase(record.id) })) : []),
    ...(views.includes('documents') ? data.folders.filter(folder => folder.name.toLowerCase().includes(query)).map(folder => ({ key: folder.id, icon: 'folder', label: folder.name, meta: '폴더', go: () => openInDocuments({ folderId: folder.id }) })) : []),
    ...(views.includes('documents') ? data.documents.filter(document => document.isLatest && document.name.toLowerCase().includes(query)).map(document => ({ key: document.id, icon: document.extension, label: document.name, meta: '문서', go: () => openInDocuments({ documentId: document.id }) })) : []),
  ].slice(0, 8);
  const canAsk = views.includes('assistant') && text.trim().length > 0;
  const close = () => { setCommandOpen(false); setText(''); };
  const ask = () => { const value = text; setText(''); askAssistant(value); };
  const run = (hit: Hit) => { close(); hit.go(); };
  const rowClass = 'flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm outline-none transition-colors hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent';
  return (
    <Dialog title="검색" open={commandOpen} onClose={close} size="md">
      <label className="relative block">
        <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-[13px] text-muted" />
        <input aria-label="검색어" autoFocus type="search" value={text} placeholder="업무 · 문서 · 폴더 · 신청 건" maxLength={200}
          onChange={event => setText(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { if (hits[0]) run(hits[0]); else if (canAsk) ask(); } }}
          className="h-11 w-full rounded-full border border-border bg-surface pl-11 pr-4 text-[15px] outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20" />
      </label>
      <ul className="mt-3 flex flex-col">
        {hits.map(hit => (
          <li key={hit.key}>
            <button type="button" onClick={() => run(hit)} className={rowClass}>
              {hit.icon === 'work' ? <Icon name="board" size={18} className="text-muted" /> : hit.icon === 'case' ? <Icon name="award" size={18} className="text-muted" /> : hit.icon === 'folder' ? <FolderGlyph size={18} /> : <FileGlyph extension={hit.icon} size={20} />}
              <span className="min-w-0 flex-1 truncate font-medium">{hit.label}</span><span className="shrink-0 text-xs text-muted">{hit.meta}</span>
            </button>
          </li>
        ))}
        {canAsk && (
          <li>
            <button type="button" onClick={ask} className={rowClass}>
              <Icon name="chat" size={18} className="text-accent" />
              <span className="min-w-0 flex-1 truncate"><span className="font-medium text-accent">AI에게 보내기</span><span className="ml-2 text-muted">{text.trim()}</span></span>
            </button>
          </li>
        )}
        {query.length >= 2 && !hits.length && !canAsk && <li className="px-3 py-6 text-center text-sm text-muted">검색 결과 없음</li>}
      </ul>
    </Dialog>
  );
}

/** A work card in a dialog: a new hand-typed card, or a saved AI draft opened from the board. */
function PlanDialog() {
  const { planDraft, closePlan, editPlan, attachToPlan, approvePlan, discardPlan, me, today, data, updateSettings } = useWorkspace();
  const manual = planDraft?.source === 'manual';
  const create = async () => { if (planDraft) { const result = await approvePlan(planDraft); if (!result.ok) toast.danger(result.error); } };
  return (
    <Dialog title={manual ? '업무 카드 만들기' : '업무 카드 초안'} open={planDraft !== null} onClose={closePlan} size="lg"
      footer={planDraft && <>
        <Button variant="tertiary" onPress={() => void discardPlan(planDraft)}>{manual ? '취소' : '버리기'}</Button>
        <Button variant="primary" isDisabled={!planDraft.title.trim()} onPress={() => void create()}><Icon name="check" size={16} />업무 만들기</Button>
      </>}>
      {planDraft && (
        <WorkCardEditor plan={planDraft} ownerId={me.id} today={today} onChange={editPlan}
          onAttach={files => void attachToPlan(planDraft, files)}
          onFields={manual ? fields => void updateSettings({ ...data.settings, workFields: fields }) : undefined} />
      )}
    </Dialog>
  );
}

/** Opened from an invite link. The link only resolves inside this browser's data. */
function InviteDialog() {
  const { invite, inviteMissing, joinWork, dismissInvite, me } = useWorkspace();
  const names = invite ? invite.memberIds.map(id => memberById(id)?.name ?? '').filter(Boolean) : [];
  const joined = invite?.memberIds.includes(me.id) ?? false;
  return (
    <Dialog title="업무 초대" open={invite !== null || inviteMissing} onClose={dismissInvite} size="sm"
      footer={invite
        ? <><Button variant="tertiary" onPress={dismissInvite}>닫기</Button><Button variant="primary" onPress={() => void joinWork(invite)}>{joined ? '업무 열기' : '참여'}</Button></>
        : <Button variant="tertiary" onPress={dismissInvite}>닫기</Button>}>
      {invite ? (
        <div className="flex flex-col gap-3">
          <p className="text-lg font-semibold">{invite.title}</p>
          <div className="flex items-center gap-2 text-sm text-muted"><AvatarStack names={names} size={26} max={5} /><span>{names.length}명 참여 중</span></div>
          <p className="text-sm text-muted">{joined ? `${me.name} 님은 이미 참여 중이에요` : `${me.name} 님으로 참여해요`}</p>
        </div>
      ) : <p className="text-sm">이 링크의 업무를 찾지 못했어요. 서버가 없는 데모라 같은 브라우저에서 만든 업무만 열 수 있어요.</p>}
    </Dialog>
  );
}
