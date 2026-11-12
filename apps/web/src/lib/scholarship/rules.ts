/**
 * Deterministic rule evaluation for the demo program. Amounts are integer KRW
 * and never computed by AI. Missing data yields REVIEW_REQUIRED, not rejection.
 * The rule set is a made-up example, not a real university regulation.
 */
import type { ScholarshipCase } from './model.ts';

export const RULE_VERSION = 'DEMO_2026_2_v1';

export const RULE_SET = {
  program: 'DEMO_COMPETITION_AWARD',
  rule_version: RULE_VERSION,
  status: 'APPROVED',
  classification: 'AWARD',
  requires: [
    { field: 'student.enrollment_status', operator: 'IN', value: ['ENROLLED'] },
    { field: 'documents.award_certificate.verified', operator: 'EQ', value: true },
    { field: 'nomination.department_approved', operator: 'EQ', value: true },
  ],
  missing_data_outcome: 'REVIEW_REQUIRED',
  human_final_approval: true,
} as const;

export type Outcome = 'PASS' | 'FAIL' | 'REVIEW_REQUIRED' | 'NOT_APPLICABLE';
export const OUTCOME_LABELS: Record<Outcome, string> = { PASS: '충족', FAIL: '미충족', REVIEW_REQUIRED: '확인 필요', NOT_APPLICABLE: '해당 없음' };

export interface RuleTrace { rule: string; label: string; outcome: Outcome; detail: string }
export interface IssueDraft { code: string; label: string; detail: string; critical: boolean }
export interface Evaluation {
  ruleVersion: string;
  outcome: Outcome;
  trace: RuleTrace[];
  /** Tuition-type aid above required tuition, in KRW. null when it cannot be computed. */
  overage: number | null;
  evaluatedAt: string;
  snapshotAt: string;
  issues: IssueDraft[];
}

export function tuitionOverage(priorAid: number, newAmount: number, tuitionRequired: number): number {
  return Math.max(0, priorAid + newAmount - tuitionRequired);
}

const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;

export function evaluateRules(record: ScholarshipCase, at: string): Evaluation {
  const trace: RuleTrace[] = [];
  const issues: IssueDraft[] = [];
  const { snapshot } = record;

  if (snapshot.enrollment === 'ENROLLED') trace.push({ rule: 'enrollment', label: '재학 상태', outcome: 'PASS', detail: '재학' });
  else if (snapshot.enrollment === 'LEAVE') {
    trace.push({ rule: 'enrollment', label: '재학 상태', outcome: 'FAIL', detail: '휴학' });
    issues.push({ code: 'ENROLLMENT', label: '학적 불일치', detail: '모의 학적 스냅샷이 휴학이에요.', critical: true });
  } else {
    trace.push({ rule: 'enrollment', label: '재학 상태', outcome: 'REVIEW_REQUIRED', detail: '학적 자료 없음' });
    issues.push({ code: 'ENROLLMENT_UNKNOWN', label: '학적 미확인', detail: '학적 스냅샷이 없어요.', critical: true });
  }

  const certificate = record.evidence.AWARD_CERTIFICATE;
  if (certificate?.verifiedBy) trace.push({ rule: 'award_certificate', label: '수상 증빙 확인', outcome: 'PASS', detail: '담당자 확인' });
  else trace.push({ rule: 'award_certificate', label: '수상 증빙 확인', outcome: 'REVIEW_REQUIRED', detail: certificate ? '담당자 확인 전' : '서류 없음' });

  trace.push(record.departmentApproved
    ? { rule: 'nomination', label: '학과 추천', outcome: 'PASS', detail: '추천 승인' }
    : { rule: 'nomination', label: '학과 추천', outcome: 'FAIL', detail: '추천 승인 없음' });
  if (!record.departmentApproved) issues.push({ code: 'NOMINATION', label: '학과 추천 미확인', detail: '학과 추천 승인이 없어요.', critical: true });

  let overage: number | null = null;
  if (record.payoutChannel !== 'TUITION_WAIVER') {
    trace.push({ rule: 'tuition_cap', label: '등록금 한도', outcome: 'NOT_APPLICABLE', detail: '등록금성 지급 아님' });
  } else if (snapshot.tuitionRequired == null || snapshot.priorTuitionAid == null) {
    trace.push({ rule: 'tuition_cap', label: '등록금 한도', outcome: 'REVIEW_REQUIRED', detail: '등록금·기수혜 자료 없음' });
    issues.push({ code: 'TUITION_DATA', label: '등록금 자료 미확인', detail: '등록금 또는 기수혜 금액이 없어요.', critical: true });
  } else {
    overage = tuitionOverage(snapshot.priorTuitionAid, record.amount, snapshot.tuitionRequired);
    const formula = `${won(snapshot.priorTuitionAid)} + ${won(record.amount)} − ${won(snapshot.tuitionRequired)}`;
    if (overage > 0) {
      trace.push({ rule: 'tuition_cap', label: '등록금 한도', outcome: 'REVIEW_REQUIRED', detail: `${won(overage)} 초과 (${formula})` });
      issues.push({ code: 'TUITION_CAP', label: '등록금 한도 초과', detail: `잠정 초과 ${won(overage)}. 이 계산만으로 지급액을 확정하지 않아요.`, critical: true });
    } else trace.push({ rule: 'tuition_cap', label: '등록금 한도', outcome: 'PASS', detail: `초과 없음 (${formula})` });
  }

  if (snapshot.duplicateSuspect) {
    trace.push({ rule: 'duplicate', label: '중복수혜', outcome: 'REVIEW_REQUIRED', detail: '같은 학기 수혜 이력 있음' });
    issues.push({ code: 'DUPLICATE', label: '중복수혜 확인', detail: '같은 학기 다른 장학 수혜 이력이 있어요.', critical: true });
  } else trace.push({ rule: 'duplicate', label: '중복수혜', outcome: 'PASS', detail: '이력 없음' });

  const outcome: Outcome = trace.some(item => item.outcome === 'FAIL') ? 'FAIL' : trace.some(item => item.outcome === 'REVIEW_REQUIRED') ? 'REVIEW_REQUIRED' : 'PASS';
  return { ruleVersion: RULE_VERSION, outcome, trace, overage, evaluatedAt: at, snapshotAt: snapshot.capturedAt, issues };
}
