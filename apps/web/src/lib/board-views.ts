/**
 * User-selectable groupings ("보기 기준") for the scholarship board.
 * Pure functions over synthetic workflow data; no persistence or server calls.
 */
import { getExceptions, type Role, type Stage } from './scholarship-workflow';
import { seoulDate, type ScholarshipGroup } from './scholarship-groups';

export type BoardView = 'date' | 'stage' | 'attention' | 'rate' | 'fund' | 'none';
export const BOARD_VIEWS: { id: BoardView; label: string; hint: string }[] = [
  { id: 'date', label: '날짜', hint: '등록일 최신순' },
  { id: 'stage', label: '처리 단계', hint: '가장 늦은 학생 기준' },
  { id: 'attention', label: '확인 필요', hint: '누락·불일치 여부' },
  { id: 'rate', label: '진행률', hint: '완료 학생 비율' },
  { id: 'fund', label: '재원', hint: '예시 재원 항목' },
  { id: 'none', label: '전체', hint: '묶지 않고 보기' },
];
/** Internal review flags are not part of the student preview. */
export function viewsFor(role: Role) { return BOARD_VIEWS.filter(view => role !== 'student' || view.id !== 'attention'); }
export function isBoardView(value: unknown): value is BoardView { return BOARD_VIEWS.some(view => view.id === value); }

export type BoardSection = { key: string; label: string; groups: ScholarshipGroup[] };

const STAGE_BUCKETS: { key: string; label: string; stages: Stage[] }[] = [
  { key: 'intake', label: '접수·보완', stages: ['received', 'supplement'] },
  { key: 'review', label: '담당자 검토', stages: ['reviewing', 'held', 'rejected'] },
  { key: 'approval', label: '결재 대기', stages: ['approval_requested'] },
  { key: 'payment', label: '지급 인계', stages: ['approved', 'payment_requested'] },
  { key: 'result', label: '결과 확인', stages: ['result_received', 'recovery'] },
  { key: 'closed', label: '종료', stages: ['closed', 'cancelled'] },
];
const bucketIndex = (stage: Stage) => Math.max(0, STAGE_BUCKETS.findIndex(bucket => bucket.stages.includes(stage)));
/** The earliest unfinished stage among a scholarship's students: where the work is waiting. */
function slowestBucket(group: ScholarshipGroup) {
  return Math.min(...group.records.map(record => bucketIndex(record.stage)));
}
const RATE_BUCKETS = [
  { key: 'r0', label: '0%', test: (rate: number) => rate === 0 },
  { key: 'r1', label: '1–49%', test: (rate: number) => rate > 0 && rate < 0.5 },
  { key: 'r2', label: '50–99%', test: (rate: number) => rate >= 0.5 && rate < 1 },
  { key: 'r3', label: '100%', test: (rate: number) => rate >= 1 },
];

function collect(groups: ScholarshipGroup[], keyOf: (group: ScholarshipGroup) => { key: string; label: string }) {
  const sections = new Map<string, BoardSection>();
  for (const group of groups) {
    const { key, label } = keyOf(group);
    const section = sections.get(key) ?? { key, label, groups: [] };
    section.groups.push(group); sections.set(key, section);
  }
  return [...sections.values()];
}

export function boardSections(groups: ScholarshipGroup[], view: BoardView): BoardSection[] {
  if (!groups.length) return [];
  switch (view) {
    case 'date':
      return collect(groups, group => { const date = seoulDate(group.createdAt); return { key: date, label: date || '날짜 없음' }; })
        .sort((a, b) => b.key.localeCompare(a.key));
    case 'stage':
      return collect(groups, group => { const index = slowestBucket(group); return { key: String(index), label: STAGE_BUCKETS[index].label }; })
        .sort((a, b) => Number(a.key) - Number(b.key));
    case 'attention':
      return collect(groups, group => {
        const count = group.records.filter(record => getExceptions(record).length > 0).length;
        return count ? { key: 'a', label: '확인 필요' } : { key: 'b', label: '이상 없음' };
      }).sort((a, b) => a.key.localeCompare(b.key));
    case 'rate':
      return collect(groups, group => {
        const rate = group.records.length ? group.counts.done / group.records.length : 0;
        const bucket = RATE_BUCKETS.find(item => item.test(rate)) ?? RATE_BUCKETS[0];
        return { key: bucket.key, label: bucket.label };
      }).sort((a, b) => a.key.localeCompare(b.key));
    case 'fund':
      return collect(groups, group => { const fund = group.records[0]?.fund || '재원 미지정'; return { key: fund, label: fund }; })
        .sort((a, b) => a.label.localeCompare(b.label, 'ko'));
    case 'none':
      return [{ key: 'all', label: '전체', groups }];
  }
}

/* ---- Card summary: what this scholarship task is and what is waiting. ---- */
/** Student counts per simplified admin stage, in workflow order (zero counts kept for a stable bar). */
function stageBreakdown(group: ScholarshipGroup) {
  return STAGE_BUCKETS.map((bucket, index) => ({ key: bucket.key, label: bucket.label, count: group.records.filter(record => bucketIndex(record.stage) === index).length }));
}

const NEXT_LABELS: Record<string, string> = { intake: '접수·보완 대기', review: '담당자 검토', approval: '결재 대기', payment: '지급 인계', result: '지급 결과 확인' };
/** The earliest stage that still has students: the next thing the office has to handle. */
export function nextStep(group: ScholarshipGroup): { label: string; count: number; done: boolean } {
  const pending = stageBreakdown(group).find(stage => stage.key !== 'closed' && stage.count > 0);
  return pending ? { label: NEXT_LABELS[pending.key], count: pending.count, done: false } : { label: '지급 완료 · 종료', count: group.records.length, done: true };
}
