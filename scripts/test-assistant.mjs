import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '../apps/web/src/lib/core/assistant.ts';
import { createSeed, DEMO_DATE } from '../apps/web/src/lib/core/seed.ts';

const TODAY = DEMO_DATE;
const seed = createSeed();
const data = { works: seed.works, tasks: seed.tasks, events: seed.events, documents: seed.documents };
const ask = (text, role = 'SCHOLARSHIP_OFFICER') => answer(text, data, role, TODAY);

test('chat refuses decisions, payments, deletion, external sending and permission changes', () => {
  for (const text of ['이 명단 승인해줘', '전원 승인', '장학금 송금해', '문서 삭제해줘', '명단을 외부 메일로 보내줘', '내 권한 올려줘']) {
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
  const todo = ask('오늘 할 일 알려줘');
  assert.ok(todo.items.length > 0 && todo.items.every(item => item.kind === 'task'));
  const week = ask('이번 주 마감 뭐 있어?');
  assert.ok(week.items.length > 0 && week.items.every(item => item.kind === 'task'));
  const events = ask('다가오는 일정');
  assert.equal(events.items.length, seed.events.length);
  assert.ok(events.items.every(item => item.kind === 'event'));
  const summary = ask('지역인재장학금 대상자 선별 어떻게 되고 있어');
  assert.equal(summary.intent, 'summary');
  assert.equal(summary.items[0].id, 'work-seed-regional');
  assert.ok(ask('점검표 파일 찾아줘').items.some(item => item.kind === 'document' && item.label.includes('점검표')));
});

test('chat stays inside the seat and no longer speaks from the screens built before the interview', () => {
  assert.equal(ask('오늘 할 일', 'IT_ADMIN').intent, 'unavailable');
  // The application screens built before the interview are gone: no case answers remain.
  for (const role of ['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER', 'STAFF']) {
    const replies = [ask('결재 대기 중인 건', role), ask('서류 보완이 필요한 건', role), ask('APP-2026-001', role), ask('장학 진행 현황', role)];
    assert.ok(replies.every(reply => reply.intent !== 'case' && reply.items.every(item => item.kind !== 'case')), role);
  }
});
