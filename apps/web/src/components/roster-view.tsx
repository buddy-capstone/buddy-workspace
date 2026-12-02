"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, toast } from '@heroui/react';
import { Badge, Checkbox, Dialog, Empty, Fold, Hero, Icon, Segmented, inputClass, won } from './ui';
import { SyncBar } from './sync-bar';
import { DraftPanel } from './draft-panel';
import { useWorkspace } from './workspace-context';

/*
 * Rosters other units send in, checked before they are listed (feature 2).
 * The API reads each roster from the portal, checks every row and proposes the
 * scholarship code. Here a person confirms the code, picks the rows (all that
 * pass by default, rows marked for review only if ticked), and sends them to
 * the portal's inbox. Listing them is done in the portal; returning rows to the
 * unit is done through the portal's documents, with the note drafted here: the
 * API writes it from the rows as they stand and the rows ticked (DraftPanel).
 */

type Summary = { rows: number; ok: number; review: number; errors: number; ok_amount: number; budget: number | null; remaining: number | null; over_budget: number };
type Sent = { id: number; status: 'PENDING' | 'IMPORTED' | 'RETURNED'; row_count: number; note: string };
type Listed = { doc_no: string; title: string; sender: string; dated_on: string; hint: string; code: string | null; scholarship: string | null; summary: Summary; sent: Sent | null };
type Row = { line_no: number; student_no: string; name: string; dept: string; amount: number | null; note: string; status: 'OK' | 'REVIEW' | 'ERROR'; status_label: string; reason: string; detail: string; fix: string; instruction: boolean };
type Detail = Omit<Listed, 'sent'> & { term: string; file_name: string; suggested_code: string | null; rows: Row[]; return_note: string; codes: { code: string; name: string }[] };
type Group = 'all' | 'OK' | 'REVIEW' | 'ERROR';

const SENT_LABELS: Record<Sent['status'], string> = { PENDING: '포털 대기', IMPORTED: '완료', RETURNED: '반려' };
const needsLook = (item: Listed) => item.summary.over_budget > 0 || item.summary.errors + item.summary.review > 0;
const TONE: Record<Row['status'], string> = { OK: 'text-muted', REVIEW: 'text-warning', ERROR: 'text-danger' };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? '요청을 처리하지 못했어요.');
  return body as T;
}

