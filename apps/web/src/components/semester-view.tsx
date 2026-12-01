"use client";

import { useState } from 'react';
import { Button, toast } from '@heroui/react';
import { Badge, Checkbox, Empty, Fold, Hero, Icon, ListHead } from './ui';
import { api, portalLink, useLinked } from './linked';
import { SyncBar } from './sync-bar';
import { useWorkspace } from './workspace-context';

/*
 * The settings the office re-enters at the start of every term (feature 5):
 * department-name mapping, new scholarship names, the completion list. BUDDY
 * has the drafts ready, so the screen has one button: send them to the portal.
 * Leaving a line out is possible but tucked away. Each draft waits on its
 * portal screen until someone checks it there and saves; attributes of a new
 * scholarship (internal or external, category, tuition rule) are not guessed.
 */

type MappingRow = { dept_id: string; old_dept: string; year_level: number; mapped_dept_id: string; new_dept: string; students: number; is_new: boolean; basis: string; saved: boolean };
type CodeRow = { name: string; doc_no: string; sender: string; dated_on: string };
type Completion = { doc_no: string; title: string; sender: string; count: number; done: number; unknown: unknown[]; unclear: unknown[]; excluded: number; entered: number };
type Sent = { status: 'PENDING' | 'IMPORTED' | 'RETURNED'; row_count: number; note: string };
type Section = 'MAPPING' | 'CODES' | 'COMPLETIONS';
type Drafts = { term: string; previous_term: string; mapping: { rows: MappingRow[]; previous: number; saved: number }; codes: CodeRow[]; completion: Completion | null; sent: Partial<Record<Section, Sent>> };

const keyOf = (row: MappingRow) => `${row.dept_id}-${row.year_level}`;
const UNITS: Record<Section, string> = { MAPPING: '줄', CODES: '개', COMPLETIONS: '행' };

