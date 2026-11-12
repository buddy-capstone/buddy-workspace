/**
 * Scholarship module: case state machine for the student support team
 * (docs/planning/10, 2026-11-12). The officer registers nominations, reviews
 * them, locks the list, records the result of the school's own approval and
 * exports a mock statement for the finance team. Approval and payment happen
 * outside this program. The earlier, wider scope is kept in docs/planning/11.
 *
 * These guards run in the browser for the demo. They are not authentication,
 * server authorization, a university rule engine or a payment integration.
 */
import type { RoleCode } from '../core/types.ts';
import { evaluateRules, RULE_VERSION, type Evaluation } from './rules.ts';

export type AppState =
  | 'SUBMITTED' | 'DOC_CHECK' | 'NEEDS_CORRECTION' | 'RESUBMITTED' | 'REVIEW_READY' | 'EVALUATED'
  | 'HUMAN_REVIEW' | 'RECOMMENDED' | 'APPROVED' | 'REJECTED'
  | 'STATEMENT_READY' | 'STATEMENT_ON_HOLD' | 'STATEMENT_EXPORTED';

export const STATE_LABELS: Record<AppState, string> = {
  SUBMITTED: '접수', DOC_CHECK: '서류 확인', NEEDS_CORRECTION: '보완 요청', RESUBMITTED: '보완 접수',
  REVIEW_READY: '판정 대기', EVALUATED: '규칙 판정 완료', HUMAN_REVIEW: '담당자 검토', RECOMMENDED: '명단 확정',
  APPROVED: '선정 확정', REJECTED: '미선정', STATEMENT_READY: '명세 준비', STATEMENT_ON_HOLD: '명세 보류', STATEMENT_EXPORTED: '명세 전달',
};

export type Phase = 'intake' | 'review' | 'approval' | 'statement' | 'done';
export const PHASES: { id: Phase; label: string; states: AppState[] }[] = [
  { id: 'intake', label: '접수·서류', states: ['SUBMITTED', 'DOC_CHECK', 'NEEDS_CORRECTION', 'RESUBMITTED'] },
  { id: 'review', label: '검토', states: ['REVIEW_READY', 'EVALUATED', 'HUMAN_REVIEW'] },
  { id: 'approval', label: '명단·결재', states: ['RECOMMENDED'] },
  { id: 'statement', label: '명세', states: ['APPROVED', 'STATEMENT_READY', 'STATEMENT_ON_HOLD'] },
  { id: 'done', label: '종료', states: ['STATEMENT_EXPORTED', 'REJECTED'] },
];
export function phaseOf(state: AppState): Phase {
  return PHASES.find(phase => phase.states.includes(state))?.id ?? 'intake';
}

export type DocType = 'NOMINATION_LIST' | 'AWARD_CERTIFICATE' | 'PAYMENT_REQUEST';
export const DOC_TYPE_LABELS: Record<DocType, string> = { NOMINATION_LIST: '추천 명단', AWARD_CERTIFICATE: '수상 증빙', PAYMENT_REQUEST: '지급요청서' };

/** Payment character of the award (PRG-03). The tuition cap applies to tuition-type aid only. */
export type PayoutChannel = 'TUITION_WAIVER' | 'ACCOUNT' | 'LOAN_REPAYMENT';
export const PAYOUT_LABELS: Record<PayoutChannel, string> = { TUITION_WAIVER: '등록금성', ACCOUNT: '생활·주거비성', LOAN_REPAYMENT: '기타' };

export interface Program {
  id: string;
  name: string;
  round: string;
  ruleVersion: string;
  /** Mock budget in KRW. Selections may not exceed it. */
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

/** Result of the school's own approval, typed in by the officer. Recording it locks the case. */
export interface ApprovalRecord {
  /** Document number in the school's e-approval system. */
  documentNo: string;
  /** Decision date, YYYY-MM-DD. */
  decidedOn: string;
  decidedAmount: number;
  ruleVersion: string;
  recordedBy: RoleCode;
  recordedAt: string;
}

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
  /** Set when the approval result is recorded as selected. From then on the case is locked. */
  award: ApprovalRecord | null;
  /** Reasons found at the last re-check before hand-over. Empty when clear. */
  holds: string[];
  /** Mock statement line handed to the finance team. No money moves here. */
  statement: { batchId: string; idempotencyKey: string; amount: number; exportedAt: string } | null;
  history: HistoryEntry[];
  rowVersion: number;
}

