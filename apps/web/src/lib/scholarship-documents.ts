export const categories = ["추천 명단", "수상 증빙", "지급요청서", "신청서", "재학증명서", "성적증명서", "소득 증빙", "기타"] as const;
export type Category = (typeof categories)[number];
export const statuses = ["검토 대기", "보완 필요", "검토 완료"] as const;
export type ReviewStatus = (typeof statuses)[number];
export const requiredCategories: Category[] = ["신청서", "재학증명서", "성적증명서"];
export function expectedCategoriesFor(applicant: string): Category[] {
  return applicant.startsWith("SCH-") ? ["추천 명단", "수상 증빙", "지급요청서"] : requiredCategories;
}
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
export const acceptedExtensions = ["pdf", "txt", "csv", "png", "jpg", "jpeg", "webp", "docx", "xlsx", "hwp", "hwpx"];
export type DocumentRecord = {
  id: string; name: string; extension: string; bytes: number; blob: Blob;
  text: string; category: Category; reason: string; applicant: string;
  status: ReviewStatus; note: string; createdAt: string; updatedAt: string;
  deletedAt: string | null; hash: string; demo: boolean;
  folderId?: string | null;
  history: { at: string; message: string }[];
};

const rules: { category: Category; pattern: RegExp }[] = [
  { category: "추천 명단", pattern: /추천\s*(명단|서)|대상자\s*명단/i },
  { category: "수상 증빙", pattern: /수상\s*(증빙|확인)|상장|입상\s*(실적|확인)|award/i },
  { category: "지급요청서", pattern: /지급\s*요청서/i },
  { category: "신청서", pattern: /신청서|application/i },
  { category: "재학증명서", pattern: /재학\s*증명|enrollment/i },
  { category: "성적증명서", pattern: /성적\s*(증명|표)|transcript/i },
  { category: "소득 증빙", pattern: /소득|수급자|차상위|income/i },
];

export function classifyDocument(name: string, text: string): { category: Category; reason: string } {
  for (const [label, source] of [["파일명", name], ["본문", text]] as const) {
    const matches = rules.filter(rule => rule.pattern.test(source));
    if (matches.length > 1) return { category: "기타", reason: `${label}에서 여러 서류 유형이 발견됐어요. 직접 분류해 주세요.` };
    if (matches.length === 1) return { category: matches[0].category, reason: `${label}의 “${source.match(matches[0].pattern)?.[0]}” 표현을 기준으로 분류했어요.` };
  }
  return { category: "기타", reason: "분류할 수 있는 표현이 없어요. 서류 유형을 직접 선택해 주세요." };
}

export function applicantFrom(name: string, text: string): string {
  return text.match(/접수번호\s*[:：]\s*([A-Za-z0-9가-힣_-]{1,40})/)?.[1]
    ?? name.match(/((?:샘플|SCH)-\d{3,})(?!\d)/)?.[1] ?? "";
}

export function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function missingFor(applicant: string, documents: DocumentRecord[]) {
  if (!applicant) return expectedCategoriesFor(applicant);
  return expectedCategoriesFor(applicant).filter(category => !documents.some(doc => !doc.deletedAt && doc.applicant === applicant && doc.category === category));
}

