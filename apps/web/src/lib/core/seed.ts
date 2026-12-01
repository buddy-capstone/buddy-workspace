/**
 * Synthetic starting data for the common workspace: what the student support
 * team of the made-up 머전대학교 has on its desk around the demo date. Works,
 * cards, events, folders and a few text documents only. No student names,
 * grades, accounts or income details, and nothing from a real university.
 */
import { INBOX_FOLDER_ID, type DocKind, type DocRecord } from '../documents.ts';
import type { AuditEvent, CalendarEvent, EventKind, Folder, Requirement, TaskCard, TaskStatus, Work, WorkKind } from './types.ts';

/** The day the demo world stands on (planning 21). Seeded dates sit around it. */
export const DEMO_DATE = '2026-03-16';

const at = (date: string, time = '09:00') => `${date}T${time}:00+09:00`;

interface WorkSpec {
  key: string; title: string; kind: WorkKind; created: string; due: string;
  requester?: string; members?: string[]; requirements?: string[]; description?: string;
  folders: string[];
  tasks: [title: string, due: string, status: TaskStatus][];
  events: [title: string, date: string, time: string | null, kind: EventKind][];
  /** Text documents: [name, folder index (−1 = the work's top folder), kind, text, created]. */
  documents?: [name: string, folder: number, kind: DocKind, text: string, created: string][];
}

const SPECS: WorkSpec[] = [
  {
    key: 'regional', title: '지역인재장학금 대상자 선별', kind: 'scholarship', created: '2026-03-09', due: '2026-03-20',
    requester: '학생지원팀장', members: ['m-officer', 'm-manager'],
    requirements: ['선별 기준은 팀장 확인 후 적용', '예산 선의 동률은 담당자가 직접 선택'],
    folders: ['원자료', '선별 결과'],
    tasks: [['고교 성적 원자료 받기', '2026-03-11', 'done'], ['선별 기준 확인', '2026-03-17', 'doing'], ['선별 명단 포털 연계함으로 보내기', '2026-03-20', 'todo']],
    events: [['선별 명단 제출 마감', '2026-03-20', null, 'deadline']],
    documents: [['지역인재 선별 점검표.txt', 1, 'GENERAL', '[합성자료] 지역인재 선별 점검표\n1. 원자료 파일이 이번 학기 신입생 것인지 확인\n2. 선별 기준 확인\n3. 예산 선의 동률 확인\n4. 포털 연계함으로 보낸 뒤 포털에서 가져오기', '2026-03-12']],
  },
  {
    key: 'roster', title: '부서 추천 명단 등재', kind: 'scholarship', created: '2026-03-10', due: '2026-03-25',
    requester: '학생지원팀장', members: ['m-officer'],
    requirements: ['7개 부서 명단 모두 확인', '돌려보낼 행은 사유와 함께 회신'],
    folders: ['부서 명단', '회신'],
    tasks: [['7개 부서 명단 접수 확인', '2026-03-13', 'done'], ['명단 검증 결과 확인', '2026-03-18', 'doing'], ['돌려보낼 행 부서에 회신', '2026-03-20', 'todo']],
    events: [['부서 명단 등재 마감', '2026-03-25', null, 'deadline']],
    documents: [['부서 명단 접수 점검표.txt', 0, 'ROSTER', '[합성자료] 부서 명단 접수 점검표\n- 명단을 보내는 부서 7곳의 파일을 받았는지 확인\n- 장학금 명칭 코드가 비어 있는 파일 표시\n- 확인이 필요한 행은 명단 검증 화면에서 사유와 함께 회신', '2026-03-13']],
  },
  {
    key: 'voucher', title: '국가장학금 5차 지급 결의', kind: 'report', created: '2026-03-12', due: '2026-03-20',
    requester: '학생지원팀장', members: ['m-officer', 'm-lee'],
    requirements: ['근거 공문 결재 완료 확인'],
    folders: ['공문', '결의 자료'],
    tasks: [['일괄 등록 결과 확인', '2026-03-13', 'done'], ['지출결의서 초안 확인', '2026-03-18', 'todo'], ['근거 공문 결재 상태 확인', '2026-03-19', 'todo']],
    events: [['지급 결의 기한', '2026-03-20', null, 'deadline']],
  },
  {
    key: 'accounts', title: '신입생 계좌 미입력 안내', kind: 'general', created: '2026-03-11', due: '2026-03-23',
    members: ['m-officer'],
    folders: ['자료'],
    tasks: [['미입력 현황 학과별 정리', '2026-03-17', 'doing'], ['안내 문안 작성', '2026-03-18', 'todo'], ['학과 사무실에 안내 요청', '2026-03-19', 'todo']],
    events: [['계좌 입력 안내 마감', '2026-03-23', null, 'milestone']],
    documents: [['계좌 입력 안내문 초안.txt', 0, 'OFFICIAL', '[합성자료] 계좌 입력 안내문 초안\n장학금을 받으려면 포털에 본인 명의 계좌를 등록해야 합니다.\n등록 방법: 포털 로그인 → 학적 → 계좌 정보 등록\n기한과 문의처는 확정 전입니다.', '2026-03-13']],
  },
  {
    key: 'semester', title: '2026-1학기 장학 기초 설정', kind: 'general', created: '2026-03-02', due: '2026-03-18',
    requester: '학생지원팀장', members: ['m-officer', 'm-manager'],
    folders: ['자료'],
    tasks: [['장학금 명칭 코드 확인', '2026-03-06', 'done'], ['설정 결과 팀장 공유', '2026-03-18', 'todo']],
    events: [['기초 설정 점검 회의', '2026-03-18', '14:00', 'meeting'], ['기초 설정 마감', '2026-03-18', null, 'deadline']],
    documents: [['기초 설정 점검 회의 안건.txt', 0, 'MEETING', '[합성자료] 기초 설정 점검 회의 안건\n1. 이번 학기 장학금 명칭 코드\n2. 학과명 매핑 변경분\n3. 지난 학기와 달라진 항목', '2026-03-13']],
  },
];

