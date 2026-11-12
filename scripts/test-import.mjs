import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildImportedCases, correctionDraft, previewNominations, reviewSummary, IMPORT_TEMPLATE } from '../apps/web/src/lib/scholarship/import.ts';
import { missingDocs } from '../apps/web/src/lib/scholarship/model.ts';
import { createSeed, SEED_PROGRAM } from '../apps/web/src/lib/scholarship/seed.ts';

const AT = '2026-11-12T10:00:00+09:00';
const DOC = { id: 'doc-import-1', version: 1 };

test('import preview: every row gets a status before anything is created', () => {
  const { cases } = createSeed();
  const csv = [
    '학번,이름,학과,금액',
    'DEMO-2026-0101,예시 학생 가,컴퓨터공학과,500000',
    'DEMO-2026-0001,예시 학생 A,컴퓨터공학과,500000',
    'DEMO-2026-0101,예시 학생 가,컴퓨터공학과,500000',
    '20261234,실제처럼 보이는 학번,컴퓨터공학과,500000',
    'DEMO-2026-0103,예시 학생 다,컴퓨터공학과,-1',
    'DEMO-2026-0104,"예시, 학생 라",디자인학과,"1,000,000원"',
  ].join('\n');
  const preview = previewNominations(csv, cases, SEED_PROGRAM);
  assert.equal(preview.error, null);
  assert.deepEqual(preview.rows.map(row => row.status), ['new', 'duplicate', 'duplicate', 'error', 'error', 'new']);
  assert.deepEqual(preview.counts, { new: 2, duplicate: 2, error: 2 });
  assert.match(preview.rows[3].message, /가상 학번/);
  assert.equal(preview.rows[5].alias, '예시, 학생 라');
  assert.equal(preview.rows[5].amount, 1_000_000);
});

test('import preview: missing columns, empty input and department scope', () => {
  const { cases } = createSeed();
  assert.match(previewNominations('', cases, SEED_PROGRAM).error, /비어/);
  assert.match(previewNominations('이름,금액\n가,1', cases, SEED_PROGRAM).error, /학번/);
  const scoped = previewNominations('학번,이름,학과,금액\nDEMO-2026-0201,가,디자인학과,500000\nDEMO-2026-0202,나,,500000', cases, SEED_PROGRAM, '컴퓨터공학과');
  assert.equal(scoped.rows[0].status, 'error');
  assert.equal(scoped.rows[1].status, 'new');
  assert.equal(scoped.rows[1].department, '컴퓨터공학과');
});

test('AT-08: importing the same list twice creates nothing the second time', () => {
  const { cases } = createSeed();
  const first = previewNominations(IMPORT_TEMPLATE, cases, SEED_PROGRAM);
  const created = buildImportedCases(first, SEED_PROGRAM, cases.length, DOC, AT);
  assert.equal(created.length, 2);
  assert.deepEqual(created.map(record => record.id), ['APP-2026-015', 'APP-2026-016']);
  assert.ok(created.every(record => record.state === 'SUBMITTED' && record.evidence.NOMINATION_LIST.documentId === DOC.id));
  assert.deepEqual(missingDocs(created[0], SEED_PROGRAM), ['AWARD_CERTIFICATE', 'PAYMENT_REQUEST']);
  assert.equal(created[0].fields['NOMINATION_LIST.student_no'].aiValue, 'DEMO-2026-0101');
  const second = previewNominations(IMPORT_TEMPLATE, [...cases, ...created], SEED_PROGRAM);
  assert.deepEqual(second.counts, { new: 0, duplicate: 2, error: 0 });
  assert.equal(buildImportedCases(second, SEED_PROGRAM, cases.length + 2, DOC, AT).length, 0);
});

test('drafts: review summary states facts without a verdict; correction draft lists what is missing', () => {
  const { cases } = createSeed();
  const pending = cases.find(record => record.state === 'APPROVAL_PENDING');
  const summary = reviewSummary(pending, SEED_PROGRAM).join('\n');
  assert.match(summary, /서류 3\/3건/);
  assert.match(summary, /DEMO_2026_2_v1/);
  assert.ok(!/승인|부적격|탈락|적격/.test(summary.replace(/추천 승인/g, '')));
  assert.equal(correctionDraft(cases[1], SEED_PROGRAM, '2026-11-19'), '수상 증빙 누락. 2026-11-19까지 제출 요청.');
});
