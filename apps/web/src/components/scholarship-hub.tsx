"use client";

import { useState } from 'react';
import type { ViewId } from '@/lib/core/roles.ts';
import { Badge, Empty, Icon, ListHead, Segmented, type IconName } from './ui';
import { portalLink, useLinked } from './linked';
import { SyncBar } from './sync-bar';
import { useWorkspace } from './workspace-context';

/*
 * The scholarship office's one entry: what BUDDY prepared from portal data,
 * as a to-do list. The wide column lists the jobs, grouped by how soon they
 * are due or by kind of work. The side column holds the single most urgent
 * job, what is waiting in the portal, and what is finished. Colour carries the
 * state: red needs a look or is urgent, blue is waiting, green is done.
 */

type Tone = 'must' | 'ready' | 'done';
type Item = { key: string; view: ViewId; label: string; value: string; note: string; tone: Tone; action: string; group: string; due: string | null; days_left: number | null };
type Sent = { title: string; status: 'PENDING' | 'IMPORTED' | 'RETURNED'; row_count: number };
type Board = { today: string; items: Item[]; inbox: { pending: number; imported: number; returned: number; recent: Sent[] } };
type Mode = 'due' | 'kind';

const ICONS: Record<string, IconName> = { tie: 'flag', roster: 'users', deadline: 'clock', recheck: 'refresh', accounts: 'user', semester: 'tag', voucher: 'file' };
const SENT: Record<Sent['status'], { label: string; tone: 'wait' | 'done' | 'check' }> = { PENDING: { label: '포털 대기', tone: 'wait' }, IMPORTED: { label: '완료', tone: 'done' }, RETURNED: { label: '반려', tone: 'check' } };
const KINDS = ['지급', '대상자', '설정'];
const dday = (days: number | null) => (days === null ? '-' : days < 0 ? `${-days}일 지남` : days === 0 ? '오늘' : `D-${days}`);
const soon = (item: Item) => (item.days_left === null ? 9999 : item.days_left);
const hot = (item: Item) => item.days_left !== null && item.days_left <= 3;

