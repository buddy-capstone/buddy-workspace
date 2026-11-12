import { useEffect, useRef, useState } from 'react';
import type { Progress, ScholarshipGroup } from '@/lib/scholarship-groups';
import { boardSections, nextStep, type BoardView } from '@/lib/board-views';
import { Glyph, type GlyphName } from './ui';
import styles from './workspace-controls.module.css';

export const PROGRESS_TABS: { id: Progress; label: string }[] = [
  { id: 'before', label: '진행 전' }, { id: 'active', label: '진행 중' }, { id: 'done', label: '완료' },
];
const VIEW_ICONS: Record<BoardView, GlyphName> = { date: 'clock', stage: 'list', attention: 'warning', rate: 'check', fund: 'folder', none: 'grid' };

/** Compact view picker: one button showing the current view, a menu of short options. */
export function ViewMenu({ views, value, onChange }: { views: { id: BoardView; label: string; hint: string }[]; value: BoardView; onChange: (view: BoardView) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = views.find(view => view.id === value) ?? views[0];
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => { if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close);
    root.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  return <div ref={root} className={styles.viewMenu}>
    <button className={styles.viewButton} aria-haspopup="menu" aria-expanded={open} aria-label={`보기 기준: ${current.label}`} onClick={() => setOpen(value => !value)}>
      <Glyph name={VIEW_ICONS[current.id]} size={16} />{current.label}<Glyph name="down" size={14} />
    </button>
    {open && <div className={styles.viewPopover} role="menu" aria-label="보기 기준">
      {views.map(view => <button key={view.id} role="menuitemradio" aria-checked={view.id === value} title={view.hint} onClick={() => { onChange(view.id); setOpen(false); }}>
        <span className={styles.viewCheck}>{view.id === value && <Glyph name="check" size={14} />}</span>
        <Glyph name={VIEW_ICONS[view.id]} size={16} />{view.label}
      </button>)}
    </div>}
  </div>;
}

function ScholarshipCard({ group, onOpen }: { group: ScholarshipGroup; onOpen: (id: string) => void }) {
  const next = nextStep(group);
  const total = group.records.length;
  return <button className={styles.taskCard} onClick={() => onOpen(group.id)} aria-label={`${group.name} 학생 목록 열기`}>
    <div className={styles.taskPreview}>
      <strong className={styles.taskNext}>{next.done ? '종료' : <>{next.label} <em>{next.count}명</em></>}</strong>
      <div className={styles.taskBar} aria-label={`완료 ${group.counts.done}/${total}명`}><span style={{ width: `${total ? group.counts.done / total * 100 : 0}%` }} /></div>
    </div>
    <div className={styles.taskCaption}><strong>{group.name}</strong><small>{total.toLocaleString('ko-KR')}명 · {group.totalAmount.toLocaleString('ko-KR')}원</small></div>
  </button>;
}

/** Toggle list for one progress tab, grouped by the selected view; each section reveals cards. */
export function WorkflowBoard({ groups, progress, view, onOpen, expandAll = false }: { groups: ScholarshipGroup[]; progress: Progress; view: BoardView; onOpen: (id: string) => void; expandAll?: boolean }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const label = PROGRESS_TABS.find(tab => tab.id === progress)?.label ?? '';
  const sections = boardSections(groups.filter(group => group.progress === progress), view);
  const card = (group: ScholarshipGroup) => <ScholarshipCard key={group.id} group={group} onOpen={onOpen} />;
  if (!sections.length) return <div className={styles.dateEmpty}><Glyph name={progress === 'done' ? 'check' : 'folder'} size={22} /><span>{label} 장학금이 없어요</span></div>;
  if (view === 'none') return <div className={styles.dateList} data-progress={progress}><div className={styles.dateCards} data-flat="true">{sections[0].groups.map(card)}</div></div>;
  const keyOf = (section: string) => `${progress}:${view}:${section}`;
  const allOpen = expandAll || sections.every(section => open.has(keyOf(section.key)));
  const toggle = (key: string) => setOpen(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const toggleAll = () => setOpen(previous => { const next = new Set(previous); sections.forEach(section => { if (allOpen) next.delete(keyOf(section.key)); else next.add(keyOf(section.key)); }); return next; });
  return <div className={styles.dateList} data-progress={progress} aria-label={`${label} 장학금 목록`}>
    {!expandAll && <button className={styles.expandAll} onClick={toggleAll}>{allOpen ? '모두 접기' : '모두 펼치기'}</button>}
    {sections.map((section, index) => {
      const key = keyOf(section.key);
      const expanded = expandAll || open.has(key);
      const panelId = `board-${progress}-${view}-${index}`;
      return <section key={key} className={styles.dateGroup}>
        <button className={styles.dateToggle} aria-expanded={expanded} aria-controls={panelId} onClick={() => toggle(key)}>
          <span className={styles.dateCaret} aria-hidden="true" />
          <span className={styles.dateChip}>{section.label}<span className={styles.dateCount}>{section.groups.length.toLocaleString('ko-KR')}</span></span>
        </button>
        {expanded && <div id={panelId} className={styles.dateCards}>{section.groups.map(card)}</div>}
      </section>;
    })}
  </div>;
}
