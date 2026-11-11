/**
 * Interview-unverified workflow hypothesis using synthetic records only.
 * These local UI guards are NOT authentication, authorization, a university
 * rule engine, an approval system, or a payment integration.
 */
export const RULE_VERSION = 'DEMO-RULE-v1';
export const WORKFLOW_NOTICE = '인터뷰 전 업무 가설 · 합성자료 · 로컬 역할 미리보기';

export type Role = 'scholarship' | 'student' | 'department' | 'approver' | 'payment' | 'auditor';
export const ROLES: { id: Role; label: string; description: string }[] = [
  { id: 'scholarship', label: '장학 담당자', description: '접수·서류·예외 검토와 부서 인계' },
  { id: 'student', label: '학생', description: '본인 추천 확인·증빙 보완·결과 확인' },
  { id: 'department', label: '추천 부서', description: '소속 학과 추천과 제출 자료 확인' },
  { id: 'approver', label: '결재권자', description: '검토 근거 확인 후 모의 승인·반려' },
  { id: 'payment', label: '지급 담당자', description: '승인 명세 대조와 모의 결과 확인' },
  { id: 'auditor', label: '감사 담당자', description: '제안 규칙과 모의 변경 이력 조회' },
];

export type Stage = 'received' | 'supplement' | 'reviewing' | 'approval_requested' | 'approved'
  | 'payment_requested' | 'result_received' | 'closed' | 'rejected' | 'held' | 'cancelled' | 'recovery';
export const STAGES: { id: Stage; label: string }[] = [
  { id: 'received', label: '추천 접수' }, { id: 'supplement', label: '서류 보완' },
  { id: 'reviewing', label: '담당자 검토' }, { id: 'approval_requested', label: '승인 요청' },
  { id: 'approved', label: '승인 완료' }, { id: 'payment_requested', label: '지급 요청' },
  { id: 'result_received', label: '결과 확인' }, { id: 'closed', label: '종료' },
];
export const STAGE_LABELS: Record<Stage, string> = {
  received: '추천 접수', supplement: '서류 보완', reviewing: '담당자 검토',
  approval_requested: '승인 요청', approved: '승인 완료', payment_requested: '지급 요청',
  result_received: '결과 확인', closed: '종료', rejected: '반려', held: '보류',
  cancelled: '취소', recovery: '환수 검토',
};
export type PaymentMethod = 'tuition' | 'account' | 'loan';
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  tuition: '등록금 선감면', account: '본인 계좌 지급', loan: '학자금대출 상환',
};
export type ResultStatus = 'success' | 'failed' | 'held';
export interface WorkflowNote { id: string; role: Role; text: string; at: string }
export interface WorkflowHistory {
  id: string; action: string; label: string; role: Role; reason: string;
  from: Stage; to: Stage; at: string; ruleVersion: string;
}
export interface WorkflowCase {
  id: string;
  studentAlias: string;
  studentKey: string;
  department: string;
  scholarshipName: string;
  scholarshipId?: string;
  scholarshipRound?: string;
  amount: number;
  approvedAmount: number | null;
  paymentAmount: number;
  fund: string;
  paymentMethod: PaymentMethod;
  stage: Stage;
  requiredDocs: string[];
  submittedDocs: string[];
  checks: {
    enrollmentMismatch: boolean;
    duplicateBenefit: boolean;
    amountMismatch: boolean;
    sourceTimestamp: string | null;
  };
  paymentChecklist: { fund: boolean; method: boolean; recipient: boolean };
  notes: WorkflowNote[];
  history: WorkflowHistory[];
  requestId: string | null;
  externalResult: { requestId: string; status: ResultStatus; reference: string; receivedAt: string } | null;
  heldFrom?: Stage;
}

export type ActionType = 'start_review' | 'request_supplement' | 'submit_documents'
  | 'confirm_enrollment' | 'confirm_duplicate' | 'confirm_source' | 'request_approval'
  | 'approve' | 'reject' | 'verify_payment' | 'correct_payment' | 'request_payment'
  | 'receive_result' | 'close' | 'hold' | 'resume' | 'cancel' | 'request_recovery' | 'add_note';
