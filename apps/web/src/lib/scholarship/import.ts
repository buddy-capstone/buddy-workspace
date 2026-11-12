/**
 * Nomination list import: parse a CSV, show every row's status first, and
 * create cases only for rows a person confirms. Importing the same list twice
 * creates nothing new. Synthetic student numbers (DEMO-…) only.
 */
import { extractDocument } from './extract.ts';
import { DOC_TYPE_LABELS, type PayoutChannel, type Program, type ScholarshipCase } from './model.ts';
import { RULE_VERSION } from './rules.ts';

export type ImportStatus = 'new' | 'duplicate' | 'error';
export interface ImportRow { line: number; raw: string; studentNo: string; alias: string; department: string; amount: number | null; status: ImportStatus; message: string }
export interface ImportPreview { rows: ImportRow[]; counts: Record<ImportStatus, number>; error: string | null }

const HEADERS: Record<string, 'studentNo' | 'alias' | 'department' | 'amount'> = {
  학번: 'studentNo', 가상학번: 'studentNo', student_no: 'studentNo',
  이름: 'alias', 성명: 'alias', 대상자: 'alias', name: 'alias',
  학과: 'department', 추천학과: 'department', department: 'department',
  금액: 'amount', 추천액: 'amount', amount: 'amount',
};
export const IMPORT_TEMPLATE = '학번,이름,학과,금액\nDEMO-2026-0101,예시 학생 가,컴퓨터공학과,500000\nDEMO-2026-0102,예시 학생 나,컴퓨터공학과,500000\n';
const MAX_ROWS = 500;

function splitLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') { if (quoted && line[index + 1] === '"') { cell += '"'; index++; } else quoted = !quoted; }
    else if (char === ',' && !quoted) { cells.push(cell.trim()); cell = ''; }
    else cell += char;
  }
  cells.push(cell.trim());
  return cells;
}

/** `scopeDepartment` limits the list to one recommending department when the officer registers it for that department. */
export function previewNominations(csv: string, existing: Pick<ScholarshipCase, 'studentNo' | 'programId'>[], program: Program, scopeDepartment: string | null = null): ImportPreview {
  const counts: Record<ImportStatus, number> = { new: 0, duplicate: 0, error: 0 };
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).map((raw, index) => ({ raw, line: index + 1 })).filter(item => item.raw.trim());
  if (!lines.length) return { rows: [], counts, error: '내용이 비어 있어요.' };
  const columns = splitLine(lines[0].raw).map(name => HEADERS[name.replace(/\s/g, '').toLowerCase()] ?? HEADERS[name.replace(/\s/g, '')]);
  for (const required of ['studentNo', 'alias', 'amount'] as const) if (!columns.includes(required)) return { rows: [], counts, error: '첫 줄에 학번, 이름, 금액 열이 있어야 해요.' };
  if (lines.length - 1 > MAX_ROWS) return { rows: [], counts, error: `한 번에 ${MAX_ROWS}행까지 반입할 수 있어요.` };

  const known = new Set(existing.filter(record => record.programId === program.id).map(record => record.studentNo));
  const seen = new Set<string>();
  const rows = lines.slice(1).map(({ raw, line }): ImportRow => {
    const cells = splitLine(raw);
    const value = (key: 'studentNo' | 'alias' | 'department' | 'amount') => cells[columns.indexOf(key)] ?? '';
    const studentNo = value('studentNo').toUpperCase();
    const alias = value('alias').slice(0, 30);
    const department = value('department') || scopeDepartment || '';
    const amountText = value('amount').replace(/[,원\s]/g, '');
    const amount = /^\d+$/.test(amountText) ? Number(amountText) : null;
    let status: ImportStatus = 'new';
    let message = '';
    if (!/^DEMO-[A-Z0-9-]{4,16}$/.test(studentNo)) { status = 'error'; message = 'DEMO-로 시작하는 가상 학번만 가능'; }
    else if (!alias) { status = 'error'; message = '이름 없음'; }
    else if (!department) { status = 'error'; message = '학과 없음'; }
    else if (scopeDepartment && department !== scopeDepartment) { status = 'error'; message = `${scopeDepartment} 소속만 추천 가능`; }
    else if (amount === null || !Number.isSafeInteger(amount) || amount <= 0) { status = 'error'; message = '금액 오류'; }
    else if (known.has(studentNo)) { status = 'duplicate'; message = '이미 접수된 학번'; }
    else if (seen.has(studentNo)) { status = 'duplicate'; message = '파일 안에서 중복'; }
    if (status !== 'error') seen.add(studentNo);
    counts[status]++;
    return { line, raw, studentNo, alias, department, amount, status, message };
  });
  return { rows, counts, error: null };
}

