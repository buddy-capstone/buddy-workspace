/**
 * Extra synthetic scholarship cards for the board demo. Not real students,
 * scholarships, dates or decisions. Kept separate from createWorkflowCases()
 * so the original 5-case scenario and its tests stay unchanged.
 */
import { RULE_VERSION, type PaymentMethod, type Stage, type WorkflowCase } from './scholarship-workflow';

type Sample = {
  scholarshipId: string; scholarshipName: string; scholarshipRound: string; createdAt: string;
  fund: string; requiredDocs: string[]; amount: number;
  students: { stage: Stage; department: string; method: PaymentMethod; missing?: string[] }[];
};

const SAMPLES: Sample[] = [
  { scholarshipId: 'demo-merit', scholarshipName: '성적우수 장학금', scholarshipRound: '2026학년도 2학기 1차', createdAt: '2026-09-17T10:00:00+09:00',
    fund: '예시 교내장학 재원 · 성적우수 항목', requiredDocs: ['신청서', '성적증명서'], amount: 1000000,
    students: [
      { stage: 'received', department: '컴퓨터공학과', method: 'tuition' },
      { stage: 'received', department: '경영학과', method: 'tuition', missing: ['성적증명서'] },
      { stage: 'received', department: '디자인학과', method: 'tuition' },
    ] },
  { scholarshipId: 'demo-need', scholarshipName: '가계곤란 지원 장학금', scholarshipRound: '2026학년도 2학기', createdAt: '2026-09-17T14:30:00+09:00',
    fund: '예시 교내장학 재원 · 생활지원 항목', requiredDocs: ['신청서', '소득 증빙', '재학증명서'], amount: 700000,
    students: [
      { stage: 'received', department: '경영학과', method: 'account', missing: ['소득 증빙'] },
      { stage: 'reviewing', department: '컴퓨터공학과', method: 'account' },
      { stage: 'reviewing', department: '사회복지학과', method: 'account' },
      { stage: 'approval_requested', department: '사회복지학과', method: 'tuition' },
    ] },
  { scholarshipId: 'demo-work', scholarshipName: '교내 근로 장학금', scholarshipRound: '2026년 9월분', createdAt: '2026-10-02T09:00:00+09:00',
    fund: '예시 교내장학 재원 · 근로 항목', requiredDocs: ['신청서', '재학증명서'], amount: 400000,
    students: [
      { stage: 'closed', department: '컴퓨터공학과', method: 'account' },
      { stage: 'closed', department: '디자인학과', method: 'account' },
      { stage: 'closed', department: '경영학과', method: 'account' },
    ] },
  { scholarshipId: 'demo-volunteer', scholarshipName: '봉사활동 우수 장학금', scholarshipRound: '2026학년도 2학기', createdAt: '2026-09-17T16:00:00+09:00',
    fund: '예시 교내장학 재원 · 봉사 항목', requiredDocs: ['신청서', '기타'], amount: 300000,
    students: [
      { stage: 'approved', department: '사회복지학과', method: 'loan' },
      { stage: 'payment_requested', department: '컴퓨터공학과', method: 'account' },
    ] },
];

const approvedStages: Stage[] = ['approved', 'payment_requested', 'result_received', 'closed'];

export function createSampleScholarshipCases(): WorkflowCase[] {
  let number = 100;
  return SAMPLES.flatMap(sample => sample.students.map((student, index): WorkflowCase => {
    number += 1;
    const id = `SCH-${number}`;
    const approved = approvedStages.includes(student.stage);
    const requested = ['payment_requested', 'result_received', 'closed'].includes(student.stage);
    const requestId = requested ? `DEMO-PAY-${id}-v1` : null;
    return {
      id, studentAlias: `예시 학생 ${sample.scholarshipName.slice(0, 2)}${index + 1}`, studentKey: `DEMO-STUDENT-${number}`,
      department: student.department, scholarshipId: sample.scholarshipId, scholarshipName: sample.scholarshipName, scholarshipRound: sample.scholarshipRound,
      amount: sample.amount, approvedAmount: approved ? sample.amount : null, paymentAmount: sample.amount, fund: sample.fund,
      paymentMethod: student.method, stage: student.stage, requiredDocs: [...sample.requiredDocs],
      submittedDocs: sample.requiredDocs.filter(name => !student.missing?.includes(name)),
      checks: { enrollmentMismatch: false, duplicateBenefit: false, amountMismatch: false, sourceTimestamp: sample.createdAt },
      paymentChecklist: { fund: requested, method: requested, recipient: requested }, notes: [],
      history: [{ id: `${id}-history-1`, action: 'seed', label: '합성 예시 업무 등록', role: 'scholarship', reason: '업무함 날짜별 카드 예시용 합성자료', from: 'received', to: student.stage, at: sample.createdAt, ruleVersion: RULE_VERSION }],
      requestId,
      externalResult: student.stage === 'closed' && requestId ? { requestId, status: 'success', reference: `DEMO-RESULT-${requestId}`, receivedAt: sample.createdAt } : null,
    };
  }));
}
