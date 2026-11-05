"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  acceptedExtensions, categories, formatBytes,
  type Category, type DocumentRecord,
} from "@/lib/scholarship-documents";
import {
  PAYMENT_METHOD_LABELS, ROLES, RULE_VERSION, STAGE_LABELS,
  getExceptions, getMissingDocuments, getNextActions, getPaymentChecklist,
  type ActionType, type ResultStatus, type Role, type Stage, type WorkflowAction, type WorkflowCase,
} from "@/lib/scholarship-workflow";
import { Glyph } from "./ui";
import styles from "./workflow-case-detail.module.css";

export interface WorkflowCaseDetailProps {
  record: WorkflowCase;
  role: Role;
  documents: DocumentRecord[];
  busy: boolean;
  onAction: (action: WorkflowAction) => Promise<{ ok: boolean; error?: string }>;
  onUpload: (file: File, category: Category) => Promise<{ ok: boolean; error?: string }>;
  onOpenDocument: (id: string) => void;
}

const money = (value: number | null) => value === null ? "승인 전" : `${value.toLocaleString("ko-KR")}원`;
const date = (value: string) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "기록 시점 확인 필요" : new Intl.DateTimeFormat("ko-KR", {
    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Seoul",
  }).format(parsed);
};
const publicSteps = ["추천 접수", "서류·담당자 검토", "선발 승인", "지급 연계", "결과 확인"];
const stagePosition: Record<Stage, number> = {
  received: 0, supplement: 1, reviewing: 1, approval_requested: 2, approved: 2,
  payment_requested: 3, result_received: 4, closed: 4, rejected: 2, held: 1, cancelled: 0, recovery: 4,
};
const roleGuidance: Record<Role, string> = {
  scholarship: "문서 원문과 확인 근거를 대조한 뒤 다음 담당자에게 인계해 주세요.",
  student: "추천된 장학금의 진행 상황을 확인하고 요청받은 수상 증빙을 제출해 주세요.",
  department: "학과 추천 자료와 지급요청서를 연결하고 접수 진행 상황을 확인해 주세요.",
  approver: "담당자의 검토 근거를 확인하고 승인 또는 반려 사유를 남겨 주세요.",
  payment: "승인 금액·재원·지급 방식을 대조한 뒤 모의 요청과 결과를 기록해 주세요.",
  auditor: "검토 근거와 단계별 변경 이력을 확인하는 조회용 화면입니다.",
};

