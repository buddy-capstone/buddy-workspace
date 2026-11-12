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
  request_correction: () => ({ key: 'correction', title: '보완 서류 제출', ownerRole: 'DEPT_NOMINATOR', days: 7 }),
  resubmit: () => ({ key: 'recheck', title: '재제출 서류 확인', ownerRole: 'SCHOLARSHIP_OFFICER', days: 2 }),
  submit_approval: () => ({ key: 'approval', title: '결재 대기', ownerRole: 'FINAL_APPROVER', days: 3 }),
  approve: () => ({ key: 'payment', title: '지급 검증', ownerRole: 'FINANCE_OFFICER', days: 3 }),
  validate_payment: after => (after.state === 'PAYMENT_ON_HOLD' ? { key: 'hold', title: '지급 보류 재검토', ownerRole: 'SCHOLARSHIP_OFFICER', days: 2 } : null),
  confirm_result: after => (after.payment && after.payment.observedAmount !== after.payment.plannedAmount ? { key: 'mismatch', title: '지급 결과 불일치 확인', ownerRole: 'FINANCE_OFFICER', days: 2 } : null),
};

const CLOSES: Partial<Record<ActionType, string[]>> = {
  resubmit: ['correction'], start_doc_check: ['recheck'], approve: ['approval'], reject: ['approval'],
  start_payment_validation: ['payment'], release_hold: ['hold'], reconcile: ['mismatch'],
};

export function followUps(after: ScholarshipCase, action: ActionType, workId: string | null, today: string, now: string): { open: TaskCard[]; closeIds: string[] } {
  const next = OPENS[action]?.(after) ?? null;
  const open: TaskCard[] = next ? [{
    id: `task-sys-${after.id}-${next.key}`, workId, caseId: after.id, title: `${next.title} · ${after.id}`, status: 'todo',
    dueDate: addDays(today, next.days), ownerRole: next.ownerRole, source: 'system', createdAt: now, doneAt: null,
  }] : [];
  return { open, closeIds: (CLOSES[action] ?? []).map(key => `task-sys-${after.id}-${key}`) };
}
