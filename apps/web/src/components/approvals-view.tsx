"use client";

import { Chip } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import type { ActionPlan } from '@/lib/core/planner.ts';
import { WORK_KIND_LABELS } from '@/lib/core/types.ts';
import { visibleCases } from '@/lib/scholarship/model.ts';
import { Empty, Icon, PageHeader, StateChip, won } from './ui';
import { useWorkspace } from './workspace-context';

const PLAN_STATUS: Record<ActionPlan['status'], string> = { draft: '승인 대기', approved: '승인', discarded: '버림' };

export function ApprovalsView() {
  const { data, role, setPlanDraft, openCase } = useWorkspace();
  const plans = [...data.plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const waiting = plans.filter(plan => plan.status === 'draft');
  const decided = plans.filter(plan => plan.status !== 'draft').slice(0, 20);
  const approvals = visibleCases(data.cases, role).filter(record => record.state === 'APPROVAL_PENDING');
  const showPlans = role !== 'FINAL_APPROVER';

  return (
    <>
      <PageHeader title="승인함" meta={`대기 ${waiting.length * Number(showPlans) + approvals.length}건`} />

      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold">결재 대기 <span className="tabular text-muted">{approvals.length}</span></h2>
        {approvals.length ? (
          <ul className="overflow-hidden rounded-xl border border-border bg-surface">
            {approvals.map(record => (
              <li key={record.id} className="border-b border-border/60 last:border-0">
                <button type="button" onClick={() => openCase(record.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-default/50">
                  <strong className="tabular text-sm">{record.id}</strong>
                  <span className="min-w-0 flex-1 truncate text-sm text-muted">{record.studentAlias} · {record.department}</span>
                  <StateChip state={record.state} />
                  <span className="tabular hidden text-sm sm:inline">{won(record.amount)}</span>
                  <Icon name="chevron" size={16} className="text-muted" />
                </button>
              </li>
            ))}
          </ul>
        ) : <Empty icon="inbox">결재 대기 건이 없어요</Empty>}
      </section>

      {showPlans && (
        <>
          <section className="mb-6">
            <h2 className="mb-2 text-sm font-semibold">AI 계획 대기 <span className="tabular text-muted">{waiting.length}</span></h2>
            {waiting.length ? <PlanRows plans={waiting} onOpen={setPlanDraft} /> : <Empty icon="spark">승인을 기다리는 계획이 없어요</Empty>}
          </section>
          {decided.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold">처리한 계획</h2>
              <PlanRows plans={decided} />
            </section>
          )}
        </>
      )}
    </>
  );
}

function PlanRows({ plans, onOpen }: { plans: ActionPlan[]; onOpen?: (plan: ActionPlan) => void }) {
  return (
    <ul className="overflow-hidden rounded-xl border border-border bg-surface">
      {plans.map(plan => (
        <li key={plan.id} className="border-b border-border/60 last:border-0">
          <button type="button" disabled={!onOpen} onClick={() => onOpen?.(plan)} className="flex w-full items-center gap-3 px-4 py-3 text-left enabled:hover:bg-default/50">
            <Chip size="sm" variant="soft" color={plan.status === 'draft' ? 'accent' : 'default'}>{PLAN_STATUS[plan.status]}</Chip>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{plan.title}</span>
              <span className="tabular block truncate text-xs text-muted">{WORK_KIND_LABELS[plan.kind]} · 카드 {plan.tasks.length} · 일정 {plan.events.length} · 폴더 {plan.folders.length}</span>
            </span>
            <span className="tabular hidden shrink-0 text-xs text-muted sm:inline">{formatDateTime(plan.decidedAt ?? plan.createdAt)}</span>
            {onOpen && <Icon name="chevron" size={16} className="text-muted" />}
          </button>
        </li>
      ))}
    </ul>
  );
}
