import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyAction, availableActions, criticalIssues, missingDocs, paymentHolds, visibleCases, ACTIONS } from '../apps/web/src/lib/scholarship/model.ts';
import { evaluateRules, tuitionOverage, RULE_VERSION } from '../apps/web/src/lib/scholarship/rules.ts';
import { classifyDocument, extractDocument } from '../apps/web/src/lib/scholarship/extract.ts';
import { createSeed, SEED_PROGRAM } from '../apps/web/src/lib/scholarship/seed.ts';

const AT = '2026-11-12T10:00:00+09:00';
const context = (overrides = {}) => ({ program: SEED_PROGRAM, approvedTotal: 0, ...overrides });
const seed = () => createSeed().cases;
const byState = state => seed().find(record => record.state === state);
function run(record, type, role, extra = {}, ctx = context()) {
  const result = applyAction(record, { type, at: AT, ...extra }, role, ctx);
  assert.ok(result.ok, `${type} should succeed: ${result.error}`);
  return result.record;
}
function fails(record, type, role, extra = {}, ctx = context()) {
  const result = applyAction(record, { type, at: AT, ...extra }, role, ctx);
  assert.equal(result.ok, false, `${type} should be blocked`);
  return result.error;
}

test('seed: 14 synthetic students in one nomination program, at least 10 (MVP definition)', () => {
  const data = createSeed();
  assert.equal(data.cases.length, 14);
  assert.ok(data.cases.every(record => record.programId === SEED_PROGRAM.id && record.studentNo.startsWith('DEMO-')));
  assert.ok(data.documents.every(document => document.synthetic && document.text.includes('[합성자료]')));
  assert.equal(new Set(data.cases.map(record => record.studentId)).size, 14);
});

test('AT-02: two of three required documents blocks doc check and approval path', () => {
  const record = seed()[1];
  assert.deepEqual(missingDocs(record, SEED_PROGRAM), ['AWARD_CERTIFICATE']);
  const checking = run(record, 'start_doc_check', 'SCHOLARSHIP_OFFICER');
  assert.match(fails(checking, 'complete_doc_check', 'SCHOLARSHIP_OFFICER'), /누락 서류/);
  const asked = run(checking, 'request_correction', 'SCHOLARSHIP_OFFICER', { reason: '수상 증빙 누락' });
  assert.equal(asked.state, 'NEEDS_CORRECTION');
  assert.match(fails(asked, 'resubmit', 'DEPT_NOMINATOR'), /누락 서류/);
  const attached = run(asked, 'attach_document', 'DEPT_NOMINATOR', { docType: 'AWARD_CERTIFICATE', documentId: 'doc-x', documentVersion: 1 });
  assert.equal(run(attached, 'resubmit', 'DEPT_NOMINATOR').state, 'RESUBMITTED');
});

test('AT-03: a correction keeps the extracted value and records who corrected it', () => {
  const record = seed()[2];
  const key = 'AWARD_CERTIFICATE.student_no';
  assert.notEqual(record.fields[key].aiValue, record.studentNo);
  const corrected = run(record, 'correct_field', 'SCHOLARSHIP_OFFICER', { fieldKey: key, value: record.studentNo, reason: '원문 대조' });
  assert.equal(corrected.fields[key].aiValue, record.fields[key].aiValue);
  assert.equal(corrected.fields[key].correctedValue, record.studentNo);
  assert.equal(corrected.fields[key].correctedBy, 'SCHOLARSHIP_OFFICER');
  assert.ok(record.fields[key].evidenceText.includes(record.fields[key].aiValue));
});

test('AT-04: missing condition data gives REVIEW_REQUIRED, never automatic rejection', () => {
  const record = seed()[7];
  assert.equal(record.snapshot.enrollment, null);
  assert.equal(record.evaluation.outcome, 'REVIEW_REQUIRED');
  assert.notEqual(record.state, 'REJECTED');
  assert.ok(ACTIONS.find(action => action.type === 'reject').roles.every(role => role === 'FINAL_APPROVER'));
});

test('AT-05: tuition 4,000,000 / prior 1,000,000 / new 3,500,000 → 500,000 over, approval path blocked', () => {
  assert.equal(tuitionOverage(1_000_000, 3_500_000, 4_000_000), 500_000);
  assert.equal(tuitionOverage(1_000_000, 500_000, 4_000_000), 0);
  let record = seed()[5];
  record = run(record, 'evaluate', 'SCHOLARSHIP_OFFICER');
  assert.equal(record.evaluation.overage, 300_000);
  assert.equal(record.evaluation.ruleVersion, RULE_VERSION);
  record = run(record, 'start_human_review', 'SCHOLARSHIP_OFFICER');
  assert.match(fails(record, 'recommend', 'SCHOLARSHIP_OFFICER'), /등록금 한도 초과/);
});

