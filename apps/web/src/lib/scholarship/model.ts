/**
 * Scholarship module: application state machine from the function spec
 * (docs/planning/04 §1). Synthetic data, mock approval line, mock payment.
 *
 * These guards run in the browser for the demo. They are not authentication,
 * server authorization, a university rule engine or a payment integration.
 */
import type { RoleCode } from '../core/types.ts';
import { evaluateRules, RULE_VERSION, type Evaluation } from './rules.ts';

export type AppState =
  | 'DRAFT' | 'SUBMITTED' | 'DOC_CHECK' | 'NEEDS_CORRECTION' | 'RESUBMITTED' | 'REVIEW_READY' | 'EVALUATED'
  | 'HUMAN_REVIEW' | 'RECOMMENDED' | 'APPROVAL_PENDING' | 'APPROVED' | 'REJECTED'
  | 'PAYMENT_VALIDATING' | 'PAYMENT_READY' | 'PAYMENT_ON_HOLD' | 'SIMULATED' | 'PAYMENT_CONFIRMED' | 'RECONCILED';

export const STATE_LABELS: Record<AppState, string> = {
  DRAFT: '작성 중', SUBMITTED: '접수', DOC_CHECK: '서류 확인', NEEDS_CORRECTION: '보완 요청', RESUBMITTED: '재제출',
  REVIEW_READY: '판정 대기', EVALUATED: '규칙 판정 완료', HUMAN_REVIEW: '담당자 검토', RECOMMENDED: '추천 확정',
  APPROVAL_PENDING: '결재 대기', APPROVED: '승인', REJECTED: '반려', PAYMENT_VALIDATING: '지급 검증',
  PAYMENT_READY: '지급 준비', PAYMENT_ON_HOLD: '지급 보류', SIMULATED: '모의 지급', PAYMENT_CONFIRMED: '결과 확인', RECONCILED: '대사 완료',
};

export type Phase = 'intake' | 'review' | 'approval' | 'payment' | 'done';
export const PHASES: { id: Phase; label: string; states: AppState[] }[] = [
  { id: 'intake', label: '접수·서류', states: ['DRAFT', 'SUBMITTED', 'DOC_CHECK', 'NEEDS_CORRECTION', 'RESUBMITTED'] },
  { id: 'review', label: '검토', states: ['REVIEW_READY', 'EVALUATED', 'HUMAN_REVIEW'] },
  { id: 'approval', label: '추천·결재', states: ['RECOMMENDED', 'APPROVAL_PENDING'] },
  { id: 'payment', label: '지급', states: ['APPROVED', 'PAYMENT_VALIDATING', 'PAYMENT_READY', 'PAYMENT_ON_HOLD', 'SIMULATED', 'PAYMENT_CONFIRMED'] },
  { id: 'done', label: '종료', states: ['RECONCILED', 'REJECTED'] },
];
export function phaseOf(state: AppState): Phase {
  return PHASES.find(phase => phase.states.includes(state))?.id ?? 'intake';
}

export type DocType = 'NOMINATION_LIST' | 'AWARD_CERTIFICATE' | 'PAYMENT_REQUEST';
export const DOC_TYPE_LABELS: Record<DocType, string> = { NOMINATION_LIST: '추천 명단', AWARD_CERTIFICATE: '수상 증빙', PAYMENT_REQUEST: '지급요청서' };

export type PayoutChannel = 'TUITION_WAIVER' | 'ACCOUNT' | 'LOAN_REPAYMENT';
export const PAYOUT_LABELS: Record<PayoutChannel, string> = { TUITION_WAIVER: '등록금 선감면', ACCOUNT: '계좌 지급', LOAN_REPAYMENT: '대출 상환' };

export interface Program {
  id: string;
  name: string;
  round: string;
  ruleVersion: string;
  /** Mock budget in KRW. Approvals may not exceed it. */
  budget: number;
  requiredDocs: DocType[];
  workId: string | null;
}

export interface StudentSnapshot {
  enrollment: 'ENROLLED' | 'LEAVE' | null;
  tuitionRequired: number | null;
  priorTuitionAid: number | null;
  duplicateSuspect: boolean;
  capturedAt: string;
  source: 'MOCK';
}

