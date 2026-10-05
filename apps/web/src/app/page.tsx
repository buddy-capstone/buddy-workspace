"use client";

import { useState, type FormEvent } from "react";
import type { DocumentType, PreviewRequest, PreviewResponse } from "@buddy/contracts";

const documents: Record<DocumentType, string> = {
  application: "장학금 신청서", enrollment: "재학 증명서", transcript: "성적 증명서",
};
const fieldStyle = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-slate-900 focus:outline-2 focus:outline-blue-600";

export default function Home() {
  const [role, setRole] = useState<PreviewRequest["role"]>("intake");
  const [mode, setMode] = useState<PreviewRequest["ai_mode"]>("metadata_only");
  const [selected, setSelected] = useState<DocumentType[]>(["application"]);
  const [result, setResult] = useState<PreviewResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState("연결 확인 전");

  async function checkConnection() {
    setConnection("확인 중…");
    try {
      const response = await fetch("/api/backend/health", { cache: "no-store" });
      const data = await response.json();
      setConnection(response.ok && data.status === "ok" ? "웹 ↔ API 연결 정상" : data.error ?? "연결 실패");
    } catch { setConnection("연결 실패 · 웹 서버 상태를 확인해주세요."); }
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/backend/work-profile-preview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, documents: selected, ai_mode: mode } satisfies PreviewRequest),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "미리보기 요청에 실패했습니다.");
      setResult(data); setConnection("웹 ↔ API 연결 정상");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "다시 시도해주세요.");
    } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12 text-slate-900 sm:px-10">
      <div className="mx-auto max-w-5xl">
        <header className="mb-10">
          <p className="mb-3 text-sm font-bold tracking-widest text-blue-700">BUDDY / SYNTHETIC WORKSPACE</p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">업무 설정 미리보기</h1>
          <p className="mt-4 max-w-2xl leading-7 text-slate-600">가상 대학의 장학금 업무를 선택하고, FastAPI가 만든 설정 초안을 확인하세요. 실제 학생자료를 입력하거나 업로드하는 기능은 없습니다.</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={checkConnection} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-100">API 연결 확인</button>
            <span role="status" className="text-sm text-slate-600">{connection}</span>
          </div>
        </header>
        <div className="grid gap-6 md:grid-cols-2">
          <form onSubmit={preview} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold">1. 합성 업무 선택</h2>
            <label className="block text-sm font-semibold">담당 업무
              <select className={fieldStyle} value={role} onChange={(event) => setRole(event.target.value as PreviewRequest["role"])}>
                <option value="intake">장학금 신청 접수</option><option value="review">장학금 검토 준비</option>
              </select>
            </label>
            <label className="block text-sm font-semibold">미리보기 권한 범위
              <select className={fieldStyle} value={mode} onChange={(event) => setMode(event.target.value as PreviewRequest["ai_mode"])}>
                <option value="metadata_only">서류 종류만 정리</option><option value="read_organize">합성자료 읽기·초안 정리</option>
              </select>
            </label>
            <fieldset className="space-y-3">
              <legend className="mb-3 text-sm font-semibold">제출된 가상 서류</legend>
              {(Object.keys(documents) as DocumentType[]).map((document) => (
                <label key={document} className="flex items-center gap-3 text-sm">
                  <input type="checkbox" checked={selected.includes(document)} onChange={(event) => setSelected(event.target.checked ? [...selected, document] : selected.filter((item) => item !== document))} className="size-4 accent-blue-600" />{documents[document]}
                </label>
              ))}
            </fieldset>
            <button disabled={busy || selected.length === 0} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "API에 요청 중…" : "업무 설정 초안 만들기"}</button>
            {selected.length === 0 && <p className="text-sm text-slate-600">서류를 하나 이상 선택해주세요.</p>}
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          </form>
          <section aria-live="polite" aria-busy={busy} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold">2. API 응답 확인</h2>
            {!result ? <p className="mt-5 leading-7 text-slate-500">업무 설정 초안을 요청하면 가상 기관, 누락 서류, 권한 범위와 다음 단계가 여기에 표시됩니다.</p> : (
              <div className="mt-5 space-y-5 text-sm leading-6">
                <p className="font-semibold text-blue-700">{result.organization_name} · 합성자료 초안</p>
                <div><h3 className="font-bold">누락 서류</h3><p>{result.missing_documents.length ? result.missing_documents.map((item) => documents[item]).join(", ") : "필수 가상 서류가 모두 선택되었습니다."}</p></div>
                <div><h3 className="font-bold">다음 단계 제안</h3><ol className="mt-1 list-inside list-decimal">{result.suggested_steps.map((step) => <li key={step}>{step}</li>)}</ol></div>
                <div><h3 className="font-bold">허용 범위</h3><p>{result.allowed_actions.join(" · ")}</p></div>
                <div><h3 className="font-bold">허용하지 않는 작업</h3><p>{result.blocked_actions.join(" · ")}</p></div>
                <p className="rounded-xl bg-amber-50 p-4 text-amber-900">{result.notice}</p>
              </div>
            )}
          </section>
        </div>
        <p className="mt-8 text-sm leading-6 text-slate-500">개발용 고정 템플릿입니다. 실제 AI 모델·Supabase 저장·로그인·기관별 규정 검사는 후속 개발 범위입니다.</p>
      </div>
    </main>
  );
}
