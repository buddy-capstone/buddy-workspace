"use client";

import { useState } from 'react';
import { Button, toast } from '@heroui/react';
import type { RoleCode } from '@/lib/core/types.ts';
import { IMPORT_TEMPLATE, previewNominations } from '@/lib/scholarship/import.ts';
import { RULE_SET } from '@/lib/scholarship/rules.ts';
import { DOC_TYPE_LABELS, missingDocs, needsAttention, nextStepLabel, PAYOUT_LABELS, PHASES, phaseOf, STATE_LABELS, visibleCases, type PayoutChannel, type Phase, type Program, type ScholarshipCase } from '@/lib/scholarship/model.ts';
import { Dialog, Empty, Icon, inputClass, Meta, RadioGroup, SearchField, StateLabel, Switch, textareaClass, won } from './ui';
import { useWorkspace } from './workspace-context';

/** Minimum exposure: roles that do not need the full number see it masked. */
export function maskStudentNo(value: string, role: RoleCode): string {
  return ['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER'].includes(role) ? value : value.replace(/.{3}$/, '***');
}

function exportMockStatement(program: Program, cases: ScholarshipCase[], today: string) {
  const header = ['모의 지급명세 (실제 지급 아님 · 합성자료)', `${program.name} ${program.round}`, `생성일 ${today}`];
  const rows = cases.map(record => [record.id, record.studentNo.replace(/.{3}$/, '***'), record.award?.decidedAmount ?? 0, PAYOUT_LABELS[record.payoutChannel], record.award?.documentNo ?? '', STATE_LABELS[record.state], record.statement?.idempotencyKey ?? ''].join(','));
  const total = cases.reduce((sum, record) => sum + (record.award?.decidedAmount ?? 0), 0);
  const csv = [...header, '', '접수번호,가상학번,선정금액,지급성격,결재문서번호,상태,모의요청키', ...rows, `합계,,${total},,,,`].join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `모의지급명세_${program.id}_${today}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function ScholarshipView() {
  const { data, role, today, openCase, exportStatement, scholarshipPreset } = useWorkspace();
  const [phase, setPhase] = useState<Phase | 'all'>(scholarshipPreset?.phase ?? 'all');
  const [attentionOnly, setAttentionOnly] = useState(Boolean(scholarshipPreset?.attention));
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
  const ready = cases.filter(record => record.state === 'STATEMENT_READY');
  const officer = role === 'SCHOLARSHIP_OFFICER';
  // Held and unconfirmed cases never reach the file: only what the model marks as handed over is written.
  const exportReady = async () => {
    const result = await exportStatement(program.id);
    if (!result.ok) { toast.danger(result.error); return; }
    exportMockStatement(program, result.cases, today);
    toast.success(`모의 지급명세 ${result.cases.length}건을 내보냈어요`);
  };

  const total = rows.reduce((sum, record) => sum + record.amount, 0);
  const used = Math.min(100, Math.round((approved / program.budget) * 100));

  return (
    <>
      {/* Title bar of the program, in the manner of a school administration screen */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">학생지원팀 · 장학 · 추천형</p>
          <h1 className="mt-0.5 text-2xl font-semibold leading-tight">{program.name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onPress={() => setRules(true)}>규정</Button>
          {officer && <Button variant="outline" isDisabled={!ready.length} onPress={() => void exportReady()}><Icon name="download" size={16} />모의 지급명세 {ready.length}</Button>}
          {officer && <Button variant="outline" onPress={() => setImporting(true)}><Icon name="upload" size={16} />명단 반입</Button>}
          {officer && <Button variant="primary" onPress={() => setAdding(true)}><Icon name="plus" size={16} />추천 등록</Button>}
        </div>
      </div>

      <dl className="mb-4 grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-surface text-sm lg:grid-cols-4">
        {([
          ['회차', program.round],
          ['규칙 버전', program.ruleVersion],
          ['필수 서류', `${program.requiredDocs.length}종`],
        ] as const).map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 border-b border-r border-border px-4 py-3 lg:border-b-0">
            <dt className="text-xs text-muted">{label}</dt><dd className="tabular font-medium">{value}</dd>
          </div>
        ))}
        <div className="flex flex-col gap-1.5 px-4 py-3">
          <dt className="flex justify-between text-xs text-muted"><span>모의 예산</span><span className="tabular">{used}%</span></dt>
          <dd className="tabular font-medium">{won(approved)} <span className="font-normal text-muted">/ {won(program.budget)}</span></dd>
          <span aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-block-strong"><span className="block h-full bg-accent" style={{ width: `${used}%` }} /></span>
        </div>
      </dl>

      {/* Process steps: where every application stands, and a filter at the same time */}
      <ol aria-label="단계" className="mb-4 flex overflow-x-auto rounded-xl border border-border bg-surface [scrollbar-width:none]">
        {[{ id: 'all' as const, label: '전체' }, ...PHASES].map((item, index) => {
          const count = item.id === 'all' ? cases.length : cases.filter(record => phaseOf(record.state) === item.id).length;
          const active = phase === item.id;
          return (
            <li key={item.id} className="flex min-w-[120px] flex-1 items-stretch border-border [&+&]:border-l">
              <button type="button" aria-pressed={active} onClick={() => setPhase(item.id)}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${active ? 'bg-stat' : 'hover:bg-block'}`}>
                <span className={`tabular grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${active ? 'bg-accent text-accent-foreground' : 'bg-block-strong text-muted'}`}>{index === 0 ? <Icon name="list" size={14} /> : index}</span>
                <span className="min-w-0">
                  <span className={`block truncate text-[13px] ${active ? 'font-semibold text-accent' : 'text-muted'}`}>{item.label}</span>
                  <span className="tabular block text-lg font-semibold leading-tight">{count}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Switch label="확인 필요만" checked={attentionOnly} onChange={setAttentionOnly} />
        <SearchField label="신청 건 검색" placeholder="접수번호·이름 검색" value={query} onChange={setQuery} className="ml-auto w-full sm:w-64" />
      </div>

      {!rows.length ? <Empty icon="award" className="rounded-xl border border-border bg-surface">{cases.length ? '조건에 맞는 신청 건이 없어요' : '이 역할에서 볼 수 있는 신청 건이 없어요'}</Empty> : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface md:block">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border bg-block text-left text-xs text-muted">
                  <th className="w-12 px-3 py-2.5 text-right font-medium">No.</th><th className="px-3 py-2.5 font-medium">접수번호</th><th className="px-3 py-2.5 font-medium">학생</th><th className="px-3 py-2.5 font-medium">학과</th>
                  <th className="px-3 py-2.5 font-medium">상태</th><th className="px-3 py-2.5 font-medium">다음 할 일</th><th className="px-3 py-2.5 text-center font-medium">서류</th><th className="px-3 py-2.5 text-right font-medium">금액</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((record, index) => {
                  const missing = missingDocs(record, program).length;
                  return (
                    <tr key={record.id} onClick={() => openCase(record.id)} className="cursor-pointer border-b border-border/70 transition-colors last:border-0 hover:bg-stat">
                      <td className="tabular px-3 py-2.5 text-right text-muted">{index + 1}</td>
                      <td className="tabular whitespace-nowrap px-3 py-2.5"><button type="button" onClick={event => { event.stopPropagation(); openCase(record.id); }} className="font-semibold outline-none hover:text-accent focus-visible:text-accent">{record.id}</button></td>
                      <td className="px-3 py-2.5"><span className="font-medium">{record.studentAlias}</span><span className="tabular ml-2 text-xs text-muted">{maskStudentNo(record.studentNo, role)}</span></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{record.department}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium"><StateLabel state={record.state} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5">{needsAttention(record, program) && <span className="mr-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" aria-label="확인 필요" />}{nextStepLabel(record)}</td>
                      <td className={`tabular whitespace-nowrap px-3 py-2.5 text-center ${missing ? 'font-semibold text-danger' : 'text-muted'}`}>{program.requiredDocs.length - missing}/{program.requiredDocs.length}</td>
                      <td className="tabular whitespace-nowrap px-3 py-2.5 text-right font-medium">{won(record.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-border bg-block text-xs text-muted">
                  <td colSpan={7} className="tabular px-3 py-2">합계 {rows.length}건</td><td className="tabular px-3 py-2 text-right font-semibold text-foreground">{won(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface md:hidden">
            {rows.map(record => (
              <li key={record.id}>
                <button type="button" onClick={() => openCase(record.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none active:bg-stat">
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
            <ul className="rounded-2xl bg-block p-1">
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
            <p>결재는 학교 전자결재에서 진행 · 여기에는 결과만 기록 · 예산 {won(program.budget)}</p>
          </div>
        </div>
      </Dialog>
    </>
  );
}

function NominationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { addNomination } = useWorkspace();
  const [form, setForm] = useState({ alias: '', studentNo: 'DEMO-2026-', department: '', amount: '500000', channel: 'TUITION_WAIVER' as PayoutChannel });
  const [error, setError] = useState('');
  const save = async () => {
    const result = await addNomination({ alias: form.alias, studentNo: form.studentNo, department: form.department, amount: Number(form.amount), channel: form.channel });
    if (result.ok) { setError(''); setForm({ alias: '', studentNo: 'DEMO-2026-', department: '', amount: '500000', channel: 'TUITION_WAIVER' }); onClose(); }
    else setError(result.error);
  };
  return (
    <Dialog title="추천 등록 (합성자료)" open={open} onClose={onClose} size="sm"
      footer={<><Button variant="tertiary" onPress={onClose}>취소</Button><Button variant="primary" onPress={() => void save()}>등록</Button></>}>
      <div className="flex flex-col gap-3">
        <label className="text-sm">표시 이름<input value={form.alias} maxLength={30} placeholder="예시 학생 Z" onChange={event => setForm({ ...form, alias: event.target.value })} className={`${inputClass} mt-1`} /></label>
        <label className="text-sm">가상 학번<input value={form.studentNo} maxLength={20} onChange={event => setForm({ ...form, studentNo: event.target.value.toUpperCase() })} className={`${inputClass} tabular mt-1`} /></label>
        <label className="text-sm">추천 부서<input value={form.department} maxLength={30} placeholder="예시 학과" onChange={event => setForm({ ...form, department: event.target.value })} className={`${inputClass} mt-1`} /></label>
        <label className="text-sm">추천 금액 (원)<input type="number" min={1} step={1} value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} className={`${inputClass} tabular mt-1`} /></label>
        <fieldset className="text-sm"><legend className="mb-1">지급 성격</legend>
          <RadioGroup label="지급 성격" name="nomination-channel" direction="row" value={form.channel} onChange={channel => setForm({ ...form, channel })}
            options={(Object.entries(PAYOUT_LABELS) as [PayoutChannel, string][]).map(([id, label]) => ({ id, label }))} />
        </fieldset>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

const IMPORT_STATUS = { new: '신규', duplicate: '중복', error: '오류' } as const;

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, importNominations } = useWorkspace();
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const program = data.programs[0];
  const preview = csv.trim() ? previewNominations(csv, data.cases, program) : null;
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
          <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-5 text-sm font-medium transition-colors hover:bg-stat hover:text-accent">
            <Icon name="upload" size={16} />CSV 선택
            <input type="file" accept=".csv,.txt" hidden onChange={async event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) { const text = await file.text(); setFileName(file.name); setCsv(text.slice(0, 200_000)); setError(''); } }} />
          </label>
          <button type="button" onClick={() => { setCsv(IMPORT_TEMPLATE); setFileName('추천 명단 예시.csv'); setError(''); }} className="text-sm font-medium text-accent hover:underline">예시 넣기</button>
          {fileName && <span className="truncate text-sm text-muted">{fileName}</span>}
        </div>
        <textarea aria-label="CSV 내용" rows={4} value={csv} placeholder="학번,이름,학과,금액" onChange={event => { setCsv(event.target.value); setError(''); }} className={`${textareaClass} tabular resize-y font-mono text-[13px]`} />
        {preview?.error && <p role="alert" className="text-sm text-danger">{preview.error}</p>}
        {preview && !preview.error && (
          <>
            <p className="tabular text-sm">신규 <strong className="text-accent">{preview.counts.new}</strong> · 중복 {preview.counts.duplicate} · 오류 <span className={preview.counts.error ? 'font-semibold text-danger' : ''}>{preview.counts.error}</span></p>
            <div className="max-h-64 overflow-auto rounded-2xl border border-border">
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
