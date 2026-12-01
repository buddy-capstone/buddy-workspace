"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, toast } from '@heroui/react';
import { Checkbox, Dialog, Empty, Fold, Hero, Icon, Segmented, inputClass, won } from './ui';
import { useWorkspace } from './workspace-context';

/*
 * Payment voucher preparation. BUDDY reads the rows the office registered in
 * the portal (or takes the rows a person sent over from a portal screen),
 * writes the voucher drafts the officer would otherwise type, and puts a draft
 * in the portal's inbox when the officer says so.
 *
 * Who does what: reading, splitting by payment type, adding up, proposing the
 * basis document and setting aside unpayable rows is automatic. Choosing the
 * rows, wording the summary and sending are the officer's. Checking, editing,
 * submitting, approval and payment happen in the portal; there is no button for
 * them here.
 */

type Award = { id: number; student_no: string; name: string; dept: string; scholarship_code: string; scholarship: string; amount: number; pay_type: string; ready: number };
type Doc = { doc_no: string; title: string; dated_on: string; hint: string; approved: number };
type Selection = { id: number; title: string; row_count: number; total_amount: number; created_at: string; sender: string };
type Candidates = { term: string; awards: Award[]; documents: Doc[]; selections: Selection[]; picked: number[] };
type Draft = {
  key: string; scholarship_code: string; scholarship: string; pay_type: string; pay_label: string; title: string; summary: string; account: string;
  headcount: number; total_amount: number; award_ids: number[]; basis: { doc_no: string; title: string } | null;
  held: { student_no: string; name: string; amount: number; reason: string }[]; checks: string[];
};
type Sent = { id: number; kind: string; title: string; row_count: number; total_amount: number; status: 'PENDING' | 'IMPORTED' | 'RETURNED'; created_at: string; note: string };

const PAY_LABELS: Record<string, string> = { CASH: '개인계좌지급', TUITION_WAIVER: '고지서감면', LOAN_REPAY: '대출상환' };
const HOLD: Record<string, string> = { CASH: '계좌 미등록', LOAN_REPAY: '가상계좌 미등록' };
const SENT_LABELS: Record<Sent['status'], string> = { PENDING: '포털에서 가져오기 대기', IMPORTED: '포털에서 결의서로 만듦', RETURNED: '돌려보냄' };
const PORTAL_STEPS = ['연계함에서 가져오기', '지출결의서 확인 · 수정 · 저장', '상신', '팀장 결재 · 재무팀 확인 · 지급 · 확정'];
const portalUrl = (menu: string) => `/portal?open=${encodeURIComponent(menu)}`;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? '요청을 처리하지 못했어요.');
  return body as T;
}
const stamp = (at: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(at));

