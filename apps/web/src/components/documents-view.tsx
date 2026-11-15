"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Button, Dropdown, toast } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import { suggestAcrossWorks } from '@/lib/core/filing.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import type { Folder } from '@/lib/core/types.ts';
import { DOC_KIND_LABELS, documentBlob, downloadBlob, downloadDocument, INBOX_FOLDER_ID, parseCsv, previewKind, type DocRecord } from '@/lib/documents.ts';
import { buildZip } from '@/lib/zip.ts';
import { FileGlyph, FolderGlyph } from './file-glyph';
import { Checkbox, Dialog, Icon, inputClass, Segmented, type IconName } from './ui';
import { useWorkspace, type DocTarget } from './workspace-context';

/*
 * Drive-style file space: a rail of places and folders on the left, folders
 * and file cards with previews in the middle, details on the right. A file
 * opens inside the app; a folder downloads as one zip. Single click selects,
 * double click opens (a tap opens on touch screens).
 */

type Place = { kind: 'folder'; id: string | null } | { kind: 'recent' };
type TypeFilter = 'all' | 'doc' | 'sheet' | 'pdf' | 'image';
type Naming = { mode: 'folder-new' } | { mode: 'folder'; id: string; name: string } | { mode: 'file'; id: string; name: string };

const TYPE_FILTERS: { id: TypeFilter; label: string; extensions: string[] }[] = [
  { id: 'all', label: '모든 유형', extensions: [] },
  { id: 'doc', label: '문서', extensions: ['txt', 'hwp', 'hwpx', 'doc', 'docx'] },
  { id: 'sheet', label: '스프레드시트', extensions: ['csv', 'xls', 'xlsx'] },
  { id: 'pdf', label: 'PDF', extensions: ['pdf'] },
  { id: 'image', label: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
];
const TYPE_NAMES: Record<string, string> = {
  txt: '텍스트 문서', csv: 'CSV 파일', pdf: 'PDF 문서', hwp: '한글 문서', hwpx: '한글 문서', doc: 'Word 문서', docx: 'Word 문서',
  xls: 'Excel 워크시트', xlsx: 'Excel 워크시트', png: 'PNG 이미지', jpg: 'JPG 이미지', jpeg: 'JPG 이미지', webp: 'WebP 이미지',
};
const typeName = (document: DocRecord) => TYPE_NAMES[document.extension.toLowerCase()] ?? `${document.extension.toUpperCase()} 파일`;
const sizeLabel = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.ceil(bytes / 1024)).toLocaleString('ko-KR')}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`);
const DRAG_TYPE = 'application/x-buddy-document';

/** Object URLs for stored files, made once per file and kept while the page is open. */
const urls = new WeakMap<Blob, string>();
function objectUrl(blob: Blob): string {
  let url = urls.get(blob);
  if (!url) { url = URL.createObjectURL(blob); urls.set(blob, url); }
  return url;
}

function ItemMenu({ label, items }: { label: string; items: { id: string; label: string; icon: IconName; run: () => void }[] }) {
  return (
    <Dropdown>
      <Button isIconOnly size="sm" variant="ghost" aria-label={label} className="size-8 w-8 shrink-0"><Icon name="more" size={16} className="rotate-90" /></Button>
      <Dropdown.Popover placement="bottom end" className="min-w-[200px]">
        <Dropdown.Menu aria-label={label} onAction={key => items.find(item => item.id === key)?.run()}>
          {items.map(item => <Dropdown.Item key={item.id} id={item.id} textValue={item.label}><Icon name={item.icon} size={16} className="text-muted" />{item.label}</Dropdown.Item>)}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

/** What a file looks like before it is opened: the image, the first lines, or its type mark. */
function Thumbnail({ document }: { document: DocRecord }) {
  const kind = previewKind(document.extension);
  if (kind === 'image' && document.blob) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={objectUrl(document.blob)} alt="" className="size-full object-cover" />;
  }
  if ((kind === 'text' || kind === 'table') && document.text) {
    return <pre aria-hidden="true" className="size-full overflow-hidden whitespace-pre-wrap bg-surface p-3 font-sans text-[9px] leading-[1.5] text-foreground/60">{document.text.slice(0, 320)}</pre>;
  }
  return <span className="grid size-full place-items-center"><FileGlyph extension={document.extension} size={48} /></span>;
}

export function DocumentsView() {
  const { data, uploadFiles, openCase, createFolder, renameFolder, renameDocument, moveDocuments, logDownload, docTarget, clearDocTarget, setView, openWork } = useWorkspace();
  const [place, setPlace] = useState<Place>({ kind: 'folder', id: null });
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [showOld, setShowOld] = useState(false);
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [details, setDetails] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const folderById = useMemo(() => new Map(data.folders.map(folder => [folder.id, folder])), [data.folders]);
  const childrenOf = (id: string | null) => data.folders.filter(folder => folder.parentId === id).sort((a, b) => Number(b.id === INBOX_FOLDER_ID) - Number(a.id === INBOX_FOLDER_ID) || a.name.localeCompare(b.name, 'ko'));
  const descendants = (id: string): string[] => [id, ...data.folders.filter(folder => folder.parentId === id).flatMap(child => descendants(child.id))];
  const pathOf = (id: string | null): Folder[] => { const out: Folder[] = []; let cursor = id ? folderById.get(id) : undefined; while (cursor) { out.unshift(cursor); cursor = cursor.parentId ? folderById.get(cursor.parentId) : undefined; } return out; };

  // Opened from search, chat or a work page: go to that folder and select the file.
  const [seenTarget, setSeenTarget] = useState<DocTarget | null>(null);
  if (docTarget && docTarget !== seenTarget) {
    setSeenTarget(docTarget);
    const document = docTarget.documentId ? data.documents.find(item => item.id === docTarget.documentId) : undefined;
    const folderId = document ? document.folderId : docTarget.folderId ?? null;
    setPlace({ kind: 'folder', id: folderId });
    setSelected(document ? document.id : null);
    setQuery(''); setType('all');
    setExpanded(previous => new Set([...previous, ...pathOf(folderId).map(folder => folder.id)]));
  }
  useEffect(() => { if (docTarget) clearDocTarget(); }, [docTarget, clearDocTarget]);

  const folderId = place.kind === 'folder' ? place.id : null;
  const current = folderId ? folderById.get(folderId) ?? null : null;
  const go = (id: string | null) => {
    setPlace({ kind: 'folder', id }); setSelected(null); setQuery('');
    setExpanded(previous => new Set([...previous, ...pathOf(id).map(folder => folder.id)]));
  };
  const visible = (document: DocRecord) => (showOld || document.isLatest) && (type === 'all' || TYPE_FILTERS.find(item => item.id === type)?.extensions.includes(document.extension.toLowerCase()));
  const search = query.trim().toLowerCase();
  const scope = current ? new Set(descendants(current.id)) : null;
  const folders = search || place.kind === 'recent' ? [] : childrenOf(folderId);
  const files = (search
    ? data.documents.filter(document => visible(document) && (!scope || (document.folderId !== null && scope.has(document.folderId))) && `${document.name} ${DOC_KIND_LABELS[document.kind]}`.toLowerCase().includes(search))
    : place.kind === 'recent'
      ? data.documents.filter(visible).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 24)
      : data.documents.filter(document => visible(document) && document.folderId === folderId).sort((a, b) => a.name.localeCompare(b.name, 'ko') || b.version - a.version));
  const selectedFile = files.find(document => document.id === selected) ?? null;
  const selectedFolder = folders.find(folder => `folder:${folder.id}` === selected) ?? null;
  const countIn = (id: string) => { const ids = new Set(descendants(id)); return data.documents.filter(document => document.isLatest && document.folderId && ids.has(document.folderId)).length; };
  const inboxCount = data.documents.filter(document => document.isLatest && document.folderId === INBOX_FOLDER_ID).length;
  const versionsOf = (document: DocRecord) => data.documents.filter(item => item.name === document.name && item.folderId === document.folderId && item.caseId === document.caseId).sort((a, b) => b.version - a.version);
  const preview = data.documents.find(document => document.id === previewId) ?? null;
  const upload = (list: FileList | File[] | null, target: string | null = folderId) => { if (list?.length) void uploadFiles([...list], { folderId: target, workId: folderById.get(target ?? '')?.workId ?? null }); };

  const downloadFolder = async (folder: Folder) => {
    const ids = new Set(descendants(folder.id));
    const documents = data.documents.filter(document => document.isLatest && document.folderId && ids.has(document.folderId));
    if (!documents.length) { toast.danger('내려받을 파일이 없어요.'); return; }
    const base = pathOf(folder.id).length - 1;
    const entries = await Promise.all(documents.map(async document => ({
      path: [...pathOf(document.folderId).slice(base).map(item => item.name), document.name].join('/'),
      data: new Uint8Array(await documentBlob(document).arrayBuffer()), date: new Date(document.createdAt),
    })));
    downloadBlob(`${folder.name}.zip`, new Blob([buildZip(entries) as BlobPart], { type: 'application/zip' }));
    logDownload(folder.id, `폴더 내려받기 ${documents.length}건`);
    toast.success(`'${folder.name}' 폴더를 zip으로 내려받았어요.`);
  };

  const isCoarse = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const clickFile = (document: DocRecord) => { if (isCoarse()) setPreviewId(document.id); else setSelected(document.id); };
  const clickFolder = (folder: Folder) => { if (isCoarse()) go(folder.id); else setSelected(`folder:${folder.id}`); };
  const fileMenu = (document: DocRecord) => [
    { id: 'open', label: '열기', icon: 'file' as IconName, run: () => setPreviewId(document.id) },
    { id: 'download', label: '내려받기', icon: 'download' as IconName, run: () => { downloadDocument(document); logDownload(document.id, '파일 내려받기'); } },
    ...(document.caseId ? [{ id: 'case', label: `신청 건 ${document.caseId}`, icon: 'award' as IconName, run: () => openCase(document.caseId!) }] : [
      { id: 'rename', label: '이름 바꾸기', icon: 'edit' as IconName, run: () => setNaming({ mode: 'file', id: document.id, name: document.name.replace(/\.[^.]+$/, '') }) },
      { id: 'move', label: '이동', icon: 'move' as IconName, run: () => setMovingId(document.id) },
    ]),
  ];
  const folderMenu = (folder: Folder) => [
    { id: 'open', label: '열기', icon: 'folder' as IconName, run: () => go(folder.id) },
    { id: 'zip', label: '폴더 내려받기 (zip)', icon: 'download' as IconName, run: () => void downloadFolder(folder) },
    ...(folder.id !== INBOX_FOLDER_ID ? [{ id: 'rename', label: '이름 바꾸기', icon: 'edit' as IconName, run: () => setNaming({ mode: 'folder', id: folder.id, name: folder.name }) }] : []),
    ...(folder.workId && folder.parentId === null ? [{ id: 'work', label: '업무 열기', icon: 'board' as IconName, run: () => { setView('tasks'); openWork(folder.workId); } }] : []),
  ];

  // Dragging a file card onto a folder moves it; dragging from the desktop uploads.
  const dragFile = (event: DragEvent, document: DocRecord) => { event.dataTransfer.setData(DRAG_TYPE, document.id); event.dataTransfer.effectAllowed = 'move'; };
  const folderDrop = (id: string | null) => ({
    onDragOver: (event: DragEvent) => { event.preventDefault(); event.stopPropagation(); setDropFolder(id ?? 'root'); },
    onDragLeave: () => setDropFolder(null),
    onDrop: (event: DragEvent) => {
      event.preventDefault(); event.stopPropagation(); setDropFolder(null); setDragging(false);
      const documentId = event.dataTransfer.getData(DRAG_TYPE);
      if (documentId) void moveDocuments([{ documentId, folderId: id }]).then(result => { if (!result.ok) toast.danger(result.error); });
      else upload(event.dataTransfer.files, id);
    },
  });

  const title = place.kind === 'recent' ? '최근 문서' : null;
  const railItem = (active: boolean) => `flex h-9 w-full items-center gap-2.5 rounded-full px-3 text-left text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${active ? 'bg-stat text-accent' : 'text-foreground/80 hover:bg-block'}`;

  return (
    <div data-view="documents" className="flex flex-col overflow-hidden rounded-3xl bg-surface shadow-soft md:h-[calc(100dvh-72px)]">
      <input ref={fileInput} type="file" multiple hidden onChange={event => { upload(event.target.files); event.target.value = ''; }} />

      {/* Search bar */}
      <div className="flex items-center gap-2 p-3">
        <label className="relative min-w-0 flex-1">
          <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-[15px] text-muted" />
          <input aria-label="문서 검색" type="search" placeholder={current ? `${current.name}에서 검색` : '드라이브에서 검색'} value={query} onChange={event => { setQuery(event.target.value); setSelected(null); }}
            className="h-12 w-full rounded-full border border-transparent bg-block pl-12 pr-4 text-[15px] outline-none transition-colors placeholder:text-muted focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20" />
        </label>
        <Segmented label="보기" value={layout} onChange={setLayout} options={[{ id: 'grid', label: '카드' }, { id: 'list', label: '목록' }]} />
        <Button isIconOnly variant={details ? 'secondary' : 'ghost'} aria-label="세부 정보" aria-pressed={details} className="hidden xl:inline-flex" onPress={() => setDetails(!details)}><Icon name="details" size={18} /></Button>
      </div>

      <div className="flex min-h-0 flex-1 border-t border-border">
        {/* Places and folders */}
        <nav aria-label="위치" className="hidden w-60 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-3 md:flex">
          <div className="mb-2 flex gap-2">
            <Button variant="primary" className="flex-1" onPress={() => fileInput.current?.click()}><Icon name="upload" size={16} />올리기</Button>
            <Button isIconOnly variant="outline" aria-label="새 폴더" isDisabled={place.kind !== 'folder'} onPress={() => setNaming({ mode: 'folder-new' })}><Icon name="newfolder" size={18} /></Button>
          </div>
          <button type="button" {...folderDrop(null)} onClick={() => go(null)} className={`${railItem(place.kind === 'folder' && folderId === null)} ${dropFolder === 'root' ? 'ring-2 ring-accent' : ''}`}><Icon name="database" size={16} />내 드라이브</button>
          <button type="button" {...folderDrop(INBOX_FOLDER_ID)} onClick={() => go(INBOX_FOLDER_ID)} className={`${railItem(folderId === INBOX_FOLDER_ID)} ${dropFolder === INBOX_FOLDER_ID ? 'ring-2 ring-accent' : ''}`}>
            <Icon name="inbox" size={16} /><span className="flex-1">받은 문서함</span>{inboxCount > 0 && <span className="tabular text-xs font-semibold text-accent">{inboxCount}</span>}
          </button>
          <button type="button" onClick={() => { setPlace({ kind: 'recent' }); setSelected(null); setQuery(''); }} className={railItem(place.kind === 'recent')}><Icon name="clock" size={16} />최근 문서</button>
          <span className="mt-4 px-3 pb-1 text-xs font-medium text-muted">폴더</span>
          {childrenOf(null).filter(folder => folder.id !== INBOX_FOLDER_ID).map(folder => (
            <Tree key={folder.id} folder={folder} depth={0} folderId={folderId} expanded={expanded} childrenOf={childrenOf} dropFolder={dropFolder} folderDrop={folderDrop}
              onToggle={id => setExpanded(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; })} onOpen={go} />
          ))}
        </nav>

        {/* Content */}
        <section aria-label="항목"
          onDragOver={event => { event.preventDefault(); if (!event.dataTransfer.types.includes(DRAG_TYPE)) setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={event => { event.preventDefault(); setDragging(false); if (!event.dataTransfer.getData(DRAG_TYPE)) upload(event.dataTransfer.files); }}
          onClick={event => { if (event.target === event.currentTarget) setSelected(null); }}
          className={`flex min-w-0 flex-1 flex-col overflow-y-auto ${dragging ? 'bg-stat/60 ring-2 ring-inset ring-accent/40' : ''}`}>
          {/* Breadcrumb */}
          <div className="flex min-h-14 flex-wrap items-center gap-1 px-4 pt-2">
            {title ? <h1 className="px-2 text-xl font-medium">{title}</h1> : <>
              <button type="button" onClick={() => go(null)} className={`rounded-full px-2.5 py-1 text-xl outline-none transition-colors hover:bg-block focus-visible:ring-2 focus-visible:ring-accent ${current ? 'text-muted' : 'font-medium'}`}>내 드라이브</button>
              {pathOf(folderId).map((folder, index, list) => (
                <span key={folder.id} className="flex min-w-0 items-center gap-1">
                  <Icon name="chevron" size={14} className="text-muted" />
                  <button type="button" onClick={() => go(folder.id)} className={`max-w-64 truncate rounded-full px-2.5 py-1 text-xl outline-none transition-colors hover:bg-block focus-visible:ring-2 focus-visible:ring-accent ${index === list.length - 1 ? 'font-medium' : 'text-muted'}`}>{folder.name}</button>
                </span>
              ))}
              {current && <ItemMenu label={`${current.name} 메뉴`} items={folderMenu(current).filter(item => item.id !== 'open')} />}
            </>}
            <div className="ml-auto flex items-center gap-1 md:hidden">
              <Button isIconOnly size="sm" variant="ghost" aria-label="새 폴더" isDisabled={place.kind !== 'folder'} onPress={() => setNaming({ mode: 'folder-new' })}><Icon name="newfolder" size={18} /></Button>
              <Button size="sm" variant="primary" onPress={() => fileInput.current?.click()}><Icon name="upload" size={16} />올리기</Button>
            </div>
          </div>

          {/* Filter chips */}
          <div className="flex flex-wrap items-center gap-2 px-6 pb-3">
            <Dropdown>
              <Button size="sm" variant={type === 'all' ? 'outline' : 'secondary'}>{type === 'all' ? '유형' : TYPE_FILTERS.find(item => item.id === type)?.label}<Icon name="chevron" size={14} className="rotate-90" /></Button>
              <Dropdown.Popover placement="bottom start">
                <Dropdown.Menu aria-label="유형" selectionMode="single" selectedKeys={new Set([type])} onAction={key => setType(key as TypeFilter)}>
                  {TYPE_FILTERS.map(item => <Dropdown.Item key={item.id} id={item.id} textValue={item.label}>{item.label}<Dropdown.ItemIndicator /></Dropdown.Item>)}
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown>
            <Checkbox label="이전 버전" checked={showOld} onChange={setShowOld} />
            {folderId === INBOX_FOLDER_ID && files.length > 0 && <Button size="sm" variant="secondary" className="ml-auto" onPress={() => setOrganizing(true)}><Icon name="move" size={16} />AI로 정리</Button>}
          </div>

          <div className="flex-1 px-6 pb-6" onClick={event => { if (event.target === event.currentTarget) setSelected(null); }}>
            {!folders.length && !files.length && (
              search || type !== 'all' || place.kind === 'recent'
                ? <p className="grid min-h-60 place-items-center text-sm text-muted">{search ? '검색 결과 없음' : '문서가 없어요'}</p>
                : <button type="button" onClick={() => fileInput.current?.click()} className="flex min-h-60 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border text-sm text-muted outline-none transition-colors hover:border-accent/50 hover:text-foreground focus-visible:border-accent">
                    <Icon name="upload" size={18} /><span>파일을 끌어다 놓거나 눌러서 올리기</span>
                  </button>
            )}

            {folders.length > 0 && (
              <>
                <h2 className="mb-2 text-[13px] font-medium text-muted">폴더</h2>
                <ul className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
                  {folders.map(folder => {
                    const id = `folder:${folder.id}`;
                    return (
                      <li key={folder.id} {...folderDrop(folder.id)}
                        className={`flex h-12 items-center gap-1 rounded-xl pl-3 pr-1 transition-colors ${selected === id ? 'bg-stat' : 'bg-block hover:bg-block-strong'} ${dropFolder === folder.id ? 'ring-2 ring-accent' : ''}`}>
                        <button type="button" aria-pressed={selected === id} onClick={() => clickFolder(folder)} onDoubleClick={() => go(folder.id)} onKeyDown={event => { if (event.key === 'Enter') go(folder.id); }}
                          className="flex h-full min-w-0 flex-1 items-center gap-3 text-left text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-accent">
                          {folder.id === INBOX_FOLDER_ID ? <Icon name="inbox" size={18} className="text-muted" /> : <FolderGlyph size={20} />}
                          <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                          <span className="tabular text-xs text-muted">{countIn(folder.id)}</span>
                        </button>
                        <ItemMenu label={`${folder.name} 메뉴`} items={folderMenu(folder)} />
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {files.length > 0 && (
              <>
                {place.kind === 'folder' && <h2 className="mb-2 text-[13px] font-medium text-muted">파일</h2>}
                {layout === 'grid' ? (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
                    {files.map(document => (
                      <li key={document.id} draggable={!document.caseId} onDragStart={event => dragFile(event, document)}
                        className={`flex flex-col gap-2 rounded-xl p-2 transition-colors ${selected === document.id ? 'bg-stat' : 'bg-block hover:bg-block-strong'} ${document.isLatest ? '' : 'opacity-70'}`}>
                        <div className="flex h-8 items-center gap-2 pl-1">
                          <FileGlyph extension={document.extension} size={20} />
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={document.name}>{document.name}</span>
                          <ItemMenu label={`${document.name} 메뉴`} items={fileMenu(document)} />
                        </div>
                        <button type="button" aria-label={`${document.name} 선택`} aria-pressed={selected === document.id} onClick={() => clickFile(document)} onDoubleClick={() => setPreviewId(document.id)} onKeyDown={event => { if (event.key === 'Enter') setPreviewId(document.id); }}
                          className="h-32 overflow-hidden rounded-lg bg-surface text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"><Thumbnail document={document} /></button>
                        <span className="tabular flex items-center gap-1 px-1 pb-0.5 text-xs text-muted">
                          <span className="min-w-0 flex-1 truncate">{search || place.kind === 'recent' ? pathOf(document.folderId).at(-1)?.name ?? '내 드라이브' : formatDateTime(document.createdAt)}</span>
                          {(document.version > 1 || !document.isLatest) && <span className="shrink-0">v{document.version}{document.isLatest ? '' : ' 이전'}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <table className="w-full table-fixed text-[13px]">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted">
                        <th className="px-2 py-2 font-medium">이름</th>
                        <th className="hidden w-32 px-2 py-2 font-medium sm:table-cell">{search || place.kind === 'recent' ? '위치' : '올린 사람'}</th>
                        <th className="hidden w-28 px-2 py-2 font-medium md:table-cell">올린 날짜</th>
                        <th className="w-20 px-2 py-2 text-right font-medium">크기</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody>
                      {files.map(document => (
                        <tr key={document.id} aria-selected={selected === document.id} tabIndex={0} draggable={!document.caseId} onDragStart={event => dragFile(event, document)}
                          onClick={() => clickFile(document)} onDoubleClick={() => setPreviewId(document.id)} onKeyDown={event => { if (event.key === 'Enter') setPreviewId(document.id); }}
                          className={`cursor-default border-b border-border/60 outline-none transition-colors ${selected === document.id ? 'bg-stat' : 'hover:bg-block'} focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent`}>
                          <td className="px-2 py-2"><span className="flex min-w-0 items-center gap-2.5"><FileGlyph extension={document.extension} size={24} /><span className={`truncate font-medium ${document.isLatest ? '' : 'text-muted'}`}>{document.name}</span>{(document.version > 1 || !document.isLatest) && <span className="tabular shrink-0 text-xs text-muted">v{document.version}{document.isLatest ? '' : ' 이전'}</span>}</span></td>
                          <td className="hidden truncate px-2 py-2 text-muted sm:table-cell">{search || place.kind === 'recent' ? pathOf(document.folderId).at(-1)?.name ?? '내 드라이브' : roleInfo(document.uploadedBy).label}</td>
                          <td className="tabular hidden whitespace-nowrap px-2 py-2 text-muted md:table-cell">{formatDateTime(document.createdAt)}</td>
                          <td className="tabular whitespace-nowrap px-2 py-2 text-right text-muted">{sizeLabel(document.bytes)}</td>
                          <td className="py-1" onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}><ItemMenu label={`${document.name} 메뉴`} items={fileMenu(document)} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}
          </div>
        </section>

        {/* Details */}
        {details && (
          <aside aria-label="세부 정보" className="hidden w-72 shrink-0 overflow-y-auto border-l border-border p-5 xl:block">
            {selectedFile ? (
              <FileDetails document={selectedFile} versions={versionsOf(selectedFile)} path={['내 드라이브', ...pathOf(selectedFile.folderId).map(folder => folder.name)].join(' / ')}
                onOpen={() => setPreviewId(selectedFile.id)} onSelect={setSelected} onOpenCase={openCase} onDownload={() => { downloadDocument(selectedFile); logDownload(selectedFile.id, '파일 내려받기'); }} />
            ) : (
              <div className="flex flex-col items-center gap-3 pt-6 text-center">
                <FolderGlyph size={64} open />
                <strong className="text-sm">{selectedFolder?.name ?? current?.name ?? (place.kind === 'recent' ? '최근 문서' : '내 드라이브')}</strong>
                <span className="tabular text-xs text-muted">{selectedFolder ? `파일 ${countIn(selectedFolder.id)}개` : `폴더 ${folders.length}개 · 파일 ${files.length}개`}</span>
                {(selectedFolder ?? current) && <Button size="sm" variant="outline" onPress={() => void downloadFolder((selectedFolder ?? current)!)}><Icon name="download" size={16} />폴더 내려받기</Button>}
              </div>
            )}
          </aside>
        )}
      </div>

      <div className="tabular flex h-9 shrink-0 items-center gap-4 border-t border-border px-5 text-xs text-muted">
        <span>폴더 {folders.length}개 · 파일 {files.length}개</span>
        <span className="ml-auto hidden sm:inline">이 브라우저에만 저장 · 합성자료</span>
      </div>

      <NameDialog naming={naming} onClose={() => setNaming(null)} onSubmit={async name => {
        if (!naming) return;
        const result = naming.mode === 'folder-new' ? await createFolder(name, folderId) : naming.mode === 'folder' ? await renameFolder(naming.id, name) : await renameDocument(naming.id, name);
        if (result.ok) setNaming(null); else toast.danger(result.error);
      }} />
      <MoveDialog document={data.documents.find(document => document.id === movingId) ?? null} folders={data.folders} onClose={() => setMovingId(null)}
        onMove={async target => { if (!movingId) return; const result = await moveDocuments([{ documentId: movingId, folderId: target }]); if (result.ok) setMovingId(null); else toast.danger(result.error); }} />
      {organizing && <OrganizeDialog onClose={() => setOrganizing(false)} />}
      <DocumentViewer document={preview} versions={preview ? versionsOf(preview) : []} onClose={() => setPreviewId(null)} onSelect={setPreviewId}
        onOpenCase={id => { setPreviewId(null); openCase(id); }} onDownload={document => { downloadDocument(document); logDownload(document.id, '파일 내려받기'); }} />
    </div>
  );
}

function Tree({ folder, depth, folderId, expanded, childrenOf, dropFolder, folderDrop, onToggle, onOpen }: {
  folder: Folder; depth: number; folderId: string | null; expanded: Set<string>; childrenOf: (id: string | null) => Folder[]; dropFolder: string | null;
  folderDrop: (id: string | null) => { onDragOver: (event: DragEvent) => void; onDragLeave: () => void; onDrop: (event: DragEvent) => void }; onToggle: (id: string) => void; onOpen: (id: string) => void;
}) {
  const children = childrenOf(folder.id);
  const isOpen = expanded.has(folder.id);
  const active = folderId === folder.id;
  return (
    <>
      <div {...folderDrop(folder.id)} className={`flex h-9 items-center gap-0.5 rounded-full pr-3 text-[13px] font-medium transition-colors ${active ? 'bg-stat text-accent' : 'text-foreground/80 hover:bg-block'} ${dropFolder === folder.id ? 'ring-2 ring-accent' : ''}`} style={{ paddingLeft: 4 + depth * 14 }}>
        <button type="button" aria-label={isOpen ? `${folder.name} 접기` : `${folder.name} 펼치기`} onClick={() => onToggle(folder.id)} className={`grid size-6 shrink-0 place-items-center rounded-full text-muted outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-accent ${children.length ? '' : 'invisible'}`}>
          <Icon name="chevron" size={14} className={isOpen ? 'rotate-90' : ''} />
        </button>
        <button type="button" aria-current={active ? 'true' : undefined} onClick={() => onOpen(folder.id)} className="flex h-full min-w-0 flex-1 items-center gap-2 text-left outline-none">
          <FolderGlyph size={16} open={active} /><span className="truncate">{folder.name}</span>
        </button>
      </div>
      {isOpen && children.map(child => <Tree key={child.id} folder={child} depth={depth + 1} folderId={folderId} expanded={expanded} childrenOf={childrenOf} dropFolder={dropFolder} folderDrop={folderDrop} onToggle={onToggle} onOpen={onOpen} />)}
    </>
  );
}

function FileDetails({ document, versions, path, onOpen, onSelect, onOpenCase, onDownload }: { document: DocRecord; versions: DocRecord[]; path: string; onOpen: () => void; onSelect: (id: string) => void; onOpenCase: (id: string) => void; onDownload: () => void }) {
  const rows: [string, ReactNode][] = [
    ['유형', typeName(document)],
    ['분류', DOC_KIND_LABELS[document.kind]],
    ['크기', sizeLabel(document.bytes)],
    ['위치', path],
    ['올린 날짜', formatDateTime(document.createdAt)],
    ['올린 사람', roleInfo(document.uploadedBy).label],
    ['버전', `v${document.version}${document.isLatest ? ' (최신)' : ' (이전)'}`],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="h-36 overflow-hidden rounded-xl bg-block"><Thumbnail document={document} /></div>
      <strong className="break-all text-sm">{document.name}</strong>
      <div className="flex gap-2">
        <Button size="sm" variant="primary" className="flex-1" onPress={onOpen}>열기</Button>
        <Button size="sm" variant="outline" className="flex-1" onPress={onDownload}>내려받기</Button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[13px]">
        {rows.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted">{label}</dt><dd className="tabular min-w-0 break-words text-right">{value}</dd></div>)}
      </dl>
      <p className="rounded-xl bg-block p-3 text-xs text-muted">분류 근거 · {document.classification.reason}</p>
      {document.caseId && <Button size="sm" variant="outline" onPress={() => onOpenCase(document.caseId!)}>신청 건 {document.caseId}</Button>}
      {versions.length > 1 && (
        <div>
          <h3 className="mb-1.5 text-xs font-medium text-muted">버전</h3>
          <ul className="flex flex-col">
            {versions.map(version => (
              <li key={version.id}>
                <button type="button" onClick={() => onSelect(version.id)} className={`flex h-9 w-full items-center justify-between rounded-full px-3 text-[13px] transition-colors hover:bg-stat ${version.id === document.id ? 'font-semibold text-accent' : ''}`}>
                  <span className="tabular">v{version.version}{version.isLatest ? ' · 최신' : ''}</span><span className="tabular text-xs text-muted">{formatDateTime(version.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function NameDialog({ naming, onClose, onSubmit }: { naming: Naming | null; onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  return (
    <Dialog title={naming?.mode === 'folder-new' ? '새 폴더' : '이름 바꾸기'} open={naming !== null} onClose={onClose} size="sm">
      {naming && <NameForm key={naming.mode === 'folder-new' ? 'new' : naming.id} initial={naming.mode === 'folder-new' ? '' : naming.name} action={naming.mode === 'folder-new' ? '만들기' : '바꾸기'} onClose={onClose} onSubmit={onSubmit} />}
    </Dialog>
  );
}

function NameForm({ initial, action, onClose, onSubmit }: { initial: string; action: string; onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  const [name, setName] = useState(initial);
  return (
    <form className="flex flex-col gap-4" onSubmit={event => { event.preventDefault(); if (name.trim()) void onSubmit(name); }}>
      <input aria-label="이름" autoFocus value={name} maxLength={60} placeholder="이름" onChange={event => setName(event.target.value)} onFocus={event => event.target.select()} className={inputClass} />
      <div className="flex justify-end gap-2"><Button variant="tertiary" onPress={onClose}>취소</Button><Button type="submit" variant="primary" isDisabled={!name.trim()}>{action}</Button></div>
    </form>
  );
}

function MoveDialog({ document, folders, onClose, onMove }: { document: DocRecord | null; folders: Folder[]; onClose: () => void; onMove: (folderId: string | null) => Promise<void> }) {
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const rows: { id: string | null; name: string; depth: number }[] = [{ id: null, name: '내 드라이브', depth: 0 }];
  const walk = (parentId: string | null, depth: number) => folders.filter(folder => folder.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name, 'ko')).forEach(folder => { rows.push({ id: folder.id, name: folder.name, depth }); walk(folder.id, depth + 1); });
  walk(null, 1);
  const close = () => { setTarget(undefined); onClose(); };
  return (
    <Dialog title="이동" open={document !== null} onClose={close} size="sm"
      footer={<><Button variant="tertiary" onPress={close}>취소</Button><Button variant="primary" isDisabled={target === undefined || target === document?.folderId} onPress={() => { if (target !== undefined) void onMove(target).then(() => setTarget(undefined)); }}>여기로 이동</Button></>}>
      {document && (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 text-sm font-medium"><FileGlyph extension={document.extension} size={20} /><span className="truncate">{document.name}</span></p>
          <ul role="listbox" aria-label="옮길 폴더" className="max-h-72 overflow-y-auto rounded-xl border border-border p-1">
            {rows.map(row => {
              const here = row.id === document.folderId;
              return (
                <li key={row.id ?? 'root'} role="option" aria-selected={target === row.id}>
                  <button type="button" disabled={here} onClick={() => setTarget(row.id)} style={{ paddingLeft: 12 + row.depth * 16 }}
                    className={`flex h-9 w-full items-center gap-2 rounded-lg pr-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent disabled:text-muted ${target === row.id ? 'bg-stat font-medium text-accent' : 'enabled:hover:bg-block'}`}>
                    {row.id === null ? <Icon name="database" size={16} /> : <FolderGlyph size={16} />}<span className="min-w-0 flex-1 truncate">{row.name}</span>{here && <span className="text-xs">지금 위치</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Dialog>
  );
}

/** Inbox clean-up: the AI suggests a folder per file, a person confirms the list, then the files move. */
function OrganizeDialog({ onClose }: { onClose: () => void }) {
  const { data, moveDocuments } = useWorkspace();
  const works = data.works.map(work => ({ title: work.title, folders: data.folders.filter(folder => folder.workId === work.id).map(folder => ({ id: folder.id, name: folder.name, root: folder.parentId === null })) }));
  const inbox = data.documents.filter(document => document.isLatest && document.folderId === INBOX_FOLDER_ID);
  const suggestions = inbox.map(document => ({ document, hit: suggestAcrossWorks(document.name, document.text, works) }));
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
  const chosen = suggestions.filter(item => item.hit && !skipped.has(item.document.id));
  const pathName = (id: string) => { const names: string[] = []; let cursor = data.folders.find(folder => folder.id === id); while (cursor) { names.unshift(cursor.name); cursor = data.folders.find(folder => folder.id === cursor?.parentId); } return names.join(' / '); };
  return (
    <Dialog title="받은 문서함 정리" open onClose={onClose} size="md"
      footer={<><Button variant="tertiary" onPress={onClose}>취소</Button><Button variant="primary" isDisabled={!chosen.length} onPress={() => void moveDocuments(chosen.map(item => ({ documentId: item.document.id, folderId: item.hit!.folderId })), true).then(result => { if (result.ok) onClose(); else toast.danger(result.error); })}>{chosen.length}건 옮기기</Button></>}>
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
        {suggestions.map(({ document, hit }) => (
          <li key={document.id} className="flex items-center gap-3 px-3 py-2.5">
            <FileGlyph extension={document.extension} size={24} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{document.name}</span>
              <span className="block truncate text-xs text-muted">{hit ? <><span className="text-foreground">{pathName(hit.folderId)}</span> · {hit.reason}</> : '맞는 업무를 찾지 못했어요 · 그대로 둠'}</span>
            </span>
            {hit && <Checkbox label="옮기기" checked={!skipped.has(document.id)} onChange={on => setSkipped(previous => { const next = new Set(previous); if (on) next.delete(document.id); else next.add(document.id); return next; })} />}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** In-app viewer: text, CSV as a table, images and PDF. Other formats can only be downloaded. */
function DocumentViewer({ document, versions, onClose, onSelect, onOpenCase, onDownload }: { document: DocRecord | null; versions: DocRecord[]; onClose: () => void; onSelect: (id: string) => void; onOpenCase: (id: string) => void; onDownload: (document: DocRecord) => void }) {
  const kind = document ? previewKind(document.extension) : 'none';
  const rows = document && kind === 'table' ? parseCsv(document.text) : [];
  const caption = rows.length > 1 && rows[0].length === 1 ? rows[0][0] : null;
  const table = caption ? rows.slice(1) : rows;
  return (
    <Dialog title={document?.name ?? '문서'} open={document !== null} onClose={onClose} size="cover"
      footer={document && <>
        {document.caseId && <Button variant="outline" onPress={() => onOpenCase(document.caseId!)}>신청 건 {document.caseId}</Button>}
        <Button variant="primary" onPress={() => onDownload(document)}><Icon name="download" size={16} />내려받기</Button>
      </>}>
      {document && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
            <span className="font-medium text-foreground">{typeName(document)}</span>
            <span className="tabular">{sizeLabel(document.bytes)}</span>
            <span className="tabular">{formatDateTime(document.createdAt)} · {roleInfo(document.uploadedBy).label}</span>
            {document.synthetic && <span>합성자료</span>}
            {versions.length > 1 && (
              <span className="ml-auto"><Segmented label="버전" value={document.id} onChange={onSelect} options={versions.map(version => ({ id: version.id, label: `v${version.version}${version.isLatest ? ' 최신' : ''}` }))} /></span>
            )}
          </div>
          {kind === 'text' && <pre className="min-h-[50vh] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-surface p-6 font-sans text-[15px] leading-relaxed">{document.text}</pre>}
          {kind === 'table' && (
            <div className="max-h-[70vh] overflow-auto rounded-xl border border-border">
              {caption && <p className="border-b border-border px-4 py-2 text-[13px] text-muted">{caption}</p>}
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-block"><tr>{(table[0] ?? []).map((cell, index) => <th key={index} className="tabular border-b border-border px-4 py-2 text-left text-xs font-medium text-muted">{cell}</th>)}</tr></thead>
                <tbody>{table.slice(1).map((row, index) => <tr key={index} className="border-b border-border/60 last:border-0">{row.map((cell, cellIndex) => <td key={cellIndex} className="tabular px-4 py-2">{cell}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
          {kind === 'image' && document.blob && (
            // eslint-disable-next-line @next/next/no-img-element
            <div className="grid min-h-[50vh] place-items-center rounded-xl bg-block p-4"><img src={objectUrl(document.blob)} alt={document.name} className="max-h-[70vh] max-w-full rounded-lg" /></div>
          )}
          {kind === 'pdf' && document.blob && <iframe title={document.name} src={objectUrl(document.blob)} className="h-[72vh] w-full rounded-xl border border-border" />}
          {(kind === 'none' || ((kind === 'image' || kind === 'pdf') && !document.blob)) && (
            <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-xl bg-block text-center text-sm text-muted">
              <FileGlyph extension={document.extension} size={56} />
              <span>이 형식은 앱 안에서 열 수 없어요</span>
              <Button variant="outline" onPress={() => onDownload(document)}><Icon name="download" size={16} />내려받아서 열기</Button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
