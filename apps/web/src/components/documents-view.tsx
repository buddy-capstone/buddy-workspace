"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Button, Dropdown, toast } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import type { Folder } from '@/lib/core/types.ts';
import { DOC_KIND_LABELS, DOC_KINDS, documentBlob, downloadBlob, downloadDocument, FORMAT_GROUPS, formatGroupOf, INBOX_FOLDER_ID, type DocKind, type DocRecord, type FormatGroup } from '@/lib/documents.ts';
import { buildZip } from '@/lib/zip.ts';
import {
  DocumentViewer, FileDetails, FilterMenu, groupFiles, GroupRow, HomeView, ItemMenu, KIND_LOOK, KindDialog, KindMark, KindTag, MobilePlace, MoveDialog, NameDialog, NavButton,
  OrganizeDialog, PlaceDetails, RailHead, sizeLabel, SortHead, Thumbnail, Tree, typeName, type DropProps, type GroupBy, type Naming,
} from './documents-parts';
import { FileGlyph, FolderGlyph } from './file-glyph';
import { Checkbox, Icon, Segmented, type IconName } from './ui';
import { useWorkspace, type DocTarget } from './workspace-context';

/*
 * Drive look, Explorer bones. The left pane is a tree of places: 홈, 받은
 * 문서함, 최근 문서, then the work folders, then the five document kinds. The
 * top bar has back / forward / up and an address bar, like a file explorer.
 * Files are told apart three ways, each with its own mark: where they belong
 * (work folder, yellow folder), what they are (kind, a coloured tag and
 * icon), what format they are (the coloured sheet). Lists group rows by kind
 * by default so different kinds of files never mix. Single click selects,
 * double click opens (a tap opens on touch screens).
 */

type Place = { kind: 'home' } | { kind: 'folder'; id: string | null } | { kind: 'recent' } | { kind: 'type'; id: DocKind };
type SortKey = 'name' | 'kind' | 'date' | 'size';
const DRAG_TYPE = 'application/x-buddy-document';
const GROUP_LABELS: Record<GroupBy, string> = { kind: '종류별', format: '형식별', work: '업무별', none: '묶지 않음' };
const samePlace = (a: Place, b: Place) => a.kind === b.kind && ('id' in a ? a.id : null) === ('id' in b ? b.id : null);

