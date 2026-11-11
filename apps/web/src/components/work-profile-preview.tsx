"use client";

import { useState, type FormEvent } from "react";
import type { DocumentType, PreviewRequest, PreviewResponse } from "@buddy/contracts";

const documents: Record<DocumentType, string> = {
  application: "장학금 신청서", enrollment: "재학 증명서", transcript: "성적 증명서",
};
const fieldStyle = "preview-field";

export function WorkProfilePreview() {
  const [role, setRole] = useState<PreviewRequest["role"]>("intake");
  const [mode, setMode] = useState<PreviewRequest["ai_mode"]>("metadata_only");
  const [selected, setSelected] = useState<DocumentType[]>(["application"]);
  const [result, setResult] = useState<PreviewResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState("연결 확인 전");
  const [checking, setChecking] = useState(false);

  async function checkConnection() {
    setChecking(true);
    setConnection("확인 중…");
    try {
      const response = await fetch("/api/backend/health", { cache: "no-store", signal: AbortSignal.timeout(15000) });
      const data = await response.json();
      setConnection(response.ok && data.status === "ok" ? "웹 ↔ API 연결 정상" : data.error ?? "연결 실패");
    } catch { setConnection("연결 실패 · 웹과 API 서버 상태를 확인해주세요."); }
    finally { setChecking(false); }
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/backend/work-profile-preview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, documents: selected, ai_mode: mode } satisfies PreviewRequest),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "미리보기 요청에 실패했습니다.");
      setResult(data); setConnection("웹 ↔ API 연결 정상");
    } catch (failure) {
      setError(failure instanceof Error && failure.name !== "TimeoutError" ? failure.message : "응답을 받지 못했습니다. API 상태를 확인하고 다시 시도해주세요.");
    } finally { setBusy(false); }
  }

  return (
    <section className="work-profile-preview">
      <div className="preview-container">
        <header className="preview-header">
          <p className="preview-kicker">BUDDY / SYNTHETIC WORKSPACE</p>
          <h1 className="preview-title">업무 설정 미리보기</h1>
          <p className="preview-description">가상 대학의 업무를 선택하고 고정 템플릿 초안을 확인하세요. 초안은 저장되거나 활성화되지 않습니다.</p>
          <div className="preview-connection">
            <button type="button" onClick={checkConnection} disabled={checking} className="button">{checking ? "확인 중…" : "API 연결 확인"}</button>
            <span role="status" className="muted">{connection}</span>
          </div>
        </header>
        <div className="preview-grid">
          <form onSubmit={preview} className="preview-form">
            <h2 className="preview-section-title">1. 합성 업무 선택</h2>
            <label className="preview-label">담당 업무
              <select disabled={busy} className={fieldStyle} value={role} onChange={(event) => { setRole(event.target.value as PreviewRequest["role"]); setResult(null); setError(""); }}>
                <option value="intake">장학금 신청 접수</option><option value="review">장학금 검토 준비</option>
              </select>
            </label>
            <label className="preview-label">미리보기 권한 범위
              <select disabled={busy} className={fieldStyle} value={mode} onChange={(event) => { setMode(event.target.value as PreviewRequest["ai_mode"]); setResult(null); setError(""); }}>
                <option value="metadata_only">서류 종류만 정리</option><option value="read_organize">합성자료 읽기·초안 정리</option>
              </select>
            </label>
            <fieldset className="preview-documents">
              <legend className="preview-legend">제출된 가상 서류</legend>
              {(Object.keys(documents) as DocumentType[]).map((document) => (
                <label key={document} className="preview-checkbox">
                  <input disabled={busy} type="checkbox" checked={selected.includes(document)} onChange={(event) => { setSelected(event.target.checked ? [...selected, document] : selected.filter((item) => item !== document)); setResult(null); setError(""); }} className="preview-check" />{documents[document]}
                </label>
              ))}
            </fieldset>
            <button disabled={busy || selected.length === 0} className="button primary preview-submit">{busy ? "API에 요청 중…" : "업무 설정 초안 만들기"}</button>
            {selected.length === 0 && <p className="muted">서류를 하나 이상 선택해주세요.</p>}
            {error && <p role="alert" className="preview-error">{error}</p>}
          </form>
          <section aria-live="polite" aria-busy={busy} className="preview-result">
            <h2 className="preview-section-title">2. API 응답 확인</h2>
            {!result ? <p className="preview-empty">업무 설정 초안을 요청하면 가상 기관, 누락 서류, 권한 범위와 다음 단계가 여기에 표시됩니다.</p> : (
              <div className="preview-result-content">
                <p className="preview-source">{result.organization_name} · 합성자료 초안</p>
                <div><h3 className="preview-subtitle">누락 서류</h3><p>{result.missing_documents.length ? result.missing_documents.map((item) => documents[item]).join(", ") : "필수 가상 서류가 모두 선택되었습니다."}</p></div>
                <div><h3 className="preview-subtitle">다음 단계 제안</h3><ol className="preview-steps">{result.suggested_steps.map((step) => <li key={step}>{step}</li>)}</ol></div>
                <div><h3 className="preview-subtitle">허용 범위</h3><p>{result.allowed_actions.join(" · ")}</p></div>
                <div><h3 className="preview-subtitle">허용하지 않는 작업</h3><p>{result.blocked_actions.join(" · ")}</p></div>
                <p className="preview-notice">{result.notice}</p>
              </div>
            )}
          </section>
        </div>
        <p className="preview-footnote">개발용 고정 템플릿입니다. 실제 AI 모델·Supabase 저장·로그인·기관별 규정 검사는 후속 개발 범위입니다.</p>
      </div>
    </section>
  );
}
