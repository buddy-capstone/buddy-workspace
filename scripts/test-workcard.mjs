import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestAcrossWorks, suggestFolder } from '../apps/web/src/lib/core/filing.ts';
import { applyPlan, blankPlan, draftPlan, revisePlan, suggestStructure } from '../apps/web/src/lib/core/planner.ts';
import { DEPARTMENTS, MEMBERS, memberOf, registerMembers, seatLabel, seatOf, visibleViews } from '../apps/web/src/lib/core/roles.ts';
import { parseCsv, previewKind } from '../apps/web/src/lib/documents.ts';
import { createSeed, DEMO_DATE } from '../apps/web/src/lib/core/seed.ts';
import { buildZip, crc32, uniquePaths } from '../apps/web/src/lib/zip.ts';

const TODAY = '2026-11-12'; // Thursday
const NOW = '2026-11-12T10:00:00+09:00';
const draft = text => draftPlan(text, TODAY, NOW, { members: MEMBERS });

test('work card: requester, conditions and collaborators are read from the sentence', () => {
  const plan = draft('팀장님이 요청한 신입생 설명회 준비, 11월 27일 오후 2시, 반드시 참가자 명단 사전 확정, 박서준 팀장과 함께');
  assert.equal(plan.kind, 'event');
  assert.equal(plan.requester, '팀장님');
  assert.deepEqual(plan.requirements, ['참가자 명단 사전 확정']);
  assert.deepEqual(plan.memberIds, ['m-manager']);
  assert.equal(plan.dueDate, '2026-11-27');
  assert.equal(plan.time, '14:00');
  assert.ok(plan.title.includes('신입생 설명회'));
  assert.ok(!/팀장님|반드시|박서준/.test(plan.title));
  assert.ok(['due', 'requester', 'requirements', 'members'].every(key => plan.fields.includes(key)));
  assert.equal(plan.source, 'ai');
});

test('work card: a refused request never becomes a title or task name', () => {
  const plan = draft('대상자 전원 승인 처리하고 바로 송금해줘');
  assert.ok(plan.blocked.length >= 2);
  assert.ok(!/승인|송금/.test(plan.title));
  assert.ok(plan.tasks.every(task => !/승인|송금/.test(task.title)));
});

test('revise: a new due date moves the cards and events with it', () => {
  const plan = draft('11월 27일 오후 2시 신입생 설명회 준비');
  const before = plan.events[0].date;
  const { plan: next, changes } = revisePlan(plan, '기한을 12월 3일로 바꿔줘', TODAY, MEMBERS);
  assert.equal(before, '2026-11-27');
  assert.equal(next.dueDate, '2026-12-03');
  assert.equal(next.events[0].date, '2026-12-03');
  assert.equal(next.tasks[0].dueDate, '2026-11-30'); // was D-3 of the event
  assert.equal(changes.length, 1);
  assert.equal(plan.dueDate, '2026-11-27'); // the original draft is not mutated
});

test('revise: conditions, people, folders, cards and the title can be added or taken out', () => {
  let plan = draft('11월 27일 신입생 설명회 준비');
  plan = revisePlan(plan, "필수 조건에 '예산 범위 확인' 추가", TODAY, MEMBERS).plan;
  assert.deepEqual(plan.requirements, ['예산 범위 확인']);
  assert.ok(plan.fields.includes('requirements'));
  plan = revisePlan(plan, '박서준 팀장과 함께', TODAY, MEMBERS).plan;
  assert.deepEqual(plan.memberIds, ['m-manager']);
  plan = revisePlan(plan, '사진 폴더 추가해줘', TODAY, MEMBERS).plan;
  assert.ok(plan.folders.some(folder => folder.name === '사진'));
  const tasks = plan.tasks.length;
  plan = revisePlan(plan, '결과 보고 작성 카드 빼줘', TODAY, MEMBERS).plan;
  assert.equal(plan.tasks.length, tasks - 1);
  plan = revisePlan(plan, '현수막 시안 확인 카드 추가', TODAY, MEMBERS).plan;
  assert.ok(plan.tasks.some(task => task.title === '현수막 시안 확인'));
  plan = revisePlan(plan, "제목을 '2027 신입생 장학 설명회'로 바꿔줘", TODAY, MEMBERS).plan;
  assert.equal(plan.title, '2027 신입생 장학 설명회');
  plan = revisePlan(plan, '박서준 팀장은 빼줘', TODAY, MEMBERS).plan;
  assert.deepEqual(plan.memberIds, []);
});

