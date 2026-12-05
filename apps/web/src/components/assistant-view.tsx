"use client";

import { useEffect, useRef, useState } from 'react';
import { Button, toast } from '@heroui/react';
import { STARTERS, WORK_STARTERS, type AnswerItem } from '@/lib/core/assistant.ts';
import { AnswerBlocks } from './assistant-blocks';
import { FileGlyph } from './file-glyph';
import { Icon, type IconName } from './ui';
import { WorkCardEditor, WorkCardSummary } from './work-card';
import { GENERAL_THREAD, useWorkspace, type ChatMessage } from './workspace-context';

/*
 * A chat assistant's page: a list of conversations on the left; on the right a
 * greeting and one large input box in the middle of an empty conversation,
 * which moves to the bottom once there are messages. The user's words sit in a
 * grey block on the right, the answer is plain text across the column. A work
 * card arrives as part of an answer and stays editable in place.
 */

const ITEM_ICONS: Record<AnswerItem['kind'], IconName> = { work: 'board', task: 'check', event: 'calendar', document: 'file' };
type Status = { mode: 'openai' | 'anthropic' | 'local'; model: string | null; prompts: string[]; card_prompts: string[] };
/** "claude-sonnet-5-5" → "Sonnet 5.5"; other names as they are. */
const modelName = (id: string) => {
  const found = id.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/);
  return found ? `${found[1][0].toUpperCase()}${found[1].slice(1)} ${found[2]}${found[3] ? `.${found[3]}` : ''}` : id;
};