export interface WorkflowAction {
  type: ActionType;
  reason: string;
  at?: string;
  documents?: string[];
  resultStatus?: ResultStatus;
}
export interface ActionDefinition { type: ActionType; label: string; roles: Role[]; stages: Stage[] }
const activeStages: Stage[] = ['received', 'supplement', 'reviewing', 'approval_requested', 'approved'];
export const ACTIONS: ActionDefinition[] = [
  { type: 'start_review', label: '검토 시작', roles: ['scholarship'], stages: ['received', 'supplement', 'rejected'] },
  { type: 'request_supplement', label: '보완 요청 기록', roles: ['scholarship'], stages: ['received', 'reviewing'] },
  { type: 'submit_documents', label: '증빙 연결·보완', roles: ['student', 'department', 'scholarship'], stages: ['received', 'supplement', 'reviewing'] },
  { type: 'confirm_enrollment', label: '학적 대조 기록', roles: ['scholarship'], stages: ['received', 'reviewing'] },
  { type: 'confirm_duplicate', label: '중복수혜 검토 기록', roles: ['scholarship'], stages: ['received', 'reviewing'] },
  { type: 'confirm_source', label: '기준 시점 확인 기록', roles: ['scholarship'], stages: ['received', 'reviewing'] },
  { type: 'request_approval', label: '모의 승인 요청', roles: ['scholarship'], stages: ['reviewing'] },
  { type: 'approve', label: '모의 승인', roles: ['approver'], stages: ['approval_requested'] },
  { type: 'reject', label: '반려 기록', roles: ['approver'], stages: ['approval_requested'] },
  { type: 'verify_payment', label: '지급 명세 확인 기록', roles: ['payment'], stages: ['approved'] },
  { type: 'correct_payment', label: '모의 지급액 정정', roles: ['payment'], stages: ['approved'] },
  { type: 'request_payment', label: '모의 지급 요청', roles: ['payment'], stages: ['approved', 'payment_requested', 'result_received'] },
  { type: 'receive_result', label: '모의 결과 수신', roles: ['payment'], stages: ['payment_requested', 'result_received'] },
  { type: 'close', label: '결과 확인·종료', roles: ['scholarship'], stages: ['result_received'] },
  { type: 'hold', label: '보류 기록', roles: ['scholarship'], stages: activeStages },
  { type: 'resume', label: '보류 해제', roles: ['scholarship'], stages: ['held'] },
  { type: 'cancel', label: '추천 취소 기록', roles: ['department', 'scholarship'], stages: ['received', 'supplement', 'reviewing'] },
  { type: 'request_recovery', label: '환수 검토 기록', roles: ['scholarship'], stages: ['result_received', 'closed'] },
  { type: 'add_note', label: '검토 메모 기록', roles: ['scholarship', 'department', 'approver', 'payment'], stages: [...activeStages, 'payment_requested', 'result_received', 'closed', 'rejected', 'held', 'recovery'] },
];

export interface WorkflowException { code: string; label: string; detail: string }
export function getMissingDocuments(record: WorkflowCase): string[] {
  return record.requiredDocs.filter((name) => !record.submittedDocs.includes(name));
}

export function getExceptions(record: WorkflowCase): WorkflowException[] {
  const issues: WorkflowException[] = [];
  const missing = getMissingDocuments(record);
  if (missing.length) issues.push({ code: 'missing_docs', label: '서류 누락', detail: missing.join(', ') });
  if (record.checks.enrollmentMismatch) issues.push({ code: 'enrollment', label: '학적 불일치', detail: '합성 추천 명단과 모의 학적 조회값 대조 필요' });
  if (record.checks.duplicateBenefit) issues.push({ code: 'duplicate', label: '중복수혜 확인', detail: '합성 수혜 이력·등록금 잔액·유형별 예외 검토 필요' });
  if (!record.checks.sourceTimestamp) issues.push({ code: 'source', label: '기준 시점 미확인', detail: '모의 학사·장학 조회 자료의 기준 시점 확인 필요' });
  if (record.checks.amountMismatch || (record.approvedAmount !== null && record.approvedAmount !== record.paymentAmount)) {
    issues.push({ code: 'amount', label: '지급 명세 불일치', detail: '모의 승인 금액과 지급 명세 금액이 다름' });
  }
  if (record.externalResult && record.externalResult.status !== 'success') {
    issues.push({ code: 'result', label: record.externalResult.status === 'failed' ? '모의 결과 실패' : '모의 결과 보류', detail: '요청번호로 결과 확인 필요 · 자동 재요청 없음' });
  }
  return issues;
}

