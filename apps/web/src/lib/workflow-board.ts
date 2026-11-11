import type { Stage } from './scholarship-workflow';

export type BoardColumn = 'before' | 'active' | 'done';
export function boardColumn(stage: Stage): BoardColumn {
  if (stage === 'received') return 'before';
  if (stage === 'closed' || stage === 'cancelled') return 'done';
  return 'active';
}
