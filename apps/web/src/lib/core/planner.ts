/**
 * Rule-based planner: turns a short work description into a work card draft
 * (title, due date, conditions, people, folders, task cards, calendar events).
 * It runs locally; no model or network call.
 *
 * The card is only a draft. Nothing is created until a person confirms it,
 * and unclear input (no date, ambiguous time) is reported, never guessed.
 * A draft can be revised by another sentence (`revisePlan`) or edited by hand.
 */
import { addDays, diffDays, formatDay, parseKoreanDate } from './dates.ts';
import { suggestFolder } from './filing.ts';
import type { Member } from './roles.ts';
import { DEFAULT_WORK_FIELDS, type CalendarEvent, type CustomField, type EventKind, type Folder, type RoleCode, type TaskCard, type Work, type WorkBrief, type WorkFieldKey, type WorkKind, type WorkTool } from './types.ts';

export interface PlanTask { key: string; title: string; dueDate: string | null; ownerRole: RoleCode }
export interface PlanEvent { key: string; title: string; date: string; time: string | null; kind: EventKind }
export interface PlanFolder { key: string; name: string }
/** A document already uploaded to the inbox that this work will take in. */
export interface PlanFile { documentId: string; name: string; folderKey: string | null; reason: string }

export interface ActionPlan {
  id: string;
  input: string;
  kind: WorkKind;
  title: string;
  dueDate: string | null;
  time: string | null;
  headcount: number | null;
  description: string;
  requester: string;
  /** Conditions the requester set for the work. */
  requirements: string[];
  memberIds: string[];
  customFields: CustomField[];
  /** Card parts this work shows. */
  fields: WorkFieldKey[];
  files: PlanFile[];
  folders: PlanFolder[];
  tasks: PlanTask[];
  events: PlanEvent[];
  checklist: string[];
  /** Things the planner could not determine. Shown to the user before approval. */
  unresolved: string[];
  /** Requests the planner refuses to turn into actions. */
  blocked: string[];
  /** 'manual' cards are typed by a person; the planner did not write them. */
  source: 'ai' | 'manual';
  status: 'draft' | 'approved' | 'discarded';
  /** Set when the card was drawn from a received notice. */
  brief?: WorkBrief | null;
  tool?: WorkTool | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: RoleCode | null;
}

const KIND_RULES: { kind: WorkKind; pattern: RegExp }[] = [
  // A meeting or report that merely mentions scholarships is still a meeting or a report.
  { kind: 'scholarship', pattern: /장학금?.{0,14}(접수|추천|선발|신청|지급|명단|심사)|추천\s*명단|수혜/ },
  { kind: 'meeting', pattern: /회의|미팅|간담회|면담/ },
  { kind: 'event', pattern: /행사|설명회|워크숍|세미나|오리엔테이션|박람회|특강/ },
  { kind: 'report', pattern: /보고서|보고|제출|공문|결산|감사\s*자료/ },
];

const BLOCKED_RULES: { pattern: RegExp; message: string }[] = [
  { pattern: /송금|이체|입금\s*해|지급\s*(해|처리|실행)/, message: '지급·송금은 포털에서 재무팀이 해요. BUDDY는 지출결의서 초안까지만 준비해요.' },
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
    folders: ['추천 명단', '공문', '검토'],
    tasks: [
      { title: '추천 명단 접수 확인', offset: 0, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '명단 검증·돌려보낼 행 정리', offset: 2, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '등록금 범위·중복 확인', offset: 5, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '포털 연계함으로 보내기', offset: 7, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '포털 등재·일괄 등록 확인', offset: 10, ownerRole: 'SCHOLARSHIP_OFFICER' },
      { title: '지출결의서 초안 준비', offset: 14, ownerRole: 'SCHOLARSHIP_OFFICER' },
    ],
    events: [
      { title: '접수 마감', offset: 0, kind: 'deadline' },
      { title: '검증 완료 목표', offset: 5, kind: 'milestone' },
      { title: '포털로 보내기 목표', offset: 7, kind: 'milestone' },
      { title: '지출결의 상신 목표', offset: 14, kind: 'milestone' },
    ],
    checklist: ['추천 명단', '근거 공문'],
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

/** Folder names the planner gives each kind of work. Used by the seed too. */
export const KIND_FOLDERS: Record<WorkKind, string[]> = {
  scholarship: TEMPLATES.scholarship.folders, meeting: TEMPLATES.meeting.folders, event: TEMPLATES.event.folders,
  report: TEMPLATES.report.folders, general: TEMPLATES.general.folders,
};

const KIND_TITLES: Record<WorkKind, string> = { scholarship: '장학 업무', meeting: '회의', event: '행사', report: '보고·제출', general: '새 업무' };

function hash(text: string): string {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) { value ^= text.charCodeAt(index); value = Math.imul(value, 16777619); }
  return (value >>> 0).toString(36);
}

