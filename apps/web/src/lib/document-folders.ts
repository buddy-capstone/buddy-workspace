import type { DocumentFolder, DocumentRecord } from './scholarship-documents';

export function folderDescendants(id: string, folders: DocumentFolder[]): Set<string> {
  const ids = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const folder of folders) if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) { ids.add(folder.id); changed = true; }
  }
  return ids;
}

export function folderPath(id: string | null, folders: DocumentFolder[]) {
  const path: DocumentFolder[] = [], seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const folder = folders.find(item => item.id === id);
    if (!folder) break;
    path.unshift(folder); id = folder.parentId;
  }
  return path;
}

export function validateItemName(name: string): string {
  if (!name.trim()) return '이름을 입력해 주세요.';
  if (name.length > 120) return '이름은 120자 이내로 입력해 주세요.';
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) return '파일 이름에 사용할 수 없는 문자나 이름이에요.';
  return '';
}

export function nameExists(name: string, parentId: string | null, documents: DocumentRecord[], folders: DocumentFolder[], exceptId?: string) {
  const key = name.toLocaleLowerCase('ko-KR');
  return folders.some(item => item.id !== exceptId && !item.deletedAt && item.parentId === parentId && item.name.toLocaleLowerCase('ko-KR') === key)
    || documents.some(item => item.id !== exceptId && !item.deletedAt && (item.folderId ?? null) === parentId && item.name.toLocaleLowerCase('ko-KR') === key);
}

export type ExplorerChange = { documents: DocumentRecord[]; folders: DocumentFolder[] };
export function moveItems(documentIds: string[], folderIds: string[], target: string | null, documents: DocumentRecord[], folders: DocumentFolder[]): ExplorerChange {
  if (target && !folders.some(folder => folder.id === target && !folder.deletedAt)) throw new Error('이동할 폴더를 찾을 수 없어요.');
  const movingFolders = folders.filter(folder => folderIds.includes(folder.id) && !folder.deletedAt)
    .filter(folder => !folderIds.some(id => id !== folder.id && folderDescendants(id, folders).has(folder.id)));
  if (movingFolders.some(folder => target && folderDescendants(folder.id, folders).has(target))) throw new Error('폴더를 자기 자신이나 하위 폴더로 이동할 수 없어요.');
  const movingDocuments = documents.filter(document => documentIds.includes(document.id) && !document.deletedAt);
  const names = new Set<string>();
  for (const item of [...movingFolders, ...movingDocuments]) {
    const key = item.name.toLocaleLowerCase('ko-KR');
    if (names.has(key) || nameExists(item.name, target, documents.filter(d => !documentIds.includes(d.id)), folders.filter(f => !movingFolders.some(m => m.id === f.id)))) throw new Error(`‘${item.name}’ 이름이 대상 폴더에 이미 있어요.`);
    names.add(key);
  }
  const at = new Date().toISOString();
  return {
    folders: movingFolders.map(folder => ({ ...folder, parentId: target, updatedAt: at })),
    documents: movingDocuments.map(document => ({ ...document, folderId: target, updatedAt: at, history: [...document.history, { at, message: '폴더 이동' }] })),
  };
}

export function trashItems(documentIds: string[], folderIds: string[], documents: DocumentRecord[], folders: DocumentFolder[]): ExplorerChange {
  const descendants = new Set(folderIds.flatMap(id => [...folderDescendants(id, folders)]));
  const at = new Date().toISOString();
  return {
    folders: folders.filter(folder => descendants.has(folder.id) && !folder.deletedAt).map(folder => ({ ...folder, deletedAt: at, updatedAt: at })),
    documents: documents.filter(document => !document.deletedAt && (documentIds.includes(document.id) || (document.folderId && descendants.has(document.folderId)))).map(document => ({ ...document, deletedAt: at, updatedAt: at, history: [...document.history, { at, message: '휴지통으로 이동' }] })),
  };
}

export function restoreItems(documentIds: string[], folderIds: string[], documents: DocumentRecord[], folders: DocumentFolder[]): ExplorerChange {
  const restoringFolders = new Set<string>(), restoringDocs = new Set(documentIds);
  for (const id of folderIds) {
    const selected = folders.find(folder => folder.id === id);
    if (!selected?.deletedAt) continue;
    const descendants = folderDescendants(id, folders);
    for (const folder of folders) if (descendants.has(folder.id) && folder.deletedAt === selected.deletedAt) restoringFolders.add(folder.id);
    for (const document of documents) if (document.folderId && descendants.has(document.folderId) && document.deletedAt === selected.deletedAt) restoringDocs.add(document.id);
  }
  const updatedFolders: DocumentFolder[] = [], updatedDocs: DocumentRecord[] = [], at = new Date().toISOString();
  const availableParent = (id: string | null | undefined) => id && folders.some(folder => folder.id === id && (!folder.deletedAt || restoringFolders.has(id))) ? id : null;
  function uniqueName(name: string, parent: string | null) {
    let candidate = name, count = 1;
    while (nameExists(candidate, parent, [...documents, ...updatedDocs], [...folders, ...updatedFolders])) {
      const dot = name.lastIndexOf('.');
      candidate = dot > 0 ? `${name.slice(0, dot)} (복원 ${count++})${name.slice(dot)}` : `${name} (복원 ${count++})`;
    }
    return candidate;
  }
  for (const folder of folders) if (restoringFolders.has(folder.id)) {
    const parentId = availableParent(folder.parentId);
    updatedFolders.push({ ...folder, parentId, name: uniqueName(folder.name, parentId), deletedAt: null, updatedAt: at });
  }
  for (const document of documents) if (restoringDocs.has(document.id) && document.deletedAt) {
    const folderId = availableParent(document.folderId);
    updatedDocs.push({ ...document, folderId, name: uniqueName(document.name, folderId), deletedAt: null, updatedAt: at, history: [...document.history, { at, message: '휴지통에서 복원' }] });
  }
  return { documents: updatedDocs, folders: updatedFolders };
}
