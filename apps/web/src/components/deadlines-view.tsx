"use client";

import { Empty, Fold, Hero, Icon, won } from './ui';
import { portalLink, useLinked } from './linked';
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

function Line({ row }: { row: Row }) {
  return (
    <li className="flex items-center gap-4 border-b border-border px-6 py-3.5 last:border-b-0">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{row.title}</span>
        <span className="tabular block truncate text-sm text-muted">{row.id} · {row.headcount}명 · {won(row.total_amount)}{row.deadline && ` · ${short(row.deadline)}까지`}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`tabular block text-[15px] font-semibold ${row.urgent ? 'text-danger' : ''}`}>{row.done ? row.stage_label : left(row)}</span>
        {!row.done && <span className="block text-sm text-muted">{row.stage_label}</span>}
      </span>
    </li>
  );
}

export function DeadlinesView() {
  const { setView } = useWorkspace();
  const { data, problem } = useLinked<Board>('/api/backend/buddy/deadlines');
  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">포털에서 가져오는 중</p>;
  const nearest = data.nearest;
  const open = data.rows.filter(row => !row.done && row.id !== nearest?.id);
  const done = data.rows.filter(row => row.done);

  return (
    <div className="mx-auto max-w-[760px]">
      <Hero label="입금 후 3주 안에 지급" title={nearest ? nearest.title : '지급 기한'} value={nearest ? left(nearest) : '임박한 기한이 없어요'}
        aside={nearest && <a href={portalLink('지출결의')} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-1.5 rounded-[14px] bg-accent px-5 text-[15px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-accent/40">포털 지출결의 열기<Icon name="chevron" size={14} /></a>}>
        {nearest ? <>{short(nearest.deadline)}까지 · {nearest.headcount}명 · {nearest.stage_label}</> : '진행 중인 결의의 기한이 넉넉해요'}
      </Hero>

      {nearest && nearest.blockers.length > 0 && (
        <section className="mb-4 ios-card px-6 py-4">
          <p className="text-[13px] font-medium text-danger">막힌 이유</p>
          {nearest.blockers.map(reason => <p key={reason} className="mt-1 text-[15px] font-semibold">{reason}</p>)}
        </section>
      )}

      {open.length > 0 && <ul className="mb-4 overflow-hidden ios-card">{open.map(row => <Line key={row.id} row={row} />)}</ul>}

      {data.waiting.length > 0 && (
        <ul className="mb-4 overflow-hidden ios-card">
          {data.waiting.map(item => (
            <li key={`${item.scholarship}-${item.pay_label}`} className="flex items-center gap-4 border-b border-border px-6 py-3.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">아직 결의 전 · {item.scholarship} {item.pay_label}</span>
                <span className="block truncate text-sm text-muted">{item.count}명 · {won(item.total_amount)}{item.not_ready > 0 && <span className="text-warning"> · {item.hold} {item.not_ready}명은 올릴 수 없어요</span>}</span>
              </span>
              <button type="button" onClick={() => setView('voucher')} className="h-10 shrink-0 rounded-[12px] bg-[var(--toss-blue-50)] px-4 text-sm font-semibold text-accent outline-none focus-visible:ring-2 focus-visible:ring-accent/40">초안 만들기</button>
            </li>
          ))}
        </ul>
      )}

      {done.length > 0 && <Fold label={`지급이 끝난 결의 ${done.length}건`}><ul className="overflow-hidden ios-card text-muted">{done.map(row => <Line key={row.id} row={row} />)}</ul></Fold>}
    </div>
  );
}
