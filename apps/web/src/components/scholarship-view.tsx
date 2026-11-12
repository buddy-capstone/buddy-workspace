"use client";

import { useState } from 'react';
import { Button } from '@heroui/react';
import type { RoleCode } from '@/lib/core/types.ts';
import { IMPORT_TEMPLATE, previewNominations } from '@/lib/scholarship/import.ts';
import { RULE_SET } from '@/lib/scholarship/rules.ts';
import { DOC_TYPE_LABELS, missingDocs, needsAttention, nextStepLabel, PAYOUT_LABELS, PHASES, phaseOf, STATE_LABELS, visibleCases, type PayoutChannel, type Phase, type Program, type ScholarshipCase } from '@/lib/scholarship/model.ts';
import { Dialog, Empty, Icon, inputClass, Meta, PageHeader, Segmented, StateLabel, StatCard, won } from './ui';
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
  const [importing, setImporting] = useState(false);
  const [rules, setRules] = useState(false);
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
        meta={<Meta items={[program.round, `규칙 ${program.ruleVersion}`, "모의 결재·지급"]} />}
        actions={<>
          {['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER', 'FINAL_APPROVER', 'COMMITTEE_MEMBER'].includes(role) && <Button variant="outline" onPress={() => setRules(true)}>규정</Button>}
          {['SCHOLARSHIP_OFFICER', 'DEPT_NOMINATOR'].includes(role) && <Button variant="outline" onPress={() => setImporting(true)}><Icon name="upload" size={16} />명단 반입</Button>}
          {role === 'DEPT_NOMINATOR' && <Button variant="primary" onPress={() => setAdding(true)}><Icon name="plus" size={16} />추천 등록</Button>}
          {role === 'FINANCE_OFFICER' && <Button variant="outline" isDisabled={!payable.length} onPress={() => { exportMockStatement(program, payable, today); void logExport(program.id, payable.length); }}><Icon name="download" size={16} />모의 지급명세</Button>}
        </>} />

      {role !== 'STUDENT' && (
        <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="신청" value={cases.length} note={`확인 필요 ${cases.filter(record => needsAttention(record, program)).length}`} onClick={() => { setPhase('all'); setAttentionOnly(false); }} />
          <StatCard tone="gray" label="서류 누락" value={cases.filter(record => phaseOf(record.state) === 'intake' && missingDocs(record, program).length > 0).length} onClick={() => { setPhase('intake'); setAttentionOnly(true); }} />
          <StatCard label="결재 대기" value={cases.filter(record => record.state === 'APPROVAL_PENDING').length} onClick={() => { setPhase('approval'); setAttentionOnly(false); }} />
          {showBudget
            ? <div className="flex min-w-0 flex-col gap-3 rounded-2xl bg-block-strong p-5">
                <span className="text-sm font-medium">승인 예산 (모의)</span>
                <span className="tabular truncate text-[22px] font-semibold leading-none">{won(approved)}</span>
                <span className="flex items-center gap-2"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface"><span className="block h-full bg-accent" style={{ width: `${Math.min(100, (approved / program.budget) * 100)}%` }} /></span><span className="tabular text-xs text-muted">{Math.round((approved / program.budget) * 100)}%</span></span>
              </div>
            : <StatCard tone="gray" label="종료" value={cases.filter(record => phaseOf(record.state) === 'done').length} />}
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
          <div className="hidden overflow-x-auto rounded-2xl bg-block px-2 pb-2 md:block">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted">
                <th className="px-4 py-3 font-medium">접수번호</th><th className="px-2 py-2.5 font-medium">학생</th><th className="px-2 py-2.5 font-medium">학과</th><th className="px-2 py-2.5 font-medium">상태</th><th className="px-2 py-2.5 font-medium">다음 할 일</th><th className="px-2 py-2.5 font-medium">서류</th><th className="px-4 py-2.5 text-right font-medium">금액</th>
              </tr></thead>
              <tbody>
                {rows.map(record => {
                  const missing = missingDocs(record, program).length;
                  return (
                    <tr key={record.id} onClick={() => openCase(record.id)} className="cursor-pointer odd:bg-surface hover:bg-stat [&>td:first-child]:rounded-l-xl [&>td:last-child]:rounded-r-xl">
                      <td className="tabular whitespace-nowrap px-4 py-3"><button type="button" onClick={event => { event.stopPropagation(); openCase(record.id); }} className="font-semibold hover:text-accent">{record.id}</button></td>
                      <td className="px-2 py-3"><span className="block">{record.studentAlias}</span><span className="tabular block text-xs text-muted">{maskStudentNo(record.studentNo, role)}</span></td>
                      <td className="whitespace-nowrap px-2 py-3 text-muted">{record.department}</td>
                      <td className="whitespace-nowrap px-2 py-3"><StateLabel state={record.state} /></td>
                      <td className="whitespace-nowrap px-2 py-3">{needsAttention(record, program) && <span className="mr-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" aria-label="확인 필요" />}{nextStepLabel(record)}</td>
                      <td className={`tabular whitespace-nowrap px-2 py-3 ${missing ? 'font-semibold text-danger' : 'text-muted'}`}>{program.requiredDocs.length - missing}/{program.requiredDocs.length}</td>
                      <td className="tabular whitespace-nowrap px-4 py-3 text-right">{won(record.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col overflow-hidden rounded-2xl bg-block p-1 md:hidden">
            {rows.map(record => (
              <li key={record.id} className="rounded-xl odd:bg-surface">
                <button type="button" onClick={() => openCase(record.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-block-strong">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><strong className="tabular text-sm">{record.id}</strong><StateLabel state={record.state} className="text-xs text-muted" /></span>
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
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
      <Dialog title="규정 · 서류 요건" open={rules} onClose={() => setRules(false)} size="md">
        <div className="flex flex-col gap-4 text-sm">
          <div className="text-muted"><Meta items={[<span key="v" className="font-semibold text-accent">{RULE_SET.rule_version}</span>, "승인된 규칙", "가상 예시 · 실제 규정 아님"]} /></div>
          <div>
            <h3 className="mb-1.5 font-semibold">자격 조건</h3>
            <ul className="rounded-lg border border-border">
              <li className="border-b border-border/60 px-3 py-2">재학 상태 = 재학</li>
              <li className="border-b border-border/60 px-3 py-2">수상 증빙 = 담당자 확인</li>
              <li className="border-b border-border/60 px-3 py-2">학과 추천 = 승인</li>
              <li className="border-b border-border/60 px-3 py-2">등록금성 지급: 기수혜 + 신규 ≤ 등록금</li>
              <li className="px-3 py-2">자료가 없으면 확인 필요 (자동 탈락 없음)</li>
            </ul>
          </div>
          <div>
            <h3 className="mb-1.5 font-semibold">필수 서류</h3>
            <p>{program.requiredDocs.map(type => DOC_TYPE_LABELS[type]).join(' · ')}</p>
          </div>
          <div>
            <h3 className="mb-1.5 font-semibold">결재</h3>
            <p>모의 결재선 · 최종 승인은 사람이 직접 · 예산 {won(program.budget)}</p>
          </div>
        </div>
      </Dialog>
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

const IMPORT_STATUS = { new: '신규', duplicate: '중복', error: '오류' } as const;

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, role, importNominations } = useWorkspace();
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const program = data.programs[0];
  const preview = csv.trim() ? previewNominations(csv, data.cases, program, role === 'DEPT_NOMINATOR' ? '컴퓨터공학과' : null) : null;
  const close = () => { setCsv(''); setFileName(''); setError(''); onClose(); };
  const commit = async () => {
    const result = await importNominations(csv, fileName);
    if (result.ok) close(); else setError(result.error);
  };
  return (
    <Dialog title="명단 반입" open={open} onClose={close} size="lg"
      footer={<><Button variant="tertiary" onPress={close}>취소</Button><Button variant="primary" isDisabled={!preview?.counts.new} onPress={() => void commit()}>{preview?.counts.new ?? 0}건 반입</Button></>}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm font-medium hover:bg-block">
            <Icon name="upload" size={15} />CSV 선택
            <input type="file" accept=".csv,.txt" hidden onChange={async event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) { const text = await file.text(); setFileName(file.name); setCsv(text.slice(0, 200_000)); setError(''); } }} />
          </label>
          <button type="button" onClick={() => { setCsv(IMPORT_TEMPLATE); setFileName('추천 명단 예시.csv'); setError(''); }} className="text-sm font-medium text-accent hover:underline">예시 넣기</button>
          {fileName && <span className="truncate text-sm text-muted">{fileName}</span>}
        </div>
        <textarea aria-label="CSV 내용" rows={4} value={csv} placeholder="학번,이름,학과,금액" onChange={event => { setCsv(event.target.value); setError(''); }} className="tabular w-full resize-y rounded-lg border border-border bg-surface p-3 font-mono text-[13px] outline-none focus:border-accent focus:ring-2 focus:ring-accent/20" />
        {preview?.error && <p role="alert" className="text-sm text-danger">{preview.error}</p>}
        {preview && !preview.error && (
          <>
            <p className="tabular text-sm">신규 <strong className="text-accent">{preview.counts.new}</strong> · 중복 {preview.counts.duplicate} · 오류 <span className={preview.counts.error ? 'font-semibold text-danger' : ''}>{preview.counts.error}</span></p>
            <div className="max-h-64 overflow-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-left text-xs text-muted"><th className="px-3 py-2 font-medium">행</th><th className="px-2 py-2 font-medium">학번</th><th className="px-2 py-2 font-medium">이름</th><th className="px-2 py-2 font-medium">학과</th><th className="px-2 py-2 text-right font-medium">금액</th><th className="px-3 py-2 font-medium">결과</th></tr></thead>
                <tbody>
                  {preview.rows.map(row => (
                    <tr key={row.line} className="border-b border-border/60 last:border-0">
                      <td className="tabular px-3 py-2 text-muted">{row.line}</td><td className="tabular px-2 py-2">{row.studentNo}</td><td className="px-2 py-2">{row.alias}</td><td className="px-2 py-2 text-muted">{row.department}</td>
                      <td className="tabular px-2 py-2 text-right">{row.amount != null ? won(row.amount) : '-'}</td>
                      <td className={`px-3 py-2 text-xs font-semibold ${row.status === 'error' ? 'text-danger' : row.status === 'new' ? 'text-accent' : 'text-muted'}`}>{IMPORT_STATUS[row.status]}{row.message ? ` · ${row.message}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