export function createDemoDocuments(): DocumentRecord[] {
  const seeds: [string, Category, string, ReviewStatus, string][] = [
    ["샘플-001_장학금 신청서.txt", "신청서", "샘플-001", "검토 대기", "장학금 신청서\n접수번호: 샘플-001\n신청 구분: 학업지원 장학\n첨부 예정 서류: 재학증명서, 성적증명서\n검토 메모: 제출 서류와 접수번호를 대조해 주세요."],
    ["샘플-001_재학증명서.txt", "재학증명서", "샘플-001", "검토 대기", "재학증명서\n접수번호: 샘플-001\n가상대학의 재학증명서 형식을 보여주는 합성 문서입니다.\n실제 재학 사실을 증명하지 않습니다."],
    ["샘플-001_성적증명서.txt", "성적증명서", "샘플-001", "검토 대기", "성적증명서\n접수번호: 샘플-001\n성적 자료 제출 여부를 확인하기 위한 합성 문서입니다.\n실제 성적, 학번 및 개인정보는 포함하지 않습니다."],
    ["샘플-002_장학금 신청서.txt", "신청서", "샘플-002", "보완 필요", "장학금 신청서\n접수번호: 샘플-002\n신청 구분: 학업지원 장학\n제출 상태: 신청서만 접수\n재학증명서와 성적증명서 제출이 필요합니다."],
    ["샘플-003_장학금 신청서.txt", "신청서", "샘플-003", "검토 완료", "장학금 신청서\n접수번호: 샘플-003\n신청 구분: 학업지원 장학\n기본 서류 3종을 접수한 합성 사례입니다.\n이 문서의 검토 완료는 장학금 지급 승인을 의미하지 않습니다."],
    ["샘플-003_재학증명서.txt", "재학증명서", "샘플-003", "검토 완료", "재학증명서\n접수번호: 샘플-003\n재학증명서 접수 및 검토 흐름을 위한 합성 자료입니다."],
    ["샘플-003_성적증명서.txt", "성적증명서", "샘플-003", "검토 완료", "성적증명서\n접수번호: 샘플-003\n성적증명서 접수 및 검토 흐름을 위한 합성 자료입니다."],
    ["장학 서류 제출 안내.txt", "기타", "", "검토 대기", "장학 서류 제출 안내\n이 워크스페이스는 합성자료를 위한 로컬 미리보기입니다.\n기본 확인 서류는 신청서, 재학증명서, 성적증명서입니다.\n기관별 실제 지급 기준은 별도로 확인해야 합니다.\n문서를 업로드한 뒤 분류와 접수번호를 확인하세요."],
  ];
  return seeds.map(([name, category, applicant, status, content], index) => {
    const text = `[합성자료 · 실제 학생정보 없음]\n${content}`;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const at = `2026-11-04T0${8 - index}:00:00+09:00`;
    return { id: `scholarship-demo-${index}`, name, extension: "txt", bytes: blob.size, blob, text, category,
      reason: category === "기타" ? "안내 문서로 미리 지정한 합성 예시예요." : `합성 예시 · 파일명의 ${category} 유형으로 분류했어요.`,
      applicant, status, note: status === "보완 필요" ? "재학증명서와 성적증명서가 필요해요." : "",
      createdAt: at, updatedAt: at, deletedAt: null, hash: `demo-${index}`, demo: true,
      history: [{ at, message: "합성 예시 문서 등록" }] };
  });
}

let database: Promise<IDBDatabase> | undefined;
export function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("buddy-scholarship-local-v1", 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("documents")) db.createObjectStore("documents", { keyPath: "id" });
      if (!db.objectStoreNames.contains("workflow")) db.createObjectStore("workflow", { keyPath: "id" });
      if (!db.objectStoreNames.contains("workflow-meta")) db.createObjectStore("workflow-meta", { keyPath: "id" });
      if (!db.objectStoreNames.contains("folders")) {
        const store = db.createObjectStore("folders", { keyPath: "id" });
        categories.forEach((name, index) => store.put({ id: `category-${index}`, name, parentId: null, deletedAt: null, updatedAt: new Date().toISOString() }));
      }
    };
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); database = undefined; }; resolve(request.result); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("다른 탭을 닫고 다시 시도해 주세요."));
  }).catch(error => { database = undefined; throw error; });
  return database;
}

export async function saveDocuments(documents: DocumentRecord[]) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("documents", "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("문서를 저장하지 못했어요."));
    transaction.onerror = () => reject(transaction.error);
    for (const document of documents) transaction.objectStore("documents").put(document);
  });
}

export type DocumentFolder = { id: string; name: string; parentId: string | null; deletedAt: string | null; updatedAt: string };

export async function loadDocumentFolders(): Promise<DocumentFolder[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('folders', 'readonly');
    const request = transaction.objectStore('folders').getAll();
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

/** Folder and file changes commit together; original Blobs and workflow metadata remain intact. */
export async function saveExplorerChanges(documents: DocumentRecord[], folders: DocumentFolder[]) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['documents', 'folders'], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('변경을 저장하지 못했어요.'));
    tx.onerror = () => reject(tx.error);
    documents.forEach(document => tx.objectStore('documents').put(document));
    folders.forEach(folder => tx.objectStore('folders').put(folder));
  });
}

