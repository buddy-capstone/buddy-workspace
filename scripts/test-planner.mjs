import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, parseKoreanDate, dueLabel, formatDay } from '../apps/web/src/lib/core/dates.ts';
import { draftPlan, applyPlan } from '../apps/web/src/lib/core/planner.ts';

const TODAY = '2026-11-12'; // Thursday
const NOW = '2026-11-12T10:00:00+09:00';

test('dates: explicit, relative and weekday forms resolve against today', () => {
  assert.equal(parseKoreanDate('11월 28일까지', TODAY).date, '2026-11-28');
  assert.equal(parseKoreanDate('2026-12-01 제출', TODAY).date, '2026-12-01');
  assert.equal(parseKoreanDate('2026.12.1 제출', TODAY).date, '2026-12-01');
  assert.equal(parseKoreanDate('내일 오후 3시 회의', TODAY).date, '2026-11-13');
  assert.equal(parseKoreanDate('내일 오후 3시 회의', TODAY).time, '15:00');
  assert.equal(parseKoreanDate('다음 주 금요일 설명회', TODAY).date, '2026-11-20');
  assert.equal(parseKoreanDate('금요일 회의', TODAY).date, '2026-11-13');
  assert.equal(parseKoreanDate('3일 뒤 마감', TODAY).date, '2026-11-15');
  assert.equal(parseKoreanDate('14:30 회의', TODAY).time, '14:30');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(dueLabel('2026-11-15', TODAY), 'D-3');
  assert.equal(formatDay('2026-11-28'), '11월 28일 (토)');
});

test('dates: unclear input is reported, not guessed', () => {
  assert.equal(parseKoreanDate('장학금 접수 시작', TODAY).date, null);
  assert.ok(parseKoreanDate('2월 30일', TODAY).warnings.length > 0);
  assert.equal(parseKoreanDate('2월 30일', TODAY).date, null);
  assert.ok(parseKoreanDate('3월 2일 마감', TODAY).warnings.some(text => text.includes('지난')));
  assert.ok(parseKoreanDate('내일 3시 회의', TODAY).warnings.some(text => text.includes('오전인지')));
});

test('planner: scholarship request becomes folders, cards, events and a checklist', () => {
  const plan = draftPlan('공모전 입상 학과추천 장학금 접수 시작, 11월 28일 마감, 대상 10명', TODAY, NOW);
  assert.equal(plan.kind, 'scholarship');
  assert.equal(plan.dueDate, '2026-11-28');
  assert.equal(plan.headcount, 10);
  assert.ok(plan.title.includes('공모전 입상 학과추천 장학금'));
  assert.deepEqual(plan.checklist, ['추천 명단', '근거 공문']);
  assert.equal(plan.tasks.length, 6);
  assert.equal(plan.events[0].date, '2026-11-28');
  assert.equal(plan.status, 'draft');
  assert.deepEqual(plan.blocked, []);
});

test('planner: meeting keeps the time; tasks before today are moved to today', () => {
  const plan = draftPlan('내일 오후 3시 장학위원회 회의 잡아줘', TODAY, NOW);
  assert.equal(plan.kind, 'meeting'); // a meeting about scholarships is still a meeting
  const meeting = draftPlan('내일 오후 3시 부서 주간 회의 잡아줘', TODAY, NOW);
  assert.equal(meeting.kind, 'meeting');
  assert.equal(meeting.events[0].time, '15:00');
  assert.equal(meeting.events[0].date, '2026-11-13');
  assert.equal(meeting.tasks[0].dueDate, TODAY);
});

test('planner: no date means no events and an explicit note', () => {
  const plan = draftPlan('감사 자료 보고서 정리해줘', TODAY, NOW);
  assert.equal(plan.kind, 'report');
  assert.equal(plan.events.length, 0);
  assert.ok(plan.tasks.every(task => task.dueDate === null));
  assert.ok(plan.unresolved.some(text => text.includes('날짜')));
});

test('planner: payment, approval, deletion and external sending are refused', () => {
  const plan = draftPlan('장학금 대상자 전원 승인 처리하고 바로 송금해줘, 명단은 외부로 전송', TODAY, NOW);
  assert.equal(plan.blocked.length, 3);
  assert.ok(plan.tasks.every(task => !/송금|승인 처리/.test(task.title)));
});

test('planner: sensitive-looking numbers are masked', () => {
  const plan = draftPlan('장학금 지급요청 확인 900101-1234567 11월 20일', TODAY, NOW);
  assert.ok(!plan.input.includes('900101-1234567'));
  assert.ok(plan.unresolved.some(text => text.includes('가리고')));
});

test('applyPlan: applying the same plan twice yields the same ids (no duplicates)', () => {
  const plan = draftPlan('11월 28일 학과 설명회 준비', TODAY, NOW);
  const first = applyPlan(plan, NOW);
  const second = applyPlan(plan, NOW);
  assert.deepEqual(first.tasks.map(task => task.id), second.tasks.map(task => task.id));
  assert.deepEqual(first.events.map(event => event.id), second.events.map(event => event.id));
  assert.equal(first.folders[0].parentId, null);
  assert.ok(first.folders.slice(1).every(folder => folder.parentId === first.folders[0].id));
  assert.ok(first.tasks.every(task => task.workId === first.work.id));
});

test('planFromSpec: a card the assistant designed counts back from the due date and stays a draft', async () => {
  const { planFromSpec } = await import('../apps/web/src/lib/core/planner.ts');
  const spec = { title: '교내 경진대회 수상 장학금', kind: 'scholarship', due_date: '2026-11-30', description: '', folders: ['추천 명단'], checklist: ['근거 공문'],
    tasks: [{ title: '추천 명단 접수', days_before_due: 14 }, { title: '포털로 보내기', days_before_due: null }, { title: '지난 일', days_before_due: 100 }],
    events: [{ title: '접수 마감', days_before_due: 14, kind: 'deadline' }] };
  const plan = planFromSpec(spec, '경진대회 장학금 업무', TODAY, NOW, ['due', 'documents'], 'SCHOLARSHIP_OFFICER');
  assert.equal(plan.status, 'draft');
  assert.equal(plan.source, 'ai');
  assert.deepEqual(plan.tasks.map(task => task.dueDate), ['2026-11-16', '2026-11-30', TODAY]);
  assert.equal(plan.events[0].date, '2026-11-16');
  const open = planFromSpec({ ...spec, due_date: null }, '', TODAY, NOW, ['due'], 'STAFF');
  assert.deepEqual([open.events.length, open.tasks[0].dueDate, open.unresolved.length], [0, null, 1]);
});
