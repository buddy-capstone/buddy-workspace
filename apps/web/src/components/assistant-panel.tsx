"use client";

import { useEffect, useRef, useState } from "react";
import type { DemoFile } from "@/lib/demo-workspace";
import { buildDemoPlan, scenarios, type DemoPlan } from "@/lib/assistant-demo";
import { Icon } from "./workspace-icon";

type Props = {
  files: DemoFile[];
  plan: DemoPlan | null;
  onPlan: (plan: DemoPlan | null) => void;
  onOpen: (page: "schedule" | "writing" | "organize" | "documents") => void;
  initial?: { prompt: string; file: string };
  requestVersion: number;
};

type Turn = { id: string; request: string; sourceNames: string[]; plan: DemoPlan };
type Thread = { id: string; title: string; turns: Turn[] };
const makeThread = (): Thread => ({ id: crypto.randomUUID(), title: "새 대화", turns: [] });

export function AssistantPanel({ files, plan, onPlan, onOpen, initial, requestVersion }: Props) {
  const [threads, setThreads] = useState<Thread[]>(() => [makeThread()]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copyState, setCopyState] = useState("");
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [attached, setAttached] = useState<string[]>(initial ? [initial.file] : []);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const previousRequestVersion = useRef(requestVersion);
  const active = threads.find(thread => thread.id === activeId) ?? threads[0];
  const selectedFiles = files.filter(file => attached.includes(file.id));

  useEffect(() => {
    if (previousRequestVersion.current === requestVersion) return;
    previousRequestVersion.current = requestVersion;
    const timeout = window.setTimeout(() => {
      setPrompt(initial?.prompt ?? "");
      setAttached(initial ? [initial.file] : []);
      setError("");
      if (active.turns.length) {
        const next = makeThread();
        setThreads(current => [next, ...current]);
        setActiveId(next.id);
      }
      textarea.current?.focus();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [requestVersion, initial, active.turns.length]);

  function changePrompt(value: string) { setPrompt(value); setError(""); }
  function toggleFile(id: string) {
    setAttached(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
    setError("");
  }

  function startNew() {
    if (active.turns.length) {
      const next = makeThread();
      setThreads(current => [next, ...current]);
      setActiveId(next.id);
    }
    setPrompt(""); setAttached([]); setError(""); setCopyState(""); onPlan(null);
    textarea.current?.focus();
  }

  function selectThread(thread: Thread) {
    setActiveId(thread.id);
    setPrompt(""); setAttached([]); setError(""); setCopyState("");
    onPlan(thread.turns.at(-1)?.plan ?? null);
    setHistoryOpen(false);
  }

  function submitRequest() {
    if (!prompt.trim() && !selectedFiles.length) { setError("요청을 입력하거나 예시 문서를 첨부해 주세요."); return; }
    const request = prompt.trim() || "첨부 문서의 업무와 일정을 정리해줘.";
    const result = buildDemoPlan(request, selectedFiles);
    const turn: Turn = { id: crypto.randomUUID(), request, sourceNames: selectedFiles.map(file => file.name), plan: result };
    setThreads(current => current.map(thread => thread.id === active.id ? {
      ...thread, title: thread.turns.length ? thread.title : request.slice(0, 24), turns: [...thread.turns, turn],
    } : thread));
    setPrompt(""); setAttached([]); setError(""); setCopyState(""); onPlan(result);
  }

  async function copyResult(result: DemoPlan) {
    const content = [result.summary, "다음에 할 일", ...result.tasks.map((task, index) => `${index + 1}. ${task}`)].join("\n");
    try { await navigator.clipboard.writeText(content); setCopyState("결과를 복사했습니다."); }
    catch { setCopyState("복사할 수 없습니다. 브라우저 권한을 확인해 주세요."); }
  }

  return <div className="assistant-workspace">
    <div className="assistant-toolbar">
      <button className="assistant-toolbar-button" onClick={startNew}><Icon name="plus" size={16} />새 대화</button>
      <button className="assistant-toolbar-button" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}><Icon name="history" size={16} />대화 기록 <span>{threads.filter(thread => thread.turns.length).length}</span></button>
    </div>
    {historyOpen && <div className="assistant-history" aria-label="대화 기록">
      {threads.filter(thread => thread.turns.length).length === 0 ? <p>아직 대화가 없습니다.</p> : threads.filter(thread => thread.turns.length).map(thread => <button key={thread.id} className={thread.id === active.id ? "active" : ""} onClick={() => selectThread(thread)}><Icon name="message" size={15} /><span>{thread.title}</span></button>)}
    </div>}
    <div className="assistant-transcript" aria-live="polite">
      {active.turns.length === 0 ? <div className="assistant-empty">
        <div className="assistant-empty-mark"><Icon name="spark" size={24} /></div>
        <h3>무엇을 도와드릴까요?</h3>
        <p>문서를 고르거나 업무를 입력하면 정리 초안을 보여드립니다.</p>
        <div className="assistant-starters">{scenarios.map(scenario => <button key={scenario.id} onClick={() => { changePrompt(scenario.prompt); setAttached([scenario.file]); textarea.current?.focus(); }}><Icon name={scenario.icon} size={16} /><span>{scenario.title}</span><Icon name="arrow" size={14} /></button>)}</div>
      </div> : active.turns.map((turn, index) => <div className="assistant-turn" key={turn.id}>
        <div className="assistant-user-message"><span>나</span><p>{turn.request}</p>{turn.sourceNames.length > 0 && <small>{turn.sourceNames.join(" · ")}</small>}</div>
        <div className="assistant-reply"><div className="assistant-reply-name"><span className="ai-mark" />BUDDY <span>템플릿 미리보기</span></div>
          <p className="preserve-lines">{turn.plan.summary}</p>
          {index === active.turns.length - 1 && plan && <>
            <div className="assistant-result-section"><h4>다음에 할 일</h4><ol>{turn.plan.tasks.map(task => <li key={task}>{task}</li>)}</ol></div>
            <div className="assistant-result-section"><h4>연결할 작업</h4><div className="assistant-action-list"><button onClick={() => onOpen("schedule")}><Icon name="calendar" size={16} />일정 후보 <span>{turn.plan.events.length}건</span><Icon name="chevron" size={14} /></button><button onClick={() => onOpen("writing")}><Icon name="file" size={16} />문서 작성<Icon name="chevron" size={14} /></button><button onClick={() => onOpen("organize")}><Icon name="folder" size={16} />폴더 정리<Icon name="chevron" size={14} /></button></div></div>
            {turn.plan.questions.length > 0 && <div className="assistant-result-section"><h4>확인할 내용</h4>{turn.plan.questions.map(question => <p key={question}>{question}</p>)}</div>}
          </>}
          <div className="assistant-reply-actions"><button onClick={() => copyResult(turn.plan)}><Icon name="copy" size={14} />복사</button><small>근거: {turn.plan.sourceNames.join(" · ") || "첨부 문서 없음"}</small></div>
        </div>
      </div>)}
    </div>
    <div className="assistant-compose-area">
      {copyState && <p role="status" className="assistant-status">{copyState}</p>}
      <form className="request-composer" onSubmit={event => { event.preventDefault(); submitRequest(); }}>
        <label className="sr-only" htmlFor="work-request">합성 업무 요청</label>
        <textarea ref={textarea} id="work-request" rows={3} maxLength={2000} placeholder="BUDDY에 요청하기" value={prompt} onChange={event => changePrompt(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submitRequest(); } }} />
        {selectedFiles.length > 0 && <div className="attachment-chips">{selectedFiles.map(file => <span key={file.id}><Icon name="file" size={14} />{file.name}<button type="button" aria-label={`${file.name} 첨부 해제`} onClick={() => toggleFile(file.id)}><Icon name="close" size={13} /></button></span>)}</div>}
        <div className="composer-actions"><button className="attach-button" type="button" onClick={() => dialog.current?.showModal()} title="예시 문서 첨부"><Icon name="plus" size={17} /><span>문서 첨부</span></button><span>Enter 전송 · Shift+Enter 줄바꿈</span><button className="button primary" type="submit" aria-label="요청 전송"><Icon name="arrow" size={17} /></button></div>
        {error && <p role="alert" className="form-error">{error}</p>}
      </form>
      <p className="assistant-disclaimer">합성자료 템플릿 · 실제 AI 응답이나 저장이 아닙니다.</p>
    </div>
    <dialog ref={dialog} className="detail-dialog" aria-labelledby="attach-title"><div className="dialog-top"><span className="badge neutral">합성 문서 첨부</span><form method="dialog"><button className="icon-button" aria-label="첨부 선택 닫기"><Icon name="close" /></button></form></div><h2 id="attach-title">참고할 문서를 골라주세요</h2><p className="muted">문서함의 합성 원문과 화면에서 작성한 초안을 연결합니다.</p><div className="attach-list">{files.filter(file => file.content).map(file => <label key={file.id}><input type="checkbox" checked={attached.includes(file.id)} onChange={() => toggleFile(file.id)} /><Icon name="file" /><div><strong>{file.name}</strong><small>{file.folder}</small></div></label>)}</div><button className="button primary" onClick={() => dialog.current?.close()}>선택 완료 · {selectedFiles.length}개</button><p className="demo-caption">실제 파일 업로드는 연결 전입니다.</p></dialog>
  </div>;
}
