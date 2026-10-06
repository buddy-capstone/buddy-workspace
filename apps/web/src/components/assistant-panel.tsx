"use client";

import { useRef, useState } from "react";
import type { DemoFile } from "@/lib/demo-workspace";
import { buildDemoPlan, scenarios, type DemoPlan } from "@/lib/assistant-demo";
import { Icon } from "./workspace-icon";

type Props = {
  files: DemoFile[];
  plan: DemoPlan | null;
  onPlan: (plan: DemoPlan | null) => void;
  onOpen: (page: "schedule" | "writing" | "organize" | "documents") => void;
  initial?: { prompt: string; file: string };
};

export function AssistantPanel({ files, plan, onPlan, onOpen, initial }: Props) {
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [attached, setAttached] = useState<string[]>(initial ? [initial.file] : []);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const selectedFiles = files.filter(file => attached.includes(file.id));

  function changePrompt(value: string) { setPrompt(value); setError(""); onPlan(null); }
  function toggleFile(id: string) {
    setAttached(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
    onPlan(null); setError("");
  }

  return <>
    {!plan && <div className="assistant-intro"><h2>문서 작업 요청</h2><p>문서를 첨부하고 필요한 작업을 입력하세요.</p></div>}
    <form className="request-composer" onSubmit={event => {
      event.preventDefault();
      if (!prompt.trim() && !selectedFiles.length) { setError("합성 업무 요청을 입력하거나 예시 문서를 첨부해 주세요."); return; }
      onPlan(buildDemoPlan(prompt.trim() || "첨부 문서의 업무와 일정을 정리해줘.", selectedFiles));
    }}>
      <label className="sr-only" htmlFor="work-request">합성 업무 요청</label>
      <textarea id="work-request" rows={3} maxLength={2000} placeholder="예: 회의 메모에서 할 일을 정리하고, 다음 회의 일정과 보고서 구조를 제안해줘." value={prompt} onChange={event => changePrompt(event.target.value)} />
      {selectedFiles.length > 0 && <div className="attachment-chips">{selectedFiles.map(file => <span key={file.id}><Icon name="file" size={14} />{file.name}<button type="button" aria-label={`${file.name} 첨부 해제`} onClick={() => toggleFile(file.id)}><Icon name="close" size={13} /></button></span>)}</div>}
      <div className="composer-actions"><button className="attach-button" type="button" onClick={() => dialog.current?.showModal()}><Icon name="file" size={17} />예시 문서 첨부</button><span>합성자료만 입력해 주세요</span><button className="button primary" type="submit">업무 정리 미리보기</button></div>
      {error && <p role="alert" className="form-error">{error}</p>}
    </form>
    <p className="demo-caption">고정 템플릿 데모 · 첨부한 합성 텍스트에서 일정 후보를 찾습니다. 실제 AI 분석·파일 업로드는 연결 전입니다.</p>
    {!plan && <div className="scenario-grid">{scenarios.map(scenario => <button key={scenario.id} className="scenario-card" onClick={() => { changePrompt(scenario.prompt); setAttached([scenario.file]); }}><span className={`quick-icon ${scenario.id === "meeting" ? "blue" : scenario.id === "event" ? "amber" : "neutral"}`}><Icon name={scenario.icon} size={20} /></span><div><strong>{scenario.title}</strong><small>{scenario.description}</small></div><Icon name="arrow" size={15} /></button>)}</div>}
    {plan && <section className="plan-panel" aria-label="업무 정리 제안" aria-live="polite">
      <div className="section-heading"><h2>업무 정리 제안</h2><button className="text-button" onClick={() => { onPlan(null); setPrompt(""); setAttached([]); }}>새 요청</button><span className="badge neutral">템플릿 초안 · 확인 필요</span></div>
      <div className="plan-context"><span className="badge blue">{plan.category}</span><p>{plan.request}</p><small>근거: {plan.sourceNames.join(" · ") || "첨부 문서 없음"}</small></div>
      <div className="plan-grid"><article><h3>문서에서 확인한 내용</h3><p className="preserve-lines">{plan.summary}</p></article><article><h3>다음에 할 일</h3><ol>{plan.tasks.map(task => <li key={task}>{task}</li>)}</ol></article></div>
      <div className="proposal-actions"><button onClick={() => onOpen("schedule")}><Icon name="calendar" /><strong>일정 후보</strong><small>{plan.events.length}건 · 시간 조율</small><Icon name="arrow" size={15} /></button><button onClick={() => onOpen("organize")}><Icon name="folder" /><strong>폴더 구조</strong><small>이름과 분류 검토</small><Icon name="arrow" size={15} /></button><button onClick={() => onOpen("writing")}><Icon name="file" /><strong>문서 작성</strong><small>요약 · 안내문 · 보고서</small><Icon name="arrow" size={15} /></button></div>
      <div className="needs-confirmation"><Icon name="check" size={18} /><div><strong>먼저 확인할 내용</strong>{plan.questions.map(question => <p key={question}>{question}</p>)}</div></div>
    </section>}
    {!plan && <div className="starting-note"><div><strong>예시 업무</strong><p>회의·행사·장학 예시를 선택해 입력 문서와 결과를 확인할 수 있습니다.</p></div></div>}
    <dialog ref={dialog} className="detail-dialog" aria-labelledby="attach-title"><div className="dialog-top"><span className="badge neutral">합성 문서 첨부</span><form method="dialog"><button className="icon-button" aria-label="첨부 선택 닫기"><Icon name="close" /></button></form></div><h2 id="attach-title">참고할 문서를 골라주세요</h2><p className="muted">문서함의 합성 원문과 화면에서 작성한 초안을 연결합니다.</p><div className="attach-list">{files.filter(file => file.content).map(file => <label key={file.id}><input type="checkbox" checked={attached.includes(file.id)} onChange={() => toggleFile(file.id)} /><Icon name="file" /><div><strong>{file.name}</strong><small>{file.folder}</small></div></label>)}</div><button className="button primary" onClick={() => dialog.current?.close()}>선택 완료 · {selectedFiles.length}개</button><p className="demo-caption">실제 파일 업로드는 인증·저장소 연결 후 제공할 예정입니다.</p></dialog>
  </>;
}
