"use client";

import { useState, type DragEvent, type ReactNode } from 'react';
import { Button, Dropdown, toast } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import { suggestAcrossWorks } from '@/lib/core/filing.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import type { Folder } from '@/lib/core/types.ts';
import { DOC_KIND_LABELS, DOC_KINDS, FORMAT_GROUPS, formatGroupOf, INBOX_FOLDER_ID, parseCsv, previewKind, type DocKind, type DocRecord } from '@/lib/documents.ts';
import { FileGlyph, FolderGlyph } from './file-glyph';
import { Checkbox, Dialog, Icon, inputClass, RadioGroup, Segmented, type IconName } from './ui';
import { useWorkspace } from './workspace-context';

/* Pieces of the documents screen: marks for the kinds, list parts, the home page, the tree, details and dialogs. */

export type GroupBy = 'kind' | 'format' | 'work' | 'none';
export type DropProps = { onDragOver: (event: DragEvent) => void; onDragLeave: () => void; onDrop: (event: DragEvent) => void };

/** Each kind of document has one colour and one mark, used everywhere it shows. */
export const KIND_LOOK: Record<DocKind, { icon: IconName; solid: string; soft: string; text: string }> = {
  ROSTER: { icon: 'users', solid: '#3182f6', soft: '#e8f3ff', text: '#1b64da' },
  OFFICIAL: { icon: 'building', solid: '#e8730c', soft: '#fff2e5', text: '#b85a08' },
  MEETING: { icon: 'chat', solid: '#03a86b', soft: '#e6f7ef', text: '#028a58' },
  REPORT: { icon: 'board', solid: '#5b6af0', soft: '#eef0fe', text: '#4350d4' },
  GENERAL: { icon: 'file', solid: '#6b7684', soft: '#f2f4f6', text: '#4e5968' },
};
const TYPE_NAMES: Record<string, string> = {
  txt: '텍스트 문서', csv: 'CSV 표', pdf: 'PDF 문서', hwp: '한글 문서', hwpx: '한글 문서', doc: 'Word 문서', docx: 'Word 문서',
  xls: 'Excel 표', xlsx: 'Excel 표', png: 'PNG 이미지', jpg: 'JPG 이미지', jpeg: 'JPG 이미지', webp: 'WebP 이미지',
};
export const typeName = (document: DocRecord) => TYPE_NAMES[document.extension.toLowerCase()] ?? `${document.extension.toUpperCase()} 파일`;
export const sizeLabel = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.ceil(bytes / 1024)).toLocaleString('ko-KR')}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`);

/** Object URLs for stored files, made once per file and kept while the page is open. */
const urls = new WeakMap<Blob, string>();
function objectUrl(blob: Blob): string {
  let url = urls.get(blob);
  if (!url) { url = URL.createObjectURL(blob); urls.set(blob, url); }
  return url;
}

export function ItemMenu({ label, items }: { label: string; items: { id: string; label: string; icon: IconName; run: () => void }[] }) {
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

/** A small tag saying what kind of document a file is, in that kind's colour. */
export function KindTag({ kind }: { kind: DocKind }) {
  const look = KIND_LOOK[kind];
  return <span className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded px-1.5 text-[12px] font-semibold" style={{ background: look.soft, color: look.text }}><Icon name={look.icon} size={14} />{DOC_KIND_LABELS[kind]}</span>;
}

export function KindMark({ kind, size = 36 }: { kind: DocKind; size?: number }) {
  const look = KIND_LOOK[kind];
  return <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-md" style={{ width: size, height: size, background: look.soft, color: look.solid }}><Icon name={look.icon} size={size >= 32 ? 18 : 16} /></span>;
}

/** What a file looks like before it is opened: the image, the first lines, or its type mark. */
export function Thumbnail({ document }: { document: DocRecord }) {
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

export type Group = { id: string; label: string; color: string; icon: ReactNode; files: DocRecord[] };

/** Splits a list into labelled groups so files of different kinds (or formats, or works) never sit mixed. */
export function groupFiles(files: DocRecord[], by: GroupBy, workOf: (document: DocRecord) => string): Group[] {
  if (by === 'none') return files.length ? [{ id: 'all', label: '파일', color: 'var(--label-strong)', icon: null, files }] : [];
  if (by === 'kind') {
    return DOC_KINDS.map(kind => ({ id: `kind-${kind}`, label: DOC_KIND_LABELS[kind], color: KIND_LOOK[kind].text, icon: <Icon name={KIND_LOOK[kind].icon} size={16} />, files: files.filter(document => document.kind === kind) })).filter(group => group.files.length);
  }
  if (by === 'format') {
    return FORMAT_GROUPS.map(format => ({ id: `format-${format.id}`, label: format.label, color: 'var(--label-strong)', icon: <FileGlyph extension={format.extensions[0] ?? 'zip'} size={16} />, files: files.filter(document => formatGroupOf(document.extension) === format.id) })).filter(group => group.files.length);
  }
  const names = [...new Set(files.map(workOf))].sort((a, b) => Number(a.startsWith('받은')) - Number(b.startsWith('받은')) || a.localeCompare(b, 'ko'));
  return names.map(name => ({ id: `work-${name}`, label: name, color: 'var(--label-strong)', icon: name.startsWith('받은') ? <Icon name="inbox" size={16} /> : <FolderGlyph size={16} />, files: files.filter(document => workOf(document) === name) }));
}

/** Head row of a group in the list: says what the group is and how many; a click folds it. */
export function GroupRow({ id, label, count, icon, color, collapsed, onToggle }: { id: string; label: string; count: number; icon: ReactNode; color?: string; collapsed: Set<string>; onToggle: (next: Set<string>) => void }) {
  const closed = collapsed.has(id);
  return (
    <tr className="border-b border-border bg-surface">
      <td colSpan={7} className="p-0">
        <button type="button" aria-expanded={!closed} onClick={() => { const next = new Set(collapsed); if (closed) next.delete(id); else next.add(id); onToggle(next); }}
          className="flex h-9 w-full items-center gap-2 px-3 text-left text-[13px] font-semibold outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent" style={{ color }}>
          <Icon name="chevron" size={14} className={`text-muted transition-transform ${closed ? '' : 'rotate-90'}`} />{icon}{label}<span className="tabular font-medium text-muted">{count}개</span>
        </button>
      </td>
    </tr>
  );
}

export function SortHead({ label, active, up, onPress, className }: { label: string; active: boolean; up: boolean; onPress: () => void; className?: string }) {
  return (
    <th className={`h-9 px-3 font-medium ${className ?? ''}`} aria-sort={active ? (up ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={onPress} className={`inline-flex items-center gap-1 rounded outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent ${active ? 'font-semibold text-foreground' : ''}`}>
        {label}{active && <Icon name="up" size={14} className={up ? '' : 'rotate-180'} />}
      </button>
    </th>
  );
}

export function FilterMenu({ label, value, options, onChange, keepLabel }: { label: string; value: string; options: { id: string; label: string }[]; onChange: (value: string) => void; keepLabel?: boolean }) {
  const chosen = options.find(option => option.id === value);
  const active = !keepLabel && value !== 'all';
  return (
    <Dropdown>
      <Button size="sm" variant={active ? 'secondary' : 'outline'}>{keepLabel ? `${label}: ${chosen?.label ?? ''}` : active ? chosen?.label : label}<Icon name="chevron" size={14} className="rotate-90" /></Button>
      <Dropdown.Popover placement="bottom start">
        <Dropdown.Menu aria-label={label} selectionMode="single" selectedKeys={new Set([value])} onAction={key => onChange(String(key))}>
          {options.map(option => <Dropdown.Item key={option.id} id={option.id} textValue={option.label}>{option.label}<Dropdown.ItemIndicator /></Dropdown.Item>)}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

export function NavButton({ label, icon, flip, disabled, onPress }: { label: string; icon: IconName; flip?: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onPress}
      className="grid size-9 place-items-center rounded-md text-foreground/80 outline-none transition-colors enabled:hover:bg-block focus-visible:ring-2 focus-visible:ring-accent disabled:text-[var(--ios-label-3)]">
      <Icon name={icon} size={18} className={flip ? 'rotate-180' : ''} />
    </button>
  );
}

export function RailHead({ children }: { children: ReactNode }) {
  return <span className="mt-4 shrink-0 border-t border-border px-3 pb-1 pt-3 text-xs font-semibold text-muted">{children}</span>;
}

export function MobilePlace({ active, onPress, children }: { active: boolean; onPress: () => void; children: ReactNode }) {
  return <button type="button" onClick={onPress} className={`h-8 shrink-0 rounded-md px-3 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-accent ${active ? 'bg-[var(--toss-blue-50)] text-[var(--blue-strong)]' : 'bg-block text-foreground/80'}`}>{children}</button>;
}

/** Drive home: find by kind first, then the work folders, then what came in last. */
export function HomeView({ kindCount, latestOf, roots, countIn, folderDrop, dropFolder, recent, locationOf, selected, onKind, onFolder, onFile, onSelectFile }: {
  kindCount: (kind: DocKind) => number; latestOf: (kind: DocKind) => DocRecord | undefined; roots: Folder[]; countIn: (id: string) => number;
  folderDrop: (id: string | null) => DropProps; dropFolder: string | null; recent: DocRecord[]; locationOf: (document: DocRecord) => string; selected: string | null;
  onKind: (kind: DocKind) => void; onFolder: (folder: Folder) => void; onFile: (document: DocRecord) => void; onSelectFile: (document: DocRecord) => void;
}) {
  return (
    <div className="flex flex-col gap-7">
      <section>
        <h2 className="mb-2.5 text-[15px] font-semibold">종류별로 찾기</h2>
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
          {DOC_KINDS.map(kind => {
            const last = latestOf(kind);
            return (
              <li key={kind}>
                <button type="button" onClick={() => onKind(kind)} className="flex w-full flex-col gap-3 rounded-lg border border-[var(--line)] p-3.5 text-left outline-none transition-colors hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
                  <span className="flex items-center gap-2.5">
                    <KindMark kind={kind} />
                    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{DOC_KIND_LABELS[kind]}</span><span className="tabular block text-xs font-semibold" style={{ color: KIND_LOOK[kind].text }}>{kindCount(kind)}개</span></span>
                  </span>
                  <span className="truncate text-xs text-muted">{last ? `최근 · ${last.name}` : '아직 없어요'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h2 className="mb-2.5 text-[15px] font-semibold">업무 폴더</h2>
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
          {roots.map(folder => (
            <li key={folder.id} {...folderDrop(folder.id)}>
              <button type="button" onClick={() => onFolder(folder)} className={`flex h-14 w-full items-center gap-3 rounded-lg border px-3.5 text-left outline-none transition-colors hover:bg-block focus-visible:ring-2 focus-visible:ring-accent ${folder.id === INBOX_FOLDER_ID ? 'border-[var(--toss-blue-100)] bg-[var(--toss-blue-50)]/50' : 'border-[var(--line)]'} ${dropFolder === folder.id ? 'ring-2 ring-accent' : ''}`}>
                {folder.id === INBOX_FOLDER_ID ? <Icon name="inbox" size={20} className="text-accent" /> : <FolderGlyph size={24} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{folder.name}</span>
                  <span className="tabular block text-xs text-muted">{folder.id === INBOX_FOLDER_ID ? `정리 전 ${countIn(folder.id)}개` : `파일 ${countIn(folder.id)}개`}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-2.5 text-[15px] font-semibold">최근 올린 문서</h2>
        <ul className="overflow-hidden rounded-lg border border-[var(--line)]">
          {recent.map(document => (
            <li key={document.id} className="border-b border-border last:border-0">
              <button type="button" onClick={() => onSelectFile(document)} onDoubleClick={() => onFile(document)} aria-pressed={selected === document.id}
                className={`flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${selected === document.id ? 'bg-[var(--toss-blue-50)]' : 'hover:bg-block'}`}>
                <FileGlyph extension={document.extension} size={24} />
                <span className="min-w-0 flex-1 truncate font-medium">{document.name}</span>
                <span className="hidden sm:block"><KindTag kind={document.kind} /></span>
                <span className="hidden w-48 truncate text-muted lg:block">{locationOf(document)}</span>
                <span className="tabular w-24 shrink-0 text-right text-muted">{formatDateTime(document.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function Tree({ folder, depth, folderId, expanded, childrenOf, dropFolder, folderDrop, countIn, onToggle, onOpen }: {
  folder: Folder; depth: number; folderId: string | null | undefined; expanded: Set<string>; childrenOf: (id: string | null) => Folder[]; dropFolder: string | null; countIn: (id: string) => number;
  folderDrop: (id: string | null) => DropProps; onToggle: (id: string) => void; onOpen: (id: string) => void;
}) {
  const children = childrenOf(folder.id);
  const isOpen = expanded.has(folder.id);
  const active = folderId === folder.id;
  const count = countIn(folder.id);
  return (
    <>
      <div {...folderDrop(folder.id)} className={`flex h-8 shrink-0 items-center gap-0.5 rounded-md pr-2 text-[13px] font-medium transition-colors ${active ? 'bg-[var(--toss-blue-50)] text-[var(--blue-strong)]' : 'text-foreground/80 hover:bg-block'} ${dropFolder === folder.id ? 'ring-2 ring-accent' : ''}`} style={{ paddingLeft: depth * 12 }}>
        <button type="button" aria-label={isOpen ? `${folder.name} 접기` : `${folder.name} 펼치기`} onClick={() => onToggle(folder.id)} className={`grid size-6 shrink-0 place-items-center rounded text-muted outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-accent ${children.length ? '' : 'invisible'}`}>
          <Icon name="chevron" size={14} className={isOpen ? 'rotate-90' : ''} />
        </button>
        <button type="button" aria-current={active ? 'true' : undefined} onClick={() => onOpen(folder.id)} title={folder.name} className="flex h-full min-w-0 flex-1 items-center gap-2 text-left outline-none">
          <FolderGlyph size={16} open={active} /><span className="min-w-0 flex-1 truncate">{folder.name}</span>{count > 0 && <span className="tabular text-[11px] font-normal text-muted">{count}</span>}
        </button>
      </div>
      {isOpen && children.map(child => <Tree key={child.id} folder={child} depth={depth + 1} folderId={folderId} expanded={expanded} childrenOf={childrenOf} dropFolder={dropFolder} folderDrop={folderDrop} countIn={countIn} onToggle={onToggle} onOpen={onOpen} />)}
    </>
  );
}

/** What is in the place or folder, broken down by kind and format, so the mix is visible before opening anything. */
export function PlaceDetails({ name, kind, documents, onDownload }: { name: string; kind: DocKind | null; documents: DocRecord[]; onDownload: (() => void) | null }) {
  const total = documents.length;
  const kinds = DOC_KINDS.map(item => ({ item, count: documents.filter(document => document.kind === item).length })).filter(row => row.count);
  const formats = FORMAT_GROUPS.map(group => ({ group, count: documents.filter(document => formatGroupOf(document.extension) === group.id).length })).filter(row => row.count);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 pt-2 text-center">
        {kind ? <KindMark kind={kind} size={56} /> : <FolderGlyph size={56} open />}
        <strong className="text-sm">{name}</strong>
        <span className="tabular text-xs text-muted">파일 {total}개</span>
      </div>
      {kinds.length > 0 && !kind && (
        <div>
          <h3 className="mb-2 text-xs font-semibold text-muted">종류별 구성</h3>
          <span className="mb-3 flex h-2 w-full overflow-hidden rounded-full bg-block-strong">
            {kinds.map(({ item, count }) => <span key={item} style={{ width: `${count / total * 100}%`, background: KIND_LOOK[item].solid }} />)}
          </span>
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {kinds.map(({ item, count }) => <li key={item} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: KIND_LOOK[item].solid }} /><span className="flex-1">{DOC_KIND_LABELS[item]}</span><span className="tabular text-muted">{count}개</span></li>)}
          </ul>
        </div>
      )}
      {formats.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold text-muted">형식별</h3>
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {formats.map(({ group, count }) => <li key={group.id} className="flex items-center gap-2"><FileGlyph extension={group.extensions[0] ?? 'zip'} size={16} /><span className="flex-1">{group.label}</span><span className="tabular text-muted">{count}개</span></li>)}
          </ul>
        </div>
      )}
      {onDownload && <Button size="sm" variant="tertiary" onPress={onDownload}><Icon name="download" size={16} />폴더 내려받기</Button>}
    </div>
  );
}

export function FileDetails({ document, versions, path, onOpen, onSelect, onKind, onDownload }: { document: DocRecord; versions: DocRecord[]; path: string; onOpen: () => void; onSelect: (id: string) => void; onKind: () => void; onDownload: () => void }) {
  const rows: [string, ReactNode][] = [
    ['형식', typeName(document)],
    ['크기', sizeLabel(document.bytes)],
    ['위치', path],
    ['올린 날짜', formatDateTime(document.createdAt)],
    ['올린 사람', roleInfo(document.uploadedBy).label],
    ['버전', `v${document.version}${document.isLatest ? ' (최신)' : ' (이전)'}`],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="h-36 overflow-hidden rounded-lg border border-border bg-block"><Thumbnail document={document} /></div>
      <strong className="break-all text-sm">{document.name}</strong>
      <div className="flex items-center gap-2 rounded-md border border-[var(--line)] px-3 py-2">
        <span className="text-xs text-muted">종류</span><KindTag kind={document.kind} />
        <button type="button" onClick={onKind} className="ml-auto text-xs font-medium text-accent outline-none hover:underline focus-visible:underline">바꾸기</button>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="primary" className="flex-1" onPress={onOpen}>열기</Button>
        <Button size="sm" variant="tertiary" className="flex-1" onPress={onDownload}>내려받기</Button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[13px]">
        {rows.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted">{label}</dt><dd className="tabular min-w-0 break-words text-right">{value}</dd></div>)}
      </dl>
      <p className="rounded-md bg-block p-3 text-xs text-muted">분류 근거 · {document.classification.reason}</p>
      {versions.length > 1 && (
        <div>
          <h3 className="mb-1.5 text-xs font-medium text-muted">버전</h3>
          <ul className="flex flex-col">
            {versions.map(version => (
              <li key={version.id}>
                <button type="button" onClick={() => onSelect(version.id)} className={`flex h-9 w-full items-center justify-between rounded-md px-3 text-[13px] transition-colors hover:bg-stat ${version.id === document.id ? 'font-semibold text-accent' : ''}`}>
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

export function KindDialog({ document, onClose, onSave }: { document: DocRecord | null; onClose: () => void; onSave: (kind: DocKind) => Promise<void> }) {
  return (
    <Dialog title="종류 바꾸기" open={document !== null} onClose={onClose} size="sm">
      {document && <KindForm key={document.id} document={document} onClose={onClose} onSave={onSave} />}
    </Dialog>
  );
}

function KindForm({ document, onClose, onSave }: { document: DocRecord; onClose: () => void; onSave: (kind: DocKind) => Promise<void> }) {
  const [kind, setKind] = useState<DocKind>(document.kind);
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-sm font-medium"><FileGlyph extension={document.extension} size={20} /><span className="truncate">{document.name}</span></p>
      <RadioGroup label="문서 종류" name="doc-kind" value={kind} onChange={setKind} options={DOC_KINDS.map(item => ({ id: item, label: DOC_KIND_LABELS[item] }))} />
      <div className="flex justify-end gap-2"><Button variant="tertiary" onPress={onClose}>취소</Button><Button variant="primary" isDisabled={kind === document.kind} onPress={() => void onSave(kind)}>바꾸기</Button></div>
    </div>
  );
}

export type Naming = { mode: 'folder-new' } | { mode: 'folder'; id: string; name: string } | { mode: 'file'; id: string; name: string };

export function NameDialog({ naming, onClose, onSubmit }: { naming: Naming | null; onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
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

export function MoveDialog({ document, folders, onClose, onMove }: { document: DocRecord | null; folders: Folder[]; onClose: () => void; onMove: (folderId: string | null) => Promise<void> }) {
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
          <ul role="listbox" aria-label="옮길 폴더" className="max-h-72 overflow-y-auto rounded-lg border border-border p-1">
            {rows.map(row => {
              const here = row.id === document.folderId;
              return (
                <li key={row.id ?? 'root'} role="option" aria-selected={target === row.id}>
                  <button type="button" disabled={here} onClick={() => setTarget(row.id)} style={{ paddingLeft: 12 + row.depth * 16 }}
                    className={`flex h-9 w-full items-center gap-2 rounded-md pr-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent disabled:text-muted ${target === row.id ? 'bg-stat font-medium text-accent' : 'enabled:hover:bg-block'}`}>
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
export function OrganizeDialog({ onClose }: { onClose: () => void }) {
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
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {suggestions.map(({ document, hit }) => (
          <li key={document.id} className="flex items-center gap-3 px-3 py-2.5">
            <FileGlyph extension={document.extension} size={24} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2"><span className="truncate text-sm font-medium">{document.name}</span><KindTag kind={document.kind} /></span>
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
export function DocumentViewer({ document, versions, onClose, onSelect, onDownload }: { document: DocRecord | null; versions: DocRecord[]; onClose: () => void; onSelect: (id: string) => void; onDownload: (document: DocRecord) => void }) {
  const kind = document ? previewKind(document.extension) : 'none';
  const rows = document && kind === 'table' ? parseCsv(document.text) : [];
  const caption = rows.length > 1 && rows[0].length === 1 ? rows[0][0] : null;
  const table = caption ? rows.slice(1) : rows;
  return (
    <Dialog title={document?.name ?? '문서'} open={document !== null} onClose={onClose} size="cover"
      footer={document && <Button variant="primary" onPress={() => onDownload(document)}><Icon name="download" size={16} />내려받기</Button>}>
      {document && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
            <KindTag kind={document.kind} />
            <span className="font-medium text-foreground">{typeName(document)}</span>
            <span className="tabular">{sizeLabel(document.bytes)}</span>
            <span className="tabular">{formatDateTime(document.createdAt)} · {roleInfo(document.uploadedBy).label}</span>
            {document.synthetic && <span>합성자료</span>}
            {versions.length > 1 && (
              <span className="ml-auto"><Segmented label="버전" value={document.id} onChange={onSelect} options={versions.map(version => ({ id: version.id, label: `v${version.version}${version.isLatest ? ' 최신' : ''}` }))} /></span>
            )}
          </div>
          {kind === 'text' && <pre className="min-h-[50vh] overflow-auto whitespace-pre-wrap rounded-lg bg-block p-6 font-sans text-[15px] leading-relaxed">{document.text}</pre>}
          {kind === 'table' && (
            <div className="max-h-[70vh] overflow-auto rounded-lg border border-border">
              {caption && <p className="border-b border-border px-4 py-2 text-[13px] text-muted">{caption}</p>}
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-block"><tr>{(table[0] ?? []).map((cell, index) => <th key={index} className="tabular border-b border-border px-4 py-2 text-left text-xs font-medium text-muted">{cell}</th>)}</tr></thead>
                <tbody>{table.slice(1).map((row, index) => <tr key={index} className="border-b border-border/60 last:border-0">{row.map((cell, cellIndex) => <td key={cellIndex} className="tabular px-4 py-2">{cell}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
          {kind === 'image' && document.blob && (
            // eslint-disable-next-line @next/next/no-img-element
            <div className="grid min-h-[50vh] place-items-center rounded-lg bg-block p-4"><img src={objectUrl(document.blob)} alt={document.name} className="max-h-[70vh] max-w-full rounded-md" /></div>
          )}
          {kind === 'pdf' && document.blob && <iframe title={document.name} src={objectUrl(document.blob)} className="h-[72vh] w-full rounded-lg border border-border" />}
          {(kind === 'none' || ((kind === 'image' || kind === 'pdf') && !document.blob)) && (
            <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-lg bg-block text-center text-sm text-muted">
              <FileGlyph extension={document.extension} size={56} />
              <span>이 형식은 앱 안에서 열 수 없어요</span>
              <Button variant="tertiary" onPress={() => onDownload(document)}><Icon name="download" size={16} />내려받아서 열기</Button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
