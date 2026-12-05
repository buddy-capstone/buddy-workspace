// What the assistant may do to the workspace: tags in, records to save and an undo out.
import assert from 'node:assert/strict';
import test from 'node:test';
import { alive, applyOps, workspaceIndex } from '../apps/web/src/lib/core/ops.ts';

const AT = '2026-03-16T01:00:00.000Z';
const work = (id, title, extra = {}) => ({ id, title, kind: 'scholarship', request: '', dueDate: '2026-04-15', planId: null, createdAt: `2026-03-1${id.at(-1)}T00:00:00Z`, closedAt: null, description: '',
  requester: '', requirements: [], memberIds: ['m1'], ownerId: 'm1', customFields: [], fields: ['due'], inviteCode: 'abcd', source: 'ai', ...extra });
const data = () => ({
  works: [work('work-1', '미래드림 배분'), work('work-2', '만족도 조사')],
  tasks: [{ id: 'task-1', workId: 'work-1', title: '장학위원회 심의', status: 'todo', dueDate: '2026-04-01', ownerRole: 'SCHOLARSHIP_OFFICER', source: 'plan', createdAt: AT, doneAt: null },
    { id: 'task-2', workId: 'work-2', title: '결과 제출', status: 'todo', dueDate: null, ownerRole: 'SCHOLARSHIP_OFFICER', source: 'plan', createdAt: AT, doneAt: null }],
  events: [{ id: 'event-1', workId: 'work-1', title: '심의', date: '2026-04-01', endDate: null, time: null, kind: 'meeting', createdAt: AT }],
  folders: [{ id: 'folder-inbox', name: '받은 문서함', parentId: null, workId: null, createdAt: AT }, { id: 'folder-a', name: '미래드림 배분', parentId: null, workId: 'work-1', createdAt: AT },
    { id: 'folder-b', name: '심의 자료', parentId: 'folder-a', workId: 'work-1', createdAt: AT }],
  documents: [{ id: 'doc-1', name: '기금 공문.pdf', folderId: 'folder-inbox', workId: null, isLatest: true, blob: 'kept as it is' }, { id: 'doc-2', name: '회의록.hwp', folderId: 'folder-b', workId: 'work-1', isLatest: true }],
});
const context = { at: AT, role: 'SCHOLARSHIP_OFFICER', ownerId: 'm1' };
const merged = (base, changes) => Object.fromEntries(Object.entries(base).map(([name, records]) => {
  const map = new Map(records.map(record => [record.id, record]));
  for (const record of changes[name] ?? []) map.set(record.id, record);
  return [name, alive([...map.values()])];
}));

test('the list the model reads names everything by a short tag and holds no record id', () => {
  const index = workspaceIndex(data(), '2026-03-16', 'work-1');
  assert.match(index.text, /\[업무\] W1 만족도 조사|\[업무\] W\d 미래드림 배분 \(기한 2026-04-15\) ← 지금 대화하는 프로젝트/);
  assert.match(index.text, /\[문서\] D1 기금 공문\.pdf \(F1\)/);
  assert.ok(!/work-1|task-1|folder-a|doc-1/.test(index.text));
  assert.deepEqual(index.tags.F1, { collection: 'folders', id: 'folder-inbox' });
});

test('one batch makes, changes, moves and deletes; a bad line does not stop the rest', () => {
  const base = data();
  const { tags } = workspaceIndex(base, '2026-03-16');
  const tagOf = id => Object.keys(tags).find(name => tags[name].id === id);
  const result = applyOps(base, [
    { op: 'add_task', work: tagOf('work-1'), title: '학과 안내문 발송', due_date: '2026-03-25' },
    { op: 'update_event', ref: tagOf('event-1'), date: '2026-04-02' },
    { op: 'create_folder', name: '회의록', to: tagOf('folder-b') },
    { op: 'move_documents', refs: [tagOf('doc-1'), 'D99'], to: '회의록' },
    { op: 'delete_task', ref: tagOf('task-2') },
    { op: 'update_task', ref: 'T99', status: 'done' },
    { op: 'pay_students', ref: tagOf('work-1') },
    { op: 'delete_folder', ref: tagOf('folder-inbox') },
  ], tags, context);
  assert.equal(result.lines.length, 5);
  assert.equal(result.failed.length, 3);
  const after = merged(base, result.changes);
  assert.equal(after.tasks.length, 2);                                              // one added, one deleted
  assert.equal(after.events[0].date, '2026-04-02');
  const made = after.folders.find(folder => folder.name === '회의록');
  assert.equal(made.parentId, 'folder-b'); assert.equal(made.workId, 'work-1');
  const moved = after.documents.find(document => document.id === 'doc-1');
  assert.equal(moved.folderId, made.id); assert.equal(moved.workId, 'work-1'); assert.equal(moved.blob, 'kept as it is');
  // one press puts everything back
  const back = merged(after, result.undo);
  assert.deepEqual(back.tasks.map(task => task.id).sort(), ['task-1', 'task-2']);
  assert.equal(back.events[0].date, '2026-04-01');
  assert.ok(!back.folders.some(folder => folder.name === '회의록'));
  assert.equal(back.documents.find(document => document.id === 'doc-1').folderId, 'folder-inbox');
});

test('deleting a work takes its tasks and events and leaves its files; deleting a folder moves its files up', () => {
  const base = data();
  const { tags } = workspaceIndex(base, '2026-03-16');
  const tagOf = id => Object.keys(tags).find(name => tags[name].id === id);
  const result = applyOps(base, [{ op: 'delete_folder', ref: tagOf('folder-b') }, { op: 'delete_work', ref: tagOf('work-1') }, { op: 'rename_document', ref: tagOf('doc-2'), name: '3월 회의록' }], tags, context);
  const after = merged(base, result.changes);
  assert.deepEqual(after.works.map(item => item.id), ['work-2']);
  assert.deepEqual(after.tasks.map(item => item.id), ['task-2']);
  assert.equal(after.events.length, 0);
  const file = after.documents.find(document => document.id === 'doc-2');
  assert.equal(file.folderId, 'folder-a'); assert.equal(file.workId, null); assert.equal(file.name, '3월 회의록.hwp');
  assert.equal(merged(after, result.undo).works.length, 2);
});
