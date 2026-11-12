"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { ROLES, RULE_VERSION, PAYMENT_METHOD_LABELS, createWorkflowCases, getRoleCases, getExceptions, getMissingDocuments, getNextActions, applyAction, type Role, type WorkflowCase, type WorkflowAction, type PaymentMethod } from '@/lib/scholarship-workflow';
import { loadDocuments, saveDocuments, prepareUpload, MAX_TOTAL_BYTES, type DocumentRecord, type Category } from '@/lib/scholarship-documents';
import { initialWorkflowEvidence, loadLocalWorkflow, persistLocalWorkflow } from '@/lib/workflow-local';
import { DocumentExplorer } from './document-explorer';
import { AccountMenu, AccountDialog, defaultProfile, PROFILE_KEY, type Profile, type AccountPanel } from './account-menu';
import { AiWorkspace, type AiContext } from './ai-workspace';
import { StudentList } from './student-list';
import { groupScholarships, projectEvidenceBatch } from '@/lib/scholarship-groups';
import { WorkflowBoard } from './workflow-board';
import { WorkflowCaseDetail } from './workflow-case-detail';
import { WorkflowStatus } from './workflow-status';
import { DocumentPreview, downloadDocument } from './document-detail';
import { Glyph, Modal, type GlyphName } from './ui';
import base from './workspace.module.css';
import styles from './workflow-workspace.module.css';
import listStyles from './student-list.module.css';

type Page = 'overview' | 'cases' | 'documents' | 'payments' | 'history' | 'assumptions' | 'ai';
type Filter = 'all' | 'attention' | 'intake' | 'review' | 'approval' | 'payment' | 'result';
const roleTitles: Record<Role, string> = { scholarship: '장학행정 업무함', student: '내 장학 현황', department: '학과 추천 업무함', approver: '장학 결재함', payment: '지급 인계 업무함', auditor: '업무 이력 살펴보기' };
const navItems: { id: Page; label: string; icon: GlyphName; roles?: Role[] }[] = [
  { id: 'overview', label: '업무함', icon: 'grid' },
  { id: 'cases', label: '접수·검토', icon: 'list' },
  { id: 'documents', label: '문서 관리', icon: 'folder', roles: ['scholarship'] },
  { id: 'payments', label: '지급 연계', icon: 'restore', roles: ['scholarship', 'payment', 'approver', 'auditor'] },
  { id: 'history', label: '처리 이력', icon: 'clock', roles: ['scholarship', 'department', 'approver', 'payment', 'auditor'] },
];
const won = (value: number) => new Intl.NumberFormat('ko-KR').format(value) + '원';
function inPhase(record: WorkflowCase, filter: Filter) {
  if (filter === 'intake') return ['received', 'supplement'].includes(record.stage);
  if (filter === 'review') return ['reviewing', 'held', 'rejected'].includes(record.stage);
  if (filter === 'approval') return record.stage === 'approval_requested';
  if (filter === 'payment') return ['approved', 'payment_requested'].includes(record.stage);
  if (filter === 'result') return ['result_received', 'closed', 'recovery'].includes(record.stage);
  return true;
}
function visibleIssues(record: WorkflowCase, role: Role) {
  if (role === 'student') return getMissingDocuments(record).filter(name => name === '수상 증빙').map(detail => ({ code: 'missing_docs', label: '내 증빙 보완', detail }));
  if (role === 'department') return getMissingDocuments(record).map(detail => ({ code: 'missing_docs', label: '서류 보완', detail }));
  if (role === 'payment') return getExceptions(record).filter(issue => ['amount', 'result'].includes(issue.code));
  return getExceptions(record);
}

