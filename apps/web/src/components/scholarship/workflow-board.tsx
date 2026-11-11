import type { ScholarshipGroup } from '@/lib/scholarship-groups';
import { Glyph } from './ui';
import styles from './workspace-controls.module.css';

export function WorkflowBoard({ groups, onOpen }: { groups: ScholarshipGroup[]; onOpen: (id: string) => void }) {
  return <div className={styles.board} aria-label="장학금 보드">
    {([['before', '진행 전'], ['active', '진행 중'], ['done', '완료']] as const).map(([id, label]) => {
      const items = groups.filter(group => group.progress === id);
      return <section key={id} className={styles.boardColumn} data-column={id} aria-label={`${label} 장학금`}><header><Glyph name={id === 'before' ? 'file' : id === 'active' ? 'clock' : 'check'} size={18} /><h2>{label}</h2><strong>{items.length.toLocaleString('ko-KR')}</strong></header><div className={styles.boardCards} tabIndex={0} role="region" aria-label={`${label} 카드 목록`}>
        {items.map(group => <button key={group.id} className={styles.workCard} data-progress={id} onClick={() => onOpen(group.id)}>
          {group.round && <div className={styles.cardTop}>{group.round}</div>}
          <div className={styles.cardHeading}><h3>{group.name}</h3><Glyph name="chevron" size={18} /></div><p>대상 학생 <strong>{group.records.length.toLocaleString('ko-KR')}명</strong></p>
          <div className={styles.groupCounts}><span>진행 전 <b>{group.counts.before.toLocaleString('ko-KR')}</b></span><span>진행 중 <b>{group.counts.active.toLocaleString('ko-KR')}</b></span><span>완료 <b>{group.counts.done.toLocaleString('ko-KR')}</b></span></div>
          <div className={styles.groupProgress} aria-label={`완료 ${group.counts.done}명 / 전체 ${group.records.length}명`}><span style={{ width: `${group.counts.done / group.records.length * 100}%` }} /></div>
          <footer><span>총 추천액 <strong>{group.totalAmount.toLocaleString('ko-KR')}원</strong></span><span className={styles.cardLink}>학생 목록<Glyph name="arrow" size={14} /></span></footer>
        </button>)}
        {!items.length && <div className={styles.emptyColumn}><Glyph name={id === 'done' ? 'check' : 'folder'} size={22} /><span>{label} 장학금이 없어요</span></div>}
      </div></section>;
    })}
  </div>;
}
