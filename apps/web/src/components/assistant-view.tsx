"use client";

import { useEffect, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import { STARTERS, type AnswerItem } from '@/lib/core/assistant.ts';
import { OllamaChat } from './ollama-chat';
import { Icon, Segmented, type IconName } from './ui';
import { useWorkspace, type ChatMessage } from './workspace-context';

const ITEM_ICONS: Record<AnswerItem['kind'], IconName> = { case: 'award', work: 'tasks', task: 'check', event: 'calendar', document: 'file' };
const STARTER_ICONS: IconName[] = ['check', 'clock', 'file', 'inbox', 'award', 'calendar'];
const PLAN_STATUS = { draft: '승인 대기', approved: '승인됨', discarded: '버림' } as const;

export function AssistantView() {
  const { chat, sendChat, clearChat } = useWorkspace();
  const [engine, setEngine] = useState<'rules' | 'ollama'>('rules');
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat.length]);
  const submit = (value = text) => { if (value.trim()) { sendChat(value); setText(''); } };
  const last = chat.at(-1);

  return (
    <div data-view="assistant" className="flex h-[calc(100dvh-112px)] flex-col md:h-dvh">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-4 md:px-6">
        <Icon name="chat" size={18} className="text-accent" />
        <h1 className="text-[15px] font-semibold">AI 채팅</h1>
        <div className="ml-3"><Segmented label="AI 방식" value={engine} onChange={setEngine} options={[{ id: 'rules', label: '기본' }, { id: 'ollama', label: 'Ollama' }]} /></div>
        <span className="ml-1 hidden text-xs text-muted lg:inline">{engine === 'rules' ? '로컬 규칙 · 이 화면의 자료' : '이 PC의 Ollama 모델 · 합성 신청 5건'}</span>
        {engine === 'rules' && chat.length > 0 && <Button size="sm" variant="ghost" className="ml-auto" onPress={clearChat}><Icon name="plus" size={15} />새 대화</Button>}
      </header>

      {engine === 'ollama' ? <OllamaChat /> : <>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {chat.length === 0 ? (
          <div className="mx-auto flex h-full w-full max-w-[720px] flex-col justify-center px-4 py-8">
            <div className="mb-6 flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground"><Icon name="spark" size={20} /></span>
              <h2 className="text-[22px] font-semibold tracking-tight">무엇을 도와드릴까요?</h2>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STARTERS.map((starter, index) => (
                <button key={starter} type="button" onClick={() => submit(starter)} className="flex items-center gap-3 rounded-2xl bg-block px-4 py-3.5 text-left text-sm outline-none hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent">
                  <Icon name={STARTER_ICONS[index] ?? 'spark'} size={16} className="text-muted" />
                  <span className="min-w-0 flex-1 truncate">{starter}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 py-6">
            {chat.map(message => message.from === 'user'
              ? <div key={message.id} className="max-w-[85%] self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-stat px-4 py-2.5 text-[15px]">{message.text}</div>
              : <Reply key={message.id} message={message} onAsk={submit} showSuggestions={message === last} />)}
            <div ref={end} />
          </div>
        )}
      </div>

      <div className="shrink-0 px-4 pb-4 pt-2">
        <form className="mx-auto flex w-full max-w-[720px] items-end gap-2 rounded-2xl border border-border bg-surface p-2 shadow-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15"
          onSubmit={event => { event.preventDefault(); submit(); }}>
          <textarea aria-label="메시지" rows={1} maxLength={500} value={text} placeholder="업무를 묻거나 새 업무를 설명해 주세요"
            onChange={event => setText(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }}
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none [field-sizing:content] placeholder:text-muted" />
          <Button type="submit" isIconOnly variant="primary" aria-label="보내기" isDisabled={!text.trim()} className="size-9 shrink-0 rounded-xl"><Icon name="send" size={17} /></Button>
        </form>
      </div>
      </>}
    </div>
  );
}

function Reply({ message, onAsk, showSuggestions }: { message: ChatMessage; onAsk: (text: string) => void; showSuggestions: boolean }) {
  const { data, setView, openWork, openCase, setPlanDraft } = useWorkspace();
  const reply = message.answer;
  const plan = message.planId ? data.plans.find(item => item.id === message.planId) : undefined;
  const go = (item: AnswerItem) => {
    if (item.kind === 'case') openCase(item.id);
    else if (item.kind === 'work') { setView('tasks'); openWork(item.id); }
    else if (item.kind === 'document') setView('documents');
    else if (item.workId) { setView('tasks'); openWork(item.workId); }
    else setView('calendar');
  };
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"><Icon name="spark" size={15} /></span>
      <div className="flex min-w-0 flex-1 flex-col gap-3 pt-0.5">
        <p className={`text-[15px] leading-relaxed ${reply?.intent === 'refuse' ? 'font-medium' : ''}`}>{message.text}</p>
        {reply && reply.lines.length > 0 && (
          <ul className="flex flex-col gap-1 text-[15px] leading-relaxed">
            {reply.lines.map(line => <li key={line} className="flex gap-2"><span aria-hidden="true" className="text-muted">–</span>{line}</li>)}
          </ul>
        )}
        {reply && reply.items.length > 0 && (
          <ul className="overflow-hidden rounded-2xl bg-block p-1">
            {reply.items.map(item => (
              <li key={`${item.kind}-${item.id}`} className="border-b border-border/60 last:border-0">
                <button type="button" onClick={() => go(item)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface">
                  <Icon name={ITEM_ICONS[item.kind]} size={15} className="text-muted" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.label}</span>
                  <span className="tabular hidden max-w-[45%] shrink-0 truncate text-xs text-muted sm:inline">{item.meta}</span>
                  <Icon name="chevron" size={14} className="text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {plan && (
          <div className="flex items-center gap-3 rounded-2xl bg-stat px-4 py-3">
            <Icon name="tasks" size={16} className="text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{plan.title}</span>
              <span className="tabular block text-xs text-muted">카드 {plan.tasks.length} · 일정 {plan.events.length} · 폴더 {plan.folders.length}{plan.blocked.length ? ` · 거절 ${plan.blocked.length}` : ''}</span>
            </span>
            {plan.status === 'draft'
              ? <Button size="sm" variant="primary" onPress={() => setPlanDraft(plan)}>계획 보기</Button>
              : <span className="text-xs font-medium text-muted">{PLAN_STATUS[plan.status]}</span>}
          </div>
        )}
        {showSuggestions && reply && reply.suggestions.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {reply.suggestions.map(suggestion => (
              <button key={suggestion} type="button" onClick={() => onAsk(suggestion)} className="flex items-center gap-1.5 text-sm text-muted hover:text-accent">
                <Icon name="chevron" size={12} />{suggestion}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
