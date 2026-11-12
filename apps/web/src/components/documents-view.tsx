"use client";

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Dropdown } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import type { Folder } from '@/lib/core/types.ts';
import { DOC_KIND_LABELS, downloadDocument, type DocRecord } from '@/lib/documents.ts';
import { Checkbox, Dialog, Icon, Meta, Segmented } from './ui';
import { useWorkspace } from './workspace-context';

/*
 * File Explorer layout so Windows users feel at home: address bar with
 * back/forward/up, command bar, navigation tree, details view, details pane
 * and a status bar. Single click selects, double click opens.
 */

type SortKey = 'name' | 'date' | 'type' | 'size';
type Row = { kind: 'folder'; folder: Folder } | { kind: 'file'; document: DocRecord };

const TYPE_NAMES: Record<string, string> = {
  txt: '텍스트 문서', csv: 'CSV 파일', pdf: 'PDF 문서', hwp: '한글 문서', hwpx: '한글 문서', doc: 'Word 문서', docx: 'Word 문서',
  xls: 'Excel 워크시트', xlsx: 'Excel 워크시트', png: 'PNG 파일', jpg: 'JPG 파일', jpeg: 'JPG 파일', zip: '압축(ZIP) 폴더',
};
const typeName = (document: DocRecord) => TYPE_NAMES[document.extension.toLowerCase()] ?? `${document.extension.toUpperCase()} 파일`;
const sizeLabel = (bytes: number) => `${Math.max(1, Math.ceil(bytes / 1024)).toLocaleString('ko-KR')}KB`;

