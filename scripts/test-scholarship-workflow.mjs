import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  RULE_VERSION, ACTIONS, createWorkflowCases, getMissingDocuments, getExceptions,
  getRoleCases, getStudentView, getNextActions, getPaymentChecklist, applyAction,
} from '../apps/web/src/lib/scholarship-workflow.ts';

const at = '2026-11-04T10:00:00+09:00';
const act = (record, type, role, extra = {}) => applyAction(record, { type, reason: '합성자료 대조 근거 기록', at, ...extra }, role);
const must = (result) => { assert.equal(result.ok, true, result.error); return result.record; };

test('five synthetic scenarios expose missing evidence, academic mismatch, duplicate benefits, approval and amount mismatch', () => {
  const cases = createWorkflowCases();
  assert.equal(cases.length, 5);
  assert.deepEqual(getMissingDocuments(cases[0]), ['수상 증빙']);
  assert.deepEqual(getExceptions(cases[1]).map((item) => item.code), ['enrollment']);
  assert.deepEqual(getExceptions(cases[2]).map((item) => item.code), ['duplicate', 'source']);
  assert.equal(cases[3].stage, 'approval_requested');
  assert.equal(cases[4].approvedAmount, 500000);
  assert.deepEqual(getExceptions(cases[4]).map((item) => item.code), ['amount']);
  assert.ok(cases.every((record) => record.studentKey.startsWith('DEMO-')));
  assert.ok(cases.every((record) => record.history.every((entry) => entry.ruleVersion === RULE_VERSION)));
});

test('preview scoping separates the synthetic student, department and approved payment queue', () => {
  const cases = createWorkflowCases();
  assert.deepEqual(getRoleCases(cases, 'student').map((record) => record.id), ['SCH-001']);
  assert.equal(getRoleCases(cases, 'student', 'unknown').length, 0);
  assert.deepEqual(getRoleCases(cases, 'department').map((record) => record.id), ['SCH-001', 'SCH-002', 'SCH-004', 'SCH-005']);
  assert.deepEqual(getRoleCases(cases, 'payment').map((record) => record.id), ['SCH-005']);
  const safeView = getStudentView(cases[0]);
  for (const field of ['checks', 'notes', 'fund', 'history', 'studentKey']) assert.equal(field in safeView, false);
  safeView.submittedDocs.push('외부 변경');
  assert.equal(cases[0].submittedDocs.includes('외부 변경'), false);
});

test('only explicitly linked evidence completes a checklist; unreviewed or missing evidence cannot request approval', () => {
  let record = createWorkflowCases()[0];
  const original = structuredClone(record);
  assert.equal(act(record, 'start_review', 'scholarship').ok, false);
  record = must(act(record, 'request_supplement', 'scholarship'));
  assert.equal(act(record, 'submit_documents', 'student').ok, false);
  assert.equal(act(record, 'submit_documents', 'student', { documents: ['무관한 파일'] }).ok, false);
  record = must(act(record, 'submit_documents', 'student', { documents: ['수상 증빙'] }));
  assert.equal(record.stage, 'supplement');
  record = must(act(record, 'start_review', 'scholarship'));
  record = must(act(record, 'request_approval', 'scholarship'));
  assert.equal(record.stage, 'approval_requested');
  assert.deepEqual(original.submittedDocs, ['추천 명단', '지급요청서']);
  assert.equal(record.history.length, original.history.length + 4);
});

test('each flagged review requires separate manual reason; blind approval remains blocked', () => {
  let record = createWorkflowCases()[2];
  assert.equal(act(record, 'request_approval', 'scholarship').ok, false);
  const denied = applyAction(record, { type: 'confirm_duplicate', reason: '  ' }, 'scholarship');
  assert.equal(denied.ok, false);
  assert.equal(denied.record, record);
  record = must(act(record, 'confirm_duplicate', 'scholarship'));
  assert.equal(act(record, 'request_approval', 'scholarship').ok, false);
  record = must(act(record, 'confirm_source', 'scholarship'));
  record = must(act(record, 'request_approval', 'scholarship'));
  const inconsistent = { ...record, checks: { ...record.checks, enrollmentMismatch: true } };
  assert.equal(act(inconsistent, 'approve', 'approver').ok, false);
  assert.equal(record.checks.sourceTimestamp, at);
});

test('only approver role can approve or reject; unapproved cases cannot request payment', () => {
  const record = createWorkflowCases()[3];
  for (const role of ['student', 'department', 'scholarship', 'payment', 'auditor']) {
    assert.equal(act(record, 'approve', role).ok, false);
    assert.equal(act(record, 'reject', role).ok, false);
    assert.equal(act(record, 'request_payment', role).ok, false);
  }
  assert.equal(must(act(record, 'approve', 'approver')).approvedAmount, record.amount);
  assert.equal(must(act(record, 'reject', 'approver')).stage, 'rejected');
  assert.equal(act({ ...record, submittedDocs: [] }, 'approve', 'approver').ok, false);
  assert.equal(record.approvedAmount, null);
});