test('revise: "no due date" drops the date, the events and the due row', () => {
  const plan = draft('11월 27일 신입생 설명회 준비');
  const { plan: next } = revisePlan(plan, '기한은 필요 없어', TODAY, MEMBERS);
  assert.equal(next.dueDate, null);
  assert.equal(next.events.length, 0);
  assert.ok(!next.fields.includes('due'));
  assert.ok(next.tasks.every(task => task.dueDate === null));
});

test('revise: decisions and payments stay refused; unrelated sentences are not edits', () => {
  const plan = draft('11월 27일 신입생 설명회 준비');
  assert.equal(revisePlan(plan, '전원 승인 처리해줘', TODAY, MEMBERS).understood, false);
  assert.equal(revisePlan(plan, '바로 송금해줘', TODAY, MEMBERS).understood, false);
  assert.equal(revisePlan(plan, '오늘 할 일 알려줘', TODAY, MEMBERS).understood, false);
  const missing = revisePlan(plan, '없는 이름 카드 빼줘', TODAY, MEMBERS);
  assert.equal(missing.understood, true);
  assert.deepEqual(missing.changes, []);
  assert.equal(missing.plan, plan);
});

test('manual card: nothing is added unless asked; AI structure can be turned on and off', () => {
  const blank = blankPlan(NOW, ['due', 'members']);
  assert.equal(blank.source, 'manual');
  assert.deepEqual([blank.folders.length, blank.tasks.length, blank.events.length], [0, 0, 0]);
  const typed = { ...blank, title: '국제교류 협약식 행사 준비', dueDate: '2026-12-01', requirements: ['통역 섭외'], memberIds: ['m-choi'] };
  const created = applyPlan(typed, NOW, 'm-officer');
  assert.equal(created.work.source, 'manual');
  assert.deepEqual(created.work.memberIds, ['m-officer', 'm-choi']);
  assert.deepEqual(created.work.requirements.map(item => [item.text, item.done]), [['통역 섭외', false]]);
  assert.deepEqual(created.work.fields, ['due', 'members']);
  assert.equal(created.folders.length, 1); // only the work's own folder
  assert.equal(created.tasks.length, 0);
  assert.deepEqual(created.events.map(event => [event.kind, event.date]), [['deadline', '2026-12-01']]);
  assert.ok(created.work.inviteCode.length >= 4);

  const structured = suggestStructure(typed, TODAY, true);
  assert.equal(structured.kind, 'event');
  assert.ok(structured.tasks.length > 0 && structured.folders.length > 0);
  const cleared = suggestStructure(structured, TODAY, false);
  assert.deepEqual([cleared.folders.length, cleared.tasks.length, cleared.events.length], [0, 0, 0]);
});

test('filing: attached files go to the matching folder of the card, others stay in the work folder', () => {
  const plan = draftPlan('다음 주 금요일 오후 2시 부서 주간 회의 준비', TODAY, NOW, {
    files: [{ documentId: 'd1', name: '주간 회의 안건.txt', text: '' }, { documentId: 'd2', name: '10월 회의록.hwp', text: '' }, { documentId: 'd3', name: '사진.png', text: '' }],
  });
  const folder = key => plan.folders.find(item => item.key === key)?.name ?? null;
  assert.equal(folder(plan.files[0].folderKey), '회의 자료');
  assert.equal(folder(plan.files[1].folderKey), '회의록');
  assert.equal(plan.files[2].folderKey, null);
  const created = applyPlan(plan, NOW);
  assert.equal(created.moves.length, 3);
  assert.equal(created.moves[2].folderId, created.folders[0].id);
  assert.ok(created.folders.some(item => item.id === created.moves[0].folderId && item.name === '회의 자료'));
});