export interface Evidence { documentId: string; version: number; verifiedBy: RoleCode | null }

export interface ExtractedField {
  label: string;
  /** Value proposed by the local extractor. Kept even after a person corrects it. */
  aiValue: string | null;
  confidence: number;
  evidenceText: string | null;
  correctedValue: string | null;
  correctedBy: RoleCode | null;
}

export interface Issue {
  id: string;
  code: string;
  label: string;
  detail: string;
  critical: boolean;
  resolvedBy: RoleCode | null;
  resolution: string | null;
}

export interface HistoryEntry { id: string; at: string; role: RoleCode; action: string; label: string; from: AppState; to: AppState; reason: string; ruleVersion: string }

export interface PostEvent { id: string; type: 'APPEAL' | 'RECOVERY'; state: 'APPEAL_OPEN' | 'RECOVERY_OPEN'; reason: string; openedAt: string }

export interface ScholarshipCase {
  id: string;
  programId: string;
  /** Internal key. Students are never matched by name. */
  studentId: string;
  studentAlias: string;
  studentNo: string;
  department: string;
  state: AppState;
  amount: number;
  payoutChannel: PayoutChannel;
  departmentApproved: boolean;
  snapshot: StudentSnapshot;
  evidence: Partial<Record<DocType, Evidence>>;
  fields: Record<string, ExtractedField>;
  evaluation: Evaluation | null;
  issues: Issue[];
  correctionNote: string | null;
  award: { decidedAmount: number; approvedBy: RoleCode; approvedAt: string } | null;
  /** Reasons found at the last payment re-check. Empty when clear. */
  holds: string[];
  payment: { batchId: string; idempotencyKey: string; plannedAmount: number; observedAmount: number | null } | null;
  postEvents: PostEvent[];
  history: HistoryEntry[];
  rowVersion: number;
}

export type ActionType =
  | 'submit' | 'start_doc_check' | 'attach_document' | 'verify_document' | 'correct_field' | 'request_correction'
  | 'resubmit' | 'complete_doc_check' | 'evaluate' | 'start_human_review' | 'resolve_issue' | 'recommend'
  | 'submit_approval' | 'approve' | 'reject' | 'reopen' | 'start_payment_validation' | 'validate_payment'
  | 'confirm_enrollment' | 'release_hold' | 'simulate_payment' | 'confirm_result' | 'reconcile' | 'open_recovery' | 'add_note';

export interface CaseAction {
  type: ActionType;
  reason?: string;
  at?: string;
  docType?: DocType;
  documentId?: string;
  documentVersion?: number;
  fieldKey?: string;
  value?: string;
  issueId?: string;
  observedAmount?: number;
}

export interface ActionDef { type: ActionType; label: string; roles: RoleCode[]; states: AppState[]; needsReason?: boolean; primary?: boolean }

const OFFICER: RoleCode[] = ['SCHOLARSHIP_OFFICER'];
const SUBMITTERS: RoleCode[] = ['DEPT_NOMINATOR', 'STUDENT', 'SCHOLARSHIP_OFFICER'];

