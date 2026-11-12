/**
 * Core workspace model (documents · tasks · calendar). Synthetic data only.
 * Role selection is a preview, not authentication or server authorization.
 */

/** Student support team seats plus the AI actor (docs/planning/10). The earlier ten roles are in docs/planning/11. */
export type RoleCode = 'SCHOLARSHIP_OFFICER' | 'SCHOLARSHIP_MANAGER' | 'IT_ADMIN' | 'AI_SERVICE';

export type WorkKind = 'scholarship' | 'meeting' | 'event' | 'report' | 'general';

export interface Work {
  id: string;
  title: string;
  kind: WorkKind;
  request: string;
  dueDate: string | null;
  planId: string | null;
  programId: string | null;
  createdAt: string;
  closedAt: string | null;
}

export type TaskStatus = 'todo' | 'doing' | 'done';

export interface TaskCard {
  id: string;
  workId: string | null;
  caseId: string | null;
  title: string;
  status: TaskStatus;
  dueDate: string | null;
  ownerRole: RoleCode;
  source: 'plan' | 'manual' | 'system';
  createdAt: string;
  doneAt: string | null;
}

export type EventKind = 'deadline' | 'meeting' | 'milestone';

export interface CalendarEvent {
  id: string;
  workId: string | null;
  title: string;
  date: string;
  time: string | null;
  kind: EventKind;
  createdAt: string;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  workId: string | null;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  at: string;
  role: RoleCode;
  action: string;
  targetType: 'work' | 'task' | 'event' | 'document' | 'case' | 'plan' | 'setting';
  targetId: string;
  /** Short state description. Never document contents, grades, accounts or tokens. */
  summary: string;
  result: 'ok' | 'blocked';
}

export type PlanMode = 'approve' | 'auto';

export interface Settings {
  /** Whether an AI plan needs approval before cards, events and folders are created. */
  planMode: PlanMode;
  /** Home briefing scope. */
  briefing: 'all' | 'deadlines' | 'off';
}

export const DEFAULT_SETTINGS: Settings = { planMode: 'approve', briefing: 'all' };

export const WORK_KIND_LABELS: Record<WorkKind, string> = {
  scholarship: '장학', meeting: '회의', event: '행사', report: '보고·제출', general: '일반',
};