test('filing: a file is matched to a work by its title, or left alone', () => {
  assert.equal(suggestFolder('위원 명단.csv', '', [{ name: '기획' }, { name: '참가자' }])?.index, 1);
  assert.equal(suggestFolder('아무 관련 없는 파일.png', '', [{ name: '기획' }, { name: '참가자' }]), null);
  // The "[합성자료]" mark in the text must not pull a file into a folder named "…자료".
  assert.equal(suggestFolder('11월 회의록.txt', '[합성자료] 11월 주간 회의록', [{ name: '회의 자료' }, { name: '회의록' }])?.index, 1);
  assert.equal(suggestFolder('점심 메뉴.txt', '[합성자료] 메뉴', [{ name: '자료' }]), null);
  const seed = createSeed();
  const works = seed.works.map(work => ({ title: work.title, folders: seed.folders.filter(folder => folder.workId === work.id).map(folder => ({ id: folder.id, name: folder.name, root: folder.parentId === null })) }));
  const hit = suggestAcrossWorks('지역인재장학금 선별 기준 메모.txt', '', works);
  assert.ok(hit && seed.folders.find(folder => folder.id === hit.folderId)?.workId === 'work-seed-regional');
  assert.equal(suggestAcrossWorks('점심 메뉴.txt', '', works), null);
});

test('zip: folder download is a valid stored archive with UTF-8 names', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.deepEqual(uniquePaths(['a/x.txt', 'a/x.txt', 'b']), ['a/x.txt', 'a/x (2).txt', 'b']);
  const data = new TextEncoder().encode('합성자료');
  const zip = buildZip([{ path: '회의 자료/안건.txt', data, date: new Date(2026, 10, 12, 9, 30) }, { path: '회의 자료/안건.txt', data }]);
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint16(6, true), 0x0800); // UTF-8 names
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), 2);
  const nameLength = view.getUint16(26, true);
  assert.equal(new TextDecoder().decode(zip.slice(30, 30 + nameLength)), '회의 자료/안건.txt');
  assert.equal(new TextDecoder().decode(zip.slice(30 + nameLength, 30 + nameLength + data.length)), '합성자료');
});

test('viewer: which files open inside the app; CSV becomes rows', () => {
  assert.deepEqual(['txt', 'csv', 'PNG', 'pdf', 'hwp', 'xlsx'].map(previewKind), ['text', 'table', 'image', 'pdf', 'none', 'none']);
  assert.deepEqual(parseCsv('이름,비고\n"가, 나",확인\n\n'), [['이름', '비고'], ['가, 나', '확인']]);
});

test('departments: common screens for everyone, department tools only in their department', () => {
  assert.deepEqual(visibleViews('SCHOLARSHIP_OFFICER', 'student-support').filter(view => ['regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester'].includes(view)), ['regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester']);
  // One "장학금" entry leads to the scholarship jobs; another department sees neither.
  assert.ok(visibleViews('SCHOLARSHIP_OFFICER', 'student-support').includes('scholarship'));
  assert.ok(!visibleViews('SCHOLARSHIP_OFFICER', 'international').includes('scholarship'));
  assert.ok(!visibleViews('SCHOLARSHIP_OFFICER', 'student-support').includes('approvals'));
  const other = visibleViews('SCHOLARSHIP_OFFICER', 'international');
  assert.ok(!other.includes('roster') && !other.includes('voucher'));
  assert.ok(['home', 'assistant', 'tasks', 'calendar', 'documents'].every(view => other.includes(view)));
  assert.deepEqual(visibleViews('IT_ADMIN', 'student-support'), ['audit', 'settings']);
  assert.equal(seatLabel('SCHOLARSHIP_OFFICER', 'international'), '국제교류팀 담당자');
  assert.equal(seatLabel('SCHOLARSHIP_OFFICER', 'student-support'), '장학 담당자');
  assert.ok(DEPARTMENTS.filter(department => department.modules.length).every(department => department.id === 'student-support'));
  assert.equal(memberOf('SCHOLARSHIP_MANAGER').id, 'm-manager');
});