export const ACTIONS: ActionDef[] = [
  { type: 'submit', label: '추천 제출', roles: ['DEPT_NOMINATOR'], states: ['DRAFT'], primary: true },
  { type: 'start_doc_check', label: '서류 확인 시작', roles: OFFICER, states: ['SUBMITTED', 'RESUBMITTED'], primary: true },
  { type: 'attach_document', label: '증빙 연결', roles: SUBMITTERS, states: ['DRAFT', 'SUBMITTED', 'DOC_CHECK', 'NEEDS_CORRECTION'] },
  { type: 'verify_document', label: '서류 확인', roles: OFFICER, states: ['DOC_CHECK'] },
  { type: 'correct_field', label: '추출값 정정', roles: OFFICER, states: ['DOC_CHECK', 'HUMAN_REVIEW'], needsReason: true },
  { type: 'request_correction', label: '보완 요청', roles: OFFICER, states: ['DOC_CHECK', 'HUMAN_REVIEW'], needsReason: true },
  { type: 'resubmit', label: '재제출', roles: ['DEPT_NOMINATOR', 'STUDENT'], states: ['NEEDS_CORRECTION'], primary: true },
  { type: 'complete_doc_check', label: '서류 확인 완료', roles: OFFICER, states: ['DOC_CHECK'], primary: true },
  { type: 'evaluate', label: '규칙 판정 실행', roles: OFFICER, states: ['REVIEW_READY'], primary: true },
  { type: 'start_human_review', label: '담당자 검토 시작', roles: OFFICER, states: ['EVALUATED'], primary: true },
  { type: 'resolve_issue', label: '이슈 해결', roles: OFFICER, states: ['HUMAN_REVIEW'], needsReason: true },
  { type: 'recommend', label: '추천 확정', roles: OFFICER, states: ['HUMAN_REVIEW'], primary: true },
  { type: 'submit_approval', label: '결재 상신', roles: OFFICER, states: ['RECOMMENDED'], primary: true },
  { type: 'approve', label: '승인 (모의)', roles: ['FINAL_APPROVER'], states: ['APPROVAL_PENDING'], needsReason: true, primary: true },
  { type: 'reject', label: '반려', roles: ['FINAL_APPROVER'], states: ['APPROVAL_PENDING'], needsReason: true },
  { type: 'reopen', label: '재검토', roles: OFFICER, states: ['REJECTED'], needsReason: true },
  { type: 'start_payment_validation', label: '지급 검증 시작', roles: ['FINANCE_OFFICER'], states: ['APPROVED'], primary: true },
  { type: 'validate_payment', label: '지급 직전 재검증', roles: ['FINANCE_OFFICER'], states: ['PAYMENT_VALIDATING'], primary: true },
  { type: 'confirm_enrollment', label: '재학 확인 기록', roles: OFFICER, states: ['HUMAN_REVIEW', 'PAYMENT_ON_HOLD'], needsReason: true },
  { type: 'release_hold', label: '보류 해제·재검증', roles: ['SCHOLARSHIP_OFFICER', 'FINANCE_OFFICER'], states: ['PAYMENT_ON_HOLD'], needsReason: true },
  { type: 'simulate_payment', label: '모의 지급명세 생성', roles: ['FINANCE_OFFICER'], states: ['PAYMENT_READY', 'SIMULATED'], primary: true },
  { type: 'confirm_result', label: '지급 결과 반입', roles: ['FINANCE_OFFICER'], states: ['SIMULATED', 'PAYMENT_CONFIRMED'], primary: true },
  { type: 'reconcile', label: '대사 완료', roles: ['FINANCE_OFFICER'], states: ['PAYMENT_CONFIRMED'], primary: true },
  { type: 'open_recovery', label: '환수 검토 열기', roles: OFFICER, states: ['RECONCILED'], needsReason: true },
  { type: 'add_note', label: '메모', roles: ['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER', 'COMMITTEE_MEMBER', 'FINAL_APPROVER', 'FINANCE_OFFICER'], states: Object.keys(STATE_LABELS) as AppState[], needsReason: true },
];

export function missingDocs(record: ScholarshipCase, program: Program): DocType[] {
  return program.requiredDocs.filter(type => !record.evidence[type]);
}
export function unverifiedDocs(record: ScholarshipCase, program: Program): DocType[] {
  return program.requiredDocs.filter(type => record.evidence[type] && !record.evidence[type]?.verifiedBy);
}
export function openIssues(record: ScholarshipCase): Issue[] {
  return record.issues.filter(issue => !issue.resolvedBy);
}
export function criticalIssues(record: ScholarshipCase): Issue[] {
  return openIssues(record).filter(issue => issue.critical);
}
/** True when something on this case needs a person's attention. */
export function needsAttention(record: ScholarshipCase, program: Program): boolean {
  if (['RECONCILED', 'REJECTED'].includes(record.state)) return false;
  return missingDocs(record, program).length > 0 || openIssues(record).length > 0 || record.state === 'PAYMENT_ON_HOLD' || record.state === 'NEEDS_CORRECTION'
    || (record.payment?.observedAmount != null && record.payment.observedAmount !== record.payment.plannedAmount);
}