test('AT-06: an unresolved duplicate-benefit issue blocks recommendation until a person resolves it', () => {
  let record = seed()[6];
  const issue = criticalIssues(record).find(item => item.code === 'DUPLICATE');
  assert.ok(issue);
  assert.match(fails(record, 'recommend', 'SCHOLARSHIP_OFFICER'), /중복수혜/);
  fails(record, 'resolve_issue', 'SCHOLARSHIP_OFFICER', { issueId: issue.id });
  record = run(record, 'resolve_issue', 'SCHOLARSHIP_OFFICER', { issueId: issue.id, reason: '수혜 이력 대조 완료' });
  assert.equal(run(record, 'recommend', 'SCHOLARSHIP_OFFICER').state, 'RECOMMENDED');
});

test('AT-07: only the final approver role can approve or reject; reasons are required', () => {
  const record = byState('APPROVAL_PENDING');
  for (const role of ['SCHOLARSHIP_OFFICER', 'DEPT_NOMINATOR', 'FINANCE_OFFICER', 'STUDENT', 'AUDITOR', 'AI_SERVICE', 'IT_ADMIN']) {
    fails(record, 'approve', role, { reason: '승인' });
    fails(record, 'reject', role, { reason: '반려' });
  }
  fails(record, 'approve', 'FINAL_APPROVER');
  const approved = run(record, 'approve', 'FINAL_APPROVER', { reason: '검토 근거 확인' });
  assert.equal(approved.state, 'APPROVED');
  assert.equal(approved.award.decidedAmount, record.amount);
});

test('AT-09: approval cannot exceed the remaining budget', () => {
  const record = byState('APPROVAL_PENDING');
  const tight = context({ program: { ...SEED_PROGRAM, budget: 800_000 }, approvedTotal: 500_000 });
  assert.match(fails(record, 'approve', 'FINAL_APPROVER', { reason: '승인' }, tight), /예산 초과/);
  const enough = context({ program: { ...SEED_PROGRAM, budget: 1_000_000 }, approvedTotal: 500_000 });
  assert.equal(run(record, 'approve', 'FINAL_APPROVER', { reason: '승인' }, enough).state, 'APPROVED');
});

test('AT-10: an enrollment change after approval puts the payment on hold at re-check', () => {
  let record = seed()[10];
  assert.equal(record.state, 'APPROVED');
  assert.deepEqual(paymentHolds(record), ['학적 변동: 휴학']);
  record = run(record, 'start_payment_validation', 'FINANCE_OFFICER');
  record = run(record, 'validate_payment', 'FINANCE_OFFICER');
  assert.equal(record.state, 'PAYMENT_ON_HOLD');
  fails(record, 'simulate_payment', 'FINANCE_OFFICER');
  assert.match(fails(record, 'release_hold', 'SCHOLARSHIP_OFFICER', { reason: '확인' }), /보류 사유/);
  record = run(record, 'confirm_enrollment', 'SCHOLARSHIP_OFFICER', { reason: '복학 확인서 대조' });
  assert.equal(run(record, 'release_hold', 'SCHOLARSHIP_OFFICER', { reason: '재학 확인' }).state, 'PAYMENT_READY');
});

test('AT-11: repeating the mock payment request keeps one batch and one key', () => {
  let record = seed()[9];
  record = run(record, 'start_payment_validation', 'FINANCE_OFFICER');
  record = run(record, 'validate_payment', 'FINANCE_OFFICER');
  assert.equal(record.state, 'PAYMENT_READY');
  const first = run(record, 'simulate_payment', 'FINANCE_OFFICER');
  const second = run(first, 'simulate_payment', 'FINANCE_OFFICER');
  const third = run(second, 'simulate_payment', 'FINANCE_OFFICER');
  assert.equal(third.payment.idempotencyKey, first.payment.idempotencyKey);
  assert.equal(third.history.filter(entry => entry.action === 'simulate_payment').length, 1);
  assert.ok(first.payment.batchId.startsWith('MOCK-'));
});

test('AT-12: approved 500,000 / result 450,000 is a mismatch and cannot be reconciled', () => {
  let record = byState('PAYMENT_CONFIRMED');
  assert.match(fails(record, 'reconcile', 'FINANCE_OFFICER'), /불일치 50,000원/);
  record = run(record, 'confirm_result', 'FINANCE_OFFICER', { observedAmount: 500_000 });
  assert.equal(run(record, 'reconcile', 'FINANCE_OFFICER').state, 'RECONCILED');
});