export function getReviewBlockers(record: WorkflowCase): string[] {
  return getExceptions(record).filter((issue) => ['missing_docs', 'enrollment', 'duplicate', 'source'].includes(issue.code)).map((issue) => issue.label);
}

export function getPaymentChecklist(record: WorkflowCase): { id: string; label: string; checked: boolean }[] {
  const recipientLabels: Record<PaymentMethod, string> = {
    tuition: '모의 등록금 잔액·감면 대상 대조',
    account: '모의 본인 계좌 등록 여부 대조 (계좌번호 미보관)',
    loan: '모의 대출 잔액·상환 대상 대조',
  };
  return [
    { id: 'approved', label: '모의 승인 완료·승인 금액 확인', checked: record.approvedAmount !== null && record.approvedAmount > 0 },
    { id: 'evidence', label: '필수 증빙·담당자 검토 항목 확인', checked: getReviewBlockers(record).length === 0 },
    { id: 'amount', label: '승인 금액과 지급 명세 일치', checked: record.approvedAmount !== null && record.approvedAmount === record.paymentAmount && !record.checks.amountMismatch },
    { id: 'fund', label: '모의 재원·예산 항목 대조', checked: record.paymentChecklist.fund && Boolean(record.fund) },
    { id: 'method', label: `${PAYMENT_METHOD_LABELS[record.paymentMethod]} 방식 확인`, checked: record.paymentChecklist.method },
    { id: 'recipient', label: recipientLabels[record.paymentMethod], checked: record.paymentChecklist.recipient },
  ];
}

export function getPaymentBlockers(record: WorkflowCase): string[] {
  return getPaymentChecklist(record).filter((item) => !item.checked).map((item) => item.label);
}

/** Synthetic role preview only. Production requires independent server checks. */
export function getRoleCases(cases: WorkflowCase[], role: Role, studentKey = 'DEMO-STUDENT-001', department = '컴퓨터공학과'): WorkflowCase[] {
  if (role === 'student') return cases.filter((record) => record.studentKey === studentKey);
  if (role === 'department') return cases.filter((record) => record.department === department);
  if (role === 'payment') return cases.filter((record) => record.approvedAmount !== null && ['approved', 'payment_requested', 'result_received', 'closed', 'recovery'].includes(record.stage));
  if (role === 'approver') return cases.filter((record) => ['approval_requested', 'approved', 'rejected', 'payment_requested', 'result_received', 'closed'].includes(record.stage));
  return cases;
}

/** Deliberately excludes internal notes, check flags, budget, history and peers. */
export function getStudentView(record: WorkflowCase) {
  return {
    id: record.id, studentAlias: record.studentAlias, department: record.department,
    scholarshipName: record.scholarshipName, amount: record.amount, stage: record.stage,
    requiredDocs: [...record.requiredDocs], submittedDocs: [...record.submittedDocs],
    missingDocs: getMissingDocuments(record), paymentMethod: record.paymentMethod,
    resultStatus: record.externalResult?.status ?? null,
  };
}

function guard(record: WorkflowCase, type: ActionType): string | undefined {
  if (type === 'start_review' && getMissingDocuments(record).length) return '필수 증빙을 먼저 연결해 주세요.';
  if (type === 'request_supplement' && !getMissingDocuments(record).length) return '누락된 필수서류가 없습니다.';
  if (type === 'submit_documents' && !getMissingDocuments(record).length) return '필수서류가 이미 모두 연결되어 있습니다.';
  if (type === 'confirm_enrollment' && !record.checks.enrollmentMismatch) return '학적 불일치 확인 기록이 이미 반영되었습니다.';
  if (type === 'confirm_duplicate' && !record.checks.duplicateBenefit) return '중복수혜 확인 기록이 이미 반영되었습니다.';
  if (type === 'confirm_source' && record.checks.sourceTimestamp) return '모의 자료 기준 시점이 이미 기록되었습니다.';
  if (['request_approval', 'approve'].includes(type) && getReviewBlockers(record).length) return `검토를 완료해 주세요: ${getReviewBlockers(record).join(', ')}`;
  if (['request_approval', 'approve'].includes(type) && (!Number.isSafeInteger(record.amount) || record.amount <= 0)) return '유효한 모의 추천 금액이 필요합니다.';
  if (type === 'verify_payment' && getReviewBlockers(record).length) return `지급 명세 확인 전 검토 근거를 확인해 주세요: ${getReviewBlockers(record).join(', ')}`;
  if (type === 'verify_payment' && (record.approvedAmount === null || record.approvedAmount !== record.paymentAmount || record.checks.amountMismatch)) return '모의 승인 금액과 지급 명세를 먼저 일치시켜 주세요.';
  if (type === 'correct_payment' && record.approvedAmount === null) return '모의 승인 금액이 없습니다.';
  if (type === 'correct_payment' && record.approvedAmount === record.paymentAmount && !record.checks.amountMismatch) return '정정할 금액 불일치가 없습니다.';
  if (type === 'request_payment' && !record.requestId && getPaymentBlockers(record).length) return `지급 명세를 확인해 주세요: ${getPaymentBlockers(record).join(', ')}`;
  if (type === 'receive_result' && !record.requestId) return '모의 지급요청번호가 없습니다.';
  if (type === 'close' && record.externalResult?.status !== 'success') return '성공한 모의 결과를 확인해야 종료할 수 있습니다.';
  if (type === 'request_recovery' && record.externalResult?.status !== 'success') return '성공 결과가 있는 건만 환수 검토를 기록할 수 있습니다.';
  if (type === 'resume' && !record.heldFrom) return '보류 이전 단계가 없습니다.';
  return undefined;
}