export interface ActionContext {
  program: Program;
  /** Sum of amounts already approved in this program, excluding this case. */
  approvedTotal: number;
}

function guard(record: ScholarshipCase, action: CaseAction, context: ActionContext): string | null {
  const { program } = context;
  switch (action.type) {
    case 'submit':
      return record.evidence.NOMINATION_LIST ? null : '추천 명단을 먼저 연결해 주세요.';
    case 'attach_document':
      if (!action.docType || !program.requiredDocs.includes(action.docType)) return '이 사업의 요구 서류가 아니에요.';
      return action.documentId ? null : '연결할 문서가 없어요.';
    case 'verify_document':
      if (!action.docType || !record.evidence[action.docType]) return '연결된 서류가 없어요.';
      return record.evidence[action.docType]?.verifiedBy ? '이미 확인한 서류예요.' : null;
    case 'confirm_enrollment':
      return record.snapshot.enrollment === 'ENROLLED' ? '이미 재학으로 확인돼 있어요.' : null;
    case 'correct_field':
      if (!action.fieldKey || !record.fields[action.fieldKey]) return '정정할 항목이 없어요.';
      return action.value?.trim() ? null : '정정할 값을 입력해 주세요.';
    case 'resubmit':
      return missingDocs(record, program).length ? `누락 서류: ${missingDocs(record, program).map(type => DOC_TYPE_LABELS[type]).join(', ')}` : null;
    case 'complete_doc_check': {
      const missing = missingDocs(record, program);
      if (missing.length) return `누락 서류: ${missing.map(type => DOC_TYPE_LABELS[type]).join(', ')}`;
      const unverified = unverifiedDocs(record, program);
      return unverified.length ? `확인 전 서류: ${unverified.map(type => DOC_TYPE_LABELS[type]).join(', ')}` : null;
    }
    case 'resolve_issue': {
      const issue = record.issues.find(item => item.id === action.issueId);
      if (!issue) return '해결할 이슈가 없어요.';
      return issue.resolvedBy ? '이미 해결한 이슈예요.' : null;
    }
    case 'recommend':
    case 'submit_approval':
    case 'approve': {
      const blocking = criticalIssues(record);
      if (blocking.length) return `미해결 이슈: ${blocking.map(issue => issue.label).join(', ')}`;
      if (!record.evaluation) return '규칙 판정 결과가 없어요.';
      if (!Number.isSafeInteger(record.amount) || record.amount <= 0) return '금액이 올바르지 않아요.';
      if (action.type === 'approve' && context.approvedTotal + record.amount > program.budget) {
        return `예산 초과: 잔여 ${(program.budget - context.approvedTotal).toLocaleString('ko-KR')}원`;
      }
      return null;
    }
    case 'simulate_payment':
      if (!record.award) return '승인 전에는 지급명세를 만들 수 없어요.';
      return null;
    case 'confirm_result':
      if (!record.payment) return '모의 지급명세가 없어요.';
      return Number.isSafeInteger(action.observedAmount) && (action.observedAmount ?? -1) >= 0 ? null : '결과 금액을 입력해 주세요.';
    case 'reconcile': {
      const payment = record.payment;
      if (!payment || payment.observedAmount == null) return '지급 결과가 없어요.';
      const delta = payment.plannedAmount - payment.observedAmount;
      return delta === 0 ? null : `불일치 ${Math.abs(delta).toLocaleString('ko-KR')}원: 승인 ${payment.plannedAmount.toLocaleString('ko-KR')}원 / 결과 ${payment.observedAmount.toLocaleString('ko-KR')}원`;
    }
    default:
      return null;
  }
}

/** Reasons a payment must be held, re-checked right before the mock payout. */
export function paymentHolds(record: ScholarshipCase): string[] {
  const holds: string[] = [];
  if (record.snapshot.enrollment !== 'ENROLLED') holds.push(record.snapshot.enrollment === 'LEAVE' ? '학적 변동: 휴학' : '학적 미확인');
  if (criticalIssues(record).length) holds.push('미해결 이슈');
  if (!record.award || record.award.decidedAmount !== record.amount) holds.push('승인 금액 불일치');
  return holds;
}

