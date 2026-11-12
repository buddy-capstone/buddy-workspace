/**
 * Browser storage (IndexedDB) for the synthetic workspace. Everything stays in
 * this browser; there is no server database and no network call.
 */
import type { ActionPlan } from './core/planner.ts';
import { DEFAULT_SETTINGS, type AuditEvent, type CalendarEvent, type Folder, type RoleCode, type Settings, type TaskCard, type Work } from './core/types.ts';
import type { DocRecord } from './documents.ts';
import type { Program, ScholarshipCase } from './scholarship/model.ts';
import { createExtraWorks, createSeed, createSeedAudit } from './scholarship/seed.ts';

const DB_NAME = 'buddy-workspace-v2';
const STORES = ['works', 'tasks', 'events', 'folders', 'documents', 'programs', 'cases', 'plans', 'audit', 'meta'] as const;
export type StoreName = (typeof STORES)[number];

export interface WorkspaceData {
  works: Work[];
  tasks: TaskCard[];
  events: CalendarEvent[];
  folders: Folder[];
  documents: DocRecord[];
  programs: Program[];
  cases: ScholarshipCase[];
  plans: ActionPlan[];
  audit: AuditEvent[];
  settings: Settings;
  role: RoleCode;
}

let database: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      for (const name of STORES) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'id' });
    };
    request.onsuccess = () => {
      // Reconnect on the next call if the browser closes or replaces this connection.
      request.result.onversionchange = () => { request.result.close(); database = undefined; };
      request.result.onclose = () => { database = undefined; };
      resolve(request.result);
    };
    request.onerror = () => { database = undefined; reject(request.error ?? new Error('저장소를 열지 못했어요.')); };
    request.onblocked = () => reject(new Error('다른 탭에서 저장소를 사용 중이에요.'));
  });
  return database;
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('저장하지 못했어요.'));
    transaction.onerror = () => reject(transaction.error ?? new Error('저장하지 못했어요.'));
  });
}

export type Changes = Partial<Pick<WorkspaceData, 'works' | 'tasks' | 'events' | 'folders' | 'documents' | 'programs' | 'cases' | 'plans' | 'audit'>>;

/** Writes all given records in one transaction: either everything is saved or nothing. */
export async function saveChanges(changes: Changes, meta?: { settings?: Settings; role?: RoleCode }): Promise<void> {
  const names = Object.keys(changes) as StoreName[];
  if (meta) names.push('meta');
  if (!names.length) return;
  const db = await open();
  const transaction = db.transaction(names, 'readwrite');
  for (const [name, records] of Object.entries(changes)) for (const record of records ?? []) transaction.objectStore(name).put(record);
  if (meta?.settings) transaction.objectStore('meta').put({ id: 'settings', value: meta.settings });
  if (meta?.role) transaction.objectStore('meta').put({ id: 'role', value: meta.role });
  await done(transaction);
}

export async function loadWorkspace(): Promise<WorkspaceData> {
  const db = await open();
  const transaction = db.transaction([...STORES], 'readwrite');
  const read = <T>(name: StoreName) => new Promise<T[]>((resolve, reject) => {
    const request = transaction.objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
  const meta = await read<{ id: string; value: unknown }>('meta');
  // Seed once. Later visits never overwrite what the user changed.
  if (!meta.some(item => item.id === 'seeded')) {
    const seed = createSeed();
    const put = (name: StoreName, records: { id: string }[]) => records.forEach(record => transaction.objectStore(name).put(record));
    put('works', seed.works); put('tasks', seed.tasks); put('events', seed.events); put('folders', seed.folders);
    put('documents', seed.documents); put('programs', [seed.program]); put('cases', seed.cases);
    transaction.objectStore('meta').put({ id: 'seeded', value: new Date().toISOString() });
    transaction.objectStore('meta').put({ id: 'seed-extra-works', value: new Date().toISOString() });
    put('audit', createSeedAudit(seed.cases));
    transaction.objectStore('meta').put({ id: 'seed-audit', value: new Date().toISOString() });
  } else if (!meta.some(item => item.id === 'seed-extra-works')) {
    // Workspaces seeded before the extra examples existed get them once; new ids only, nothing is overwritten.
    const extra = createExtraWorks();
    const add = (name: StoreName, records: { id: string }[]) => records.forEach(record => transaction.objectStore(name).put(record));
    add('works', extra.works); add('tasks', extra.tasks); add('events', extra.events); add('folders', extra.folders);
    transaction.objectStore('meta').put({ id: 'seed-extra-works', value: new Date().toISOString() });
  }
  if (meta.some(item => item.id === 'seeded') && !meta.some(item => item.id === 'seed-audit')) {
    // Same one-time top-up for the sample activity history.
    const cases = await new Promise<ScholarshipCase[]>((resolve, reject) => { const request = transaction.objectStore('cases').getAll(); request.onsuccess = () => resolve(request.result as ScholarshipCase[]); request.onerror = () => reject(request.error); });
    createSeedAudit(cases).forEach(record => transaction.objectStore('audit').put(record));
    transaction.objectStore('meta').put({ id: 'seed-audit', value: new Date().toISOString() });
  }
  const [works, tasks, events, folders, documents, programs, cases, plans, audit, metaAfter] = await Promise.all([
    read<Work>('works'), read<TaskCard>('tasks'), read<CalendarEvent>('events'), read<Folder>('folders'), read<DocRecord>('documents'),
    read<Program>('programs'), read<ScholarshipCase>('cases'), read<ActionPlan>('plans'), read<AuditEvent>('audit'), read<{ id: string; value: unknown }>('meta'),
  ]);
  await done(transaction);
  const settings = { ...DEFAULT_SETTINGS, ...(metaAfter.find(item => item.id === 'settings')?.value as Partial<Settings> | undefined) };
  const role = (metaAfter.find(item => item.id === 'role')?.value as RoleCode | undefined) ?? 'SCHOLARSHIP_OFFICER';
  return { works, tasks, events, folders, documents, programs, cases, plans, audit: audit.sort((a, b) => b.at.localeCompare(a.at)), settings, role };
}

/** Deletes this browser's synthetic workspace so it is seeded again on reload. */
export async function resetWorkspace(): Promise<void> {
  const db = await open();
  db.close();
  database = undefined;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}
