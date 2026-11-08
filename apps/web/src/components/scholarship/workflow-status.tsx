import { STAGE_LABELS, type Stage } from '@/lib/scholarship-workflow';
import { Glyph, type GlyphName } from './ui';
import styles from './workflow-status.module.css';

const presentation: Record<Stage, { tone: string; icon: GlyphName }> = {
  received: { tone: 'neutral', icon: 'file' },
  reviewing: { tone: 'blue', icon: 'search' },
  approval_requested: { tone: 'purple', icon: 'clock' },
  approved: { tone: 'teal', icon: 'shield' },
  payment_requested: { tone: 'teal', icon: 'arrow' },
  result_received: { tone: 'blue', icon: 'file' },
  closed: { tone: 'green', icon: 'check' },
  supplement: { tone: 'amber', icon: 'warning' },
  held: { tone: 'amber', icon: 'clock' },
  rejected: { tone: 'red', icon: 'close' },
  recovery: { tone: 'red', icon: 'restore' },
  cancelled: { tone: 'neutral', icon: 'close' },
};

export function WorkflowStatus({ stage }: { stage: Stage }) {
  const { tone, icon } = presentation[stage];
  return <span className={styles.badge} data-stage={stage} data-tone={tone}><Glyph name={icon} size={14} />{STAGE_LABELS[stage]}</span>;
}