export function availableActions(record: ScholarshipCase, role: RoleCode, context: ActionContext): (ActionDef & { blockedBy: string | null })[] {
  return ACTIONS
    .filter(def => def.roles.includes(role) && def.states.includes(record.state))
    .filter(def => !['attach_document', 'verify_document', 'correct_field', 'resolve_issue', 'add_note', 'confirm_enrollment'].includes(def.type))
    .map(def => ({ ...def, blockedBy: guard(record, { type: def.type, observedAmount: record.payment?.plannedAmount }, context) }));
}

export type ActionResult = { ok: true; record: ScholarshipCase } | { ok: false; error: string };

export function applyAction(record: ScholarshipCase, action: CaseAction, role: RoleCode, context: ActionContext): ActionResult {
  const def = ACTIONS.find(item => item.type === action.type);
  if (!def || !def.roles.includes(role)) return { ok: false, error: '이 역할에서는 할 수 없는 작업이에요.' };
  if (!def.states.includes(record.state)) return { ok: false, error: '현재 상태에서는 할 수 없는 작업이에요.' };
  const reason = (action.reason ?? '').trim();
  if (def.needsReason && !reason) return { ok: false, error: '사유를 입력해 주세요.' };
  if (reason.length > 1000) return { ok: false, error: '사유는 1,000자 이내로 입력해 주세요.' };
  if (role === 'STUDENT' && action.type === 'attach_document' && action.docType !== 'AWARD_CERTIFICATE') return { ok: false, error: '학생은 수상 증빙만 제출할 수 있어요.' };
  const blocked = guard(record, action, context);
  if (blocked) return { ok: false, error: blocked };
  const at = action.at ?? new Date().toISOString();

  // Same idempotency key: a repeated request returns the existing batch.
  if (action.type === 'simulate_payment' && record.payment) return { ok: true, record };

  const next: ScholarshipCase = structuredClone(record);
  switch (action.type) {
    case 'submit': next.state = 'SUBMITTED'; break;
    case 'start_doc_check': next.state = 'DOC_CHECK'; break;
    case 'attach_document':
      // A new version replaces the link; the earlier document stays in storage.
      next.evidence[action.docType!] = { documentId: action.documentId!, version: action.documentVersion ?? 1, verifiedBy: null };
      break;
    case 'verify_document': next.evidence[action.docType!]!.verifiedBy = role; break;
    case 'correct_field': {
      const field = next.fields[action.fieldKey!];
      field.correctedValue = action.value!.trim();
      field.correctedBy = role;
      break;
    }
    case 'request_correction': next.state = 'NEEDS_CORRECTION'; next.correctionNote = reason; break;
    case 'resubmit': next.state = 'RESUBMITTED'; next.correctionNote = null; break;
    case 'complete_doc_check': next.state = 'REVIEW_READY'; break;
    case 'evaluate': {
      const evaluation = evaluateRules(next, at);
      next.evaluation = evaluation;
      const known = new Set(next.issues.map(issue => issue.code));
      for (const issue of evaluation.issues) if (!known.has(issue.code)) next.issues.push({ ...issue, id: `${next.id}-issue-${next.issues.length + 1}`, resolvedBy: null, resolution: null });
      next.state = 'EVALUATED';
      break;
    }
    case 'start_human_review': next.state = 'HUMAN_REVIEW'; break;
    case 'resolve_issue': {
      const issue = next.issues.find(item => item.id === action.issueId)!;
      issue.resolvedBy = role;
      issue.resolution = reason;
      break;
    }
    case 'recommend': next.state = 'RECOMMENDED'; break;
    case 'submit_approval': next.state = 'APPROVAL_PENDING'; break;
    case 'approve':
      next.state = 'APPROVED';
      next.award = { decidedAmount: next.amount, approvedBy: role, approvedAt: at };
      break;
    case 'reject': next.state = 'REJECTED'; next.award = null; break;
    case 'reopen': next.state = 'HUMAN_REVIEW'; break;
    case 'start_payment_validation': next.state = 'PAYMENT_VALIDATING'; break;
    case 'validate_payment':
    case 'release_hold': {
      const holds = paymentHolds(next);
      if (action.type === 'release_hold' && holds.length) return { ok: false, error: `보류 사유가 남아 있어요: ${holds.join(', ')}` };
      next.state = holds.length ? 'PAYMENT_ON_HOLD' : 'PAYMENT_READY';
      next.holds = holds;
      break;
    }
    case 'confirm_enrollment':
      // A person records the check; the mock snapshot keeps its source and a new timestamp.
      next.snapshot = { ...next.snapshot, enrollment: 'ENROLLED', capturedAt: at };
      break;
    case 'simulate_payment':
      next.payment = { batchId: `MOCK-BATCH-${next.programId}`, idempotencyKey: `MOCK-PAY-${next.id}-v1`, plannedAmount: next.award!.decidedAmount, observedAmount: null };
      next.state = 'SIMULATED';
      break;
    case 'confirm_result':
      next.payment!.observedAmount = action.observedAmount!;
      next.state = 'PAYMENT_CONFIRMED';
      break;
    case 'reconcile': next.state = 'RECONCILED'; break;
    case 'open_recovery':
      // Post-payment events are separate records; the reconciled payment is not edited.
      next.postEvents.push({ id: `${next.id}-post-${next.postEvents.length + 1}`, type: 'RECOVERY', state: 'RECOVERY_OPEN', reason, openedAt: at });
      break;
    case 'add_note': break;
  }
  next.rowVersion = record.rowVersion + 1;
  next.history.push({
    id: `${record.id}-h${record.history.length + 1}`, at, role, action: action.type, label: def.label,
    from: record.state, to: next.state, reason: reason || historyDetail(action), ruleVersion: RULE_VERSION,
  });
  return { ok: true, record: next };
}

