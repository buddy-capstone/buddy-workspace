"use client";

import { useState } from 'react';
import { Button, Chip } from '@heroui/react';
import type { RoleCode } from '@/lib/core/types.ts';
import { missingDocs, needsAttention, nextStepLabel, PAYOUT_LABELS, PHASES, phaseOf, STATE_LABELS, visibleCases, type PayoutChannel, type Phase, type Program, type ScholarshipCase } from '@/lib/scholarship/model.ts';
import { Dialog, Empty, Icon, inputClass, PageHeader, Segmented, StateChip, won } from './ui';
import { useWorkspace } from './workspace-context';

/** Minimum exposure: roles that do not need the full number see it masked. */
export function maskStudentNo(value: string, role: RoleCode): string {
  return ['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER', 'DEPT_NOMINATOR', 'STUDENT'].includes(role) ? value : value.replace(/.{3}$/, '***');
}

function exportMockStatement(program: Program, cases: ScholarshipCase[], today: string) {
  const header = ['모의 지급명세 (실제 지급 아님 · 합성자료)', `${program.name} ${program.round}`, `생성일 ${today}`];
  const rows = cases.map(record => [record.id, record.studentNo.replace(/.{3}$/, '***'), record.award?.decidedAmount ?? 0, PAYOUT_LABELS[record.payoutChannel], STATE_LABELS[record.state], record.payment?.idempotencyKey ?? ''].join(','));
  const total = cases.reduce((sum, record) => sum + (record.award?.decidedAmount ?? 0), 0);
  const csv = [...header, '', '접수번호,가상학번,승인금액,지급경로,상태,모의요청키', ...rows, `합계,,${total},,,`].join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `모의지급명세_${program.id}_${today}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function ScholarshipView() {
  const { data, role, today, openCase, logExport } = useWorkspace();
  const [phase, setPhase] = useState<Phase | 'all'>('all');
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const program = data.programs[0];
  const cases = visibleCases(data.cases.filter(record => record.programId === program.id), role);
  const approved = data.cases.filter(record => record.programId === program.id && record.award).reduce((sum, record) => sum + (record.award?.decidedAmount ?? 0), 0);
  const search = query.trim().toLowerCase();
  const rows = cases
    .filter(record => (phase === 'all' || phaseOf(record.state) === phase) && (!attentionOnly || needsAttention(record, program)) && (!search || `${record.id} ${record.studentAlias} ${record.studentNo} ${record.department}`.toLowerCase().includes(search)))
    .sort((a, b) => a.id.localeCompare(b.id));
  const payable = cases.filter(record => record.award && phaseOf(record.state) === 'payment');
  const showBudget = ['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER', 'FINAL_APPROVER', 'FINANCE_OFFICER'].includes(role);

  return (
    <>
      <PageHeader title={role === 'STUDENT' ? '내 장학 신청' : program.name}
        meta={<span className="flex flex-wrap items-center gap-2"><span>{program.round}</span><Chip size="sm" variant="soft">규칙 {program.ruleVersion}</Chip><Chip size="sm" variant="soft">모의 결재·지급</Chip></span>}
        actions={<>
          {role === 'DEPT_NOMINATOR' && <Button variant="primary" onPress={() => setAdding(true)}><Icon name="plus" size={16} />추천 등록</Button>}
          {role === 'FINANCE_OFFICER' && <Button variant="outline" isDisabled={!payable.length} onPress={() => { exportMockStatement(program, payable, today); void logExport(program.id, payable.length); }}><Icon name="download" size={16} />모의 지급명세</Button>}
        </>} />

      {showBudget && (
        <div className="mb-4 rounded-xl border border-border bg-surface p-4">
          <div className="mb-2 flex items-baseline justify-between gap-3 text-sm"><span className="text-muted">승인 예산 (모의)</span><span className="tabular font-semibold">{won(approved)} <span className="font-normal text-muted">/ {won(program.budget)}</span></span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-default"><span className="block h-full bg-accent" style={{ width: `${Math.min(100, (approved / program.budget) * 100)}%` }} /></div>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented label="단계" value={phase} onChange={setPhase}
          options={[{ id: 'all', label: '전체', count: cases.length }, ...PHASES.map(item => ({ id: item.id, label: item.label, count: cases.filter(record => phaseOf(record.state) === item.id).length }))]} />
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={attentionOnly} onChange={event => setAttentionOnly(event.target.checked)} className="size-4 accent-[var(--accent)]" />확인 필요만</label>
        <label className="relative ml-auto w-full sm:w-60">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-3 text-muted" />
          <input aria-label="신청 건 검색" type="search" placeholder="접수번호·이름 검색" value={query} onChange={event => setQuery(event.target.value)} className={`${inputClass} pl-9`} />
        </label>
      </div>

      {!rows.length ? <Empty icon="award">{cases.length ? '조건에 맞는 신청 건이 없어요' : '이 역할에서 볼 수 있는 신청 건이 없어요'}</Empty> : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface md:block">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-xs text-muted">
                <th className="px-4 py-2.5 font-medium">접수번호</th><th className="px-2 py-2.5 font-medium">학생</th><th className="px-2 py-2.5 font-medium">학과</th><th className="px-2 py-2.5 font-medium">상태</th><th className="px-2 py-2.5 font-medium">다음 할 일</th><th className="px-2 py-2.5 font-medium">서류</th><th className="px-4 py-2.5 text-right font-medium">금액</th>
              </tr></thead>
              <tbody>
                {rows.map(record => {
                  const missing = missingDocs(record, program).length;
                  return (
                    <tr key={record.id} onClick={() => openCase(record.id)} className="cursor-pointer border-b border-border/60 last:border-0 hover:bg-default/50">
                      <td className="tabular whitespace-nowrap px-4 py-3"><button type="button" onClick={event => { event.stopPropagation(); openCase(record.id); }} className="font-semibold hover:text-accent">{record.id}</button></td>
                      <td className="px-2 py-3"><span className="block">{record.studentAlias}</span><span className="tabular block text-xs text-muted">{maskStudentNo(record.studentNo, role)}</span></td>
                      <td className="whitespace-nowrap px-2 py-3 text-muted">{record.department}</td>
                      <td className="whitespace-nowrap px-2 py-3"><StateChip state={record.state} /></td>
                      <td className="whitespace-nowrap px-2 py-3">{needsAttention(record, program) && <span className="mr-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" aria-label="확인 필요" />}{nextStepLabel(record)}</td>
                      <td className={`tabular whitespace-nowrap px-2 py-3 ${missing ? 'font-semibold text-danger' : 'text-muted'}`}>{program.requiredDocs.length - missing}/{program.requiredDocs.length}</td>
                      <td className="tabular whitespace-nowrap px-4 py-3 text-right">{won(record.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface md:hidden">
            {rows.map(record => (
              <li key={record.id} className="border-b border-border/60 last:border-0">
                <button type="button" onClick={() => openCase(record.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-default">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><strong className="tabular text-sm">{record.id}</strong><StateChip state={record.state} /></span>
                    <span className="mt-0.5 block truncate text-sm text-muted">{record.studentAlias} · {nextStepLabel(record)}</span>
                  </span>
                  <span className="tabular shrink-0 text-sm">{won(record.amount)}</span>
                  <Icon name="chevron" size={16} className="text-muted" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <NominationDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function NominationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { addNomination } = useWorkspace();
  const [form, setForm] = useState({ alias: '', studentNo: 'DEMO-2026-', amount: '500000', channel: 'TUITION_WAIVER' as PayoutChannel });
  const [error, setError] = useState('');
  const save = async () => {
    const result = await addNomination({ alias: form.alias, studentNo: form.studentNo, amount: Number(form.amount), channel: form.channel });
    if (result.ok) { setError(''); setForm({ alias: '', studentNo: 'DEMO-2026-', amount: '500000', channel: 'TUITION_WAIVER' }); onClose(); }
    else setError(result.error);
  };
  return (
    <Dialog title="추천 등록 (합성자료)" open={open} onClose={onClose} size="sm"
      footer={<><Button variant="tertiary" onPress={onClose}>취소</Button><Button variant="primary" onPress={() => void save()}>등록</Button></>}>
      <div className="flex flex-col gap-3">
        <label className="text-sm">표시 이름<input value={form.alias} maxLength={30} placeholder="예시 학생 Z" onChange={event => setForm({ ...form, alias: event.target.value })} className={`${inputClass} mt-1`} /></label>
        <label className="text-sm">가상 학번<input value={form.studentNo} maxLength={20} onChange={event => setForm({ ...form, studentNo: event.target.value.toUpperCase() })} className={`${inputClass} tabular mt-1`} /></label>
        <label className="text-sm">추천 금액 (원)<input type="number" min={1} step={1} value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} className={`${inputClass} tabular mt-1`} /></label>
        <label className="text-sm">지급 경로<select value={form.channel} onChange={event => setForm({ ...form, channel: event.target.value as PayoutChannel })} className={`${inputClass} mt-1`}>{Object.entries(PAYOUT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
