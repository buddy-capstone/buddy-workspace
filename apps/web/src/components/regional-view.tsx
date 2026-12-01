"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, toast } from '@heroui/react';
import { Checkbox, Dialog, Fold, Hero, Icon, Segmented, Switch, inputClass, won } from './ui';
import { useWorkspace } from './workspace-context';

/*
 * Regional-talent scholarship screening. The rule runs on the API; this screen
 * picks the source (linked to the mock portal, or the officer's own files),
 * shows every student's result with its reason, lets a person settle a tie at
 * the budget line, and hands the roster over in the portal's upload layout:
 * into the portal's inbox when linked, as a file otherwise.
 *
 * Who does what: BUDDY reads, screens and calculates by itself. A person sets
 * the criteria, settles the tie and presses send. Importing, saving to the
 * ledger, registration, resolution, approval and payment are done by people in
 * the portal; there is no button for them here.
 */

type Sent = { id: number; title: string; row_count: number; total_amount: number; status: 'PENDING' | 'IMPORTED' | 'RETURNED'; created_at: string; note: string };
const SENT_LABELS: Record<Sent['status'], string> = { PENDING: '포털에서 가져오기 대기', IMPORTED: '포털에서 가져감', RETURNED: '돌려보냄' };
const PORTAL_STEPS = ['연계함에서 가져오기', '장학생 생성 화면에서 저장', '일괄 등록 (전체 또는 선택)', '지출결의서 확인 · 상신 · 결재 · 지급'];
const INBOX_URL = `/portal?open=${encodeURIComponent('BUDDY 연계함')}`;
type Row = {
  student_no: string; name: string; dept: string; school: string; region: string; graded: number; top: number; ungraded: number;
  ratio: string; percent: number | null; bracket_label: string; amount: number | null; rank: number | null;
  status: 'FUNDED' | 'TIE' | 'WAITLIST' | 'QUALIFIED' | 'EXCLUDED_GRADE' | 'EXCLUDED_REGION' | 'EXCLUDED_INCOME' | 'REVIEW'; status_label: string; reason: string;
};
type Result = {
  rows: Row[]; term: string; admission_year: number; scholarship: { code: string; name: string };
  summary: {
    students: number; subject_rows: number; qualified: number; funded: number; tie: number; tie_slots: number; payable: number; waitlist: number;
    review: number; excluded_grade: number; excluded_region: number; excluded_income: number; budget: number | null; committed: number | null; budget_note: string | null;
  };
  source: { mode: 'link' | 'file'; interfaces?: { interface: string; label: string; last_rows: number | null; last_at: string | null }[]; layout?: string; file_rows?: number; columns?: { field: string; header: string }[]; info_students?: number | null };
};
type Evidence = { grades: { hs_year: number; hs_semester: number; subject: string; subject_type: string; rank: number | null; achievement: string | null }[] };
type Group = 'target' | 'tie' | 'waitlist' | 'excluded' | 'review' | 'all';

const GROUPS: Record<Group, Row['status'][]> = {
  target: ['FUNDED', 'QUALIFIED'], tie: ['TIE'], waitlist: ['WAITLIST'], excluded: ['EXCLUDED_GRADE', 'EXCLUDED_REGION', 'EXCLUDED_INCOME'], review: ['REVIEW'],
  all: ['FUNDED', 'TIE', 'WAITLIST', 'QUALIFIED', 'REVIEW', 'EXCLUDED_INCOME', 'EXCLUDED_REGION', 'EXCLUDED_GRADE'],
};
const TONE: Record<Row['status'], string> = {
  FUNDED: 'text-accent', QUALIFIED: 'text-accent', TIE: 'text-warning', WAITLIST: 'text-foreground', REVIEW: 'text-danger',
  EXCLUDED_GRADE: 'text-muted', EXCLUDED_REGION: 'text-muted', EXCLUDED_INCOME: 'text-muted',
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(body?.error?.message ?? '요청을 처리하지 못했어요.'), { status: response.status });
  return body as T;
}

async function encode(file: File): Promise<{ name: string; content_base64: string }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return { name: file.name, content_base64: btoa(binary) };
}

const stamp = (at: string | null | undefined) => (at ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(at)) : '');

