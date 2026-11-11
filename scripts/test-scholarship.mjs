import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyDocument, applicantFrom, createDemoDocuments, missingFor,
  answerDocumentQuestion, prepareUpload, MAX_FILE_BYTES,
} from '../apps/web/src/lib/scholarship-documents.ts';

test('classification uses file name first, indexes text, and leaves ambiguity for review', () => {
  assert.equal(classifyDocument('장학금 신청서.pdf', '재학증명서 첨부').category, '신청서');
  assert.equal(classifyDocument('서류.txt', '재학증명서\n접수번호: TEST-001').category, '재학증명서');
  assert.equal(classifyDocument('서류.txt', '재학증명서와 성적증명서').category, '기타');
  assert.equal(classifyDocument('모르는 문서.pdf', '').category, '기타');
});

test('only explicit application identifiers link records', () => {
  assert.equal(applicantFrom('학생 개인정보.txt', '접수번호: SYNTH-014'), 'SYNTH-014');
  assert.equal(applicantFrom('샘플-001_신청서.txt', ''), '샘플-001');
  assert.equal(applicantFrom('홍길동_신청서.txt', ''), '');
  assert.equal(applicantFrom('SCH-001_수상 증빙.pdf', ''), 'SCH-001');
});

test('workflow evidence and document chat share the recommendation checklist', () => {
  const docs = createDemoDocuments().slice(0, 2).map((doc, index) => ({ ...doc, applicant: 'SCH-001', category: index ? '지급요청서' : '추천 명단' }));
  assert.deepEqual(missingFor('SCH-001', docs), ['수상 증빙']);
  assert.match(answerDocumentQuestion('누락 서류', docs, docs[0].id).text, /SCH-001: 수상 증빙 미접수/);
  assert.equal(classifyDocument('수상 증빙.pdf', '').category, '수상 증빙');
  assert.equal(classifyDocument('추천명단.xlsx', '').category, '추천 명단');
  assert.equal(classifyDocument('지급요청서.hwp', '').category, '지급요청서');
});

test('missing-document comparison ignores trash and never implies eligibility', () => {
  const docs = createDemoDocuments();
  assert.deepEqual(missingFor('샘플-001', docs), []);
  assert.deepEqual(missingFor('샘플-002', docs), ['재학증명서', '성적증명서']);
  docs.find(doc => doc.applicant === '샘플-001' && doc.category === '성적증명서').deletedAt = '2026-11-04';
  assert.deepEqual(missingFor('샘플-001', docs), ['성적증명서']);
  const reply = answerDocumentQuestion('누락 서류', docs, null);
  assert.match(reply.text, /지급 승인은 판단하지/);
});

test('uploads retain complete original bytes, deduplicate by content, and reject invalid files', async () => {
  const content = '합성 테스트\n재학증명서\n접수번호: SYNTH-014';
  const document = await prepareUpload(new File([content], '서류.txt', { type: 'text/plain' }));
  assert.equal(document.category, '재학증명서');
  assert.equal(await document.blob.text(), content);
  assert.equal(document.applicant, 'SYNTH-014');
  const renamed = await prepareUpload(new File([content], '다른이름.txt'));
  assert.equal(document.hash, renamed.hash);
  await assert.rejects(prepareUpload(new File(['<script>test</script>'], 'unsafe.html')), /지원하지/);
  await assert.rejects(prepareUpload(new File([], 'empty.txt')), /비어/);
  await assert.rejects(prepareUpload(new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'large.pdf')), /20 MB/);
});

test('non-text chat never fabricates extracted content and stale attachments are explicit', async () => {
  const document = await prepareUpload(new File(['synthetic non-text payload'], '성적증명서.pdf'));
  assert.equal(document.text, '');
  assert.match(answerDocumentQuestion('요약해줘', [document], document.id).text, /본문을 읽지 않았/);
  document.deletedAt = '2026-11-04';
  assert.match(answerDocumentQuestion('요약해줘', [document], document.id).text, /휴지통/);
  assert.equal(answerDocumentQuestion('요약해줘', [document], document.id).sources.length, 0);
});

test('unknown questions explain local capabilities and quotes preserve the source', () => {
  const docs = createDemoDocuments();
  assert.match(answerDocumentQuestion('내일 날씨는?', docs, null).text, /AI 모델 미연결/);
  const reply = answerDocumentQuestion('요약해줘', docs, docs[0].id);
  assert.match(reply.text, /본문 발췌/);
  assert.match(reply.text, /접수번호: 샘플-001/);
  assert.deepEqual(reply.sources.map(source => source.id), [docs[0].id]);
});