export function DocumentsView() {
  const { data, uploadFiles, createFolder, renameFolder, renameDocument, moveDocuments, setDocumentKind, logDownload, docTarget, clearDocTarget, setView, openWork } = useWorkspace();
  const [place, setPlace] = useState<Place>({ kind: 'home' });
  const [back, setBack] = useState<Place[]>([]);
  const [forward, setForward] = useState<Place[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<FormatGroup | 'all'>('all');
  const [kindFilter, setKindFilter] = useState<DocKind | 'all'>('all');
  const [groupBy, setGroupBy] = useState<GroupBy>('kind');
  const [sort, setSort] = useState<{ key: SortKey; up: boolean }>({ key: 'name', up: true });
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [showOld, setShowOld] = useState(false);
  const [layout, setLayout] = useState<'list' | 'grid'>('list');
  const [details, setDetails] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [kindId, setKindId] = useState<string | null>(null);
  const [organizing, setOrganizing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const folderById = useMemo(() => new Map(data.folders.map(folder => [folder.id, folder])), [data.folders]);
  const childrenOf = (id: string | null) => data.folders.filter(folder => folder.parentId === id).sort((a, b) => Number(b.id === INBOX_FOLDER_ID) - Number(a.id === INBOX_FOLDER_ID) || a.name.localeCompare(b.name, 'ko'));
  const descendants = (id: string): string[] => [id, ...data.folders.filter(folder => folder.parentId === id).flatMap(child => descendants(child.id))];
  const pathOf = (id: string | null): Folder[] => { const out: Folder[] = []; let cursor = id ? folderById.get(id) : undefined; while (cursor) { out.unshift(cursor); cursor = cursor.parentId ? folderById.get(cursor.parentId) : undefined; } return out; };
  const workOf = (document: DocRecord) => (document.folderId === INBOX_FOLDER_ID ? '받은 문서함 (정리 전)' : pathOf(document.folderId)[0]?.name ?? '내 드라이브');
  const locationOf = (document: DocRecord) => pathOf(document.folderId).map(folder => folder.name).join(' / ') || '내 드라이브';

  const go = (next: Place) => {
    if (samePlace(next, place)) return;
    setBack(previous => [...previous, place].slice(-30)); setForward([]);
    setPlace(next); setSelected(null); setQuery('');
    if (next.kind === 'folder') setExpanded(previous => new Set([...previous, ...pathOf(next.id).map(folder => folder.id)]));
  };
  const goBack = () => { const previous = back.at(-1); if (!previous) return; setBack(back.slice(0, -1)); setForward([place, ...forward]); setPlace(previous); setSelected(null); setQuery(''); };
  const goForward = () => { const next = forward[0]; if (!next) return; setForward(forward.slice(1)); setBack([...back, place]); setPlace(next); setSelected(null); setQuery(''); };
  const parentOf = (at: Place): Place | null => (at.kind === 'home' ? null : at.kind === 'folder' && at.id ? { kind: 'folder', id: folderById.get(at.id)?.parentId ?? null } : { kind: 'home' });

  // Opened from search, chat or a work page: go to that folder and select the file.
  const [seenTarget, setSeenTarget] = useState<DocTarget | null>(null);
  if (docTarget && docTarget !== seenTarget) {
    setSeenTarget(docTarget);
    const document = docTarget.documentId ? data.documents.find(item => item.id === docTarget.documentId) : undefined;
    const target = document ? document.folderId : docTarget.folderId ?? null;
    setBack(previous => [...previous, place]); setForward([]);
    setPlace({ kind: 'folder', id: target });
    setSelected(document ? document.id : null);
    setQuery(''); setFormat('all'); setKindFilter('all');
    setExpanded(previous => new Set([...previous, ...pathOf(target).map(folder => folder.id)]));
  }
  useEffect(() => { if (docTarget) clearDocTarget(); }, [docTarget, clearDocTarget]);

  const folderId = place.kind === 'folder' ? place.id : null;
  const current = folderId ? folderById.get(folderId) ?? null : null;
  const latest = data.documents.filter(document => document.isLatest);
  const matchesFilters = (document: DocRecord) => (format === 'all' || formatGroupOf(document.extension) === format) && (kindFilter === 'all' || place.kind === 'type' || document.kind === kindFilter);
  const visible = (document: DocRecord) => (showOld || document.isLatest) && matchesFilters(document);
  const countIn = (id: string) => { const ids = new Set(descendants(id)); return latest.filter(document => document.folderId && ids.has(document.folderId) && matchesFilters(document)).length; };
  const search = query.trim().toLowerCase();
  const inScope = (document: DocRecord) => {
    if (place.kind === 'type') return document.kind === place.id;
    if (place.kind === 'folder' && current) return document.folderId !== null && descendants(current.id).includes(document.folderId);
    return true;
  };
  const folders = search || place.kind !== 'folder' ? [] : childrenOf(folderId).filter(folder => (kindFilter === 'all' && format === 'all') || countIn(folder.id) > 0);
  const listed = search
    ? data.documents.filter(document => visible(document) && inScope(document) && `${document.name} ${DOC_KIND_LABELS[document.kind]} ${typeName(document)}`.toLowerCase().includes(search))
    : place.kind === 'recent' ? data.documents.filter(visible).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30)
      : place.kind === 'type' ? data.documents.filter(document => visible(document) && document.kind === place.id)
        : place.kind === 'folder' ? data.documents.filter(document => visible(document) && document.folderId === folderId) : [];
  const files = [...listed].sort((a, b) => {
    const order = sort.key === 'name' ? a.name.localeCompare(b.name, 'ko') || b.version - a.version
      : sort.key === 'kind' ? DOC_KINDS.indexOf(a.kind) - DOC_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name, 'ko')
        : sort.key === 'date' ? a.createdAt.localeCompare(b.createdAt) : a.bytes - b.bytes;
    return sort.up ? order : -order;
  });
  const effectiveGroup: GroupBy = place.kind === 'type' && groupBy === 'kind' ? 'work' : groupBy;
  const groups = groupFiles(files, effectiveGroup, workOf);
  const selectedFile = data.documents.find(document => document.id === selected) ?? null;
  const selectedFolder = selected?.startsWith('folder:') ? folderById.get(selected.slice(7)) ?? null : null;
  const inboxCount = latest.filter(document => document.folderId === INBOX_FOLDER_ID).length;
  const kindCount = (kind: DocKind) => latest.filter(document => document.kind === kind).length;
  const versionsOf = (document: DocRecord) => data.documents.filter(item => item.name === document.name && item.folderId === document.folderId).sort((a, b) => b.version - a.version);
  const preview = data.documents.find(document => document.id === previewId) ?? null;
  const canAddHere = place.kind === 'folder';
  const upload = (list: FileList | File[] | null, target: string | null = canAddHere ? folderId : INBOX_FOLDER_ID) => { if (list?.length) void uploadFiles([...list], { folderId: target, workId: folderById.get(target ?? '')?.workId ?? null }); };

  const downloadFolder = async (folder: Folder) => {
    const ids = new Set(descendants(folder.id));
    const documents = latest.filter(document => document.folderId && ids.has(document.folderId));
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
  const openFolder = (folder: Folder) => go({ kind: 'folder', id: folder.id });
  const clickFile = (document: DocRecord) => { if (isCoarse()) setPreviewId(document.id); else setSelected(document.id); };
  const clickFolder = (folder: Folder) => { if (isCoarse()) openFolder(folder); else setSelected(`folder:${folder.id}`); };
  const fileMenu = (document: DocRecord) => [
    { id: 'open', label: '열기', icon: 'file' as IconName, run: () => setPreviewId(document.id) },
    { id: 'download', label: '내려받기', icon: 'download' as IconName, run: () => { downloadDocument(document); logDownload(document.id, '파일 내려받기'); } },
    { id: 'kind', label: '종류 바꾸기', icon: 'tag' as IconName, run: () => setKindId(document.id) },
    { id: 'rename', label: '이름 바꾸기', icon: 'edit' as IconName, run: () => setNaming({ mode: 'file', id: document.id, name: document.name.replace(/\.[^.]+$/, '') }) },
    { id: 'move', label: '이동', icon: 'move' as IconName, run: () => setMovingId(document.id) },
    ...(place.kind !== 'folder' || search ? [{ id: 'reveal', label: '파일 위치 열기', icon: 'folder' as IconName, run: () => { go({ kind: 'folder', id: document.folderId }); setSelected(document.id); } }] : []),
  ];
  const folderMenu = (folder: Folder) => [
    { id: 'open', label: '열기', icon: 'folder' as IconName, run: () => openFolder(folder) },
    { id: 'zip', label: '폴더 내려받기 (zip)', icon: 'download' as IconName, run: () => void downloadFolder(folder) },
    ...(folder.id !== INBOX_FOLDER_ID ? [{ id: 'rename', label: '이름 바꾸기', icon: 'edit' as IconName, run: () => setNaming({ mode: 'folder', id: folder.id, name: folder.name }) }] : []),
    ...(folder.workId && folder.parentId === null ? [{ id: 'work', label: '업무 열기', icon: 'board' as IconName, run: () => { setView('tasks'); openWork(folder.workId); } }] : []),
  ];

  // Dragging a file onto a folder moves it; dragging from the desktop uploads.
  const dragFile = (event: DragEvent, document: DocRecord) => { event.dataTransfer.setData(DRAG_TYPE, document.id); event.dataTransfer.effectAllowed = 'move'; };
  const folderDrop = (id: string | null): DropProps => ({
    onDragOver: event => { event.preventDefault(); event.stopPropagation(); setDropFolder(id ?? 'root'); },
    onDragLeave: () => setDropFolder(null),
    onDrop: event => {
      event.preventDefault(); event.stopPropagation(); setDropFolder(null); setDragging(false);
      const documentId = event.dataTransfer.getData(DRAG_TYPE);
      if (documentId) void moveDocuments([{ documentId, folderId: id }]).then(result => { if (!result.ok) toast.danger(result.error); });
      else upload(event.dataTransfer.files, id);
    },
  });

  const placeTitle = place.kind === 'home' ? '홈' : place.kind === 'recent' ? '최근 문서' : place.kind === 'type' ? DOC_KIND_LABELS[place.id] : current?.name ?? '내 드라이브';
  const crumbs: { label: string; to: Place | null; icon?: ReactNode }[] = place.kind === 'home' ? [{ label: '홈', to: null, icon: <Icon name="home" size={16} className="text-muted" /> }]
    : place.kind === 'recent' ? [{ label: '최근 문서', to: null, icon: <Icon name="clock" size={16} className="text-muted" /> }]
      : place.kind === 'type' ? [{ label: '문서 종류', to: { kind: 'home' }, icon: <Icon name="tag" size={16} className="text-muted" /> }, { label: DOC_KIND_LABELS[place.id], to: null }]
        : [{ label: '내 드라이브', to: folderId ? { kind: 'folder', id: null } : null, icon: <Icon name="database" size={16} className="text-muted" /> }, ...pathOf(folderId).map((folder, index, list) => ({ label: folder.name, to: index === list.length - 1 ? null : { kind: 'folder' as const, id: folder.id } }))];
  const railItem = (active: boolean) => `flex h-9 w-full shrink-0 items-center gap-2.5 rounded-md px-3 text-left text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${active ? 'bg-[var(--toss-blue-50)] text-[var(--blue-strong)]' : 'text-foreground/80 hover:bg-block'}`;
  const showHome = place.kind === 'home' && !search;
  const toggleSort = (key: SortKey) => setSort(previous => ({ key, up: previous.key === key ? !previous.up : key !== 'date' }));
  const itemCount = folders.length + files.length;
  const up = parentOf(place);
  const detailFolder = selectedFolder ?? current;
  const detailDocuments = detailFolder ? latest.filter(document => document.folderId && descendants(detailFolder.id).includes(document.folderId))
    : place.kind === 'type' ? latest.filter(document => document.kind === place.id) : latest;
  const rowClass = (active: boolean) => `cursor-default border-b border-border outline-none transition-colors focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent ${active ? 'bg-[var(--toss-blue-50)]' : 'hover:bg-block'}`;
  const stop = { onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(), onDoubleClick: (event: { stopPropagation: () => void }) => event.stopPropagation() };

  return (
    <div data-view="documents" className="flex flex-col overflow-hidden ios-card md:h-[calc(100dvh-72px)]">
      <input ref={fileInput} type="file" multiple hidden onChange={event => { upload(event.target.files); event.target.value = ''; }} />

      {/* Explorer bar: back, forward, up, address, search */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-3 py-2.5">
        <div className="flex items-center">
          <NavButton label="뒤로" icon="back" disabled={!back.length} onPress={goBack} />
          <NavButton label="앞으로" icon="back" flip disabled={!forward.length} onPress={goForward} />
          <NavButton label="상위 폴더" icon="up" disabled={!up} onPress={() => { if (up) go(up); }} />
        </div>
        <nav aria-label="주소" className="flex h-9 min-w-0 flex-1 items-center gap-0.5 overflow-x-auto rounded-md border border-[var(--line)] bg-surface px-2 [scrollbar-width:none]">
          {crumbs.map((crumb, index) => (
            <span key={`${crumb.label}-${index}`} className="flex shrink-0 items-center gap-0.5">
              {index > 0 && <Icon name="chevron" size={14} className="text-muted" />}
              <button type="button" disabled={!crumb.to} onClick={() => { if (crumb.to) go(crumb.to); }} {...(crumb.to?.kind === 'folder' ? folderDrop(crumb.to.id) : {})}
                className={`flex h-7 max-w-56 items-center gap-1.5 truncate rounded px-1.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-accent ${crumb.to ? 'text-muted enabled:hover:bg-block enabled:hover:text-foreground' : 'font-semibold text-foreground'}`}>
                {crumb.icon}{crumb.label}
              </button>
            </span>
          ))}
        </nav>
        <label className="relative w-full sm:w-72">
          <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-[10px] text-muted" />
          <input aria-label="문서 검색" type="search" placeholder={`${place.kind === 'home' ? '드라이브' : placeTitle}에서 검색`} value={query} onChange={event => { setQuery(event.target.value); setSelected(null); }}
            className="h-9 w-full rounded-md border border-[var(--line)] bg-surface pl-9 pr-3 text-[13px] outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20" />
        </label>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Places: quick spots, work folders, document kinds */}
        <nav aria-label="위치" className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-[var(--line)] p-3 md:flex">
          <Dropdown>
            <Button variant="outline" className="mb-3 h-11 w-fit shrink-0 justify-start gap-2 pl-3 pr-5 shadow-[var(--shadow-soft)]"><Icon name="plus" size={18} />새로 만들기</Button>
            <Dropdown.Popover placement="bottom start" className="min-w-[220px]">
              <Dropdown.Menu aria-label="새로 만들기" onAction={key => { if (key === 'upload') fileInput.current?.click(); if (key === 'folder') { if (!canAddHere) go({ kind: 'folder', id: null }); setNaming({ mode: 'folder-new' }); } }}>
                <Dropdown.Item id="upload" textValue="파일 올리기"><Icon name="upload" size={16} className="text-muted" />파일 올리기{!canAddHere && <span className="ml-auto pl-3 text-xs text-muted">받은 문서함으로</span>}</Dropdown.Item>
                <Dropdown.Item id="folder" textValue="새 폴더"><Icon name="newfolder" size={16} className="text-muted" />새 폴더</Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
          <button type="button" onClick={() => go({ kind: 'home' })} className={railItem(place.kind === 'home')}><Icon name="home" size={16} />홈</button>
          <button type="button" {...folderDrop(INBOX_FOLDER_ID)} onClick={() => go({ kind: 'folder', id: INBOX_FOLDER_ID })} className={`${railItem(folderId === INBOX_FOLDER_ID)} ${dropFolder === INBOX_FOLDER_ID ? 'ring-2 ring-accent' : ''}`}>
            <Icon name="inbox" size={16} /><span className="flex-1">받은 문서함</span>{inboxCount > 0 && <span className="tabular rounded bg-[var(--toss-blue-50)] px-1.5 text-xs font-semibold text-[var(--blue-strong)]">{inboxCount}</span>}
          </button>
          <button type="button" onClick={() => go({ kind: 'recent' })} className={railItem(place.kind === 'recent')}><Icon name="clock" size={16} />최근 문서</button>

          <RailHead>업무 폴더</RailHead>
          <button type="button" {...folderDrop(null)} onClick={() => go({ kind: 'folder', id: null })} className={`${railItem(place.kind === 'folder' && folderId === null)} ${dropFolder === 'root' ? 'ring-2 ring-accent' : ''}`}><Icon name="database" size={16} />내 드라이브</button>
          {childrenOf(null).filter(folder => folder.id !== INBOX_FOLDER_ID).map(folder => (
            <Tree key={folder.id} folder={folder} depth={1} folderId={place.kind === 'folder' ? folderId : undefined} expanded={expanded} childrenOf={childrenOf} dropFolder={dropFolder} folderDrop={folderDrop} countIn={countIn}
              onToggle={id => setExpanded(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; })} onOpen={id => go({ kind: 'folder', id })} />
          ))}

          <RailHead>문서 종류</RailHead>
          {DOC_KINDS.map(kind => (
            <button key={kind} type="button" onClick={() => go({ kind: 'type', id: kind })} className={railItem(place.kind === 'type' && place.id === kind)}>
              <span style={{ color: KIND_LOOK[kind].solid }}><Icon name={KIND_LOOK[kind].icon} size={16} /></span>
              <span className="flex-1">{DOC_KIND_LABELS[kind]}</span><span className="tabular text-xs text-muted">{kindCount(kind)}</span>
            </button>
          ))}
        </nav>

        {/* Content */}
        <section aria-label="항목"
          onDragOver={event => { event.preventDefault(); if (!event.dataTransfer.types.includes(DRAG_TYPE)) setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={event => { event.preventDefault(); setDragging(false); if (!event.dataTransfer.getData(DRAG_TYPE)) upload(event.dataTransfer.files); }}
          className={`flex min-w-0 flex-1 flex-col overflow-y-auto ${dragging ? 'bg-[var(--toss-blue-50)]/50 ring-2 ring-inset ring-accent/40' : ''}`}>
          {/* Mobile places */}
          <div className="flex gap-1.5 overflow-x-auto border-b border-border px-3 py-2 [scrollbar-width:none] md:hidden">
            <MobilePlace active={place.kind === 'home'} onPress={() => go({ kind: 'home' })}>홈</MobilePlace>
            <MobilePlace active={folderId === INBOX_FOLDER_ID} onPress={() => go({ kind: 'folder', id: INBOX_FOLDER_ID })}>받은 문서함 {inboxCount}</MobilePlace>
            <MobilePlace active={place.kind === 'folder' && folderId !== INBOX_FOLDER_ID} onPress={() => go({ kind: 'folder', id: null })}>업무 폴더</MobilePlace>
            {DOC_KINDS.map(kind => <MobilePlace key={kind} active={place.kind === 'type' && place.id === kind} onPress={() => go({ kind: 'type', id: kind })}>{DOC_KIND_LABELS[kind]}</MobilePlace>)}
          </div>

          {/* Title, filters, view */}
          <div className="flex flex-wrap items-center gap-2 px-5 pb-3 pt-4">
            <h1 className="mr-1 flex min-w-0 items-center gap-2 text-xl font-semibold">
              {place.kind === 'type' && <KindMark kind={place.id} size={30} />}
              <span className="truncate">{search ? `'${query.trim()}' 검색 결과` : placeTitle}</span>
            </h1>
            {current && !search && <ItemMenu label={`${current.name} 메뉴`} items={folderMenu(current).filter(item => item.id !== 'open')} />}
            {!showHome && <>
              <FilterMenu label="형식" value={format} options={[{ id: 'all', label: '모든 형식' }, ...FORMAT_GROUPS.map(group => ({ id: group.id, label: group.label }))]} onChange={value => setFormat(value as FormatGroup | 'all')} />
              {place.kind !== 'type' && <FilterMenu label="종류" value={kindFilter} options={[{ id: 'all', label: '모든 종류' }, ...DOC_KINDS.map(kind => ({ id: kind, label: DOC_KIND_LABELS[kind] }))]} onChange={value => setKindFilter(value as DocKind | 'all')} />}
              <FilterMenu label="묶어 보기" value={effectiveGroup} keepLabel options={(['kind', 'work', 'format', 'none'] as GroupBy[]).filter(id => !(place.kind === 'type' && id === 'kind')).map(id => ({ id, label: GROUP_LABELS[id] }))} onChange={value => setGroupBy(value as GroupBy)} />
              <Checkbox label="이전 버전" checked={showOld} onChange={setShowOld} />
            </>}
            <div className="ml-auto flex items-center gap-2">
              {folderId === INBOX_FOLDER_ID && files.length > 0 && <Button size="sm" variant="secondary" onPress={() => setOrganizing(true)}><Icon name="move" size={16} />AI로 정리</Button>}
              {!showHome && <Segmented label="보기" value={layout} onChange={setLayout} options={[{ id: 'list', label: '목록' }, { id: 'grid', label: '카드' }]} />}
              <button type="button" aria-label="세부 정보" aria-pressed={details} onClick={() => setDetails(!details)} className={`hidden size-9 place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent xl:grid ${details ? 'bg-[var(--toss-blue-50)] text-[var(--blue-strong)]' : 'text-muted hover:bg-block'}`}><Icon name="details" size={18} /></button>
            </div>
          </div>

          <div className="flex-1 px-5 pb-6" onClick={event => { if (event.target === event.currentTarget) setSelected(null); }}>
            {showHome ? (
              <HomeView kindCount={kindCount} latestOf={kind => latest.filter(document => document.kind === kind).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]}
                roots={childrenOf(null)} countIn={countIn} folderDrop={folderDrop} dropFolder={dropFolder}
                recent={[...latest].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)} locationOf={workOf} selected={selected}
                onKind={kind => go({ kind: 'type', id: kind })} onFolder={openFolder} onFile={document => setPreviewId(document.id)} onSelectFile={document => setSelected(document.id)} />
            ) : !itemCount ? (
              search || format !== 'all' || kindFilter !== 'all' || place.kind !== 'folder'
                ? <p className="grid min-h-60 place-items-center text-sm text-muted">{search ? '검색 결과가 없어요' : '여기에 맞는 문서가 없어요'}</p>
                : <button type="button" onClick={() => fileInput.current?.click()} className="flex min-h-60 w-full flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-border text-sm text-muted outline-none transition-colors hover:border-accent/50 hover:text-foreground focus-visible:border-accent">
                    <Icon name="upload" size={18} /><span>빈 폴더예요 · 파일을 끌어다 놓거나 눌러서 올리기</span>
                  </button>
            ) : layout === 'list' ? (
              <div className="overflow-hidden rounded-lg border border-[var(--line)]">
                <table className="w-full table-fixed text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--band)] text-left text-xs text-[var(--band-text)]">
                      <SortHead label="이름" active={sort.key === 'name'} up={sort.up} onPress={() => toggleSort('name')} />
                      <SortHead label="종류" className="hidden w-32 sm:table-cell" active={sort.key === 'kind'} up={sort.up} onPress={() => toggleSort('kind')} />
                      <th className="hidden w-48 px-3 font-medium lg:table-cell">{place.kind === 'folder' && !search ? '올린 사람' : '업무 위치'}</th>
                      <SortHead label="올린 날짜" className="hidden w-32 md:table-cell" active={sort.key === 'date'} up={sort.up} onPress={() => toggleSort('date')} />
                      <th className="hidden w-28 px-3 font-medium xl:table-cell">형식</th>
                      <SortHead label="크기" className="w-20 text-right" active={sort.key === 'size'} up={sort.up} onPress={() => toggleSort('size')} />
                      <th className="w-11" />
                    </tr>
                  </thead>
                  <tbody>
                    {folders.length > 0 && <GroupRow id="folders" label="폴더" count={folders.length} icon={<FolderGlyph size={16} />} collapsed={collapsed} onToggle={setCollapsed} />}
                    {!collapsed.has('folders') && folders.map(folder => {
                      const id = `folder:${folder.id}`;
                      return (
                        <tr key={folder.id} {...folderDrop(folder.id)} aria-selected={selected === id} tabIndex={0}
                          onClick={() => clickFolder(folder)} onDoubleClick={() => openFolder(folder)} onKeyDown={event => { if (event.key === 'Enter') openFolder(folder); }}
                          className={`${rowClass(selected === id)} ${dropFolder === folder.id ? 'ring-2 ring-inset ring-accent' : ''}`}>
                          <td className="px-3 py-2"><span className="flex min-w-0 items-center gap-2.5">{folder.id === INBOX_FOLDER_ID ? <Icon name="inbox" size={20} className="text-muted" /> : <FolderGlyph size={22} />}<span className="truncate font-medium">{folder.name}</span></span></td>
                          <td className="hidden px-3 py-2 text-muted sm:table-cell">{folder.workId && folder.parentId === null ? '업무 폴더' : '폴더'}</td>
                          <td className="hidden px-3 py-2 text-muted lg:table-cell">항목 {countIn(folder.id)}개</td>
                          <td className="tabular hidden whitespace-nowrap px-3 py-2 text-muted md:table-cell">{formatDateTime(folder.createdAt)}</td>
                          <td className="hidden px-3 py-2 text-muted xl:table-cell">파일 폴더</td>
                          <td className="px-3 py-2 text-right text-muted">—</td>
                          <td className="py-1" {...stop}><ItemMenu label={`${folder.name} 메뉴`} items={folderMenu(folder)} /></td>
                        </tr>
                      );
                    })}
                    {groups.map(group => [
                      effectiveGroup !== 'none' && <GroupRow key={`head-${group.id}`} id={group.id} label={group.label} count={group.files.length} icon={group.icon} color={group.color} collapsed={collapsed} onToggle={setCollapsed} />,
                      ...(collapsed.has(group.id) ? [] : group.files.map(document => (
                        <tr key={document.id} aria-selected={selected === document.id} tabIndex={0} draggable onDragStart={event => dragFile(event, document)}
                          onClick={() => clickFile(document)} onDoubleClick={() => setPreviewId(document.id)} onKeyDown={event => { if (event.key === 'Enter') setPreviewId(document.id); }}
                          className={rowClass(selected === document.id)}>
                          <td className="px-3 py-2"><span className="flex min-w-0 items-center gap-2.5"><FileGlyph extension={document.extension} size={24} /><span className={`truncate font-medium ${document.isLatest ? '' : 'text-muted'}`} title={document.name}>{document.name}</span>{(document.version > 1 || !document.isLatest) && <span className="tabular shrink-0 text-xs text-muted">v{document.version}{document.isLatest ? '' : ' 이전'}</span>}</span></td>
                          <td className="hidden px-3 py-2 sm:table-cell"><KindTag kind={document.kind} /></td>
                          <td className="hidden truncate px-3 py-2 text-muted lg:table-cell" title={locationOf(document)}>{place.kind === 'folder' && !search ? roleInfo(document.uploadedBy).label : workOf(document)}</td>
                          <td className="tabular hidden whitespace-nowrap px-3 py-2 text-muted md:table-cell">{formatDateTime(document.createdAt)}</td>
                          <td className="hidden truncate px-3 py-2 text-muted xl:table-cell">{typeName(document)}</td>
                          <td className="tabular whitespace-nowrap px-3 py-2 text-right text-muted">{sizeLabel(document.bytes)}</td>
                          <td className="py-1" {...stop}><ItemMenu label={`${document.name} 메뉴`} items={fileMenu(document)} /></td>
                        </tr>
                      ))),
                    ])}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {folders.length > 0 && (
                  <div>
                    <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-[var(--label-strong)]"><FolderGlyph size={16} />폴더 <span className="tabular font-medium text-muted">{folders.length}개</span></h2>
                    <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
                      {folders.map(folder => {
                        const id = `folder:${folder.id}`;
                        return (
                          <li key={folder.id} {...folderDrop(folder.id)} className={`flex h-12 items-center gap-1 rounded-lg border pl-3 pr-1 transition-colors ${selected === id ? 'border-accent bg-[var(--toss-blue-50)]' : 'border-[var(--line)] hover:bg-block'} ${dropFolder === folder.id ? 'ring-2 ring-accent' : ''}`}>
                            <button type="button" aria-pressed={selected === id} onClick={() => clickFolder(folder)} onDoubleClick={() => openFolder(folder)} onKeyDown={event => { if (event.key === 'Enter') openFolder(folder); }}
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
                  </div>
                )}
                {groups.map(group => (
                  <div key={group.id}>
                    {effectiveGroup !== 'none' && <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: group.color }}>{group.icon}{group.label} <span className="tabular font-medium text-muted">{group.files.length}개</span></h2>}
                    <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
                      {group.files.map(document => (
                        <li key={document.id} draggable onDragStart={event => dragFile(event, document)}
                          className={`flex flex-col gap-2 rounded-lg border p-2 transition-colors ${selected === document.id ? 'border-accent bg-[var(--toss-blue-50)]' : 'border-[var(--line)] hover:bg-block'} ${document.isLatest ? '' : 'opacity-70'}`}>
                          <div className="flex h-8 items-center gap-2 pl-1">
                            <FileGlyph extension={document.extension} size={20} />
                            <span className="min-w-0 flex-1 truncate text-[13px] font-medium" title={document.name}>{document.name}</span>
                            <ItemMenu label={`${document.name} 메뉴`} items={fileMenu(document)} />
                          </div>
                          <button type="button" aria-label={`${document.name} 선택`} aria-pressed={selected === document.id} onClick={() => clickFile(document)} onDoubleClick={() => setPreviewId(document.id)} onKeyDown={event => { if (event.key === 'Enter') setPreviewId(document.id); }}
                            className="h-28 overflow-hidden rounded-md border border-border bg-surface text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"><Thumbnail document={document} /></button>
                          <span className="flex items-center gap-1.5 px-0.5 pb-0.5">
                            <KindTag kind={document.kind} />
                            <span className="tabular min-w-0 flex-1 truncate text-right text-xs text-muted">{place.kind === 'folder' && !search ? formatDateTime(document.createdAt) : workOf(document)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Details */}
        {details && (
          <aside aria-label="세부 정보" className="hidden w-72 shrink-0 overflow-y-auto border-l border-[var(--line)] p-5 xl:block">
            {selectedFile ? (
              <FileDetails document={selectedFile} versions={versionsOf(selectedFile)} path={['내 드라이브', ...pathOf(selectedFile.folderId).map(folder => folder.name)].join(' / ')}
                onOpen={() => setPreviewId(selectedFile.id)} onSelect={setSelected} onKind={() => setKindId(selectedFile.id)} onDownload={() => { downloadDocument(selectedFile); logDownload(selectedFile.id, '파일 내려받기'); }} />
            ) : (
              <PlaceDetails name={detailFolder?.name ?? (place.kind === 'home' || place.kind === 'folder' ? '내 드라이브' : placeTitle)} kind={place.kind === 'type' && !selectedFolder ? place.id : null}
                documents={detailDocuments} onDownload={detailFolder ? () => void downloadFolder(detailFolder) : null} />
            )}
          </aside>
        )}
      </div>

      <div className="tabular flex h-9 shrink-0 items-center gap-3 border-t border-[var(--line)] bg-[var(--band)] px-5 text-xs text-muted">
        {showHome ? <span>파일 {latest.length}개 · 업무 폴더 {childrenOf(null).filter(folder => folder.id !== INBOX_FOLDER_ID).length}개</span>
          : <span>항목 {itemCount}개{folders.length ? ` (폴더 ${folders.length} · 파일 ${files.length})` : ''}</span>}
        {(selectedFile || selectedFolder) && <span className="border-l border-[var(--line)] pl-3">1개 선택됨{selectedFile ? ` · ${sizeLabel(selectedFile.bytes)}` : ''}</span>}
        <span className="ml-auto hidden sm:inline">부서 업무 공간에 저장 · 합성자료</span>
      </div>

      <NameDialog naming={naming} onClose={() => setNaming(null)} onSubmit={async name => {
        if (!naming) return;
        const result = naming.mode === 'folder-new' ? await createFolder(name, folderId) : naming.mode === 'folder' ? await renameFolder(naming.id, name) : await renameDocument(naming.id, name);
        if (result.ok) setNaming(null); else toast.danger(result.error);
      }} />
      <MoveDialog document={data.documents.find(document => document.id === movingId) ?? null} folders={data.folders} onClose={() => setMovingId(null)}
        onMove={async target => { if (!movingId) return; const result = await moveDocuments([{ documentId: movingId, folderId: target }]); if (result.ok) setMovingId(null); else toast.danger(result.error); }} />
      <KindDialog document={data.documents.find(document => document.id === kindId) ?? null} onClose={() => setKindId(null)}
        onSave={async kind => { if (!kindId) return; const result = await setDocumentKind(kindId, kind); if (result.ok) { setKindId(null); toast.success(`'${DOC_KIND_LABELS[kind]}'(으)로 분류했어요.`); } else toast.danger(result.error); }} />
      {organizing && <OrganizeDialog onClose={() => setOrganizing(false)} />}
      <DocumentViewer document={preview} versions={preview ? versionsOf(preview) : []} onClose={() => setPreviewId(null)} onSelect={setPreviewId}
        onDownload={document => { downloadDocument(document); logDownload(document.id, '파일 내려받기'); }} />
    </div>
  );
}