export function RegionalView() {
  const { seat } = useWorkspace();
  const [sent, setSent] = useState<Sent[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  // One key per roster: pressing send twice for the same roster never makes a second draft.
  const sendKey = useRef<string | null>(null);
  const [mode, setMode] = useState<'link' | 'file'>('link');
  const [ungraded, setUngraded] = useState<'exclude' | 'include'>('exclude');
  const [incomeRule, setIncomeRule] = useState(true);
  const [priority, setPriority] = useState<'ratio' | 'bracket'>('ratio');
  const [gradesFile, setGradesFile] = useState<File | null>(null);
  const [infoFile, setInfoFile] = useState<File | null>(null);
  const [budget, setBudget] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [group, setGroup] = useState<Group>('target');
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<Row | null>(null);
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const gradesInput = useRef<HTMLInputElement>(null);
  const infoInput = useRef<HTMLInputElement>(null);

  const loadSent = useCallback(() => api<{ items: (Sent & { kind: string; doc_no: string | null })[] }>('/api/backend/link/inbox').then(list => setSent(list.items.filter(item => item.kind === 'AWARD_ROSTER' && !item.doc_no))).catch(() => undefined), []);
  useEffect(() => {
    void loadSent();
    // Importing or returning happens in the portal, usually in another tab.
    const onFocus = () => void loadSent();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadSent]);

  const run = async () => {
    if (mode === 'file' && !gradesFile) { toast.danger('고교 성적 파일을 골라 주세요'); return; }
    setBusy(true);
    try {
      const amount = budget.replace(/[^\d]/g, '');
      const body = {
        source: mode, settings: { ungraded, income_rule: incomeRule, priority },
        ...(mode === 'file' ? { grades_file: await encode(gradesFile!), ...(infoFile ? { info_file: await encode(infoFile) } : {}), ...(amount ? { budget: Number(amount) } : {}) } : {}),
      };
      const next = await api<Result>('/api/backend/buddy/regional/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setResult(next);
      setPicked([]);
      sendKey.current = null;
      setGroup(next.summary.tie ? 'tie' : next.summary.qualified ? 'target' : 'all');
    } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(false); }
  };

  // Linked mode needs no input, so the screening starts by itself when the screen opens.
  useEffect(() => {
    const timer = window.setTimeout(() => { void run(); }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openRow = (row: Row) => {
    setOpen(row);
    setEvidence(null);
    if (result?.source.mode === 'link') api<Evidence>(`/api/backend/buddy/regional/students/${row.student_no}/grades`).then(setEvidence).catch(() => setEvidence({ grades: [] }));
  };

  const summary = result?.summary;
  const ties = useMemo(() => result?.rows.filter(row => row.status === 'TIE') ?? [], [result]);
  const tieSettled = !summary?.tie || picked.length === summary.tie_slots;
  const roster = useMemo(() => result?.rows.filter(row => row.status === 'FUNDED' || picked.includes(row.student_no)) ?? [], [result, picked]);
  const shown = result?.rows.filter(row => GROUPS[group].includes(row.status)) ?? [];
  const canExport = Boolean(result && summary && summary.funded > 0 && tieSettled && roster.every(row => row.amount !== null));

  const exportRoster = () => {
    if (!result || !canExport) return;
    const [year, semester] = result.term.split('-');
    const lines = [
      `모의 자료(합성) · ${result.scholarship.name} 대상자 명단 · 포털 장학생 생성 업로드 양식`,
      '학년도,학기,장학금코드,장학금명,학번,성명,학과,금액,지급구분',
      ...roster.map(row => [year, semester, result.scholarship.code, result.scholarship.name, row.student_no, row.name, row.dept, row.amount, '고지서감면'].join(',')),
    ];
    const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `모의_${result.scholarship.name}_대상자_${result.term}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`${roster.length}명의 업로드 파일을 만들었어요`);
  };

  const rosterTotal = roster.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const linkedRun = result?.source.mode === 'link';
  const alreadySent = sent.length > 0 && sent[0].status !== 'RETURNED';
  const pick = (studentNo: string, checked: boolean) => {
    sendKey.current = null;
    setPicked(current => (checked ? [...current, studentNo] : current.filter(id => id !== studentNo)));
  };
  const send = async () => {
    if (!result || !canExport || !seat.canSend) return;
    setSending(true);
    try {
      sendKey.current ??= crypto.randomUUID();
      const done = await api<{ item: Sent; created: boolean }>('/api/backend/link/inbox', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sendKey.current },
        body: JSON.stringify({ kind: 'AWARD_ROSTER', term: result.term, scholarship_code: result.scholarship.code, rows: roster.map(row => ({ student_no: row.student_no, amount: row.amount, pay_type: 'TUITION_WAIVER' })) }),
      });
      setConfirming(false);
      await loadSent();
      toast.success(done.created ? `${done.item.row_count}명의 명단을 포털 연계함에 올렸어요` : '이미 올린 명단이에요');
    } catch (caught) { toast.danger((caught as Error).message); } finally { setSending(false); }
  };

  const linked = result?.source.interfaces?.find(item => item.interface === 'R4');

  return (
    <div className="mx-auto max-w-[760px]">
      <Hero label="한국장학재단 지역인재장학금" title="지역인재 선별"
        value={summary ? (summary.budget === null || summary.committed === null ? `기준 충족 ${summary.qualified}명` : `지급 가능 ${summary.payable}명`) : busy ? '선별하는 중' : '대상자를 골라 드려요'}
        aside={!summary
          ? <Button variant="primary" size="lg" isDisabled={busy} onPress={() => void run()}>{busy ? '선별 중' : '선별 실행'}</Button>
          : linkedRun && seat.canSend && !alreadySent
            ? <Button variant="primary" size="lg" isDisabled={!canExport} onPress={() => setConfirming(true)}><Icon name="send" size={16} />{canExport ? `${roster.length}명 ` : ''}포털로 보내기</Button>
            : linkedRun && alreadySent ? <a href={INBOX_URL} target="_blank" rel="noopener" className="inline-flex h-12 items-center gap-1.5 rounded-[14px] bg-accent px-5 text-[15px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-accent/40">포털 연계함 열기<Icon name="chevron" size={14} /></a>
              : !linkedRun && <Button variant="primary" size="lg" isDisabled={!canExport} onPress={exportRoster}><Icon name="download" size={16} />업로드 파일 받기</Button>}>
        {summary
          ? alreadySent ? <>명단을 포털로 보냈어요 · <b>{SENT_LABELS[sent[0].status]}</b></>
            : summary.budget === null ? <>예산을 넣으면 지급 가능 인원을 계산해요</>
              : !tieSettled ? <>같은 순위 <b>{summary.tie}명 중 {summary.tie_slots}명</b>을 골라야 보낼 수 있어요</>
                : <>기준 충족 {summary.qualified}명 중 예산 <b>{won(summary.budget)}</b>으로</>
          : busy ? '포털에서 신입생 고교 성적을 가져오고 있어요' : '신입생 고교 성적으로 대상자를 골라요'}
      </Hero>

      {summary && ties.length > 0 && !alreadySent && (
        <section className="mb-4 overflow-hidden ios-card">
          <h2 className="px-6 pb-1 pt-4 text-[15px] font-semibold">같은 순위 {ties.length}명 중 {summary.tie_slots}명을 골라 주세요</h2>
          <p className="px-6 pb-3 text-sm text-muted">예산이 한 자리만 남았어요. BUDDY는 고르지 않아요</p>
          {ties.map(row => (
            <div key={row.student_no} className="flex items-center gap-3 border-t border-border px-6 py-3 text-sm">
              <Checkbox label={`${row.name} ${row.student_no}`} checked={picked.includes(row.student_no)} disabled={!picked.includes(row.student_no) && picked.length >= summary.tie_slots}
                onChange={checked => pick(row.student_no, checked)} />
              <span className="tabular ml-auto text-muted">3등급 이내 {row.ratio} · {row.bracket_label}</span>
              <span className="tabular w-28 text-right font-medium">{row.amount === null ? '-' : won(row.amount)}</span>
            </div>
          ))}
        </section>
      )}

      {result && summary && <Fold label={`학생 ${summary.students.toLocaleString('ko-KR')}명 전체 보기`}>
        <p className="mb-4 text-xs text-muted">
          {result.source.mode === 'link'
            ? `포털 연계 · 고교 성적 ${(linked?.last_rows ?? summary.subject_rows).toLocaleString('ko-KR')}행 · ${stamp(linked?.last_at)}에 가져옴`
            : `파일 방식 · ${result.source.layout} · ${(result.source.file_rows ?? 0).toLocaleString('ko-KR')}행 · 읽은 열: ${result.source.columns?.map(item => item.field).join(', ')}`}
          {summary.budget_note && ` · ${summary.budget_note}`}
        </p>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Segmented label="결과 구분" value={group} onChange={setGroup} options={[
            { id: 'target', label: '대상', count: summary.funded + result.rows.filter(row => row.status === 'QUALIFIED').length },
            { id: 'tie', label: '동률', count: summary.tie }, { id: 'waitlist', label: '예비', count: summary.waitlist },
            { id: 'excluded', label: '제외', count: summary.excluded_grade + summary.excluded_region + summary.excluded_income },
            { id: 'review', label: '확인 필요', count: summary.review }, { id: 'all', label: '전체', count: summary.students },
          ]} />
          <div className="flex flex-wrap items-center gap-2">
            {linkedRun && <Button variant="secondary" size="sm" isDisabled={!canExport} onPress={exportRoster}><Icon name="download" size={16} />업로드 파일로 받기</Button>}
          </div>
        </div>

        <div className="overflow-x-auto ios-card">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                {['No', '학번', '성명', '학과', '출신 고교', '3등급 이내', '소득구간', '지급액', '결과'].map((label, index) => <th key={label} className={`px-3 py-2.5 font-medium ${index === 0 ? 'w-12 text-center' : index === 7 ? 'text-right' : ''}`}>{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, index) => (
                <tr key={row.student_no} tabIndex={0} onClick={() => openRow(row)} onKeyDown={event => { if (event.key === 'Enter') openRow(row); }}
                  className="cursor-pointer border-b border-border outline-none last:border-b-0 hover:bg-stat focus-visible:bg-stat">
                  <td className="tabular px-3 py-2 text-center text-muted">{index + 1}</td>
                  <td className="tabular px-3 py-2">{row.student_no}</td>
                  <td className="px-3 py-2">{row.name}</td>
                  <td className="px-3 py-2 text-muted">{row.dept}</td>
                  <td className="px-3 py-2 text-muted">{row.region} {row.school}</td>
                  <td className="tabular px-3 py-2">{row.ratio}{row.percent !== null && <span className="text-muted"> · {row.percent}%</span>}</td>
                  <td className="tabular px-3 py-2">{row.bracket_label}</td>
                  <td className="tabular px-3 py-2 text-right">{row.amount === null ? '-' : won(row.amount)}</td>
                  <td className={`px-3 py-2 font-medium ${TONE[row.status]}`}>{row.status_label}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={9} className="px-3 py-10 text-center text-muted">해당하는 학생이 없어요</td></tr>}
            </tbody>
          </table>
        </div>
      </Fold>}


      <Fold label="선별 기준 · 파일로 하기" defaultOpen={false}>
      <section aria-label="선별 기준" className="mb-4 overflow-hidden ios-card text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <span>3등급 이내 과목이 전체의 절반 이상 · 수도권 고교 제외</span>
          <Segmented label="자료 방식" value={mode} onChange={setMode} options={[{ id: 'link', label: '포털 연계' }, { id: 'file', label: '파일' }]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-2.5">
          <span>등급 없는 과목 <span className="text-xs text-muted">가정</span></span>
          <Segmented label="등급 없는 과목" value={ungraded} onChange={setUngraded} options={[{ id: 'exclude', label: '과목 수에서 제외' }, { id: 'include', label: '포함' }]} />
        </div>
        <div className="border-t border-border px-5 py-2.5"><Switch label="국가장학금 신청 · 9구간 이하" checked={incomeRule} onChange={setIncomeRule} /></div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-2.5">
          <span>예산이 모자랄 때 <span className="text-xs text-muted">가정</span></span>
          <Segmented label="우선순위" value={priority} onChange={setPriority} options={[{ id: 'ratio', label: '성적 비율 순' }, { id: 'bracket', label: '소득구간 순' }]} />
        </div>
        {mode === 'file' && (
          <div className="grid gap-3 border-t border-border px-5 py-4 md:grid-cols-3">
            <FilePick label="고교 성적 파일" file={gradesFile} input={gradesInput} onPick={setGradesFile} />
            <FilePick label="등록금·소득구간 파일 (선택)" file={infoFile} input={infoInput} onPick={setInfoFile} />
            <label className="flex flex-col gap-1.5 text-xs text-muted">예산 (원)
              <input className={inputClass} inputMode="numeric" value={budget} placeholder="174,000,000" onChange={event => setBudget(event.target.value.replace(/[^\d,]/g, ''))} />
            </label>
          </div>
        )}
        <div className="flex justify-end border-t border-border px-5 py-3"><Button variant="secondary" size="sm" isDisabled={busy} onPress={() => void run()}>{busy ? '선별 중' : '이 설정으로 다시 선별'}</Button></div>
      </section>
      </Fold>

      <Dialog title="포털로 보내기" open={confirming} onClose={() => setConfirming(false)} size="sm"
        footer={<><Button variant="tertiary" onPress={() => setConfirming(false)}>취소</Button><Button variant="primary" isDisabled={sending} onPress={() => void send()}>{sending ? '보내는 중' : '보내기'}</Button></>}>
        {result && (
          <div className="text-sm">
            <p className="font-semibold">{result.scholarship.name} · {roster.length}명 · {won(rosterTotal)}</p>
            <p className="mt-1 text-muted">머전대학교 포털의 BUDDY 연계함에 올려요. 원장은 바뀌지 않아요.</p>
            <p className="mt-4 text-xs font-medium text-muted">포털에서 담당자가 할 일</p>
            <ol className="mt-1.5 overflow-hidden rounded-xl border border-border">
              {PORTAL_STEPS.map((step, index) => (
                <li key={step} className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0"><span className="tabular w-4 text-center text-muted">{index + 1}</span>{step}</li>
              ))}
            </ol>
          </div>
        )}
      </Dialog>

      <Dialog title={open ? `${open.student_no} ${open.name}` : ''} open={open !== null} onClose={() => setOpen(null)} size="lg">
        {open && (
          <div className="text-sm">
            <p className={`font-semibold ${TONE[open.status]}`}>{open.status_label}</p>
            <p className="mt-1">{open.reason}</p>
            <p className="mt-1 text-muted">등급 있는 과목 {open.graded} · 3등급 이내 {open.top} · 등급 없는 과목 {open.ungraded}</p>
            {result?.source.mode === 'link' && (
              <div className="mt-4 max-h-[46vh] overflow-y-auto rounded-xl border border-border">
                <table className="w-full text-[13px]">
                  <thead><tr className="border-b border-border text-left text-xs text-muted">{['학년', '학기', '과목', '구분', '등급'].map(label => <th key={label} className="px-3 py-2 font-medium">{label}</th>)}</tr></thead>
                  <tbody>
                    {evidence?.grades.map((grade, index) => (
                      <tr key={index} className={`border-b border-border last:border-b-0 ${grade.rank !== null && grade.rank <= 3 ? 'bg-stat' : ''}`}>
                        <td className="tabular px-3 py-1.5">{grade.hs_year}</td><td className="tabular px-3 py-1.5">{grade.hs_semester}</td>
                        <td className="px-3 py-1.5">{grade.subject}</td><td className="px-3 py-1.5 text-muted">{grade.subject_type}</td>
                        <td className="tabular px-3 py-1.5">{grade.rank ?? `성취도 ${grade.achievement ?? '-'}`}</td>
                      </tr>
                    ))}
                    {!evidence && <tr><td colSpan={5} className="px-3 py-6 text-center text-muted">불러오는 중</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}

function FilePick({ label, file, input, onPick }: { label: string; file: File | null; input: React.RefObject<HTMLInputElement | null>; onPick: (file: File | null) => void }) {
  return (
    <div className="flex flex-col gap-1.5 text-xs text-muted">{label}
      <input ref={input} type="file" accept=".csv,.xlsx" className="sr-only" aria-label={label} onChange={event => onPick(event.target.files?.[0] ?? null)} />
      <button type="button" onClick={() => input.current?.click()} className={`${inputClass} flex items-center gap-2 text-left text-foreground`}>
        <Icon name="upload" size={16} /><span className="truncate">{file ? file.name : '파일 고르기'}</span>
      </button>
    </div>
  );
}