export function WorkflowCaseDetail({ record, role, documents, busy, onAction, onUpload, onOpenDocument }: WorkflowCaseDetailProps) {
  const student = role === "student";
  const payment = role === "payment";
  const missing = getMissingDocuments(record);
  const linked = documents.filter((document) => !document.deletedAt && document.applicant === record.id);
  const visibleCategories = record.requiredDocs.filter((category) => !student || category === "수상 증빙");
  const uploadCategories = visibleCategories.filter((category): category is Category =>
    missing.includes(category) && categories.some((known) => known === category));
  const canUpload = ["student", "department", "scholarship"].includes(role)
    && ["received", "supplement", "reviewing"].includes(record.stage) && uploadCategories.length > 0;
  const actions = getNextActions(record, role).filter((action) => action.type !== "submit_documents");
  const [selectedType, setSelectedType] = useState<ActionType | "">(actions.find((action) => action.enabled)?.type ?? actions[0]?.type ?? "");
  const selectedAction = actions.find((action) => action.type === selectedType) ?? actions.find((action) => action.enabled) ?? actions[0];
  const [reason, setReason] = useState("");
  const [resultStatus, setResultStatus] = useState<ResultStatus>("success");
  const [category, setCategory] = useState<Category>(uploadCategories[0] ?? "수상 증빙");
  const selectedCategory = uploadCategories.includes(category) ? category : uploadCategories[0];
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState<"action" | "upload" | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const [uploadFeedback, setUploadFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const locked = busy || pending !== null;
  const exceptions = student ? [] : getExceptions(record);
  const progress = stagePosition[record.stage === "held" && record.heldFrom ? record.heldFrom : record.stage];
  const roleLabel = ROLES.find((item) => item.id === role)?.label ?? role;

  async function handleAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAction || locked) return;
    if (!reason.trim()) { setActionFeedback({ error: true, text: "담당자 확인 근거 또는 처리 사유를 적어 주세요." }); return; }
    if (!selectedAction.enabled) { setActionFeedback({ error: true, text: selectedAction.disabledReason ?? "먼저 필요한 항목을 확인해 주세요." }); return; }
    setPending("action");
    setActionFeedback(null);
    try {
      const result = await onAction({ type: selectedAction.type, reason: reason.trim(), ...(selectedAction.type === "receive_result" ? { resultStatus } : {}) });
      setActionFeedback({ error: !result.ok, text: result.ok ? "모의 처리 이력에 기록했어요." : result.error ?? "처리를 기록하지 못했어요. 다시 확인해 주세요." });
      if (result.ok) { setReason(""); setSelectedType(""); }
    } catch (error) {
      setActionFeedback({ error: true, text: error instanceof Error ? error.message : "처리를 기록하지 못했어요. 다시 시도해 주세요." });
    } finally { setPending(null); }
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    if (!file || !selectedCategory) { setUploadFeedback({ error: true, text: "연결할 파일과 서류 종류를 선택해 주세요." }); return; }
    setPending("upload");
    setUploadFeedback(null);
    try {
      const result = await onUpload(file, selectedCategory);
      setUploadFeedback({ error: !result.ok, text: result.ok ? "원문을 보관하고 이 건에 증빙을 연결했어요." : result.error ?? "파일을 연결하지 못했어요. 다시 확인해 주세요." });
      if (result.ok) { setFile(null); if (input.current) input.current.value = ""; }
    } catch (error) {
      setUploadFeedback({ error: true, text: error instanceof Error ? error.message : "파일을 연결하지 못했어요. 다시 시도해 주세요." });
    } finally { setPending(null); }
  }

  return <div className={styles.detail}>
    <div className={styles.context}><Glyph name="shield" size={16} /><span>모의 처리 · 실제 승인/지급 없음</span><span>인터뷰 전 업무 가설</span></div>
    <header className={styles.caseHeader}>
      <div><p className={styles.eyebrow}>{record.id} <span>합성자료</span></p><h2>{record.studentAlias}<span className={styles.stageBadge} data-stage={record.stage}>{STAGE_LABELS[record.stage]}</span></h2><p className={styles.caseSubtitle}>{record.department} · {record.scholarshipName}</p></div>
      <div className={styles.amount}><span>{student ? "추천 금액" : "모의 추천 금액"}</span><strong>{money(record.amount)}</strong></div>
    </header>

    <div className={styles.progressPanel}>
      <div className={styles.sectionHeading}><h3>예상 업무 흐름</h3><span>현재 · {STAGE_LABELS[record.stage]}</span></div>
      <ol className={styles.progress} aria-label="예상 업무 흐름">
        {publicSteps.map((label, index) => <li key={label} data-current={index === progress} data-past={index < progress} aria-current={index === progress ? "step" : undefined}>
          <span className={styles.stepDot}>{index < progress ? <Glyph name="check" size={13} /> : index + 1}</span><span>{label}</span>
        </li>)}
      </ol>
      {record.stage === "supplement" && student && <p className={styles.publicHint}>수상 증빙을 제출하면 담당자가 다시 확인해요.</p>}
    </div>

    <div className={styles.columns}>
      <div className={styles.main}>
        {payment && <section className={styles.paymentCard} aria-label="모의 지급 명세">
          <p className={styles.eyebrow}>모의 지급 인계 명세</p>
          <h3>{record.requestId ?? "지급 요청 전"}</h3>
          <div className={styles.amountCompare}><div><span>승인 금액</span><strong>{money(record.approvedAmount)}</strong></div><Glyph name="arrow" size={18} /><div data-mismatch={record.approvedAmount !== record.paymentAmount}><span>지급 명세</span><strong>{money(record.paymentAmount)}</strong></div></div>
          <dl className={styles.facts}><div><dt>재원</dt><dd>{record.fund}</dd></div><div><dt>지급 방식</dt><dd>{PAYMENT_METHOD_LABELS[record.paymentMethod]}</dd></div><div><dt>모의 결과</dt><dd>{record.externalResult ? { success: "성공", failed: "실패", held: "보류" }[record.externalResult.status] : "수신 전"}</dd></div></dl>
          <ul className={styles.paymentChecks}>{getPaymentChecklist(record).map((check) => <li key={check.id} data-checked={check.checked}><span><Glyph name={check.checked ? "check" : "clock"} size={15} /></span>{check.label}</li>)}</ul>
          <p className={styles.muted}>요청번호를 재사용해 모의 중복 처리를 막아요. 실제 집행은 연결되어 있지 않아요.</p>
        </section>}

        <section className={styles.section} aria-label={student ? "내 수상 증빙" : "필수서류와 원문"}>
          <div className={styles.sectionHeading}><h3>{student ? "내 수상 증빙" : "필수서류와 원문"}</h3><span>{visibleCategories.filter((name) => record.submittedDocs.includes(name)).length}/{visibleCategories.length} 접수</span></div>
          <p className={styles.sectionDescription}>{student ? "제출한 원문을 다시 열어 확인할 수 있어요." : "필수서류는 제안 기준이에요. 접수 여부와 내용 검토는 구분해 주세요."}</p>
          <div className={styles.documents}>{visibleCategories.map((name) => {
            const originals = linked.filter((document) => document.category === name);
            const received = record.submittedDocs.includes(name);
            return <div className={styles.documentItem} key={name} data-missing={!received}>
              <div className={styles.documentTitle}><span className={styles.documentIcon}><Glyph name={received ? "file" : "upload"} size={19} /></span><strong>{name}</strong><span className={styles.documentState} data-received={received}>{received ? "접수" : "보완 필요"}</span></div>
              {originals.length ? originals.map((document) => <button className={styles.originalButton} type="button" key={document.id} onClick={() => onOpenDocument(document.id)}><span><strong>{document.name}</strong><small>{document.demo ? "합성 예시 원문" : "연결된 원문"} · {formatBytes(document.bytes)}</small></span><Glyph name="chevron" size={16} /></button>) : <p className={styles.documentEmpty}>{received ? "연결된 원문이 없어요. 파일 보관 상태를 확인해 주세요." : student ? "요청받은 수상 증빙을 오른쪽에서 제출해 주세요." : "서류가 아직 연결되지 않았어요."}</p>}
            </div>;
          })}</div>
        </section>

        {!student && <section className={styles.section} aria-label="담당자 검토 근거">
          <div className={styles.sectionHeading}><h3>담당자 검토 근거</h3><span className={styles.ruleBadge}>{RULE_VERSION}</span></div>
          <div className={styles.sourceRow}><Glyph name="clock" size={15} /><span>모의 자료 기준 시점</span><strong>{record.checks.sourceTimestamp ? date(record.checks.sourceTimestamp) : "추가 확인 필요"}</strong></div>
          <div className={styles.exceptions}>{exceptions.length ? exceptions.map((exception) => <article className={styles.exception} key={exception.code}><Glyph name="warning" size={17} /><div><strong>{exception.label}</strong><p>{exception.detail}</p></div></article>) : <article className={styles.clearCheck}><Glyph name="check" size={18} /><div><strong>현재 표시된 확인 항목을 검토했어요</strong><p>모든 자격의 충족이나 최종 선발을 자동으로 확정하지 않아요.</p></div></article>}</div>
          <p className={styles.muted}>로컬 제안 규칙과 합성 조회값을 대조한 결과예요. 학교 규정·학사 API·실제 AI는 연결되지 않았어요.</p>
          {!payment && <dl className={styles.facts}><div><dt>모의 승인 금액</dt><dd>{money(record.approvedAmount)}</dd></div><div><dt>예상 지급 방식</dt><dd>{PAYMENT_METHOD_LABELS[record.paymentMethod]}</dd></div></dl>}
        </section>}

        {!student && <section className={styles.section} aria-label="업무 변경 이력">
          <div className={styles.sectionHeading}><h3>업무 변경 이력</h3><span>{record.history.length}개 기록</span></div>
          <ol className={styles.history}>{[...record.history].reverse().map((entry) => <li key={entry.id}>
            <span className={styles.historyDot} /><div><div className={styles.historyHeading}><strong>{entry.label}</strong><time dateTime={entry.at}>{date(entry.at)}</time></div><p>{entry.reason}</p><small>{ROLES.find((item) => item.id === entry.role)?.label} · {STAGE_LABELS[entry.from]}{entry.from !== entry.to ? ` → ${STAGE_LABELS[entry.to]}` : ""}</small></div>
          </li>)}</ol>
        </section>}

        {student && <section className={styles.studentNotice}><span><Glyph name="shield" size={21} /></span><div><h3>내 추천 진행 상황을 확인해요</h3><p>현재 상태는 <strong>{STAGE_LABELS[record.stage]}</strong>예요. 담당자 검토와 선발 승인 후 지급 결과를 확인할 수 있어요.</p>{record.externalResult && <p>모의 지급 결과: <strong>{{ success: "성공", failed: "실패", held: "보류" }[record.externalResult.status]}</strong></p>}<small>합성 학생의 화면 미리보기이며 실제 선발·지급 결과가 아니에요.</small></div></section>}
      </div>

      <aside className={styles.aside} aria-label={`${roleLabel} 작업`}>
        <section className={styles.actionCard}>
          <span className={styles.roleChip}><Glyph name={student ? "file" : "shield"} size={14} />{roleLabel} 미리보기</span>
          <h3>{student ? "필요한 증빙을 제출해요" : role === "auditor" ? "검토 기록을 확인해요" : "다음 업무를 이어가세요"}</h3><p className={styles.guidance}>{roleGuidance[role]}</p>
          {actions.length > 0 && !student ? <form onSubmit={handleAction} className={styles.form}>
            <label htmlFor={`action-${record.id}`}>처리할 업무</label>
            <select id={`action-${record.id}`} value={selectedAction?.type ?? ""} onChange={(event) => { setSelectedType(event.target.value as ActionType); setActionFeedback(null); }} disabled={locked}>{actions.map((action) => <option key={action.type} value={action.type}>{action.label}{action.enabled ? "" : " · 선행 확인 필요"}</option>)}</select>
            {selectedAction?.disabledReason && <p className={styles.blocker}><Glyph name="warning" size={16} />{selectedAction.disabledReason}</p>}
            {selectedAction?.type === "receive_result" && <><label htmlFor={`result-${record.id}`}>모의 결과 상태</label><select id={`result-${record.id}`} value={resultStatus} onChange={(event) => setResultStatus(event.target.value as ResultStatus)} disabled={locked}><option value="success">성공 (합성 결과)</option><option value="failed">실패 (합성 결과)</option><option value="held">보류 (합성 결과)</option></select></>}
            <label htmlFor={`reason-${record.id}`}>확인 근거·처리 사유 <span>필수</span></label>
            <textarea id={`reason-${record.id}`} rows={4} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="어떤 자료와 내용을 확인했는지 기록해 주세요." required disabled={locked} />
            <div className={styles.characterCount}>{reason.length.toLocaleString("ko-KR")}/2,000</div>
            <button type="submit" className={styles.primary} disabled={locked || !selectedAction?.enabled || !reason.trim()}><Glyph name="check" size={17} />{pending === "action" ? "기록하는 중…" : selectedAction?.label ?? "처리 기록"}</button>
            <p className={styles.actionNotice}>선택한 작업은 이 브라우저의 합성 업무 기록에만 반영돼요.</p>
          </form> : !student && <p className={styles.readOnly}><Glyph name="shield" size={17} />이 역할과 현재 단계에서 처리할 업무가 없어요.</p>}
          {actionFeedback && <p className={styles.feedback} data-error={actionFeedback.error} role={actionFeedback.error ? "alert" : "status"}>{actionFeedback.text}</p>}

          {canUpload && <form onSubmit={handleUpload} className={`${styles.form} ${styles.uploadForm}`}>
            <div className={styles.uploadHeading}><Glyph name="upload" size={17} /><h4>원문 파일 연결</h4></div>
            <label htmlFor={`category-${record.id}`}>서류 종류</label><select id={`category-${record.id}`} value={selectedCategory} onChange={(event) => setCategory(event.target.value as Category)} disabled={locked}>{uploadCategories.map((name) => <option key={name} value={name}>{name}</option>)}</select>
            <label htmlFor={`file-${record.id}`}>업로드할 파일</label><input ref={input} id={`file-${record.id}`} className={styles.fileInput} type="file" accept={acceptedExtensions.map((extension) => `.${extension}`).join(",")} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setUploadFeedback(null); }} disabled={locked} required />
            <p className={styles.fileHelp}>{file ? `${file.name} · ${formatBytes(file.size)}` : "PDF·문서·이미지 파일 1개, 최대 20 MB"}</p>
            <button type="submit" className={styles.uploadButton} disabled={locked || !file}><Glyph name="attach" size={17} />{pending === "upload" ? "연결하는 중…" : "증빙 연결·보완"}</button>
            <p className={styles.actionNotice}>합성자료만 올려 주세요. 원문은 이 브라우저에 보관되고 해당 검토 건에 연결돼요.</p>
          </form>}
          {student && !canUpload && <div className={styles.receivedNotice}><Glyph name="check" size={20} /><strong>{missing.includes("수상 증빙") ? "현재는 담당자 검토 단계예요" : "수상 증빙이 접수되었어요"}</strong><p>{missing.includes("수상 증빙") ? "추가 제출이 필요한 경우 보완 단계에서 연결할 수 있어요." : "원문 접수 후 담당자가 내용을 확인해요."}</p></div>}
          {uploadFeedback && <p className={styles.feedback} data-error={uploadFeedback.error} role={uploadFeedback.error ? "alert" : "status"}>{uploadFeedback.text}</p>}
        </section>
        <p className={styles.scopeNote}><Glyph name="shield" size={14} />역할 전환은 화면 시연이에요. 실제 로그인과 서버 권한 검사는 아직 연결되지 않았어요.</p>
      </aside>
    </div>
  </div>;
}
