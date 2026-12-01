"use client";

import { useEffect, useState } from 'react';
import { toast } from '@heroui/react';
import type { AnswerBlock } from '@/lib/core/assistant.ts';
import type { ViewId } from '@/lib/core/roles.ts';
import { whoDoes } from '@/lib/core/types.ts';
import { Icon, won } from './ui';
import { portalLink } from './linked';
import { useWorkspace } from './workspace-context';

/*
 * What the assistant puts next to its sentence: a to-do list, a table, a button
 * that opens a screen, or a ready-to-send card. Sending takes one press here,
 * by a person; the server works out again what goes and puts it in the portal's
 * inbox, where it waits to be imported and saved.
 */

const PREVIEW = 6;

export function AnswerBlocks({ blocks }: { blocks: AnswerBlock[] }) {
  return <>{blocks.map((block, index) => <Block key={index} block={block} />)}</>;
}

function Block({ block }: { block: AnswerBlock }) {
  const { setView, views } = useWorkspace();
  const open = (view: string) => { if (views.includes(view as ViewId)) setView(view as ViewId); };

  if (block.type === 'todo') {
    return (
      <ul className="w-full max-w-[520px] overflow-hidden rounded-3xl bg-bubble">
        {block.items.map(item => (
          <li key={item.key} className="flex items-center gap-3 border-b border-border/60 px-3.5 py-2.5 last:border-b-0">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{item.label} <span className="tabular">{item.value}</span></span>
              <span className="block truncate text-xs text-muted">{item.note}</span>
            </span>
            <button type="button" onClick={() => open(item.view)}
              className={`h-8 shrink-0 rounded-lg px-3 text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${item.tone === 'must' ? 'border border-accent bg-surface text-accent' : 'border border-[#b6d3fb] bg-surface text-accent'}`}>{item.action}</button>
          </li>
        ))}
      </ul>
    );
  }
  if (block.type === 'table') return <Table block={block} />;
  if (block.type === 'action' && block.kind === 'open') {
    return (
      <button type="button" onClick={() => open(block.view)} className="flex h-10 items-center gap-1.5 rounded-xl border border-[#b6d3fb] bg-surface px-4 text-sm font-semibold text-accent outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
        {block.label}<Icon name="chevron" size={14} />
      </button>
    );
  }
  if (block.type === 'action' && block.kind === 'send') return <SendCard block={block} />;
  return null;
}

function Table({ block }: { block: Extract<AnswerBlock, { type: 'table' }> }) {
  const [all, setAll] = useState(false);
  const rows = all ? block.rows : block.rows.slice(0, PREVIEW);
  return (
    <div className="w-full max-w-[640px] overflow-hidden rounded-3xl bg-bubble">
      <p className="px-3.5 pb-1 pt-2.5 text-xs font-medium text-muted">{block.title} · {block.total.toLocaleString('ko-KR')}건</p>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead><tr className="text-left text-xs text-muted">{block.columns.map(label => <th key={label} className="whitespace-nowrap px-3.5 py-1.5 font-medium">{label}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-border/60">
                {row.map((cell, column) => <td key={column} className="tabular whitespace-nowrap px-3.5 py-1.5">{column === block.money_column && typeof cell === 'number' ? won(cell) : cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.rows.length > PREVIEW && (
        <button type="button" onClick={() => setAll(!all)} className="flex w-full items-center justify-center gap-1 border-t border-border/60 py-2 text-xs text-muted outline-none hover:text-foreground focus-visible:underline">
          {all ? '접기' : `나머지 ${(block.total - PREVIEW).toLocaleString('ko-KR')}건 보기`}
        </button>
      )}
    </div>
  );
}

function SendCard({ block }: { block: Extract<AnswerBlock, { type: 'action'; kind: 'send' }> }) {
  // One key per card: a second press of the same card can never make a second draft.
  const [key] = useState(() => crypto.randomUUID());
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [message, setMessage] = useState('');
  const { data, seat } = useWorkspace();
  const byAi = seat.canSend && whoDoes(data.settings, 'send') === 'ai';
  const post = () => fetch('/api/backend/buddy/assistant/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ job: block.job, key }) }).then(async response => ({ ok: response.ok, body: await response.json().catch(() => null) })).catch(() => ({ ok: false, body: null }));
  const settle = (result: { ok: boolean; body: { message?: string; error?: { message?: string } } | null }) => {
    if (!result.ok) { setState('idle'); toast.danger(result.body?.error?.message ?? '보내지 못했어요'); return; }
    setMessage(result.body?.message ?? '보냈어요');
    setState('done');
  };
  const send = () => { setState('busy'); void post().then(settle); };
  // Sending handed to the AI in settings: the card sends itself once. The key keeps a re-render from sending twice.
  useEffect(() => {
    if (!byAi) return;
    void post().then(settle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byAi]);
  return (
    <div className="w-full max-w-[520px] rounded-3xl bg-bubble p-3.5">
      <p className="text-xs font-medium text-muted">포털로 보내기</p>
      <p className="mt-0.5 text-[15px] font-semibold">{block.title}</p>
      <p className="tabular text-sm">{block.summary}</p>
      {block.note && <p className="mt-1 text-xs text-muted">{block.note}</p>}
      {state === 'done' ? (
        <p className="mt-3 flex items-center gap-2 text-sm font-medium text-accent"><Icon name="check" size={16} />{message}
          <a href={portalLink('BUDDY 연계함')} target="_blank" rel="noreferrer" className="ml-auto shrink-0 underline-offset-2 outline-none hover:underline focus-visible:underline">포털 연계함 열기</a></p>
      ) : (
        <button type="button" disabled={state === 'busy'} onClick={send} className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-accent bg-surface text-[15px] font-semibold text-accent outline-none transition-opacity hover:bg-[var(--toss-blue-50)] focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-60">
          <Icon name="send" size={16} />{state === 'busy' ? '보내는 중' : block.label}
        </button>
      )}
    </div>
  );
}
