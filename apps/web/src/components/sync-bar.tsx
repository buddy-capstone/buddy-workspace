"use client";

import { useState } from 'react';
import { Icon } from './ui';

/*
 * The line that says a screen is reading the portal: whether the link is up,
 * when the data was last read, and a button to read it again now. Pressing it
 * makes a real request; the time only moves when the portal answered.
 */

const CLOCK = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export function SyncBar({ at, failed, onRefresh, count }: { at: number | null; failed?: boolean; onRefresh: () => Promise<unknown> | void; count?: string }) {
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    // Long enough to be seen even when the portal answers at once.
    await Promise.all([onRefresh(), new Promise(resolve => setTimeout(resolve, 450))]);
    setBusy(false);
  };
  return (
    <div className="sync-bar">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${failed ? 'bg-danger' : 'bg-success'}`} />
      <span className={failed ? 'font-medium text-danger' : ''}>{failed ? '포털 연결 안 됨' : '포털 연동'}</span>
      {at !== null && <span className="tabular">· {CLOCK.format(at)} 조회{count ? ` · ${count}` : ''}</span>}
      <button type="button" disabled={busy} onClick={() => void refresh()}
        className="ml-auto flex h-8 items-center gap-1.5 rounded-lg border border-[#d1d6db] bg-surface px-3 text-[13px] font-semibold text-foreground outline-none transition-colors hover:bg-block focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-60">
        <Icon name="refresh" size={14} className={busy ? 'animate-spin' : ''} />{busy ? '조회 중' : '조회'}
      </button>
    </div>
  );
}
