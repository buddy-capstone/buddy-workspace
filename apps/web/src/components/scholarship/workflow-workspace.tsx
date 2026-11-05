"use client";

import { useEffect, useRef, useState } from 'react';
import { ROLES, STAGE_LABELS, RULE_VERSION, PAYMENT_METHOD_LABELS, createWorkflowCases, getRoleCases, getExceptions, getMissingDocuments, getNextActions, applyAction, type Role, type WorkflowCase, type WorkflowAction, type PaymentMethod } from '@/lib/scholarship-workflow';
import { loadDocuments, saveDocuments, prepareUpload, MAX_TOTAL_BYTES, type DocumentRecord, type Category } from '@/lib/scholarship-documents';
import { initialWorkflowEvidence, loadLocalWorkflow, persistLocalWorkflow, projectEvidence } from '@/lib/workflow-local';
import { ScholarshipWorkspace } from './workspace';
import { WorkflowCaseDetail } from './workflow-case-detail';
import { WorkflowAssistant } from './workflow-assistant';
import { DocumentPreview, downloadDocument } from './document-detail';
import { Glyph, Modal, type GlyphName } from './ui';
import base from './workspace.module.css';
import styles from './workflow-workspace.module.css';

type Page = 'overview' | 'cases' | 'documents' | 'payments' | 'history' | 'assumptions';
type Filter = 'all' | 'attention' | 'intake' | 'review' | 'approval' | 'payment' | 'result';
const roleTitles: Record<Role, string> = { scholarship: '장학행정 업무함', student: '내 장학 현황', department: '학과 추천 업무함', approver: '장학 결재함', payment: '지급 인계 업무함', auditor: '업무 이력 살펴보기' };
const roleDescriptions: Record<Role, string> = {
  scholarship: '추천부터 결과 확인까지, 확인이 필요한 업무부터 차근차근.',
  student: '추천받은 장학금과 내가 제출할 증빙을 확인하세요.',
  department: '추천한 학생의 서류와 담당 부서로 넘어간 진행 상황을 확인하세요.',
  approver: '담당자의 검토 근거를 확인하고 다음 단계로 전달하세요.',
  payment: '승인된 금액과 명세를 대조하고, 모의 처리 결과를 확인하세요.',
  auditor: '업무별 처리 근거와 제안 규칙 버전, 변경 기록을 확인하세요.',
};
const navItems: { id: Page; label: string; icon: GlyphName; roles?: Role[] }[] = [
  { id: 'overview', label: '업무함', icon: 'grid' },
  { id: 'cases', label: '접수·검토', icon: 'list' },
  { id: 'documents', label: '문서 관리', icon: 'folder', roles: ['scholarship'] },
  { id: 'payments', label: '지급 연계', icon: 'restore', roles: ['scholarship', 'payment', 'approver', 'auditor'] },
  { id: 'history', label: '처리 이력', icon: 'clock', roles: ['scholarship', 'department', 'approver', 'payment', 'auditor'] },
];
const phases: { filter: Filter; label: string; owner: string; icon: GlyphName }[] = [
  { filter: 'intake', label: '추천·접수', owner: '학과 · 학생', icon: 'file' },
  { filter: 'review', label: '사전검토', owner: '장학 담당자', icon: 'search' },
  { filter: 'approval', label: '결재', owner: '결재권자', icon: 'check' },
  { filter: 'payment', label: '지급 인계', owner: '지급 담당자', icon: 'restore' },
  { filter: 'result', label: '결과 확인', owner: '기존 시스템', icon: 'shield' },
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
function nextOwner(record: WorkflowCase) {
  if (record.stage === 'supplement') return '학생 · 추천 부서';
  if (['received', 'reviewing', 'held', 'rejected'].includes(record.stage)) return '장학 담당자';
  if (record.stage === 'approval_requested') return '결재권자';
  if (['approved', 'payment_requested'].includes(record.stage)) return '지급 담당자';
  if (record.stage === 'result_received') return '장학 담당자';
  return record.stage === 'closed' ? '처리 종료' : '담당자 확인';
}
function visibleIssues(record: WorkflowCase, role: Role) {
  if (role === 'student') return getMissingDocuments(record).filter(name => name === '수상 증빙').map(detail => ({ code: 'missing_docs', label: '내 증빙 보완', detail }));
  if (role === 'department') return getMissingDocuments(record).map(detail => ({ code: 'missing_docs', label: '서류 보완', detail }));
  if (role === 'payment') return getExceptions(record).filter(issue => ['amount', 'result'].includes(issue.code));
  return getExceptions(record);
}

export function WorkflowWorkspace() {
  const [cases, setCases] = useState<WorkflowCase[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [role, setRole] = useState<Role>('scholarship');
  const [page, setPage] = useState<Page>('overview');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [mobileAi, setMobileAi] = useState(false);
  const [newRecommendation, setNewRecommendation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const mutation = useRef(false);

  useEffect(() => {
    let live = true;
    async function initialize() {
      try {
        const savedCases = loadLocalWorkflow();
        const storedDocs = await loadDocuments();
        const evidence = initialWorkflowEvidence(storedDocs);
        if (evidence.length) await saveDocuments(evidence);
        if (live) { setCases(savedCases); setDocuments([...storedDocs, ...evidence]); setReady(true); }
      } catch { if (live) setLoadError('로컬 업무 상태를 읽지 못했어요. 사이트 저장소 설정을 확인한 뒤 다시 불러와 주세요.'); }
    }
    void initialize();
    return () => { live = false; };
  }, []);
  useEffect(() => { if (!toast) return; const id = window.setTimeout(() => setToast(''), 5500); return () => clearTimeout(id); }, [toast]);

  const effectiveCases = cases.map(record => projectEvidence(record, documents));
  const scoped = getRoleCases(effectiveCases, role);
  const current = scoped.find(record => record.id === selectedId) ?? scoped[0] ?? null;
  const detail = scoped.find(record => record.id === detailId);
  const source = documents.find(document => document.id === sourceId && !document.deletedAt
    && scoped.some(record => record.id === document.applicant) && (role !== 'student' || document.category === '수상 증빙'));
  const attention = scoped.filter(record => visibleIssues(record, role).length);
  const filtered = scoped.filter(record => (filter === 'attention' ? visibleIssues(record, role).length > 0 : inPhase(record, filter))
    && `${record.id} ${record.studentAlias} ${record.department}`.toLowerCase().includes(query.trim().toLowerCase()));
  const paymentCases = scoped.filter(record => record.approvedAmount !== null && ['approved', 'payment_requested', 'result_received', 'closed', 'recovery'].includes(record.stage));
  const activeNav = navItems.filter(item => !item.roles || item.roles.includes(role));

  function navigate(next: Page) { setPage(next); setFilter('all'); setQuery(''); setMobileNav(false); }
  function changeRole(next: Role) { setRole(next); setPage('overview'); setFilter('all'); setQuery(''); setSelectedId(null); setDetailId(null); setSourceId(null); setMobileNav(false); setMobileAi(false); }
  function showCase(id: string) { setSelectedId(id); setDetailId(id); setMobileAi(false); }
  function phaseFilter(next: Filter) { setFilter(next); setPage('cases'); }

  async function execute(record: WorkflowCase, action: WorkflowAction) {
    if (mutation.current) return { ok: false, error: '앞선 작업을 저장하고 있어요.' };
    const allowed = getRoleCases(effectiveCases, role).find(item => item.id === record.id);
    if (!allowed) return { ok: false, error: '현재 역할 미리보기에서 처리할 수 없는 건이에요.' };
    mutation.current = true; setBusy(true);
    try {
      const result = applyAction(allowed, action, role);
      if (!result.ok) return { ok: false, error: result.error };
      const next = cases.map(item => item.id === result.record.id ? result.record : item);
      persistLocalWorkflow(next); setCases(next);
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
      try { const next = cases.map(item => item.id === record.id ? result.record : item); persistLocalWorkflow(next); setCases(next); }
      catch { return { ok: false, error: '원본은 보관했지만 업무 이력 저장에 실패했어요. 문서함에서 연결 상태를 확인해 주세요.' }; }
      setToast('원본을 보관하고 이 업무의 증빙으로 연결했어요.'); return { ok: true };
    } catch (error) { return { ok: false, error: error instanceof Error ? error.message : '파일을 저장하지 못했어요.' }; }
    finally { mutation.current = false; setBusy(false); }
  }

  function addRecommendation(alias: string, amount: number, method: PaymentMethod) {
    if (role !== 'department') return '추천 부서 미리보기에서 등록해 주세요.';
    const number = Math.max(0, ...cases.map(record => Number(record.id.replace('SCH-', '')) || 0)) + 1;
    const id = `SCH-${String(number).padStart(3, '0')}`;
    const at = new Date().toISOString();
    const template = createWorkflowCases()[0];
    const record: WorkflowCase = { ...template, id, studentAlias: alias, studentKey: `DEMO-STUDENT-${String(number).padStart(3, '0')}`, amount, paymentAmount: amount,
      paymentMethod: method, submittedDocs: [], history: [{ id: `${id}-history-1`, action: 'seed', label: '모의 추천 등록', role, reason: '추천 부서 화면에서 등록한 합성 추천 건', from: 'received', to: 'received', at, ruleVersion: RULE_VERSION }] };
    try { const next = [...cases, record]; persistLocalWorkflow(next); setCases(next); setNewRecommendation(false); setDetailId(id); setSelectedId(id); setToast('합성 추천 건을 등록했어요. 필수 증빙을 연결해 주세요.'); return ''; }
    catch { return '추천 건을 저장하지 못했어요. 다시 시도해 주세요.'; }
  }

  const navigation = (surface: 'desktop' | 'mobile') => <>
    <div className={styles.brand}><span>b.</span><div><strong>BUDDY</strong><small>장학행정 워크스페이스</small></div></div>
    <div className={styles.roleControl}><label htmlFor={`workflow-role-${surface}`}>역할 미리보기</label><select id={`workflow-role-${surface}`} value={role} onChange={event => changeRole(event.target.value as Role)}>{ROLES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select><p>{role === 'student' ? '예시 학생 A · 본인 화면' : role === 'department' ? '컴퓨터공학과 · 예시 부서' : '합성자료로 업무 흐름 살펴보기'}</p></div>
    <p className={styles.navCaption}>워크스페이스</p><nav aria-label="업무 메뉴">{activeNav.map(item => <button key={item.id} className={styles.navItem} aria-current={page === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}><Glyph name={item.icon} size={19} /><span>{item.id === 'cases' && role === 'student' ? '내 추천 건' : item.id === 'cases' && role === 'approver' ? '결재 요청' : item.id === 'cases' && role === 'department' ? '추천 건 관리' : item.label}</span>{item.id === 'cases' && <small>{scoped.length}</small>}</button>)}</nav>
    <div className={styles.sideDivider} /><p className={styles.navCaption}>현재 검증할 업무</p><div className={styles.projectCard}><span>학과 추천형 · 가설 01</span><strong>공모전 입상 장학금</strong><p>2026학년도 2학기<br />추천부터 결과 확인까지</p><small><span />인터뷰 확인 대기</small></div>
    <div className={styles.sideBottom}><button className={styles.navItem} aria-current={page === 'assumptions' ? 'page' : undefined} onClick={() => navigate('assumptions')}><Glyph name="settings" size={19} /><span>운영 가정·인터뷰</span></button><div className={styles.localNote}><Glyph name="shield" size={16} /><p>합성자료 · 이 브라우저에 보관<br /><span>역할 전환은 실제 로그인이 아니에요.</span></p></div></div>
  </>;
  const assistant = <WorkflowAssistant key={`${role}:${current?.id ?? 'empty'}`} record={current} role={role} onOpenCase={() => current && showCase(current.id)} onOpenAssumptions={() => { navigate('assumptions'); setMobileAi(false); }} />;
  const title = page === 'overview' ? roleTitles[role] : page === 'cases' ? (role === 'student' ? '내 추천 건' : role === 'department' ? '추천 건 관리' : role === 'approver' ? '결재 요청' : '접수·검토') : page === 'payments' ? '지급 인계와 결과 확인' : page === 'history' ? '처리 근거와 이력' : '운영 가정·인터뷰';

  return <div className={`${base.app} ${styles.app}`}>
    <a className={base.skipLink} href="#workflow-main">본문으로 이동</a>
    <aside className={styles.sidebar}>{navigation('desktop')}</aside>
    <div className={styles.shell}>
      <header className={styles.topbar}><button className={`${base.iconButton} ${styles.mobileOnly}`} aria-label="업무 메뉴 열기" onClick={() => setMobileNav(true)}><Glyph name="menu" /></button><div className={styles.breadcrumb}><span>BUDDY</span><Glyph name="chevron" size={13} /><strong>{page === 'documents' ? '문서 관리' : title}</strong></div><div className={styles.topRight}><span className={styles.term}>2026학년도 2학기</span><span className={styles.mockBadge}>모의 연계</span><button className={`${base.iconButton} ${styles.aiToggle}`} aria-label="업무 AI 열기" onClick={() => setMobileAi(true)}><Glyph name="spark" /></button></div></header>
      <div className={styles.notice}><span><Glyph name="file" size={15} /><strong>인터뷰 전 업무 가설</strong><span className={styles.noticeDetail}>실제 부서·필수서류·결재 절차는 확인 후 조정해요.</span></span><button onClick={() => navigate('assumptions')}>확인할 내용<Glyph name="arrow" size={14} /></button></div>
      <div className={`${styles.workspaceBody} ${page === 'documents' || page === 'assumptions' ? styles.fullWidth : ''}`}>
        <main id="workflow-main" className={styles.main}>
          {loadError && <div className={base.error} role="alert"><Glyph name="warning" /><span>{loadError}</span><button className={base.secondary} onClick={() => window.location.reload()}>다시 불러오기</button></div>}
          {page === 'documents' ? ready && <ScholarshipWorkspace embedded onDocumentsChange={setDocuments} /> : <>
            <div className={styles.pageHeading}><div><p className={styles.kicker}>{role === 'student' ? 'MY SCHOLARSHIP' : 'SCHOLARSHIP OPERATIONS'}</p><h1>{title}</h1><p>{page === 'overview' ? roleDescriptions[role] : page === 'assumptions' ? '예상하는 운영 구조와, 인터뷰에서 꼭 확인할 내용을 나눠 두었어요.' : '예시 업무를 열어 원문과 처리 근거를 확인하세요.'}</p></div>{role === 'department' && ['overview', 'cases'].includes(page) ? <button className={base.primary} disabled={!ready} onClick={() => setNewRecommendation(true)}><Glyph name="plus" size={18} />모의 추천 등록</button> : page === 'overview' && <span className={styles.stagePill}>학과 추천형 장학금 1종</span>}</div>
            {!ready && !loadError ? <div className={base.loading} role="status"><div /><div />모의 업무를 불러오고 있어요…</div> : <>
            {page === 'overview' && <>
              <section className={styles.metrics} aria-label="업무 현황">{[
                { label: role === 'student' ? '내 추천 건' : '접수·추천 건', count: scoped.length, filter: 'all', icon: 'folder', tone: 'blue', hint: '현재 업무 전체 보기' },
                { label: role === 'student' ? '증빙 보완 필요' : '담당자 확인 필요', count: attention.length, filter: 'attention', icon: 'warning', tone: 'amber', hint: '근거와 함께 확인해요' },
                { label: '승인 요청', count: scoped.filter(record => record.stage === 'approval_requested').length, filter: 'approval', icon: 'check', tone: 'purple', hint: '사람의 결정이 필요해요' },
                { label: '지급 인계', count: scoped.filter(record => ['approved', 'payment_requested'].includes(record.stage)).length, filter: 'payment', icon: 'restore', tone: 'green', hint: '명세와 결과를 대조해요' },
              ].map(metric => <button key={metric.filter} className={styles.metric} onClick={() => phaseFilter(metric.filter as Filter)}><span>{metric.label}<i data-tone={metric.tone}><Glyph name={metric.icon as GlyphName} size={18} /></i></span><strong>{metric.count}<small>건</small></strong><p>{metric.hint}<Glyph name="chevron" size={12} /></p></button>)}</section>
              <section className={styles.flowPanel} aria-label="예상 업무 흐름"><div className={styles.sectionHeading}><h2>하나의 업무로 이어지는 장학행정</h2><span>예상 인계 흐름</span></div><div className={styles.flow}>{phases.map((phase, index) => <button key={phase.filter} onClick={() => phaseFilter(phase.filter)}><span className={styles.flowIcon}><Glyph name={phase.icon} size={20} /></span><strong>{phase.label}<small>{scoped.filter(record => inPhase(record, phase.filter)).length}</small></strong><p>{phase.owner}</p>{index < phases.length - 1 && <span className={styles.flowArrow}><Glyph name="chevron" size={15} /></span>}</button>)}</div><div className={styles.flowFoot}><Glyph name="shield" size={14} />선발·승인은 사람이, 실제 집행은 기존 학교 시스템에서 진행하는 구조를 가정했어요.</div></section>
              <div className={styles.priorityTitle}><h2>{role === 'student' ? '지금 내가 확인할 내용' : '우선 확인할 업무'}</h2><span>담당자 판단을 돕는 확인 항목</span></div>
              <section className={styles.priorityGrid}>{attention.slice(0, 3).map(record => { const issue = visibleIssues(record, role)[0]; return <button key={record.id} onClick={() => showCase(record.id)}><span className={styles.issueIcon} data-code={issue.code}><Glyph name={issue.code === 'missing_docs' ? 'file' : issue.code === 'amount' ? 'restore' : 'warning'} size={20} /></span><div><strong>{issue.label}<small>1건</small></strong><p>{record.id} · {record.studentAlias}</p></div><Glyph name="chevron" size={14} /></button>; })}{!attention.length && <div className={styles.noIssues}><Glyph name="check" />표시된 확인 항목이 없어요. 검토 범위 밖의 내용은 담당자가 따로 확인해 주세요.</div>}</section>
            </>}
            {['overview', 'cases'].includes(page) && <section className={styles.casePanel} aria-label="추천·검토 업무 목록"><div className={styles.sectionHeading}><h2>{page === 'overview' ? '추천·검토 건' : '업무 목록'}<span>{filtered.length}</span></h2><label className={styles.search}><Glyph name="search" size={16} /><input aria-label="업무 검색" type="search" placeholder="업무번호, 학생, 부서 검색" value={query} onChange={event => setQuery(event.target.value)} /></label></div><div className={styles.caseTabs}>{([{ id: 'all', label: '전체' }, { id: 'attention', label: '확인 필요' }, { id: 'approval', label: '승인 요청' }, { id: 'payment', label: '지급 인계' }] as { id: Filter; label: string }[]).map(tab => <button key={tab.id} aria-pressed={filter === tab.id} onClick={() => setFilter(tab.id)}>{tab.label}{tab.id === 'attention' && <small>{attention.length}</small>}</button>)}{['intake', 'review', 'result'].includes(filter) && <button aria-pressed="true" onClick={() => setFilter('all')}>{phases.find(phase => phase.filter === filter)?.label}<Glyph name="close" size={12} /></button>}</div><div className={styles.tableHeading}><span>업무 / 대상자</span><span>진행 상태</span><span>{role === 'student' ? '안내 사항' : '확인할 항목'}</span><span>다음 담당</span></div>
              {filtered.map(record => { const issues = visibleIssues(record, role); return <button key={record.id} className={styles.caseRow} data-selected={current?.id === record.id} onClick={() => showCase(record.id)}><div className={styles.caseName}><span className={styles.caseIcon}><Glyph name="file" size={21} /></span><div><strong>{record.id}<span>{record.studentAlias}</span></strong><small>{record.department} · 공모전 입상</small></div></div><span className={styles.status} data-stage={record.stage}>{STAGE_LABELS[record.stage]}</span><div className={styles.rowIssue}>{issues.length ? <><strong data-alert="true">{issues[0].label}{issues.length > 1 && ` +${issues.length - 1}`}</strong><small>{role === 'student' ? '내 증빙을 확인해 주세요' : '원문과 대조가 필요해요'}</small></> : <><strong>기본 확인 항목 충족</strong><small>최종 판단은 담당자가 진행해요</small></>}</div><span className={styles.owner}>{nextOwner(record)}<Glyph name="chevron" size={15} /></span></button>; })}
              {!filtered.length && <div className={styles.empty}><Glyph name="search" size={30} /><h3>조건에 맞는 업무가 없어요</h3><p>검색어나 진행 단계 필터를 바꿔 보세요.</p><button className={base.secondary} onClick={() => { setQuery(''); setFilter('all'); }}>전체 보기</button></div>}
              <footer className={styles.listFooter}><span>{filtered.length}건 · 합성 추천 자료</span><span>{RULE_VERSION} · 제안 규칙</span></footer>
            </section>}
            {page === 'payments' && <><div className={styles.integrationBanner}><span><Glyph name="restore" size={24} /></span><div><h2>학교 시스템과의 연결을 미리 살펴봐요</h2><p>지급 지시를 실제로 보내지 않아요. 요청번호를 기준으로 모의 응답과 중복 처리를 확인해요.</p></div><strong>실제 API 미연결</strong></div><div className={styles.adapterGrid}>{['학적·장학 이력', '전자결재', '회계·지급 결과'].map((item, index) => <div key={item}><span>연계 영역 0{index + 1}</span><h3>{item}</h3><p>{index === 0 ? '합성 조회값 대조' : index === 1 ? '역할별 모의 승인 기록' : '동일 요청번호로 모의 결과 확인'}</p><small>연계 방식 · 담당 부서 확인 필요</small></div>)}</div><section className={styles.casePanel}><div className={styles.sectionHeading}><h2>지급 인계 명세<span>{paymentCases.length}</span></h2><span>승인 상태를 가진 예시만 표시</span></div>{paymentCases.map(record => <button key={record.id} className={styles.paymentRow} onClick={() => showCase(record.id)}><div><strong>{record.requestId ?? '요청번호 발급 전'}</strong><p>{record.id} · {record.studentAlias}</p><small>{record.fund}</small></div><div><span>모의 승인액</span><strong>{won(record.approvedAmount ?? 0)}</strong></div><div data-mismatch={record.approvedAmount !== record.paymentAmount}><span>지급 명세</span><strong>{won(record.paymentAmount)}</strong></div><div><span>{PAYMENT_METHOD_LABELS[record.paymentMethod]}</span><strong className={styles.status} data-stage={record.stage}>{record.externalResult ? `모의 결과 · ${record.externalResult.status === 'success' ? '성공' : record.externalResult.status === 'failed' ? '실패' : '보류'}` : STAGE_LABELS[record.stage]}</strong></div><Glyph name="chevron" size={16} /></button>)}{!paymentCases.length && <div className={styles.empty}><Glyph name="shield" size={30} /><h3>승인된 지급 인계 건이 없어요</h3><p>담당자 검토와 결재를 거친 뒤 인계할 수 있어요.</p></div>}</section></>}
            {page === 'history' && <section className={styles.casePanel}><div className={styles.sectionHeading}><h2>모의 처리 이력</h2><span>로컬 작업 기록 · 실제 감사로그 아님</span></div><div className={styles.historyList}>{scoped.flatMap(record => record.history.map(entry => ({ ...entry, caseId: record.id, student: record.studentAlias }))).sort((a, b) => b.at.localeCompare(a.at)).map(entry => <button key={`${entry.caseId}-${entry.id}`} onClick={() => showCase(entry.caseId)}><span className={styles.historyDot} /><div><strong>{entry.label}<small>{entry.caseId} · {entry.student}</small></strong><p>{entry.reason}</p><span>{ROLES.find(item => item.id === entry.role)?.label} · {entry.ruleVersion}</span></div><time>{new Date(entry.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</time></button>)}</div></section>}
            {page === 'assumptions' && <Assumptions />}
            </>}
            <footer className={styles.footer}>합성자료 기반 업무 시연 · 대학의 확정 절차, 실제 승인·지급 또는 운영 권한을 의미하지 않아요.</footer>
          </>}
        </main>
        {page !== 'documents' && page !== 'assumptions' && <aside className={styles.assistant} aria-label="업무 검토 도우미">{assistant}</aside>}
      </div>
    </div>
    {mobileNav && <Modal title="업무 메뉴" onClose={() => setMobileNav(false)}><div className={styles.mobileNavigation}>{navigation('mobile')}</div></Modal>}
    {mobileAi && <Modal title="BUDDY AI 업무 도우미" onClose={() => setMobileAi(false)}><div className={styles.mobileAssistant}>{assistant}</div></Modal>}
    {detail && !source && <Modal title="업무 상세 · 합성자료" wide onClose={() => { if (!busy) setDetailId(null); }}><WorkflowCaseDetail key={`${role}:${detail.id}`} record={detail} role={role} documents={documents.filter(document => !document.deletedAt && document.applicant === detail.id && (role !== 'student' || document.category === '수상 증빙'))} busy={busy} onAction={action => execute(detail, action)} onUpload={(file, category) => uploadEvidence(detail, file, category)} onOpenDocument={setSourceId} /></Modal>}
    {source && <Modal title="근거 원문" wide onClose={() => setSourceId(null)}><div className={styles.sourceHeader}><div><h3>{source.name}</h3><p>{source.applicant} · {source.demo ? '합성 예시 원문' : '업로드한 원본'} · 지급 판단 근거로 확정되지 않음</p></div><button className={base.secondary} onClick={() => downloadDocument(source)}><Glyph name="download" size={17} />원본 내려받기</button></div><div className={styles.sourceBody}><DocumentPreview document={source} /></div></Modal>}
    {newRecommendation && <Modal title="모의 추천 등록" onClose={() => setNewRecommendation(false)}><RecommendationForm onSubmit={addRecommendation} /></Modal>}
    {toast && <div className={base.toast} role="status"><Glyph name="check" size={18} /><span>{toast}</span><button aria-label="알림 닫기" onClick={() => setToast('')}><Glyph name="close" size={16} /></button></div>}
  </div>;
}

function RecommendationForm({ onSubmit }: { onSubmit: (alias: string, amount: number, method: PaymentMethod) => string }) {
  const [alias, setAlias] = useState('예시 학생 F');
  const [amount, setAmount] = useState('500000');
  const [method, setMethod] = useState<PaymentMethod>('tuition');
  const [error, setError] = useState('');
  return <form className={styles.recommendation} onSubmit={event => { event.preventDefault(); const value = Number(amount); if (!alias.trim() || !Number.isSafeInteger(value) || value <= 0) { setError('합성 이름과 유효한 추천 금액을 입력해 주세요.'); return; } setError(onSubmit(alias.trim(), value, method)); }}><p>추천 부서가 먼저 대상자를 등록하는 흐름을 가정했어요. 실제 개인정보 없이 합성 자료로 입력해 주세요.</p><label>표시 이름 (합성자료)<input aria-label="합성 학생 이름" required maxLength={40} value={alias} onChange={event => setAlias(event.target.value)} /></label><label>예시 추천액 (원)<input aria-label="예시 추천액" type="number" required min={1} step={1} value={amount} onChange={event => setAmount(event.target.value)} /></label><label>예상 지급 방식<select aria-label="예상 지급 방식" value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}>{Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><small>필수서류: 추천 명단 · 수상 증빙 · 지급요청서 (인터뷰 전 가정)</small>{error && <p role="alert" className={styles.errorText}>{error}</p>}<button className={base.primary} type="submit">합성 추천 건 등록<Glyph name="arrow" size={17} /></button></form>;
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
