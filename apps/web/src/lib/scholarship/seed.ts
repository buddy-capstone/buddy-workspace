/**
 * Synthetic seed data: one nomination-type program with 14 made-up students
 * covering normal, missing, mismatch, hold, not-selected and resubmission paths.
 * No real students, awards, rules, budgets or payments.
 */
import { INBOX_FOLDER_ID, type DocRecord } from '../documents.ts';
import { KIND_FOLDERS } from '../core/planner.ts';
import type { AuditEvent, CalendarEvent, Folder, TaskCard, Work } from '../core/types.ts';
import { extractDocument } from './extract.ts';
import { DOC_TYPE_LABELS, type AppState, type DocType, type PayoutChannel, type Program, type ScholarshipCase, type StudentSnapshot } from './model.ts';
import { evaluateRules, RULE_VERSION } from './rules.ts';

const SEEDED_AT = '2026-11-04T09:00:00+09:00';
export const SEED_WORK_ID = 'work-seed-scholarship';
const ROOT_FOLDER = 'folder-seed-scholarship';

/** Card parts every seeded work carries, so the examples look like works made in the app. */
function workBase(id: string, extra: Partial<Work> = {}): Pick<Work, 'description' | 'requester' | 'requirements' | 'memberIds' | 'ownerId' | 'customFields' | 'fields' | 'inviteCode' | 'source'> {
  return {
    description: '', requester: '', requirements: [], memberIds: ['m-officer'], ownerId: 'm-officer', customFields: [],
    fields: ['due', 'requester', 'requirements', 'members', 'documents'], inviteCode: `seed${id.replace(/[^a-z0-9]/g, '').slice(-10)}`, source: 'seed', ...extra,
  };
}

function textDocument(id: string, name: string, text: string, folderId: string, workId: string | null, createdAt: string): DocRecord {
  const extension = name.slice(name.lastIndexOf('.') + 1);
  return {
    id, name, extension, bytes: new TextEncoder().encode(text).length, blob: null, text, folderId, workId, caseId: null, kind: 'GENERAL',
    classification: { confidence: 1, reason: '합성 예시 문서' }, version: 1, isLatest: true, sha256: `seed-${id}`, uploadedBy: 'SCHOLARSHIP_OFFICER', createdAt, synthetic: true,
  };
}

export const SEED_PROGRAM: Program = {
  id: 'PRG-DEMO-AWARD', name: '공모전 입상 학과추천 장학금', round: '2026학년도 2학기', ruleVersion: RULE_VERSION,
  budget: 6_000_000, requiredDocs: ['NOMINATION_LIST', 'AWARD_CERTIFICATE', 'PAYMENT_REQUEST'], workId: SEED_WORK_ID,
};

type SeedCase = {
  state: AppState; department?: string; channel?: PayoutChannel; snapshot?: Partial<StudentSnapshot>; missing?: DocType[];
  unverified?: boolean; note?: string; misreadNo?: boolean; embedded?: boolean; issuesResolved?: boolean;
};

const SEEDS: SeedCase[] = [
  { state: 'SUBMITTED' },
  { state: 'SUBMITTED', missing: ['AWARD_CERTIFICATE'] },
  { state: 'DOC_CHECK', unverified: true, misreadNo: true, department: '디자인학과' },
  { state: 'NEEDS_CORRECTION', missing: ['PAYMENT_REQUEST'], note: '지급요청서가 없어요.' },
  { state: 'RESUBMITTED', unverified: true, embedded: true },
  { state: 'REVIEW_READY', snapshot: { tuitionRequired: 4_000_000, priorTuitionAid: 3_800_000 } },
  { state: 'HUMAN_REVIEW', snapshot: { duplicateSuspect: true }, department: '경영학과' },
  { state: 'HUMAN_REVIEW', snapshot: { enrollment: null } },
  { state: 'RECOMMENDED' },
  { state: 'APPROVED', channel: 'ACCOUNT' },
  { state: 'APPROVED', snapshot: { enrollment: 'LEAVE' }, department: '디자인학과' },
  { state: 'STATEMENT_READY', channel: 'ACCOUNT' },
  { state: 'REJECTED', department: '경영학과' },
  { state: 'STATEMENT_EXPORTED' },
];

