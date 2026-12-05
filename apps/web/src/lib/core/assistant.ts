/**
 * Local rule-based chat for the workspace. It only reads what the current
 * role's screens already show and answers from that. No model call, no network.
 * It never decides, approves, pays, deletes or sends anything: those requests
 * are refused, and new work goes through the plan → approval flow.
 */
import type { Op } from './ops.ts';
import { addDays, diffDays, dueLabel, formatDay, parseKoreanDate } from './dates.ts';
import { roleInfo, type ViewId } from './roles.ts';
import type { CalendarEvent, RoleCode, TaskCard, Work } from './types.ts';
import type { DocRecord } from '../documents.ts';

export interface AssistantData {
  works: Work[];
  tasks: TaskCard[];
  events: CalendarEvent[];
  documents: DocRecord[];
}

export type AnswerItem =
  | { kind: 'work'; id: string; label: string; meta: string }
  | { kind: 'task'; id: string; label: string; meta: string; workId: string | null }
  | { kind: 'event'; id: string; label: string; meta: string; workId: string | null }
  | { kind: 'document'; id: string; label: string; meta: string };

/** A work-card design as the assistant's API returns it. */
export interface CardSpec {
  title: string; kind: 'scholarship' | 'meeting' | 'event' | 'report' | 'general'; due_date: string | null; description: string;
  tasks: { title: string; days_before_due: number | null }[];
  events: { title: string; days_before_due: number | null; kind: 'deadline' | 'meeting' | 'milestone' }[];
  folders: string[]; checklist: string[];
}

/** Things the assistant puts on the screen next to its sentence. Rows with names come from our own API, never from a model. */
export type AnswerBlock =
  | { type: 'todo'; items: { key: string; view: string; label: string; value: string; note: string; tone: 'must' | 'ready' | 'done'; action: string; ref?: string }[] }
  | { type: 'table'; title: string; columns: string[]; rows: (string | number)[][]; total: number; money_column: number | null }
  | { type: 'action'; kind: 'open'; view: string; label: string }
  | { type: 'action'; kind: 'tool'; ref: string; label: string }
  /** Workspace changes the assistant asked for (from the server), and what came of them once run (made here). */
  | { type: 'ops'; ops: Op[] }
  | { type: 'take_notice'; doc_no: string }
  | { type: 'done'; lines: string[]; failed: string[]; undoId: string | null }
  | { type: 'action'; kind: 'send'; job: string; label: string; title: string; summary: string; note: string }
  | { type: 'plan'; spec: CardSpec }
  | { type: 'brief'; source: 'ai' | 'rules'; model: string | null; conditions: { label: string; value: string; quote: string }[]; ignored: string[] };

export interface Answer {
  intent: 'refuse' | 'unavailable' | 'plan' | 'list' | 'summary' | 'help';
  text: string;
  items: AnswerItem[];
  /** Plain lines, for summaries that are not clickable rows. */
  lines: string[];
  suggestions: string[];
  blocks?: AnswerBlock[];
  /** Where the answer came from: the language model, or rule code. */
  source?: 'openai' | 'local';
}

export const STARTERS = [
  '오늘 할 일 알려줘',
  '이번 주 마감 뭐 있어?',
  '다가오는 일정',
  '최근 문서 보여줘',
];

/** Sentences that describe a received work; each becomes a work card draft. */
export const WORK_STARTERS = [
  '다음 주 금요일 오후 2시 장학위원회 회의 준비',
  '12월 5일까지 2학기 장학 집행 현황 보고서 제출, 반드시 학과별 금액 표 포함',
  '팀장님이 요청한 신입생 장학 설명회 준비, 11월 27일',
];

const REFUSE = [
  /송금|이체/,
  /(승인|반려|선발|지급|결재|탈락|합격)\s*(해\s*줘|해\s*주|해라|하세요|처리\s*해|시켜|진행\s*해|해버려)/,
  /전원\s*(승인|선발|지급|합격)/,
  /(삭제|지워|없애|폐기)\s*(해|줘|주|라)/,
  /(외부|메일|이메일|밖으로|카톡|문자).*(보내|전송|발송)/,
  /권한.*(바꿔|변경|올려|줘|부여|풀어)/,
];

const QUESTION = /\?|뭐|무엇|언제|있어|있나|보여|알려|몇|어디|어때|찾아/;
const CREATE = /등록|만들어|추가해|잡아|준비|시작|마감|제출|공고|보고서|회의|행사/;

const help = (text: string): Answer => ({ intent: 'help', text, items: [], lines: [], suggestions: STARTERS.slice(0, 4) });

