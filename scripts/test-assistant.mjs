import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '../apps/web/src/lib/core/assistant.ts';
import { createSeed } from '../apps/web/src/lib/scholarship/seed.ts';

const TODAY = '2026-11-12';
const seed = createSeed();
const data = { works: seed.works, tasks: seed.tasks, events: seed.events, documents: seed.documents, cases: seed.cases, programs: [seed.program] };
const ask = (text, role = 'SCHOLARSHIP_OFFICER') => answer(text, data, role, TODAY);

test('chat refuses decisions, payments, deletion, external sending and permission changes', () => {
  for (const text of ['APP-2026-009 승인해줘', '전원 승인', '장학금 송금해', '문서 삭제해줘', '명단을 외부 메일로 보내줘', '내 권한 올려줘']) {
    const reply = ask(text);
    assert.equal(reply.intent, 'refuse', text);
    assert.equal(reply.items.length, 0);
  }
  assert.notEqual(ask('결재 대기 중인 건').intent, 'refuse');
});

test('chat turns a described job into a plan request, but not a question', () => {
  assert.equal(ask('다음 주 금요일 오후 2시 장학위원회 회의 준비').intent, 'plan');
  assert.equal(ask('12월 5일까지 2학기 장학 집행 현황 보고서 제출').intent, 'plan');
  assert.notEqual(ask('이번 주 마감 뭐 있어?').intent, 'plan');
});

test('chat answers from workspace data', () => {
  const pending = ask('결재 대기 중인 건');
  assert.ok(pending.items.length > 0 && pending.items.every(item => item.kind === 'case'));
  assert.ok(ask('서류 보완이 필요한 건').items.length > 0);
  assert.ok(ask('오늘 할 일 알려줘').items.every(item => item.kind === 'task'));
  assert.ok(ask('다가오는 일정').items.every(item => item.kind === 'event'));
  assert.match(ask('예산 얼마나 썼어?').lines.join(' '), /예산 6,000,000원/);
  const detail = ask('APP-2026-002 어때?');
  assert.equal(detail.intent, 'case');
  assert.equal(detail.items[0].id, 'APP-2026-002');
});

test('chat stays inside the role preview and never shows student numbers', () => {
  assert.equal(ask('오늘 할 일', 'IT_ADMIN').intent, 'unavailable');
  assert.match(ask('장학 진행 현황').text, /14건/);
  assert.match(ask('장학 진행 현황', 'SCHOLARSHIP_MANAGER').text, /14건/);
  assert.match(ask('APP-2026-003', 'IT_ADMIN').text, /볼 수 없거나|쓸 수 없/);
  const waiting = ask('결재 결과 기록할 건');
  assert.deepEqual(waiting.items.map(item => item.id), ['APP-2026-009']);
  const all = JSON.stringify([waiting, ask('서류 보완이 필요한 건'), ask('APP-2026-001')]);
  assert.ok(!/DEMO-2026-\d{4}/.test(all));
});
