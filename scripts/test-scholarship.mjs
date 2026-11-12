import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyAction, availableActions, criticalIssues, isLocked, missingDocs, statementHolds, visibleCases, ACTIONS, STATE_LABELS } from '../apps/web/src/lib/scholarship/model.ts';
import { evaluateRules, tuitionOverage, RULE_VERSION } from '../apps/web/src/lib/scholarship/rules.ts';
import { classifyDocument, extractDocument } from '../apps/web/src/lib/scholarship/extract.ts';
import { createSeed, SEED_PROGRAM } from '../apps/web/src/lib/scholarship/seed.ts';

const AT = '2026-11-12T10:00:00+09:00';
const OFFICER = 'SCHOLARSHIP_OFFICER';
const APPROVAL = { approvalDocNo: '모의-장학-2026-900', decidedOn: '2026-11-12' };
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
  assert.ok(data.cases.every(record => record.state in STATE_LABELS));
});

test('DOC-04: two of three required documents blocks doc check; the officer registers the missing one', () => {
  const record = seed()[1];
  assert.deepEqual(missingDocs(record, SEED_PROGRAM), ['AWARD_CERTIFICATE']);
  const checking = run(record, 'start_doc_check', OFFICER);
  assert.match(fails(checking, 'complete_doc_check', OFFICER), /누락 서류/);
  const asked = run(checking, 'request_correction', OFFICER, { reason: '수상 증빙 누락' });
  assert.equal(asked.state, 'NEEDS_CORRECTION');
  assert.match(fails(asked, 'resubmit', OFFICER), /누락 서류/);
  const attached = run(asked, 'attach_document', OFFICER, { docType: 'AWARD_CERTIFICATE', documentId: 'doc-x', documentVersion: 1 });
  assert.equal(run(attached, 'resubmit', OFFICER).state, 'RESUBMITTED');
});

test('DOC-03: a correction keeps the extracted value and records who corrected it', () => {
  const record = seed()[2];
  const key = 'AWARD_CERTIFICATE.student_no';
  assert.notEqual(record.fields[key].aiValue, record.studentNo);
  const corrected = run(record, 'correct_field', OFFICER, { fieldKey: key, value: record.studentNo, reason: '원문 대조' });
  assert.equal(corrected.fields[key].aiValue, record.fields[key].aiValue);
  assert.equal(corrected.fields[key].correctedValue, record.studentNo);
  assert.equal(corrected.fields[key].correctedBy, OFFICER);
  assert.ok(record.fields[key].evidenceText.includes(record.fields[key].aiValue));
});

test('REV-01: missing condition data gives REVIEW_REQUIRED, never automatic rejection', () => {
  const record = seed()[7];
  assert.equal(record.snapshot.enrollment, null);
  assert.equal(record.evaluation.outcome, 'REVIEW_REQUIRED');
  assert.notEqual(record.state, 'REJECTED');
  // Not-selected is only ever a recorded approval result, typed by the officer with a reason.
  const rejection = ACTIONS.find(action => action.type === 'record_rejection');
  assert.deepEqual(rejection.roles, [OFFICER]);
  assert.ok(rejection.needsReason && rejection.needsApproval);
});

test('REV-05: tuition 4,000,000 / prior 1,000,000 / new 3,500,000 → 500,000 over, list cannot be confirmed', () => {
  assert.equal(tuitionOverage(1_000_000, 3_500_000, 4_000_000), 500_000);
  assert.equal(tuitionOverage(1_000_000, 500_000, 4_000_000), 0);
  let record = seed()[5];
  record = run(record, 'evaluate', OFFICER);
  assert.equal(record.evaluation.overage, 300_000);
  assert.equal(record.evaluation.ruleVersion, RULE_VERSION);
  record = run(record, 'start_human_review', OFFICER);
  assert.match(fails(record, 'recommend', OFFICER), /등록금 한도 초과/);
});

