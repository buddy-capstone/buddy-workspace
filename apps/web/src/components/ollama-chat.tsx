"use client";

import { useEffect, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import type { AgentCaseId, AgentHistory, AgentResult, AgentTask } from '@/lib/agent-contract';
import { describeAgentStep } from '@/lib/agent-evidence';
import { Icon } from './ui';

/*
 * AI chat backed by the local Ollama agent (docs/ollama-agent.md).
 * Web → /api/backend/agent → FastAPI → Ollama on this PC. The agent only sees
 * its own fixed synthetic cases SCH-001~005, not this browser's workspace data.
 */

const CASES: AgentCaseId[] = ['SCH-001', 'SCH-002', 'SCH-003', 'SCH-004', 'SCH-005'];
const STARTERS = ['신청 현황을 정리해줘', '누락 서류와 불일치 항목을 검토해줘', '누락 서류 보완 업무 초안을 만들어줘'];
type Turn = { id: string; question: string; result?: AgentResult; error?: string };

async function api(operation: string, body?: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch(`/api/backend/agent?operation=${operation}`, {
    method: body ? 'POST' : 'GET', cache: 'no-store', signal,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify({ operation, ...body }) : undefined,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : '응답을 확인하지 못했어요.');
  return result;
}

export function OllamaChat() {
  const [status, setStatus] = useState<'checking' | 'ready' | 'error'>('checking');
  const [statusError, setStatusError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [scope, setScope] = useState<'all' | AgentCaseId>('all');
  const [allowDrafts, setAllowDrafts] = useState(false);
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns.length, busy]);
  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    (async () => {
      try {
        const result = await api('status', undefined, controller.signal);
        if (result.ready !== true) throw new Error('Ollama를 준비하지 못했어요.');
        const saved = await api('tasks', undefined, controller.signal);
        if (!live) return;
        setTasks(Array.isArray(saved.tasks) ? saved.tasks : []);
        setStatus('ready');
      } catch (caught) {
        if (!live) return;
        setStatus('error');
        setStatusError(caught instanceof Error ? caught.message : 'Ollama에 연결하지 못했어요.');
      }
    })();
    return () => { live = false; controller.abort(); };
  }, [attempt]);

  const refreshTasks = async () => { const result = await api('tasks'); if (Array.isArray(result.tasks)) setTasks(result.tasks); };
  const retry = () => { setStatus('checking'); setStatusError(''); setAttempt(value => value + 1); };

  const run = async (question = text) => {
    if (!question.trim() || active.current || status !== 'ready') return;
    const controller = new AbortController();
    active.current = controller;
    const id = crypto.randomUUID();
    const history: AgentHistory[] = turns.filter(turn => turn.result).slice(-3).flatMap(turn => [{ role: 'user' as const, content: turn.question }, { role: 'assistant' as const, content: turn.result!.answer.slice(0, 4000) }]);
    setTurns(previous => [...previous, { id, question: question.trim() }]);
    setText(''); setBusy(true);
    try {
      const result: AgentResult = await api('run', { message: question.trim(), application_ids: scope === 'all' ? CASES : [scope], allow_drafts: allowDrafts, history }, controller.signal);
      if (!['succeeded', 'partial'].includes(result.status) || typeof result.answer !== 'string' || !Array.isArray(result.steps)) throw new Error('응답 형식을 확인하지 못했어요.');
      setTurns(previous => previous.map(turn => (turn.id === id ? { ...turn, result } : turn)));
      await refreshTasks();
    } catch (caught) {
      const message = controller.signal.aborted ? '응답 대기를 멈췄어요.' : caught instanceof Error ? caught.message : '실행하지 못했어요.';
      setTurns(previous => previous.map(turn => (turn.id === id ? { ...turn, error: message } : turn)));
    } finally {
      if (active.current === controller) active.current = null;
      setBusy(false);
    }
  };

  const approve = async (task: AgentTask) => {
    if (saving) return;
    setSaving(task.id);
    try { await api('approve', { task_id: task.id }); await refreshTasks(); }
    catch (caught) { setTurns(previous => [...previous, { id: crypto.randomUUID(), question: `${task.application_id} 업무 저장`, error: caught instanceof Error ? caught.message : '저장하지 못했어요.' }]); }
    finally { setSaving(null); }
  };

  const pending = tasks.filter(task => task.status === 'pending');

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 py-6">
          {status === 'checking' && <p className="text-sm text-muted">Ollama 연결을 확인하는 중…</p>}
          {status === 'error' && (
            <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
              <p className="text-sm font-medium">{statusError}</p>
              <p className="text-[13px] text-muted">Ollama 서버, API 서버, 서버 간 토큰이 모두 켜져 있어야 해요. 순서는 docs/ollama-agent.md에 있어요.</p>
              <Button size="sm" variant="outline" className="self-start" onPress={retry}><Icon name="refresh" size={14} />다시 연결</Button>
            </div>
          )}

          {status === 'ready' && !turns.length && (
            <div className="flex flex-col gap-4 pt-[10vh]">
              <h2 className="text-[22px] font-semibold tracking-tight">합성 신청 5건을 검토해요</h2>
              <p className="text-sm text-muted">SCH-001~005 · 서버에 고정된 합성자료만 써요. 이 화면의 업무·문서는 보내지 않아요.</p>
              <div className="flex flex-col">
                {STARTERS.map(starter => (
                  <button key={starter} type="button" onClick={() => void run(starter)} className="-mx-2 flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-block">
                    <Icon name="chevron" size={13} className="text-muted" />{starter}
                  </button>
                ))}
              </div>
            </div>
          )}

          {turns.map(turn => (
            <div key={turn.id} className="flex flex-col gap-3">
              <div className="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-stat px-4 py-2.5 text-[15px]">{turn.question}</div>
              {(turn.result || turn.error) && (
                <div className="flex gap-3">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"><Icon name="spark" size={15} /></span>
                  <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
                    {turn.error && <p role="alert" className="text-[15px] text-danger">{turn.error}</p>}
                    {turn.result && <>
                      {turn.result.status === 'partial' && <p className="text-xs text-muted">답을 끝까지 만들지 못해 확인한 자료까지만 보여요.</p>}
                      <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{turn.result.answer}</p>
                      {turn.result.steps.length > 0 && (
                        <details className="text-sm">
                          <summary className="cursor-pointer text-muted hover:text-foreground">근거 {turn.result.steps.length}건</summary>
                          <ul className="mt-2 flex flex-col gap-1 border-l-2 border-border pl-3 text-[13px] text-muted">
                            {turn.result.steps.flatMap(describeAgentStep).map((line, index) => <li key={index}>{line}</li>)}
                          </ul>
                        </details>
                      )}
                    </>}
                  </div>
                </div>
              )}
            </div>
          ))}
          {busy && <p role="status" className="pl-10 text-sm text-muted">자료를 확인하고 있어요…</p>}

          {pending.length > 0 && (
            <section className="flex flex-col gap-2 border-t border-border pt-4">
              <h3 className="text-sm font-semibold">저장 전 보완 업무 초안 <span className="tabular font-normal text-muted">{pending.length}</span></h3>
              {pending.map(task => (
                <div key={task.id} className="flex items-start gap-3 rounded-xl border border-border px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="tabular block text-xs text-muted">{task.application_id}</span>
                    <span className="block text-sm font-medium">{task.title}</span>
                    <span className="block text-[13px] text-muted">누락 · {task.missing_documents.join(', ')}</span>
                  </span>
                  <Button size="sm" variant="primary" isDisabled={saving !== null || busy} onPress={() => void approve(task)}>{saving === task.id ? '저장 중' : '확인 후 저장'}</Button>
                </div>
              ))}
            </section>
          )}
          <div ref={end} />
        </div>
      </div>

      <div className="shrink-0 px-4 pb-4 pt-2">
        <div className="mx-auto w-full max-w-[720px]">
          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[13px] text-muted">
            <label className="flex items-center gap-1.5">대상
              <select aria-label="검토 대상" value={scope} disabled={busy} onChange={event => setScope(event.target.value as 'all' | AgentCaseId)} className="rounded-md bg-transparent py-0.5 text-foreground outline-none hover:bg-block">
                <option value="all">5건 전체</option>
                {CASES.map(id => <option key={id} value={id}>{id}</option>)}
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={allowDrafts} disabled={busy} onChange={event => setAllowDrafts(event.target.checked)} className="size-3.5 accent-[var(--accent)]" />보완 업무 초안 허용</label>
          </div>
          <form className="flex items-end gap-2 rounded-2xl border border-border bg-surface p-2 shadow-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15"
            onSubmit={event => { event.preventDefault(); void run(); }}>
            <textarea aria-label="메시지" rows={1} maxLength={2000} value={text} disabled={status !== 'ready'} placeholder={status === 'ready' ? '예: SCH-001 누락 서류 확인해줘' : 'Ollama 연결 후 쓸 수 있어요'}
              onChange={event => setText(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void run(); } }}
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none [field-sizing:content] placeholder:text-muted" />
            {busy
              ? <Button type="button" variant="outline" className="shrink-0" onPress={() => active.current?.abort()}>멈춤</Button>
              : <Button type="submit" isIconOnly variant="primary" aria-label="보내기" isDisabled={status !== 'ready' || !text.trim()} className="size-9 shrink-0 rounded-xl"><Icon name="send" size={17} /></Button>}
          </form>
        </div>
      </div>
    </>
  );
}
