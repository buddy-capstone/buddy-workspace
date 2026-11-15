"use client";

import { formatDateTime } from '@/lib/core/dates.ts';
import type { ActionPlan } from '@/lib/core/planner.ts';
import { WORK_KIND_LABELS } from '@/lib/core/types.ts';
import { visibleCases } from '@/lib/scholarship/model.ts';
import { cardClass, CountPill, Empty, Icon, listClass, PageHeader, Panel, RowNumber, rowClass, StateLabel, won } from './ui';
import { useWorkspace } from './workspace-context';

const PLAN_STATUS: Record<ActionPlan['status'], string> = { draft: '승인 대기', approved: '승인', discarded: '버림' };

export function ApprovalsView() {
  const { data, role, setPlanDraft, openCase } = useWorkspace();
  const plans = [...data.plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const waiting = plans.filter(plan => plan.status === 'draft');
  const decided = plans.filter(plan => plan.status !== 'draft').slice(0, 20);
  const cases = visibleCases(data.cases, role);
  // The list is locked and waits for the result of the school's own approval.
  const approvals = cases.filter(record => record.state === 'RECOMMENDED');
  const decidedCases = cases.filter(record => record.award || record.state === 'REJECTED');
  const showPlans = true;

  return (
    <>
      <PageHeader title="확정·결재" meta={`결재 결과 기록 대기 ${approvals.length}건 · 계획 승인 대기 ${waiting.length}건`} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="결재 결과 기록 대기" className="flex flex-col gap-3">
            <h2 className="flex h-10 items-center gap-2.5 px-1 text-lg font-medium">결재 결과 기록 대기<CountPill value={approvals.length} /></h2>
            {approvals.length ? (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {approvals.map(record => (
                  <li key={record.id}>
                    <button type="button" onClick={() => openCase(record.id)}
                      className={`flex h-full w-full flex-col gap-3 p-7 text-left outline-none transition-shadow hover:shadow-nav focus-visible:ring-2 focus-visible:ring-accent ${cardClass}`}>
                      <span className="flex items-start justify-between gap-3">
                        <strong className="tabular text-lg font-medium">{record.id}</strong>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/cards/bell.svg" width={24} height={24} alt="" />
                      </span>
                      <span className="text-sm text-muted">
                        <span className="block">{record.studentAlias} · {record.department}</span>
                        <span className="block">결재 결과 기록 대기 · <span className="tabular font-medium text-foreground">{won(record.amount)}</span></span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <div className={cardClass}><Empty icon="inbox">결재 결과를 기록할 건이 없어요</Empty></div>}
          </section>

          <Panel title="결과 기록 완료" count={decidedCases.length}>
            {decidedCases.length ? (
              <ul className={listClass}>
                {decidedCases.map((record, index) => (
                  <li key={record.id}>
                    <button type="button" onClick={() => openCase(record.id)} className={rowClass}>
                      <RowNumber n={index + 1} />
                      <strong className="tabular w-28 shrink-0 font-semibold">{record.id}</strong>
                      <span className="min-w-0 flex-1 truncate text-muted">{record.studentAlias}</span>
                      <StateLabel state={record.state} className="font-medium" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <Empty icon="check">결과를 기록한 건이 없어요</Empty>}
          </Panel>
        </div>

        {showPlans && (
          <Panel title="AI 계획" count={plans.length} className="self-start">
            {plans.length ? (
              <ul className={listClass}>
                {[...waiting, ...decided].map((plan, index) => (
                  <li key={plan.id}>
                    <button type="button" disabled={plan.status !== 'draft'} onClick={() => setPlanDraft(plan)} className={`${rowClass} py-2 disabled:hover:bg-transparent`}>
                      <RowNumber n={index + 1} />
                      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${plan.status === 'draft' ? 'bg-stat text-accent' : 'bg-block text-muted'}`}><Icon name="tasks" size={16} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{plan.title}</span>
                        <span className="tabular block truncate text-xs text-muted">{WORK_KIND_LABELS[plan.kind]} · 카드 {plan.tasks.length} · 일정 {plan.events.length} · {formatDateTime(plan.decidedAt ?? plan.createdAt)}</span>
                      </span>
                      <span className={`shrink-0 text-xs font-medium ${plan.status === 'draft' ? 'text-accent' : 'text-muted'}`}>{PLAN_STATUS[plan.status]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <Empty icon="tasks">아직 만든 계획이 없어요</Empty>}
          </Panel>
        )}
      </div>
    </>
  );
}
