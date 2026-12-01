"use client";

import { useState } from 'react';
import type { ViewId } from '@/lib/core/roles.ts';
import { Empty, Icon, type IconName } from './ui';
import { portalLink, useLinked } from './linked';
import { useWorkspace } from './workspace-context';

/*
 * The scholarship office's one entry: a to-do list of what BUDDY prepared from
 * portal data. One line is one job with one button. What needs a person's
 * decision or is close to a deadline stands out; what can go ahead as prepared
 * is quieter; what is finished is small and grey. Tables live one click deeper.
 */

type Tone = 'must' | 'ready' | 'done';
type Item = { key: string; view: ViewId; label: string; value: string; note: string; tone: Tone; action: string };
type Sent = { title: string; status: 'PENDING' | 'IMPORTED' | 'RETURNED'; row_count: number };
type Board = { today: string; items: Item[]; inbox: { pending: number; imported: number; returned: number; recent: Sent[] } };

const ICONS: Record<string, IconName> = { tie: 'flag', roster: 'users', deadline: 'clock', recheck: 'refresh', accounts: 'user', semester: 'tag', voucher: 'file' };
const SENT_LABELS: Record<Sent['status'], string> = { PENDING: '포털에서 가져오기 대기', IMPORTED: '포털로 넘어감', RETURNED: '포털에서 돌려보냄' };

export function ScholarshipHub() {
  const { setView } = useWorkspace();
  const { data, problem } = useLinked<Board>('/api/backend/buddy/today');
  const [showSent, setShowSent] = useState(false);

  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">포털에서 가져오는 중</p>;
  const must = data.items.filter(item => item.tone === 'must');
  const ready = data.items.filter(item => item.tone === 'ready');
  const done = data.items.filter(item => item.tone === 'done');
  const [first, ...rest] = must;

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-4">
      <div>
        <p className="text-[13px] font-medium text-muted">학생지원팀</p>
        <h1 className="mt-0.5 ios-title">장학금</h1>
      </div>

      {first ? (
        <section className="ios-card px-6 py-6">
          <p className="text-[13px] font-medium text-accent">지금 가장 먼저</p>
          <p className="mt-1 text-[15px] font-semibold">{first.label}</p>
          <p className="hero-value mt-2">{first.value}</p>
          <p className="hero-note">{first.note}</p>
          <button type="button" onClick={() => setView(first.view)} className="mt-5 flex h-13 w-full items-center justify-center rounded-[16px] bg-accent text-[16px] font-semibold text-white outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent/40">{first.action}</button>
        </section>
      ) : (
        <section className="ios-card px-6 py-6"><p className="hero-value">오늘 꼭 할 일은 없어요</p><p className="hero-note">준비된 것만 보내면 돼요</p></section>
      )}

      {rest.length > 0 && <List title="사람이 확인해야 해요" items={rest} onOpen={setView} />}
      {ready.length > 0 && <List title="준비됐어요" items={ready} onOpen={setView} />}

      {done.length > 0 && (
        <ul className="px-2">
          {done.map(item => (
            <li key={item.key}>
              <button type="button" onClick={() => setView(item.view)} className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm text-muted outline-none hover:text-foreground focus-visible:underline">
                <Icon name="check" size={14} /><span className="min-w-0 flex-1 truncate">{item.label} · {item.note}</span><Icon name="chevron" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="px-2 text-sm text-muted">
        <button type="button" aria-expanded={showSent} onClick={() => setShowSent(!showSent)} className="flex items-center gap-1 rounded-lg px-3 py-1.5 outline-none hover:text-foreground focus-visible:underline">
          포털에서 가져오기 대기 {data.inbox.pending}건 · 넘어간 것 {data.inbox.imported}건{data.inbox.returned > 0 && ` · 돌려보낸 것 ${data.inbox.returned}건`}
          <Icon name="chevron" size={14} className={showSent ? 'rotate-90' : ''} />
        </button>
        {showSent && (
          <ul className="mt-1 px-3">
            {data.inbox.recent.map((item, index) => (
              <li key={index} className="flex items-center gap-3 py-1"><span className="min-w-0 flex-1 truncate">{item.title}</span><span className={item.status === 'PENDING' ? 'text-accent' : item.status === 'RETURNED' ? 'text-danger' : ''}>{SENT_LABELS[item.status]}</span></li>
            ))}
            {!data.inbox.recent.length && <li className="py-1">아직 보낸 것이 없어요</li>}
            <li className="pt-1"><a href={portalLink('BUDDY 연계함')} target="_blank" rel="noreferrer" className="font-medium text-accent outline-none focus-visible:underline">포털 연계함 열기</a></li>
          </ul>
        )}
      </div>
    </div>
  );
}

function List({ title, items, onOpen }: { title: string; items: Item[]; onOpen: (view: ViewId) => void }) {
  return (
    <section className="overflow-hidden ios-card">
      <h2 className="px-6 pb-1 pt-4 text-[13px] font-medium text-muted">{title}</h2>
      <ul>
        {items.map(item => (
          <li key={item.key} className="flex items-center gap-3 border-b border-border px-5 py-4 last:border-b-0 sm:gap-4 sm:px-6">
            <span className={`hidden size-11 shrink-0 place-items-center rounded-2xl sm:grid ${item.tone === 'must' ? 'bg-[var(--toss-blue-50)] text-accent' : 'bg-block-strong text-muted'}`}><Icon name={ICONS[item.key] ?? 'check'} size={18} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-semibold sm:truncate">{item.label} <span className="tabular">{item.value}</span></span>
              <span className="block text-sm text-muted sm:truncate">{item.note}</span>
            </span>
            <button type="button" onClick={() => onOpen(item.view)}
              className={`h-10 shrink-0 rounded-[12px] px-4 text-sm font-semibold outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent/40 ${item.tone === 'must' ? 'bg-accent text-white' : 'bg-[var(--toss-blue-50)] text-accent'}`}>{item.action}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