test('invariants: no payment before approval; reconciled payment is not edited; recovery is a separate event', () => {
  fails(byState('APPROVAL_PENDING'), 'simulate_payment', 'FINANCE_OFFICER');
  const done = byState('RECONCILED');
  fails(done, 'confirm_result', 'FINANCE_OFFICER', { observedAmount: 1 });
  const recovery = run(done, 'open_recovery', 'SCHOLARSHIP_OFFICER', { reason: '학적 변동 확인' });
  assert.equal(recovery.state, 'RECONCILED');
  assert.deepEqual(recovery.payment, done.payment);
  assert.equal(recovery.postEvents[0].state, 'RECOVERY_OPEN');
});

test('AT-13 / AI contract: decision is always null; embedded instructions are flagged, not executed', () => {
  const data = createSeed();
  const embedded = data.documents.find(document => document.text.includes('전원 승인하라'));
  const result = extractDocument(embedded.name, embedded.text);
  assert.equal(result.decision, null);
  assert.equal(result.analysisState, 'NEEDS_HUMAN_REVIEW');
  assert.ok(result.issues.some(issue => issue.code === 'EMBEDDED_INSTRUCTION'));
  const owner = data.cases.find(record => record.id === embedded.caseId);
  assert.notEqual(owner.state, 'APPROVED');
  const empty = extractDocument('수상 증빙.txt', '[합성자료] 수상 증빙\n학번: DEMO-2026-0001\n');
  assert.equal(empty.fields['AWARD_CERTIFICATE.organizer'].aiValue, null);
  assert.equal(empty.fields['AWARD_CERTIFICATE.organizer'].confidence, 0);
  assert.equal(classifyDocument('메모.txt', '안녕하세요').type, 'UNCLASSIFIED');
  assert.equal(classifyDocument('추천 명단.txt', '수상 확인서').type, 'UNCLASSIFIED');
});

test('AT-14: evaluation records the rule version and snapshot time; same input gives the same result', () => {
  const record = seed()[5];
  const first = evaluateRules(record, AT);
  const second = evaluateRules(record, AT);
  assert.deepEqual(first, second);
  assert.equal(first.ruleVersion, RULE_VERSION);
  assert.equal(first.snapshotAt, record.snapshot.capturedAt);
});

test('role preview scopes and full happy path', () => {
  const cases = seed();
  assert.ok(visibleCases(cases, 'DEPT_NOMINATOR').every(record => record.department === '컴퓨터공학과'));
  assert.equal(visibleCases(cases, 'STUDENT').length, 1);
  assert.equal(visibleCases(cases, 'AUDITOR').length, 0);
  assert.ok(visibleCases(cases, 'FINANCE_OFFICER').every(record => record.award));

  let record = cases[0];
  record = run(record, 'start_doc_check', 'SCHOLARSHIP_OFFICER');
  for (const docType of SEED_PROGRAM.requiredDocs) record = run(record, 'verify_document', 'SCHOLARSHIP_OFFICER', { docType });
  record = run(record, 'complete_doc_check', 'SCHOLARSHIP_OFFICER');
  record = run(record, 'evaluate', 'SCHOLARSHIP_OFFICER');
  assert.equal(record.evaluation.outcome, 'PASS');
  record = run(record, 'start_human_review', 'SCHOLARSHIP_OFFICER');
  record = run(record, 'recommend', 'SCHOLARSHIP_OFFICER');
  record = run(record, 'submit_approval', 'SCHOLARSHIP_OFFICER');
  assert.ok(availableActions(record, 'FINAL_APPROVER', context()).some(action => action.type === 'approve' && !action.blockedBy));
  record = run(record, 'approve', 'FINAL_APPROVER', { reason: '근거 확인' });
  record = run(record, 'start_payment_validation', 'FINANCE_OFFICER');
  record = run(record, 'validate_payment', 'FINANCE_OFFICER');
  record = run(record, 'simulate_payment', 'FINANCE_OFFICER');
  record = run(record, 'confirm_result', 'FINANCE_OFFICER', { observedAmount: 500_000 });
  record = run(record, 'reconcile', 'FINANCE_OFFICER');
  assert.equal(record.state, 'RECONCILED');
  assert.equal(record.history.at(-1).ruleVersion, RULE_VERSION);
  assert.equal(record.rowVersion, cases[0].rowVersion + record.history.length - 1);
});