function textDocument(id: string, name: string, kind: DocKind, text: string, folderId: string, workId: string | null, createdAt: string): DocRecord {
  return {
    id, name, extension: name.slice(name.lastIndexOf('.') + 1), bytes: new TextEncoder().encode(text).length, blob: null, text, folderId, workId, kind,
    classification: { confidence: 1, reason: '합성 예시 문서' }, version: 1, isLatest: true, sha256: `seed-${id}`, uploadedBy: 'SCHOLARSHIP_OFFICER', createdAt, synthetic: true,
  };
}

export interface SeedData { works: Work[]; tasks: TaskCard[]; events: CalendarEvent[]; folders: Folder[]; documents: DocRecord[]; audit: AuditEvent[] }

export function createSeed(): SeedData {
  const works: Work[] = []; const tasks: TaskCard[] = []; const events: CalendarEvent[] = [];
  const folders: Folder[] = [{ id: INBOX_FOLDER_ID, name: '받은 문서함', parentId: null, workId: null, createdAt: at('2026-03-02') }];
  const documents: DocRecord[] = [];
  for (const spec of SPECS) {
    const workId = `work-seed-${spec.key}`;
    const rootId = `folder-seed-${spec.key}`;
    const created = at(spec.created);
    works.push({
      id: workId, title: spec.title, kind: spec.kind, request: '합성 예시 업무', dueDate: spec.due, planId: null, createdAt: created, closedAt: null,
      description: spec.description ?? '', requester: spec.requester ?? '',
      requirements: (spec.requirements ?? []).map((text, index): Requirement => ({ id: `req-seed-${spec.key}-${index + 1}`, text, done: false })),
      memberIds: spec.members ?? ['m-officer'], ownerId: 'm-officer', customFields: [],
      fields: spec.requester ? ['due', 'requester', 'requirements', 'members', 'documents'] : ['due', 'members', 'documents'],
      inviteCode: `seed${spec.key}`, source: 'seed',
    });
    folders.push({ id: rootId, name: spec.title, parentId: null, workId, createdAt: created });
    spec.folders.forEach((name, index) => folders.push({ id: `${rootId}-f${index + 1}`, name, parentId: rootId, workId, createdAt: created }));
    spec.tasks.forEach(([title, dueDate, status], index) => tasks.push({
      id: `task-seed-${spec.key}-${index + 1}`, workId, title, status, dueDate, ownerRole: 'SCHOLARSHIP_OFFICER', source: 'plan', createdAt: created, doneAt: status === 'done' ? at(dueDate, '17:00') : null,
    }));
    spec.events.forEach(([title, date, time, kind], index) => events.push({ id: `event-seed-${spec.key}-${index + 1}`, workId, title: `${spec.title} · ${title}`, date, time, kind, createdAt: created }));
    (spec.documents ?? []).forEach(([name, folder, kind, text, day], index) => documents.push(
      textDocument(`doc-seed-${spec.key}-${index + 1}`, name, kind, text, folder < 0 ? rootId : `${rootId}-f${folder + 1}`, workId, at(day, '11:00')),
    ));
  }
  // Two files still waiting in the inbox, so "정리" has something to sort.
  documents.push(
    textDocument('doc-seed-inbox-1', '지역인재장학금 선별 기준 메모.txt', 'GENERAL', '[합성자료] 지역인재장학금 선별 기준 메모\n기준은 가정이며 장학팀 확인 전입니다.', INBOX_FOLDER_ID, null, at('2026-03-16', '09:10')),
    textDocument('doc-seed-inbox-2', '3월 2주차 팀 회의록.txt', 'MEETING', '[합성자료] 3월 2주차 팀 회의록\n- 이번 주 마감 업무 공유\n- 다음 회의는 3월 4주차', INBOX_FOLDER_ID, null, at('2026-03-16', '09:30')),
  );
  const audit: AuditEvent[] = [
    ...works.map((work, index): AuditEvent => ({ id: `audit-seed-${index + 1}`, at: work.createdAt, role: 'SCHOLARSHIP_OFFICER', action: 'work.create', targetType: 'work', targetId: work.id, summary: `업무 등록: ${work.title}`, result: 'ok' })),
    ...documents.map((document, index): AuditEvent => ({ id: `audit-seed-doc-${index + 1}`, at: document.createdAt, role: 'SCHOLARSHIP_OFFICER', action: 'document.upload', targetType: 'document', targetId: document.id, summary: '문서 등록 v1', result: 'ok' })),
  ];
  return { works, tasks, events, folders, documents, audit };
}
