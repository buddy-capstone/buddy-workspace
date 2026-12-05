"use client";

import { useState } from 'react';
import { Button } from '@heroui/react';
import { Empty, Hero, Icon, ListHead, won } from './ui';
import { DraftPanel } from './draft-panel';
import { portalLink, useLinked } from './linked';
import { SyncBar } from './sync-bar';

/*
 * National-aid amounts that changed after other scholarships were paid
 * (feature 4). The screen says one thing: how much has to come back, and it
 * has one button: open the portal's voucher screen, where a person does it.
 * A student is one line; the sum behind it opens when the line is pressed.
 */

type Award = { code: string; name: string; amount: number; origin?: string; pay_label: string };
type Row = {
  student_no: string; name: string; dept: string; tuition: number; bound_total: number; excess: number; formula: string;
  changed: { code: string; before: number; after: number } | null; awards: Award[]; recover_from: Award[]; proposal: string; has_loan: boolean; card_title: string;
};
type Rechecked = { rows: Row[]; resolved: string[]; total_excess: number; term: string };

export function RecheckView() {
  const { data, problem, reload, syncedAt } = useLinked<Rechecked>('/api/backend/buddy/recheck');
  const [open, setOpen] = useState<string | null>(null);
  const [drafting, setDrafting] = useState<string | null>(null);
  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">불러오는 중</p>;

  if (!data.rows.length) return <div className="mx-auto max-w-[1440px]"><Hero title="재처리" value="없음" /><SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={reload} /></div>;

  return (
    <div className="mx-auto max-w-[1440px]">
      <Hero label="장학금 회수" title="재처리" value={won(data.total_excess)}
        aside={<a href={portalLink('지출결의')} target="_blank" rel="noreferrer" className="act act--lg act--primary">포털에서 처리하기<Icon name="chevron" size={14} /></a>}>
        <b>{data.rows.length}명</b> · 등록금 범위 초과
      </Hero>
      <SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={reload} count={`${data.rows.length}명`} />

      <div className="overflow-hidden ios-card">
        <ListHead cols={[['학생', 'flex-1'], ['회수 금액', 'w-32 text-right'], ['', 'w-[14px]']]} />
        <ul>
        {data.rows.map(row => {
          const shown = open === row.student_no;
          return (
            <li key={row.student_no} className="border-b border-border last:border-b-0">
              <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : row.student_no)} className="flex w-full items-center gap-4 px-5 py-2.5 text-left outline-none transition-colors hover:bg-block focus-visible:bg-block">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{row.name}</span>
                  <span className="tabular block truncate text-sm text-muted">{row.student_no} · {row.dept}</span>
                </span>
                <span className="tabular w-32 shrink-0 text-right text-[15px] font-semibold text-danger">{won(row.excess)}</span>
                <Icon name="chevron" size={14} className={`shrink-0 text-muted transition-transform ${shown ? 'rotate-90' : ''}`} />
              </button>
              {shown && (
                <dl className="grid gap-2 bg-block px-6 py-4 text-sm">
                  <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">회수</dt><dd className="font-medium">{row.proposal}{row.has_loan && <span className="ml-2 font-normal text-warning">대출 상환 우선</span>}</dd></div>
                  <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">계산</dt><dd className="tabular">{row.formula}</dd></div>
                  {row.changed && <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">바뀐 것</dt><dd className="tabular">국가장학금 {won(row.changed.before)} → {won(row.changed.after)}</dd></div>}
                  <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">내역</dt><dd>{row.awards.map(award => `${award.name} ${won(award.amount)}`).join(' · ')} · 등록금 {won(row.tuition)}</dd></div>
                  <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">안내</dt><dd><Button size="sm" variant="secondary" onPress={() => setDrafting(row.student_no)}>회수 안내 초안</Button></dd></div>
                </dl>
              )}
            </li>
          );
        })}
        </ul>
      </div>
      {drafting && <DraftPanel kind="recheck-student" refId={drafting} onClose={() => setDrafting(null)} />}
    </div>
  );
}
