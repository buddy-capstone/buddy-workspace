"use client";

import { useState } from 'react';
import { Button } from '@heroui/react';
import { formatDay, todayISO } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import type { AuditEvent } from '@/lib/core/types.ts';
import { Empty, Icon, SearchField, Segmented, type IconName } from './ui';
import { useWorkspace } from './workspace-context';

/* Activity log as a timeline: one day per block, one line per action, blocked attempts marked. */

const TARGET_LABELS: Record<AuditEvent['targetType'], string> = { work: '업무', task: '할 일', event: '일정', document: '문서', case: '신청 건', plan: '업무 카드', setting: '설정' };
const TARGET_ICONS: Record<AuditEvent['targetType'], IconName> = { work: 'board', task: 'check', event: 'calendar', document: 'file', case: 'award', plan: 'edit', setting: 'settings' };
const TIME = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
const PAGE = 60;

export function AuditView() {
  const { data } = useWorkspace();
  const [filter, setFilter] = useState<'all' | 'blocked' | 'work' | 'document' | 'case'>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const search = query.trim().toLowerCase();
  const matches = (entry: AuditEvent) => filter === 'all' || (filter === 'blocked' ? entry.result === 'blocked' : filter === 'work' ? ['work', 'task', 'event', 'plan'].includes(entry.targetType) : entry.targetType === filter);
  const rows = data.audit.filter(entry => matches(entry) && (!search || `${entry.targetId} ${entry.summary} ${roleInfo(entry.role).label}`.toLowerCase().includes(search)));
  const days = new Map<string, AuditEvent[]>();
  for (const entry of rows.slice(0, limit)) { const day = todayISO(new Date(entry.at)); days.set(day, [...(days.get(day) ?? []), entry]); }

  return (
    <div className="mx-auto w-full max-w-[860px]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">이력</h1>
          <p className="tabular mt-1.5 text-sm text-muted">기록 {data.audit.length}건 · 이 브라우저에만 저장</p>
        </div>
        <SearchField label="이력 검색" placeholder="대상·내용 검색" value={query} onChange={value => { setQuery(value); setLimit(PAGE); }} className="w-full sm:w-64" />
      </div>
      <div className="mb-5">
        <Segmented label="기록 종류" value={filter} onChange={value => { setFilter(value); setLimit(PAGE); }}
          options={[{ id: 'all', label: '전체' }, { id: 'blocked', label: '차단', count: data.audit.filter(entry => entry.result === 'blocked').length }, { id: 'work', label: '업무' }, { id: 'document', label: '문서' }, { id: 'case', label: '신청 건' }]} />
      </div>

      {rows.length ? (
        <>
          {[...days.entries()].map(([day, entries]) => (
            <section key={day} className="mb-6">
              <h2 className="tabular mb-2 flex items-center gap-2 text-[13px] font-medium text-muted">{formatDay(day)}<span>{entries.length}</span></h2>
              <ol className="relative ml-3 border-l border-border">
                {entries.map(entry => {
                  const blocked = entry.result === 'blocked';
                  return (
                    <li key={entry.id} className="relative flex items-start gap-3 py-2 pl-7 pr-2">
                      <span aria-label={blocked ? '차단' : '완료'} className={`absolute -left-3 top-2.5 grid size-6 place-items-center rounded-full border bg-surface ${blocked ? 'border-danger text-danger' : 'border-border text-muted'}`}>
                        <Icon name={blocked ? 'lock' : TARGET_ICONS[entry.targetType]} size={14} />
                      </span>
                      <time className="tabular w-11 shrink-0 pt-0.5 text-[13px] text-muted">{TIME.format(new Date(entry.at))}</time>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${blocked ? 'font-medium text-danger' : ''}`}>{entry.summary}</span>
                        <span className="tabular block truncate text-xs text-muted">{roleInfo(entry.role).label} · {TARGET_LABELS[entry.targetType]} {entry.targetId}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          {rows.length > limit && <div className="flex justify-center py-3"><Button variant="outline" onPress={() => setLimit(limit + PAGE)}>더 보기 ({rows.length - limit})</Button></div>}
        </>
      ) : <Empty icon="history" className="rounded-2xl border border-border bg-surface">기록이 없어요</Empty>}
    </div>
  );
}