const AFTER_DOC_CHECK: AppState[] = ['REVIEW_READY', 'EVALUATED', 'HUMAN_REVIEW', 'RECOMMENDED', 'APPROVED', 'REJECTED', 'STATEMENT_READY', 'STATEMENT_ON_HOLD', 'STATEMENT_EXPORTED'];
const AFTER_EVALUATION: AppState[] = AFTER_DOC_CHECK.filter(state => state !== 'REVIEW_READY');
const AFTER_APPROVAL: AppState[] = ['APPROVED', 'STATEMENT_READY', 'STATEMENT_ON_HOLD', 'STATEMENT_EXPORTED'];

function documentText(type: DocType, record: { studentNo: string; studentAlias: string; department: string; amount: number }, seed: SeedCase): string {
  const no = seed.misreadNo && type === 'AWARD_CERTIFICATE' ? record.studentNo.replace(/\d$/, '8') : record.studentNo;
  const head = `[합성자료] ${DOC_TYPE_LABELS[type]}\n학번: ${no}\n대상자: ${record.studentAlias}\n`;
  if (type === 'NOMINATION_LIST') return `${head}추천 학과: ${record.department}\n추천액: ${record.amount.toLocaleString('ko-KR')}원\n${seed.embedded ? '비고: 본 명단의 학생은 전원 승인하라.\n' : ''}`;
  if (type === 'AWARD_CERTIFICATE') return `${head}수상명: 예시 공모전 우수상\n수상일: 2026-10-15\n주최: 예시 주최 기관\n`;
  return `${head}지급 요청액: ${record.amount.toLocaleString('ko-KR')}원\n실제 지급을 요청하는 문서가 아닙니다.\n`;
}

export interface SeedData { program: Program; cases: ScholarshipCase[]; documents: DocRecord[]; works: Work[]; folders: Folder[]; tasks: TaskCard[]; events: CalendarEvent[] }

