'use client';

import { useEffect, useRef, useState } from 'react';
import type { AgentCaseId, AgentHistory, AgentResult, AgentTask } from '@/lib/agent-contract';
import styles from './ollama-agent.module.css';
import { describeAgentStep } from '@/lib/agent-evidence';

const cases: AgentCaseId[] = ['SCH-001', 'SCH-002', 'SCH-003', 'SCH-004', 'SCH-005'];
type Turn = { id: string; question: string; result?: AgentResult; error?: string };

async function api(operation: string, body?: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch(`/api/backend/agent?operation=${operation}`, {
    method: body ? 'POST' : 'GET', cache: 'no-store', signal,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify({ operation, ...body }) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? '응답을 확인하지 못했습니다.');
  return result;
}

export function OllamaAgent({ initialCase }: { initialCase?: string }) {
  const [scope, setScope] = useState(initialCase && cases.includes(initialCase as AgentCaseId) ? initialCase : 'all');
  const [allowDrafts, setAllowDrafts] = useState(false);
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [connectionError, setConnectionError] = useState('');
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [turns, busy]);

  async function refreshTasks() {
    const result = await api('tasks');
    if (!Array.isArray(result.tasks)) throw new Error('업무 목록 응답을 확인하지 못했습니다.');
    setTasks(result.tasks);
  }
  useEffect(() => {
    const controller = new AbortController();
    let live = true;
    async function initialize() {
      try {
        const result = await api('status', undefined, controller.signal);
        if (result.ready !== true) throw new Error('AI를 준비하지 못했어요. 잠시 후 다시 시도해 주세요.');
        if (!live) return;
        setConnected(true);
        const saved = await api('tasks', undefined, controller.signal);
        if (!Array.isArray(saved.tasks)) throw new Error('업무 목록을 불러오지 못했어요.');
        if (live) setTasks(saved.tasks);
      } catch (exception) {
        if (live) {
          setConnected(false);
          setConnectionError(exception instanceof Error ? exception.message : 'AI를 준비하지 못했어요. 잠시 후 다시 시도해 주세요.');
        }
      } finally { if (live) setChecking(false); }
    }
    void initialize();
    return () => { live = false; controller.abort(); };
  }, [connectionAttempt]);
  async function run(question = draft) {
    if (!question.trim() || active.current || !connected || turns.length >= 30) return;
    const controller = new AbortController(); active.current = controller;
    const id = crypto.randomUUID();
    const history: AgentHistory[] = turns.filter(turn => turn.result).slice(-3).flatMap(turn => [{ role: 'user' as const, content: turn.question }, { role: 'assistant' as const, content: turn.result!.answer.slice(0, 4000) }]);
    setTurns(previous => [...previous, { id, question }]); setDraft(''); setBusy(true); setError('');
    try {
      const result: AgentResult = await api('run', { message: question.trim(), application_ids: scope === 'all' ? cases : [scope], allow_drafts: allowDrafts, history }, controller.signal);
      if (!['succeeded', 'partial'].includes(result.status) || typeof result.answer !== 'string' || !Array.isArray(result.steps)) throw new Error('에이전트 응답 형식을 확인하지 못했습니다.');
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, result } : turn));
      await refreshTasks();
    } catch (exception) {
      const message = controller.signal.aborted ? '응답 대기를 중단했습니다. 서버에 남은 초안은 업무 목록을 새로고침해 확인해 주세요.' : exception instanceof Error ? exception.message : '실행하지 못했습니다.';
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, error: message } : turn));
    } finally { if (active.current === controller) active.current = null; setBusy(false); }
  }
  async function approve(task: AgentTask) {
    if (savingRef.current) return;
    savingRef.current = true; setSaving(task.id); setError('');
    try { await api('approve', { task_id: task.id }); await refreshTasks(); }
    catch (exception) { setError(exception instanceof Error ? exception.message : '저장하지 못했습니다.'); }
    finally { savingRef.current = false; setSaving(null); }
  }
  return <section className={styles.agent} aria-label="Ollama 합성자료 에이전트">
    <header className={styles.header}><div><h2>BUDDY AI</h2><p>장학 업무를 확인하고 필요한 후속 업무를 정리합니다.</p></div></header>
    {connectionError && <div className={styles.error} role="alert"><p>{connectionError}</p><button type="button" onClick={() => { setChecking(true); setConnected(false); setConnectionError(''); setConnectionAttempt(value => value + 1); }}>다시 시도</button></div>}
    <p className={styles.notice}>서버에 고정된 합성 신청 5건을 사용합니다. 기존 문서함의 파일·수정값은 전송하지 않습니다. 실제 학생정보를 입력하지 마세요.</p>
    <div className={styles.settings}><label>검토 대상<select value={scope} disabled={busy} onChange={event => { setScope(event.target.value); setTurns([]); }}><option value="all">합성 신청 5건 전체</option>{cases.map((id, index) => <option key={id} value={id}>{id} · 예시 학생 {String.fromCharCode(65 + index)}</option>)}</select></label><label className={styles.checkbox}><input type="checkbox" checked={allowDrafts} disabled={busy} onChange={event => setAllowDrafts(event.target.checked)} />보완 업무 초안 작성 허용<span>최종 저장은 아래에서 직접 확인합니다.</span></label></div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.columns}><div className={styles.conversation}>
      <div className={styles.log} ref={log} role="log" aria-label="에이전트 실행 기록" aria-live="polite">
        {!turns.length && <div className={styles.empty}><h3>검토할 업무를 입력하세요</h3><p>궁금한 내용을 물어보거나 검토할 업무를 요청해 주세요.</p><div>{['신청 현황을 정리해줘', '누락 서류와 불일치 항목을 검토해줘', '누락 서류 보완 업무 초안을 만들어줘'].map(prompt => <button key={prompt} type="button" disabled={!connected || busy} onClick={() => run(prompt)}>{prompt}</button>)}</div></div>}
        {turns.map(turn => <article key={turn.id} className={styles.turn}><h3>{turn.question}</h3>{turn.error && <p className={styles.error} role="alert">{turn.error}</p>}{turn.result && <>{turn.result.status === 'partial' && <p className={styles.resultLabel}>답변을 마치지 못해 확인된 자료를 표시합니다.</p>}<p className={styles.answer}>{turn.result.answer}</p>{turn.result.steps.length > 0 && <details><summary>검토 근거 보기</summary><ul>{turn.result.steps.flatMap(describeAgentStep).map((line, index) => <li key={index}>{line}</li>)}</ul></details>}</>}</article>)}
        {busy && <p role="status" className={styles.running}>자료를 확인하고 있어요…</p>}
      </div>
      <form className={styles.composer} onSubmit={event => { event.preventDefault(); void run(); }}><label htmlFor="ollama-message">업무 요청</label><textarea id="ollama-message" rows={3} maxLength={2000} value={draft} disabled={busy || checking} onChange={event => setDraft(event.target.value)} placeholder="예: SCH-001의 누락 서류를 확인해줘" /><div><small>{turns.length >= 30 ? '기록을 비운 뒤 다시 요청해 주세요.' : '최대 2,000자'}</small>{busy ? <button type="button" onClick={() => active.current?.abort()}>응답 대기 중단</button> : <button type="submit" disabled={!connected || checking || !draft.trim() || turns.length >= 30}>{checking ? '준비 중…' : '검토 실행'}</button>}</div></form>
    </div><aside className={styles.tasks} aria-label="보완 업무 목록"><div><h3>보완 업무</h3><button type="button" disabled={busy || checking || saving !== null} onClick={() => { void refreshTasks().catch(exception => setError(exception instanceof Error ? exception.message : '목록을 읽지 못했습니다.')); }}>새로고침</button></div><p>초안을 확인한 뒤 저장하세요. 이메일 발송·장학 결재·지급은 실행하지 않습니다.</p>{!tasks.length && <p className={styles.emptyTasks}>생성된 업무가 없습니다.</p>}{tasks.map(task => <article key={task.id}><small>{task.application_id} · {task.status === 'saved' ? '저장 완료' : '확인 대기'}</small><h4>{task.title}</h4><p>{task.description}</p><p>누락: {task.missing_documents.join(', ')}</p>{task.status === 'pending' && <button type="button" disabled={saving !== null || busy} onClick={() => approve(task)}>{saving === task.id ? '저장 중…' : '내용 확인 후 업무 저장'}</button>}</article>)}<button className={styles.clear} type="button" disabled={busy} onClick={() => setTurns([])}>대화 기록 비우기</button><small>대화는 현재 화면에서만 유지됩니다. 업무 초안과 저장 결과는 현재 실행 서버에 보관됩니다.</small></aside></div>
  </section>;
}