let initialization: Promise<DocumentRecord[]> | undefined;
export function loadDocuments() {
  // One read/write transaction also prevents duplicate seeding across tabs.
  initialization ??= openDatabase().then(db => new Promise<DocumentRecord[]>((resolve, reject) => {
    const transaction = db.transaction("documents", "readwrite");
    const store = transaction.objectStore("documents");
    const request = store.getAll();
    let result: DocumentRecord[] = [];
    request.onsuccess = () => {
      result = request.result.length ? request.result : createDemoDocuments();
      if (!request.result.length) result.forEach(document => store.put(document));
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  })).finally(() => { initialization = undefined; });
  return initialization;
}

export async function prepareUpload(file: File): Promise<DocumentRecord> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!acceptedExtensions.includes(extension)) throw new Error("지원하지 않는 파일 형식이에요.");
  if (!file.size) throw new Error("비어 있는 파일이에요.");
  if (file.size > MAX_FILE_BYTES) throw new Error("파일당 20 MB까지 올릴 수 있어요.");
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  // Limit text indexing; always retain the complete original Blob for download.
  const text = ["txt", "csv"].includes(extension) ? new TextDecoder().decode(buffer.slice(0, 200_000)) : "";
  const at = new Date().toISOString();
  const classification = classifyDocument(file.name, text);
  return { id: crypto.randomUUID(), name: file.name, extension, bytes: file.size, blob: file, text,
    ...classification, applicant: applicantFrom(file.name, text), status: "검토 대기", note: "",
    createdAt: at, updatedAt: at, deletedAt: null, hash, demo: false,
    history: [{ at, message: `업로드 · ${classification.category} 자동 분류` }] };
}

export type ChatReply = { text: string; sources: { id: string; label: string }[] };
export function answerDocumentQuestion(question: string, documents: DocumentRecord[], attachmentId: string | null): ChatReply {
  const active = documents.filter(document => !document.deletedAt);
  const attached = active.find(document => document.id === attachmentId);
  if (attachmentId && !attached) return { text: "연결한 문서가 휴지통으로 이동했어요. 다른 문서를 연결해 주세요.", sources: [] };
  const scope = attached ? [attached] : active;
  if (!scope.length) return { text: "아직 문서가 없어요. 문서를 올리면 분류 근거와 접수 현황을 확인할 수 있어요.", sources: [] };
  if (/누락|빠진|미제출|부족|보완/.test(question)) {
    const applicants = [...new Set(scope.map(document => document.applicant).filter(Boolean))];
    const lines = applicants.map(applicant => {
      const missing = missingFor(applicant, active);
      return `${applicant}: ${missing.length ? `${missing.join(", ")} 미접수` : "기본 서류 3종 접수됨"}`;
    });
    return { text: `접수번호별 예시 필수서류와 등록 목록을 대조했어요. SCH 업무는 추천 명단·수상 증빙·지급요청서, 기존 샘플은 신청서·재학증명서·성적증명서 기준이에요.\n\n${lines.join("\n") || "접수번호가 연결되지 않았어요. 문서 상세에서 접수번호를 입력해 주세요."}\n\n접수 여부만 확인한 결과예요. 서류 내용의 적격 여부나 지급 승인은 판단하지 않아요.`, sources: scope.filter(document => document.applicant).slice(0, 5).map(document => ({ id: document.id, label: document.name })) };
  }
  if (/분류|유형/.test(question)) return {
    text: attached ? `${attached.category}로 분류되어 있어요.\n\n${attached.reason}\n\n분류가 다르면 문서 상세에서 수정할 수 있어요.`
      : `현재 서류 분류예요.\n\n${categories.map(category => `${category} · ${active.filter(document => document.category === category).length}개`).join("\n")}\n\nTXT·CSV는 파일명과 본문, 나머지 형식은 파일명으로 분류해요.`,
    sources: (attached ? [attached] : []).map(document => ({ id: document.id, label: document.name })),
  };
  if (/현황|검토|몇|목록/.test(question) && !attached) return {
    text: `문서 ${active.length}개의 검토 현황이에요.\n\n${statuses.map(status => `${status} · ${active.filter(document => document.status === status).length}개`).join("\n")}\n\n검토 필요 탭에서 대기·보완 문서를 모아 볼 수 있어요.`, sources: [],
  };
  const words = question.toLowerCase().split(/\s+/).filter(word => word.length >= 2);
  const matches = attached ? [attached] : active.filter(document => words.some(word => `${document.name} ${document.text}`.toLowerCase().includes(word))).slice(0, 3);
  if (!matches.length) return { text: "현재는 AI 모델 미연결 상태라 자유로운 추론은 지원하지 않아요. 문서를 연결해 ‘요약해줘’라고 요청하거나, ‘누락 서류’, ‘분류 현황’, ‘검토 현황’을 물어보세요.", sources: [] };
  return {
    text: matches.map(document => document.text
      ? `${document.name}\n본문 발췌 (내용을 새로 생성하지 않아요)\n${document.text.split(/\r?\n/).slice(0, 7).map((line, index) => `${index + 1}. ${line}`).join("\n")}`
      : `${document.name}\n${document.category} · ${document.status}\n이 형식은 본문을 읽지 않았어요. 원문 미리보기 또는 내려받기로 내용을 확인해 주세요.`).join("\n\n"),
    sources: matches.map(document => ({ id: document.id, label: document.name })),
  };
}