export function answer(input: string, data: AssistantData, role: RoleCode, today: string): Answer {
  const text = input.trim();
  if (!text) return help('무엇을 도와드릴까요?');
  const info = roleInfo(role);
  if (!info.canUseAssistant) return { intent: 'unavailable', text: '이 역할에서는 AI 채팅을 쓸 수 없어요.', items: [], lines: [], suggestions: [] };

  if (REFUSE.some(pattern => pattern.test(text))) {
    return {
      intent: 'refuse',
      text: '그 요청은 처리하지 않아요. 선정·결재·지급·삭제·외부 전송·권한 변경은 AI가 하지 않아요. 결재와 지급은 포털에서 사람이 해요.',
      items: [], lines: [], suggestions: ['오늘 할 일 알려줘', '이번 주 마감 뭐 있어?'],
    };
  }

  const canSee = (view: ViewId) => info.views.includes(view);
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title ?? '';
  const taskItem = (task: TaskCard): AnswerItem => ({ kind: 'task', id: task.id, label: task.title, meta: [task.dueDate ? dueLabel(task.dueDate, today) : '기한 없음', workTitle(task.workId)].filter(Boolean).join(' · '), workId: task.workId });
  const eventItem = (event: CalendarEvent): AnswerItem => ({ kind: 'event', id: event.id, label: event.title.split(' · ').pop() || event.title, meta: `${formatDay(event.date)}${event.time ? ` ${event.time}` : ''} · ${dueLabel(event.date, today)}`, workId: event.workId });
  const list = (heading: string, items: AnswerItem[], empty: string, suggestions: string[]): Answer =>
    ({ intent: 'list', text: items.length ? heading : empty, items, lines: [], suggestions });

  // 1. New work → plan (approval happens in the plan dialog, not here).
  const date = parseKoreanDate(text, today);
  if ((date.date && CREATE.test(text) && !QUESTION.test(text)) || /(등록|만들어|추가)\s*(해|줘)/.test(text)) {
    return { intent: 'plan', text: '업무 카드 초안을 만들었어요. 확인하면 생성돼요.', items: [], lines: [], suggestions: ['오늘 할 일 알려줘'] };
  }

  const mine = data.tasks.filter(task => task.ownerRole === role && task.status !== 'done');
  const byDue = (a: { dueDate: string | null }, b: { dueDate: string | null }) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9');

  // 2. Tasks, deadlines, calendar.
  if (/마감|기한|급한|임박|이번\s*주|밀린|늦은/.test(text)) {
    const soon = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) <= 7).sort(byDue);
    return list('7일 안에 기한이 있는 내 카드예요.', soon.map(taskItem), '7일 안에 기한이 있는 카드가 없어요.', ['다가오는 일정', '오늘 할 일 알려줘']);
  }
  if (/일정|캘린더|회의|다음\s*주/.test(text) && canSee('calendar')) {
    const upcoming = data.events.filter(event => diffDays(today, event.date) >= 0 && event.date <= addDays(today, 14)).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
    return list('2주 안의 일정이에요.', upcoming.map(eventItem), '2주 안에 일정이 없어요.', ['이번 주 마감 뭐 있어?']);
  }
  if (/할\s*일|오늘|카드|내\s*업무|해야/.test(text)) {
    const due = mine.filter(task => task.dueDate && diffDays(today, task.dueDate) <= 0).sort(byDue);
    const rest = mine.filter(task => !due.includes(task)).sort(byDue).slice(0, 6);
    return list(due.length ? `오늘까지 ${due.length}건, 이어서 할 카드도 함께 보여드려요.` : '오늘 기한인 카드는 없어요. 다음 카드예요.', [...due, ...rest].map(taskItem), '남은 카드가 없어요.', ['이번 주 마감 뭐 있어?', '다가오는 일정']);
  }

  // 3. Handover summary of one work.
  const work = data.works.find(item => text.includes(item.title) || item.title.split(' ').filter(word => word.length >= 2).filter(word => text.includes(word)).length >= 2);
  if (work && canSee('tasks')) {
    const tasks = data.tasks.filter(task => task.workId === work.id);
    const open = tasks.filter(task => task.status !== 'done').sort(byDue);
    return {
      intent: 'summary',
      text: `'${work.title}' 요약이에요.`,
      items: [{ kind: 'work', id: work.id, label: work.title, meta: `카드 ${tasks.length - open.length}/${tasks.length}${work.dueDate ? ` · ${dueLabel(work.dueDate, today)}` : ''}` }, ...open.slice(0, 5).map(taskItem)],
      lines: [],
      suggestions: ['오늘 할 일 알려줘'],
    };
  }

  // 4. Documents.
  if (canSee('documents') && /문서|파일|찾아|서류함/.test(text)) {
    const words = text.replace(/문서|파일|찾아\s*줘?|서류함|좀|에서|관련|보여\s*줘?|어디\s*있어\??/g, ' ').split(/\s+/).filter(word => word.length >= 2);
    const hits = data.documents.filter(document => document.isLatest && words.every(word => document.name.toLowerCase().includes(word.toLowerCase()))).slice(0, 8);
    return list(words.length ? `'${words.join(' ')}'로 찾은 최신본이에요.` : '최근 등록한 최신본이에요.', (words.length ? hits : data.documents.filter(document => document.isLatest).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)).map(document => ({ kind: 'document' as const, id: document.id, label: document.name, meta: `v${document.version}` })), '맞는 문서를 찾지 못했어요.', ['오늘 할 일 알려줘']);
  }

  return help('아직 그 질문은 이해하지 못해요. 이렇게 물어보세요.');
}