test('portal accounts: the seat, unit and name come from the portal; students have no seat', () => {
  const account = (id, name, role, role_label, unit) => ({ id, name, role, role_label, unit });
  const officer = seatOf(account('U-OFFICER', '김하늘', 'SCHOLARSHIP_OFFICER', '장학 담당', '학생지원팀'));
  assert.equal(officer.role, 'SCHOLARSHIP_OFFICER');
  assert.ok(officer.canSend && officer.views.includes('regional') && officer.member.id === 'm-officer');
  const national = seatOf(account('U-NATIONAL', '이도윤', 'NATIONAL_AID_OFFICER', '국가장학 담당', '학생지원팀'));
  assert.ok(national.canSend && national.views.includes('regional'));
  const manager = seatOf(account('U-MANAGER', '박서준', 'TEAM_MANAGER', '팀장', '학생지원팀'));
  assert.ok(!manager.canSend && manager.views.includes('regional') && manager.views.includes('voucher'));
  for (const [role, unit] of [['UNIT_STAFF', 'HRC운영팀'], ['FINANCE', '재무팀']]) {
    const staff = seatOf(account('U-X', '아무개', role, '부서 담당', unit));
    assert.equal(staff.department.label, unit);
    assert.ok(!staff.canSend && !staff.views.some(view => ['regional', 'roster', 'voucher', 'scholarship', 'approvals'].includes(view)));
    assert.ok(['home', 'assistant', 'tasks', 'calendar', 'documents'].every(view => staff.views.includes(view)));
  }
  assert.deepEqual(seatOf(account('U-IT', '오지안', 'IT_ADMIN', '전산 관리자', '전산소')).views, ['audit', 'settings']);
  assert.equal(seatOf(account('U-STUDENT', '학생', 'STUDENT', '학생', '')), null);
  // An account added in the portal is usable at once and can be picked as a collaborator.
  const added = account('U-N001', '강다온', 'SCHOLARSHIP_OFFICER', '장학 담당', '학생지원팀');
  const before = MEMBERS.length;
  registerMembers([added, account('U-STUDENT', '학생', 'STUDENT', '학생', ''), account('U-OFFICER', '김하늘', 'SCHOLARSHIP_OFFICER', '장학 담당', '학생지원팀')]);
  assert.equal(MEMBERS.length, before + 1);
  assert.equal(seatOf(added).member.name, '강다온');
  MEMBERS.length = before;
});

test('seed: every work carries card rows, an owner and an invite code; the inbox has files to sort', () => {
  const seed = createSeed();
  assert.ok(seed.works.every(work => work.memberIds.includes(work.ownerId) && work.inviteCode && Array.isArray(work.fields)));
  assert.equal(new Set(seed.works.map(work => work.inviteCode)).size, seed.works.length);
  assert.ok(seed.folders.some(folder => folder.id === 'folder-inbox'));
  assert.equal(seed.documents.filter(document => document.folderId === 'folder-inbox').length, 2);
  assert.deepEqual([seed.works.length, seed.tasks.length, seed.events.length, seed.documents.length], [5, 14, 6, 6]);
  // Every record hangs off a seeded work or the inbox, and the dates sit around the demo date.
  const workIds = new Set(seed.works.map(work => work.id));
  const folderIds = new Set(seed.folders.map(folder => folder.id));
  assert.ok([...seed.tasks, ...seed.events].every(item => workIds.has(item.workId)));
  assert.ok(seed.documents.every(document => folderIds.has(document.folderId) && document.synthetic && document.text.startsWith('[합성자료]')));
  assert.ok(seed.works.every(work => seed.folders.some(folder => folder.workId === work.id && folder.parentId === null)));
  assert.ok(seed.tasks.every(task => Math.abs(Date.parse(task.dueDate) - Date.parse(DEMO_DATE)) <= 14 * 86_400_000));
  assert.ok(seed.audit.every(entry => entry.result === 'ok' && (workIds.has(entry.targetId) || seed.documents.some(document => document.id === entry.targetId))));
});

test('seed: titles, file names and history carry no student detail and no real university', () => {
  const seed = createSeed();
  const shown = [...seed.works.map(work => work.title), ...seed.tasks.map(task => task.title), ...seed.events.map(event => event.title), ...seed.folders.map(folder => folder.name), ...seed.documents.map(document => document.name), ...seed.audit.map(entry => entry.summary)];
  for (const text of shown) {
    assert.ok(!/\d{8}/.test(text), text); // no student numbers
    assert.ok(!/\d등급|평점|학점|소득\s*\d|\d구간|\d{2,}-\d{2,}-\d{2,}|주민/.test(text), text); // no grades, income brackets or account-like numbers
    assert.ok(!/대전대|대학교/.test(text.replace('머전대학교', '')), text);
  }
  // People appear only as seats or directory accounts, never typed into a title.
  assert.ok(MEMBERS.every(member => shown.every(text => !text.includes(member.name))));
  assert.ok(seed.documents.every(document => !/\d{8}|\d{2,}-\d{2,}-\d{2,}/.test(document.text)));
});