export function getNextActions(record: WorkflowCase, role: Role): (ActionDefinition & { enabled: boolean; disabledReason?: string })[] {
  return ACTIONS.filter((action) => action.roles.includes(role) && action.stages.includes(record.stage)).map((action) => {
    const disabledReason = guard(record, action.type);
    return { ...action, enabled: !disabledReason, ...(disabledReason ? { disabledReason } : {}) };
  });
}

export function applyAction(record: WorkflowCase, action: WorkflowAction, role: Role): { ok: boolean; record: WorkflowCase; error?: string } {
  const failure = (error: string) => ({ ok: false, record, error });
  const definition = ACTIONS.find((candidate) => candidate.type === action.type);
  if (!definition || !definition.roles.includes(role)) return failure('이 역할의 모의 처리 범위가 아닙니다. 실제 접근 권한은 서버 구현이 필요합니다.');
  if (!definition.stages.includes(record.stage)) return failure('현재 업무 단계에서는 이 작업을 수행할 수 없습니다.');
  const reason = action.reason.trim();
  if (!reason) return failure('담당자 확인 근거 또는 처리 사유를 입력해 주세요.');
  if (reason.length > 2000) return failure('처리 사유는 2,000자 이내로 입력해 주세요.');
  const at = action.at ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(at))) return failure('유효한 기록 시각이 필요합니다.');
  const blocked = guard(record, action.type);
  if (blocked) return failure(blocked);
  // The same stable request is reused; retries never create another payment.
  if (action.type === 'request_payment' && record.requestId) return { ok: true, record };
  if (action.type === 'receive_result' && record.externalResult) {
    if (record.externalResult.status !== (action.resultStatus ?? 'success')) return failure('이미 기록된 결과와 다른 결과입니다. 기존 요청의 대조·정정 절차가 필요합니다.');
    return { ok: true, record };
  }
  const next: WorkflowCase = structuredClone(record);
  switch (action.type) {
    case 'start_review': next.stage = 'reviewing'; break;
    case 'request_supplement': next.stage = 'supplement'; break;
    case 'submit_documents': {
      const documents = action.documents ?? [];
      if (!documents.length || documents.some((document) => !record.requiredDocs.includes(document))) return failure('이 건의 필수서류에 해당하는 실제 연결 문서 종류를 지정해 주세요.');
      next.submittedDocs = [...new Set([...record.submittedDocs, ...documents])];
      if (next.submittedDocs.length === record.submittedDocs.length) return failure('지정한 증빙은 이미 연결되어 있습니다.');
      break;
    }
    case 'confirm_enrollment': next.checks.enrollmentMismatch = false; break;
    case 'confirm_duplicate': next.checks.duplicateBenefit = false; break;
    case 'confirm_source': next.checks.sourceTimestamp = at; break;
    case 'request_approval': next.stage = 'approval_requested'; break;
    case 'approve': next.stage = 'approved'; next.approvedAmount = next.amount; break;
    case 'reject': next.stage = 'rejected'; next.approvedAmount = null; break;
    case 'verify_payment': next.paymentChecklist = { fund: true, method: true, recipient: true }; break;
    case 'correct_payment':
      next.paymentAmount = next.approvedAmount!;
      next.checks.amountMismatch = false;
      next.paymentChecklist = { fund: false, method: false, recipient: false };
      break;
    case 'request_payment': next.requestId = `DEMO-PAY-${record.id}-v1`; next.stage = 'payment_requested'; break;
    case 'receive_result': {
      const status = action.resultStatus ?? 'success';
      if (!['success', 'failed', 'held'].includes(status)) return failure('지원하는 모의 결과 상태가 아닙니다.');
      next.externalResult = { requestId: next.requestId!, status, reference: `DEMO-RESULT-${next.requestId}`, receivedAt: at };
      next.stage = 'result_received';
      break;
    }
    case 'close': next.stage = 'closed'; break;
    case 'hold': next.heldFrom = next.stage; next.stage = 'held'; break;
    case 'resume': next.stage = next.heldFrom!; delete next.heldFrom; break;
    case 'cancel': next.stage = 'cancelled'; break;
    case 'request_recovery': next.stage = 'recovery'; break;
    case 'add_note': next.notes.push({ id: `${record.id}-note-${record.notes.length + 1}`, role, text: reason, at }); break;
  }
  next.history.push({
    id: `${record.id}-history-${record.history.length + 1}`, action: action.type,
    label: definition.label, role, reason, from: record.stage, to: next.stage, at,
    ruleVersion: RULE_VERSION,
  });
  return { ok: true, record: next };
}