export function ScholarshipHub() {
  const { setView } = useWorkspace();
  const { data, problem, reload, syncedAt } = useLinked<Board>('/api/backend/buddy/today');
  const [mode, setMode] = useState<Mode>('due');

  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">불러오는 중</p>;
  const open = data.items.filter(item => item.tone !== 'done').sort((a, b) => soon(a) - soon(b) || (a.tone === 'must' ? -1 : 1));
  const done = data.items.filter(item => item.tone === 'done');
  const first = open.find(item => item.tone === 'must') ?? null;
  const must = open.filter(item => item.tone === 'must').length;
  const sections: { title: string; late: boolean; items: Item[] }[] = mode === 'due'
    ? [
      { title: '오늘까지 해야 하는 일', late: true, items: open.filter(item => item.days_left !== null && item.days_left <= 0) },
      { title: '이번 주에 마감인 일', late: false, items: open.filter(item => item.days_left !== null && item.days_left > 0 && item.days_left <= 7) },
      { title: '그 뒤에 마감인 일', late: false, items: open.filter(item => item.days_left !== null && item.days_left > 7) },
      { title: '기한이 정해지지 않은 일', late: false, items: open.filter(item => item.days_left === null) },
    ]
    : KINDS.map(kind => ({ title: `${kind} 업무`, late: false, items: open.filter(item => item.group === kind) }));

  return (
    <div className="mx-auto max-w-[1440px]">
      <h1 className="text-[22px] font-bold leading-snug tracking-[-0.02em]">장학금</h1>
      <p className="mt-1.5 text-[15px] text-muted">
        <span className="tabular font-semibold text-foreground">남은 일 {open.length}건</span><span className="mx-1.5">·</span>
        <span className="font-semibold text-danger">확인 {must}건</span><span className="mx-1.5">·</span><span className="font-semibold text-accent">대기 {open.length - must}건</span>
        {done.length > 0 && <><span className="mx-1.5">·</span><span className="font-semibold text-[#0e9f6e]">끝남 {done.length}건</span></>}
      </p>
      <div className="mt-4 border-t border-[#dfe3e8] pt-4"><SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={reload} /></div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="overflow-hidden ios-card">
          <div className="border-b border-border px-3"><Segmented variant="underline" label="묶는 기준" value={mode} onChange={setMode} options={[{ id: 'due', label: '기한순' }, { id: 'kind', label: '종류별' }]} /></div>
          <ListHead cols={[['업무', 'flex-1'], ['종류', 'hidden w-16 sm:block'], ['기한', 'w-16 text-right'], ['상태', 'w-14 text-center'], ['', 'w-32']]} />
          {sections.filter(section => section.items.length > 0).map(section => (
            <section key={section.title}>
              <h2 className={`group-head tabular ${section.late ? 'group-head--late' : ''}`}>{section.title} <b>{section.items.length}건</b></h2>
              <ul>
                {section.items.map(item => (
                  <li key={item.key} className="flex items-center gap-4 border-b border-border px-5 py-2.5 last:border-b-0">
                    <span className="flex min-w-0 flex-1 items-center gap-3">
                      <Icon name={ICONS[item.key] ?? 'check'} size={18} className="hidden text-muted sm:block" />
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-semibold">{item.label} <span className="tabular">{item.value}</span></span>
                        <span className="block truncate text-[13px] text-muted">{item.note}</span>
                      </span>
                    </span>
                    <span className="hidden w-16 shrink-0 text-[13px] text-muted sm:block">{item.group}</span>
                    <span className={`tabular w-16 shrink-0 text-right text-[13px] font-semibold ${hot(item) ? 'text-danger' : 'text-muted'}`}>{dday(item.days_left)}</span>
                    <span className="flex w-14 shrink-0 justify-center"><Badge tone={item.tone === 'must' ? 'check' : 'wait'}>{item.tone === 'must' ? '확인' : '대기'}</Badge></span>
                    <span className="flex w-32 shrink-0 justify-end">
                      <button type="button" onClick={() => setView(item.view)} className="h-8 rounded-md border border-accent bg-surface px-3 text-[13px] font-semibold text-accent outline-none transition-colors hover:bg-[var(--toss-blue-50)] focus-visible:ring-2 focus-visible:ring-accent/40">{item.action}</button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!open.length && <p className="px-5 py-10 text-center text-sm text-muted">남은 일 없음</p>}
        </div>

        <aside className="flex flex-col gap-4">
          <section className="ios-card px-5 py-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-danger">가장 급한 일</h2>
              {first && first.days_left !== null && <Badge tone="check">{dday(first.days_left)}</Badge>}
            </div>
            {first ? (
              <>
                <p className="mt-2 text-[17px] font-semibold leading-snug">{first.label}</p>
                <p className="tabular text-[20px] font-bold text-danger">{first.value}</p>
                <p className="mt-0.5 text-[13px] text-muted">{first.group} · {first.note}</p>
                <button type="button" onClick={() => setView(first.view)} className="mt-3 flex h-10 w-full items-center justify-center rounded-md border border-danger bg-surface text-[14px] font-semibold text-danger outline-none transition-colors hover:bg-danger/5 focus-visible:ring-2 focus-visible:ring-danger/30">{first.action}</button>
              </>
            ) : <p className="mt-2 text-sm text-muted">없음</p>}
          </section>

          <section className="overflow-hidden ios-card">
            <h2 className="flex items-center justify-between px-5 py-3 text-[13px] font-semibold">포털 연계함
              <a href={portalLink('BUDDY 연계함')} target="_blank" rel="noreferrer" className="font-medium text-accent outline-none hover:underline focus-visible:underline">열기</a>
            </h2>
            <dl className="grid grid-cols-3 border-y border-border text-center">
              {([['대기', data.inbox.pending, 'text-accent'], ['완료', data.inbox.imported, 'text-[#0e9f6e]'], ['반려', data.inbox.returned, 'text-danger']] as const).map(([label, count, color]) => (
                <div key={label} className="border-r border-border py-2.5 last:border-r-0"><dt className="text-xs text-muted">{label}</dt><dd className={`tabular text-[17px] font-bold ${count ? color : 'text-muted/50'}`}>{count}<span className="ml-0.5 text-xs font-medium">건</span></dd></div>
              ))}
            </dl>
            <ul>
              {data.inbox.recent.map((item, index) => (
                <li key={index} className="flex items-center gap-2 border-b border-border px-5 py-2 text-[13px] last:border-b-0"><span className="min-w-0 flex-1 truncate">{item.title}</span><Badge tone={SENT[item.status].tone}>{SENT[item.status].label}</Badge></li>
              ))}
              {!data.inbox.recent.length && <li className="px-5 py-3 text-[13px] text-muted">보낸 것 없음</li>}
            </ul>
          </section>

          {done.length > 0 && (
            <section className="overflow-hidden ios-card">
              <h2 className="border-b border-border px-5 py-3 text-[13px] font-semibold">끝난 일</h2>
              <ul>
                {done.map(item => (
                  <li key={item.key} className="border-b border-border last:border-b-0">
                    <button type="button" onClick={() => setView(item.view)} className="flex w-full items-center gap-2 px-5 py-2 text-left text-[13px] outline-none hover:bg-block focus-visible:bg-block">
                      <span className="min-w-0 flex-1 truncate">{item.label}</span><Badge tone={item.note === '포털 대기' ? 'wait' : 'done'}>{item.note}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
