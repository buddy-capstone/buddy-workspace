import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyUpload, extensionOf, formatBytes, nextVersion, validateFile, MAX_FILE_BYTES } from '../apps/web/src/lib/documents.ts';
import { followUps } from '../apps/web/src/lib/scholarship/followups.ts';
import { createSeed } from '../apps/web/src/lib/scholarship/seed.ts';
import { HUMAN_ROLES, ROLES, AI_PERMISSIONS, roleInfo } from '../apps/web/src/lib/core/roles.ts';

test('uploads: type, empty and size limits are enforced', () => {
  assert.equal(validateFile('명단.txt', 10), null);
  assert.match(validateFile('virus.exe', 10), /지원하지 않는 형식/);
  assert.match(validateFile('빈파일.pdf', 0), /빈 파일/);
  assert.match(validateFile('큰파일.pdf', MAX_FILE_BYTES + 1), /20 MB/);
  assert.equal(extensionOf('보고서.FINAL.PDF'), 'pdf');
  assert.equal(formatBytes(2048), '2.0 KB');
});

test('versions: a same-named file in the same place becomes the next version', () => {
  const { documents } = createSeed();
  const first = documents[0];
  const scope = { folderId: first.folderId, caseId: first.caseId };
  assert.equal(nextVersion(first.name, scope, documents).version, 2);
  assert.equal(nextVersion(first.name, { ...scope, caseId: 'other' }, documents).version, 1);
  assert.equal(nextVersion('새 문서.txt', scope, documents).version, 1);
});

test('classification: unclear scholarship files stay unclassified; general work files are general', () => {
  assert.equal(classifyUpload('메모.txt', '안녕하세요', true).kind, 'UNCLASSIFIED');
  assert.equal(classifyUpload('메모.txt', '안녕하세요', false).kind, 'GENERAL');
  assert.equal(classifyUpload('추천 명단.txt', '추천 명단 본문', true).kind, 'NOMINATION_LIST');
});

test('follow-up cards: no personal detail in titles, stable ids, closed by the next step', () => {
  const record = createSeed().cases[0];
  const now = '2026-11-12T10:00:00+09:00';
  const asked = followUps({ ...record, state: 'NEEDS_CORRECTION' }, 'request_correction', 'work-1', '2026-11-12', now);
  assert.equal(asked.open[0].id, `task-sys-${record.id}-correction`);
  assert.equal(asked.open[0].title, `보완 서류 제출 · ${record.id}`);
  assert.ok(!asked.open[0].title.includes(record.studentAlias) && !asked.open[0].title.includes(record.studentNo));
  assert.equal(asked.open[0].dueDate, '2026-11-19');
  const again = followUps({ ...record, state: 'NEEDS_CORRECTION' }, 'request_correction', 'work-1', '2026-11-12', now);
  assert.equal(again.open[0].id, asked.open[0].id);
  const back = followUps({ ...record, state: 'RESUBMITTED' }, 'resubmit', 'work-1', '2026-11-12', now);
  assert.deepEqual(back.closeIds, [asked.open[0].id]);
  const ok = followUps({ ...record, state: 'PAYMENT_READY' }, 'validate_payment', 'work-1', '2026-11-12', now);
  assert.equal(ok.open.length, 0);
});

test('roles: ten codes; AI is not a seat; forbidden AI actions cannot be adjusted', () => {
  assert.equal(ROLES.length, 10);
  assert.ok(!HUMAN_ROLES.some(role => role.code === 'AI_SERVICE'));
  assert.deepEqual(roleInfo('AUDITOR').views, ['audit', 'settings']);
  assert.ok(!roleInfo('IT_ADMIN').views.includes('documents'));
  const never = AI_PERMISSIONS.filter(item => item.level === 'never');
  assert.equal(never.length, 5);
  assert.ok(never.every(item => !item.adjustable));
});
