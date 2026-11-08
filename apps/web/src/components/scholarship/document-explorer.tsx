"use client";

import { useEffect, useRef, useState } from 'react';
import { acceptedExtensions, answerDocumentQuestion, categories, formatBytes, loadDocumentFolders, loadDocuments, MAX_TOTAL_BYTES, prepareUpload, saveExplorerChanges, type DocumentFolder, type DocumentRecord } from '@/lib/scholarship-documents';
import { folderDescendants, folderPath, moveItems, nameExists, restoreItems, trashItems, validateItemName, type ExplorerChange } from '@/lib/document-folders';
import { DocumentDetail, downloadDocument } from './document-detail';
import { DocumentChat, type ChatMessage } from './chat';
import { FloatingAssistant } from './floating-assistant';
import { FileMark, Glyph, Modal, StatusBadge } from './ui';
import base from './workspace.module.css';
import styles from './document-explorer.module.css';

type Location = string | null;
type Entry = { key: string; name: string; folder?: DocumentFolder; document?: DocumentRecord };
type Edit = { type: 'create' | 'rename' | 'move' | 'trash'; keys: string[] };
const folderKey = (id: string) => `f:${id}`;
const documentKey = (id: string) => `d:${id}`;

export function DocumentExplorer({ compact, onDocumentsChange }: { compact: boolean; onDocumentsChange: (documents: DocumentRecord[]) => void }) {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [folders, setFolders] = useState<DocumentFolder[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<{ paths: Location[]; index: number }>({ paths: [null], index: 0 });
  const location = history.paths[history.index];
  const trash = location === '@trash';
  const currentFolder = location && !location.startsWith('@') ? location : null;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'name' | 'date' | 'size'>('name');
  const [selected, setSelected] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [treeOpen, setTreeOpen] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [editError, setEditError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [toast, setToast] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [attachment, setAttachment] = useState<string | null>(null);
  const [context, setContext] = useState<{ x: number; y: number; keys: string[] } | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadResults, setUploadResults] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const contextRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    Promise.all([loadDocuments(), loadDocumentFolders()]).then(async ([records, savedFolders]) => {
      const migrated = records.filter(record => record.folderId === undefined).map(record => {
        const id = `category-${categories.indexOf(record.category)}`;
        return { ...record, folderId: savedFolders.some(folder => folder.id === id && !folder.deletedAt) ? id : null };
      });
      if (migrated.length) await saveExplorerChanges(migrated, []);
      const updates = new Map(migrated.map(record => [record.id, record]));
      if (live) { setDocuments(records.map(record => updates.get(record.id) ?? record)); setFolders(savedFolders); setReady(true); }
    }).catch(() => { if (live) setError('문서함을 열지 못했어요. 브라우저 저장소를 확인해 주세요.'); });
    return () => { live = false; };
  }, []);
  useEffect(() => { if (ready) onDocumentsChange(documents); }, [documents, ready, onDocumentsChange]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 4500); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => {
    if (!context) return;
    contextRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const close = (event: PointerEvent) => { if (!contextRef.current?.contains(event.target as Node)) setContext(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [context]);

  const liveFolders = folders.filter(folder => !folder.deletedAt);
  const activeDocuments = documents.filter(document => !document.deletedAt);
  const detail = activeDocuments.find(document => document.id === detailId);
  const scope = currentFolder ? folderDescendants(currentFolder, liveFolders) : null;
  const search = query.trim().toLocaleLowerCase('ko-KR');
  const entries: Entry[] = [
    ...folders.filter(folder => {
      if (trash) return !!folder.deletedAt && !folders.some(parent => parent.id === folder.parentId && parent.deletedAt === folder.deletedAt);
      if (folder.deletedAt || location === '@all') return false;
      return search ? !scope || (scope.has(folder.id) && folder.id !== currentFolder) : folder.parentId === currentFolder;
    }).filter(folder => !search || folder.name.toLocaleLowerCase('ko-KR').includes(search)).map(folder => ({ key: folderKey(folder.id), name: folder.name, folder })),
    ...documents.filter(document => {
      if (trash) return !!document.deletedAt && !folders.some(folder => folder.id === document.folderId && folder.deletedAt === document.deletedAt);
      if (document.deletedAt) return false;
      return location === '@all' || (search ? !scope || !!document.folderId && scope.has(document.folderId) : (document.folderId ?? null) === currentFolder);
    }).filter(document => !search || `${document.name} ${document.applicant} ${document.text}`.toLocaleLowerCase('ko-KR').includes(search)).map(document => ({ key: documentKey(document.id), name: document.name, document })),
  ].sort((a: Entry, b: Entry) => Number(!!b.folder) - Number(!!a.folder) || (sort === 'date' ? (b.folder?.updatedAt ?? b.document!.updatedAt).localeCompare(a.folder?.updatedAt ?? a.document!.updatedAt) : sort === 'size' ? (b.document?.bytes ?? 0) - (a.document?.bytes ?? 0) : a.name.localeCompare(b.name, 'ko')));
  const visibleSelected = selected.filter(key => entries.some(entry => entry.key === key));
  const path = folderPath(currentFolder, folders);
  const usedBytes = documents.reduce((sum, document) => sum + document.bytes, 0);

  function visit(next: Location) {
    setHistory(previous => ({ paths: [...previous.paths.slice(0, previous.index + 1), next], index: previous.index + 1 }));
    setSelected([]); setQuery(''); setContext(null); setTreeOpen(false);
    if (next) setExpanded(previous => new Set([...previous, ...folderPath(next, folders).map(folder => folder.id)]));
  }
  function travel(delta: number) { setHistory(previous => ({ ...previous, index: Math.max(0, Math.min(previous.paths.length - 1, previous.index + delta)) })); setSelected([]); setQuery(''); }
  function select(key: string, ctrl = false, shift = false) {
    const start = entries.findIndex(entry => entry.key === anchor.current), end = entries.findIndex(entry => entry.key === key);
    if (shift && start >= 0) setSelected(entries.slice(Math.min(start, end), Math.max(start, end) + 1).map(entry => entry.key));
    else { setSelected(previous => ctrl ? previous.includes(key) ? previous.filter(item => item !== key) : [...previous, key] : [key]); anchor.current = key; }
  }
  function openEntry(entry: Entry) { if (trash) return; if (entry.folder) visit(entry.folder.id); else { setChatOpen(false); setDetailId(entry.document!.id); } }
  function begin(type: Edit['type'], keys = visibleSelected) {
    setContext(null); setEditError(''); setName(type === 'rename' ? entries.find(entry => entry.key === keys[0])?.name ?? '' : '새 폴더'); setTarget(currentFolder ?? ''); setEdit({ type, keys });
  }
  function ids(keys: string[]) { return { docs: keys.filter(key => key.startsWith('d:')).map(key => key.slice(2)), folders: keys.filter(key => key.startsWith('f:')).map(key => key.slice(2)) }; }
  async function commit(change: ExplorerChange, message: string) {
    if (lock.current) return false;
    lock.current = true; setBusy(true);
    try {
      await saveExplorerChanges(change.documents, change.folders);
      setDocuments(previous => { const map = new Map(previous.map(document => [document.id, document])); change.documents.forEach(document => map.set(document.id, document)); return [...map.values()]; });
      setFolders(previous => { const map = new Map(previous.map(folder => [folder.id, folder])); change.folders.forEach(folder => map.set(folder.id, folder)); return [...map.values()]; });
      setToast(message); setSelected([]); return true;
    } catch { setEditError('저장하지 못했어요. 다시 시도해 주세요.'); setToast('변경을 저장하지 못했어요.'); return false; }
    finally { lock.current = false; setBusy(false); }
  }
  async function move(keys: string[], destination: string | null) {
    const values = ids(keys);
    try { return await commit(moveItems(values.docs, values.folders, destination, documents, folders), '이동했어요.'); }
    catch (error) { const message = error instanceof Error ? error.message : '이동하지 못했어요.'; setEditError(message); setToast(message); return false; }
  }
  async function restore(keys = visibleSelected) { const values = ids(keys); await commit(restoreItems(values.docs, values.folders, documents, folders), '복원했어요.'); }
  async function submitEdit() {
    if (!edit || busy) return;
    setEditError('');
    const values = ids(edit.keys), at = new Date().toISOString();
    if (edit.type === 'move') { if (await move(edit.keys, target || null)) setEdit(null); return; }
    if (edit.type === 'trash') { if (await commit(trashItems(values.docs, values.folders, documents, folders), '휴지통으로 이동했어요.')) setEdit(null); return; }
    const invalid = validateItemName(name);
    if (invalid) { setEditError(invalid); return; }
    const record = edit.type === 'rename' ? documents.find(document => document.id === values.docs[0]) : undefined;
    const folder = edit.type === 'rename' ? folders.find(folder => folder.id === values.folders[0]) : undefined;
    const parent = record ? record.folderId ?? null : folder ? folder.parentId : currentFolder;
    if (nameExists(name, parent, documents, folders, record?.id ?? folder?.id)) { setEditError('같은 이름의 항목이 이미 있어요.'); return; }
    if (record && name.split('.').pop()?.toLowerCase() !== record.extension) { setEditError('파일 확장자는 유지해 주세요.'); return; }
    const change = edit.type === 'create' ? { documents: [], folders: [{ id: crypto.randomUUID(), name, parentId: currentFolder, deletedAt: null, updatedAt: at }] }
      : { documents: record ? [{ ...record, name, updatedAt: at, history: [...record.history, { at, message: `이름 변경 · ${record.name} → ${name}` }] }] : [], folders: folder ? [{ ...folder, name, updatedAt: at }] : [] };
    if (await commit(change, edit.type === 'create' ? '폴더를 만들었어요.' : '이름을 변경했어요.')) setEdit(null);
  }
  async function upload(files: File[], destination = currentFolder) {
    if (!ready || lock.current || !files.length || trash) return;
    lock.current = true; setBusy(true); setUploadOpen(true); setUploadResults([]);
    const added: DocumentRecord[] = [], results: string[] = [], hashes = new Set(documents.map(document => document.hash));
    let bytes = usedBytes;
    try {
      for (const file of files) {
        try {
          if (bytes + file.size > MAX_TOTAL_BYTES) throw new Error('보관 한도 100 MB를 넘었어요.');
          const original = await prepareUpload(file);
          if (hashes.has(original.hash)) throw new Error('같은 내용의 파일이 이미 있어요.');
          let name = original.name, suffix = 1;
          while (nameExists(name, destination, [...documents, ...added], folders)) { const dot = original.name.lastIndexOf('.'); name = `${original.name.slice(0, dot)} (${suffix++})${original.name.slice(dot)}`; }
          const document = { ...original, name, folderId: destination };
          await saveExplorerChanges([document], []); added.push(document); hashes.add(document.hash); bytes += document.bytes;
          results.push(`${file.name} · 업로드 완료`);
        } catch (error) { results.push(`${file.name} · ${error instanceof Error ? error.message : '저장 실패'}`); }
        setUploadResults([...results]);
      }
      setDocuments(previous => [...previous, ...added]); if (added.length) { setQuery(''); setToast(`${added.length}개 파일을 올렸어요.`); }
    } finally { lock.current = false; setBusy(false); if (input.current) input.current.value = ''; }
  }
  function dropped(event: React.DragEvent, destination: string | null) {
    event.preventDefault(); event.stopPropagation();
    const payload = event.dataTransfer.getData('application/x-buddy-items');
    if (payload) { try { const keys: unknown = JSON.parse(payload); if (Array.isArray(keys) && keys.every(key => typeof key === 'string')) void move(keys, destination); } catch { setToast('이동할 항목을 확인해 주세요.'); } }
    else void upload(Array.from(event.dataTransfer.files), destination);
  }
  function tree(parent: string | null, depth = 0): React.ReactNode {
    if (depth > 20) return null;
    return liveFolders.filter(folder => folder.parentId === parent).sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(folder => {
      const children = liveFolders.some(child => child.parentId === folder.id);
      return <div key={folder.id}><div className={styles.treeRow} style={{ paddingLeft: 10 + depth * 14 }} data-active={location === folder.id} onDragOver={event => event.preventDefault()} onDrop={event => dropped(event, folder.id)}><button className={styles.expand} aria-label={`${folder.name} ${expanded.has(folder.id) ? '접기' : '펼치기'}`} disabled={!children} onClick={() => setExpanded(previous => { const next = new Set(previous); if (next.has(folder.id)) next.delete(folder.id); else next.add(folder.id); return next; })}><Glyph name={expanded.has(folder.id) ? 'down' : 'chevron'} size={12} /></button><button className={styles.treeFolder} aria-current={location === folder.id ? 'page' : undefined} onClick={() => visit(folder.id)}><Glyph name="folder" size={17} /><span>{folder.name}</span></button></div>{children && expanded.has(folder.id) && tree(folder.id, depth + 1)}</div>;
    });
  }

  return <div className={styles.explorer} data-compact={compact}>
    <header className={styles.title}><h1>문서 관리</h1><span>{activeDocuments.length}개 파일</span></header>
    <div className={styles.window}>
      <div className={styles.commandBar}><button onClick={() => setTreeOpen(value => !value)} className={styles.treeToggle} aria-label="폴더 목록" aria-expanded={treeOpen}><Glyph name="menu" size={18} /></button><button disabled={!ready || busy || trash} onClick={() => begin('create')}><Glyph name="plus" size={18} />새 폴더</button><button disabled={!ready || busy || trash} onClick={() => { setUploadResults([]); setUploadOpen(true); }}><Glyph name="upload" size={17} />업로드</button><i /><button disabled={visibleSelected.length !== 1 || busy || trash} onClick={() => begin('rename')} title="이름 변경 (F2)" aria-label="이름 변경"><Glyph name="edit" size={17} /><span>이름 변경</span></button><button disabled={!visibleSelected.length || busy || trash} onClick={() => begin('move')} aria-label="이동"><Glyph name="folder" size={17} /><span>이동</span></button><button disabled={!visibleSelected.length || busy} onClick={() => trash ? void restore() : begin('trash')} aria-label={trash ? '복원' : '휴지통'}><Glyph name={trash ? 'restore' : 'trash'} size={17} /><span>{trash ? '복원' : '휴지통'}</span></button><select aria-label="파일 정렬" value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="name">이름순</option><option value="date">최근 수정순</option><option value="size">크기순</option></select></div>
      <div className={styles.addressBar}><div className={styles.travel}><button disabled={history.index === 0} aria-label="뒤로" onClick={() => travel(-1)}><Glyph name="back" size={17} /></button><button disabled={history.index === history.paths.length - 1} aria-label="앞으로" onClick={() => travel(1)}><Glyph name="arrow" size={17} /></button><button disabled={!currentFolder} aria-label="상위 폴더" onClick={() => visit(folders.find(folder => folder.id === currentFolder)?.parentId ?? null)}><Glyph name="up" size={17} /></button></div><nav aria-label="폴더 경로" className={styles.path}><Glyph name="folder" size={17} /><button onClick={() => visit(null)}>내 문서</button>{path.map(folder => <span key={folder.id}><Glyph name="chevron" size={12} /><button onClick={() => visit(folder.id)}>{folder.name}</button></span>)}{location?.startsWith('@') && <span><Glyph name="chevron" size={12} />{trash ? '휴지통' : '전체 파일'}</span>}</nav><label className={styles.search}><Glyph name="search" size={16} /><input aria-label="문서 검색" type="search" placeholder="문서 검색" value={query} onChange={event => { setQuery(event.target.value); setSelected([]); }} /></label></div>
      <div className={styles.explorerBody}>
        <aside className={styles.tree} data-open={treeOpen} aria-label="폴더 탐색"><button className={styles.treeRoot} aria-current={location === null ? 'page' : undefined} onClick={() => visit(null)} onDragOver={event => event.preventDefault()} onDrop={event => dropped(event, null)}><Glyph name="folder" size={18} />내 문서</button>{tree(null)}<div className={styles.treeDivider} /><button className={styles.treeRoot} aria-current={location === '@all' ? 'page' : undefined} onClick={() => visit('@all')}><Glyph name="file" size={18} />전체 파일</button><button className={styles.treeRoot} aria-current={trash ? 'page' : undefined} onClick={() => visit('@trash')}><Glyph name="trash" size={18} />휴지통</button></aside>
        <section className={styles.fileArea} aria-label="파일 목록" onDragOver={event => { if (!trash) event.preventDefault(); }} onDrop={event => { if (!trash) dropped(event, currentFolder); }} onKeyDown={event => {
          if ((event.target as HTMLElement).matches('input,textarea,select')) return;
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); setSelected(entries.map(entry => entry.key)); }
          if (event.key === 'F2' && visibleSelected.length === 1 && !trash) { event.preventDefault(); begin('rename'); }
          if (event.key === 'Delete' && visibleSelected.length && !trash) { event.preventDefault(); begin('trash'); }
          if (event.key === 'Backspace' && currentFolder) { event.preventDefault(); visit(path.at(-1)?.parentId ?? null); }
        }}>
          {error && <div className={base.error} role="alert">{error}</div>}
          {!ready && !error && <div className={styles.empty} role="status">문서를 불러오는 중…</div>}
          <div className={styles.fileGrid} role="grid" aria-label="문서 목록" aria-multiselectable="true">
            <div className={styles.columnHeaders} role="row"><span role="columnheader"><input type="checkbox" aria-label="전체 선택" checked={entries.length > 0 && visibleSelected.length === entries.length} onChange={event => setSelected(event.target.checked ? entries.map(entry => entry.key) : [])} /></span><span role="columnheader">이름</span><span role="columnheader">수정한 날짜</span><span role="columnheader">유형</span><span role="columnheader">크기</span><span role="columnheader">상태</span><span role="columnheader" /></div>
            {entries.map(entry => <div role="row" aria-selected={visibleSelected.includes(entry.key)} tabIndex={0} key={entry.key} className={styles.fileRow} onClick={event => select(entry.key, event.ctrlKey || event.metaKey, event.shiftKey)} onDoubleClick={() => openEntry(entry)} onKeyDown={event => { if (event.key === 'Enter' && event.target === event.currentTarget) { event.preventDefault(); openEntry(entry); } if (event.key === ' ' && event.target === event.currentTarget) { event.preventDefault(); select(entry.key, true); } }} onContextMenu={event => { event.preventDefault(); const keys = visibleSelected.includes(entry.key) ? visibleSelected : [entry.key]; setSelected(keys); setContext({ keys, x: Math.min(event.clientX, innerWidth - 210), y: Math.min(event.clientY, innerHeight - 260) }); }} draggable={!trash} onDragStart={event => { const keys = visibleSelected.includes(entry.key) ? visibleSelected : [entry.key]; setSelected(keys); event.dataTransfer.setData('application/x-buddy-items', JSON.stringify(keys)); event.dataTransfer.effectAllowed = 'move'; }} onDragOver={event => { if (entry.folder && !trash) event.preventDefault(); }} onDrop={event => { if (entry.folder && !trash) dropped(event, entry.folder.id); }}>
              <span role="gridcell"><input type="checkbox" aria-label={`${entry.name} 선택`} checked={visibleSelected.includes(entry.key)} onClick={event => event.stopPropagation()} onChange={() => select(entry.key, true)} /></span><span role="gridcell" className={styles.fileName}>{entry.folder ? <span className={styles.folderIcon}><Glyph name="folder" size={24} /></span> : <FileMark extension={entry.document!.extension} />}<strong title={entry.name}>{entry.name}</strong></span><time role="gridcell" className={styles.date}>{new Date(entry.folder?.updatedAt ?? entry.document!.updatedAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}</time><span role="gridcell" className={styles.type}>{entry.folder ? '파일 폴더' : entry.document!.extension.toUpperCase()}</span><span role="gridcell" className={styles.size}>{entry.document ? formatBytes(entry.document.bytes) : '—'}</span><span role="gridcell" className={styles.status}>{entry.document && <StatusBadge status={entry.document.status} />}</span><span role="gridcell"><button aria-label={`${entry.name} 메뉴`} onClick={event => { event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); setSelected([entry.key]); setContext({ keys: [entry.key], x: Math.min(box.right - 190, innerWidth - 210), y: Math.min(box.bottom, innerHeight - 260) }); }}><Glyph name="dots" size={17} /></button></span>
            </div>)}
          </div>
          {ready && entries.length === 0 && <div className={styles.empty}><Glyph name={trash ? 'trash' : 'folder'} size={30} /><strong>{search ? '검색 결과가 없어요' : trash ? '휴지통이 비어 있어요' : '빈 폴더'}</strong>{!search && !trash && <button onClick={() => { setUploadResults([]); setUploadOpen(true); }}>파일 올리기</button>}</div>}
        </section>
      </div>
      <footer className={styles.statusBar}><span>{entries.length}개 항목{visibleSelected.length > 0 && ` · ${visibleSelected.length}개 선택`}</span><span>{formatBytes(usedBytes)} / 100 MB</span></footer>
    </div>
    <input ref={input} type="file" multiple hidden aria-label="문서 파일 선택" accept={acceptedExtensions.map(extension => `.${extension}`).join(',')} onChange={event => void upload(Array.from(event.target.files ?? []))} />
    {context && <div ref={contextRef} className={styles.contextMenu} role="menu" aria-label="파일 메뉴" style={{ left: Math.max(8, context.x), top: Math.max(8, context.y) }} onKeyDown={event => { if (event.key === 'Escape') setContext(null); }}>
      {!trash && context.keys.length === 1 && <button role="menuitem" onClick={() => { const entry = entries.find(entry => entry.key === context.keys[0]); if (entry) openEntry(entry); setContext(null); }}><Glyph name="folder" size={16} />열기 <kbd>Enter</kbd></button>}
      {!trash && context.keys.length === 1 && <button role="menuitem" onClick={() => begin('rename', context.keys)}><Glyph name="edit" size={16} />이름 변경 <kbd>F2</kbd></button>}
      {!trash && <button role="menuitem" onClick={() => begin('move', context.keys)}><Glyph name="folder" size={16} />이동</button>}
      {!trash && context.keys.length === 1 && context.keys[0].startsWith('d:') && <button role="menuitem" onClick={() => { const document = documents.find(document => document.id === context.keys[0].slice(2)); if (document) downloadDocument(document); setContext(null); }}><Glyph name="download" size={16} />다운로드</button>}
      <button role="menuitem" disabled={busy} onClick={() => { if (trash) { void restore(context.keys); setContext(null); } else begin('trash', context.keys); }}><Glyph name={trash ? 'restore' : 'trash'} size={16} />{trash ? '복원' : '휴지통으로 이동'}</button>
    </div>}
    {edit && <Modal title={{ create: '새 폴더', rename: '이름 변경', move: '이동', trash: '휴지통으로 이동' }[edit.type]} onClose={() => { if (!busy) setEdit(null); }}><form className={styles.editForm} onSubmit={event => { event.preventDefault(); void submitEdit(); }}>
      {['create', 'rename'].includes(edit.type) && <label>이름<input autoFocus required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>}
      {edit.type === 'move' && <label>대상 폴더<select value={target} onChange={event => setTarget(event.target.value)}><option value="">내 문서</option>{liveFolders.map(folder => <option key={folder.id} value={folder.id}>{folderPath(folder.id, folders).map(item => item.name).join(' / ')}</option>)}</select></label>}
      {edit.type === 'trash' && <p>{edit.keys.length}개 항목을 휴지통으로 이동할까요? 폴더 안의 파일도 함께 이동하며 나중에 복원할 수 있어요.</p>}
      {editError && <p role="alert" className={styles.error}>{editError}</p>}
      <div className={base.modalActions}><button type="button" className={base.secondary} disabled={busy} onClick={() => setEdit(null)}>취소</button><button className={edit.type === 'trash' ? base.danger : base.primary} disabled={busy} type="submit">{busy ? '저장 중…' : edit.type === 'trash' ? '휴지통으로 이동' : '확인'}</button></div>
    </form></Modal>}
    {uploadOpen && <Modal title="파일 업로드" onClose={() => { if (!busy) setUploadOpen(false); }}><div className={styles.editForm}><button className={styles.dropzone} disabled={busy} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void upload(Array.from(event.dataTransfer.files)); }} onClick={() => input.current?.click()}><Glyph name="upload" size={30} /><strong>파일을 끌어 놓거나 선택하세요</strong><small>파일당 20 MB</small></button>{uploadResults.length > 0 && <ul className={styles.uploadResults} aria-live="polite">{uploadResults.map((result, index) => <li key={index}>{result}</li>)}</ul>}<div className={base.modalActions}><button disabled={busy} className={base.secondary} onClick={() => setUploadOpen(false)}>{busy ? '업로드 중…' : '닫기'}</button></div></div></Modal>}
    {detail && <Modal title="문서 상세" wide onClose={() => { if (!busy) setDetailId(null); }}><DocumentDetail key={detail.id} document={detail} documents={documents} busy={busy} onSave={async changes => {
      const at = new Date().toISOString();
      return commit({ folders: [], documents: [{ ...detail, ...changes, updatedAt: at, reason: changes.category !== detail.category ? `${changes.category} 유형으로 변경` : detail.reason, history: [...detail.history, { at, message: `검토 저장 · ${changes.category} · ${changes.status}` }] }] }, '검토 내용을 저장했어요.');
    }} onChat={() => { setAttachment(detail.id); setDetailId(null); setChatOpen(true); }} /></Modal>}
    <FloatingAssistant open={chatOpen} onOpenChange={setChatOpen}><DocumentChat messages={messages} documents={documents} attachmentId={attachment} onAttachment={setAttachment} onSend={question => { const reply = answerDocumentQuestion(question, documents, attachment); setMessages(previous => [...previous, { id: crypto.randomUUID(), role: 'user', text: question, sources: [] }, { id: crypto.randomUUID(), role: 'assistant', ...reply }]); }} onSource={id => { setChatOpen(false); setDetailId(id); }} onClear={() => setMessages([])} /></FloatingAssistant>
    {toast && <div className={base.toast} role="status">{toast}<button aria-label="알림 닫기" onClick={() => setToast('')}><Glyph name="close" size={16} /></button></div>}
  </div>;
}
