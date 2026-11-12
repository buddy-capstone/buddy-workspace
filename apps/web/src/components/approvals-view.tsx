"use client";

import { formatDateTime } from '@/lib/core/dates.ts';
import type { ActionPlan } from '@/lib/core/planner.ts';
import { WORK_KIND_LABELS } from '@/lib/core/types.ts';
import { visibleCases } from '@/lib/scholarship/model.ts';
import { Empty, Icon, PageHeader, Panel, StateLabel, won } from './ui';
import { useWorkspace } from './workspace-context';

const PLAN_STATUS: Record<ActionPlan['status'], string> = { draft: '승인 대기', approved: '승인', discarded: '버림' };

export function ApprovalsView() {
  const { data, role, setPlanDraft, openCase } = useWorkspace();
  const plans = [...data.plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const waiting = plans.filter(plan => plan.status === 'draft');
  const decided = plans.filter(plan => plan.status !== 'draft').slice(0, 20);
  const cases = visibleCases(data.cases, role);
  const approvals = cases.filter(record => record.state === 'APPROVAL_PENDING');
  const decidedCases = cases.filter(record => record.award || record.state === 'REJECTED');
  const showPlans = role !== 'FINAL_APPROVER';

  return (
    <>
      <PageHeader title="승인함" meta={`결재 대기 ${approvals.length}건${showPlans ? ` · 계획 승인 대기 ${waiting.length}건` : ''}`} />

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-8">
        <Panel title="결재 대기" count={approvals.length}>
          {approvals.length ? (
            <ul>
              {approvals.map(record => (
                <li key={record.id}>
                  <button type="button" onClick={() => openCase(record.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-block">
                    <span className="min-w-0 flex-1">
                      <strong className="tabular block text-sm">{record.id}</strong>
                      <span className="block truncate text-xs text-muted">{record.studentAlias} · {record.department}</span>
                    </span>
                    <StateLabel state={record.state} className="hidden text-sm sm:inline-flex" />
                    <span className="tabular w-24 text-right text-sm">{won(record.amount)}</span>
                    <Icon name="chevron" size={16} className="text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty icon="inbox">결재 대기 건이 없어요</Empty>}
        </Panel>

        <Panel title="결재 완료" count={decidedCases.length}>
          {decidedCases.length ? (
            <ul>
              {decidedCases.map(record => (
                <li key={record.id}>
                  <button type="button" onClick={() => openCase(record.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-block">
                    <strong className="tabular w-28 shrink-0 text-sm">{record.id}</strong>
                    <span className="min-w-0 flex-1 truncate text-sm text-muted">{record.studentAlias}</span>
                    <StateLabel state={record.state} className="text-sm" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty icon="check">결재한 건이 없어요</Empty>}
        </Panel>
        </div>

        {showPlans && (
          <Panel title="AI 계획" count={plans.length}>
            {plans.length ? (
              <ul>
                {[...waiting, ...decided].map(plan => (
                  <li key={plan.id}>
                    <button type="button" disabled={plan.status !== 'draft'} onClick={() => setPlanDraft(plan)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left enabled:hover:bg-block">
                      <span className={`size-2 shrink-0 rounded-full ${plan.status === 'draft' ? 'bg-accent' : 'bg-border'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{plan.title}</span>
                        <span className="tabular block truncate text-xs text-muted">{WORK_KIND_LABELS[plan.kind]} · 카드 {plan.tasks.length} · 일정 {plan.events.length} · {formatDateTime(plan.decidedAt ?? plan.createdAt)}</span>
                      </span>
                      <span className={`shrink-0 text-xs font-medium ${plan.status === 'draft' ? 'text-accent' : 'text-muted'}`}>{PLAN_STATUS[plan.status]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <Empty icon="spark">아직 만든 계획이 없어요</Empty>}
          </Panel>
        )}
      </div>
    </>
  );
}