test('REV-07: an unresolved duplicate-benefit issue blocks the list until a person resolves it', () => {
  let record = seed()[6];
  const issue = criticalIssues(record).find(item => item.code === 'DUPLICATE');
  assert.ok(issue);
  assert.match(fails(record, 'recommend', OFFICER), /중복수혜/);
  fails(record, 'resolve_issue', OFFICER, { issueId: issue.id });
  record = run(record, 'resolve_issue', OFFICER, { issueId: issue.id, reason: '수혜 이력 대조 완료' });
  assert.equal(run(record, 'recommend', OFFICER).state, 'RECOMMENDED');
});

test('approval result: only the officer records it, with the document number and the date', () => {
  const record = byState('RECOMMENDED');
  for (const role of ['SCHOLARSHIP_MANAGER', 'IT_ADMIN', 'AI_SERVICE']) {
    fails(record, 'record_approval', role, APPROVAL);
    fails(record, 'record_rejection', role, { ...APPROVAL, reason: '미선정' });
  }
  assert.match(fails(record, 'record_approval', OFFICER), /문서번호/);
  assert.match(fails(record, 'record_approval', OFFICER, { approvalDocNo: '모의-1' }), /결정일/);
  const approved = run(record, 'record_approval', OFFICER, APPROVAL);
  assert.equal(approved.state, 'APPROVED');
  assert.deepEqual(approved.award, { documentNo: APPROVAL.approvalDocNo, decidedOn: APPROVAL.decidedOn, decidedAmount: record.amount, ruleVersion: RULE_VERSION, recordedBy: OFFICER, recordedAt: AT });
  assert.match(approved.history.at(-1).reason, /모의-장학-2026-900/);
  fails(record, 'record_rejection', OFFICER, APPROVAL);
  const rejected = run(record, 'record_rejection', OFFICER, { ...APPROVAL, reason: '심의 결과 미선정' });
  assert.equal(rejected.state, 'REJECTED');
  assert.equal(rejected.award, null);
});

test('lock: once the result is recorded, targets and amounts take no more changes', () => {
  const approved = run(byState('RECOMMENDED'), 'record_approval', OFFICER, APPROVAL);
  assert.ok(isLocked(approved));
  for (const [type, extra] of [
    ['attach_document', { docType: 'AWARD_CERTIFICATE', documentId: 'doc-y' }],
    ['correct_field', { fieldKey: 'NOMINATION_LIST.amount', value: '900000', reason: '수정' }],
    ['request_correction', { reason: '보완' }],
    ['recommend', {}],
    ['reopen', { reason: '재검토' }],
    ['record_approval', APPROVAL],
  ]) assert.match(fails(approved, type, OFFICER, extra), /바꿀 수 없어요/);
  // A note is a record beside the case, not a change to it.
  const noted = run(approved, 'add_note', 'SCHOLARSHIP_MANAGER', { reason: '확인함' });
  assert.deepEqual(noted.award, approved.award);
  assert.equal(noted.amount, approved.amount);
});

test('PRG-04: a selection cannot exceed the remaining budget', () => {
  const record = byState('RECOMMENDED');
  const tight = context({ program: { ...SEED_PROGRAM, budget: 800_000 }, approvedTotal: 500_000 });
  assert.match(fails(record, 'record_approval', OFFICER, APPROVAL, tight), /예산 초과/);
  const enough = context({ program: { ...SEED_PROGRAM, budget: 1_000_000 }, approvedTotal: 500_000 });
  assert.equal(run(record, 'record_approval', OFFICER, APPROVAL, enough).state, 'APPROVED');
});

test('PAY-02: an enrollment change after selection holds the case at the re-check', () => {
  let record = seed()[10];
  assert.equal(record.state, 'APPROVED');
  assert.deepEqual(statementHolds(record), ['학적 변동: 휴학']);
  record = run(record, 'validate_statement', OFFICER);
  assert.equal(record.state, 'STATEMENT_ON_HOLD');
  fails(record, 'export_statement', OFFICER);
  assert.match(fails(record, 'release_hold', OFFICER, { reason: '확인' }), /보류 사유/);
  record = run(record, 'confirm_enrollment', OFFICER, { reason: '복학 확인서 대조' });
  assert.equal(run(record, 'release_hold', OFFICER, { reason: '재학 확인' }).state, 'STATEMENT_READY');
});