export function VoucherView() {
  const { seat } = useWorkspace();
  const [data, setData] = useState<Candidates | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [code, setCode] = useState('all');
  const [picked, setPicked] = useState<number[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [edits, setEdits] = useState<Record<string, { summary: string; note: string; edoc: string }>>({});
  const [sent, setSent] = useState<Sent[]>([]);
  const [confirming, setConfirming] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per draft: pressing send twice never makes a second item in the portal.
  const keys = useRef<Record<string, string>>({});

  const load = useCallback((selection?: number) => Promise.all([
    api<Candidates>(`/api/backend/buddy/vouchers/candidates${selection ? `?selection=${selection}` : ''}`),
    api<{ items: Sent[] }>('/api/backend/link/inbox'),
  ]).then(([next, list]) => {
    setData(next);
    setSent(list.items.filter(item => item.kind === 'RESOLUTION_DRAFT'));
    setProblem(null);
    if (selection) setPicked(next.picked.filter(id => next.awards.some(award => award.id === id)));
    // Everything waiting is chosen to begin with; leaving someone out is the exception.
    else setPicked(current => (current.length ? current.filter(id => next.awards.some(award => award.id === id)) : next.awards.map(award => award.id)));
  }).catch((caught: Error) => setProblem(caught.message)), []);
  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const awards = useMemo(() => data?.awards ?? [], [data]);
  const scholarships = useMemo(() => [...new Map(awards.map(award => [award.scholarship_code, award.scholarship])).entries()], [awards]);
  const shown = code === 'all' ? awards : awards.filter(award => award.scholarship_code === code);
  const shownIds = shown.map(award => award.id);
  const allShown = shownIds.length > 0 && shownIds.every(id => picked.includes(id));
  const notReady = awards.filter(award => !award.ready).length;
  const pickedAmount = awards.filter(award => picked.includes(award.id)).reduce((sum, award) => sum + award.amount, 0);

  const toggle = (id: number, on: boolean) => { setDrafts([]); setPicked(current => (on ? [...current, id] : current.filter(item => item !== id))); };
  const toggleAll = (on: boolean) => { setDrafts([]); setPicked(current => (on ? [...new Set([...current, ...shownIds])] : current.filter(id => !shownIds.includes(id)))); };

  const write = async () => {
    setBusy(true);
    try {
      const made = await api<{ drafts: Draft[] }>('/api/backend/buddy/vouchers/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ award_ids: picked }) });
      keys.current = {};
      setDrafts(made.drafts);
      setEdits(Object.fromEntries(made.drafts.map(draft => [draft.key, { summary: draft.summary, note: '', edoc: draft.basis?.doc_no ?? '' }])));
    } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(false); }
  };

  const send = async (draft: Draft) => {
    const edit = edits[draft.key];
    setBusy(true);
    try {
      keys.current[draft.key] ??= crypto.randomUUID();
      const done = await api<{ created: boolean }>('/api/backend/link/inbox', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': keys.current[draft.key] },
        body: JSON.stringify({ kind: 'RESOLUTION_DRAFT', term: data?.term, scholarship_code: draft.scholarship_code, pay_type: draft.pay_type, title: draft.title,
          summary: edit.summary.trim(), note: edit.note.trim(), edoc_no: edit.edoc || null, award_ids: draft.award_ids }),
      });
      setConfirming(null);
      setDrafts(current => current.filter(item => item.key !== draft.key));
      await load();
      toast.success(done.created ? '결의서 초안을 포털 연계함에 올렸어요' : '이미 올린 초안이에요');
    } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(false); }
  };

  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">불러오는 중</p>;

  return (
    <div className="mx-auto max-w-[760px]">
      <Hero label="포털에서 일괄 등록한 장학생" title="지출결의 준비" value={awards.length ? `${picked.length}명 · ${won(pickedAmount)}` : '결의할 장학생이 없어요'}
        aside={awards.length > 0 && !drafts.length && <Button variant="primary" size="lg" isDisabled={busy || !picked.length} onPress={() => void write()}><Icon name="edit" size={16} />결의서 초안 만들기</Button>}>
        {!awards.length ? '포털에서 일괄 등록하면 여기에 나와요'
          : drafts.length ? <>초안 <b>{drafts.length}건</b>을 확인하고 포털로 보내 주세요</>
            : <>장학금·지급구분별로 나눠 초안을 써요{notReady > 0 && <> · <b className="!text-warning">{notReady}명</b>은 지급 정보가 없어 빠져요</>}</>}
      </Hero>

      {data.selections.length > 0 && (
        <section aria-label="포털에서 보낸 선택" className="mb-4 overflow-hidden ios-card text-sm">
          <h2 className="px-5 py-3 text-[15px] font-semibold">포털에서 보낸 선택</h2>
          {data.selections.map(item => (
            <div key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-5 py-2.5">
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              <span className="tabular text-muted">{item.sender} · {item.row_count}명 · {won(item.total_amount)} · {stamp(item.created_at)}</span>
              <Button size="sm" variant="secondary" onPress={() => { setDrafts([]); setCode('all'); void load(item.id); }}>이 선택만 준비</Button>
            </div>
          ))}
        </section>
      )}

      {sent.length > 0 && (
        <section aria-label="포털로 보낸 초안" className="mb-4 overflow-hidden ios-card text-sm">
          <h2 className="flex items-center justify-between px-5 py-3 text-[15px] font-semibold">포털로 보낸 초안
            <a href={portalUrl('BUDDY 연계함')} target="_blank" rel="noopener" className="text-sm font-medium text-accent outline-none focus-visible:underline">포털 연계함 열기</a>
          </h2>
          {sent.slice(0, 4).map(item => (
            <div key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-5 py-2.5">
              <span className="min-w-0 flex-1 truncate">{item.title.replace('지출결의서 초안 · ', '')}</span>
              <span className="tabular text-muted">{item.row_count}명 · {won(item.total_amount)} · {stamp(item.created_at)}</span>
              <span className={`w-44 text-right font-medium ${item.status === 'PENDING' ? 'text-accent' : item.status === 'RETURNED' ? 'text-danger' : ''}`}>{SENT_LABELS[item.status]}</span>
              {item.note && <span className="w-full text-xs text-muted">사유 · {item.note}</span>}
            </div>
          ))}
        </section>
      )}

      {drafts.map(draft => {
        const edit = edits[draft.key];
        const ready = draft.headcount > 0 && edit.summary.trim().length > 0;
        return (
          <section key={draft.key} aria-label={`결의서 초안 ${draft.title}`} className="mb-4 overflow-hidden ios-card text-sm">
            <h2 className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[15px] font-semibold">
              <span>결의서 초안 · {draft.title}</span>
              <span className="tabular text-sm font-normal text-muted">{draft.headcount}명 · {won(draft.total_amount)} · (목) {draft.account}</span>
            </h2>
            <p className="border-t border-border px-5 py-3 text-muted">{edit.summary}</p>
            <div className="border-t border-border px-3 pt-2">
              <Fold label="적요·근거 공문·비고 고치기" defaultOpen={!draft.basis}>
                <div className="grid gap-3 px-2 pb-1">
                  <label className="flex flex-col gap-1.5 text-xs text-muted">적요
                    <input className={`${inputClass} text-foreground`} value={edit.summary} maxLength={120} onChange={event => setEdits({ ...edits, [draft.key]: { ...edit, summary: event.target.value } })} />
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs text-muted">근거 공문
                    <select className={`${inputClass} text-foreground`} value={edit.edoc} onChange={event => setEdits({ ...edits, [draft.key]: { ...edit, edoc: event.target.value } })}>
                      <option value="">포털에서 고르기</option>
                      {data.documents.map(doc => <option key={doc.doc_no} value={doc.doc_no}>{doc.doc_no} {doc.title}{doc.approved ? '' : ' (결재 중)'}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs text-muted">비고
                    <input className={`${inputClass} text-foreground`} value={edit.note} maxLength={300} onChange={event => setEdits({ ...edits, [draft.key]: { ...edit, note: event.target.value } })} />
                  </label>
                </div>
              </Fold>
            </div>
            {draft.checks.map(check => <p key={check} className="border-t border-border px-5 py-2.5 text-warning">{check}</p>)}
            {draft.held.length > 0 && <p className="border-t border-border px-5 py-2.5 text-muted">뺀 학생 · {draft.held.map(row => `${row.student_no} ${row.name}`).join(', ')}</p>}
            <div className="flex justify-end border-t border-border px-5 py-3">
              {seat.canSend
                ? <Button variant="primary" size="lg" isDisabled={busy || !ready} onPress={() => setConfirming(draft)}><Icon name="send" size={16} />포털로 보내기</Button>
                : <span className="text-muted">보내기는 장학 담당자가 해요</span>}
            </div>
          </section>
        );
      })}

      {awards.length > 0 && (
        <Fold label={`장학생 ${awards.length}명 보기 · 고르기`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <Segmented label="장학금" value={code} onChange={setCode} options={[{ id: 'all', label: '전체', count: awards.length }, ...scholarships.map(([id, label]) => ({ id, label, count: awards.filter(award => award.scholarship_code === id).length }))]} />
            <span className="tabular text-sm text-muted">{picked.length}명 선택 · {won(pickedAmount)}</span>
          </div>
          <div className="overflow-x-auto ios-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted">
                  <th className="w-14 px-3 py-2"><Checkbox label="보이는 학생 전체 선택" hideLabel checked={allShown} onChange={toggleAll} /></th>
                  {['학생', '장학금', '금액', '지급 정보'].map((label, index) => <th key={label} className={`px-3 py-2.5 font-medium ${index === 2 ? 'text-right' : ''}`}>{label}</th>)}
                </tr>
              </thead>
              <tbody>
                {shown.map(award => (
                  <tr key={award.id} className="border-b border-border last:border-b-0">
                    <td className="px-3 py-1.5"><Checkbox label={`${award.student_no} 선택`} hideLabel checked={picked.includes(award.id)} onChange={on => toggle(award.id, on)} /></td>
                    <td className="px-3 py-2"><span className="font-medium">{award.name}</span><span className="tabular ml-2 text-muted">{award.student_no}</span></td>
                    <td className="px-3 py-2 text-muted">{award.scholarship} · {PAY_LABELS[award.pay_type]}</td>
                    <td className="tabular px-3 py-2 text-right">{won(award.amount)}</td>
                    <td className={`px-3 py-2 font-medium ${award.ready ? 'text-muted' : 'text-warning'}`}>{award.ready ? '준비됨' : HOLD[award.pay_type] ?? '확인 필요'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Fold>
      )}

      <Dialog title="포털로 보내기" open={confirming !== null} onClose={() => setConfirming(null)} size="sm"
        footer={<><Button variant="tertiary" onPress={() => setConfirming(null)}>취소</Button><Button variant="primary" isDisabled={busy} onPress={() => confirming && void send(confirming)}>{busy ? '보내는 중' : '보내기'}</Button></>}>
        {confirming && (
          <div className="text-sm">
            <p className="font-semibold">{confirming.title} · {confirming.headcount}명 · {won(confirming.total_amount)}</p>
            <p className="mt-1 text-muted">결의서 초안을 포털의 BUDDY 연계함에 올려요. 결의는 포털에서 해요.</p>
            <p className="mt-4 text-xs font-medium text-muted">포털에서 담당자가 할 일</p>
            <ol className="mt-1.5 overflow-hidden rounded-xl border border-border">
              {PORTAL_STEPS.map((step, index) => (
                <li key={step} className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0"><span className="tabular w-4 text-center text-muted">{index + 1}</span>{step}</li>
              ))}
            </ol>
          </div>
        )}
      </Dialog>
    </div>
  );
}