/** Builds SUBMITTED cases for the `new` rows, each linked to the imported list as its nomination evidence. */
export function buildImportedCases(preview: ImportPreview, program: Program, lastNumber: number, document: { id: string; version: number }, at: string, channel: PayoutChannel = 'TUITION_WAIVER'): ScholarshipCase[] {
  return preview.rows.filter(row => row.status === 'new').map((row, index): ScholarshipCase => {
    const number = String(lastNumber + index + 1).padStart(3, '0');
    const id = `APP-2026-${number}`;
    const text = `[합성자료] ${DOC_TYPE_LABELS.NOMINATION_LIST}\n학번: ${row.studentNo}\n대상자: ${row.alias}\n추천액: ${row.amount!.toLocaleString('ko-KR')}원\n`;
    return {
      id, programId: program.id, studentId: `S-${number}`, studentAlias: row.alias, studentNo: row.studentNo, department: row.department,
      state: 'SUBMITTED', amount: row.amount!, payoutChannel: channel, departmentApproved: true,
      snapshot: { enrollment: null, tuitionRequired: null, priorTuitionAid: null, duplicateSuspect: false, capturedAt: at, source: 'MOCK' },
      evidence: { NOMINATION_LIST: { documentId: document.id, version: document.version, verifiedBy: null } },
      fields: extractDocument(`${DOC_TYPE_LABELS.NOMINATION_LIST}.txt`, text).fields,
      evaluation: null, issues: [], correctionNote: null, award: null, holds: [], statement: null,
      history: [{ id: `${id}-h1`, at, role: 'SCHOLARSHIP_OFFICER', action: 'import', label: '명단 반입', from: 'SUBMITTED', to: 'SUBMITTED', reason: `반입 ${row.line}행`, ruleVersion: RULE_VERSION }],
      rowVersion: 1,
    };
  });
}

/** Short review summary draft for the approver. States facts only; never a verdict. */
export function reviewSummary(record: ScholarshipCase, program: Program): string[] {
  const verified = program.requiredDocs.filter(type => record.evidence[type]?.verifiedBy).length;
  const lines = [`서류 ${verified}/${program.requiredDocs.length}건 담당자 확인`];
  if (record.evaluation) {
    for (const item of record.evaluation.trace) lines.push(`${item.label}: ${item.detail}`);
    lines.push(`규칙 ${record.evaluation.ruleVersion}`);
  } else lines.push('규칙 판정 전');
  const resolved = record.issues.filter(issue => issue.resolvedBy);
  const open = record.issues.filter(issue => !issue.resolvedBy);
  if (resolved.length) lines.push(`해결한 이슈 ${resolved.length}건: ${resolved.map(issue => issue.label).join(', ')}`);
  if (open.length) lines.push(`미해결 이슈 ${open.length}건: ${open.map(issue => issue.label).join(', ')}`);
  return lines;
}

/** Correction request draft from what is missing. A person edits and records it; nothing is sent. */
export function correctionDraft(record: ScholarshipCase, program: Program, dueDate: string): string {
  const missing = program.requiredDocs.filter(type => !record.evidence[type]).map(type => DOC_TYPE_LABELS[type]);
  return missing.length ? `${missing.join(', ')} 누락. ${dueDate}까지 제출 요청.` : `서류 내용 확인 필요. ${dueDate}까지 보완 요청.`;
}
