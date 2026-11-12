"use client";

import { useMemo, useRef, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { formatDateTime } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import { DOC_KIND_LABELS, downloadDocument, formatBytes, type DocRecord } from '@/lib/documents.ts';
import { Dialog, Empty, Icon, inputClass, PageHeader } from './ui';
import { useWorkspace } from './workspace-context';

export function DocumentsView() {
  const { data, uploadFiles, openCase } = useWorkspace();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [latestOnly, setLatestOnly] = useState(true);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const roots = data.folders.filter(folder => folder.parentId === null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const childrenOf = (id: string) => data.folders.filter(folder => folder.parentId === id);
  const current = data.folders.find(folder => folder.id === folderId) ?? null;
  const scope = useMemo(() => {
    if (!current) return null;
    return new Set([current.id, ...data.folders.filter(folder => folder.parentId === current.id).map(folder => folder.id)]);
  }, [current, data.folders]);
  const search = query.trim().toLowerCase();
  const documents = data.documents
    .filter(document => (!scope || (document.folderId && scope.has(document.folderId))) && (!latestOnly || document.isLatest) && (!search || `${document.name} ${document.caseId ?? ''} ${DOC_KIND_LABELS[document.kind]}`.toLowerCase().includes(search)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name, 'ko'));
  const detail = data.documents.find(document => document.id === detailId) ?? null;
  const upload = (files: FileList | File[] | null) => {
    if (!files?.length) return;
    void uploadFiles([...files], { folderId: current?.id ?? null, workId: current?.workId ?? null });
  };
  const count = (ids: Set<string>) => data.documents.filter(document => document.isLatest && document.folderId && ids.has(document.folderId)).length;

  return (
    <>
      <PageHeader title="문서" meta={`최신본 ${data.documents.filter(document => document.isLatest).length}건`}
        actions={<>
          <input ref={picker} type="file" multiple hidden onChange={event => { upload(event.target.files); event.target.value = ''; }} />
          <Button variant="primary" onPress={() => picker.current?.click()}><Icon name="upload" size={16} />올리기</Button>
        </>} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="폴더" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-2 lg:flex-col lg:overflow-visible">
          <FolderButton label="전체" active={folderId === null} count={data.documents.filter(document => document.isLatest).length} onClick={() => setFolderId(null)} />
          {roots.map(root => (
            <div key={root.id} className="flex gap-1 lg:flex-col">
              <FolderButton label={root.name} active={folderId === root.id} count={count(new Set([root.id, ...childrenOf(root.id).map(folder => folder.id)]))} onClick={() => setFolderId(root.id)} />
              {childrenOf(root.id).map(child => <FolderButton key={child.id} label={child.name} nested active={folderId === child.id} count={count(new Set([child.id]))} onClick={() => setFolderId(child.id)} />)}
            </div>
          ))}
        </nav>

        <section
          onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={event => { event.preventDefault(); setDragging(false); upload(event.dataTransfer.files); }}
          className={`min-w-0 rounded-xl border bg-surface ${dragging ? 'border-accent ring-2 ring-accent/20' : 'border-border'}`}>
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
            <label className="relative min-w-40 flex-1">
              <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-3 text-muted" />
              <input aria-label="문서 검색" type="search" placeholder="문서 검색" value={query} onChange={event => setQuery(event.target.value)} className={`${inputClass} pl-9`} />
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={latestOnly} onChange={event => setLatestOnly(event.target.checked)} className="size-4 accent-[var(--accent)]" />최신본만</label>
          </div>
          {documents.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] table-fixed text-sm">
                <thead><tr className="border-b border-border text-left text-xs text-muted"><th className="px-4 py-2.5 font-medium">이름</th><th className="w-28 px-2 py-2.5 font-medium">유형</th><th className="w-24 px-2 py-2.5 font-medium">버전</th><th className="w-32 px-2 py-2.5 font-medium">등록</th><th className="w-24 px-4 py-2.5 text-right font-medium">크기</th></tr></thead>
                <tbody>
                  {documents.map(document => (
                    <tr key={document.id} className="border-b border-border/60 last:border-0 hover:bg-default/50">
                      <td className="px-4 py-2.5"><button type="button" onClick={() => setDetailId(document.id)} className="flex w-full items-center gap-2 text-left hover:text-accent"><Icon name="file" size={16} className="text-muted" /><span className="truncate">{document.name}</span></button></td>
                      <td className="whitespace-nowrap px-2 py-2.5"><Chip size="sm" variant="soft" color={document.kind === 'UNCLASSIFIED' ? 'warning' : 'default'}>{DOC_KIND_LABELS[document.kind]}</Chip></td>
                      <td className="tabular whitespace-nowrap px-2 py-2.5">v{document.version}{document.isLatest ? <span className="ml-1.5 text-xs font-semibold text-accent">최신</span> : <span className="ml-1.5 text-xs text-muted">이전</span>}</td>
                      <td className="tabular whitespace-nowrap px-2 py-2.5 text-muted">{formatDateTime(document.createdAt)}</td>
                      <td className="tabular whitespace-nowrap px-4 py-2.5 text-right text-muted">{formatBytes(document.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="p-4"><Empty icon="folder">{search ? '검색 결과가 없어요' : '문서를 끌어다 놓거나 올리기를 눌러 주세요'}</Empty></div>}
        </section>
      </div>

      <DocumentDialog document={detail} versions={detail ? data.documents.filter(item => item.name === detail.name && item.folderId === detail.folderId && item.caseId === detail.caseId).sort((a, b) => b.version - a.version) : []}
        onClose={() => setDetailId(null)} onSelect={setDetailId} onOpenCase={id => { setDetailId(null); openCase(id); }} />
    </>
  );
}

function FolderButton({ label, count, active, nested = false, onClick }: { label: string; count: number; active: boolean; nested?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-current={active ? 'true' : undefined} onClick={onClick}
      className={`flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent lg:w-full ${nested ? 'lg:pl-8' : ''} ${active ? 'bg-accent-soft font-semibold text-accent-soft-foreground' : 'hover:bg-default'}`}>
      {!nested && <Icon name="folder" size={16} />}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="tabular text-xs text-muted">{count}</span>
    </button>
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
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Chip size="sm" variant="soft" color={document.kind === 'UNCLASSIFIED' ? 'warning' : 'default'}>{DOC_KIND_LABELS[document.kind]}</Chip>
            <Chip size="sm" variant="soft" color={document.isLatest ? 'accent' : 'default'}>v{document.version} {document.isLatest ? '최신' : '이전'}</Chip>
            {document.synthetic && <Chip size="sm" variant="soft">합성자료</Chip>}
            <span className="text-muted">{roleInfo(document.uploadedBy).label} · {formatDateTime(document.createdAt)}</span>
          </div>
          <p className="text-sm text-muted">분류 근거 · {document.classification.reason}</p>
          {document.text
            ? <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-default p-4 font-sans text-sm leading-relaxed">{document.text}</pre>
            : <p className="rounded-lg bg-default p-4 text-sm text-muted">이 형식은 미리보기를 지원하지 않아요. 원본을 내려받아 확인해 주세요.</p>}
          {versions.length > 1 && (
            <div>
              <h3 className="mb-1.5 text-sm font-semibold">버전</h3>
              <ul className="rounded-lg border border-border">
                {versions.map(version => (
                  <li key={version.id} className="border-b border-border/60 last:border-0">
                    <button type="button" onClick={() => onSelect?.(version.id)} className={`flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-default/60 ${version.id === document.id ? 'font-semibold' : ''}`}>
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
