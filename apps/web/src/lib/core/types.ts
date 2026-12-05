/**
 * Core workspace model (documents · tasks · calendar). Synthetic data only.
 * The seat comes from the mock portal account; picking one is not authentication.
 */

/** Seats in BUDDY plus the AI actor. A mock-portal account maps onto one of the seats (`seatOf` in roles.ts). */
export type RoleCode = 'SCHOLARSHIP_OFFICER' | 'SCHOLARSHIP_MANAGER' | 'STAFF' | 'IT_ADMIN' | 'AI_SERVICE';

export type WorkKind = 'scholarship' | 'meeting' | 'event' | 'report' | 'general';

/** Optional parts of a work card. The user chooses which ones a card shows. */
export type WorkFieldKey = 'due' | 'requester' | 'requirements' | 'members' | 'documents' | 'description';

export const WORK_FIELDS: { key: WorkFieldKey; label: string }[] = [
  { key: 'due', label: '기한' },
  { key: 'requester', label: '요청자' },
  { key: 'requirements', label: '필수 조건' },
  { key: 'members', label: '함께하는 사람' },
  { key: 'documents', label: '문서' },
  { key: 'description', label: '설명' },
];

export const DEFAULT_WORK_FIELDS: WorkFieldKey[] = ['due', 'requester', 'requirements', 'members', 'documents'];

/** A condition the requester set for the work. Checked off by a person. */
export interface Requirement { id: string; text: string; done: boolean }

/** A field the user added to a work card. */
export interface CustomField { id: string; label: string; value: string }

/** What a received notice said when the work was made from it: each value with the sentence it came from. */
export interface WorkBrief { docNo: string | null; source: 'ai' | 'rules'; conditions: { label: string; value: string; quote: string }[]; ignored: string[] }
/** A calculator that belongs to this work. `ref` says which notice it works on. */
export interface WorkTool { id: 'allocation'; ref: string }

export interface Work {
  id: string;
  title: string;
  kind: WorkKind;
  request: string;
  dueDate: string | null;
  planId: string | null;
  createdAt: string;
  closedAt: string | null;
  description: string;
  /** Who asked for the work, as typed. Free text, not an account. */
  requester: string;
  requirements: Requirement[];
  /** Member ids from the synthetic directory. The owner is always included. */
  memberIds: string[];
  ownerId: string;
  customFields: CustomField[];
  /** Card parts shown for this work. */
  fields: WorkFieldKey[];
  /** Code in the invite link. It only resolves inside this browser's data. */
  inviteCode: string;
  source: 'ai' | 'manual' | 'seed';
  brief?: WorkBrief | null;
  tool?: WorkTool | null;
  /** Set when the work was deleted. A deleted record is kept but not shown, so the deletion can be undone. */
  deletedAt?: string | null;
}

export type TaskStatus = 'todo' | 'doing' | 'done';

export interface TaskCard {
  id: string;
  workId: string | null;
  title: string;
  status: TaskStatus;
  dueDate: string | null;
  ownerRole: RoleCode;
  source: 'plan' | 'manual' | 'system';
  createdAt: string;
  doneAt: string | null;
  deletedAt?: string | null;
}

export type EventKind = 'deadline' | 'meeting' | 'milestone';

export interface CalendarEvent {
  id: string;
  workId: string | null;
  title: string;
  date: string;
  /** Last day of an event that runs over several days. Absent or equal to `date` for a one-day event. */
  endDate?: string | null;
  time: string | null;
  kind: EventKind;
  createdAt: string;
  deletedAt?: string | null;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  workId: string | null;
  createdAt: string;
  deletedAt?: string | null;
}

export interface AuditEvent {
  id: string;
  at: string;
  role: RoleCode;
  action: string;
  targetType: 'work' | 'task' | 'event' | 'document' | 'plan' | 'setting';
  targetId: string;
  /** Short state description. Never document contents, grades, accounts or tokens. */
  summary: string;
  result: 'ok' | 'blocked';
}

export type PlanMode = 'approve' | 'auto';

/** Things either the AI or the user can do. The user decides which, in settings. */
export type ChoiceKey = 'card' | 'send' | 'filing' | 'recheck' | 'screen';
export type Who = 'ai' | 'user';
export const CHOICES: { key: ChoiceKey; label: string; office?: boolean }[] = [
  { key: 'card', label: '업무 카드 만들기' },
  { key: 'filing', label: '올린 문서 폴더 정리' },
  { key: 'send', label: '포털로 보내기', office: true },
  { key: 'screen', label: '지역인재 선별 실행', office: true },
  { key: 'recheck', label: '회수 카드 만들기', office: true },
];
export const DEFAULT_WHO: Record<ChoiceKey, Who> = { card: 'user', send: 'user', filing: 'ai', recheck: 'ai', screen: 'ai' };

export type DepartmentId = 'student-support' | 'international' | 'academic' | 'general-affairs';

export interface Settings {
  /** Whether an AI work card needs a person's confirmation before it is created. */
  planMode: PlanMode;
  /** Home briefing scope. */
  briefing: 'all' | 'deadlines' | 'off';
  /** The department whose own tools show under the common menu. */
  department: DepartmentId;
  /** Card parts a new work card starts with. */
  workFields: WorkFieldKey[];
  /** Who does each choosable thing. Missing keys fall back to `DEFAULT_WHO`. */
  who?: Partial<Record<ChoiceKey, Who>>;
}

export const whoDoes = (settings: Settings, key: ChoiceKey): Who => (key === 'card' ? (settings.planMode === 'auto' ? 'ai' : 'user') : settings.who?.[key] ?? DEFAULT_WHO[key]);

export const DEFAULT_SETTINGS: Settings = { planMode: 'approve', briefing: 'all', department: 'student-support', workFields: DEFAULT_WORK_FIELDS };

export const WORK_KIND_LABELS: Record<WorkKind, string> = {
  scholarship: '장학', meeting: '회의', event: '행사', report: '보고·제출', general: '일반',
};
