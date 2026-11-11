import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDemoDocuments } from '../apps/web/src/lib/scholarship-documents.ts';
import { moveItems, trashItems, restoreItems, validateItemName, folderPath } from '../apps/web/src/lib/document-folders.ts';
import { boardColumn } from '../apps/web/src/lib/workflow-board.ts';

const folder = (id, parentId = null, name = id) => ({ id, parentId, name, deletedAt: null, updatedAt: '2026-01-01' });
const doc = (id, folderId, name = `${id}.txt`) => ({ ...createDemoDocuments()[0], id, folderId, name });
const merge = (items, updates) => items.map(item => updates.find(update => update.id === item.id) ?? item);

test('moves preserve original blob, evidence category, applicant, and review metadata', () => {
  const original = doc('document', 'a');
  const change = moveItems(['document'], [], 'b', [original], [folder('a'), folder('b')]);
  const moved = change.documents[0];
  for (const field of ['blob', 'text', 'hash', 'applicant', 'category', 'status', 'note']) assert.equal(moved[field], original[field]);
  assert.equal(moved.folderId, 'b');
  assert.equal(original.folderId, 'a');
  assert.equal(moved.history.length, original.history.length + 1);
});

test('folder moves reject cycles, unavailable destinations and name collisions atomically', () => {
  const folders = [folder('a'), folder('b', 'a'), folder('c', 'b'), folder('target')];
  assert.throws(() => moveItems([], ['a'], 'c', [], folders));
  assert.throws(() => moveItems([], ['a'], 'missing', [], folders));
  assert.throws(() => moveItems(['one'], [], 'target', [doc('one', 'a', 'SAME.txt'), doc('two', 'target', 'same.txt')], folders));
  const change = moveItems([], ['a', 'b'], 'target', [], folders);
  assert.deepEqual(change.folders.map(item => item.id), ['a']);
  assert.deepEqual(folderPath('c', folders).map(item => item.id), ['a', 'b', 'c']);
});

test('recursive trash and restore retain files already trashed before the folder operation', () => {
  const folders = [folder('a'), folder('b', 'a')];
  const documents = [doc('one', 'a'), doc('two', 'b'), { ...doc('old', 'b'), deletedAt: '2025-01-01' }];
  const deleted = trashItems([], ['a'], documents, folders);
  assert.equal(deleted.folders.length, 2);
  assert.equal(deleted.documents.length, 2);
  const result = restoreItems([], ['a'], merge(documents, deleted.documents), merge(folders, deleted.folders));
  assert.deepEqual(result.documents.map(item => item.id), ['one', 'two']);
  assert.ok([...result.documents, ...result.folders].every(item => item.deletedAt === null));
  assert.equal(result.documents[1].folderId, 'b');
});

test('restoring into a missing parent falls back to root and resolves file name conflicts', () => {
  const folders = [{ ...folder('a'), deletedAt: '2026-01-01' }];
  const documents = [{ ...doc('one', 'a', 'report.txt'), deletedAt: '2026-01-01' }, doc('two', null, 'report.txt')];
  const restored = restoreItems(['one'], [], documents, folders).documents[0];
  assert.equal(restored.folderId, null);
  assert.equal(restored.name, 'report (복원 1).txt');
  assert.equal(restored.blob, documents[0].blob);
});

test('Windows-compatible names reject reserved names and forbidden characters', () => {
  for (const name of ['', '  ', 'CON', 'aux.txt', 'name/', 'bad.', 'bad ', 'COM1.csv']) assert.ok(validateItemName(name), name);
  assert.equal(validateItemName('장학 자료 (2026).txt'), '');
});

test('approval and payment-result stages stay active until explicitly closed', () => {
  assert.equal(boardColumn('received'), 'before');
  for (const stage of ['reviewing', 'supplement', 'held', 'approval_requested', 'approved', 'payment_requested', 'result_received']) assert.equal(boardColumn(stage), 'active');
  for (const stage of ['closed', 'cancelled']) assert.equal(boardColumn(stage), 'done');
});