export function WorkflowWorkspace() {
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/backend/agent?operation=status', { cache: 'no-store', signal: controller.signal }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  const [profile, setProfile] = useState<Profile>(defaultProfile);
  const [accountPanel, setAccountPanel] = useState<AccountPanel | null>(null);
  const effectsActive = profile.effects;
  const [cases, setCases] = useState<WorkflowCase[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [role, setRole] = useState<Role>('scholarship');
  const [page, setPage] = useState<Page>('overview');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [listPage, setListPage] = useState(1);
  const [scholarshipId, setScholarshipId] = useState<string | null>(null);
  const [aiContext, setAiContext] = useState<AiContext>(null);
  const [aiSourceId, setAiSourceId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [newRecommendation, setNewRecommendation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const mutation = useRef(false);

  useEffect(() => {
    let live = true;
    async function initialize() {
      try {
        const savedCases = await loadLocalWorkflow();
        const storedDocs = await loadDocuments();
        const evidence = initialWorkflowEvidence(storedDocs);
        if (evidence.length) await saveDocuments(evidence);
        if (live) {
          try { const value = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null');
            if (value && typeof value.name === 'string' && value.name.trim()) setProfile({ name: value.name.slice(0, 32), email: typeof value.email === 'string' ? value.email.slice(0, 120) : '', effects: value.effects !== false, compact: value.compact === true });
          } catch { /* Use defaults if optional profile storage is unavailable. */ }
          setCases(savedCases); setDocuments([...storedDocs, ...evidence]); setReady(true);
        }
      } catch { if (live) setLoadError('로컬 업무 상태를 읽지 못했어요. 사이트 저장소 설정을 확인한 뒤 다시 불러와 주세요.'); }
    }
    void initialize();
    return () => { live = false; };
  }, []);
  useEffect(() => { if (!toast) return; const id = window.setTimeout(() => setToast(''), 5500); return () => clearTimeout(id); }, [toast]);

  const effectiveCases = useMemo(() => projectEvidenceBatch(cases, documents), [cases, documents]);
  const scoped = useMemo(() => getRoleCases(effectiveCases, role), [effectiveCases, role]);
  const groups = useMemo(() => groupScholarships(scoped), [scoped]);
  const scholarship = groups.find(group => group.id === scholarshipId);
  const aiSource = role === 'scholarship' ? documents.find(document => document.id === aiSourceId && !document.deletedAt) : undefined;
  const detail = scoped.find(record => record.id === detailId);
  const source = documents.find(document => document.id === sourceId && !document.deletedAt
    && scoped.some(record => record.id === document.applicant) && (role !== 'student' || document.category === '수상 증빙'));
  const visibleGroups = groups.filter(group => (!query.trim() || `${group.name} ${group.round}`.toLowerCase().includes(query.trim().toLowerCase())) && (filter === 'all' || group.records.some(record => filter === 'attention' ? visibleIssues(record, role).length > 0 : inPhase(record, filter))));
  const paymentCases = useMemo(() => scoped.filter(record => record.approvedAmount !== null && ['approved', 'payment_requested', 'result_received', 'closed', 'recovery'].includes(record.stage)), [scoped]);
  const historyEntries = useMemo(() => page === 'history' ? scoped.flatMap(record => record.history.map(entry => ({ ...entry, caseId: record.id, student: record.studentAlias }))).sort((a, b) => b.at.localeCompare(a.at)) : [], [scoped, page]);
  const listTotal = page === 'payments' ? paymentCases.length : historyEntries.length;
  const listPages = Math.max(1, Math.ceil(listTotal / 100));
  const currentListPage = Math.min(listPage, listPages);
  const listOffset = (currentListPage - 1) * 100;
  const activeNav = navItems.filter(item => !item.roles || item.roles.includes(role));

  function navigate(next: Page) { setPage(next); setListPage(1); setScholarshipId(null); setFilter('all'); setQuery(''); setMobileNav(false); }
  function changeRole(next: Role) { setRole(next); setListPage(1); setPage('overview'); setFilter('all'); setQuery(''); setScholarshipId(null); setAiContext(null); setAiSourceId(null); setDetailId(null); setSourceId(null); setMobileNav(false); }
  function showCase(id: string) { setAiContext({ kind: 'case', id }); setDetailId(id); }
  function saveProfile(next: Profile) {
    if (!next.name.trim()) return false;
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); setProfile(next); return true; }
    catch { return false; }
  }

  async function execute(record: WorkflowCase, action: WorkflowAction) {
    if (mutation.current) return { ok: false, error: '앞선 작업을 저장하고 있어요.' };
    const allowed = getRoleCases(effectiveCases, role).find(item => item.id === record.id);
    if (!allowed) return { ok: false, error: '현재 역할 미리보기에서 처리할 수 없는 건이에요.' };
    mutation.current = true; setBusy(true);
    try {
      const result = applyAction(allowed, action, role);
      if (!result.ok) return { ok: false, error: result.error };
      const next = cases.map(item => item.id === result.record.id ? result.record : item);
      await persistLocalWorkflow([result.record]); setCases(next);
      setToast(result.record === allowed ? '같은 요청번호를 확인했어요. 중복 처리는 만들지 않았어요.' : '모의 처리와 사유를 이 브라우저에 기록했어요.');
      return { ok: true };
    } catch { return { ok: false, error: '저장하지 못했어요. 입력한 사유를 유지한 채 다시 시도해 주세요.' }; }
    finally { mutation.current = false; setBusy(false); }
  }

  async function uploadEvidence(record: WorkflowCase, file: File, category: Category) {
    if (mutation.current) return { ok: false, error: '앞선 작업을 저장하고 있어요.' };
    if (!['student', 'department', 'scholarship'].includes(role) || !scoped.some(item => item.id === record.id)
      || (role === 'student' && category !== '수상 증빙')) return { ok: false, error: '현재 역할에서 연결할 수 없는 증빙이에요.' };
    const allowed = getNextActions(record, role).find(action => action.type === 'submit_documents');
    if (!allowed?.enabled || !record.requiredDocs.includes(category)) return { ok: false, error: allowed?.disabledReason ?? '현재 단계에서는 증빙을 추가할 수 없어요.' };
    mutation.current = true; setBusy(true);
    try {
      const original = await prepareUpload(file);
      if (documents.some(document => document.hash === original.hash)) return { ok: false, error: '같은 내용의 파일이 이미 있어요. 문서함의 접수번호를 확인해 주세요.' };
      if (documents.reduce((sum, document) => sum + document.bytes, 0) + original.bytes > MAX_TOTAL_BYTES) return { ok: false, error: '로컬 보관 한도 100 MB를 넘었어요.' };
      const connected: DocumentRecord = { ...original, applicant: record.id, category,
        reason: original.category === category ? original.reason : `등록 시 ${category} 유형으로 직접 연결했어요. 자동 분류 결과: ${original.category}.` };
      const result = applyAction(record, { type: 'submit_documents', documents: [category], reason: `원본 파일 연결: ${file.name} · ${category}` }, role);
      if (!result.ok) return { ok: false, error: result.error };
      await saveDocuments([connected]); setDocuments(previous => [...previous, connected]);
      try { const next = cases.map(item => item.id === record.id ? result.record : item); await persistLocalWorkflow([result.record]); setCases(next); }
      catch { return { ok: false, error: '원본은 보관했지만 업무 이력 저장에 실패했어요. 문서함에서 연결 상태를 확인해 주세요.' }; }
      setToast('원본을 보관하고 이 업무의 증빙으로 연결했어요.'); return { ok: true };
    } catch (error) { return { ok: false, error: error instanceof Error ? error.message : '파일을 저장하지 못했어요.' }; }
    finally { mutation.current = false; setBusy(false); }
  }

  async function addRecommendation(alias: string, amount: number, method: PaymentMethod) {
    if (role !== 'department') return '추천 부서 미리보기에서 등록해 주세요.';
    const number = cases.reduce((max, record) => Math.max(max, Number(record.id.replace('SCH-', '')) || 0), 0) + 1;
    const id = `SCH-${String(number).padStart(3, '0')}`;
    const at = new Date().toISOString();
    const template = createWorkflowCases()[0];
    const selectedScholarship = scholarship?.records[0];
    const record: WorkflowCase = { ...template, ...(selectedScholarship ? { scholarshipId: selectedScholarship.scholarshipId, scholarshipName: selectedScholarship.scholarshipName, scholarshipRound: selectedScholarship.scholarshipRound, fund: selectedScholarship.fund, requiredDocs: selectedScholarship.requiredDocs } : {}), id, studentAlias: alias, studentKey: `DEMO-STUDENT-${String(number).padStart(3, '0')}`, amount, paymentAmount: amount,
      paymentMethod: method, submittedDocs: [], history: [{ id: `${id}-history-1`, action: 'seed', label: '모의 추천 등록', role, reason: '추천 부서 화면에서 등록한 합성 추천 건', from: 'received', to: 'received', at, ruleVersion: RULE_VERSION }] };
    try { const next = [...cases, record]; await persistLocalWorkflow([record]); setCases(next); setNewRecommendation(false); setDetailId(id); setAiContext({ kind: 'case', id }); setToast('합성 추천 건을 등록했어요. 필수 증빙을 연결해 주세요.'); return ''; }
    catch { return '추천 건을 저장하지 못했어요. 다시 시도해 주세요.'; }
  }

  const navigation = () => <>
    <div className={styles.brand}><span>b.</span><div><strong>BUDDY</strong></div></div>
    <nav className={styles.cleanNav} aria-label="업무 메뉴">{activeNav.map(item => <button key={item.id} className={styles.navItem} aria-current={page === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}><Glyph name={item.icon} size={19} /><span>{item.label}</span>{item.id === 'cases' && <small>{scoped.length}</small>}</button>)}<div className={styles.aiDivider} role="separator" /><button className={styles.navItem} aria-current={page === 'ai' ? 'page' : undefined} onClick={() => navigate('ai')}><Glyph name="spark" size={20} /><span>BUDDY AI</span></button></nav>
    <AccountMenu profile={profile} role={role} onPanel={panel => { setMobileNav(false); setAccountPanel(panel); }} />
  </>;
  const title = page === 'overview' ? scholarship?.name ?? roleTitles[role] : page === 'cases' ? '접수·검토' : page === 'documents' ? '문서 관리' : page === 'payments' ? '지급 연계' : page === 'history' ? '처리 이력' : page === 'ai' ? 'BUDDY AI' : '운영 정보';

  return <div className={`${base.app} ${styles.app}`} data-motion={effectsActive ? 'on' : 'off'}>
    <a className={base.skipLink} href="#workflow-main">본문으로 이동</a>
    <aside className={styles.sidebar}>{navigation()}</aside>
    <div className={styles.shell}>
      <header className={styles.topbar}><button className={`${base.iconButton} ${styles.mobileOnly}`} aria-label="업무 메뉴 열기" onClick={() => setMobileNav(true)}><Glyph name="menu" /></button><div className={styles.breadcrumb}><span>워크스페이스</span><Glyph name="chevron" size={13} /><strong>{title}</strong></div><span className={styles.demoBadge}>데모</span></header>
      <div className={styles.cleanWorkspace}>
        <main id="workflow-main" className={`${styles.main} ${page === 'ai' ? styles.aiMain : ''}`}>
          {loadError && <div className={base.error} role="alert"><Glyph name="warning" /><span>{loadError}</span><button className={base.secondary} onClick={() => window.location.reload()}>다시 불러오기</button></div>}
          {page === 'documents' ? ready && <DocumentExplorer compact={profile.compact} onDocumentsChange={setDocuments} onOpenAi={id => { setAiContext({ kind: 'document', id }); navigate('ai'); }} /> : page !== 'ai' && <>
            {page === 'overview' && scholarship && <button className={styles.backToBoard} onClick={() => setScholarshipId(null)}><Glyph name="back" size={16} />장학금 목록</button>}<div className={styles.cleanHeading}><div><h1>{title}</h1>{['overview', 'cases'].includes(page) && <span>{scholarship ? `대상 학생 ${scholarship.records.length.toLocaleString('ko-KR')}명` : `${groups.length.toLocaleString('ko-KR')}개 장학금 · ${scoped.length.toLocaleString('ko-KR')}명`}</span>}</div>{role === 'department' && ['overview', 'cases'].includes(page) && <button className={base.primary} disabled={!ready} onClick={() => setNewRecommendation(true)}><Glyph name="plus" size={17} />추천 등록</button>}</div>
            {!ready && !loadError ? <div className={base.loading} role="status">업무를 불러오는 중…</div> : <>
            {page === 'overview' && !scholarship && <><div className={styles.boardToolbar}><div className={styles.boardFilters}>{([{ id: 'all', label: '전체 업무' }, { id: 'attention', label: '확인 필요' }, { id: 'approval', label: '결재 대기' }] as const).map(item => <button key={item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}</div><label className={styles.boardSearch}><Glyph name="search" size={17} /><input aria-label="장학금 검색" type="search" placeholder="장학금 검색" value={query} onChange={event => setQuery(event.target.value)} /></label></div><WorkflowBoard groups={visibleGroups} onOpen={setScholarshipId} /></>}
            {(page === 'cases' || page === 'overview' && scholarship) && <StudentList key={scholarship?.id ?? 'all'} records={scholarship?.records ?? scoped} showScholarship={!scholarship} role={role} onOpen={showCase} />}
            {page === 'payments' && <section className={styles.casePanel}><div className={styles.sectionHeading}><h2>지급 인계 명세<span>{paymentCases.length}</span></h2></div>{paymentCases.slice(listOffset, listOffset + 100).map(record => <button key={record.id} className={styles.paymentRow} onClick={() => showCase(record.id)}><div><strong>{record.requestId ?? '요청번호 발급 전'}</strong><p>{record.id} · {record.studentAlias}</p><small>{record.fund}</small></div><div><span>모의 승인액</span><strong>{won(record.approvedAmount ?? 0)}</strong></div><div data-mismatch={record.approvedAmount !== record.paymentAmount}><span>지급 명세</span><strong>{won(record.paymentAmount)}</strong></div><div><span>{PAYMENT_METHOD_LABELS[record.paymentMethod]}</span><WorkflowStatus stage={record.stage} />{record.externalResult && <small data-result={record.externalResult.status}>결과: {record.externalResult.status === 'success' ? '성공' : record.externalResult.status === 'failed' ? '실패' : '보류'}</small>}</div><Glyph name="chevron" size={16} /></button>)}{!paymentCases.length && <div className={styles.empty}><Glyph name="shield" size={30} /><h3>승인된 지급 인계 건이 없어요</h3><p>담당자 검토와 결재를 거친 뒤 인계할 수 있어요.</p></div>}</section>}
            {page === 'history' && <section className={styles.casePanel}><div className={styles.sectionHeading}><h2>처리 이력</h2></div><div className={styles.historyList}>{historyEntries.slice(listOffset, listOffset + 100).map(entry => <button key={`${entry.caseId}-${entry.id}`} onClick={() => showCase(entry.caseId)}><span className={styles.historyDot} /><div><strong>{entry.label}<small>{entry.caseId} · {entry.student}</small></strong><p className={styles.historyReason}>{entry.reason}</p><span>{ROLES.find(item => item.id === entry.role)?.label}</span></div><time>{new Date(entry.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</time></button>)}</div></section>}
            {['payments', 'history'].includes(page) && listTotal > 0 && <RecordPagination total={listTotal} page={currentListPage} pages={listPages} onPage={setListPage} />}
            {page === 'assumptions' && <Assumptions />}
            </>}
          </>}
          {ready && <div hidden={page !== 'ai'}><AiWorkspace key={role} role={role} records={scoped} documents={documents} context={aiContext} onContext={setAiContext} onOpenCase={showCase} onOpenDocument={setAiSourceId} onOpenAssumptions={() => navigate('assumptions')} /></div>}
        </main>
      </div>
    </div>
    {mobileNav && <Modal title="업무 메뉴" onClose={() => setMobileNav(false)}><div className={styles.mobileNavigation}>{navigation()}</div></Modal>}
    {accountPanel && <AccountDialog key={accountPanel} panel={accountPanel} profile={profile} role={role} onRole={changeRole} onSave={saveProfile} onClose={() => setAccountPanel(null)} onHelp={() => { setAccountPanel(null); navigate('assumptions'); }} />}
    {detail && !source && <Modal title="업무 상세" wide onClose={() => { if (!busy) setDetailId(null); }}><WorkflowCaseDetail key={`${role}:${detail.id}`} record={detail} role={role} documents={documents.filter(document => !document.deletedAt && document.applicant === detail.id && (role !== 'student' || document.category === '수상 증빙'))} busy={busy} onAction={action => execute(detail, action)} onUpload={(file, category) => uploadEvidence(detail, file, category)} onOpenDocument={setSourceId} /></Modal>}
    {aiSource && <Modal title="문서 원문" wide onClose={() => setAiSourceId(null)}><div className={styles.sourceHeader}><h3>{aiSource.name}</h3><button className={base.secondary} onClick={() => downloadDocument(aiSource)}><Glyph name="download" size={17} />원본 내려받기</button></div><div className={styles.sourceBody}><DocumentPreview document={aiSource} /></div></Modal>}
    {source && <Modal title="근거 원문" wide onClose={() => setSourceId(null)}><div className={styles.sourceHeader}><div><h3>{source.name}</h3><p>{source.applicant}</p></div><button className={base.secondary} onClick={() => downloadDocument(source)}><Glyph name="download" size={17} />원본 내려받기</button></div><div className={styles.sourceBody}><DocumentPreview document={source} /></div></Modal>}
    {newRecommendation && <Modal title="모의 추천 등록" onClose={() => setNewRecommendation(false)}><RecommendationForm onSubmit={addRecommendation} /></Modal>}
    {toast && <div className={base.toast} role="status"><Glyph name="check" size={18} /><span>{toast}</span><button aria-label="알림 닫기" onClick={() => setToast('')}><Glyph name="close" size={16} /></button></div>}
  </div>;
}

function RecordPagination({ total, page, pages, onPage }: { total: number; page: number; pages: number; onPage: (page: number) => void }) {
  return <div className={listStyles.pagination}><span>{((page - 1) * 100 + 1).toLocaleString('ko-KR')}–{Math.min(page * 100, total).toLocaleString('ko-KR')} / {total.toLocaleString('ko-KR')}건</span><nav aria-label="업무 기록 페이지"><button aria-label="처음 기록 페이지" disabled={page === 1} onClick={() => onPage(1)}>«</button><button aria-label="이전 기록 페이지" disabled={page === 1} onClick={() => onPage(page - 1)}>‹</button><label><input aria-label="기록 페이지 번호" type="number" min={1} max={pages} value={page} onChange={event => onPage(Math.max(1, Math.min(pages, Number(event.target.value) || 1)))} /> / {pages}</label><button aria-label="다음 기록 페이지" disabled={page === pages} onClick={() => onPage(page + 1)}>›</button><button aria-label="마지막 기록 페이지" disabled={page === pages} onClick={() => onPage(pages)}>»</button></nav></div>;
}

function RecommendationForm({ onSubmit }: { onSubmit: (alias: string, amount: number, method: PaymentMethod) => Promise<string> }) {
  const [alias, setAlias] = useState('예시 학생 F');
  const [amount, setAmount] = useState('500000');
  const [method, setMethod] = useState<PaymentMethod>('tuition');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  return <form className={styles.recommendation} onSubmit={async event => { event.preventDefault(); if(pending) return; const value = Number(amount); if (!alias.trim() || !Number.isSafeInteger(value) || value <= 0) { setError('합성 이름과 유효한 추천 금액을 입력해 주세요.'); return; } setPending(true); try { setError(await onSubmit(alias.trim(), value, method)); } finally { setPending(false); } }}><details className={styles.helpDisclosure}><summary>추천 등록 안내</summary><p>합성자료를 사용하는 데모입니다. 추천 부서가 대상자를 등록하는 흐름을 가정합니다.</p></details><label>표시 이름 (합성자료)<input aria-label="합성 학생 이름" required maxLength={40} value={alias} onChange={event => setAlias(event.target.value)} /></label><label>예시 추천액 (원)<input aria-label="예시 추천액" type="number" required min={1} step={1} value={amount} onChange={event => setAmount(event.target.value)} /></label><label>예상 지급 방식<select aria-label="예상 지급 방식" value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}>{Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><small>필수서류: 추천 명단 · 수상 증빙 · 지급요청서 (인터뷰 전 가정)</small>{error && <p role="alert" className={styles.errorText}>{error}</p>}<button className={base.primary} type="submit" disabled={pending}>{pending ? '저장 중…' : '합성 추천 건 등록'}<Glyph name="arrow" size={17} /></button></form>;
}

function Assumptions() {
  const rows = [
    ['01', '첫 검증 범위', '공모전 입상에 따른 학과 추천형 장학금 1종', '실제 적용 가능한 장학 유형, 추천 대상과 업무량', '학생지원·장학 담당'],
    ['02', '접수와 필수서류', '학과 추천 명단 + 수상 증빙 + 지급요청서', '실제 필수서류, 명단 형식, 학생의 추가 제출 범위', '학과·사업부서'],
    ['03', '검토와 결재', '장학 담당자가 사전검토한 뒤 결재권자에게 인계', '검토 순서, 승인권자, 반려·정정·예외 처리 경로', '장학 담당·결재 담당'],
    ['04', '지급 인계', '선감면·계좌지급·대출상환 중 해당 방식으로 명세 대조', '실제 집행 부서, 재원, 지급 요청·결과 서식', '실제 지급 담당 부서'],
    ['05', '학교 시스템 연계', '기존 학사·장학·전자결재·회계 시스템을 기준점으로 참조', '허용 API, 승인된 파일 연계, SSO, 테스트 환경', '정보시스템 운영 담당'],
    ['06', 'AI 처리 환경', '교내 자체 호스팅 AI를 목표로 분류·추출·검토를 보조', '설치 가능 환경, 자료 처리 범위, 보존·반출 조건', '개인정보·정보보안 담당'],
  ];
  return <div className={styles.assumptions}><div className={styles.assumptionHero}><span><Glyph name="file" size={30} /></span><div><h2>확정된 운영 절차가 아니라,<br />인터뷰에서 함께 검토할 초안이에요.</h2><p>제공한 설계 텍스트를 화면으로 옮겼어요. 실제 대학의 규정·담당 부서·시스템 연계는 아직 확정하지 않았어요.</p></div><strong>확인 대기 6개 영역</strong></div><div className={styles.assumptionGrid}>{rows.map(([number, title, assumption, question, owner]) => <article key={number}><div><span>H{number}</span><small>인터뷰 확인 대기</small></div><h3>{title}</h3><label>현재 가정</label><p>{assumption}</p><label>확인할 내용</label><p>{question}</p><footer><Glyph name="message" size={14} />{owner}</footer></article>)}</div><section className={styles.interviewChecklist}><h2>먼저 확보하면 좋은 자료 3가지</h2><div>{['개인정보를 제거한 지급요청 서식', '추천부터 지급 결과까지의 업무 순서', '결재·지급 결과 서식'].map((item, index) => <p key={item}><span>{index + 1}</span>{item}</p>)}</div><p>아직 인터뷰 요청이나 외부 연락을 보내지 않았어요. 확인 결과에 따라 이 화면의 가정을 조정합니다.</p></section><div className={styles.capabilities}><div><h3>지금 확인할 수 있는 것</h3><p>역할별 화면 · 합성 업무 상태 전환 · 문서 원문과 연결 · 로컬 처리 이력 · 중복 모의 지급요청 방지</p></div><div><h3>실제 운영 전에 필요한 것</h3><p>학교가 승인한 규칙 · 서버 인증과 인가 · 실제 연계 API · 내부 AI/OCR · 운영용 감사로그와 보관 정책</p></div></div></div>;
}
