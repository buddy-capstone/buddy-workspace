"use client";

import { useEffect, useRef, useState } from 'react';
import { Button, toast } from '@heroui/react';
import { STARTERS, WORK_STARTERS, type AnswerItem } from '@/lib/core/assistant.ts';
import { formatDay } from '@/lib/core/dates.ts';
import { AnswerBlocks } from './assistant-blocks';
import { FileGlyph } from './file-glyph';
import { Avatar, Icon, type IconName } from './ui';
import { WorkCardEditor, WorkCardSummary } from './work-card';
import { useWorkspace, type ChatMessage } from './workspace-context';

/*
 * Messenger-style chat: the assistant on the left with its name, the user on
 * the right, the time next to each bubble. A work card arrives as a message
 * and stays editable in place; later sentences revise the same card.
 */

const ITEM_ICONS: Record<AnswerItem['kind'], IconName> = { work: 'board', task: 'check', event: 'calendar', document: 'file' };
const TIME = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hour12: true });
const timeOf = (at: string) => TIME.format(new Date(at));
type Status = { mode: 'openai' | 'local'; model: string | null; prompts: string[]; card_prompts: string[] };

export function AssistantView() {
  const { chat, sendChat, clearChat, today, me } = useWorkspace();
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

  return (
    <div data-view="assistant" className="flex h-[calc(100dvh-112px)] flex-col md:h-dvh">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur-xl md:px-8">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-2xl bg-accent text-sm font-semibold text-accent-foreground">b.</span>
        <div className="min-w-0 leading-5">
          <h1 className="text-[15px] font-semibold">BUDDY AI</h1>
          <p className="truncate text-xs text-muted">{status?.mode === 'openai' ? status.model : 'AI 꺼짐'}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {chat.length > 0 && <Button isIconOnly size="sm" variant="ghost" aria-label="새 대화" onPress={clearChat}><Icon name="edit" size={16} /></Button>}
        </div>
      </header>

      <>
        <div className="min-h-0 flex-1 overflow-y-auto bg-surface">
          <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-4 py-5">
            <p className="tabular mx-auto px-3 py-1 text-xs font-medium text-muted">{today.slice(0, 4)}년 {formatDay(today)}</p>
            {chat.length === 0 && (
              <div className="flex gap-2.5">
                <Avatar name="b" size={36} accent className="rounded-2xl" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <span className="text-xs font-medium text-foreground/70">BUDDY AI</span>
                  <Starters label="물어보기" items={prompts.slice(0, 5)} onPick={value => void submit(value)} />
                  <Starters label="업무 만들기" items={[...(status?.card_prompts ?? []), ...WORK_STARTERS].slice(0, 3)} onPick={value => void submit(value)} />
                </div>
              </div>
            )}
            {chat.map((message, index) => message.from === 'user'
              ? <Mine key={message.id} message={message} />
              : <Reply key={message.id} message={message} onAsk={value => void submit(value)} isLast={message === last} showName={chat[index - 1]?.from !== 'assistant'} />)}
            {busy && <p className="pl-12 text-sm text-muted">…</p>}
            <div ref={end} />
          </div>
        </div>

        <div className="shrink-0 border-t border-border bg-surface px-3 py-2.5 md:px-6">
          <form className="mx-auto flex w-full max-w-[760px] flex-col gap-2" onSubmit={event => { event.preventDefault(); void submit(); }}>
            {chat.length > 0 && (
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" aria-label="자주 쓰는 질문">
                {prompts.map(prompt => (
                  <button key={prompt} type="button" disabled={busy} onClick={() => void submit(prompt)} className="flex h-8 shrink-0 items-center rounded-full bg-block px-3 text-[13px] text-foreground/80 outline-none transition-colors hover:bg-[var(--toss-blue-50)] hover:text-accent focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50">{prompt}</button>
                ))}
              </div>
            )}
            {files.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`} className="flex h-8 items-center gap-1.5 rounded-lg bg-block pl-2 pr-1 text-[13px]">
                    <FileGlyph extension={file.name.slice(file.name.lastIndexOf('.') + 1)} size={18} />
                    <span className="max-w-48 truncate">{file.name}</span>
                    <button type="button" aria-label={`${file.name} 빼기`} onClick={() => setFiles(files.filter((_, at) => at !== index))} className="grid size-6 place-items-center rounded-full text-muted outline-none hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"><Icon name="close" size={14} /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-end gap-2">
              <input ref={picker} type="file" multiple hidden onChange={event => { setFiles([...files, ...(event.target.files ?? [])].slice(0, 10)); event.target.value = ''; }} />
              <Button isIconOnly variant="ghost" aria-label="파일 첨부" className="shrink-0" onPress={() => picker.current?.click()}><Icon name="clip" size={18} /></Button>
              <textarea aria-label="메시지" rows={1} maxLength={500} value={text} placeholder="받은 업무나 질문"
                onChange={event => setText(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); } }}
                className="max-h-40 min-h-11 flex-1 resize-none rounded-[22px] bg-block px-4 py-2.5 text-[15px] outline-none transition-colors [field-sizing:content] placeholder:text-muted focus:bg-surface focus:ring-2 focus:ring-accent/30" />
              <Button type="submit" isIconOnly variant="primary" aria-label="보내기" isDisabled={busy || (!text.trim() && !files.length)} className="shrink-0"><Icon name="send" size={18} /></Button>
            </div>
          </form>
          <p className="sr-only">{me.name} 님으로 보내요</p>
        </div>
      </>
    </div>
  );
}

function Starters({ label, items, onPick }: { label: string; items: string[]; onPick: (value: string) => void }) {
  return (
    <div className="max-w-[520px] overflow-hidden rounded-[20px] bg-bubble">
      <p className="px-4 pb-1 pt-3 text-xs font-medium text-muted">{label}</p>
      <ul className="pb-1.5">
        {items.map(item => (
          <li key={item}>
            <button type="button" onClick={() => onPick(item)} className="flex min-h-10 w-full items-center gap-2 px-4 py-1.5 text-left text-sm outline-none transition-colors hover:bg-stat hover:text-accent focus-visible:bg-stat">
              <span className="min-w-0 flex-1">{item}</span><Icon name="chevron" size={14} className="shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Mine({ message }: { message: ChatMessage }) {
  return (
    <div className="flex items-end justify-end gap-1.5">
      <time className="tabular shrink-0 pb-0.5 text-[11px] text-foreground/50">{timeOf(message.at)}</time>
      <div className="flex max-w-[78%] flex-col items-end gap-1">
        {message.files?.map(name => (
          <span key={name} className="flex items-center gap-2 rounded-[20px] rounded-br-md bg-bubble px-3 py-2 text-[13px]"><FileGlyph extension={name.slice(name.lastIndexOf('.') + 1)} size={22} /><span className="max-w-56 truncate font-medium">{name}</span></span>
        ))}
        {message.text && <p className="whitespace-pre-wrap rounded-[20px] rounded-br-md bg-accent px-3.5 py-2 text-[15px] leading-relaxed text-accent-foreground">{message.text}</p>}
      </div>
    </div>
  );
}

function Reply({ message, onAsk, isLast, showName }: { message: ChatMessage; onAsk: (text: string) => void; isLast: boolean; showName: boolean }) {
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
    <div className="flex gap-2.5">
      {showName ? <Avatar name="b" size={36} accent className="rounded-2xl" /> : <span className="w-9 shrink-0" />}
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        {showName && <span className="text-xs font-medium text-foreground/70">BUDDY AI</span>}
        <div className="flex max-w-full items-end gap-1.5">
          <div className="min-w-0 max-w-[520px] rounded-[20px] rounded-bl-md bg-bubble px-3.5 py-2 text-[15px] leading-relaxed">
            <p className={reply?.intent === 'refuse' ? 'font-medium' : ''}>{message.text}</p>
            {reply && reply.lines.length > 0 && (
              <ul className="mt-1 flex flex-col gap-0.5">
                {reply.lines.map(line => <li key={line} className="flex gap-2"><span aria-hidden="true" className="text-muted">·</span>{line}</li>)}
              </ul>
            )}
          </div>
          <time className="tabular shrink-0 pb-0.5 text-[11px] text-foreground/50">{timeOf(message.at)}</time>
        </div>

        {reply?.blocks && reply.blocks.length > 0 && <AnswerBlocks blocks={reply.blocks} />}

        {reply && reply.items.length > 0 && (
          <ul className="w-full max-w-[520px] overflow-hidden rounded-[20px] bg-bubble py-1">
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
              <button key={suggestion} type="button" onClick={() => onAsk(suggestion)} className="flex h-8 items-center rounded-full border border-border bg-surface px-3 text-[13px] font-medium text-foreground/80 outline-none transition-colors hover:border-accent hover:text-accent focus-visible:ring-2 focus-visible:ring-accent">
                {suggestion}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
