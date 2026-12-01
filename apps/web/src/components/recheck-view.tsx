"use client";

import { useState } from 'react';
import { Empty, Hero, Icon, won } from './ui';
import { portalLink, useLinked } from './linked';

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
  const { data, problem } = useLinked<Rechecked>('/api/backend/buddy/recheck');
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">포털에서 가져오는 중</p>;

  if (!data.rows.length) return <Hero label="장학금 회수" title="재처리" value="회수할 금액이 없어요">등록금 범위를 넘은 학생이 없어요</Hero>;

  return (
    <div className="mx-auto max-w-[760px]">
      <Hero label="장학금 회수" title="재처리" value={won(data.total_excess)}
        aside={<a href={portalLink('지출결의')} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-1.5 rounded-[14px] bg-accent px-5 text-[15px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-accent/40">포털에서 처리하기<Icon name="chevron" size={14} /></a>}>
        국가장학금이 오른 <b>{data.rows.length}명</b>에게서 돌려받아야 해요
      </Hero>

      <ul className="overflow-hidden ios-card">
        {data.rows.map(row => {
          const shown = open === row.student_no;
          return (
            <li key={row.student_no} className="border-b border-border last:border-b-0">
              <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : row.student_no)} className="flex w-full items-center gap-4 px-6 py-4 text-left outline-none transition-colors hover:bg-block focus-visible:bg-block">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">{row.name}</span>
                  <span className="tabular block truncate text-sm text-muted">{row.student_no} · {row.dept}</span>
                </span>
                <span className="tabular shrink-0 text-[17px] font-semibold">{won(row.excess)}</span>
                <Icon name="chevron" size={14} className={`shrink-0 text-muted transition-transform ${shown ? 'rotate-90' : ''}`} />
              </button>
              {shown && (
                <dl className="grid gap-2 bg-block px-6 py-4 text-sm">
                  <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">회수</dt><dd className="font-medium">{row.proposal}{row.has_loan && <span className="ml-2 font-normal text-warning">대출 상환이 먼저예요</span>}</dd></div>
                  <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">계산</dt><dd className="tabular">{row.formula}</dd></div>
                  {row.changed && <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">바뀐 것</dt><dd className="tabular">국가장학금 {won(row.changed.before)} → {won(row.changed.after)}</dd></div>}
                  <div className="flex gap-4"><dt className="w-16 shrink-0 text-muted">내역</dt><dd>{row.awards.map(award => `${award.name} ${won(award.amount)}`).join(' · ')} · 등록금 {won(row.tuition)}</dd></div>
                </dl>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 px-2 text-xs text-muted">마이너스 지출결의와 금액 수정은 포털에서 담당자가 해요 · 장학금 사이의 회수 순서는 가정{data.resolved.length > 0 && ` · ${data.resolved.length}명은 해소됨`}</p>
    </div>
  );
}