function historyDetail(action: CaseAction): string {
  if (action.docType) return DOC_TYPE_LABELS[action.docType];
  if (action.observedAmount != null) return `결과 ${action.observedAmount.toLocaleString('ko-KR')}원`;
  return '';
}

/** Screen preview of who sees which cases. Not access control. */
export function visibleCases(cases: ScholarshipCase[], role: RoleCode): ScholarshipCase[] {
  switch (role) {
    case 'STUDENT': return cases.filter(record => record.studentId === 'S-001');
    case 'DEPT_NOMINATOR': return cases.filter(record => record.department === '컴퓨터공학과');
    case 'COMMITTEE_MEMBER': return cases.filter(record => ['RECOMMENDED', 'APPROVAL_PENDING'].includes(record.state));
    case 'FINAL_APPROVER': return cases.filter(record => ['APPROVAL_PENDING', 'APPROVED', 'REJECTED'].includes(record.state));
    case 'FINANCE_OFFICER': return cases.filter(record => phaseOf(record.state) === 'payment' || record.state === 'RECONCILED');
    case 'AUDITOR':
    case 'IT_ADMIN':
    case 'AI_SERVICE': return [];
    default: return cases;
  }
}

/** What the next person has to do, in a few words. */
export function nextStepLabel(record: ScholarshipCase): string {
  const labels: Partial<Record<AppState, string>> = {
    DRAFT: '추천 제출', SUBMITTED: '서류 확인 시작', RESUBMITTED: '서류 재확인', DOC_CHECK: '서류 확인', NEEDS_CORRECTION: '보완 대기',
    REVIEW_READY: '규칙 판정', EVALUATED: '담당자 검토', HUMAN_REVIEW: '이슈 확인·추천', RECOMMENDED: '결재 상신', APPROVAL_PENDING: '결재 대기',
    APPROVED: '지급 검증', PAYMENT_VALIDATING: '지급 재검증', PAYMENT_READY: '모의 지급명세', PAYMENT_ON_HOLD: '보류 재검토',
    SIMULATED: '결과 반입', PAYMENT_CONFIRMED: '대사', RECONCILED: '완료', REJECTED: '반려됨',
  };
  return labels[record.state] ?? '';
}