export function kindOf(text: string): WorkKind {
  return KIND_RULES.find(rule => rule.pattern.test(text))?.kind ?? 'general';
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

const REQUESTER = /([가-힣]{0,5}\s?(?:팀장|처장|과장|부장|실장|교수|학장|계장|국장)님?)\s*(?:이|가|께서|의)?\s*(?:요청|지시|부탁|말씀)(?:하신|하셨|한|받은|으로)?/;
const REQUIREMENT_HEAD = /^(?:필수\s*조건|조건|요구\s*사항)\s*(?:[:：]|은|는)\s*/;
const REQUIREMENT_WORD = /(?:^|\s)(반드시|꼭)\s+/;

/** Clauses that state a condition ("조건: …", "반드시 …"). */
function extractRequirements(text: string): { items: string[]; parts: string[] } {
  const items: string[] = [];
  const parts: string[] = [];
  for (const raw of text.split(/[,.\n;]+/)) {
    const clause = raw.trim();
    if (!clause) continue;
    if (!REQUIREMENT_HEAD.test(clause) && !REQUIREMENT_WORD.test(clause)) continue;
    const item = clause.replace(REQUIREMENT_HEAD, '').replace(REQUIREMENT_WORD, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (item.length >= 2) { items.push(item); parts.push(raw); }
  }
  return { items, parts };
}

function scaffold(kind: WorkKind, title: string, due: string | null, time: string | null, today: string): Pick<ActionPlan, 'folders' | 'tasks' | 'events' | 'checklist'> {
  const template = TEMPLATES[kind];
  const clamp = (date: string) => (diffDays(today, date) < 0 ? today : date);
  return {
    folders: template.folders.map((name, index) => ({ key: `f${index + 1}`, name })),
    tasks: template.tasks.map((task, index) => ({ key: `t${index + 1}`, title: task.title || `${title} 처리`, dueDate: due ? clamp(addDays(due, task.offset)) : null, ownerRole: task.ownerRole })),
    events: due ? template.events.map((event, index) => ({ key: `e${index + 1}`, title: event.title ? `${title} · ${event.title}` : title, date: addDays(due, event.offset), time: event.timed ? time : null, kind: event.kind })) : [],
    checklist: [...template.checklist],
  };
}

/** Puts each attached file in the folder of this card that fits it, when one does. */
export function fileIntoFolders(files: { documentId: string; name: string; text?: string }[], folders: PlanFolder[], previous: PlanFile[] = []): PlanFile[] {
  return files.map(file => {
    const kept = previous.find(item => item.documentId === file.documentId);
    if (kept && (kept.folderKey === null || folders.some(folder => folder.key === kept.folderKey)) && kept.reason === '직접 지정') return kept;
    const hit = suggestFolder(file.name, file.text ?? '', folders);
    return { documentId: file.documentId, name: file.name, folderKey: hit ? folders[hit.index].key : null, reason: hit ? hit.reason : '맞는 폴더 없음 · 업무 폴더에 둠' };
  });
}

export interface DraftOptions {
  /** Card parts a new card starts with (the user's default). */
  fields?: WorkFieldKey[];
  /** Directory used to recognise collaborator names. */
  members?: Member[];
  /** Documents already in the inbox that came with the request. */
  files?: { documentId: string; name: string; text: string }[];
}

export function draftPlan(input: string, today: string, now: string = new Date().toISOString(), options: DraftOptions = {}): ActionPlan {
  const blocked = BLOCKED_RULES.filter(rule => rule.pattern.test(input)).map(rule => rule.message);
  const unresolved: string[] = [];
  let request = input.trim().slice(0, 500);
  if (SENSITIVE.test(request)) {
    request = request.replace(SENSITIVE, '[가림]');
    unresolved.push('주민번호·계좌처럼 보이는 숫자는 가리고 저장하지 않았어요.');
  }
  SENSITIVE.lastIndex = 0;

  const kind = kindOf(request);
  const parsed = parseKoreanDate(request, today);
  unresolved.push(...parsed.warnings);
  const headcountMatch = request.match(/(\d{1,4})\s*명/);
  const headcount = headcountMatch ? Number(headcountMatch[1]) : null;
  const requesterMatch = request.match(REQUESTER);
  const requirements = extractRequirements(request);
  const members = (options.members ?? []).filter(member => request.includes(member.name));
  const memberParts = members.map(member => request.match(new RegExp(`${member.name}\\s*(?:팀장|주무관|담당|님|씨)?\\s*(?:과|와|랑|이랑|하고)?\\s*(?:함께|같이)?`))?.[0] ?? member.name);
  // A refused request never becomes a title or a task name.
  const refused = blocked.length ? request.split(/[,.\n;]+|하고\s/).filter(clause => BLOCKED_RULES.some(rule => rule.pattern.test(clause))) : [];
  const title = extractTitle(request, [...refused, ...parsed.matched, ...(requesterMatch ? [requesterMatch[0]] : []), ...requirements.parts, ...memberParts], kind);
  const due = parsed.date;
  const id = `plan-${hash(`${request}|${now}`)}`;
  const parts = scaffold(kind, title, due, parsed.time, today);
  if (!due) unresolved.push('날짜를 찾지 못했어요. 일정은 만들지 않고 카드에는 기한을 비워 둬요.');
  if (kind === 'scholarship' && headcount === null) unresolved.push('대상 인원을 찾지 못했어요.');

  const fields = new Set<WorkFieldKey>(options.fields ?? DEFAULT_WORK_FIELDS);
  if (due) fields.add('due');
  if (requesterMatch) fields.add('requester');
  if (requirements.items.length) fields.add('requirements');
  if (members.length) fields.add('members');
  if (options.files?.length) fields.add('documents');

  return {
    id, input: request, kind, title, dueDate: due, time: parsed.time, headcount,
    description: '', requester: requesterMatch ? requesterMatch[1].trim() : '', requirements: requirements.items,
    memberIds: members.map(member => member.id), customFields: [], fields: [...fields],
    files: fileIntoFolders(options.files ?? [], parts.folders),
    ...parts, unresolved, blocked, source: 'ai',
    status: 'draft', createdAt: now, decidedAt: null, decidedBy: null,
  };
}

/** Empty card for typing a work by hand. The planner adds nothing to it. */
export function blankPlan(now: string = new Date().toISOString(), fields: WorkFieldKey[] = DEFAULT_WORK_FIELDS): ActionPlan {
  return {
    id: `plan-${hash(`manual|${now}|${Math.random()}`)}`, input: '', kind: 'general', title: '', dueDate: null, time: null, headcount: null,
    description: '', requester: '', requirements: [], memberIds: [], customFields: [], fields: [...fields], files: [],
    folders: [], tasks: [], events: [], checklist: [], unresolved: [], blocked: [], source: 'manual',
    status: 'draft', createdAt: now, decidedAt: null, decidedBy: null,
  };
}

/** Fills (or clears) the folders, task cards and events of a hand-typed card from its title and due date. */
export function suggestStructure(plan: ActionPlan, today: string, on: boolean): ActionPlan {
  if (!on) return { ...plan, folders: [], tasks: [], events: [], checklist: [], files: plan.files.map(file => ({ ...file, folderKey: null, reason: '업무 폴더에 둠' })) };
  const kind = kindOf(plan.title);
  const parts = scaffold(kind, plan.title.trim() || KIND_TITLES[kind], plan.dueDate, plan.time, today);
  return { ...plan, kind, ...parts, files: fileIntoFolders(plan.files, parts.folders) };
}

/** A card the assistant designed, as a draft a person can still edit. Dates count back from the due date; with no due date there are none. */
export function planFromSpec(spec: { title: string; kind: WorkKind; due_date: string | null; description: string; tasks: { title: string; days_before_due: number | null }[];
  events: { title: string; days_before_due: number | null; kind: EventKind }[]; folders: string[]; checklist: string[] },
input: string, today: string, now: string, fields: WorkFieldKey[], role: RoleCode): ActionPlan {
  const due = spec.due_date;
  const day = (offset: number | null) => {
    if (!due) return null;
    const date = addDays(due, -(offset ?? 0));
    return diffDays(today, date) < 0 ? today : date;
  };
  return {
    ...blankPlan(now, spec.description && !fields.includes('description') ? [...fields, 'description'] : fields),
    input: input.slice(0, 500), kind: spec.kind, title: spec.title, dueDate: due, description: spec.description, source: 'ai',
    folders: spec.folders.map((name, index) => ({ key: `f${index + 1}`, name })),
    tasks: spec.tasks.map((task, index) => ({ key: `t${index + 1}`, title: task.title, dueDate: day(task.days_before_due), ownerRole: role })),
    events: due ? spec.events.map((event, index) => ({ key: `e${index + 1}`, title: event.title, date: day(event.days_before_due)!, time: null, kind: event.kind })) : [],
    checklist: spec.checklist,
    unresolved: due ? [] : ['기한을 듣지 못해 날짜와 일정은 비워 뒀어요. 카드에서 기한을 넣어 주세요.'],
  };
}

const nextKey = (prefix: string, keys: string[]) => `${prefix}${keys.reduce((max, key) => Math.max(max, Number(key.slice(prefix.length)) || 0), 0) + 1}`;

const ADD = /추가|넣어|만들어|포함/;
const REMOVE = /빼|삭제|지워|없애|제외/;
const CHANGE = /바꿔|변경|수정|미뤄|당겨|옮겨|(?:으로|로)\s*(?:해|하자|할게|잡아)/;
const COMMAND_TAIL = /(?:을|를|에|에는|으로|로|은|는|도)?\s*(?:추가|넣어|만들어|포함|빼|삭제|지워|없애|제외|바꿔|변경|수정)\s*(?:해|시켜)?\s*(?:줘|주세요|줄래|줄 수 있어)?\??/g;

/**
 * Revises a draft card from one more sentence ("기한을 12월 5일로 바꿔줘",
 * "필수 조건에 '팀장 사전 검토' 추가"). Returns what changed in plain words;
 * `understood` is false when the sentence is not an edit of the card at all.
 */
export function revisePlan(plan: ActionPlan, input: string, today: string, members: Member[] = []): { plan: ActionPlan; changes: string[]; understood: boolean } {
  const text = input.trim().slice(0, 300);
  const changes: string[] = [];
  // Decisions, payments and sending stay refused even while a card is open.
  if (BLOCKED_RULES.some(rule => !/삭제/.test(rule.pattern.source) && rule.pattern.test(text))) return { plan, changes, understood: false };
  let next: ActionPlan = { ...plan, fields: [...plan.fields] };
  const show = (key: WorkFieldKey) => { if (!next.fields.includes(key)) next.fields = [...next.fields, key]; };
  const quoted = text.match(/['"“”‘’「]([^'"“”‘’」]{1,80})['"“”‘’」]/)?.[1]?.trim() ?? null;
  const parsed = parseKoreanDate(text, today);
  const add = ADD.test(text);
  const remove = REMOVE.test(text);
  const change = CHANGE.test(text);
  /** What the sentence is about, once the target word, date and command are taken out. */
  const payload = (target: RegExp) => {
    if (quoted) return quoted;
    let rest = text.replace(target, ' ');
    for (const part of parsed.matched) rest = rest.replace(part, ' ');
    return rest.replace(COMMAND_TAIL, ' ').replace(/[,.!?~:：]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(에|에는|은|는|을|를)\s+/, '').replace(/\s*(을|를|이|가|은|는|에|도|까지)$/u, '').trim().slice(0, 60);
  };
  const dropFrom = <T,>(list: T[], label: (item: T) => string, needle: string): { rest: T[]; removed: T | null } => {
    const hit = needle ? list.find(item => label(item).includes(needle) || needle.includes(label(item))) ?? null : null;
    return { rest: hit ? list.filter(item => item !== hit) : list, removed: hit };
  };
  let handled = false;

  // 기한 없음
  if (/(기한|마감|날짜).{0,8}(없|빼|필요\s*없|지워|삭제|안\s*써)/.test(text)) {
    next = { ...next, dueDate: null, time: null, events: [], tasks: next.tasks.map(task => ({ ...task, dueDate: null })), fields: next.fields.filter(key => key !== 'due') };
    changes.push('기한을 뺐어요. 일정도 함께 뺐어요.');
    handled = true;
  }
  // 필수 조건
  else if (/필수\s*조건|조건|요구\s*사항/.test(text) && (add || remove)) {
    const value = payload(/필수\s*조건|조건|요구\s*사항/);
    if (remove) {
      const result = dropFrom(next.requirements, item => item, value);
      if (result.removed) { next.requirements = result.rest; changes.push(`필수 조건 '${result.removed}'을(를) 뺐어요.`); }
    } else if (value.length >= 2 && !next.requirements.includes(value)) {
      next.requirements = [...next.requirements, value]; show('requirements');
      changes.push(`필수 조건에 '${value}'을(를) 넣었어요.`);
    }
    handled = true;
  }
  // 폴더
  else if (/폴더/.test(text) && (add || remove)) {
    const value = payload(/폴더/);
    if (remove) {
      const result = dropFrom(next.folders, folder => folder.name, value);
      if (result.removed) { next.folders = result.rest; next.files = fileIntoFolders(next.files, next.folders, next.files); changes.push(`'${result.removed.name}' 폴더를 뺐어요.`); }
    } else if (value.length >= 1 && !next.folders.some(folder => folder.name === value)) {
      next.folders = [...next.folders, { key: nextKey('f', next.folders.map(folder => folder.key)), name: value.slice(0, 30) }];
      next.files = fileIntoFolders(next.files, next.folders, next.files);
      changes.push(`'${value.slice(0, 30)}' 폴더를 넣었어요.`);
    }
    handled = true;
  }
  // 제목
  else if (/(제목|업무\s*이름|이름)(을|를|은)?/.test(text) && (change || quoted)) {
    const value = payload(/(제목|업무\s*이름|이름)(을|를|은)?/).replace(/\s*(으로|로)$/u, '');
    if (value.length >= 2) { next.title = value.slice(0, 60); changes.push(`제목을 '${next.title}'(으)로 바꿨어요.`); }
    handled = true;
  }
  // 요청자
  else if (/요청자|지시한\s*사람/.test(text)) {
    const value = payload(/요청자|지시한\s*사람/).replace(/\s*(으로|로|이야|입니다|예요)$/u, '');
    if (value.length >= 2) { next.requester = value.slice(0, 30); show('requester'); changes.push(`요청자를 '${next.requester}'(으)로 적었어요.`); }
    handled = true;
  }
  // 설명
  else if (/^(설명|메모)\s*[:：]/.test(text) || (/설명|메모/.test(text) && (add || change))) {
    const value = (quoted ?? text.replace(/^(설명|메모)\s*[:：]\s*/, '').replace(COMMAND_TAIL, ' ')).replace(/\s+/g, ' ').trim();
    if (value.length >= 2) { next.description = value.slice(0, 300); show('description'); changes.push('설명을 적었어요.'); }
    handled = true;
  }

  // 함께하는 사람 (다른 변경과 같이 올 수 있음)
  const named = members.filter(member => text.includes(member.name));
  if (!handled && named.length) {
    if (remove) {
      next.memberIds = next.memberIds.filter(id => !named.some(member => member.id === id));
      changes.push(`${named.map(member => member.name).join(', ')} 님을 뺐어요.`);
    } else {
      const fresh = named.filter(member => !next.memberIds.includes(member.id));
      if (fresh.length) { next.memberIds = [...next.memberIds, ...fresh.map(member => member.id)]; show('members'); changes.push(`${fresh.map(member => member.name).join(', ')} 님을 함께하는 사람에 넣었어요.`); }
      else changes.push(`${named.map(member => member.name).join(', ')} 님은 이미 들어 있어요.`);
    }
    handled = true;
  }

  // 일정
  if (!handled && /일정/.test(text) && (add || remove)) {
    const value = payload(/일정/);
    if (remove) {
      const result = dropFrom(next.events, event => event.title, value);
      if (result.removed) { next.events = result.rest; changes.push(`'${result.removed.title.split(' · ').pop()}' 일정을 뺐어요.`); }
    } else if (parsed.date) {
      const label = value || '일정';
      next.events = [...next.events, { key: nextKey('e', next.events.map(event => event.key)), title: `${next.title} · ${label}`, date: parsed.date, time: parsed.time, kind: /회의|미팅/.test(label) ? 'meeting' : 'milestone' }];
      changes.push(`${formatDay(parsed.date)}${parsed.time ? ` ${parsed.time}` : ''}에 '${label}' 일정을 넣었어요.`);
    } else changes.push('일정을 넣으려면 날짜가 필요해요.');
    handled = true;
  }
  // 카드(할 일)
  if (!handled && /카드|할\s*일|작업/.test(text) && (add || remove)) {
    const value = payload(/카드|할\s*일|작업/);
    if (remove) {
      const result = dropFrom(next.tasks, task => task.title, value);
      if (result.removed) { next.tasks = result.rest; changes.push(`'${result.removed.title}' 카드를 뺐어요.`); }
    } else if (value.length >= 2) {
      next.tasks = [...next.tasks, { key: nextKey('t', next.tasks.map(task => task.key)), title: value, dueDate: parsed.date, ownerRole: 'SCHOLARSHIP_OFFICER' }];
      changes.push(`'${value}' 카드를 넣었어요.`);
    }
    handled = true;
  }
  // 기한 변경
  if (!handled && parsed.date && (/기한|마감|까지|날짜/.test(text) || change)) {
    const previous = next.dueDate;
    const delta = previous ? diffDays(previous, parsed.date) : 0;
    const clamp = (date: string) => (diffDays(today, date) < 0 ? today : date);
    next = {
      ...next, dueDate: parsed.date, time: parsed.time ?? next.time,
      tasks: previous ? next.tasks.map(task => (task.dueDate ? { ...task, dueDate: clamp(addDays(task.dueDate, delta)) } : task)) : next.tasks,
      events: previous
        ? next.events.map(event => ({ ...event, date: addDays(event.date, delta), time: event.kind === 'meeting' && parsed.time ? parsed.time : event.time }))
        : [...next.events, { key: nextKey('e', next.events.map(event => event.key)), title: `${next.title} · 마감`, date: parsed.date, time: null, kind: 'deadline' }],
    };
    show('due');
    changes.push(previous ? `기한을 ${formatDay(parsed.date)}로 바꾸고 카드·일정 날짜를 ${Math.abs(delta)}일 ${delta >= 0 ? '뒤로' : '앞으로'} 옮겼어요.` : `기한을 ${formatDay(parsed.date)}로 잡았어요.`);
    changes.push(...parsed.warnings);
    handled = true;
  }
  // 대상을 말하지 않고 빼 달라는 경우
  if (!handled && remove) {
    const value = payload(/$^/);
    const task = dropFrom(next.tasks, item => item.title, value);
    const event = dropFrom(next.events, item => item.title, value);
    const folder = dropFrom(next.folders, item => item.name, value);
    const requirement = dropFrom(next.requirements, item => item, value);
    if (task.removed) { next.tasks = task.rest; changes.push(`'${task.removed.title}' 카드를 뺐어요.`); }
    else if (event.removed) { next.events = event.rest; changes.push(`'${event.removed.title.split(' · ').pop()}' 일정을 뺐어요.`); }
    else if (folder.removed) { next.folders = folder.rest; next.files = fileIntoFolders(next.files, next.folders, next.files); changes.push(`'${folder.removed.name}' 폴더를 뺐어요.`); }
    else if (requirement.removed) { next.requirements = requirement.rest; changes.push(`필수 조건 '${requirement.removed}'을(를) 뺐어요.`); }
  }
  return { plan: changes.length ? next : plan, changes, understood: handled || changes.length > 0 };
}

export interface PlanResult { work: Work; folders: Folder[]; tasks: TaskCard[]; events: CalendarEvent[]; moves: { documentId: string; folderId: string }[] }

/**
 * Builds the records a card creates. Ids derive from the plan id, so applying
 * the same plan twice overwrites instead of duplicating.
 */
export function applyPlan(plan: ActionPlan, now: string = new Date().toISOString(), ownerId = 'm-officer'): PlanResult {
  const workId = `work-${plan.id}`;
  const rootId = `folder-${plan.id}`;
  const title = plan.title.trim() || KIND_TITLES[plan.kind];
  const work: Work = {
    id: workId, title, kind: plan.kind, request: plan.input, dueDate: plan.dueDate, planId: plan.id, createdAt: now, closedAt: null,
    description: plan.description, requester: plan.requester,
    requirements: plan.requirements.map((text, index) => ({ id: `${workId}-r${index + 1}`, text, done: false })),
    memberIds: [...new Set([ownerId, ...plan.memberIds])], ownerId, customFields: plan.customFields.filter(field => field.label.trim()),
    fields: [...plan.fields], inviteCode: hash(`${plan.id}|invite`), source: plan.source,
    ...(plan.brief ? { brief: plan.brief } : {}), ...(plan.tool ? { tool: plan.tool } : {}),
  };
  const folders: Folder[] = [
    { id: rootId, name: title, parentId: null, workId, createdAt: now },
    ...plan.folders.map(folder => ({ id: `${rootId}-${folder.key}`, name: folder.name, parentId: rootId, workId, createdAt: now })),
  ];
  const tasks: TaskCard[] = plan.tasks.map(task => ({
    id: `task-${plan.id}-${task.key}`, workId, title: task.title, status: 'todo', dueDate: task.dueDate,
    ownerRole: task.ownerRole, source: 'plan', createdAt: now, doneAt: null,
  }));
  const events: CalendarEvent[] = plan.events.map(event => ({
    id: `event-${plan.id}-${event.key}`, workId, title: event.title, date: event.date, time: event.time, kind: event.kind, createdAt: now,
  }));
  // A hand-typed card with a due date still shows up on the calendar.
  if (plan.source === 'manual' && plan.dueDate && !events.length) {
    events.push({ id: `event-${plan.id}-due`, workId, title: `${title} · 마감`, date: plan.dueDate, time: plan.time, kind: 'deadline', createdAt: now });
  }
  const moves = plan.files.map(file => ({ documentId: file.documentId, folderId: file.folderKey && plan.folders.some(folder => folder.key === file.folderKey) ? `${rootId}-${file.folderKey}` : rootId }));
  return { work, folders, tasks, events, moves };
}