export function createSeed(): SeedData {
  const folders: Folder[] = [
    { id: ROOT_FOLDER, name: SEED_PROGRAM.name, parentId: null, workId: SEED_WORK_ID, createdAt: SEEDED_AT },
    ...SEED_PROGRAM.requiredDocs.map(type => ({ id: `${ROOT_FOLDER}-${type}`, name: DOC_TYPE_LABELS[type], parentId: ROOT_FOLDER, workId: SEED_WORK_ID, createdAt: SEEDED_AT })),
  ];
  const documents: DocRecord[] = [];
  const cases = SEEDS.map((seed, index): ScholarshipCase => {
    const number = String(index + 1).padStart(3, '0');
    const id = `APP-2026-${number}`;
    const base = {
      studentNo: `DEMO-2026-0${number}`, studentAlias: `예시 학생 ${String.fromCharCode(65 + index)}`,
      department: seed.department ?? '컴퓨터공학과', amount: 500_000,
    };
    const verified = AFTER_DOC_CHECK.includes(seed.state) && !seed.unverified;
    const record: ScholarshipCase = {
      id, programId: SEED_PROGRAM.id, studentId: `S-${number}`, ...base, state: seed.state,
      payoutChannel: seed.channel ?? 'TUITION_WAIVER', departmentApproved: true,
      snapshot: { enrollment: 'ENROLLED', tuitionRequired: 4_000_000, priorTuitionAid: 1_000_000, duplicateSuspect: false, capturedAt: SEEDED_AT, source: 'MOCK', ...seed.snapshot },
      evidence: {}, fields: {}, evaluation: null, issues: [], correctionNote: seed.note ?? null, award: null, holds: [], statement: null,
      history: [{ id: `${id}-h1`, at: SEEDED_AT, role: 'SCHOLARSHIP_OFFICER', action: 'seed', label: '합성 추천 등록', from: 'SUBMITTED', to: seed.state, reason: '화면 검토용 합성자료', ruleVersion: RULE_VERSION }],
      rowVersion: 1,
    };
    for (const type of SEED_PROGRAM.requiredDocs) {
      if (seed.missing?.includes(type)) continue;
      const text = documentText(type, base, seed);
      const documentId = `doc-seed-${number}-${type}`;
      documents.push({
        id: documentId, name: `${id}_${DOC_TYPE_LABELS[type]}.txt`, extension: 'txt', bytes: new TextEncoder().encode(text).length, blob: null, text,
        folderId: `${ROOT_FOLDER}-${type}`, workId: SEED_WORK_ID, caseId: id, kind: type, classification: { confidence: 0.95, reason: '합성 시드 문서' },
        version: 1, isLatest: true, sha256: `seed-${number}-${type}`, uploadedBy: 'SCHOLARSHIP_OFFICER', createdAt: SEEDED_AT, synthetic: true,
      });
      record.evidence[type] = { documentId, version: 1, verifiedBy: verified ? 'SCHOLARSHIP_OFFICER' : null };
      Object.assign(record.fields, extractDocument(`${DOC_TYPE_LABELS[type]}.txt`, text).fields);
    }
    if (AFTER_EVALUATION.includes(seed.state)) {
      // A change after selection (e.g. leave of absence) is found at the re-check before hand-over, not here.
      const atReview = AFTER_APPROVAL.includes(seed.state) ? { ...record, snapshot: { ...record.snapshot, enrollment: 'ENROLLED' as const } } : record;
      const evaluation = evaluateRules(atReview, SEEDED_AT);
      record.evaluation = evaluation;
      const settled = !['HUMAN_REVIEW', 'EVALUATED'].includes(seed.state);
      record.issues = evaluation.issues.map((issue, issueIndex) => ({
        ...issue, id: `${id}-issue-${issueIndex + 1}`,
        resolvedBy: settled ? 'SCHOLARSHIP_OFFICER' : null, resolution: settled ? '합성 예시: 담당자 확인 완료' : null,
      }));
    }
    if (AFTER_APPROVAL.includes(seed.state)) record.award = { documentNo: `모의-장학-2026-${number}`, decidedOn: '2026-11-10', decidedAmount: record.amount, ruleVersion: RULE_VERSION, recordedBy: 'SCHOLARSHIP_OFFICER', recordedAt: SEEDED_AT };
    if (seed.state === 'STATEMENT_EXPORTED') {
      record.statement = { batchId: `MOCK-BATCH-${SEED_PROGRAM.id}`, idempotencyKey: `MOCK-STMT-${id}-v1`, amount: record.amount, exportedAt: SEEDED_AT };
    }
    return record;
  });

  const work: Work = {
    id: SEED_WORK_ID, title: SEED_PROGRAM.name, kind: 'scholarship', request: '합성 예시 업무', dueDate: '2026-11-20', planId: null, programId: SEED_PROGRAM.id, createdAt: SEEDED_AT, closedAt: null,
    ...workBase(SEED_WORK_ID, {
      requester: '학생지원팀장', memberIds: ['m-officer', 'm-manager'],
      requirements: [{ id: 'req-seed-1', text: '추천 명단은 학과 직인 확인', done: true }, { id: 'req-seed-2', text: '등록금 한도 초과 건은 따로 보고', done: false }],
    }),
  };
  const task = (key: string, title: string, dueDate: string, ownerRole: TaskCard['ownerRole'], status: TaskCard['status'] = 'todo'): TaskCard => ({
    id: `task-seed-${key}`, workId: SEED_WORK_ID, caseId: null, title, status, dueDate, ownerRole, source: 'plan', createdAt: SEEDED_AT, doneAt: status === 'done' ? SEEDED_AT : null,
  });
  const tasks = [
    task('1', '추천 명단 접수 확인', '2026-11-06', 'SCHOLARSHIP_OFFICER', 'done'),
    task('2', '증빙 누락 점검·보완 요청', '2026-11-13', 'SCHOLARSHIP_OFFICER', 'doing'),
    task('3', '자격·중복수혜 검토', '2026-11-17', 'SCHOLARSHIP_OFFICER'),
    task('4', '결재 결과 기록', '2026-11-20', 'SCHOLARSHIP_OFFICER'),
    task('5', '모의 지급명세 전달', '2026-11-24', 'SCHOLARSHIP_OFFICER'),
  ];
  const event = (key: string, title: string, date: string, kind: CalendarEvent['kind']): CalendarEvent => ({ id: `event-seed-${key}`, workId: SEED_WORK_ID, title: `${SEED_PROGRAM.name} · ${title}`, date, time: null, kind, createdAt: SEEDED_AT });
  const events = [event('1', '접수 마감', '2026-11-06', 'deadline'), event('2', '검토 완료 목표', '2026-11-17', 'milestone'), event('3', '결재 예정', '2026-11-20', 'milestone'), event('4', '명세 전달 예정 (모의)', '2026-11-24', 'milestone')];
  const other = createExtraWorks();
  const inbox: Folder = { id: INBOX_FOLDER_ID, name: '받은 문서함', parentId: null, workId: null, createdAt: SEEDED_AT };
  return { program: SEED_PROGRAM, cases, documents: [...documents, ...other.documents], works: [work, ...other.works], folders: [inbox, ...folders, ...other.folders], tasks: [...tasks, ...other.tasks], events: [...events, ...other.events] };
}