export type ActionType =
  | 'start_doc_check' | 'attach_document' | 'verify_document' | 'correct_field' | 'request_correction'
  | 'resubmit' | 'complete_doc_check' | 'evaluate' | 'start_human_review' | 'resolve_issue' | 'recommend'
  | 'record_approval' | 'record_rejection' | 'reopen' | 'validate_statement' | 'confirm_enrollment' | 'release_hold'
  | 'export_statement' | 'add_note';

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
  /** For record_approval and record_rejection. */
  approvalDocNo?: string;
  decidedOn?: string;
}

export interface ActionDef { type: ActionType; label: string; roles: RoleCode[]; states: AppState[]; needsReason?: boolean; needsApproval?: boolean; primary?: boolean }

const OFFICER: RoleCode[] = ['SCHOLARSHIP_OFFICER'];
/** States before the approval result is recorded. A locked case takes no more documents or corrections. */
const OPEN_FOR_DOCS: AppState[] = ['SUBMITTED', 'DOC_CHECK', 'NEEDS_CORRECTION'];

export const ACTIONS: ActionDef[] = [
  { type: 'start_doc_check', label: '서류 확인 시작', roles: OFFICER, states: ['SUBMITTED', 'RESUBMITTED'], primary: true },
  { type: 'attach_document', label: '서류 등록', roles: OFFICER, states: OPEN_FOR_DOCS },
  { type: 'verify_document', label: '서류 확인', roles: OFFICER, states: ['DOC_CHECK'] },
  { type: 'correct_field', label: '추출값 정정', roles: OFFICER, states: ['DOC_CHECK', 'HUMAN_REVIEW'], needsReason: true },
  { type: 'request_correction', label: '보완 요청', roles: OFFICER, states: ['DOC_CHECK', 'HUMAN_REVIEW'], needsReason: true },
  { type: 'resubmit', label: '보완 서류 접수', roles: OFFICER, states: ['NEEDS_CORRECTION'], primary: true },
  { type: 'complete_doc_check', label: '서류 확인 완료', roles: OFFICER, states: ['DOC_CHECK'], primary: true },
  { type: 'evaluate', label: '규칙 판정 실행', roles: OFFICER, states: ['REVIEW_READY'], primary: true },
  { type: 'start_human_review', label: '담당자 검토 시작', roles: OFFICER, states: ['EVALUATED'], primary: true },
  { type: 'resolve_issue', label: '이슈 해결', roles: OFFICER, states: ['HUMAN_REVIEW'], needsReason: true },
  { type: 'recommend', label: '명단 확정', roles: OFFICER, states: ['HUMAN_REVIEW'], primary: true },
  { type: 'record_approval', label: '결재 결과 기록 · 선정', roles: OFFICER, states: ['RECOMMENDED'], needsApproval: true, primary: true },
  { type: 'record_rejection', label: '결재 결과 기록 · 미선정', roles: OFFICER, states: ['RECOMMENDED'], needsApproval: true, needsReason: true },
  { type: 'reopen', label: '재검토', roles: OFFICER, states: ['RECOMMENDED', 'REJECTED'], needsReason: true },
  { type: 'validate_statement', label: '전달 직전 재검증', roles: OFFICER, states: ['APPROVED'], primary: true },
  { type: 'confirm_enrollment', label: '재학 확인 기록', roles: OFFICER, states: ['HUMAN_REVIEW', 'STATEMENT_ON_HOLD'], needsReason: true },
  { type: 'release_hold', label: '보류 해제·재검증', roles: OFFICER, states: ['STATEMENT_ON_HOLD'], needsReason: true },
  { type: 'export_statement', label: '모의 지급명세 내보내기', roles: OFFICER, states: ['STATEMENT_READY', 'STATEMENT_EXPORTED'] },
  { type: 'add_note', label: '메모', roles: ['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER'], states: Object.keys(STATE_LABELS) as AppState[], needsReason: true },
];

