/**
 * Local rule-based chat for the workspace. It only reads what the current
 * role's screens already show and answers from that. No model call, no network.
 * It never decides, approves, pays, deletes or sends anything: those requests
 * are refused, and new work goes through the plan → approval flow.
 */
import { addDays, diffDays, dueLabel, formatDay, parseKoreanDate } from './dates.ts';
import { roleInfo, type ViewId } from './roles.ts';
import type { CalendarEvent, RoleCode, TaskCard, Work } from './types.ts';
import type { DocRecord } from '../documents.ts';
import { missingDocs, needsAttention, nextStepLabel, PHASES, phaseOf, STATE_LABELS, visibleCases, type Program, type ScholarshipCase } from '../scholarship/model.ts';

export interface AssistantData {
  works: Work[];
  tasks: TaskCard[];
  events: CalendarEvent[];
  documents: DocRecord[];
  cases: ScholarshipCase[];
  programs: Program[];
}

export type AnswerItem =
  | { kind: 'case'; id: string; label: string; meta: string }
  | { kind: 'work'; id: string; label: string; meta: string }
  | { kind: 'task'; id: string; label: string; meta: string; workId: string | null }
  | { kind: 'event'; id: string; label: string; meta: string; workId: string | null }
  | { kind: 'document'; id: string; label: string; meta: string };

export interface Answer {
  intent: 'refuse' | 'unavailable' | 'plan' | 'case' | 'list' | 'summary' | 'help';
  text: string;
  items: AnswerItem[];
  /** Plain lines, for summaries that are not clickable rows. */
  lines: string[];
  suggestions: string[];
}

