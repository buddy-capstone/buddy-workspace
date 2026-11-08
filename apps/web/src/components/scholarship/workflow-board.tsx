import { boardColumn } from '@/lib/workflow-board';
import { STAGE_LABELS, type WorkflowCase, type Role } from '@/lib/scholarship-workflow';
import { Glyph } from './ui';
import styles from './workspace-controls.module.css';

export function WorkflowBoard({ records, role, onOpen }: { records: WorkflowCase[]; role: Role; onOpen: (id: string) => void }) {
  return <div className={styles.board} aria-label="업무 보드">
    {([['before', '진행 전'], ['active', '진행 중'], ['done', '완료']] as const).map(([id, label]) => {
      const items = records.filter(record => boardColumn(record.stage) === id);
      return <section key={id} className={styles.boardColumn} data-column={id} aria-label={`${label} 업무`}><header><span /><h2>{label}</h2><strong>{items.length}</strong></header><div className={styles.boardCards}>
        {items.map(record => <button key={record.id} className={styles.workCard} onClick={() => onOpen(record.id)}>
          <div className={styles.cardTop}><span>{record.id}</span><Glyph name="chevron" size={15} /></div>
          <h3>{record.studentAlias} · 장학금</h3><p>{record.department}</p>
          <div className={styles.cardMeta}><span data-stage={record.stage}>{STAGE_LABELS[record.stage]}</span><strong>{record.amount.toLocaleString('ko-KR')}원</strong></div>
          <footer><span><Glyph name="file" size={14} />{role === 'student' ? '내 증빙' : '필수서류'} {record.submittedDocs.filter(item => role !== 'student' || item === '수상 증빙').length}/{role === 'student' ? 1 : record.requiredDocs.length}</span><Glyph name={id === 'done' ? 'check' : 'clock'} size={14} /></footer>
        </button>)}
        {!items.length && <div className={styles.emptyColumn}><Glyph name={id === 'done' ? 'check' : 'folder'} size={22} /><span>{label} 업무가 없어요</span></div>}
      </div></section>;
    })}
  </div>;
}