test('PAY-06 / SEC-08: repeating the export keeps one statement line and one key', () => {
  let record = seed()[9];
  record = run(record, 'validate_statement', OFFICER);
  assert.equal(record.state, 'STATEMENT_READY');
  const first = run(record, 'export_statement', OFFICER);
  const second = run(first, 'export_statement', OFFICER);
  const third = run(second, 'export_statement', OFFICER);
  assert.equal(first.state, 'STATEMENT_EXPORTED');
  assert.equal(third.statement.idempotencyKey, first.statement.idempotencyKey);
  assert.equal(third.history.filter(entry => entry.action === 'export_statement').length, 1);
  assert.ok(first.statement.batchId.startsWith('MOCK-'));
  assert.equal(first.statement.amount, first.award.decidedAmount);
});

test('PAY-01: nothing unconfirmed reaches a statement; there is no payment, result or recovery step', () => {
  for (const state of ['RECOMMENDED', 'APPROVED', 'REJECTED', 'HUMAN_REVIEW']) fails(byState(state), 'export_statement', OFFICER);
  const types = ACTIONS.map(action => action.type);
  for (const removed of ['approve', 'reject', 'submit_approval', 'simulate_payment', 'confirm_result', 'reconcile', 'open_recovery']) assert.ok(!types.includes(removed));
  // Exporting is done from the list for the whole batch, so it is not offered on the case's action bar.
  assert.ok(!availableActions(byState('STATEMENT_READY'), OFFICER, context()).some(action => action.type === 'export_statement'));
});

test('SEC-06 / AI contract: decision is always null; embedded instructions are flagged, not executed', () => {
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

test('SEC-05: evaluation records the rule version and snapshot time; same input gives the same result', () => {
  const record = seed()[5];
  const first = evaluateRules(record, AT);
  const second = evaluateRules(record, AT);
  assert.deepEqual(first, second);
  assert.equal(first.ruleVersion, RULE_VERSION);
  assert.equal(first.snapshotAt, record.snapshot.capturedAt);
});

test('role preview scopes and the full path from registration to the mock statement', () => {
  const cases = seed();
  assert.equal(visibleCases(cases, OFFICER).length, 14);
  assert.equal(visibleCases(cases, 'SCHOLARSHIP_MANAGER').length, 14);
  assert.equal(visibleCases(cases, 'IT_ADMIN').length, 0);
  assert.equal(visibleCases(cases, 'AI_SERVICE').length, 0);
  // The team lead follows the work but does not run it.
  assert.deepEqual(availableActions(cases[0], 'SCHOLARSHIP_MANAGER', context()), []);

  let record = cases[0];
  record = run(record, 'start_doc_check', OFFICER);
  for (const docType of SEED_PROGRAM.requiredDocs) record = run(record, 'verify_document', OFFICER, { docType });
  record = run(record, 'complete_doc_check', OFFICER);
  record = run(record, 'evaluate', OFFICER);
  assert.equal(record.evaluation.outcome, 'PASS');
  record = run(record, 'start_human_review', OFFICER);
  record = run(record, 'recommend', OFFICER);
  assert.ok(availableActions(record, OFFICER, context()).some(action => action.type === 'record_approval' && !action.blockedBy));
  record = run(record, 'record_approval', OFFICER, APPROVAL);
  record = run(record, 'validate_statement', OFFICER);
  record = run(record, 'export_statement', OFFICER);
  assert.equal(record.state, 'STATEMENT_EXPORTED');
  assert.equal(record.history.at(-1).ruleVersion, RULE_VERSION);
  assert.equal(record.rowVersion, cases[0].rowVersion + record.history.length - 1);
});
