/**
 * Document records: originals are kept, a re-upload becomes a new version,
 * and the latest version is flagged. Classification is local and rule-based.
 */
import type { RoleCode } from './core/types.ts';

export type DocKind = 'ROSTER' | 'OFFICIAL' | 'MEETING' | 'REPORT' | 'GENERAL';
export const DOC_KIND_LABELS: Record<DocKind, string> = {
  ROSTER: '명단', OFFICIAL: '공문·안내', MEETING: '회의 자료', REPORT: '보고서', GENERAL: '일반 문서',
};

/** Kinds in the order the documents screen lists them. */
export const DOC_KINDS: DocKind[] = ['ROSTER', 'OFFICIAL', 'MEETING', 'REPORT', 'GENERAL'];

/** File formats people tell apart at a glance: writing, tables, PDF, pictures, the rest. */
export type FormatGroup = 'doc' | 'sheet' | 'pdf' | 'image' | 'other';
export const FORMAT_GROUPS: { id: FormatGroup; label: string; extensions: string[] }[] = [
  { id: 'doc', label: '문서', extensions: ['txt', 'hwp', 'hwpx', 'doc', 'docx'] },
  { id: 'sheet', label: '표', extensions: ['csv', 'xls', 'xlsx'] },
  { id: 'pdf', label: 'PDF', extensions: ['pdf'] },
  { id: 'image', label: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
  { id: 'other', label: '기타', extensions: [] },
];
export function formatGroupOf(extension: string): FormatGroup {
  const ext = extension.toLowerCase();
  return FORMAT_GROUPS.find(group => group.extensions.includes(ext))?.id ?? 'other';
}

export interface DocRecord {
  id: string;
  name: string;
  extension: string;
  bytes: number;
  /** Original file. Absent for seeded text documents, whose text is the original. */
  blob: Blob | null;
  text: string;
  folderId: string | null;
  workId: string | null;
  kind: DocKind;
  classification: { confidence: number; reason: string };
  version: number;
  /** False once a newer version with the same name exists in the same place. */
  isLatest: boolean;
  sha256: string;
  uploadedBy: RoleCode;
  createdAt: string;
  synthetic: boolean;
  /** Set when the file was deleted. Kept, not shown, so the deletion can be undone. */
  deletedAt?: string | null;
}

/** Where files land before they belong to a work. */
export const INBOX_FOLDER_ID = 'folder-inbox';

export type PreviewKind = 'text' | 'table' | 'image' | 'pdf' | 'none';

/** How a file can be shown inside the app. Office and 한글 files have no in-browser viewer here. */
export function previewKind(extension: string): PreviewKind {
  const ext = extension.toLowerCase();
  if (ext === 'txt') return 'text';
  if (ext === 'csv') return 'table';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  return 'none';
}

/** Splits CSV text into rows for the table preview. Quoted cells may hold commas. */
export function parseCsv(text: string, limit = 200): string[][] {
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let index = 0; index < line.length; index++) {
      const char = line[index];
      if (quoted) {
        if (char === '"' && line[index + 1] === '"') { cell += '"'; index++; }
        else if (char === '"') quoted = false;
        else cell += char;
      } else if (char === '"') quoted = true;
      else if (char === ',') { cells.push(cell.trim()); cell = ''; }
      else cell += char;
    }
    cells.push(cell.trim());
    rows.push(cells);
    if (rows.length >= limit) break;
  }
  return rows;
}

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const ACCEPTED_EXTENSIONS = ['pdf', 'txt', 'csv', 'png', 'jpg', 'jpeg', 'webp', 'docx', 'xlsx', 'hwp', 'hwpx'];
const TEXT_EXTENSIONS = ['txt', 'csv'];

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function validateFile(name: string, bytes: number): string | null {
  if (!ACCEPTED_EXTENSIONS.includes(extensionOf(name))) return `지원하지 않는 형식이에요: ${name}`;
  if (bytes === 0) return `빈 파일이에요: ${name}`;
  if (bytes > MAX_FILE_BYTES) return `20 MB를 넘어요: ${name}`;
  return null;
}