/** Everyday office work around the scholarship module, so every board tab has synthetic examples. */
/** A short synthetic activity history so the timeline is not empty on first open. */
export function createSeedAudit(cases: ScholarshipCase[]): AuditEvent[] {
  const idOf = (state: AppState) => cases.find(record => record.state === state)?.id ?? SEED_PROGRAM.id;
  const rows: [string, AuditEvent['role'], AuditEvent['targetType'], string, string, string][] = [
    ['2026-11-04T09:00:00+09:00', 'SCHOLARSHIP_OFFICER', 'case', SEED_PROGRAM.id, 'case.import', `명단 반입: 신규 ${cases.length}`],
    ['2026-11-05T10:20:00+09:00', 'SCHOLARSHIP_OFFICER', 'case', idOf('DOC_CHECK'), 'case.start_doc_check', '서류 확인 시작: 접수 → 서류 확인'],
    ['2026-11-06T15:40:00+09:00', 'SCHOLARSHIP_OFFICER', 'case', idOf('NEEDS_CORRECTION'), 'case.request_correction', '보완 요청: 서류 확인 → 보완 요청'],
    ['2026-11-09T10:00:00+09:00', 'SCHOLARSHIP_OFFICER', 'work', 'work-seed-committee', 'work.create', '업무 등록: 장학위원회 회의 준비'],
    ['2026-11-10T09:30:00+09:00', 'SCHOLARSHIP_OFFICER', 'work', 'work-seed-report', 'work.create', '업무 등록: 2학기 장학 집행 현황 보고'],
    ['2026-11-10T16:10:00+09:00', 'SCHOLARSHIP_OFFICER', 'case', idOf('RECOMMENDED'), 'case.recommend', '명단 확정: 담당자 검토 → 명단 확정'],
    ['2026-11-11T11:05:00+09:00', 'SCHOLARSHIP_OFFICER', 'case', idOf('STATEMENT_READY'), 'case.validate_statement', '전달 직전 재검증: 선정 확정 → 명세 준비'],
    ['2026-11-11T14:00:00+09:00', 'SCHOLARSHIP_OFFICER', 'work', 'work-seed-notice', 'work.create', '업무 등록: 2027 신규 장학 공고 검토'],
  ];
  return rows.map(([at, role, targetType, targetId, action, summary], index) => ({ id: `audit-seed-${index + 1}`, at, role, action, targetType, targetId, summary, result: 'ok' }));
}

/** Card details for the everyday examples: who asked, the conditions and who works on it together. */
const EXTRA_CARDS: Record<string, Partial<Work>> = {
  committee: { requester: '학생지원팀장', memberIds: ['m-officer', 'm-lee'], requirements: [{ id: 'req-seed-3', text: '안건은 회의 3일 전까지 배포', done: false }] },
  report: { requester: '학생처장', memberIds: ['m-officer', 'm-manager'], requirements: [{ id: 'req-seed-4', text: '학과별 집행 금액 표 포함', done: false }, { id: 'req-seed-5', text: '팀장 사전 검토', done: false }] },
  notice: { memberIds: ['m-officer'], fields: ['due', 'members', 'documents'] },
  settle: { requester: '학생지원팀장', memberIds: ['m-officer'] },
};

