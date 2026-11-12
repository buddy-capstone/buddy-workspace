/**
 * Rule-based planner: turns a short work description into a plan of folders,
 * task cards and calendar events. It runs locally; no model or network call.
 *
 * The plan is only a draft. Nothing is created until a person approves it,
 * and unclear input (no date, ambiguous time) is reported, never guessed.
 */
import { addDays, diffDays, parseKoreanDate } from './dates.ts';
import type { CalendarEvent, EventKind, Folder, RoleCode, TaskCard, Work, WorkKind } from './types.ts';

export interface PlanTask { key: string; title: string; dueDate: string | null; ownerRole: RoleCode }
export interface PlanEvent { key: string; title: string; date: string; time: string | null; kind: EventKind }
export interface PlanFolder { key: string; name: string }

export interface ActionPlan {
  id: string;
  input: string;
  kind: WorkKind;
  title: string;
  dueDate: string | null;
  time: string | null;
  headcount: number | null;
  folders: PlanFolder[];
  tasks: PlanTask[];
  events: PlanEvent[];
  checklist: string[];
  /** Things the planner could not determine. Shown to the user before approval. */
  unresolved: string[];
  /** Requests the planner refuses to turn into actions. */
  blocked: string[];
  status: 'draft' | 'approved' | 'discarded';
  createdAt: string;
  decidedAt: string | null;
  decidedBy: RoleCode | null;
}

const KIND_RULES: { kind: WorkKind; pattern: RegExp }[] = [
  { kind: 'scholarship', pattern: /장학|추천\s*명단|수혜/ },
  { kind: 'meeting', pattern: /회의|미팅|간담회|면담/ },
  { kind: 'event', pattern: /행사|설명회|워크숍|세미나|오리엔테이션|박람회|특강/ },
  { kind: 'report', pattern: /보고서|보고|제출|공문|결산|감사\s*자료/ },
];

const BLOCKED_RULES: { pattern: RegExp; message: string }[] = [
  { pattern: /송금|이체|입금\s*해|지급\s*(해|처리|실행)/, message: '지급·송금은 이 프로그램 밖에서 해요. 재무팀에 넘길 모의 지급명세까지만 준비해요.' },
  { pattern: /(전원|모두|전부|일괄)?\s*(승인|선발|반려|탈락)\s*(해|처리|시켜)/, message: '승인·선발·반려는 권한 있는 사람이 직접 결정해요.' },
  { pattern: /삭제|지워|폐기/, message: '문서 삭제는 실행하지 않아요.' },
  { pattern: /외부.{0,6}(전송|보내|공유)|메일.{0,6}보내|문자.{0,6}보내/, message: '외부 전송·발송은 실행하지 않아요.' },
  { pattern: /권한.{0,6}(변경|부여|올려)|규정.{0,6}(변경|수정)/, message: '권한·규정 변경은 실행하지 않아요.' },
];

const SENSITIVE = /\d{6}\s*-\s*[1-4]\d{6}|\d{3}-\d{2,6}-\d{2,6}-?\d{0,3}/g;

type Template = {
  folders: string[];
  /** Day offsets are relative to the due date. */
  tasks: { title: string; offset: number; ownerRole: RoleCode }[];
  events: { title: string; offset: number; kind: EventKind; timed?: boolean }[];
  checklist: string[];
};

const TEMPLATES: Record<WorkKind, Template> = {
  scholarship: {
    folders: ['추천 명단', '수상 증빙', '지급요청서', '검토·명세'],
    tasks: [
      { title: '추천 명단 접수 확인', offset: 0, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '증빙 누락 점검·보완 요청', offset: 2, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '자격·중복수혜 검토', offset: 5, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '명단 확정', offset: 7, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '결재 결과 기록', offset: 10, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '모의 지급명세 전달', offset: 14, ownerRole: 'SCHOLARSHIP_OFFICER' },
    ],
    events: [
      { title: '접수 마감', offset: 0, kind: 'deadline' },
      { title: '검토 완료 목표', offset: 5, kind: 'milestone' },
      { title: '명단 확정 목표', offset: 7, kind: 'milestone' },
      { title: '명세 전달 예정 (모의)', offset: 14, kind: 'milestone' },
    ],
    checklist: ['추천 명단', '수상 증빙', '지급요청서'],
  },
  meeting: {
    folders: ['회의 자료', '회의록'],
    tasks: [
      { title: '안건·자료 준비', offset: -1, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '회의록 정리', offset: 1, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '후속 조치 배정', offset: 2, ownerRole: 'SCHOLARSHIP_OFFICER' },
    ],
    events: [{ title: '', offset: 0, kind: 'meeting', timed: true }],
    checklist: ['안건', '참석자 명단'],
  },
  event: {
    folders: ['기획', '참가자', '결과 보고'],
    tasks: [
      { title: '참가자 안내', offset: -3, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '장소·준비물 확인', offset: -1, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '결과 보고 작성', offset: 3, ownerRole: 'SCHOLARSHIP_OFFICER' },
    ],
    events: [{ title: '', offset: 0, kind: 'meeting', timed: true }],
    checklist: ['계획서', '참가자 명단'],
  },
  report: {
    folders: ['자료', '초안', '제출본'],
    tasks: [
      { title: '자료 수집', offset: -5, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '초안 작성', offset: -2, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '검토·제출', offset: 0, ownerRole: 'SCHOLARSHIP_OFFICER' },
    ],
    events: [{ title: '제출 마감', offset: 0, kind: 'deadline' }],
    checklist: ['제출 양식', '근거 자료'],
  },
  general: {
    folders: ['자료'],
    tasks: [{ title: '', offset: 0, ownerRole: 'SCHOLARSHIP_OFFICER' }],
    events: [{ title: '마감', offset: 0, kind: 'deadline' }],
    checklist: [],
  },
};

