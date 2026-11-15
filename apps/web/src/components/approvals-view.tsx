"use client";

import { Button } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import { visibleCases } from '@/lib/scholarship/model.ts';
import { maskStudentNo } from './scholarship-view';
import { Empty, StateLabel, won } from './ui';
import { useWorkspace } from './workspace-context';

/*
 * Approval register (결재 결과 기록 대장). The approval itself happens in the
 * school's e-approval system; this page lists what waits for its result and
 * keeps the recorded results as ledger rows.
 */
export function ApprovalsView() {
  const { data, role, openCase } = useWorkspace();
  const cases = visibleCases(data.cases, role);
  // The list is fixed and waits for the result of the school's own approval.
  const waiting = cases.filter(record => record.state === 'RECOMMENDED').sort((a, b) => a.id.localeCompare(b.id));
  const recorded = cases.filter(record => record.award || record.state === 'REJECTED')
    .sort((a, b) => (b.award?.recordedAt ?? b.history.at(-1)?.at ?? '').localeCompare(a.award?.recordedAt ?? a.history.at(-1)?.at ?? '') || a.id.localeCompare(b.id));
  const selectedTotal = recorded.reduce((sum, record) => sum + (record.award?.decidedAmount ?? 0), 0);
  const th = 'px-3 py-2.5 font-medium';
  const td = 'px-3 py-2.5';

  return (
    <>
      <div className="mb-5">
        <p className="text-xs font-medium text-muted">학생지원팀 · 장학</p>
        <h1 className="mt-0.5 text-2xl font-semibold">결재 결과 기록 대장</h1>
        <p className="mt-1.5 text-sm text-muted">결재는 학교 전자결재에서 진행 · 여기에는 결과만 기록</p>
      </div>

      <section aria-label="기록 대기" className="mb-6">
        <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold">기록 대기<span className="tabular font-normal text-muted">{waiting.length}</span></h2>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          {waiting.length ? (
            <table className="w-full min-w-[640px] text-[13px]">
              <thead><tr className="border-b border-border bg-block text-left text-xs text-muted">
                <th className={`${th} w-12 text-right`}>No.</th><th className={th}>접수번호</th><th className={th}>학생</th><th className={th}>학과</th><th className={`${th} text-right`}>추천 금액</th><th className={`${th} w-32`} />
              </tr></thead>
              <tbody>
                {waiting.map((record, index) => (
                  <tr key={record.id} className="border-b border-border/70 last:border-0">
                    <td className={`${td} tabular text-right text-muted`}>{index + 1}</td>
                    <td className={`${td} tabular font-semibold`}>{record.id}</td>
                    <td className={td}><span className="font-medium">{record.studentAlias}</span><span className="tabular ml-2 text-xs text-muted">{maskStudentNo(record.studentNo, role)}</span></td>
                    <td className={`${td} text-muted`}>{record.department}</td>
                    <td className={`${td} tabular text-right font-medium`}>{won(record.amount)}</td>
                    <td className="px-3 py-1.5 text-right"><Button size="sm" variant="primary" onPress={() => openCase(record.id)}>결과 기록</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty icon="inbox">결재 결과를 기록할 건이 없어요</Empty>}
        </div>
      </section>

      <section aria-label="기록 완료">
        <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold">기록 완료<span className="tabular font-normal text-muted">{recorded.length}</span></h2>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          {recorded.length ? (
            <table className="w-full min-w-[820px] text-[13px]">
              <thead><tr className="border-b border-border bg-block text-left text-xs text-muted">
                <th className={`${th} w-12 text-right`}>No.</th><th className={th}>접수번호</th><th className={th}>학생</th><th className={th}>결과</th><th className={th}>결재 문서번호</th><th className={th}>결정일</th><th className={th}>기록 시각</th><th className={`${th} text-right`}>선정 금액</th><th className={th}>현재 상태</th>
              </tr></thead>
              <tbody>
                {recorded.map((record, index) => (
                  <tr key={record.id} tabIndex={0} onClick={() => openCase(record.id)} onKeyDown={event => { if (event.key === 'Enter') openCase(record.id); }}
                    className="cursor-pointer border-b border-border/70 outline-none transition-colors last:border-0 hover:bg-stat focus-visible:bg-stat">
                    <td className={`${td} tabular text-right text-muted`}>{index + 1}</td>
                    <td className={`${td} tabular font-semibold`}>{record.id}</td>
                    <td className={`${td} font-medium`}>{record.studentAlias}</td>
                    <td className={`${td} font-medium ${record.award ? 'text-accent' : 'text-muted'}`}>{record.award ? '선정' : '미선정'}</td>
                    <td className={`${td} tabular`}>{record.award?.documentNo ?? '—'}</td>
                    <td className={`${td} tabular text-muted`}>{record.award?.decidedOn ?? '—'}</td>
                    <td className={`${td} tabular text-muted`}>{record.award ? formatDateTime(record.award.recordedAt) : '—'}</td>
                    <td className={`${td} tabular text-right font-medium`}>{record.award ? won(record.award.decidedAmount) : '—'}</td>
                    <td className={td}><StateLabel state={record.state} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="border-t border-border bg-block text-xs text-muted">
                <td colSpan={7} className="tabular px-3 py-2">선정 {recorded.filter(record => record.award).length}건 · 미선정 {recorded.filter(record => !record.award).length}건 · 모의 금액</td>
                <td className="tabular px-3 py-2 text-right font-semibold text-foreground">{won(selectedTotal)}</td><td />
              </tr></tfoot>
            </table>
          ) : <Empty icon="check">결과를 기록한 건이 없어요</Empty>}
        </div>
      </section>
    </>
  );
}
