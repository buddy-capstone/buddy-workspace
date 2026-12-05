/**
 * What the assistant may do to the workspace, as plain data in and plain data out.
 *
 * The model never sees a record id. It gets a list with short tags (W1, T2, E3, F4, D5) and answers with
 * operations that point at those tags. `applyOps` turns them into the records to save, a line for each thing
 * done, a line for each thing it could not do, and the records as they were, so one press undoes the lot.
 * Deleting marks a record (`deletedAt`); nothing is destroyed. Portal data is not in reach of any of this.
 */
import type { CalendarEvent, EventKind, Folder, RoleCode, TaskCard, Work, WorkKind } from './types.ts';

/** The part of a file record this module reads and changes. The rest of the record passes through untouched. */
export interface DocLike { id: string; name: string; extension?: string; folderId: string | null; workId: string | null; isLatest?: boolean; deletedAt?: string | null }
export interface OpsData<D extends DocLike = DocLike> { works: Work[]; tasks: TaskCard[]; events: CalendarEvent[]; folders: Folder[]; documents: D[] }
export type OpsChanges<D extends DocLike = DocLike> = Partial<OpsData<D>>;

export interface Op {
  op: string; ref?: string; refs?: string[]; to?: string; work?: string; title?: string; name?: string; text?: string;
  due_date?: string; date?: string; end_date?: string; time?: string; status?: string; kind?: string; description?: string; requester?: string;
}