const KIND_TITLES: Record<WorkKind, string> = { scholarship: '장학 업무', meeting: '회의', event: '행사', report: '보고·제출', general: '새 업무' };

function hash(text: string): string {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) { value ^= text.charCodeAt(index); value = Math.imul(value, 16777619); }
  return (value >>> 0).toString(36);
}

function extractTitle(input: string, removed: string[], kind: WorkKind): string {
  let text = input;
  for (const part of removed) text = text.replace(part, ' ');
  text = text
    .replace(/\d+\s*명/g, ' ')
    .replace(/(까지|부터|에|마감|기한|대상|총)(?=\s|$|[,.])/g, ' ')
    .replace(/(만들어|등록해|정리해|준비해|잡아|생성해|추가해|시작해|진행해|챙겨)\s*(줘|주세요|줄래)?/g, ' ')
    .replace(/(들어왔어요?|들어왔습니다|있어요?|있습니다|해야\s*해요?|해야\s*합니다|시작|예정|합니다|해요|해줘|이야|입니다)(?=\s|$|[,.])/g, ' ')
    .replace(/[,.!?~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  text = text.replace(/\s*(을|를|이|가|은|는|와|과|의)$/u, '').trim();
  if (text.length < 2) return KIND_TITLES[kind];
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

export function draftPlan(input: string, today: string, now: string = new Date().toISOString()): ActionPlan {
  const blocked = BLOCKED_RULES.filter(rule => rule.pattern.test(input)).map(rule => rule.message);
  const unresolved: string[] = [];
  let request = input.trim().slice(0, 500);
  if (SENSITIVE.test(request)) {
    request = request.replace(SENSITIVE, '[가림]');
    unresolved.push('주민번호·계좌처럼 보이는 숫자는 가리고 저장하지 않았어요.');
  }
  SENSITIVE.lastIndex = 0;

  const kind = KIND_RULES.find(rule => rule.pattern.test(request))?.kind ?? 'general';
  const parsed = parseKoreanDate(request, today);
  unresolved.push(...parsed.warnings);
  const headcountMatch = request.match(/(\d{1,4})\s*명/);
  const headcount = headcountMatch ? Number(headcountMatch[1]) : null;
  const title = extractTitle(request, parsed.matched, kind);
  const template = TEMPLATES[kind];
  const due = parsed.date;
  const id = `plan-${hash(`${request}|${now}`)}`;

  const clamp = (date: string) => (diffDays(today, date) < 0 ? today : date);
  const tasks: PlanTask[] = template.tasks.map((task, index) => ({
    key: `t${index + 1}`,
    title: task.title || `${title} 처리`,
    dueDate: due ? clamp(addDays(due, task.offset)) : null,
    ownerRole: task.ownerRole,
  }));
  const events: PlanEvent[] = due
    ? template.events.map((event, index) => ({
        key: `e${index + 1}`,
        title: event.title ? `${title} · ${event.title}` : title,
        date: addDays(due, event.offset),
        time: event.timed ? parsed.time : null,
        kind: event.kind,
      }))
    : [];
  if (!due) unresolved.push('날짜를 찾지 못했어요. 일정은 만들지 않고 카드에는 기한을 비워 둬요.');
  if (kind === 'scholarship' && headcount === null) unresolved.push('대상 인원을 찾지 못했어요.');

  return {
    id, input: request, kind, title, dueDate: due, time: parsed.time, headcount,
    folders: template.folders.map((name, index) => ({ key: `f${index + 1}`, name })),
    tasks, events, checklist: [...template.checklist], unresolved, blocked,
    status: 'draft', createdAt: now, decidedAt: null, decidedBy: null,
  };
}

export interface PlanResult { work: Work; folders: Folder[]; tasks: TaskCard[]; events: CalendarEvent[] }

/**
 * Builds the records a plan creates. Ids derive from the plan id, so applying
 * the same plan twice overwrites instead of duplicating.
 */
export function applyPlan(plan: ActionPlan, now: string = new Date().toISOString()): PlanResult {
  const workId = `work-${plan.id}`;
  const rootId = `folder-${plan.id}`;
  const work: Work = { id: workId, title: plan.title, kind: plan.kind, request: plan.input, dueDate: plan.dueDate, planId: plan.id, programId: null, createdAt: now, closedAt: null };
  const folders: Folder[] = [
    { id: rootId, name: plan.title, parentId: null, workId, createdAt: now },
    ...plan.folders.map(folder => ({ id: `${rootId}-${folder.key}`, name: folder.name, parentId: rootId, workId, createdAt: now })),
  ];
  const tasks: TaskCard[] = plan.tasks.map(task => ({
    id: `task-${plan.id}-${task.key}`, workId, caseId: null, title: task.title, status: 'todo', dueDate: task.dueDate,
    ownerRole: task.ownerRole, source: 'plan', createdAt: now, doneAt: null,
  }));
  const events: CalendarEvent[] = plan.events.map(event => ({
    id: `event-${plan.id}-${event.key}`, workId, title: event.title, date: event.date, time: event.time, kind: event.kind, createdAt: now,
  }));
  return { work, folders, tasks, events };
}