export const STARTERS = [
  '오늘 할 일 알려줘',
  '이번 주 마감 뭐 있어?',
  '서류 보완이 필요한 건',
  '결재 결과 기록할 건',
  '장학 진행 현황',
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
      text: '그 요청은 처리하지 않아요. 선정·결재·지급·삭제·외부 전송·권한 변경은 AI가 하지 않아요. 결재와 지급은 이 프로그램 밖에서 진행해요.',
      items: [], lines: [], suggestions: ['결재 결과 기록할 건', '서류 보완이 필요한 건'],
    };
  }

  const canSee = (view: ViewId) => info.views.includes(view);
  const program = data.programs[0];
  const cases = canSee('scholarship') ? visibleCases(data.cases, role) : [];
  const caseItem = (record: ScholarshipCase): AnswerItem => ({ kind: 'case', id: record.id, label: `${record.id} · ${record.studentAlias}`, meta: `${STATE_LABELS[record.state]} · ${nextStepLabel(record)}` });
  const workTitle = (id: string | null) => data.works.find(work => work.id === id)?.title ?? '';
  const taskItem = (task: TaskCard): AnswerItem => ({ kind: 'task', id: task.id, label: task.title, meta: [task.dueDate ? dueLabel(task.dueDate, today) : '기한 없음', workTitle(task.workId)].filter(Boolean).join(' · '), workId: task.workId });
  const eventItem = (event: CalendarEvent): AnswerItem => ({ kind: 'event', id: event.id, label: event.title.split(' · ').pop() || event.title, meta: `${formatDay(event.date)}${event.time ? ` ${event.time}` : ''} · ${dueLabel(event.date, today)}`, workId: event.workId });
  const list = (heading: string, items: AnswerItem[], empty: string, suggestions: string[]): Answer =>
    ({ intent: 'list', text: items.length ? heading : empty, items, lines: [], suggestions });

  // 1. A specific application.
  const caseId = text.toUpperCase().match(/APP-\d{4}-\d{3}/)?.[0];
  if (caseId) {
    const record = cases.find(item => item.id === caseId);
    if (!record) return { intent: 'case', text: `${caseId}는 이 역할에서 볼 수 없거나 없는 건이에요.`, items: [], lines: [], suggestions: ['장학 진행 현황'] };
    const missing = program ? missingDocs(record, program) : [];
    const open = record.issues.filter(issue => !issue.resolvedBy);
    return {
      intent: 'case',
      text: `${record.id}는 지금 '${STATE_LABELS[record.state]}' 단계예요.`,
      items: [caseItem(record)],
      lines: [
        `다음 할 일: ${nextStepLabel(record)}`,
        missing.length ? `빠진 서류 ${missing.length}건` : '필수 서류는 모두 있어요',
        open.length ? `미해결 이슈: ${open.map(issue => issue.label).join(', ')}` : '미해결 이슈 없음',
      ],
      suggestions: ['서류 보완이 필요한 건', '결재 결과 기록할 건'],
    };
  }

  // 2. New work → plan (approval happens in the plan dialog, not here).
  const date = parseKoreanDate(text, today);
  if ((date.date && CREATE.test(text) && !QUESTION.test(text)) || /(등록|만들어|추가)\s*(해|줘)/.test(text)) {
    return { intent: 'plan', text: '업무 카드 초안을 만들었어요. 확인하면 생성돼요.', items: [], lines: [], suggestions: ['오늘 할 일 알려줘'] };
  }

  const mine = data.tasks.filter(task => task.ownerRole === role && task.status !== 'done');
  const byDue = (a: { dueDate: string | null }, b: { dueDate: string | null }) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9');

  // 3. Scholarship questions.
  if (cases.length && /결재|승인\s*대기|승인할/.test(text)) {
    return list('명단을 확정했고 결재 결과 기록을 기다리는 건이에요.', cases.filter(record => record.state === 'RECOMMENDED').map(caseItem), '결재 결과를 기록할 건이 없어요.', ['장학 진행 현황']);
  }
  if (cases.length && program && /보완|누락|빠진|서류/.test(text)) {
    return list('서류 보완이 필요한 건이에요.', cases.filter(record => record.state === 'NEEDS_CORRECTION' || (phaseOf(record.state) === 'intake' && missingDocs(record, program).length > 0)).map(caseItem), '서류 보완이 필요한 건이 없어요.', ['확인이 필요한 건', '결재 결과 기록할 건']);
  }
  if (cases.length && /보류|지급|명세/.test(text)) {
    const payment = cases.filter(record => phaseOf(record.state) === 'statement').sort((a, b) => Number(b.state === 'STATEMENT_ON_HOLD') - Number(a.state === 'STATEMENT_ON_HOLD'));
    return list('명세 단계의 건이에요. 재무팀에 넘길 모의 명세까지만 만들어요.', payment.map(caseItem), '명세 단계의 건이 없어요.', ['예산 얼마나 썼어?']);
  }
  if (cases.length && program && /예산|금액|얼마/.test(text)) {
    const approved = data.cases.filter(record => record.programId === program.id && record.award).reduce((sum, record) => sum + (record.award?.decidedAmount ?? 0), 0);
    return { intent: 'summary', text: `${program.name} 모의 예산이에요.`, items: [], lines: [`선정 ${approved.toLocaleString('ko-KR')}원 / 예산 ${program.budget.toLocaleString('ko-KR')}원`, `남은 예산 ${(program.budget - approved).toLocaleString('ko-KR')}원`], suggestions: ['결재 결과 기록할 건'] };
  }
  if (cases.length && program && /확인.{0,2}필요|이슈|문제|주의/.test(text)) {
    return list('확인이 필요한 건이에요.', cases.filter(record => needsAttention(record, program)).map(caseItem), '확인이 필요한 건이 없어요.', ['서류 보완이 필요한 건']);
  }
  if (cases.length && /장학|신청|현황|단계|진행/.test(text) && !/할\s*일|업무함/.test(text)) {
    return {
      intent: 'summary',
      text: `${program?.name ?? '장학'} 신청 ${cases.length}건이에요.`,
      items: [],
      lines: [...PHASES.map(phase => `${phase.label} ${cases.filter(record => phaseOf(record.state) === phase.id).length}건`), ...(program ? [`확인 필요 ${cases.filter(record => needsAttention(record, program)).length}건`] : [])],
      suggestions: ['확인이 필요한 건', '결재 결과 기록할 건'],
    };
  }

  // 4. Tasks, deadlines, calendar.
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

  // 5. Handover summary of one work.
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

  // 6. Documents.
  if (canSee('documents') && /문서|파일|찾아|서류함/.test(text)) {
    const words = text.replace(/문서|파일|찾아\s*줘?|서류함|좀|에서|관련|보여\s*줘?|어디\s*있어\??/g, ' ').split(/\s+/).filter(word => word.length >= 2);
    const hits = data.documents.filter(document => document.isLatest && words.every(word => document.name.toLowerCase().includes(word.toLowerCase()))).slice(0, 8);
    return list(words.length ? `'${words.join(' ')}'로 찾은 최신본이에요.` : '최근 등록한 최신본이에요.', (words.length ? hits : data.documents.filter(document => document.isLatest).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)).map(document => ({ kind: 'document' as const, id: document.id, label: document.name, meta: `v${document.version}` })), '맞는 문서를 찾지 못했어요.', ['오늘 할 일 알려줘']);
  }

  return help('아직 그 질문은 이해하지 못해요. 이렇게 물어보세요.');
}