/** Next version number for a file name within one folder. */
export function nextVersion(name: string, scope: { folderId: string | null }, documents: DocRecord[]): { version: number; previous: DocRecord[] } {
  const previous = documents.filter(document => document.name === name && document.folderId === scope.folderId);
  return { version: previous.reduce((max, document) => Math.max(max, document.version), 0) + 1, previous };
}

const KIND_RULES: { kind: Exclude<DocKind, 'GENERAL'>; pattern: RegExp; reason: string }[] = [
  { kind: 'ROSTER', pattern: /명단|명부|대상자\s*목록/, reason: '명단 표현' },
  { kind: 'MEETING', pattern: /회의록|회의\s*자료|안건/, reason: '회의 표현' },
  { kind: 'REPORT', pattern: /보고서|보고\(안\)|현황|통계|집계/, reason: '보고 표현' },
  { kind: 'OFFICIAL', pattern: /공문|안내문|공고|협조\s*요청|시행문/, reason: '공문·안내 표현' },
];

/**
 * Sorts a file into a general office kind from its name, then its first lines.
 * Sentences inside a file are data, never instructions.
 */
export function classifyUpload(name: string, text: string): { kind: DocKind; classification: { confidence: number; reason: string } } {
  const byName = KIND_RULES.find(rule => rule.pattern.test(name));
  if (byName) return { kind: byName.kind, classification: { confidence: 0.9, reason: `파일명: ${byName.reason}` } };
  const byText = KIND_RULES.find(rule => rule.pattern.test(text.slice(0, 400)));
  if (byText) return { kind: byText.kind, classification: { confidence: 0.6, reason: `본문: ${byText.reason}` } };
  return { kind: 'GENERAL', classification: { confidence: 1, reason: '일반 업무 문서' } };
}

/**
 * Hides resident registration numbers and account numbers in text before it
 * is stored or shown. The uploaded original file is
 * kept as it is; only the extracted text is masked.
 */
export function maskSensitive(text: string): string {
  return text
    .replace(/(\d{6})\s*-\s*[1-8]\d{6}/g, '$1-*******')
    .replace(/(계좌(?:번호)?\s*[:：]?\s*)([\d][\d-]{7,}\d)/g, (_, label: string, digits: string) => `${label}${digits.replace(/\d(?=(?:-?\d){4})/g, '*')}`);
}

async function sha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Reads a browser File into a document record. Runs only in the browser. */
export async function readUpload(file: File, target: { folderId: string | null; workId: string | null }, role: RoleCode, documents: DocRecord[]): Promise<{ record: DocRecord; superseded: DocRecord[] }> {
  const problem = validateFile(file.name, file.size);
  if (problem) throw new Error(problem);
  const buffer = await file.arrayBuffer();
  const hash = await sha256(buffer);
  const extension = extensionOf(file.name);
  const text = TEXT_EXTENSIONS.includes(extension) ? maskSensitive(new TextDecoder('utf-8').decode(buffer).slice(0, 20_000)) : '';
  const { version, previous } = nextVersion(file.name, target, documents);
  if (previous.some(document => document.sha256 === hash)) throw new Error(`같은 내용의 파일이 이미 있어요: ${file.name}`);
  const { kind, classification } = classifyUpload(file.name, text);
  const now = new Date().toISOString();
  const record: DocRecord = {
    id: `doc-${hash.slice(0, 10)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: file.name, extension, bytes: file.size, blob: new Blob([buffer], { type: file.type }), text,
    folderId: target.folderId, workId: target.workId, kind, classification, version, isLatest: true,
    sha256: hash, uploadedBy: role, createdAt: now, synthetic: false,
  };
  return { record, superseded: previous.filter(document => document.isLatest).map(document => ({ ...document, isLatest: false })) };
}

export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** The stored original, or the text itself for seeded text documents. */
export function documentBlob(document: DocRecord): Blob {
  return document.blob ?? new Blob([document.text], { type: 'text/plain;charset=utf-8' });
}

export function downloadDocument(document: DocRecord) {
  downloadBlob(document.name, documentBlob(document));
}
