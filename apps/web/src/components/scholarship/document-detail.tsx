"use client";

import { useEffect, useState } from "react";
import { categories, statuses, expectedCategoriesFor, missingFor, formatBytes, type DocumentRecord, type Category, type ReviewStatus } from "@/lib/scholarship-documents";
import { FileMark, Glyph, StatusBadge } from "./ui";
import styles from "./workspace.module.css";

export function downloadDocument(document: DocumentRecord) {
  const url = URL.createObjectURL(document.blob);
  const anchor = window.document.createElement("a");
  anchor.href = url; anchor.download = document.name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function DocumentPreview({ document }: { document: DocumentRecord }) {
  const [url, setUrl] = useState("");
  const mime = ({ pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" } as Record<string, string>)[document.extension];
  useEffect(() => {
    if (!mime) return;
    const objectUrl = URL.createObjectURL(new Blob([document.blob], { type: mime }));
    // Blob URLs are created after hydration and revoked when the document closes.
    setUrl(objectUrl); // eslint-disable-line react-hooks/set-state-in-effect
    return () => URL.revokeObjectURL(objectUrl);
  }, [document.blob, mime]);
  if (document.text) return <div className={styles.paper}><div className={styles.paperKicker}>원문 · {document.extension.toUpperCase()}</div><pre>{document.text}</pre>{document.bytes > 200_000 && <p className={styles.hint}>미리보기는 앞부분 200 KB예요. 원본은 전체 내려받을 수 있어요.</p>}</div>;
  if (url && document.extension === "pdf") return <iframe className={styles.pdfPreview} src={url} title={`${document.name} 원문`} sandbox="allow-same-origin allow-scripts" />;
  // Native img supports local Blob URLs; next/image optimization cannot fetch them.
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img className={styles.imagePreview} src={url} alt={`${document.name} 원문 미리보기`} />;
  return <div className={styles.previewEmpty}><FileMark extension={document.extension} /><h3>원본 파일로 확인해 주세요</h3><p>이 형식은 본문 미리보기를 지원하지 않아요.<br />파일은 원래 형식 그대로 보관되어 있어요.</p><button className={styles.secondary} onClick={() => downloadDocument(document)}><Glyph name="download" size={17} />원본 내려받기</button></div>;
}

export function DocumentDetail({ document, documents, busy, onSave, onChat }: {
  document: DocumentRecord; documents: DocumentRecord[]; busy: boolean;
  onSave: (changes: Pick<DocumentRecord, "category" | "applicant" | "status" | "note">) => Promise<boolean>;
  onChat: () => void;
}) {
  const [category, setCategory] = useState<Category>(document.category);
  const [applicant, setApplicant] = useState(document.applicant);
  const [status, setStatus] = useState<ReviewStatus>(document.status);
  const [note, setNote] = useState(document.note);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [tab, setTab] = useState<"original" | "history">("original");
  const expectedCategories = expectedCategoriesFor(document.applicant);
  const missing = missingFor(document.applicant, documents);
  const dirty = category !== document.category || applicant.trim() !== document.applicant || status !== document.status || note.trim() !== document.note;
  return <div className={styles.detail}>
    <div className={styles.detailTitle}><FileMark extension={document.extension} /><div><h3>{document.name}</h3><p>{formatBytes(document.bytes)} · {document.demo ? "합성 예시" : "업로드한 문서"} · <StatusBadge status={document.status} /></p></div><button className={styles.iconButton} aria-label="원본 내려받기" onClick={() => downloadDocument(document)}><Glyph name="download" /></button></div>
    <div className={styles.detailGrid}>
      <section className={styles.previewSection} aria-label="문서 원문">
        <div className={styles.tabs}><button aria-pressed={tab === "original"} onClick={() => setTab("original")}>원문 미리보기</button><button aria-pressed={tab === "history"} onClick={() => setTab("history")}>변경 이력 <span>{document.history.length}</span></button></div>
        {tab === "original" ? <DocumentPreview document={document} /> : <ol className={styles.history}>{document.history.toReversed().map((entry, index) => <li key={`${entry.at}-${index}`}><Glyph name="clock" size={17} /><div><strong>{entry.message}</strong><time>{new Date(entry.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</time></div></li>)}</ol>}
      </section>
      <form className={styles.reviewForm} onChange={() => { setSaved(false); setSaveError(""); }} onSubmit={async event => {
        event.preventDefault();
        if (status === "보완 필요" && !note.trim()) { setSaveError("보완이 필요한 이유를 메모에 입력해 주세요."); return; }
        const success = await onSave({ category, applicant: applicant.trim(), status, note: note.trim() });
        setSaved(success); setSaveError(success ? "" : "저장하지 못했어요. 내용을 유지했으니 다시 시도해 주세요.");
      }}>
        <div className={styles.sectionTitle}><h3>서류 확인</h3><span className={styles.smallLabel}>담당자 검토</span></div>
        <details className={styles.evidence}><summary>분류 근거</summary><p>{document.reason}</p>{!document.text && <p>본문 분석 없이 파일명으로 분류했습니다.</p>}</details>
        <label className={styles.field}>서류 유형<select aria-label="서류 유형" value={category} onChange={event => setCategory(event.target.value as Category)}>{categories.map(value => <option key={value}>{value}</option>)}</select></label>
        <label className={styles.field}>접수번호<input aria-label="접수번호" value={applicant} maxLength={40} placeholder="예: 샘플-001" onChange={event => setApplicant(event.target.value)} /><small>같은 접수번호의 서류를 함께 확인해요.</small></label>
        <div className={styles.checklist}><strong>기본 서류 접수 확인</strong><p>{document.applicant || "접수번호를 저장하면 확인할 수 있어요."}</p>{document.applicant && expectedCategories.map(value => <div key={value} data-missing={missing.includes(value)}><Glyph name={missing.includes(value) ? "warning" : "check"} size={16} /><span>{value}</span><small>{missing.includes(value) ? "미접수" : "접수됨"}</small></div>)}<small>인터뷰 전 예시 기준이며 서류 내용의 적격 판정은 아니에요.</small></div>
        <label className={styles.field}>검토 상태<select aria-label="검토 상태" value={status} onChange={event => setStatus(event.target.value as ReviewStatus)}>{statuses.map(value => <option key={value}>{value}</option>)}</select></label>
        <label className={styles.field}>검토 메모 {status === "보완 필요" && <span className={styles.required}>(필수)</span>}<textarea aria-label="검토 메모" rows={3} value={note} maxLength={2000} required={status === "보완 필요"} placeholder="확인한 내용이나 필요한 보완 사항을 남겨 주세요." onChange={event => setNote(event.target.value)} /></label>
        <details className={styles.helpDisclosure}><summary>검토 상태 안내</summary><p>검토 완료는 문서 확인 상태이며 지급 승인이 아닙니다.</p></details>
        <button type="submit" disabled={busy || !dirty} className={styles.primary}>{busy ? "저장 중…" : "검토 내용 저장"}<Glyph name="check" size={17} /></button>
        <div role="status" className={styles.saved}>{saved && "검토 내용을 이 브라우저에 저장했어요."}</div>
        {saveError && <p role="alert" className={styles.required}>{saveError}</p>}
        <button type="button" className={styles.secondary} onClick={onChat} disabled={dirty}><Glyph name="spark" size={17} />이 문서로 AI 채팅{dirty && " · 먼저 저장"}</button>
      </form>
    </div>
  </div>;
}