type Collection = keyof OpsData;
export type Tags = Record<string, { collection: Collection; id: string }>;
export const INBOX = 'folder-inbox';
const WORK_KINDS: WorkKind[] = ['scholarship', 'meeting', 'event', 'report', 'general'];
const EVENT_KINDS: EventKind[] = ['deadline', 'meeting', 'milestone'];
const STATUS_LABEL: Record<string, string> = { todo: '할 일', doing: '진행 중', done: '완료' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The workspace as the model reads it: one line for each thing, with the tag it is known by in this turn. */
export function workspaceIndex(data: OpsData, today: string, focusWorkId: string | null = null): { text: string; tags: Tags } {
  const tags: Tags = {};
  const lines: string[] = [];
  const tagOf = new Map<string, string>();
  const tag = (letter: string, collection: Collection, id: string, count: number) => { const name = `${letter}${count}`; tags[name] = { collection, id }; tagOf.set(id, name); return name; };

  const works = [...data.works].sort((a, b) => Number(Boolean(a.closedAt)) - Number(Boolean(b.closedAt)) || b.createdAt.localeCompare(a.createdAt)).slice(0, 30);
  works.forEach((work, index) => {
    const name = tag('W', 'works', work.id, index + 1);
    lines.push(`[업무] ${name} ${work.title}${work.dueDate ? ` (기한 ${work.dueDate})` : ''}${work.closedAt ? ' (완료로 닫힘)' : ''}${work.id === focusWorkId ? ' ← 지금 대화하는 프로젝트' : ''}`);
  });
  const tasks = [...data.tasks].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || Number(b.workId === focusWorkId) - Number(a.workId === focusWorkId) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')).slice(0, 60);
  tasks.forEach((task, index) => {
    const name = tag('T', 'tasks', task.id, index + 1);
    lines.push(`[할 일] ${name} ${task.title} (${[task.workId ? tagOf.get(task.workId) : null, task.dueDate, STATUS_LABEL[task.status]].filter(Boolean).join(', ')})`);
  });
  const events = [...data.events].sort((a, b) => Number(a.date < today) - Number(b.date < today) || a.date.localeCompare(b.date)).slice(0, 40);
  events.forEach((event, index) => {
    const name = tag('E', 'events', event.id, index + 1);
    lines.push(`[일정] ${name} ${event.title} (${[event.workId ? tagOf.get(event.workId) : null, event.endDate ? `${event.date}~${event.endDate}` : event.date, event.time].filter(Boolean).join(', ')})`);
  });
  const folders = data.folders.slice(0, 80);
  folders.forEach((folder, index) => tag('F', 'folders', folder.id, index + 1));
  folders.forEach(folder => {
    const parent = folder.parentId ? tagOf.get(folder.parentId) : null;
    const work = folder.workId ? tagOf.get(folder.workId) : null;
    lines.push(`[폴더] ${tagOf.get(folder.id)} ${folder.name}${folder.id === INBOX ? ' (받은 문서함)' : ''}${parent || work ? ` (${[parent ? `상위 ${parent}` : null, work].filter(Boolean).join(', ')})` : ''}`);
  });
  const documents = data.documents.filter(document => document.isLatest !== false).slice(0, 80);
  documents.forEach((document, index) => {
    const name = tag('D', 'documents', document.id, index + 1);
    lines.push(`[문서] ${name} ${document.name} (${document.folderId ? tagOf.get(document.folderId) ?? '폴더' : '폴더 없음'})`);
  });
  return { text: lines.join('\n'), tags };
}

export interface OpsResult<D extends DocLike = DocLike> { changes: OpsChanges<D>; undo: OpsChanges<D>; lines: string[]; failed: string[] }

/**
 * Runs the operations in order against `data`. Each one either lands in `changes` with a line saying what was
 * done, or adds a line to `failed`; a bad one never stops the rest. `undo` holds every touched record as it was
 * (a record made here comes back marked deleted), so saving `undo` puts the workspace back.
 */
export function applyOps<D extends DocLike>(data: OpsData<D>, ops: Op[], tags: Tags, context: { at: string; role: RoleCode; ownerId: string }): OpsResult<D> {
  const { at, role } = context;
  const state: { [K in Collection]: Map<string, OpsData<D>[K][number]> } = {
    works: new Map(data.works.map(item => [item.id, item])), tasks: new Map(data.tasks.map(item => [item.id, item])),
    events: new Map(data.events.map(item => [item.id, item])), folders: new Map(data.folders.map(item => [item.id, item])),
    documents: new Map(data.documents.map(item => [item.id, item])),
  };
  const before: { [K in Collection]: Map<string, OpsData<D>[K][number]> } = { works: new Map(), tasks: new Map(), events: new Map(), folders: new Map(), documents: new Map() };
  const touched: { [K in Collection]: Set<string> } = { works: new Set(), tasks: new Set(), events: new Set(), folders: new Set(), documents: new Set() };
  const lines: string[] = [];
  const failed: string[] = [];
  const made = new Map<string, string>();   // a folder made in this batch, by name
  let count = 0;
  const newId = (prefix: string) => `${prefix}-ai-${Date.parse(at)}-${(count += 1)}`;

  const put = <K extends Collection>(collection: K, record: OpsData<D>[K][number]) => {
    const map = state[collection] as Map<string, OpsData<D>[K][number]>;
    const was = map.get(record.id);
    if (!before[collection].has(record.id)) (before[collection] as Map<string, unknown>).set(record.id, was ?? { ...record, deletedAt: at });
    map.set(record.id, record);
    touched[collection].add(record.id);
  };
  const find = <K extends Collection>(collection: K, name: string | undefined): OpsData<D>[K][number] | null => {
    const target = name ? tags[name] : undefined;
    if (!target || target.collection !== collection) return null;
    const record = (state[collection] as Map<string, OpsData<D>[K][number]>).get(target.id);
    return record && !(record as { deletedAt?: string | null }).deletedAt ? record : null;
  };
  const day = (value: string | undefined) => (value !== undefined && DAY.test(value) ? value : null);
  const folderFor = (name: string | undefined): Folder | null | undefined => {
    if (!name) return undefined;
    if (name === 'INBOX') return state.folders.get(INBOX) ?? null;
    const byTag = find('folders', name);
    if (byTag) return byTag;
    const id = made.get(name) ?? [...state.folders.values()].find(folder => folder.name === name && !folder.deletedAt)?.id;
    return id ? state.folders.get(id) ?? null : null;
  };

  for (const op of ops) {
    const miss = (what: string) => failed.push(`${what}: 대상을 찾지 못했어요`);
    switch (op.op) {
      case 'update_work': case 'close_work': case 'reopen_work': case 'delete_work': case 'add_requirement': {
        const work = find('works', op.ref);
        if (!work) { miss('업무'); break; }
        if (op.op === 'close_work') { put('works', { ...work, closedAt: at }); lines.push(`'${work.title}' 업무를 완료로 닫았어요`); break; }
        if (op.op === 'reopen_work') { put('works', { ...work, closedAt: null }); lines.push(`'${work.title}' 업무를 다시 열었어요`); break; }
        if (op.op === 'add_requirement') {
          if (!op.text) { failed.push('필수 조건: 내용이 없어요'); break; }
          put('works', { ...work, requirements: [...work.requirements, { id: newId('req'), text: op.text, done: false }], fields: work.fields.includes('requirements') ? work.fields : [...work.fields, 'requirements'] });
          lines.push(`'${work.title}'에 필수 조건 '${op.text}'을 넣었어요`); break;
        }
        if (op.op === 'delete_work') {
          put('works', { ...work, deletedAt: at });
          let tasks = 0; let events = 0;
          for (const task of [...state.tasks.values()]) if (task.workId === work.id && !task.deletedAt) { put('tasks', { ...task, deletedAt: at }); tasks += 1; }
          for (const event of [...state.events.values()]) if (event.workId === work.id && !event.deletedAt) { put('events', { ...event, deletedAt: at }); events += 1; }
          // The folders and files stay where they are; they only stop belonging to the work.
          for (const folder of [...state.folders.values()]) if (folder.workId === work.id) put('folders', { ...folder, workId: null });
          for (const document of [...state.documents.values()]) if (document.workId === work.id) put('documents', { ...document, workId: null });
          lines.push(`'${work.title}' 업무를 지웠어요 (할 일 ${tasks}건 · 일정 ${events}건 포함, 문서는 남김)`); break;
        }
        const next = { ...work };
        const said: string[] = [];
        if (op.title) { next.title = op.title; said.push(`제목 '${op.title}'`); }
        if (op.due_date !== undefined) { if (op.due_date === '') { next.dueDate = null; said.push('기한 없음'); } else if (day(op.due_date)) { next.dueDate = op.due_date; said.push(`기한 ${op.due_date}`); } }
        if (op.description !== undefined) { next.description = op.description; if (!next.fields.includes('description')) next.fields = [...next.fields, 'description']; said.push('설명'); }
        if (op.requester !== undefined) { next.requester = op.requester; said.push(`요청자 ${op.requester}`); }
        if (op.kind && WORK_KINDS.includes(op.kind as WorkKind)) { next.kind = op.kind as WorkKind; said.push('종류'); }
        if (!said.length) { failed.push(`'${work.title}': 바꿀 내용이 없어요`); break; }
        put('works', next); lines.push(`'${work.title}' 업무를 고쳤어요: ${said.join(', ')}`); break;
      }
      case 'add_task': {
        if (!op.title) { failed.push('할 일: 제목이 없어요'); break; }
        const work = op.work ? find('works', op.work) : null;
        if (op.work && !work) { miss(`할 일 '${op.title}'의 업무`); break; }
        put('tasks', { id: newId('task'), workId: work?.id ?? null, title: op.title.slice(0, 80), status: 'todo', dueDate: day(op.due_date), ownerRole: role, source: 'manual', createdAt: at, doneAt: null });
        lines.push(`할 일 '${op.title}'을 넣었어요${work ? ` (${work.title}${day(op.due_date) ? `, ${op.due_date}` : ''})` : day(op.due_date) ? ` (${op.due_date})` : ''}`); break;
      }
      case 'update_task': case 'delete_task': {
        const task = find('tasks', op.ref);
        if (!task) { miss('할 일'); break; }
        if (op.op === 'delete_task') { put('tasks', { ...task, deletedAt: at }); lines.push(`할 일 '${task.title}'을 지웠어요`); break; }
        const next = { ...task };
        const said: string[] = [];
        if (op.title) { next.title = op.title.slice(0, 80); said.push(`제목 '${op.title}'`); }
        if (op.due_date !== undefined) { if (op.due_date === '') { next.dueDate = null; said.push('기한 없음'); } else if (day(op.due_date)) { next.dueDate = op.due_date; said.push(`기한 ${op.due_date}`); } }
        if (op.status && op.status in STATUS_LABEL) { next.status = op.status as TaskCard['status']; next.doneAt = op.status === 'done' ? at : null; said.push(STATUS_LABEL[op.status]); }
        if (!said.length) { failed.push(`'${task.title}': 바꿀 내용이 없어요`); break; }
        put('tasks', next); lines.push(`할 일 '${task.title}'을 고쳤어요: ${said.join(', ')}`); break;
      }
      case 'add_event': {
        const date = day(op.date);
        if (!op.title || !date) { failed.push('일정: 제목과 날짜가 있어야 해요'); break; }
        const work = op.work ? find('works', op.work) : null;
        if (op.work && !work) { miss(`일정 '${op.title}'의 업무`); break; }
        const end = day(op.end_date);
        const endDate = end && end > date ? end : null;
        put('events', { id: newId('event'), workId: work?.id ?? null, title: op.title.slice(0, 80), date, endDate, time: endDate ? null : op.time ?? null, kind: EVENT_KINDS.includes(op.kind as EventKind) ? op.kind as EventKind : 'milestone', createdAt: at });
        lines.push(`일정 '${op.title}'을 넣었어요 (${endDate ? `${date}~${endDate}` : date}${work ? `, ${work.title}` : ''})`); break;
      }
      case 'update_event': case 'delete_event': {
        const event = find('events', op.ref);
        if (!event) { miss('일정'); break; }
        if (op.op === 'delete_event') { put('events', { ...event, deletedAt: at }); lines.push(`일정 '${event.title}'을 지웠어요`); break; }
        const next = { ...event };
        const said: string[] = [];
        if (op.title) { next.title = op.title.slice(0, 80); said.push(`제목 '${op.title}'`); }
        if (day(op.date)) { next.date = op.date!; if (next.endDate && next.endDate <= next.date) next.endDate = null; said.push(`날짜 ${op.date}`); }
        if (day(op.end_date) && op.end_date! > next.date) { next.endDate = op.end_date!; next.time = null; said.push(`끝 ${op.end_date}`); }
        if (op.time && !next.endDate) { next.time = op.time; said.push(`시각 ${op.time}`); }
        if (EVENT_KINDS.includes(op.kind as EventKind)) { next.kind = op.kind as EventKind; said.push('종류'); }
        if (!said.length) { failed.push(`'${event.title}': 바꿀 내용이 없어요`); break; }
        put('events', next); lines.push(`일정 '${event.title}'을 고쳤어요: ${said.join(', ')}`); break;
      }
      case 'create_folder': {
        const name = (op.name ?? op.title ?? '').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 30);
        if (!name) { failed.push('폴더: 이름이 없어요'); break; }
        const work = op.work ? find('works', op.work) : null;
        let parent = folderFor(op.to);
        if (op.to && !parent) { miss(`'${name}' 폴더의 상위 폴더`); break; }
        // "In this work" with no folder named: the work's own top folder.
        if (!parent && work) parent = [...state.folders.values()].find(folder => folder.workId === work.id && !folder.deletedAt && (!folder.parentId || state.folders.get(folder.parentId)?.workId !== work.id)) ?? null;
        const parentId = parent?.id ?? null;
        const same = [...state.folders.values()].find(folder => folder.parentId === parentId && folder.name === name && !folder.deletedAt);
        if (same) { made.set(name, same.id); failed.push(`'${name}' 폴더: 같은 이름이 이미 있어요`); break; }
        const folder: Folder = { id: newId('folder'), name, parentId, workId: parent?.workId ?? work?.id ?? null, createdAt: at };
        put('folders', folder); made.set(name, folder.id);
        lines.push(`'${name}' 폴더를 만들었어요${parent ? ` (${parent.name} 안)` : ''}`); break;
      }
      case 'rename_folder': case 'delete_folder': {
        const folder = find('folders', op.ref);
        if (!folder) { miss('폴더'); break; }
        if (folder.id === INBOX) { failed.push('받은 문서함은 바꾸거나 지울 수 없어요'); break; }
        if (op.op === 'rename_folder') {
          const name = (op.name ?? '').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 30);
          if (!name) { failed.push(`'${folder.name}' 폴더: 새 이름이 없어요`); break; }
          put('folders', { ...folder, name }); lines.push(`'${folder.name}' 폴더 이름을 '${name}'으로 바꿨어요`); break;
        }
        let moved = 0;
        const up = folder.parentId ?? INBOX;
        for (const document of [...state.documents.values()]) if (document.folderId === folder.id && !document.deletedAt) { put('documents', { ...document, folderId: up }); moved += 1; }
        for (const child of [...state.folders.values()]) if (child.parentId === folder.id && !child.deletedAt) put('folders', { ...child, parentId: folder.parentId });
        put('folders', { ...folder, deletedAt: at });
        lines.push(`'${folder.name}' 폴더를 지웠어요${moved ? ` (문서 ${moved}건은 위 폴더로 옮김)` : ''}`); break;
      }
      case 'move_documents': {
        const target = folderFor(op.to);
        if (!target) { miss('문서를 옮길 폴더'); break; }
        const found = (op.refs ?? (op.ref ? [op.ref] : [])).map(name => find('documents', name)).filter((document): document is D => document !== null);
        if (!found.length) { miss('옮길 문서'); break; }
        for (const document of found) put('documents', { ...document, folderId: target.id, workId: target.workId });
        lines.push(found.length === 1 ? `'${found[0].name}'을 '${target.name}' 폴더로 옮겼어요` : `문서 ${found.length}건을 '${target.name}' 폴더로 옮겼어요`); break;
      }
      case 'rename_document': case 'delete_document': {
        const document = find('documents', op.ref);
        if (!document) { miss('문서'); break; }
        if (op.op === 'delete_document') { put('documents', { ...document, deletedAt: at }); lines.push(`'${document.name}' 문서를 지웠어요`); break; }
        const base = (op.name ?? '').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 80);
        if (!base) { failed.push(`'${document.name}': 새 이름이 없어요`); break; }
        const extension = document.name.includes('.') ? document.name.slice(document.name.lastIndexOf('.')) : '';
        const name = extension && !base.toLowerCase().endsWith(extension.toLowerCase()) ? `${base.replace(/\.[A-Za-z0-9]{1,5}$/, '')}${extension}` : base;
        put('documents', { ...document, name }); lines.push(`'${document.name}' 이름을 '${name}'으로 바꿨어요`); break;
      }
      default: failed.push(`${op.op}: 할 수 없는 일이에요`);
    }
  }

  const changes: OpsChanges<D> = {};
  const undo: OpsChanges<D> = {};
  for (const collection of Object.keys(touched) as Collection[]) {
    if (!touched[collection].size) continue;
    (changes as Record<string, unknown[]>)[collection] = [...touched[collection]].map(id => state[collection].get(id)!);
    (undo as Record<string, unknown[]>)[collection] = [...touched[collection]].map(id => before[collection].get(id)!);
  }
  return { changes, undo, lines, failed };
}

/** Records marked deleted are not part of the workspace a person sees. */
export const alive = <T extends { deletedAt?: string | null }>(records: T[]): T[] => records.filter(record => !record.deletedAt);
