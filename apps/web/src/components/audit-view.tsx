"use client";

import { useState } from 'react';
import { Button } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import type { AuditEvent } from '@/lib/core/types.ts';
import { Empty, Icon, inputClass, PageHeader, Segmented, StatCard } from './ui';
import { useWorkspace } from './workspace-context';

const TARGET_LABELS: Record<AuditEvent['targetType'], string> = { work: '업무', task: '카드', event: '일정', document: '문서', case: '신청 건', plan: 'AI 계획', setting: '설정' };
const PAGE = 50;

export function AuditView() {
  const { data } = useWorkspace();
  const [filter, setFilter] = useState<'all' | 'blocked' | 'case' | 'plan' | 'document'>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const search = query.trim().toLowerCase();
  const rows = data.audit.filter(entry =>
    (filter === 'all' || (filter === 'blocked' ? entry.result === 'blocked' : entry.targetType === filter))
    && (!search || `${entry.targetId} ${entry.summary} ${roleInfo(entry.role).label}`.toLowerCase().includes(search)));

  return (
    <>
      <PageHeader title="이력" meta="이 브라우저에만 저장" />
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="전체 기록" value={data.audit.length} onClick={() => setFilter('all')} />
        <StatCard tone="gray" label="차단" value={data.audit.filter(entry => entry.result === 'blocked').length} onClick={() => setFilter('blocked')} />
        <StatCard label="신청 건 처리" value={data.audit.filter(entry => entry.targetType === 'case').length} onClick={() => setFilter('case')} />
        <StatCard tone="gray" label="AI 계획" value={data.audit.filter(entry => entry.targetType === 'plan').length} onClick={() => setFilter('plan')} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented label="기록 종류" value={filter} onChange={value => { setFilter(value); setLimit(PAGE); }}
          options={[{ id: 'all', label: '전체' }, { id: 'blocked', label: '차단', count: data.audit.filter(entry => entry.result === 'blocked').length }, { id: 'case', label: '신청 건' }, { id: 'plan', label: 'AI 계획' }, { id: 'document', label: '문서' }]} />
        <label className="relative ml-auto w-full sm:w-60">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-3 text-muted" />
          <input aria-label="이력 검색" type="search" placeholder="대상·내용 검색" value={query} onChange={event => { setQuery(event.target.value); setLimit(PAGE); }} className={`${inputClass} pl-9`} />
        </label>
      </div>
      {rows.length ? (
        <>
          <ul className="overflow-hidden rounded-2xl bg-block p-2">
            {rows.slice(0, limit).map(entry => (
              <li key={entry.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm odd:bg-surface">
                <span className={`size-2 shrink-0 rounded-full ${entry.result === 'blocked' ? 'bg-danger' : 'bg-border'}`} aria-label={entry.result === 'blocked' ? '차단' : '완료'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{entry.summary}</span>
                  <span className="tabular block truncate text-xs text-muted">{TARGET_LABELS[entry.targetType]} {entry.targetId} · {roleInfo(entry.role).label}</span>
                </span>
                <time className="tabular shrink-0 text-xs text-muted">{formatDateTime(entry.at)}</time>
              </li>
            ))}
          </ul>
          {rows.length > limit && <div className="mt-3 flex justify-center"><Button variant="outline" onPress={() => setLimit(limit + PAGE)}>더 보기 ({rows.length - limit})</Button></div>}
        </>
      ) : <Empty icon="history">기록이 없어요</Empty>}
    </>
  );
}
