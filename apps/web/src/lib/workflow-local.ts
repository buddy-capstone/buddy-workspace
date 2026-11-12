import { categories, openDatabase, type Category, type DocumentRecord } from './scholarship-documents';
import { createWorkflowCases, STAGE_LABELS, type WorkflowCase } from './scholarship-workflow';
import { createSampleScholarshipCases } from './scholarship-samples';

export const WORKFLOW_STORAGE_KEY = 'buddy-interview-workflow-v1';
const SAMPLES_MARKER = 'sample-scholarships-v1';

export async function loadLocalWorkflow(): Promise<WorkflowCase[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['workflow', 'workflow-meta'], 'readwrite');
    const store = tx.objectStore('workflow');
    const meta = tx.objectStore('workflow-meta');
    // Requested first: IndexedDB completes requests in order, so this result is ready inside marker.onsuccess.
    const samplesMarker = meta.get(SAMPLES_MARKER);
    const marker = meta.get('initialized');
    let result: WorkflowCase[] = [];
    let failure: Error | null = null;
    // Adds the synthetic sample scholarships once, never overwriting existing records.
    const addSamples = () => {
      if (samplesMarker.result) return;
      const ids = new Set(result.map(record => record.id));
      const samples = createSampleScholarshipCases().filter(record => !ids.has(record.id));
      samples.forEach(record => store.put(record));
      result = [...result, ...samples];
      meta.put({ id: SAMPLES_MARKER, at: new Date().toISOString() });
    };
    marker.onsuccess = () => {
      if (marker.result) {
        const read = store.getAll();
        read.onsuccess = () => { if (!read.result.every(isWorkflowCase)) { failure = new Error('저장된 업무 형식을 확인해 주세요.'); tx.abort(); } else { result = read.result; addSamples(); } };
      } else {
        try {
          const stored = localStorage.getItem(WORKFLOW_STORAGE_KEY);
          const parsed: unknown = stored === null ? createWorkflowCases() : JSON.parse(stored);
          if (!Array.isArray(parsed) || !parsed.every(isWorkflowCase)) throw new Error('저장된 모의 업무 형식을 읽을 수 없어요.');
          result = parsed; result.forEach(record => store.put(record));
          meta.put({ id: 'initialized', at: new Date().toISOString() });
          addSamples();
        } catch (error) { failure = error instanceof Error ? error : new Error('업무 이전 실패'); tx.abort(); }
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('업무를 읽지 못했어요.'));
    tx.onerror = () => reject(tx.error);
  });
}

function isWorkflowCase(value: unknown): value is WorkflowCase {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<WorkflowCase>;
  return typeof item.id === 'string' && typeof item.studentKey === 'string' && typeof item.studentAlias === 'string'
    && typeof item.department === 'string' && typeof item.scholarshipName === 'string'
    && typeof item.stage === 'string' && Object.hasOwn(STAGE_LABELS, item.stage)
    && typeof item.amount === 'number' && typeof item.paymentAmount === 'number'
    && (item.approvedAmount === null || typeof item.approvedAmount === 'number')
    && ['tuition', 'account', 'loan'].includes(item.paymentMethod ?? '') && typeof item.fund === 'string'
    && Array.isArray(item.requiredDocs) && item.requiredDocs.every(doc => typeof doc === 'string')
    && Array.isArray(item.submittedDocs) && item.submittedDocs.every(doc => typeof doc === 'string')
    && Array.isArray(item.history) && Array.isArray(item.notes)
    && Boolean(item.checks && item.paymentChecklist)
    && (item.requestId === null || typeof item.requestId === 'string')
    && (item.externalResult === null || typeof item.externalResult?.status === 'string');
}

/** Only changed records are written; an action never serializes the full cohort. */
export async function persistLocalWorkflow(changes: WorkflowCase[]) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('workflow', 'readwrite');
    changes.forEach(record => tx.objectStore('workflow').put(record));
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('업무 저장 실패'));
    tx.onerror = () => reject(tx.error);
  });
}

/** Synthetic evidence originals, seeded once without replacing any existing file. */
export function initialWorkflowEvidence(existing: DocumentRecord[]): DocumentRecord[] {
  const ids = new Set(existing.map(document => document.id));
  return [...createWorkflowCases(), ...createSampleScholarshipCases()].flatMap(record => record.submittedDocs.map((name, index): DocumentRecord => {
    const body = name === '추천 명단' ? '공모전 입상에 따른 학과 추천을 가정한 예시 명단입니다. 실제 학생·학적 조회 결과가 아닙니다.'
      : name === '수상 증빙' ? '공모전 수상 실적을 보여주기 위한 합성 확인서입니다. 실제 수상 사실을 증명하지 않습니다.'
      : name === '지급요청서' ? `예시 추천액: ${record.amount.toLocaleString('ko-KR')}원\n실제 지급을 요청하거나 실행하는 문서가 아닙니다.`
      : `${name} 형식을 보여주기 위한 합성 예시 서류입니다. 실제 제출 서류가 아닙니다.`;
    const text = `[합성자료 · 인터뷰 전 업무 가설]\n${name}\n접수번호: ${record.id}\n대상자: ${record.studentAlias}\n가상 식별자: ${record.studentKey}\n추천 부서: ${record.department} (예시)\n장학 유형: ${record.scholarshipName} (가정)\n\n${body}\n\n필수서류와 결재 경로는 인터뷰 후 확정합니다.`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const at = record.history[0]?.at ?? '2026-11-04T09:00:00+09:00';
    return { id: `workflow-evidence-${record.id}-${index}`, name: `${record.id}_${name}.txt`, extension: 'txt', bytes: blob.size, blob, text,
      category: name as Category, reason: '인터뷰 전 업무 가설에 연결한 합성 원문 예시예요.', applicant: record.id,
      status: '검토 대기', note: '', createdAt: at, updatedAt: at, deletedAt: null,
      hash: `workflow-evidence-${record.id}-${index}`, demo: true, history: [{ at, message: '합성 업무 증빙 등록' }] };
  })).filter(document => !ids.has(document.id));
}

export function projectEvidence(record: WorkflowCase, documents: DocumentRecord[]): WorkflowCase {
  return { ...record, submittedDocs: record.requiredDocs.filter(name => categories.includes(name as Category)
    && documents.some(document => !document.deletedAt && document.applicant === record.id && document.category === name)) };
}