/** Actions done from their own controls (document tabs, issue rows, the list's export button), not the action bar. */
const INLINE_ACTIONS: ActionType[] = ['attach_document', 'verify_document', 'correct_field', 'resolve_issue', 'add_note', 'confirm_enrollment', 'export_statement'];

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
/** True once the approval result is recorded: targets, amounts and rule version no longer change. */
export function isLocked(record: ScholarshipCase): boolean {
  return record.award !== null;
}
/** True when something on this case needs a person's attention. */
export function needsAttention(record: ScholarshipCase, program: Program): boolean {
  if (phaseOf(record.state) === 'done') return false;
  return missingDocs(record, program).length > 0 || openIssues(record).length > 0 || record.state === 'STATEMENT_ON_HOLD' || record.state === 'NEEDS_CORRECTION';
}

export interface ActionContext {
  program: Program;
  /** Sum of amounts already selected in this program, excluding this case. */
  approvedTotal: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function guard(record: ScholarshipCase, action: CaseAction, context: ActionContext, check: 'bar' | 'run'): string | null {
  const { program } = context;
  switch (action.type) {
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
    case 'record_approval': {
      const blocking = criticalIssues(record);
      if (blocking.length) return `미해결 이슈: ${blocking.map(issue => issue.label).join(', ')}`;
      if (!record.evaluation) return '규칙 판정 결과가 없어요.';
      if (!Number.isSafeInteger(record.amount) || record.amount <= 0) return '금액이 올바르지 않아요.';
      if (action.type === 'record_approval' && context.approvedTotal + record.amount > program.budget) {
        return `예산 초과: 잔여 ${(program.budget - context.approvedTotal).toLocaleString('ko-KR')}원`;
      }
      return action.type === 'record_approval' && check === 'run' ? approvalInput(action) : null;
    }
    case 'record_rejection':
      return check === 'run' ? approvalInput(action) : null;
    case 'export_statement':
      return record.award ? null : '결재 결과를 기록하기 전에는 명세를 만들 수 없어요.';
    default:
      return null;
  }
}

/** The document number and the decision date come from the school's e-approval, typed by the officer. */
function approvalInput(action: CaseAction): string | null {
  const documentNo = (action.approvalDocNo ?? '').trim();
  if (!documentNo) return '전자결재 문서번호를 입력해 주세요.';
  if (documentNo.length > 40) return '문서번호는 40자 이내로 입력해 주세요.';
  return DATE.test(action.decidedOn ?? '') ? null : '결정일을 입력해 주세요.';
}

/** Reasons a case is held back at the re-check right before hand-over. */
export function statementHolds(record: ScholarshipCase): string[] {
  const holds: string[] = [];
  if (record.snapshot.enrollment !== 'ENROLLED') holds.push(record.snapshot.enrollment === 'LEAVE' ? '학적 변동: 휴학' : '학적 미확인');
  if (criticalIssues(record).length) holds.push('미해결 이슈');
  if (!record.award || record.award.decidedAmount !== record.amount) holds.push('선정 금액 불일치');
  return holds;
}

export function availableActions(record: ScholarshipCase, role: RoleCode, context: ActionContext): (ActionDef & { blockedBy: string | null })[] {
  return ACTIONS
    .filter(def => def.roles.includes(role) && def.states.includes(record.state) && !INLINE_ACTIONS.includes(def.type))
    .map(def => ({ ...def, blockedBy: guard(record, { type: def.type }, context, 'bar') }));
}

export type ActionResult = { ok: true; record: ScholarshipCase } | { ok: false; error: string };

export function applyAction(record: ScholarshipCase, action: CaseAction, role: RoleCode, context: ActionContext): ActionResult {
  const def = ACTIONS.find(item => item.type === action.type);
  if (!def || !def.roles.includes(role)) return { ok: false, error: '이 역할에서는 할 수 없는 작업이에요.' };
  if (!def.states.includes(record.state)) return { ok: false, error: isLocked(record) ? '결재 결과를 기록한 건은 바꿀 수 없어요.' : '현재 상태에서는 할 수 없는 작업이에요.' };
  const reason = (action.reason ?? '').trim();
  if (def.needsReason && !reason) return { ok: false, error: '사유를 입력해 주세요.' };
  if (reason.length > 1000) return { ok: false, error: '사유는 1,000자 이내로 입력해 주세요.' };
  const blocked = guard(record, action, context, 'run');
  if (blocked) return { ok: false, error: blocked };
  const at = action.at ?? new Date().toISOString();

  // Same idempotency key: a repeated export returns the existing statement line.
  if (action.type === 'export_statement' && record.statement) return { ok: true, record };

  const next: ScholarshipCase = structuredClone(record);
  switch (action.type) {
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
    case 'record_approval':
      // Recording the result locks the target, the amount and the rule version.
      next.state = 'APPROVED';
      next.award = { documentNo: action.approvalDocNo!.trim(), decidedOn: action.decidedOn!, decidedAmount: next.amount, ruleVersion: next.evaluation!.ruleVersion, recordedBy: role, recordedAt: at };
      break;
    case 'record_rejection': next.state = 'REJECTED'; next.award = null; break;
    case 'reopen': next.state = 'HUMAN_REVIEW'; break;
    case 'validate_statement':
    case 'release_hold': {
      const holds = statementHolds(next);
      if (action.type === 'release_hold' && holds.length) return { ok: false, error: `보류 사유가 남아 있어요: ${holds.join(', ')}` };
      next.state = holds.length ? 'STATEMENT_ON_HOLD' : 'STATEMENT_READY';
      next.holds = holds;
      break;
    }
    case 'confirm_enrollment':
      // A person records the check; the mock snapshot keeps its source and a new timestamp.
      next.snapshot = { ...next.snapshot, enrollment: 'ENROLLED', capturedAt: at };
      break;
    case 'export_statement':
      next.statement = { batchId: `MOCK-BATCH-${next.programId}`, idempotencyKey: `MOCK-STMT-${next.id}-v1`, amount: next.award!.decidedAmount, exportedAt: at };
      next.state = 'STATEMENT_EXPORTED';
      break;
    case 'add_note': break;
  }
  next.rowVersion = record.rowVersion + 1;
  next.history.push({
    id: `${record.id}-h${record.history.length + 1}`, at, role, action: action.type, label: def.label,
    from: record.state, to: next.state, reason: historyDetail(action, reason), ruleVersion: RULE_VERSION,
  });
  return { ok: true, record: next };
}

function historyDetail(action: CaseAction, reason: string): string {
  const approval = action.approvalDocNo ? `문서 ${action.approvalDocNo.trim()} · ${action.decidedOn}` : '';
  if (approval) return reason ? `${approval} · ${reason}` : approval;
  if (reason) return reason;
  return action.docType ? DOC_TYPE_LABELS[action.docType] : '';
}

/**
 * Screen preview of who sees which cases. Not access control. The system
 * administrator and the AI service see no student material.
 */
export function visibleCases(cases: ScholarshipCase[], role: RoleCode): ScholarshipCase[] {
  return role === 'SCHOLARSHIP_OFFICER' || role === 'SCHOLARSHIP_MANAGER' ? cases : [];
}

/** What the next person has to do, in a few words. */
export function nextStepLabel(record: ScholarshipCase): string {
  const labels: Record<AppState, string> = {
    SUBMITTED: '서류 확인 시작', RESUBMITTED: '서류 재확인', DOC_CHECK: '서류 확인', NEEDS_CORRECTION: '보완 대기',
    REVIEW_READY: '규칙 판정', EVALUATED: '담당자 검토', HUMAN_REVIEW: '이슈 확인·명단 확정', RECOMMENDED: '결재 결과 기록',
    APPROVED: '전달 직전 재검증', STATEMENT_READY: '명세 내보내기', STATEMENT_ON_HOLD: '보류 재검토',
    STATEMENT_EXPORTED: '완료', REJECTED: '미선정',
  };
  return labels[record.state];
}