export function RosterView() {
  const { seat } = useWorkspace();
  const [list, setList] = useState<Listed[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [group, setGroup] = useState<Group>('all');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [drafting, setDrafting] = useState(false);
  const sendKey = useRef<string | null>(null);

  const load = useCallback(() => api<{ rosters: Listed[] }>('/api/backend/buddy/rosters').then(next => { setList(next.rosters); setProblem(null); setSyncedAt(Date.now()); })
    .catch((caught: Error) => setProblem(caught.message)), []);
  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const open = async (docNo: string, code?: string) => {
    setBusy(true);
    try {
      const next = await api<Detail>(`/api/backend/buddy/rosters/${encodeURIComponent(docNo)}${code ? `?code=${code}` : ''}`);
      sendKey.current = null;
      setDetail(next);
      setPicked(next.rows.filter(row => row.status === 'OK').map(row => row.line_no));
      setGroup(next.summary.errors + next.summary.review > 0 ? 'all' : 'OK');
    } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(false); }
  };

  const chosen = useMemo(() => detail?.rows.filter(row => picked.includes(row.line_no)) ?? [], [detail, picked]);
  const chosenAmount = chosen.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const over = detail?.summary.remaining != null ? Math.max(0, chosenAmount - detail.summary.remaining) : 0;
  const sent = list?.find(item => item.doc_no === detail?.doc_no)?.sent ?? null;
  // Rows that do not go to the portal: errors, and anything left unticked. The unit hears about these.
  const returning = detail?.rows.filter(row => row.status === 'ERROR' || !picked.includes(row.line_no)).length ?? 0;

  const toggle = (line: number, on: boolean) => { sendKey.current = null; setPicked(current => (on ? [...current, line] : current.filter(item => item !== line))); };
  const send = async () => {
    if (!detail?.code) return;
    setBusy(true);
    try {
      sendKey.current ??= crypto.randomUUID();
      const done = await api<{ created: boolean }>('/api/backend/link/inbox', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sendKey.current },
        body: JSON.stringify({ kind: 'AWARD_ROSTER', term: detail.term, scholarship_code: detail.code, doc_no: detail.doc_no,
          rows: chosen.map(row => ({ student_no: row.student_no, amount: row.amount, pay_type: 'CASH' })) }),
      });
      setConfirming(false);
      await load();
      toast.success(done.created ? `${chosen.length}명을 포털 연계함에 올렸어요` : '이미 올린 명단이에요');
    } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(false); }
  };

  if (!list) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">불러오는 중</p>;

  if (!detail) {
    const total = list.reduce((sum, item) => sum + item.summary.rows, 0);
    const ok = list.reduce((sum, item) => sum + item.summary.ok, 0);
    const todo = list.reduce((sum, item) => sum + item.summary.errors + item.summary.review, 0);
    return (
      <div className="mx-auto max-w-[1440px]">
        <Hero label="다른 부서가 보낸 추천 명단" title="명단 검증" value={todo ? `확인할 행 ${todo}건` : `${ok}명 등재 준비됨`}>
          {list.length}개 부서 · {total}명 중 <b>{ok}명</b> 등재 가능
        </Hero>
        <SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={load} count={`명단 ${list.length}개`} />
        {!list.length ? <Empty icon="inbox">받은 추천 명단이 없어요</Empty> : (
          <div className="overflow-x-auto ios-card">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[13px]">
                  {['부서', '적어 보낸 이름', '맞춘 장학금', '명단', '등재 가능', '금액', '확인할 행', '상태'].map((label, index) => (
                    <th key={label} className={`h-10 px-4 font-normal ${index >= 3 && index <= 6 ? 'text-right' : index === 7 ? 'text-center' : ''}`}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map(item => {
                  const rows = item.summary.errors + item.summary.review;
                  const state = item.sent ? (item.sent.status === 'RETURNED' ? ['check', '반려'] : item.sent.status === 'IMPORTED' ? ['done', '완료'] : ['wait', '포털 대기'])
                    : needsLook(item) ? ['check', '확인 필요'] : ['wait', '대기'];
                  return (
                    <tr key={item.doc_no} tabIndex={0} onClick={() => void open(item.doc_no)} onKeyDown={event => { if (event.key === 'Enter') void open(item.doc_no); }}
                      className="cursor-pointer border-b border-border outline-none last:border-b-0 hover:bg-block focus-visible:bg-block">
                      <td className="px-4 py-3 text-[15px] font-semibold">{item.sender}</td>
                      <td className="px-4 py-3 text-muted">{item.hint}</td>
                      <td className="px-4 py-3">{item.scholarship ?? <span className="text-danger">고르기</span>}</td>
                      <td className="tabular px-4 py-3 text-right text-muted">{item.summary.rows}명</td>
                      <td className="tabular px-4 py-3 text-right font-semibold">{item.summary.ok}명</td>
                      <td className="tabular px-4 py-3 text-right">{won(item.summary.ok_amount)}</td>
                      <td className={`tabular px-4 py-3 text-right font-semibold ${item.summary.over_budget || rows ? 'text-danger' : 'text-muted'}`}>{item.summary.over_budget ? '예산 초과' : rows ? `${rows}건` : '-'}</td>
                      <td className="px-4 py-3 text-center"><Badge tone={state[0] as 'check' | 'wait' | 'done'}>{state[1]}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  const counts: Record<Group, number> = { all: detail.rows.length, OK: detail.summary.ok, REVIEW: detail.summary.review, ERROR: detail.summary.errors };
  const shown = group === 'all' ? detail.rows : detail.rows.filter(row => row.status === group);
  const canSend = seat.canSend && chosen.length > 0 && Boolean(detail.code) && over === 0;
  const issues = detail.rows.filter(row => row.status !== 'OK');
  const table = (rows: Row[]) => (
    <div className="overflow-x-auto ios-card">
      <table className="w-full min-w-[640px] text-sm">
        <tbody>
          {rows.map(row => (
            <tr key={row.line_no} className="border-b border-border last:border-b-0">
              <td className="w-12 px-4 py-2">{row.status === 'ERROR' ? <Checkbox label={`${row.student_no} 오류라 보낼 수 없음`} hideLabel checked={false} disabled onChange={() => {}} /> : <Checkbox label={`${row.student_no} 선택`} hideLabel checked={picked.includes(row.line_no)} onChange={on => toggle(row.line_no, on)} />}</td>
              <td className="px-2 py-2.5"><span className="font-medium">{row.name}</span><span className="tabular ml-2 text-muted">{row.student_no}</span></td>
              <td className="tabular px-3 py-2.5 text-right">{row.amount ? won(row.amount) : '-'}</td>
              <td className={`px-4 py-2.5 font-medium ${TONE[row.status]}`}>{row.reason || row.status_label}{row.detail && <span className="tabular ml-2 text-xs font-normal text-muted">{row.detail}</span>}{row.instruction && <span className="ml-2 text-xs font-normal text-muted">비고 지시 무시</span>}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={4} className="px-3 py-8 text-center text-muted">해당하는 행이 없어요</td></tr>}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1440px]">
      <button type="button" onClick={() => { setDetail(null); void load(); }} className="mb-3 flex items-center gap-1.5 text-sm font-medium text-muted outline-none hover:text-foreground focus-visible:underline">
        <Icon name="back" size={16} />명단 목록
      </button>
      <Hero label={`${detail.sender} · ${detail.hint}`} title={detail.title} value={`${chosen.length}명 · ${won(chosenAmount)}`}
        aside={seat.canSend
          ? <Button variant="primary" size="lg" isDisabled={busy || !canSend} onPress={() => setConfirming(true)}><Icon name="send" size={16} />{chosen.length}명 포털로 보내기</Button>
          : null}
        >
        {over > 0 ? <>부서 예산 <b className="!text-danger">{won(over)}</b> 초과</>
          : sent ? <>이 명단은 <b>{SENT_LABELS[sent.status]}</b>{sent.note && ` · ${sent.note}`}</>
            : issues.length ? <>확인할 행 <b>{issues.length}건</b></> : <>확인할 행 없음</>}
      </Hero>
      <SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={() => open(detail.doc_no, detail.code ?? undefined).then(() => setSyncedAt(Date.now()))} count={`${detail.rows.length}명`} />

      {issues.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2 px-2 text-[13px] font-medium text-muted">{issues.some(row => row.status !== 'ERROR') ? '확인할 행 · 체크하면 포함' : '확인할 행 · 오류라 보낼 수 없음'}</h2>
          {table(issues)}
        </section>
      )}

      {(returning > 0 || over > 0) && (
        <section className="flex items-center gap-3 ios-card px-5 py-3">
          <Icon name="file" size={18} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{detail.sender} 회신 초안</span>
            <span className="block text-[13px] text-muted">돌려보낼 {returning}명{over > 0 && ` · 예산 ${won(over)} 초과`}</span>
          </span>
          <Button size="sm" variant="primary" onPress={() => setDrafting(true)}>초안 열기</Button>
        </section>
      )}
      {drafting && <DraftPanel kind="roster-return" refId={detail.doc_no} params={{ keep: picked.join(','), ...(detail.code ? { code: detail.code } : {}) }} onClose={() => setDrafting(false)} />}

      <div className="mt-4">
        <Fold defaultOpen={!detail.code} label={`전체 ${detail.rows.length}명 보기 · 장학금 명칭 바꾸기`}>
          <label className="mb-3 flex flex-wrap items-center justify-between gap-3 ios-card px-5 py-3 text-sm">
            <span>장학금 명칭{detail.suggested_code && detail.code === detail.suggested_code && <span className="ml-2 text-xs text-muted">글자 비교로 제안</span>}</span>
            <select className={`${inputClass} max-w-[320px] text-foreground`} value={detail.code ?? ''} disabled={busy} onChange={event => event.target.value && void open(detail.doc_no, event.target.value)}>
              {!detail.code && <option value="">골라 주세요</option>}
              {detail.codes.map(code => <option key={code.code} value={code.code}>{code.code} {code.name}</option>)}
            </select>
          </label>
          <div className="mb-3">
            <Segmented variant="underline" label="행 구분" value={group} onChange={setGroup} options={[
              { id: 'all', label: '전체', count: counts.all }, { id: 'OK', label: '등재 가능', count: counts.OK },
              { id: 'REVIEW', label: '확인 필요', count: counts.REVIEW }, { id: 'ERROR', label: '돌려보낼 행', count: counts.ERROR },
            ]} />
          </div>
          {table(shown)}
        </Fold>
      </div>

      <Dialog title="포털로 보내기" open={confirming} onClose={() => setConfirming(false)} size="sm"
        footer={<><Button variant="tertiary" onPress={() => setConfirming(false)}>취소</Button><Button variant="primary" isDisabled={busy} onPress={() => void send()}>{busy ? '보내는 중' : '보내기'}</Button></>}>
        <div className="text-sm">
          <p className="font-semibold">{detail.sender} · {chosen.length}명 · {won(chosenAmount)}</p>
          <p className="mt-1 text-muted">{detail.code} {detail.scholarship}</p>
        </div>
      </Dialog>
    </div>
  );
}
