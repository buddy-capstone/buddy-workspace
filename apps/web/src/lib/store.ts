/**
 * Storage for the workspace (work cards, tasks, calendar, folders, files, history).
 * Records are kept by the API in the demo database, one workspace per unit, so
 * everyone in the unit sees the same thing from any browser. Synthetic data only.
 */
import type { ActionPlan } from './core/planner.ts';
import { DEFAULT_SETTINGS, type AuditEvent, type CalendarEvent, type Folder, type RoleCode, type Settings, type TaskCard, type Work } from './core/types.ts';
import type { DocRecord } from './documents.ts';
import { createSeed } from './core/seed.ts';
import { alive } from './core/ops.ts';

const ENDPOINT = '/api/backend/buddy/workspace';

export interface WorkspaceData {
  works: Work[];
  tasks: TaskCard[];
  events: CalendarEvent[];
  folders: Folder[];
  documents: DocRecord[];
  plans: ActionPlan[];
  audit: AuditEvent[];
  settings: Settings;
  role: RoleCode;
}

export type Changes = Partial<Pick<WorkspaceData, 'works' | 'tasks' | 'events' | 'folders' | 'documents' | 'plans' | 'audit'>>;
type Loaded = { seeded: boolean; records: Required<Changes>; settings: Partial<Settings> | null };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, body === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error?.message ?? '저장하지 못했어요.');
  return result as T;
}

/** Writes all given records in one request: the API saves everything or nothing. */
export async function saveChanges(changes: Changes, meta?: { settings?: Settings; role?: RoleCode }): Promise<void> {
  if (!Object.keys(changes).length && !meta?.settings) return;
  await call(ENDPOINT, { changes, ...(meta?.settings ? { settings: meta.settings } : {}) });
}

/**
 * Loads the unit's workspace. The first person of a unit to open BUDDY puts the starter records in;
 * `starter` says whether this unit gets the scholarship office's examples or starts empty.
 */
export async function loadWorkspace(starter = true): Promise<WorkspaceData> {
  let loaded = await call<Loaded>(ENDPOINT);
  if (!loaded.seeded) {
    await call(ENDPOINT, { changes: starter ? createSeed() : {}, seeded: true });
    loaded = await call<Loaded>(ENDPOINT);
  }
  const { works, tasks, events, folders, documents, plans, audit } = loaded.records;
  return { works: alive(works), tasks: alive(tasks), events: alive(events), folders: alive(folders), documents: alive(documents), plans, audit: [...audit].sort((a, b) => b.at.localeCompare(a.at)),
    settings: { ...DEFAULT_SETTINGS, ...loaded.settings }, role: 'SCHOLARSHIP_OFFICER' };
}

/** Empties the unit's workspace so the starter records are put in again on reload. Portal data is untouched. */
export async function resetWorkspace(): Promise<void> {
  await call(`${ENDPOINT}/reset`, {});
}