test('payment correction is explicit and invalidates checklist; method-specific checks precede request', () => {
  let record = createWorkflowCases()[4];
  assert.equal(act(record, 'verify_payment', 'payment').ok, false);
  assert.equal(act(record, 'request_payment', 'payment').ok, false);
  record = must(act(record, 'correct_payment', 'payment'));
  assert.equal(record.paymentAmount, 500000);
  assert.equal(act(record, 'request_payment', 'payment').ok, false);
  assert.match(getPaymentChecklist(record).find((item) => item.id === 'recipient').label, /본인 계좌/);
  assert.match(getPaymentChecklist({ ...record, paymentMethod: 'loan' }).find((item) => item.id === 'recipient').label, /대출 잔액/);
  assert.match(getPaymentChecklist({ ...record, paymentMethod: 'tuition' }).find((item) => item.id === 'recipient').label, /등록금 잔액/);
  record = must(act(record, 'verify_payment', 'payment'));
  assert.ok(getPaymentChecklist(record).every((item) => item.checked));
  record = must(act(record, 'request_payment', 'payment'));
  assert.equal(record.stage, 'payment_requested');
});

test('evidence removed after approval blocks first payment even when payment checklist was already confirmed', () => {
  let record = must(act(createWorkflowCases()[3], 'approve', 'approver'));
  record = must(act(record, 'verify_payment', 'payment'));
  // The document workspace can trash or unlink an original after approval.
  const missingOriginal = { ...record, submittedDocs: record.submittedDocs.filter((name) => name !== '수상 증빙') };
  assert.equal(act(missingOriginal, 'verify_payment', 'payment').ok, false);
  const request = act(missingOriginal, 'request_payment', 'payment');
  assert.equal(request.ok, false);
  assert.equal(request.record, missingOriginal);
  assert.equal(getPaymentChecklist(missingOriginal).find((item) => item.id === 'evidence').checked, false);
  assert.equal(getNextActions(missingOriginal, 'payment').find((action) => action.type === 'request_payment').enabled, false);
  // Restoring the original restores eligibility for the local request guard.
  const sent = must(act(record, 'request_payment', 'payment'));
  const missingAfterRequest = { ...sent, submittedDocs: [] };
  // Existing request/result reconciliation remains possible without issuing a second request.
  assert.equal(must(act(missingAfterRequest, 'request_payment', 'payment')), missingAfterRequest);
  const received = must(act(missingAfterRequest, 'receive_result', 'payment'));
  assert.equal(received.requestId, sent.requestId);
  assert.equal(received.externalResult.requestId, sent.requestId);
  assert.equal(must(act(received, 'receive_result', 'payment')), received);
});

test('request and result retries use one stable ID without duplicated effects or history', () => {
  let record = must(act(createWorkflowCases()[3], 'approve', 'approver'));
  record = must(act(record, 'verify_payment', 'payment'));
  record = must(act(record, 'request_payment', 'payment'));
  const requestId = record.requestId;
  const requestHistory = record.history.length;
  record = must(act(record, 'request_payment', 'payment'));
  assert.equal(record.requestId, requestId);
  assert.equal(record.history.length, requestHistory);
  record = must(act(record, 'receive_result', 'payment'));
  assert.equal(record.externalResult.requestId, requestId);
  const resultHistory = record.history.length;
  record = must(act(record, 'receive_result', 'payment'));
  record = must(act(record, 'request_payment', 'payment'));
  assert.equal(record.history.length, resultHistory);
  assert.equal(act(record, 'receive_result', 'payment', { resultStatus: 'failed' }).ok, false);
  record = must(act(record, 'close', 'scholarship'));
  assert.equal(record.stage, 'closed');
  assert.equal(act(record, 'request_payment', 'payment').ok, false);
});

test('failed or held result cannot close or trigger a second request; recovery is a record only', () => {
  for (const resultStatus of ['failed', 'held']) {
    let record = must(act(createWorkflowCases()[3], 'approve', 'approver'));
    record = must(act(record, 'verify_payment', 'payment'));
    record = must(act(record, 'request_payment', 'payment'));
    record = must(act(record, 'receive_result', 'payment', { resultStatus }));
    assert.equal(act(record, 'close', 'scholarship').ok, false);
    assert.equal(act(record, 'request_recovery', 'scholarship').ok, false);
    const replay = must(act(record, 'request_payment', 'payment'));
    assert.equal(replay, record);
    assert.equal(replay.externalResult.status, resultStatus);
  }
  let record = must(act(createWorkflowCases()[3], 'approve', 'approver'));
  record = must(act(record, 'verify_payment', 'payment'));
  record = must(act(record, 'request_payment', 'payment'));
  record = must(act(record, 'receive_result', 'payment'));
  record = must(act(record, 'request_recovery', 'scholarship'));
  assert.equal(record.stage, 'recovery');
  assert.equal(record.externalResult.status, 'success');
});

test('hold resumes exact prior stage; cancellation and rejected actions do not corrupt history', () => {
  const initial = createWorkflowCases()[3];
  let record = must(act(initial, 'hold', 'scholarship'));
  assert.equal(record.stage, 'held');
  assert.equal(act(record, 'approve', 'approver').ok, false);
  record = must(act(record, 'resume', 'scholarship'));
  assert.equal(record.stage, initial.stage);
  const denied = act(record, 'add_note', 'auditor');
  assert.equal(denied.ok, false);
  assert.equal(denied.record, record);
  assert.equal(must(act(createWorkflowCases()[0], 'cancel', 'department')).stage, 'cancelled');
  assert.equal(ACTIONS.filter((action) => action.type === 'approve')[0].roles.join(), 'approver');
  assert.equal(getNextActions(initial, 'scholarship').some((action) => action.type === 'approve'), false);
});