export function SemesterView() {
  const { seat } = useWorkspace();
  const { data, problem, reload, syncedAt } = useLinked<Drafts>('/api/backend/buddy/semester');
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [keys, setKeys] = useState<Partial<Record<Section, string>>>({});

  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">불러오는 중</p>;

  const open = data.mapping.rows.filter(row => !row.saved);
  const mapping = open.filter(row => !skipped.includes(keyOf(row)));
  const codes = data.codes.filter(row => !skipped.includes(row.doc_no));
  const completion = data.completion && !data.completion.entered ? data.completion : null;
  const waits = (section: Section) => data.sent[section]?.status === 'PENDING';
  // What one press sends: every section that still has rows and is not already waiting in the portal.
  const batch: { section: Section; body: Record<string, unknown> }[] = [
    ...(mapping.length && !waits('MAPPING') ? [{ section: 'MAPPING' as Section, body: { mapping: mapping.map(row => ({ dept_id: row.dept_id, year_level: row.year_level, mapped_dept_id: row.mapped_dept_id })) } }] : []),
    ...(codes.length && !waits('CODES') ? [{ section: 'CODES' as Section, body: { codes: codes.map(row => ({ name: row.name, doc_no: row.doc_no })) } }] : []),
    ...(completion && !waits('COMPLETIONS') ? [{ section: 'COMPLETIONS' as Section, body: { doc_no: completion.doc_no } }] : []),
  ];
  const waiting = (['MAPPING', 'CODES', 'COMPLETIONS'] as Section[]).filter(waits).length;
  const toggle = (key: string, on: boolean, section: Section) => { setKeys(current => ({ ...current, [section]: undefined })); setSkipped(current => (on ? current.filter(item => item !== key) : [...current, key])); };

  const sendAll = async () => {
    setBusy(true);
    try {
      const used = { ...keys };
      for (const item of batch) {
        const key = used[item.section] ?? crypto.randomUUID();
        used[item.section] = key;
        await api('/api/backend/link/inbox', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify({ kind: 'SETTINGS_DRAFT', term: data.term, section: item.section, ...item.body }),
        });
      }
      setKeys(used);
      await reload();
      toast.success(`초안 ${batch.length}묶음을 포털 연계함에 올렸어요`);
    } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(false); }
  };

  const state = (section: Section, left: number) => (
    <span className="flex w-28 shrink-0 flex-col items-end gap-1.5">
      <span className="tabular text-[15px] font-semibold">{left ? `${left.toLocaleString('ko-KR')}${UNITS[section]}` : ''}</span>
      <Badge tone={waits(section) || left ? 'wait' : 'done'}>{waits(section) ? '포털 대기' : left ? '대기' : '완료'}</Badge>
    </span>
  );
  const fresh = open.filter(row => row.is_new).length;

  return (
    <div className="mx-auto max-w-[1440px]">
      <Hero label={`${data.term} 학기 초`} title="학기 설정"
        value={batch.length ? `초안 ${batch.length}묶음` : waiting ? '포털 대기' : '완료'}
        aside={batch.length > 0 ? (seat.canSend
          ? <Button variant="primary" size="lg" isDisabled={busy} onPress={() => void sendAll()}><Icon name="send" size={16} />{busy ? '보내는 중' : '포털로 보내기'}</Button>
          : null)
          : waiting > 0 && <a href={portalLink('BUDDY 연계함')} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-accent bg-surface px-5 text-[15px] font-semibold text-accent outline-none focus-visible:ring-2 focus-visible:ring-accent/40">포털 연계함 열기<Icon name="chevron" size={14} /></a>}>
        {batch.length ? '매핑 · 새 장학금 명칭 · 이수 자료' : waiting ? '포털 연계함에서 가져오기' : '포털에 반영됨'}
      </Hero>
      <SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={reload} />

      <div className="mb-2 overflow-hidden ios-card">
      <ListHead cols={[['설정', 'flex-1'], ['초안', 'w-28 text-right']]} />
      <ul>
        <li className="flex items-center gap-4 border-b border-border px-5 py-3">
          <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">학과명 매핑</span>
            <span className="block truncate text-sm text-muted">{fresh > 0 ? <>지난 학기와 달라진 줄 <b className="font-semibold text-accent">{fresh}줄</b></> : '지난 학기와 같음'}</span></span>
          {state('MAPPING', mapping.length)}
        </li>
        <li className="flex items-center gap-4 border-b border-border px-5 py-3 last:border-b-0">
          <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">새 장학금 명칭</span>
            <span className="block truncate text-sm text-muted">{data.codes.length ? '속성은 포털에서 선택' : '없음'}</span></span>
          {state('CODES', codes.length)}
        </li>
        {data.completion && (
          <li className="flex items-center gap-4 px-5 py-3">
            <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">취업특강 이수 자료</span>
              <span className="block truncate text-sm text-muted">{data.completion.sender} · 이수 {data.completion.done.toLocaleString('ko-KR')}명</span></span>
            {state('COMPLETIONS', completion?.count ?? 0)}
          </li>
        )}
      </ul>
      </div>

      {(open.length > 0 || data.codes.length > 0) && (
        <Fold label="보낼 줄 고르기">
          <ul className="overflow-hidden ios-card text-sm">
            {open.map(row => (
              <li key={keyOf(row)} className="flex items-center gap-3 border-b border-border px-5 py-2 last:border-b-0">
                <Checkbox label={`${row.old_dept} ${row.year_level}학년 선택`} hideLabel checked={!skipped.includes(keyOf(row))} onChange={on => toggle(keyOf(row), on, 'MAPPING')} />
                <span className="min-w-0 flex-1 truncate">{row.old_dept} {row.year_level}학년 <span className="text-muted">→</span> {row.new_dept}</span>
                <span className={row.is_new ? 'text-accent' : 'text-muted'}>{row.is_new ? '새 줄' : '한 학년 올림'} · {row.students}명</span>
              </li>
            ))}
            {data.codes.map(row => (
              <li key={row.doc_no} className="flex items-center gap-3 border-b border-border px-5 py-2 last:border-b-0">
                <Checkbox label={`${row.name} 선택`} hideLabel checked={!skipped.includes(row.doc_no)} onChange={on => toggle(row.doc_no, on, 'CODES')} />
                <span className="min-w-0 flex-1 truncate">{row.name}</span>
                <span className="text-muted">{row.sender}</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </div>
  );
}
