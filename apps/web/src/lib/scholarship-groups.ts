import type { WorkflowCase } from './scholarship-workflow';
import type { DocumentRecord } from './scholarship-documents';

export type Progress = 'before' | 'active' | 'done';
export function progressOf(record: WorkflowCase): Progress {
  return record.stage === 'received' ? 'before' : ['closed', 'cancelled'].includes(record.stage) ? 'done' : 'active';
}
export function scholarshipKey(record: WorkflowCase) { return JSON.stringify([record.scholarshipId ?? record.scholarshipName, record.scholarshipRound ?? '']); }
export type ScholarshipGroup = { id: string; name: string; round: string; createdAt: string; records: WorkflowCase[]; counts: Record<Progress, number>; totalAmount: number; progress: Progress };
/** Calendar date (Asia/Seoul) as YYYY-MM-DD; empty string when the timestamp is invalid. */
export function seoulDate(at: string) {
  const time = Date.parse(at);
  return Number.isFinite(time) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(time) : '';
}
export function groupScholarships(records: WorkflowCase[]): ScholarshipGroup[] {
  const groups = new Map<string, ScholarshipGroup>();
  for (const record of records) {
    const id = scholarshipKey(record);
    let group = groups.get(id);
    const createdAt = record.history[0]?.at ?? '';
    if (!group) { group = { id, name: record.scholarshipName, round: record.scholarshipRound ?? '', createdAt, records: [], counts: { before: 0, active: 0, done: 0 }, totalAmount: 0, progress: 'before' }; groups.set(id, group); }
    if (createdAt && (!group.createdAt || Date.parse(createdAt) < Date.parse(group.createdAt))) group.createdAt = createdAt;
    group.records.push(record); group.counts[progressOf(record)]++; group.totalAmount += record.amount;
  }
  for (const group of groups.values()) group.progress = group.counts.done === group.records.length ? 'done' : group.counts.before === group.records.length ? 'before' : 'active';
  return [...groups.values()];
}
/** Index evidence once instead of scanning every document for every student. */
export function projectEvidenceBatch(records: WorkflowCase[], documents: DocumentRecord[]): WorkflowCase[] {
  const index = new Map<string, Set<string>>();
  for (const document of documents) if (!document.deletedAt && document.applicant) {
    let categories = index.get(document.applicant);
    if (!categories) { categories = new Set(); index.set(document.applicant, categories); }
    categories.add(document.category);
  }
  return records.map(record => ({ ...record, submittedDocs: record.requiredDocs.filter(name => index.get(record.id)?.has(name)) }));
}
export type StudentQuery = { text: string; stage: string; department: string; sort: 'id' | 'name' | 'amount' };
const collator = new Intl.Collator('ko', { numeric: true });
export function selectStudents(records: WorkflowCase[], query: StudentQuery): WorkflowCase[] {
  const search = query.text.trim().toLocaleLowerCase('ko-KR');
  return records.filter(record => (!query.stage || record.stage === query.stage) && (!query.department || record.department === query.department)
    && (!search || `${record.id} ${record.studentAlias} ${record.studentKey} ${record.department} ${record.scholarshipName}`.toLocaleLowerCase('ko-KR').includes(search)))
    .sort((a, b) => (query.sort === 'amount' ? b.amount - a.amount : collator.compare(query.sort === 'name' ? a.studentAlias : a.id, query.sort === 'name' ? b.studentAlias : b.id)) || collator.compare(a.id, b.id));
}
export function studentPage(records: WorkflowCase[], requestedPage: number, requestedSize: number) {
  const size = [25, 50, 100].includes(requestedSize) ? requestedSize : 50;
  const pages = Math.max(1, Math.ceil(records.length / size));
  const page = Math.min(pages - 1, Math.max(0, Math.floor(requestedPage) || 0));
  return { rows: records.slice(page * size, (page + 1) * size), page, pages, size, start: records.length ? page * size + 1 : 0, end: Math.min((page + 1) * size, records.length) };
}
