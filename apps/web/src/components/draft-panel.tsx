"use client";

import { useEffect, useState } from 'react';
import { Button, toast } from '@heroui/react';
import { Icon } from './ui';
import { api, useLinked } from './linked';

/*
 * A draft BUDDY wrote from the portal's data, opened beside the screen like a
 * document. The API makes it by rules each time it is read, so it follows the
 * portal: a ticked row, an account a student entered, a changed amount all give
 * a new draft within seconds. The officer can edit it and keep the edit; when
 * the portal moves on, a kept edit says it was made from older data.
 * Nothing is sent from here: the text is copied into the portal or a message.
 */

export type DraftKind = 'roster-return' | 'account-office' | 'account-student' | 'recheck-student' | 'deadline-request' | 'allocation-brief';
type Saved = { body: string; fingerprint: string; saved_at: string; saved_by: string; stale: boolean };
type Draft = {
  kind: DraftKind; kind_label: string; ref: string; title: string; to: string; body: string; checks: string[]; sources: string[];
  fingerprint: string; saved: Saved | null; can_edit: boolean; made_at: string;
};

const SOURCES: Record<string, string> = { R1: '학적', R2: '기수혜', R3: '계좌', R5: '예산', R6: '결의', R7: '받은 명단', R8: '등록 장학생', R9: '기금 공문', E2: '금액 변경' };
const CLOCK = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });

export function DraftPanel({ kind, refId, params, onClose }: { kind: DraftKind; refId: string; params?: Record<string, string>; onClose: () => void }) {
  const query = new URLSearchParams({ ref: refId, ...params }).toString();
  const { data, problem, reload } = useLinked<Draft>(`/api/backend/buddy/drafts/${kind}?${query}`);
  const [text, setText] = useState<string | null>(null);
  const [editedFrom, setEditedFrom] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const base = data ? data.saved?.body ?? data.body : '';
  const shown = text ?? base;
  const dirty = text !== null && text !== base;
  const stale = dirty ? editedFrom !== null && editedFrom !== data?.fingerprint : Boolean(data?.saved?.stale);

  const edit = (value: string) => {
    if (text === null) setEditedFrom(data?.saved?.fingerprint ?? data?.fingerprint ?? null);
    setText(value);
  };
  const save = async () => {
    if (!data) return;
    setBusy(true);
    try {
      await api(`/api/backend/buddy/drafts/${kind}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: refId, body: shown, fingerprint: editedFrom ?? data.fingerprint }) });
      await reload();
      setText(null);
      setEditedFrom(null);
      toast.success('초안을 저장했어요');
    } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(false); }
  };
  const remake = async () => {
    if ((dirty || data?.saved) && !window.confirm('고친 내용이 사라지고 지금 포털 자료로 다시 만들어요.')) return;
    setBusy(true);
    try {
      if (data?.saved) await api(`/api/backend/buddy/drafts/${kind}/reset`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: refId }) });
      await reload();
      setText(null);
      setEditedFrom(null);
    } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(false); }
  };
  const copy = () => void navigator.clipboard.writeText(shown).then(() => toast.success('복사했어요'));

  const state = !data ? null
    : stale ? <span className="text-danger">포털 자료 바뀜</span>
    : dirty ? <span className="text-warning">고치는 중 · 저장 안 됨</span>
    : data.saved ? <span>저장됨 · {CLOCK.format(new Date(data.saved.saved_at))} {data.saved.saved_by}</span>
    : <span className="text-success">자동 작성 · {CLOCK.format(new Date(data.made_at))}</span>;

  return (
    <aside role="dialog" aria-label={data?.title ?? '초안'} className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-[var(--line)] bg-surface shadow-[-12px_0_32px_rgb(0_27_55/0.08)] sm:w-[600px]">
      <header className="flex items-start gap-3 border-b border-[var(--line)] px-5 py-4">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-muted">{data?.kind_label ?? '초안'}{data && <> · {data.to}</>}</span>
          <span className="block truncate text-[17px] font-semibold">{data?.title ?? '불러오는 중'}</span>
        </span>
        <button type="button" aria-label="닫기" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-md text-muted outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent/40"><Icon name="close" size={18} /></button>
      </header>

      <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--band)] px-5 py-2 text-[13px] text-[var(--band-text)]">
        {problem ? <span className="font-medium text-danger">{problem}</span> : state}
        {data && <span className="ml-auto truncate text-muted">근거 {data.sources.map(code => SOURCES[code] ?? code).join(' · ')}</span>}
      </div>

      {data && data.checks.length > 0 && (
        <ul className="border-b border-[var(--line)] px-5 py-2">
          {data.checks.map(item => <li key={item} className="flex items-center gap-2 py-0.5 text-[13px] font-medium text-danger"><Icon name="warning" size={14} />{item}</li>)}
        </ul>
      )}

      <textarea aria-label="초안 내용" value={shown} readOnly={!data?.can_edit} onChange={event => edit(event.target.value)} spellCheck={false}
        placeholder={data ? '보낼 내용이 없어요' : ''}
        className="min-h-0 flex-1 resize-none bg-surface px-6 py-5 font-sans text-[15px] leading-relaxed text-foreground outline-none" />

      <footer className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] px-5 py-3">
        {data?.can_edit && <Button variant={stale ? 'primary' : 'outline'} size="sm" isDisabled={busy} onPress={() => void remake()}><Icon name="reset" size={16} />다시 만들기</Button>}
        <span className="flex-1" />
        <Button variant="outline" size="sm" isDisabled={!shown} onPress={copy}>복사</Button>
        {data?.can_edit && <Button variant="primary" size="sm" isDisabled={busy || !dirty} onPress={() => void save()}>저장</Button>}
      </footer>
    </aside>
  );
}
