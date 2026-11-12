"use client";

import { useState } from 'react';
import { Button } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import type { AuditEvent } from '@/lib/core/types.ts';
import { Empty, Icon, PageHeader, Panel, SearchField, Segmented, type IconName } from './ui';
import { useWorkspace } from './workspace-context';

const TARGET_LABELS: Record<AuditEvent['targetType'], string> = { work: '업무', task: '카드', event: '일정', document: '문서', case: '신청 건', plan: 'AI 계획', setting: '설정' };
const TARGET_ICONS: Record<AuditEvent['targetType'], IconName> = { work: 'tasks', task: 'check', event: 'calendar', document: 'file', case: 'award', plan: 'tasks', setting: 'settings' };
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
      <PageHeader title="이력" meta={`기록 ${data.audit.length}건 · 이 브라우저에만 저장`} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented label="기록 종류" value={filter} onChange={value => { setFilter(value); setLimit(PAGE); }}
          options={[{ id: 'all', label: '전체' }, { id: 'blocked', label: '차단', count: data.audit.filter(entry => entry.result === 'blocked').length }, { id: 'case', label: '신청 건' }, { id: 'plan', label: 'AI 계획' }, { id: 'document', label: '문서' }]} />
        <SearchField label="이력 검색" placeholder="대상·내용 검색" value={query} onChange={value => { setQuery(value); setLimit(PAGE); }} className="ml-auto w-full sm:w-64" />
      </div>
      <Panel>
        {rows.length ? (
          <>
            <ul>
              {rows.slice(0, limit).map(entry => (
                <li key={entry.id} className="flex min-h-13 items-center gap-3 rounded-[22px] px-4 py-2 text-sm">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${entry.result === 'blocked' ? 'bg-danger/10 text-danger' : 'bg-block text-muted'}`} aria-label={entry.result === 'blocked' ? '차단' : '완료'}>
                    <Icon name={entry.result === 'blocked' ? 'lock' : TARGET_ICONS[entry.targetType]} size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{entry.summary}</span>
                    <span className="tabular block truncate text-xs text-muted">{TARGET_LABELS[entry.targetType]} {entry.targetId} · {roleInfo(entry.role).label}</span>
                  </span>
                  <time className="tabular shrink-0 text-xs text-muted">{formatDateTime(entry.at)}</time>
                </li>
              ))}
            </ul>
            {rows.length > limit && <div className="flex justify-center py-3"><Button variant="outline" onPress={() => setLimit(limit + PAGE)}>더 보기 ({rows.length - limit})</Button></div>}
          </>
        ) : <Empty icon="history">기록이 없어요</Empty>}
      </Panel>
    </>
  );
}