export function createWorkflowCases(): WorkflowCase[] {
  const sourceTimestamp = '2026-11-04T09:00:00+09:00';
  const requiredDocs = ['추천 명단', '수상 증빙', '지급요청서'];
  const makeCase = (index: number, overrides: Partial<WorkflowCase>): WorkflowCase => {
    const suffix = String(index).padStart(3, '0');
    const id = `SCH-${suffix}`;
    return {
      id, studentAlias: `예시 학생 ${String.fromCharCode(64 + index)}`, studentKey: `DEMO-STUDENT-${suffix}`,
      department: index === 3 ? '디자인학과' : '컴퓨터공학과', scholarshipName: '공모전 입상 학과추천 장학금',
      amount: 500000, approvedAmount: null, paymentAmount: 500000, fund: '예시 교내장학 재원 · 학과추천 항목',
      paymentMethod: index === 3 ? 'loan' : index === 5 ? 'account' : 'tuition',
      stage: 'reviewing', requiredDocs: [...requiredDocs], submittedDocs: [...requiredDocs],
      checks: { enrollmentMismatch: false, duplicateBenefit: false, amountMismatch: false, sourceTimestamp },
      paymentChecklist: { fund: false, method: false, recipient: false }, notes: [],
      history: [{ id: `${id}-history-1`, action: 'seed', label: '합성 추천 자료 접수', role: 'department', reason: '인터뷰 전 화면 검토용 합성자료', from: 'received', to: 'reviewing', at: sourceTimestamp, ruleVersion: RULE_VERSION }],
      requestId: null, externalResult: null, ...overrides,
    };
  };
  const cases = [
    makeCase(1, { stage: 'received', submittedDocs: ['추천 명단', '지급요청서'] }),
    makeCase(2, { checks: { enrollmentMismatch: true, duplicateBenefit: false, amountMismatch: false, sourceTimestamp } }),
    makeCase(3, { checks: { enrollmentMismatch: false, duplicateBenefit: true, amountMismatch: false, sourceTimestamp: null } }),
    makeCase(4, { stage: 'approval_requested' }),
    makeCase(5, { stage: 'approved', approvedAmount: 500000, paymentAmount: 550000, checks: { enrollmentMismatch: false, duplicateBenefit: false, amountMismatch: true, sourceTimestamp } }),
  ];
  // Seed histories account for the starting stage without pretending these were real decisions.
  for (const record of cases) {
    record.history[0].to = record.stage;
    if (record.stage === 'approved') record.history.push({ id: `${record.id}-history-2`, action: 'approve', label: '모의 승인 예시', role: 'approver', reason: '지급액 대조 화면을 보여주기 위한 합성 승인 상태', from: 'approval_requested', to: 'approved', at: sourceTimestamp, ruleVersion: RULE_VERSION });
  }
  return cases;
}
