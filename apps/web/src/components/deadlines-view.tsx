"use client";

import { useState } from 'react';
import { Button } from '@heroui/react';
import { Badge, Empty, Fold, Hero, Icon, ListHead, won } from './ui';
import { DraftPanel } from './draft-panel';
import { portalLink, useLinked } from './linked';
import { SyncBar } from './sync-bar';
import { useWorkspace } from './workspace-context';

/*
 * The three-week payment deadline (feature 6). The screen leads with the one
 * voucher that is closest to its deadline and why it is stuck; the others are
 * one line each, and what is already paid is folded away. Nothing is moved
 * along from here: every step is taken in the portal by a person.
 */

type Row = {
  id: string; title: string; scholarship: string; headcount: number; total_amount: number; funds_received_on: string | null;
  deadline: string | null; days_left: number | null; done: boolean; stage: number; stage_label: string; urgent: boolean; overdue: boolean; blockers: string[];
};
type Waiting = { scholarship: string; pay_label: string; count: number; total_amount: number; not_ready: number; hold: string };
type Board = { rows: Row[]; waiting: Waiting[]; urgent: number; nearest: Row | null; stages: string[]; today: string };

const short = (day: string | null) => (day ? `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일` : '-');
const left = (row: Row) => (row.days_left === null ? '기한 없음' : row.overdue ? `${-row.days_left}일 지남` : `${row.days_left}일 남음`);

function Line({ row, onDraft }: { row: Row; onDraft?: (id: string) => void }) {
  return (
    <li className="flex items-center gap-4 border-b border-border px-5 py-2.5 last:border-b-0">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{row.title}</span>
        <span className="tabular block truncate text-sm text-muted">{row.id} · {row.headcount}명 · {won(row.total_amount)}{row.deadline && ` · ${short(row.deadline)}까지`}{row.blockers.length > 0 && <span className="text-danger"> · {row.blockers[0]}</span>}</span>
      </span>
      {onDraft && row.blockers.length > 0 && <Button size="sm" variant="secondary" onPress={() => onDraft(row.id)}>결재 요청 초안</Button>}
      <span className="flex w-28 shrink-0 flex-col items-end gap-1.5">
        <span className={`tabular text-[15px] font-semibold ${row.urgent ? 'text-danger' : ''}`}>{row.done ? '' : left(row)}</span>
        <Badge tone={row.done ? 'done' : row.blockers.length || row.urgent ? 'check' : 'wait'}>{row.stage_label}</Badge>
      </span>
    </li>
  );
}

export function DeadlinesView() {
  const { setView } = useWorkspace();
  const { data, problem, reload, syncedAt } = useLinked<Board>('/api/backend/buddy/deadlines');
  const [drafting, setDrafting] = useState<string | null>(null);
  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">불러오는 중</p>;
  const nearest = data.nearest;
  const open = data.rows.filter(row => !row.done && row.id !== nearest?.id);
  const done = data.rows.filter(row => row.done);

  return (
    <div className="mx-auto max-w-[1440px]">
      <Hero label="입금 후 3주" title={nearest ? nearest.title : '지급 기한'} value={nearest ? left(nearest) : '여유 있음'}
        aside={nearest && <a href={portalLink('지출결의')} target="_blank" rel="noreferrer" className="act act--lg act--primary">포털 지출결의 열기<Icon name="chevron" size={14} /></a>}>
        {nearest ? <>{short(nearest.deadline)}까지 · {nearest.headcount}명 · {nearest.stage_label}</> : '7일 안 기한 없음'}
      </Hero>
      <SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={reload} count={`결의 ${data.rows.length}건`} />

      {nearest && nearest.blockers.length > 0 && (
        <section className="mb-4 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-danger">막힌 이유</p>
              {nearest.blockers.map(reason => <p key={reason} className="mt-1 text-[15px] font-semibold">{reason}</p>)}
            </div>
            <Button size="sm" variant="outline" onPress={() => setDrafting(nearest.id)}>결재 요청 초안</Button>
          </div>
        </section>
      )}

      {open.length > 0 && <div className="mb-4 overflow-hidden ios-card"><ListHead cols={[['결의', 'flex-1'], ['기한 · 단계', 'w-28 text-right']]} /><ul>{open.map(row => <Line key={row.id} row={row} onDraft={setDrafting} />)}</ul></div>}

      {data.waiting.length > 0 && (
        <ul className="mb-4 overflow-hidden ios-card">
          {data.waiting.map(item => (
            <li key={`${item.scholarship}-${item.pay_label}`} className="flex items-center gap-4 border-b border-border px-6 py-3.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">아직 결의 전 · {item.scholarship} {item.pay_label}</span>
                <span className="block truncate text-sm text-muted">{item.count}명 · {won(item.total_amount)}{item.not_ready > 0 && <span className="text-warning"> · {item.hold} {item.not_ready}명</span>}</span>
              </span>
              <button type="button" onClick={() => setView('voucher')} className="act act--soft">초안 만들기</button>
            </li>
          ))}
        </ul>
      )}

      {drafting && <DraftPanel kind="deadline-request" refId={drafting} onClose={() => setDrafting(null)} />}
      {done.length > 0 && <Fold label={`지급이 끝난 결의 ${done.length}건`}><ul className="overflow-hidden ios-card text-muted">{done.map(row => <Line key={row.id} row={row} />)}</ul></Fold>}
    </div>
  );
}
