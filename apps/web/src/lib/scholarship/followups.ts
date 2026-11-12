/**
 * Follow-up task cards created by case transitions. Titles carry only the
 * case number and a short state, never grades, reasons or account details.
 * Ids derive from the case, so repeating a transition does not duplicate cards.
 */
import { addDays } from '../core/dates.ts';
import type { RoleCode, TaskCard } from '../core/types.ts';
import type { ActionType, ScholarshipCase } from './model.ts';

type FollowUp = { key: string; title: string; ownerRole: RoleCode; days: number };

const OPENS: Partial<Record<ActionType, (after: ScholarshipCase) => FollowUp | null>> = {
  request_correction: () => ({ key: 'correction', title: '보완 서류 받기', ownerRole: 'SCHOLARSHIP_OFFICER', days: 7 }),
  resubmit: () => ({ key: 'recheck', title: '보완 서류 확인', ownerRole: 'SCHOLARSHIP_OFFICER', days: 2 }),
  recommend: () => ({ key: 'approval', title: '결재 결과 기록', ownerRole: 'SCHOLARSHIP_OFFICER', days: 5 }),
  record_approval: () => ({ key: 'statement', title: '전달 직전 재검증', ownerRole: 'SCHOLARSHIP_OFFICER', days: 3 }),
  validate_statement: after => (after.state === 'STATEMENT_ON_HOLD' ? { key: 'hold', title: '명세 보류 재검토', ownerRole: 'SCHOLARSHIP_OFFICER', days: 2 } : null),
};

const CLOSES: Partial<Record<ActionType, string[]>> = {
  resubmit: ['correction'], start_doc_check: ['recheck'], record_approval: ['approval'], record_rejection: ['approval'], reopen: ['approval'],
  validate_statement: ['statement'], release_hold: ['hold'],
};

export function followUps(after: ScholarshipCase, action: ActionType, workId: string | null, today: string, now: string): { open: TaskCard[]; closeIds: string[] } {
  const next = OPENS[action]?.(after) ?? null;
  const open: TaskCard[] = next ? [{
    id: `task-sys-${after.id}-${next.key}`, workId, caseId: after.id, title: `${next.title} · ${after.id}`, status: 'todo',
    dueDate: addDays(today, next.days), ownerRole: next.ownerRole, source: 'system', createdAt: now, doneAt: null,
  }] : [];
  return { open, closeIds: (CLOSES[action] ?? []).map(key => `task-sys-${after.id}-${key}`) };
}