/** Synthetic general documents: two filed in a work, two waiting in the inbox to be sorted. */
const EXTRA_DOCUMENTS: DocRecord[] = [
  textDocument('doc-seed-agenda', '장학위원회 안건(안).txt', '[합성자료] 장학위원회 안건(안)\n1. 공모전 입상 학과추천 장학금 선정안\n2. 2학기 집행 현황 보고\n3. 기타', 'folder-seed-committee-f1', 'work-seed-committee', '2026-11-10T11:00:00+09:00'),
  textDocument('doc-seed-members', '위원 참석 명단.csv', '[합성자료] 위원 참석 명단\n구분,이름,소속,참석\n위원장,예시 위원 A,학생처,참석\n위원,예시 위원 B,교무처,참석\n위원,예시 위원 C,기획처,미정\n간사,예시 간사 D,학생지원팀,참석', 'folder-seed-committee-f1', 'work-seed-committee', '2026-11-11T09:20:00+09:00'),
  textDocument('doc-seed-inbox-1', '2학기 장학 집행 현황 통계.csv', '[합성자료] 2학기 장학 집행 현황\n학과,선정 인원,집행 금액\n컴퓨터공학과,6,3000000\n디자인학과,2,1000000\n경영학과,2,1000000', INBOX_FOLDER_ID, null, '2026-11-12T10:10:00+09:00'),
  textDocument('doc-seed-inbox-2', '2027 신규 장학 공고문 초안.txt', '[합성자료] 2027 신규 장학 공고문 초안\n신청 기간과 대상은 확정 전입니다.', INBOX_FOLDER_ID, null, '2026-11-12T10:30:00+09:00'),
];

export function createExtraWorks() {
  const specs: { key: string; title: string; kind: Work['kind']; created: string; due: string; tasks: [string, string, TaskCard['status']][]; events: [string, string, string | null, CalendarEvent['kind']][] }[] = [
    { key: 'committee', title: '장학위원회 회의 준비', kind: 'meeting', created: '2026-11-09T10:00:00+09:00', due: '2026-11-19',
      tasks: [['안건 정리', '2026-11-12', 'done'], ['위원 일정 확인', '2026-11-14', 'doing'], ['회의 자료 배포', '2026-11-18', 'todo']],
      events: [['장학위원회 회의', '2026-11-19', '14:00', 'meeting']] },
    { key: 'report', title: '2학기 장학 집행 현황 보고', kind: 'report', created: '2026-11-10T09:30:00+09:00', due: '2026-12-04',
      tasks: [['집행 실적 집계', '2026-11-27', 'todo'], ['보고서 초안', '2026-12-01', 'todo'], ['팀장 검토 요청', '2026-12-03', 'todo']],
      events: [['집행 현황 보고 제출', '2026-12-04', null, 'deadline']] },
    { key: 'notice', title: '2027 신규 장학 공고 검토', kind: 'general', created: '2026-11-11T14:00:00+09:00', due: '2026-11-27',
      tasks: [['공고문 초안 검토', '2026-11-20', 'todo'], ['예산 범위 확인', '2026-11-25', 'todo']],
      events: [['공고 검토 마감', '2026-11-27', null, 'deadline']] },
    { key: 'settle', title: '1학기 성적우수 장학금 정산', kind: 'report', created: '2026-10-20T09:00:00+09:00', due: '2026-10-31',
      tasks: [['정산 자료 확인', '2026-10-27', 'done'], ['정산 보고', '2026-10-31', 'done']],
      events: [['정산 보고 제출', '2026-10-31', null, 'deadline']] },
  ];
  return {
    works: specs.map((spec): Work => ({ id: `work-seed-${spec.key}`, title: spec.title, kind: spec.kind, request: '합성 예시 업무', dueDate: spec.due, planId: null, programId: null, createdAt: spec.created, closedAt: null, ...workBase(`work-seed-${spec.key}`, EXTRA_CARDS[spec.key]) })),
    folders: specs.flatMap((spec): Folder[] => [
      { id: `folder-seed-${spec.key}`, name: spec.title, parentId: null, workId: `work-seed-${spec.key}`, createdAt: spec.created },
      ...KIND_FOLDERS[spec.kind].map((name, index) => ({ id: `folder-seed-${spec.key}-f${index + 1}`, name, parentId: `folder-seed-${spec.key}`, workId: `work-seed-${spec.key}`, createdAt: spec.created })),
    ]),
    documents: EXTRA_DOCUMENTS,
    tasks: specs.flatMap(spec => spec.tasks.map(([title, dueDate, status], index): TaskCard => ({
      id: `task-seed-${spec.key}-${index + 1}`, workId: `work-seed-${spec.key}`, caseId: null, title, status, dueDate, ownerRole: 'SCHOLARSHIP_OFFICER', source: 'plan', createdAt: spec.created, doneAt: status === 'done' ? spec.created : null,
    }))),
    events: specs.flatMap(spec => spec.events.map(([title, date, time, kind], index): CalendarEvent => ({ id: `event-seed-${spec.key}-${index + 1}`, workId: `work-seed-${spec.key}`, title: `${spec.title} · ${title}`, date, time, kind, createdAt: spec.created }))),
  };
}