const DATE_FORMAT = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', hour12: true });
function explorerDate(iso: string): string {
  const parts = Object.fromEntries(DATE_FORMAT.formatToParts(new Date(iso)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.dayPeriod} ${parts.hour}:${parts.minute}`;
}

export function FolderGlyph({ size = 18, open = false }: { size?: number; open?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path d="M2.5 6.5A1.5 1.5 0 0 1 4 5h5l2 2h9a1.5 1.5 0 0 1 1.5 1.5V9H2.5Z" fill="#E8A419" />
      <path d={open ? 'M2.5 9h19l-2 9.5a1.5 1.5 0 0 1-1.5 1H4a1.5 1.5 0 0 1-1.5-1.5Z' : 'M2.5 8.5h19V18a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18Z'} fill="#FFC83D" />
    </svg>
  );
}

/*
 * File type icon (Brainly File Icons, Figma Eymp5PrLZHve10bpQhocyK): a colored
 * sheet with a folded corner and the type in white bold letters. The sheet and
 * fold are the kit's own SVGs in /public/file-icons; only the color differs.
 */
const SHEET_COLORS: Record<string, string> = {
  pdf: 'red', doc: 'blue', docx: 'blue', hwp: 'blue', hwpx: 'blue', xls: 'green', xlsx: 'green', csv: 'green',
  ppt: 'orange', pptx: 'orange', png: 'violet', jpg: 'violet', jpeg: 'violet', gif: 'violet', mp3: 'pink', zip: 'gray', txt: 'gray',
};
const IMAGE_TYPES = ['png', 'jpg', 'jpeg', 'gif'];

export function FileGlyph({ extension, size = 18 }: { extension: string; size?: number }) {
  const ext = extension.toLowerCase();
  const color = SHEET_COLORS[ext] ?? 'gray';
  const label = (IMAGE_TYPES.includes(ext) ? 'img' : ext.slice(0, 4)).toUpperCase();
  return (
    <span aria-hidden="true" className="relative block shrink-0 overflow-hidden" style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={`/file-icons/${color}.svg`} className="absolute inset-y-0 left-[10%] h-full w-[80%] max-w-none" />
      {/* The red sheet already carries its fold. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {color !== 'red' && <img alt="" src="/file-icons/fold.svg" className="absolute right-[10%] top-0 size-[30%] max-w-none" />}
      {size >= 28 && <span className="absolute inset-x-0 bottom-[12.5%] top-[55%] grid place-items-center font-bold leading-none text-white" style={{ fontSize: size * 0.225 }}>{label}</span>}
    </span>
  );
}

/** "3분 전" style age for the recent uploads list. */
function timeAgo(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}시간 전`;
  return `${Math.floor(minutes / 1440)}일 전`;
}

/** Dashed drop area: click to browse or drop files on it. */
function DropZone({ onFiles, className }: { onFiles: (files: FileList | null) => void; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <button type="button" onClick={() => input.current?.click()}
      onDragOver={event => { event.preventDefault(); event.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={event => { event.preventDefault(); event.stopPropagation(); setOver(false); onFiles(event.dataTransfer.files); }}
      className={`flex w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 text-center text-sm outline-none transition-colors focus-visible:border-accent ${over ? 'border-accent bg-stat text-accent' : 'border-border text-muted hover:border-accent/50 hover:text-foreground'} ${className ?? ''}`}>
      <input ref={input} type="file" multiple hidden onChange={event => { onFiles(event.target.files); event.target.value = ''; }} />
      <Icon name="upload" size={18} />
      <span>클릭해서 찾거나<br />파일을 끌어다 놓으세요</span>
    </button>
  );
}

/*
 * Upload widget (File Uploader Widget, Figma hu4QSDSzgGPBpR6RiPAa4f): a toggle
 * between the drop area and the recent uploads, with a status line at the foot.
 */
function UploadWidget({ folderName, documents, onFiles, onOpen, onClose }: { folderName: string; documents: DocRecord[]; onFiles: (files: FileList | null) => void; onOpen: (id: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<'new' | 'recent'>('new');
  const [now] = useState(() => Date.now());
  const recent = [...documents].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  return (
    <div className="flex flex-col">
      <div className="flex justify-center pb-4">
        <Segmented variant="underline" label="올리기 보기" value={tab} onChange={setTab} options={[{ id: 'new', label: '새로 올리기' }, { id: 'recent', label: '최근 올린 파일' }]} />
      </div>
      {tab === 'new' ? (
        <div className="rounded-2xl bg-block p-4">
          <DropZone className="min-h-60" onFiles={files => { onFiles(files); if (files?.length) setTab('recent'); }} />
          <p className="mt-3 text-center text-xs text-muted">올리는 곳 · {folderName}</p>
        </div>
      ) : (
        <div className="flex flex-col">
          <ul className="border-t border-border">
            {recent.map(document => (
              <li key={document.id} className="flex items-center gap-3 border-b border-border py-3">
                <FileGlyph extension={document.extension} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{document.name}</span>
                  <span className="block text-xs text-muted">{timeAgo(document.createdAt, now)}</span>
                </span>
                <span className="tabular shrink-0 rounded-sm border border-border px-2 py-1 text-xs font-semibold leading-3 text-foreground">{sizeLabel(document.bytes)}</span>
                <Dropdown>
                  <Button isIconOnly size="sm" variant="ghost" aria-label={`${document.name} 더 보기`}><Icon name="more" size={16} className="rotate-90" /></Button>
                  <Dropdown.Popover placement="bottom end">
                    <Dropdown.Menu aria-label="파일 메뉴" onAction={key => { if (key === 'open') onOpen(document.id); else downloadDocument(document); }}>
                      <Dropdown.Item id="open" textValue="열기"><Icon name="file" size={16} />열기</Dropdown.Item>
                      <Dropdown.Item id="download" textValue="내려받기"><Icon name="download" size={16} />내려받기</Dropdown.Item>
                    </Dropdown.Menu>
                  </Dropdown.Popover>
                </Dropdown>
              </li>
            ))}
            {!recent.length && <li className="py-10 text-center text-sm text-muted">아직 올린 파일이 없어요</li>}
          </ul>
          <div className="flex justify-center pt-4"><Button size="sm" variant="outline" onPress={onClose}>전체 보기</Button></div>
        </div>
      )}
      <p className="mt-5 flex items-center gap-2 rounded-full bg-block px-4 py-3 text-xs text-muted"><Icon name="check" size={14} className="rounded-full ring-1 ring-current" />이 브라우저에만 저장 · 합성자료</p>
    </div>
  );
}

export function DocumentsView() {
  const { data, uploadFiles, openCase } = useWorkspace();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [back, setBack] = useState<(string | null)[]>([]);
  const [forward, setForward] = useState<(string | null)[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [layout, setLayout] = useState<'details' | 'icons'>('details');
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'name', asc: true });
  const [detailsPane, setDetailsPane] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  const folderById = useMemo(() => new Map(data.folders.map(folder => [folder.id, folder])), [data.folders]);
  const childrenOf = (id: string | null) => data.folders.filter(folder => folder.parentId === id).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const descendants = (id: string): string[] => [id, ...childrenOf(id).flatMap(child => descendants(child.id))];
  const pathOf = (id: string | null): Folder[] => { const out: Folder[] = []; let cursor = id ? folderById.get(id) : undefined; while (cursor) { out.unshift(cursor); cursor = cursor.parentId ? folderById.get(cursor.parentId) : undefined; } return out; };
  const current = folderId ? folderById.get(folderId) ?? null : null;
  const visible = (document: DocRecord) => showOld || document.isLatest;

  const navigate = (id: string | null) => {
    if (id === folderId) return;
    setBack(stack => [...stack, folderId]); setForward([]); setFolderId(id); setSelected(null); setQuery('');
    const ancestors = pathOf(id).map(folder => folder.id);
    setExpanded(previous => new Set([...previous, ...ancestors]));
  };
  const goBack = () => { const target = back.at(-1); if (target === undefined) return; setBack(stack => stack.slice(0, -1)); setForward(stack => [folderId, ...stack]); setFolderId(target); setSelected(null); };
  const goForward = () => { const [target, ...rest] = forward; if (target === undefined) return; setForward(rest); setBack(stack => [...stack, folderId]); setFolderId(target); setSelected(null); };
  const goUp = () => { if (current) navigate(current.parentId); };

  const search = query.trim().toLowerCase();
  const scope = current ? new Set(descendants(current.id)) : null;
  const rows: Row[] = search
    ? data.documents.filter(document => visible(document) && (!scope || (document.folderId && scope.has(document.folderId))) && `${document.name} ${DOC_KIND_LABELS[document.kind]}`.toLowerCase().includes(search)).map(document => ({ kind: 'file' as const, document }))
    : [
        ...childrenOf(folderId).map(folder => ({ kind: 'folder' as const, folder })),
        ...data.documents.filter(document => visible(document) && document.folderId === folderId).map(document => ({ kind: 'file' as const, document })),
      ];
  const rowName = (row: Row) => (row.kind === 'folder' ? row.folder.name : row.document.name);
  const rowDate = (row: Row) => (row.kind === 'folder' ? row.folder.createdAt : row.document.createdAt);
  const rowType = (row: Row) => (row.kind === 'folder' ? '파일 폴더' : typeName(row.document));
  const rowSize = (row: Row) => (row.kind === 'folder' ? -1 : row.document.bytes);
  const sorted = [...rows].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    const value = sort.key === 'name' ? rowName(a).localeCompare(rowName(b), 'ko') || (a.kind === 'file' && b.kind === 'file' ? b.document.version - a.document.version : 0)
      : sort.key === 'date' ? rowDate(a).localeCompare(rowDate(b))
        : sort.key === 'type' ? rowType(a).localeCompare(rowType(b), 'ko')
          : rowSize(a) - rowSize(b);
    return sort.asc ? value : -value;
  });
  const rowId = (row: Row) => (row.kind === 'folder' ? `folder:${row.folder.id}` : row.document.id);
  const selectedRow = sorted.find(row => rowId(row) === selected) ?? null;
  const open = (row: Row) => { if (row.kind === 'folder') navigate(row.folder.id); else setPreviewId(row.document.id); };
  const upload = (files: FileList | File[] | null) => { if (files?.length) void uploadFiles([...files], { folderId: current?.id ?? null, workId: current?.workId ?? null }); };
  const countIn = (id: string) => { const ids = new Set(descendants(id)); return data.documents.filter(document => document.isLatest && document.folderId && ids.has(document.folderId)).length; };
  const preview = data.documents.find(document => document.id === previewId) ?? null;
  const versionsOf = (document: DocRecord) => data.documents.filter(item => item.name === document.name && item.folderId === document.folderId && item.caseId === document.caseId).sort((a, b) => b.version - a.version);
  const toggleSort = (key: SortKey) => setSort(previous => ({ key, asc: previous.key === key ? !previous.asc : true }));
  const SORT_LABELS: Record<SortKey, string> = { name: '이름', date: '수정한 날짜', type: '유형', size: '크기' };

  return (
    <div data-view="documents" className="flex flex-col overflow-hidden rounded-3xl bg-surface shadow-soft md:h-[calc(100dvh-72px)]">
      {/* Address bar */}
      <div className="flex items-center gap-1 p-3">
        <NavButton label="뒤로" disabled={!back.length} onPress={goBack}><Icon name="back" size={16} /></NavButton>
        <NavButton label="앞으로" disabled={!forward.length} onPress={goForward}><Icon name="back" size={16} className="rotate-180" /></NavButton>
        <NavButton label="위로" disabled={!current} onPress={goUp}><Icon name="up" size={16} /></NavButton>
        <div className="mx-1 flex h-11 min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-full bg-block px-4 text-sm font-medium">
          <FolderGlyph size={16} />
          <button type="button" onClick={() => navigate(null)} className="shrink-0 rounded-full px-2.5 py-1 outline-none transition-colors hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent">문서</button>
          {pathOf(folderId).map(folder => (
            <span key={folder.id} className="flex shrink-0 items-center gap-1">
              <Icon name="chevron" size={14} className="text-muted" />
              <button type="button" onClick={() => navigate(folder.id)} className="max-w-56 truncate rounded-full px-2.5 py-1 outline-none transition-colors hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent">{folder.name}</button>
            </span>
          ))}
        </div>
        <label className="relative hidden w-64 sm:block">
          <input aria-label="문서 검색" type="search" placeholder={`${current?.name ?? '문서'} 검색`} value={query} onChange={event => { setQuery(event.target.value); setSelected(null); }}
            className="h-11 w-full rounded-full border border-transparent bg-block pl-4 pr-10 text-sm outline-none transition-colors placeholder:text-muted focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20" />
          <Icon name="search" size={16} className="pointer-events-none absolute right-4 top-[13px] text-muted" />
        </label>
      </div>

      {/* Command bar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-3 pb-3">
        <Button size="sm" variant="ghost" onPress={() => setUploading(true)}><Icon name="upload" size={16} className="text-accent" />올리기</Button>
        <span className="mx-1 h-5 w-px bg-border" />
        <Button size="sm" variant="ghost" isDisabled={!selectedRow || selectedRow.kind !== 'file'} onPress={() => { if (selectedRow?.kind === 'file') downloadDocument(selectedRow.document); }}><Icon name="download" size={16} />내려받기</Button>
        <Button size="sm" variant="ghost" isDisabled={!selectedRow} onPress={() => { if (selectedRow) open(selectedRow); }}><Icon name="file" size={16} />열기</Button>
        <span className="mx-1 h-5 w-px bg-border" />
        <Dropdown>
          <Button size="sm" variant="ghost"><Icon name="updown" size={16} />정렬</Button>
          <Dropdown.Popover placement="bottom start">
            <Dropdown.Menu aria-label="정렬" selectionMode="single" selectedKeys={new Set([sort.key])} onAction={key => setSort(previous => ({ key: key as SortKey, asc: previous.key === key ? previous.asc : true }))}>
              {(Object.keys(SORT_LABELS) as SortKey[]).map(key => <Dropdown.Item key={key} id={key} textValue={SORT_LABELS[key]}>{SORT_LABELS[key]}<Dropdown.ItemIndicator /></Dropdown.Item>)}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
        <Dropdown>
          <Button size="sm" variant="ghost"><Icon name={layout === 'details' ? 'list' : 'grid'} size={16} />보기</Button>
          <Dropdown.Popover placement="bottom start">
            <Dropdown.Menu aria-label="보기" selectionMode="single" selectedKeys={new Set([layout])} onAction={key => setLayout(key as 'details' | 'icons')}>
              <Dropdown.Item id="details" textValue="자세히"><Icon name="list" size={16} />자세히<Dropdown.ItemIndicator /></Dropdown.Item>
              <Dropdown.Item id="icons" textValue="큰 아이콘"><Icon name="grid" size={16} />큰 아이콘<Dropdown.ItemIndicator /></Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
        <span className="ml-1 px-3"><Checkbox label="이전 버전" checked={showOld} onChange={setShowOld} /></span>
        <Button size="sm" variant={detailsPane ? 'secondary' : 'ghost'} className="ml-auto hidden xl:inline-flex" aria-pressed={detailsPane} onPress={() => setDetailsPane(!detailsPane)}><Icon name="details" size={16} />세부 정보</Button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Navigation pane */}
        <nav aria-label="폴더" className="hidden w-56 shrink-0 overflow-y-auto border-r border-border py-3 md:block">
          <TreeNode label="문서" depth={0} active={folderId === null} expandable expanded onToggle={() => undefined} onOpen={() => navigate(null)} count={data.documents.filter(document => document.isLatest).length} />
          {childrenOf(null).map(folder => (
            <Tree key={folder.id} folder={folder} depth={1} folderId={folderId} expanded={expanded} childrenOf={childrenOf} countIn={countIn}
              onToggle={id => setExpanded(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; })} onOpen={navigate} />
          ))}
        </nav>

        {/* Content */}
        <section aria-label="항목"
          onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={event => { event.preventDefault(); setDragging(false); upload(event.dataTransfer.files); }}
          onClick={event => { if (event.target === event.currentTarget) setSelected(null); }}
          className={`min-w-0 flex-1 overflow-auto ${dragging ? 'bg-accent-soft/40 ring-2 ring-inset ring-accent/40' : ''}`}>
          {sorted.length === 0 ? (
search
              ? <div className="grid h-full min-h-60 place-items-center text-sm text-muted">검색 결과 없음</div>
              : <div className="flex h-full min-h-72 flex-col gap-3 p-6"><p className="text-center text-sm text-muted">빈 폴더</p><DropZone className="min-h-52 flex-1" onFiles={upload} /></div>
          ) : layout === 'details' ? (
            <table className="w-full min-w-[560px] table-fixed text-[13px]">
              <thead className="sticky top-0 z-10 bg-surface">
                <tr className="border-b border-border text-left text-muted">
                  <SortHeader label="이름" active={sort.key === 'name'} asc={sort.asc} onClick={() => toggleSort('name')} className="pl-4" />
                  <SortHeader label="수정한 날짜" active={sort.key === 'date'} asc={sort.asc} onClick={() => toggleSort('date')} className="w-40" />
                  <SortHeader label="유형" active={sort.key === 'type'} asc={sort.asc} onClick={() => toggleSort('type')} className="w-24" />
                  <th className="w-20 px-2 py-2 font-normal">{search ? '위치' : '분류'}</th>
                  <SortHeader label="크기" active={sort.key === 'size'} asc={sort.asc} onClick={() => toggleSort('size')} className="w-16 pr-4 text-right" />
                </tr>
              </thead>
              <tbody>
                {sorted.map(row => {
                  const id = rowId(row);
                  const isSelected = selected === id;
                  return (
                    <tr key={id} aria-selected={isSelected} tabIndex={0}
                      onClick={() => setSelected(id)} onDoubleClick={() => open(row)} onKeyDown={event => { if (event.key === 'Enter') open(row); }}
                      className={`cursor-default outline-none transition-colors ${isSelected ? 'bg-stat' : 'hover:bg-block'} focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent`}>
                      <td className="py-2 pl-4 pr-2">
                        <span className="flex min-w-0 items-center gap-2.5">
                          {row.kind === 'folder' ? <FolderGlyph size={28} /> : <FileGlyph extension={row.document.extension} size={32} />}
                          <span className={`truncate font-medium ${row.kind === 'file' && !row.document.isLatest ? 'text-muted' : ''}`}>{rowName(row)}</span>
                          {row.kind === 'file' && (row.document.version > 1 || !row.document.isLatest) && <span className="tabular shrink-0 text-xs text-muted">v{row.document.version}{row.document.isLatest ? '' : ' 이전'}</span>}
                        </span>
                      </td>
                      <td className="tabular whitespace-nowrap px-2 py-1.5 text-muted">{explorerDate(rowDate(row))}</td>
                      <td className="truncate px-2 py-1.5 text-muted">{rowType(row)}</td>
                      <td className="truncate px-2 py-1.5 text-muted">{row.kind === 'folder' ? '' : search ? (pathOf(row.document.folderId).at(-1)?.name ?? '문서') : DOC_KIND_LABELS[row.document.kind]}</td>
                      <td className="tabular whitespace-nowrap py-1.5 pl-2 pr-4 text-right text-muted">{row.kind === 'file' ? sizeLabel(row.document.bytes) : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-1 p-3">
              {sorted.map(row => {
                const id = rowId(row);
                return (
                  <li key={id}>
                    <button type="button" aria-pressed={selected === id} onClick={() => setSelected(id)} onDoubleClick={() => open(row)} onKeyDown={event => { if (event.key === 'Enter') open(row); }}
                      className={`flex w-full flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-center text-[13px] font-medium outline-none transition-colors ${selected === id ? 'bg-stat' : 'hover:bg-block'} focus-visible:ring-1 focus-visible:ring-accent`}>
                      {row.kind === 'folder' ? <FolderGlyph size={56} /> : <FileGlyph extension={row.document.extension} size={56} />}
                      <span className="line-clamp-2 break-all">{rowName(row)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Details pane */}
        {detailsPane && (
          <aside aria-label="세부 정보" className="hidden w-64 shrink-0 overflow-y-auto border-l border-border p-5 xl:block">
            {selectedRow?.kind === 'file' ? (
              <FileDetails document={selectedRow.document} versions={versionsOf(selectedRow.document)} onOpen={() => setPreviewId(selectedRow.document.id)} onSelect={id => setSelected(id)} onOpenCase={openCase} />
            ) : (
              <div className="flex flex-col items-center gap-3 pt-6 text-center">
                <FolderGlyph size={72} open />
                <strong className="text-sm">{selectedRow?.kind === 'folder' ? selectedRow.folder.name : current?.name ?? '문서'}</strong>
                <span className="text-xs text-muted">{selectedRow?.kind === 'folder' ? `파일 ${countIn(selectedRow.folder.id)}개` : `항목 ${sorted.length}개`}</span>
                {!selectedRow && <span className="text-xs text-muted">파일을 선택하면 세부 정보가 보여요</span>}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Status bar */}
      <div className="tabular flex h-10 shrink-0 items-center gap-4 border-t border-border px-5 text-xs text-muted">
        <span>항목 {sorted.length}개</span>
        {selectedRow && <span>1개 항목 선택함{selectedRow.kind === 'file' ? `  ${sizeLabel(selectedRow.document.bytes)}` : ''}</span>}
        <span className="ml-auto hidden sm:inline">이 브라우저에만 저장 · 합성자료</span>
      </div>

      <Dialog title="파일 올리기" open={uploading} onClose={() => setUploading(false)} size="md">
        {uploading && <UploadWidget folderName={current?.name ?? '문서'} documents={data.documents} onFiles={upload} onClose={() => setUploading(false)} onOpen={id => { setUploading(false); setPreviewId(id); }} />}
      </Dialog>

      <DocumentDialog document={preview} versions={preview ? versionsOf(preview) : []} onClose={() => setPreviewId(null)} onSelect={setPreviewId} onOpenCase={id => { setPreviewId(null); openCase(id); }} />
    </div>
  );
}

function NavButton({ label, disabled, onPress, children }: { label: string; disabled: boolean; onPress: () => void; children: ReactNode }) {
  return <Button isIconOnly size="sm" variant="ghost" aria-label={label} isDisabled={disabled} onPress={onPress}>{children}</Button>;
}

function SortHeader({ label, active, asc, onClick, className }: { label: string; active: boolean; asc: boolean; onClick: () => void; className?: string }) {
  return (
    <th aria-sort={active ? (asc ? 'ascending' : 'descending') : undefined} className={`px-2 py-0 font-normal ${className ?? ''}`}>
      <button type="button" onClick={onClick} className={`flex h-8 w-full items-center gap-1 hover:text-foreground ${className?.includes('text-right') ? 'justify-end' : ''}`}>
        {label}{active && <Icon name="chevron" size={14} className={asc ? '-rotate-90' : 'rotate-90'} />}
      </button>
    </th>
  );
}

function TreeNode({ label, depth, active, expandable, expanded, onToggle, onOpen, count }: { label: string; depth: number; active: boolean; expandable: boolean; expanded: boolean; onToggle: () => void; onOpen: () => void; count: number }) {
  return (
    <div className={`group mx-2 flex h-9 items-center gap-1 rounded-full pr-3 text-[13px] font-medium transition-colors ${active ? 'bg-stat text-accent' : 'text-foreground/80 hover:bg-stat'}`} style={{ paddingLeft: 6 + depth * 14 }}>
      <button type="button" aria-label={expanded ? `${label} 접기` : `${label} 펼치기`} onClick={onToggle} className={`grid size-5 place-items-center rounded-full text-muted hover:bg-surface ${expandable ? '' : 'invisible'}`}>
        <Icon name="chevron" size={14} className={expanded ? 'rotate-90' : ''} />
      </button>
      <button type="button" aria-current={active ? 'true' : undefined} onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <FolderGlyph size={16} open={active} />
        <span className="truncate">{label}</span>
        <span className="tabular ml-auto text-xs text-muted opacity-0 group-hover:opacity-100">{count}</span>
      </button>
    </div>
  );
}

function Tree({ folder, depth, folderId, expanded, childrenOf, countIn, onToggle, onOpen }: { folder: Folder; depth: number; folderId: string | null; expanded: Set<string>; childrenOf: (id: string | null) => Folder[]; countIn: (id: string) => number; onToggle: (id: string) => void; onOpen: (id: string) => void }) {
  const children = childrenOf(folder.id);
  const isOpen = expanded.has(folder.id);
  return (
    <>
      <TreeNode label={folder.name} depth={depth} active={folderId === folder.id} expandable={children.length > 0} expanded={isOpen} onToggle={() => onToggle(folder.id)} onOpen={() => onOpen(folder.id)} count={countIn(folder.id)} />
      {isOpen && children.map(child => <Tree key={child.id} folder={child} depth={depth + 1} folderId={folderId} expanded={expanded} childrenOf={childrenOf} countIn={countIn} onToggle={onToggle} onOpen={onOpen} />)}
    </>
  );
}

function FileDetails({ document, versions, onOpen, onSelect, onOpenCase }: { document: DocRecord; versions: DocRecord[]; onOpen: () => void; onSelect: (id: string) => void; onOpenCase: (id: string) => void }) {
  const rows: [string, ReactNode][] = [
    ['유형', typeName(document)],
    ['분류', DOC_KIND_LABELS[document.kind]],
    ['크기', sizeLabel(document.bytes)],
    ['수정한 날짜', explorerDate(document.createdAt)],
    ['올린 역할', roleInfo(document.uploadedBy).label],
    ['버전', `v${document.version}${document.isLatest ? ' (최신)' : ' (이전)'}`],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 pt-2 text-center">
        <FileGlyph extension={document.extension} size={72} />
        <strong className="break-all text-sm">{document.name}</strong>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="primary" className="flex-1" onPress={onOpen}>열기</Button>
        <Button size="sm" variant="outline" className="flex-1" onPress={() => downloadDocument(document)}>내려받기</Button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[13px]">
        {rows.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted">{label}</dt><dd className="tabular min-w-0 truncate text-right">{value}</dd></div>)}
      </dl>
      <p className="rounded-2xl bg-block p-3 text-xs text-muted">분류 근거 · {document.classification.reason}</p>
      {document.caseId && <Button size="sm" variant="outline" onPress={() => onOpenCase(document.caseId!)}>신청 건 {document.caseId}</Button>}
      {versions.length > 1 && (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold text-muted">이전 버전</h3>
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

export function DocumentDialog({ document, versions, onClose, onSelect, onOpenCase }: { document: DocRecord | null; versions: DocRecord[]; onClose: () => void; onSelect?: (id: string) => void; onOpenCase?: (id: string) => void }) {
  return (
    <Dialog title={document?.name ?? '문서'} open={document !== null} onClose={onClose} size="lg"
      footer={document && <>
        {document.caseId && onOpenCase && <Button variant="outline" onPress={() => onOpenCase(document.caseId!)}>신청 건 {document.caseId}</Button>}
        <Button variant="primary" onPress={() => downloadDocument(document)}><Icon name="download" size={16} />원본 내려받기</Button>
      </>}>
      {document && (
        <div className="flex flex-col gap-4">
          <div className="text-sm text-muted">
            <Meta items={[<span key="kind" className="font-medium text-foreground">{DOC_KIND_LABELS[document.kind]}</span>, `v${document.version} ${document.isLatest ? '최신' : '이전'}`, document.synthetic ? '합성자료' : null, `${roleInfo(document.uploadedBy).label} · ${formatDateTime(document.createdAt)}`]} />
          </div>
          <p className="text-sm text-muted">분류 근거 · {document.classification.reason}</p>
          {document.text
            ? <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-2xl bg-block p-4 font-sans text-sm leading-relaxed">{document.text}</pre>
            : <p className="rounded-2xl bg-block p-4 text-sm text-muted">이 형식은 미리보기를 지원하지 않아요. 원본을 내려받아 확인해 주세요.</p>}
          {versions.length > 1 && (
            <div>
              <h3 className="mb-1.5 text-sm font-semibold">버전</h3>
              <ul className="rounded-2xl bg-block p-1">
                {versions.map(version => (
                  <li key={version.id}>
                    <button type="button" onClick={() => onSelect?.(version.id)} className={`flex h-10 w-full items-center justify-between rounded-full px-4 text-sm transition-colors hover:bg-stat ${version.id === document.id ? 'font-semibold text-accent' : ''}`}>
                      <span className="tabular">v{version.version}{version.isLatest ? ' · 최신' : ''}</span><span className="tabular text-xs text-muted">{formatDateTime(version.createdAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
