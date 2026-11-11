"use client";

import { useEffect, useRef, useState } from "react";
import {
  acceptedExtensions, categories, statuses, formatBytes, loadDocuments, saveDocuments,
  prepareUpload, MAX_TOTAL_BYTES, answerDocumentQuestion,
  type Category, type ReviewStatus, type DocumentRecord,
} from "@/lib/scholarship-documents";
import { Glyph, FileMark, Modal, StatusBadge, type GlyphName } from "./ui";
import { DocumentDetail } from "./document-detail";
import { DocumentChat, type ChatMessage } from "./chat";
import styles from "./workspace.module.css";

type Page = "documents" | "review" | "trash";
type UploadResult = { name: string; success: boolean; message: string };
const navigation: { id: Page; label: string; icon: GlyphName }[] = [
  { id: "documents", label: "문서 관리", icon: "folder" },
  { id: "review", label: "검토 필요", icon: "check" },
  { id: "trash", label: "휴지통", icon: "trash" },
];

export function ScholarshipWorkspace({ embedded = false, onDocumentsChange }: { embedded?: boolean; onDocumentsChange?: (documents: DocumentRecord[]) => void }) {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState<Page>("documents");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [status, setStatus] = useState<ReviewStatus | "all">("all");
  const [sort, setSort] = useState("newest");
  const [view, setView] = useState<"list" | "grid">("list");
  const [selected, setSelected] = useState<string[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [mobileChat, setMobileChat] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadResults, setUploadResults] = useState<UploadResult[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trashConfirm, setTrashConfirm] = useState(false);
  const [toast, setToast] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [attachmentId, setAttachmentId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadLock = useRef(false);
  const mutationLock = useRef(false);

  useEffect(() => {
    let active = true;
    loadDocuments().then(result => { if (active) { setDocuments(result); setReady(true); } }).catch(() => {
      if (active) setError("브라우저 저장소를 열지 못했어요. 저장 공간과 사이트 데이터 허용 설정을 확인하고 다시 시도해 주세요.");
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 6000);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  useEffect(() => { if (ready) onDocumentsChange?.(documents); }, [documents, ready, onDocumentsChange]);

  const activeDocuments = documents.filter(document => !document.deletedAt);
  const reviewCount = activeDocuments.filter(document => document.status !== "검토 완료").length;
  const usedBytes = documents.reduce((total, document) => total + document.bytes, 0);
  const detail = documents.find(document => document.id === detailId && !document.deletedAt);
  const visible = documents.filter(document => {
    const inPage = page === "trash" ? Boolean(document.deletedAt) : !document.deletedAt && (page !== "review" || document.status !== "검토 완료");
    const inSearch = `${document.name} ${document.applicant} ${document.text}`.toLowerCase().includes(query.trim().toLowerCase());
    return inPage && inSearch && (category === "all" || document.category === category) && (status === "all" || document.status === status);
  }).sort((a, b) => sort === "name" ? a.name.localeCompare(b.name, "ko") : sort === "oldest" ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt));
  const visibleSelected = selected.filter(id => visible.some(document => document.id === id));

  function navigate(next: Page) { setPage(next); setCategory("all"); setStatus("all"); setQuery(""); setSelected([]); setMobileMenu(false); }
  function filterStatus(next: ReviewStatus | "all") { setStatus(next); setSelected([]); }
  function openUpload() { setUploadResults([]); setUploadOpen(true); }
  function selectCategory(next: Category | "all") { setCategory(next); setSelected([]); }
  function openDetail(id: string) {
    if (!activeDocuments.some(document => document.id === id)) { setToast("휴지통에 있는 문서예요. 먼저 복원해 주세요."); return; }
    setMobileChat(false); setDetailId(id);
  }

  async function upload(files: File[]) {
    if (uploadLock.current || !ready || busy || !files.length) return;
    uploadLock.current = true; setUploading(true); setUploadOpen(true); setUploadResults([]);
    const results: UploadResult[] = [];
    const added: DocumentRecord[] = [];
    let total = usedBytes;
    const hashes = new Set(documents.map(document => document.hash));
    try {
      for (const [index, file] of files.entries()) {
        setUploadProgress(`${index + 1} / ${files.length} · ${file.name}`);
        try {
          if (total + file.size > MAX_TOTAL_BYTES) throw new Error("로컬 보관 한도 100 MB를 넘었어요.");
          const document = await prepareUpload(file);
          if (hashes.has(document.hash)) throw new Error("같은 내용의 문서가 이미 있어요. 휴지통도 확인해 주세요.");
          await saveDocuments([document]);
          hashes.add(document.hash); total += document.bytes; added.push(document);
          results.push({ name: file.name, success: true, message: `${document.category} · ${document.applicant || "접수번호 확인 필요"}` });
        } catch (cause) {
          results.push({ name: file.name, success: false, message: cause instanceof Error ? cause.message : "저장하지 못했어요. 저장 공간을 확인해 주세요." });
        }
        setUploadResults([...results]);
      }
      setDocuments(current => [...current, ...added]);
      if (added.length) { navigate("documents"); setToast(`${added.length}개 문서를 저장하고 분류했어요.`); }
    } finally { uploadLock.current = false; setUploading(false); setUploadProgress(""); if (inputRef.current) inputRef.current.value = ""; }
  }

  async function updateRecords(records: DocumentRecord[], success: string) {
    if (mutationLock.current || uploadLock.current) return false;
    mutationLock.current = true; setBusy(true);
    try {
      await saveDocuments(records);
      const updates = new Map(records.map(document => [document.id, document]));
      setDocuments(current => current.map(document => updates.get(document.id) ?? document));
      setToast(success); return true;
    } catch { setToast("저장하지 못했어요. 변경은 반영되지 않았으니 다시 시도해 주세요."); return false; }
    finally { mutationLock.current = false; setBusy(false); }
  }

  async function changeTrash(deleted: boolean) {
    const at = new Date().toISOString();
    const records = documents.filter(document => visibleSelected.includes(document.id)).map(document => ({
      ...document, deletedAt: deleted ? at : null, updatedAt: at,
      history: [...document.history, { at, message: deleted ? "휴지통으로 이동" : "문서함으로 복원" }],
    }));
    if (await updateRecords(records, `${records.length}개 문서를 ${deleted ? "휴지통으로 옮겼어요. 언제든 복원할 수 있어요." : "복원했어요."}`)) { setSelected([]); setTrashConfirm(false); }
  }

  function sendQuestion(question: string) {
    const reply = answerDocumentQuestion(question, documents, attachmentId);
    setMessages(current => [...current, { id: crypto.randomUUID(), role: "user", text: question, sources: [] }, { id: crypto.randomUUID(), role: "assistant", ...reply }]);
  }

  const chat = <DocumentChat messages={messages} documents={documents} attachmentId={attachmentId} onAttachment={setAttachmentId} onSend={sendQuestion} onSource={openDetail} onClear={() => setMessages([])} />;
  const nav = <>
    <div className={styles.brand}><span>b<span>.</span></span><strong>BUDDY</strong></div>
    <div className={styles.team}><span className={styles.teamIcon}><Glyph name="folder" size={20} /></span><div><strong>장학지원팀</strong><small>장학 서류 워크스페이스</small></div></div>
    <p className={styles.navLabel}>워크스페이스</p>
    <nav aria-label="주 메뉴">{navigation.map(item => <button key={item.id} className={styles.navItem} aria-current={page === item.id ? "page" : undefined} onClick={() => navigate(item.id)}><Glyph name={item.icon} size={20} /><span>{item.label}</span><small>{item.id === "documents" ? activeDocuments.length : item.id === "review" ? reviewCount : documents.length - activeDocuments.length}</small></button>)}</nav>
    <div className={styles.navDivider} /><p className={styles.navLabel}>서류별 모아보기</p>
    <nav aria-label="서류 유형">{categories.map((item, index) => <button key={item} className={styles.categoryNav} data-active={category === item && page !== "trash"} onClick={() => { navigate("documents"); setCategory(item); }}><span data-color={index} />{item}<small>{activeDocuments.filter(document => document.category === item).length}</small></button>)}</nav>
    <div className={styles.sidebarBottom}><div className={styles.storage}><Glyph name="shield" size={17} /><strong>이 브라우저에 보관 중</strong><p>파일이 외부로 전송되지 않아요.</p><progress max={MAX_TOTAL_BYTES} value={usedBytes} aria-label="로컬 보관 용량" /><small>{formatBytes(usedBytes)} / 100 MB</small></div><div className={styles.profile}><span>장</span><div><strong>장학 담당자</strong><small>합성자료 · 로컬 미리보기</small></div></div></div>
  </>;

  return <div className={`${styles.app} ${embedded ? styles.embedded : ""}`}>
    <a className={styles.skipLink} href="#scholarship-main">본문으로 이동</a>
    <aside className={styles.sidebar}>{nav}</aside>
    <div className={styles.body}>
      <header className={styles.topbar}><button className={`${styles.iconButton} ${styles.mobileOnly}`} aria-label="메뉴 열기" onClick={() => setMobileMenu(true)}><Glyph name="menu" /></button><div className={styles.breadcrumb}>장학지원팀<Glyph name="chevron" size={13} /><strong>{navigation.find(item => item.id === page)?.label}</strong></div><label className={styles.search}><Glyph name="search" size={19} /><input type="search" aria-label="문서 검색" placeholder="문서명, 접수번호 또는 내용 검색" value={query} onChange={event => { setQuery(event.target.value); setSelected([]); }} /><kbd>검색</kbd></label><span className={styles.localBadge}><span />로컬 보관</span><button className={`${styles.iconButton} ${styles.chatToggle}`} aria-label="AI 채팅 열기" onClick={() => setMobileChat(true)}><Glyph name="spark" /></button></header>
      <div className={styles.columns}>
        <main id="scholarship-main" className={styles.main}>
          {embedded && <nav className={styles.embeddedNav} aria-label="문서함 보기">{navigation.map(item => <button key={item.id} aria-current={page === item.id ? "page" : undefined} onClick={() => navigate(item.id)}><Glyph name={item.icon} size={16} />{item.label}<span>{item.id === "documents" ? activeDocuments.length : item.id === "review" ? reviewCount : documents.length - activeDocuments.length}</span></button>)}</nav>}
          <header className={styles.pageHeading}><div><p className={styles.eyebrow}>SCHOLARSHIP WORKSPACE</p><h1>{page === "trash" ? "휴지통" : page === "review" ? "검토가 필요한 서류예요" : "장학 서류, 한곳에서 간편하게"}</h1><p>{page === "trash" ? "삭제한 문서를 확인하고 다시 문서함으로 가져오세요." : page === "review" ? "대기 중인 서류와 보완할 내용을 차근차근 확인하세요." : "서류를 올리면 분류부터 검토까지, BUDDY와 함께 정리해요."}</p></div><button className={styles.primary} onClick={openUpload} disabled={!ready || busy || uploading}><Glyph name="plus" size={19} />문서 올리기</button></header>
          {error && <div className={styles.error} role="alert"><Glyph name="warning" /><p>{error}</p><button className={styles.secondary} onClick={() => window.location.reload()}>다시 시도</button></div>}
          {page !== "trash" && <>
            <section className={styles.metrics} aria-label="문서 현황">{[
              { label: "전체 문서", value: activeDocuments.length, key: "all", icon: "file", tone: "blue" },
              { label: "검토 대기", value: activeDocuments.filter(document => document.status === "검토 대기").length, key: "검토 대기", icon: "clock", tone: "amber" },
              { label: "보완 필요", value: activeDocuments.filter(document => document.status === "보완 필요").length, key: "보완 필요", icon: "warning", tone: "red" },
              { label: "검토 완료", value: activeDocuments.filter(document => document.status === "검토 완료").length, key: "검토 완료", icon: "check", tone: "green" },
            ].map(metric => <button key={metric.key} className={styles.metric} onClick={() => { setPage("documents"); filterStatus(metric.key as ReviewStatus | "all"); }}><span className={styles.metricLabel}>{metric.label}<span data-tone={metric.tone}><Glyph name={metric.icon as GlyphName} size={17} /></span></span><strong>{ready ? metric.value : "—"}<small>개</small></strong><span className={styles.metricLink}>{metric.key === "all" ? "등록한 서류를 한눈에" : metric.key === "검토 대기" ? "확인을 기다리고 있어요" : metric.key === "보완 필요" ? "한 번 더 살펴봐 주세요" : "확인한 서류예요"}<Glyph name="chevron" size={12} /></span></button>)}</section>
            <div className={`${styles.uploadBanner} ${dragging ? styles.dragging : ""}`} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); void upload(Array.from(event.dataTransfer.files)); }}>
              <div className={styles.folderArt} aria-hidden="true"><span className={styles.artPaper}><i /><i /><i /></span><span className={styles.artFolder} /><span className={styles.artCheck}><Glyph name="check" size={16} /></span></div>
              <div><span className={styles.bannerLabel}><Glyph name="spark" size={13} />자동 분류로 더 가볍게</span><h2>서류는 올리고, 정리는 맡기세요</h2><p>파일을 끌어 놓으면 서류 유형별로 나눠드려요.</p></div><button className={styles.bannerAction} onClick={openUpload} disabled={!ready || busy || uploading}>파일 선택<Glyph name="arrow" size={17} /></button>
            </div>
            <section className={styles.folders} aria-label="서류 폴더">{categories.slice(0, 4).map((item, index) => <button key={item} data-color={index} aria-pressed={category === item} onClick={() => selectCategory(category === item ? "all" : item)}><span className={styles.folderIcon}><Glyph name="folder" size={25} /></span><span><strong>{item}</strong><small>{activeDocuments.filter(document => document.category === item).length}개 문서</small></span><Glyph name="chevron" size={13} /></button>)}</section>
          </>}
          <section className={styles.documents} aria-label="내 문서함">
            <div className={styles.sectionTitle}><h2>{page === "trash" ? "삭제한 문서" : "내 문서함"}<span>{visible.length}</span></h2><div className={styles.viewToggle}><button aria-label="목록 보기" aria-pressed={view === "list"} onClick={() => setView("list")}><Glyph name="list" size={18} /></button><button aria-label="카드 보기" aria-pressed={view === "grid"} onClick={() => setView("grid")}><Glyph name="grid" size={17} /></button></div></div>
            <div className={styles.toolbar}><div className={styles.tabs} aria-label="검토 상태 필터">{(["all", ...statuses] as const).filter(item => !(page === "review" && item === "검토 완료")).map(item => <button key={item} aria-pressed={status === item} onClick={() => filterStatus(item)}>{item === "all" ? "전체" : item}</button>)}</div><div className={styles.filters}><select aria-label="서류 유형 필터" value={category} onChange={event => selectCategory(event.target.value as Category | "all")}><option value="all">모든 유형</option>{categories.map(item => <option key={item}>{item}</option>)}</select><select aria-label="문서 정렬" value={sort} onChange={event => setSort(event.target.value)}><option value="newest">최근 등록순</option><option value="oldest">오래된 순</option><option value="name">이름순</option></select></div></div>
            {visibleSelected.length > 0 && <div className={styles.selectionBar}><strong>{visibleSelected.length}개 선택</strong><button onClick={() => setSelected([])}>선택 해제</button><button disabled={busy || uploading} onClick={() => page === "trash" ? void changeTrash(false) : setTrashConfirm(true)}><Glyph name={page === "trash" ? "restore" : "trash"} size={17} />{page === "trash" ? "복원하기" : "휴지통으로 이동"}</button></div>}
            {!ready && !error ? <div className={styles.loading} role="status"><div /><div /><div />문서를 불러오고 있어요…</div> : visible.length === 0 ? <div className={styles.empty}><span><Glyph name={query ? "search" : "folder"} size={32} /></span><h3>{query || category !== "all" || status !== "all" ? "조건에 맞는 문서가 없어요" : page === "trash" ? "휴지통이 비어 있어요" : "아직 등록된 서류가 없어요"}</h3><p>{query || category !== "all" || status !== "all" ? "검색어나 필터를 바꿔 다시 찾아보세요." : "문서를 올리면 이곳에서 확인할 수 있어요."}</p>{query || category !== "all" || status !== "all" ? <button className={styles.secondary} onClick={() => { setQuery(""); setCategory("all"); setStatus("all"); }}>필터 초기화</button> : page !== "trash" && <button className={styles.primary} disabled={!ready} onClick={openUpload}>첫 문서 올리기</button>}</div> : <div className={view === "grid" ? styles.cardGrid : styles.table}>
              <div className={styles.tableHeader}><label className={styles.checkbox}><input type="checkbox" aria-label="검색 결과 전체 선택" checked={visible.length > 0 && visibleSelected.length === visible.length} onChange={event => setSelected(event.target.checked ? visible.map(document => document.id) : [])} /></label><span>문서명</span><span>서류 유형</span><span>검토 상태</span><span>등록일</span><span /></div>
              {visible.map(document => <div key={document.id} className={styles.documentRow} data-selected={visibleSelected.includes(document.id)}>
                <label className={styles.checkbox}><input type="checkbox" aria-label={`${document.name} 선택`} checked={visibleSelected.includes(document.id)} onChange={event => setSelected(current => event.target.checked ? [...current, document.id] : current.filter(id => id !== document.id))} /></label>
                <button className={styles.documentName} disabled={page === "trash"} onClick={() => openDetail(document.id)}><FileMark extension={document.extension} /><span><strong>{document.name}</strong><small>{document.applicant || "접수번호 미지정"}<i />{formatBytes(document.bytes)}{document.demo && <em>샘플</em>}</small></span></button>
                <span className={styles.documentCategory}>{document.category}</span><StatusBadge status={document.status} /><time className={styles.documentDate} dateTime={document.createdAt}>{new Date(document.createdAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit" })}</time>
                <button className={styles.rowAction} aria-label={`${document.name} ${page === "trash" ? "복원 선택" : "상세 보기"}`} onClick={() => page === "trash" ? setSelected([document.id]) : openDetail(document.id)}><Glyph name={page === "trash" ? "restore" : "chevron"} size={16} /></button>
              </div>)}
            </div>}
            <div className={styles.tableFooter}><span>{visible.length}개의 문서{query && ` · “${query}” 검색 결과`}</span><span><Glyph name="shield" size={13} />브라우저 내 저장</span></div>
          </section>
          <footer className={styles.footnote}>합성자료로 시작하는 로컬 미리보기예요. 사이트 데이터를 지우면 보관한 문서도 삭제돼요.</footer>
        </main>
        <aside className={styles.aiSidebar} aria-label="BUDDY AI 문서 도우미">{chat}</aside>
      </div>
    </div>
    <input ref={inputRef} className={styles.hiddenInput} aria-label="문서 파일 선택" type="file" multiple accept={acceptedExtensions.map(extension => `.${extension}`).join(",")} onChange={event => void upload(Array.from(event.target.files ?? []))} />
    {mobileMenu && <Modal title="워크스페이스 메뉴" onClose={() => setMobileMenu(false)}><div className={styles.mobileNav}>{nav}</div></Modal>}
    {mobileChat && <Modal title="AI 채팅" onClose={() => setMobileChat(false)}><div className={styles.mobileChat}>{chat}</div></Modal>}
    {uploadOpen && <Modal title="문서 올리기" onClose={() => { if (!uploading) setUploadOpen(false); }}><div className={styles.uploadModal}>
      <p>장학 서류를 올리면 유형별로 자동 분류해요.</p><p className={styles.hint}>합성자료를 사용해 주세요. 이 브라우저에만 저장돼요.</p>
      <button className={`${styles.dropzone} ${dragging ? styles.dragging : ""}`} disabled={uploading || !ready} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); void upload(Array.from(event.dataTransfer.files)); }} onClick={() => inputRef.current?.click()}><span><Glyph name="upload" size={30} /></span><strong>{uploading ? "문서를 저장하고 있어요" : "파일을 끌어 놓거나 선택해 주세요"}</strong><small>PDF, 이미지, TXT, CSV, Word, Excel, HWP · 파일당 20 MB</small></button>
      <div className={styles.uploadHelp}><Glyph name="spark" size={18} /><p>TXT·CSV는 파일명과 본문으로, 다른 형식은 파일명으로 분류해요. 분류와 접수번호는 나중에 수정할 수 있어요.</p></div>
      {uploading && <p className={styles.uploadProgress} role="status">{uploadProgress}</p>}
      {!!uploadResults.length && <ul className={styles.uploadResults} aria-live="polite">{uploadResults.map((result, index) => <li key={index} data-success={result.success}><Glyph name={result.success ? "check" : "warning"} size={18} /><div><strong>{result.name}</strong><p>{result.message}</p></div></li>)}</ul>}
      <div className={styles.modalActions}><button className={styles.secondary} disabled={uploading} onClick={() => setUploadOpen(false)}>닫기</button><button className={styles.primary} disabled={uploading || !ready} onClick={() => inputRef.current?.click()}><Glyph name="plus" size={17} />{uploadResults.length ? "다른 파일 추가" : "파일 선택"}</button></div>
    </div></Modal>}
    {detail && <Modal title="문서 상세" wide onClose={() => { if (!busy) setDetailId(null); }}><DocumentDetail key={detail.id} document={detail} documents={documents} busy={busy} onSave={async changes => {
      const at = new Date().toISOString();
      return updateRecords([{ ...detail, ...changes, reason: changes.category !== detail.category ? `담당자가 ${changes.category} 유형으로 직접 지정했어요.` : detail.reason, updatedAt: at,
        history: [...detail.history, { at, message: `검토 저장 · ${changes.category} · ${changes.status}${changes.applicant ? ` · ${changes.applicant}` : ""}${changes.note ? ` · 메모: ${changes.note}` : ""}` }],
      }], "검토 내용을 저장했어요.");
    }} onChat={() => { setAttachmentId(detail.id); setDetailId(null); if (window.matchMedia("(max-width: 1279px)").matches) setMobileChat(true); else window.setTimeout(() => window.document.querySelector<HTMLTextAreaElement>(`aside textarea[aria-label="AI에게 질문"]`)?.focus(), 0); }} /></Modal>}
    {trashConfirm && <Modal title="문서를 휴지통으로 옮길까요?" onClose={() => { if (!busy) setTrashConfirm(false); }}><div className={styles.confirmBody}><span className={styles.confirmIcon}><Glyph name="trash" size={27} /></span><p>선택한 {visibleSelected.length}개 문서가 문서함에서 사라져요.<br />휴지통에서 언제든 복원할 수 있어요.</p><div className={styles.modalActions}><button className={styles.secondary} disabled={busy} onClick={() => setTrashConfirm(false)}>취소</button><button className={styles.danger} disabled={busy} onClick={() => void changeTrash(true)}>{busy ? "이동 중…" : "휴지통으로 이동"}</button></div></div></Modal>}
    {toast && <div className={styles.toast} role="status"><Glyph name="check" size={18} /><span>{toast}</span><button aria-label="알림 닫기" onClick={() => setToast("")}><Glyph name="close" size={16} /></button></div>}
  </div>;
}