export function AssistantView() {
  const { chat, sendChat, clearChat, me, data, seat, thread, threads, openThread, takeNotice, openWork, setView, openTool } = useWorkspace();
  const [waiting, setWaiting] = useState<{ doc_no: string; title: string; sender: string; dated_on?: string }[]>([]);
  const works = data.works.filter(work => !work.closedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const current = works.find(work => work.id === thread) ?? null;
  const taken = new Set(data.works.map(work => work.brief?.docNo).filter(Boolean));
  const fresh = waiting.filter(item => !taken.has(item.doc_no));
  useEffect(() => {
    if (!seat.views.includes('regional')) return;
    fetch('/api/backend/buddy/intake/notices', { cache: 'no-store' }).then(response => (response.ok ? response.json() : { items: [] })).then((body: { items: typeof waiting }) => setWaiting(body.items)).catch(() => undefined);
  }, [seat.views, data.works.length]);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat.length, busy]);
  useEffect(() => {
    fetch('/api/backend/buddy/assistant/status', { cache: 'no-store' }).then(response => (response.ok ? response.json() : null)).then(setStatus).catch(() => undefined);
  }, []);
  const prompts = status?.prompts.length ? status.prompts : STARTERS;
  const submit = async (value = text) => {
    if (busy || (!value.trim() && !files.length)) return;
    setBusy(true);
    const attached = files;
    setText(''); setFiles([]);
    try { await sendChat(value, attached); } catch { toast.danger('보내지 못했어요. 다시 시도해 주세요.'); } finally { setBusy(false); }
  };
  const last = chat.at(-1);
  const empty = chat.length === 0;
  const model = status && status.mode !== 'local' && status.model ? modelName(status.model) : 'AI 꺼짐';
  const starters = [...prompts.slice(0, 4), ...[...(status?.card_prompts ?? []), ...WORK_STARTERS].slice(0, 2)];

  return (
    <div data-view="assistant" className="flex h-[calc(100dvh-112px)] md:h-dvh">
      <nav aria-label="대화 목록" className="hidden w-64 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-[var(--line)] bg-[var(--block)] p-2 lg:flex">
        <ThreadRow icon="plus" label="새 대화" active={false} busy={false} onPick={() => { openThread(GENERAL_THREAD); if (thread === GENERAL_THREAD) clearChat(); }} />
        <ThreadRow icon="chat" label="일반 대화" active={thread === GENERAL_THREAD} busy={threads.includes(GENERAL_THREAD)} onPick={() => openThread(GENERAL_THREAD)} />
        <p className="px-3 pb-1 pt-4 text-xs text-muted">프로젝트 {works.length}건</p>
        {works.map(work => <ThreadRow key={work.id} icon="folder" label={work.title} active={thread === work.id} busy={threads.includes(work.id)} onPick={() => openThread(work.id)} />)}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col bg-surface">
        <header className="flex h-12 shrink-0 items-center gap-2 px-4 md:px-6">
          <h1 className="min-w-0 truncate text-sm font-semibold">{current ? current.title : '일반 대화'}</h1>
          <div className="ml-auto flex items-center gap-2">
            {current?.tool && <button type="button" onClick={() => openTool(current.tool!.ref)} className="act act--sm act--soft">배분 도구</button>}
            {current && <button type="button" onClick={() => { setView('tasks'); openWork(current.id); }} className="act act--sm act--grey">프로젝트 열기</button>}
            {!empty && <Button isIconOnly size="sm" variant="ghost" aria-label="새 대화" onPress={clearChat}><Icon name="edit" size={16} /></Button>}
          </div>
        </header>
        <div aria-label="대화 목록" className="flex shrink-0 gap-1.5 overflow-x-auto border-y border-[var(--line)] bg-[var(--band)] px-3 py-2 lg:hidden">
          {[{ id: GENERAL_THREAD, title: '일반 대화' }, ...works].map(item => (
            <button key={item.id} type="button" aria-pressed={thread === item.id} onClick={() => openThread(item.id)}
              className={`act act--sm shrink-0 ${thread === item.id ? 'act--soft' : 'act--grey'}`}><span className="max-w-40 truncate">{item.title}</span></button>
          ))}
        </div>

        <div className={empty ? 'hidden' : 'min-h-0 flex-1 overflow-y-auto'}>
          <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-4 py-6">
            {chat.map(message => message.from === 'user'
              ? <Mine key={message.id} message={message} />
              : <Reply key={message.id} message={message} onAsk={value => void submit(value)} isLast={message === last} />)}
            {busy && <p data-busy className="text-sm text-muted">…</p>}
            <div ref={end} />
          </div>
        </div>

        <div className={empty ? 'flex min-h-0 flex-1 flex-col overflow-y-auto px-4' : 'shrink-0 px-4 pb-4'}>
          <div className={`mx-auto flex w-full max-w-[760px] flex-col ${empty ? 'my-auto py-8' : ''}`}>
            {empty && (
              <h2 className="mb-8 flex items-center justify-center gap-3 text-center text-[22px] font-semibold md:text-[28px] leading-tight tracking-tight">
                <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-sm font-semibold text-accent-foreground">b.</span>
                {current ? current.title : `${me.name} 님, 무엇을 도와드릴까요?`}
              </h2>
            )}
            {!empty && (
              <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1" aria-label="자주 쓰는 질문">
                {prompts.map(prompt => (
                  <button key={prompt} type="button" disabled={busy} onClick={() => void submit(prompt)} className="flex h-8 shrink-0 items-center rounded-lg border border-border bg-surface px-3 text-[13px] text-foreground/80 outline-none transition-colors hover:border-accent hover:text-accent focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50">{prompt}</button>
                ))}
              </div>
            )}

            <form onSubmit={event => { event.preventDefault(); void submit(); }}
              className="flex flex-col gap-2 rounded-2xl border border-[var(--line)] bg-surface p-3 shadow-[0_1px_3px_rgb(0_0_0/0.06)] transition-colors focus-within:border-accent">
              {files.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${index}`} className="flex h-8 items-center gap-1.5 rounded-lg bg-block-strong pl-2 pr-1 text-[13px]">
                      <FileGlyph extension={file.name.slice(file.name.lastIndexOf('.') + 1)} size={18} />
                      <span className="max-w-48 truncate">{file.name}</span>
                      <button type="button" aria-label={`${file.name} 빼기`} onClick={() => setFiles(files.filter((_, at) => at !== index))} className="grid size-6 place-items-center rounded-full text-muted outline-none hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"><Icon name="close" size={14} /></button>
                    </li>
                  ))}
                </ul>
              )}
              <textarea aria-label="메시지" rows={empty ? 2 : 1} maxLength={6000} value={text} placeholder="질문 · 받은 업무 · 공문 붙여넣기"
                onChange={event => setText(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); } }}
                className="max-h-48 w-full resize-none bg-transparent px-1 pt-1 text-[15px] leading-relaxed outline-none [field-sizing:content] placeholder:text-muted" />
              <div className="flex items-center gap-2">
                <input ref={picker} type="file" multiple hidden onChange={event => { setFiles([...files, ...(event.target.files ?? [])].slice(0, 10)); event.target.value = ''; }} />
                <button type="button" aria-label="파일 첨부" onClick={() => picker.current?.click()} className="grid size-8 place-items-center rounded-lg text-foreground/70 outline-none transition-colors hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"><Icon name="plus" size={18} /></button>
                <span className="ml-auto truncate text-xs text-muted">{model}</span>
                <button type="submit" aria-label="보내기" disabled={busy || (!text.trim() && !files.length)} className="grid size-8 place-items-center rounded-lg bg-accent text-accent-foreground outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30"><Icon name="up" size={18} /></button>
              </div>
            </form>
            <p className="sr-only">{me.name} 님으로 보내요</p>

            {empty && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {starters.map(item => (
                  <button key={item} type="button" disabled={busy} onClick={() => void submit(item)} className="block h-8 max-w-full truncate rounded-lg border border-border bg-surface px-3 text-[13px] text-foreground/80 outline-none transition-colors hover:border-accent hover:text-accent focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50">{item}</button>
                ))}
              </div>
            )}
            {empty && fresh.length > 0 && !current && (
              <section className="mt-12">
                <p className="mb-3 px-1 text-sm text-muted">포털에 온 공문 {fresh.length}건</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {fresh.map(item => (
                    <button key={item.doc_no} type="button" disabled={busy} onClick={() => { setBusy(true); void takeNotice(item.doc_no).finally(() => setBusy(false)); }}
                      className="group flex flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-surface text-left outline-none transition-colors hover:border-accent focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50">
                      <span className="grid h-20 place-items-center border-b border-border bg-[var(--band)] text-muted group-hover:text-accent"><Icon name="file" size={18} /></span>
                      <span className="flex flex-col gap-0.5 px-3 py-2.5">
                        <span className="truncate text-sm font-semibold">{item.title}</span>
                        <span className="truncate text-xs text-muted">{item.sender}</span>
                        <span className="pt-1 text-[13px] font-semibold text-accent">프로젝트 만들기</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** One row of the conversation list. A dot marks a conversation that has messages. */
function ThreadRow({ icon, label, active, busy, onPick }: { icon: IconName; label: string; active: boolean; busy: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onPick}
      className={`flex h-9 w-full shrink-0 items-center gap-2.5 rounded-lg px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${active ? 'bg-stat font-semibold' : 'hover:bg-stat'}`}>
      <Icon name={icon} size={16} className="text-foreground/70" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {busy && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />}
    </button>
  );
}

function Mine({ message }: { message: ChatMessage }) {
  return (
    <div className="flex justify-end">
      <div className="flex max-w-[78%] flex-col items-end gap-1">
        {message.files?.map(name => (
          <span key={name} className="flex items-center gap-2 rounded-xl bg-block-strong px-3 py-2 text-[13px]"><FileGlyph extension={name.slice(name.lastIndexOf('.') + 1)} size={22} /><span className="max-w-56 truncate font-medium">{name}</span></span>
        ))}
        {message.text && <p className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl bg-block-strong px-4 py-2.5 text-[15px] leading-relaxed">{message.text}</p>}
      </div>
    </div>
  );
}

function Reply({ message, onAsk, isLast }: { message: ChatMessage; onAsk: (text: string) => void; isLast: boolean }) {
  const { data, chat, me, today, setView, openWork, openInDocuments, openPlan, editPlan, attachToPlan, approvePlan, discardPlan } = useWorkspace();
  const reply = message.answer;
  const plan = message.planId ? data.plans.find(item => item.id === message.planId) : undefined;
  // Only the newest message of a card is editable; earlier ones show what it became.
  const newest = plan ? [...chat].reverse().find(item => item.planId === plan.id) === message : false;
  const go = (item: AnswerItem) => {
    if (item.kind === 'work') { setView('tasks'); openWork(item.id); }
    else if (item.kind === 'document') openInDocuments({ documentId: item.id });
    else if (item.workId) { setView('tasks'); openWork(item.workId); }
    else setView('calendar');
  };
  const create = async () => { if (plan) { const result = await approvePlan(plan); if (!result.ok) toast.danger(result.error); } };
  return (
    <div className="flex">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5">
        <div className="flex max-w-full">
          <div className="min-w-0 text-[15px] leading-relaxed">
            <p className={`whitespace-pre-wrap ${reply?.intent === 'refuse' ? 'font-medium' : ''}`}>{message.text}</p>
            {reply && reply.lines.length > 0 && (
              <ul className="mt-1 flex flex-col gap-0.5">
                {reply.lines.map(line => <li key={line} className="flex gap-2"><span aria-hidden="true" className="text-muted">·</span>{line}</li>)}
              </ul>
            )}
          </div>
        </div>

        {reply?.blocks && reply.blocks.length > 0 && <AnswerBlocks blocks={reply.blocks} />}

        {reply && reply.items.length > 0 && (
          <ul className="w-full max-w-[520px] overflow-hidden rounded-xl border border-[var(--line)] py-1">
            {reply.items.map(item => (
              <li key={`${item.kind}-${item.id}`}>
                <button type="button" onClick={() => go(item)} className="flex min-h-11 w-full items-center gap-3 px-3.5 text-left outline-none transition-colors hover:bg-stat focus-visible:bg-stat">
                  <Icon name={ITEM_ICONS[item.kind]} size={18} className="text-muted" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.label}</span>
                  <span className="tabular hidden max-w-[45%] shrink-0 truncate text-xs text-muted sm:inline">{item.meta}</span>
                  <Icon name="chevron" size={14} className="text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {plan && newest && (plan.status === 'draft' && isLast ? (
          <div className="flex w-full max-w-[640px] flex-col gap-2">
            <WorkCardEditor plan={plan} ownerId={me.id} today={today} onChange={editPlan} onAttach={files => void attachToPlan(plan, files)} />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="tertiary" onPress={() => void discardPlan(plan)}>버리기</Button>
              <Button size="sm" variant="primary" isDisabled={!plan.title.trim()} onPress={() => void create()}><Icon name="check" size={16} />업무 만들기</Button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-[520px]">
            <WorkCardSummary plan={plan} action={plan.status === 'approved' ? { label: '업무 열기', run: () => { setView('tasks'); openWork(`work-${plan.id}`); } } : plan.status === 'draft' ? { label: '카드 열기', run: () => openPlan(plan.id) } : undefined} />
          </div>
        ))}

        {isLast && reply && reply.suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {reply.suggestions.map(suggestion => (
              <button key={suggestion} type="button" onClick={() => onAsk(suggestion)} className="flex h-8 items-center rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-foreground/80 outline-none transition-colors hover:border-accent hover:text-accent focus-visible:ring-2 focus-visible:ring-accent">
                {suggestion}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
