"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { Role, WorkflowCase } from '@/lib/scholarship-workflow';
import { answerDocumentQuestion, type DocumentRecord } from '@/lib/scholarship-documents';
import { groupScholarships } from '@/lib/scholarship-groups';
import { answerQuestion } from './workflow-assistant';
import { Glyph, Modal } from './ui';
import styles from './ai-workspace.module.css';

export type AiContext = { kind: 'case' | 'document'; id: string } | null;
type Source = { kind: 'case' | 'document' | 'assumptions'; id: string; label: string };
type Message = { id: string; author: 'user' | 'assistant'; text: string; sources: Source[] };
type Conversation = { id: string; title: string; messages: Message[]; context: AiContext };
export function AiWorkspace({ records, documents, role, context, onContext, onOpenCase, onOpenDocument, onOpenAssumptions }: { records: WorkflowCase[]; documents: DocumentRecord[]; role: Role; context: AiContext; onContext: (value: AiContext) => void; onOpenCase: (id: string) => void; onOpenDocument: (id: string) => void; onOpenAssumptions: () => void }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [picker, setPicker] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search.trim().toLowerCase());
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const active = conversations.find(item => item.id === activeId);
  const messages = active?.messages ?? [];
  const visibleDocs = useMemo(() => role === 'scholarship' ? documents.filter(document => !document.deletedAt) : [], [documents, role]);
  const record = context?.kind === 'case' ? records.find(record => record.id === context.id) : undefined;
  const document = context?.kind === 'document' ? visibleDocs.find(document => document.id === context.id) : undefined;
  const label = record ? `${record.studentAlias} · ${record.id}` : document?.name ?? (context ? '연결 항목을 찾을 수 없어요' : '전체 장학 업무');
  const choices = useMemo(() => {
    const matches = [...records.filter(record => !deferredSearch || `${record.studentAlias} ${record.id} ${record.studentKey} ${record.scholarshipName}`.toLowerCase().includes(deferredSearch)).slice(0,20).map(record => ({ kind: 'case' as const, id: record.id, label: `${record.studentAlias} · ${record.id}`, sub: record.scholarshipName })), ...visibleDocs.filter(document => !deferredSearch || `${document.name} ${document.applicant}`.toLowerCase().includes(deferredSearch)).slice(0,20).map(document => ({ kind: 'document' as const, id: document.id, label: document.name, sub: '문서' }))];
    return matches;
  }, [records, visibleDocs, deferredSearch]);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; }, [messages.length, activeId]);
  function newChat() { setActiveId(null); setDraft(''); onContext(null); setHistoryOpen(false); input.current?.focus(); }
  function send(value: string) {
    const question = value.trim(); if (!question || messages.length >= 200) return;
    let text = ''; let sources: Source[] = [];
    if (context && !record && !document) text = '연결한 항목이 삭제되었거나 현재 역할에서 볼 수 없어요. 질문 대상을 다시 선택해 주세요.';
    else if (document) { const reply = answerDocumentQuestion(question, visibleDocs, document.id); text = reply.text; sources = reply.sources.map(source => ({ kind: 'document', id: source.id, label: source.label })); }
    else if (record || /가정|인터뷰|규칙|기준/.test(question)) { const reply = answerQuestion(question, record ?? null, role); text = reply.text; if (reply.source) sources = [{ kind: reply.source, id: record?.id ?? '', label: reply.source === 'case' ? `${record?.id} 근거 확인` : '운영 정보' }]; }
    else if (/현황|장학|학생|진행|완료|정리|요약|서류|검토|누락/.test(question)) {
      const groups = groupScholarships(records);
      const counts = groups.reduce((sum, group) => ({ before: sum.before + group.counts.before, active: sum.active + group.counts.active, done: sum.done + group.counts.done }), { before:0,active:0,done:0 });
      text = `현재 볼 수 있는 장학금은 ${groups.length.toLocaleString('ko-KR')}개, 학생 업무는 ${records.length.toLocaleString('ko-KR')}건이에요.\n\n진행 전 ${counts.before.toLocaleString('ko-KR')}건 · 진행 중 ${counts.active.toLocaleString('ko-KR')}건 · 완료 ${counts.done.toLocaleString('ko-KR')}건\n\n${groups.slice(0,8).map(group => `• ${group.name}: ${group.records.length.toLocaleString('ko-KR')}명`).join('\n')}${groups.length>8 ? '\n외 '+(groups.length-8)+'개 장학금' : ''}\n\n개별 서류나 다음 처리 단계는 아래에서 학생 또는 문서를 연결해 확인하세요.`;
    } else text = '장학금 진행 현황을 정리하거나, 연결한 학생·문서의 서류와 다음 업무를 안내할 수 있어요. “장학금 현황 정리”라고 물어보세요.';
    const added: Message[] = [{ id:crypto.randomUUID(),author:'user',text:question,sources:[] },{ id:crypto.randomUUID(),author:'assistant',text,sources }];
    const id = active?.id ?? crypto.randomUUID();
    setConversations(previous => active ? previous.map(item => item.id === id ? { ...item, messages:[...item.messages,...added], context } : item) : [{ id,title:question.slice(0,35),messages:added,context },...previous].slice(0,30));
    setActiveId(id); setDraft(''); input.current?.focus();
  }
  return <section className={styles.workspace} aria-label="BUDDY AI 전용 채팅">
    <aside className={styles.history} data-open={historyOpen} aria-label="AI 대화 목록"><button className={styles.newChat} onClick={newChat}><Glyph name="edit" size={18} />새 대화</button><small>최근 대화</small>{conversations.length ? conversations.map(conversation => <div key={conversation.id} className={styles.historyItem} data-active={conversation.id === activeId}><button onClick={() => { setActiveId(conversation.id); onContext(conversation.context); setDraft(''); setHistoryOpen(false); }} title={conversation.title}>{conversation.title}</button><button aria-label={`${conversation.title} 대화 삭제`} onClick={() => { setConversations(previous => previous.filter(item => item.id !== conversation.id)); if(activeId === conversation.id) newChat(); }}><Glyph name="trash" size={14} /></button></div>) : <p>새 대화를 시작해 보세요</p>}<span className={styles.historyNote}>대화는 현재 탭에서 유지돼요</span></aside>
    <div className={styles.chat}><header><button className={styles.historyToggle} aria-label="AI 대화 목록 열기" aria-expanded={historyOpen} onClick={() => setHistoryOpen(value => !value)}><Glyph name="menu" size={19} /></button><h1>BUDDY AI <span>로컬 도우미</span></h1><button onClick={newChat} aria-label="새 AI 대화"><Glyph name="plus" size={20} /></button></header>
      <div className={styles.scroll} ref={scroll}>{!messages.length ? <div className={styles.welcome}><span><Glyph name="spark" size={32} /></span><h2>어떤 업무를 도와드릴까요?</h2><div>{['장학금 현황 정리','누락 서류 확인','다음 업무 안내'].map(prompt => <button key={prompt} onClick={() => send(prompt)}>{prompt}<Glyph name="arrow" size={15} /></button>)}</div></div> : <div className={styles.messages} role="log" aria-live="polite" aria-label="AI 대화">{messages.map(message => <article key={message.id} className={message.author === 'user' ? styles.user : styles.answer}>{message.author === 'assistant' && <strong><Glyph name="spark" size={17} />BUDDY</strong>}<p>{message.text}</p>{message.sources.map(source => <button key={`${source.kind}:${source.id}`} onClick={() => source.kind === 'case' ? onOpenCase(source.id) : source.kind === 'document' ? onOpenDocument(source.id) : onOpenAssumptions()}><Glyph name="file" size={14} />{source.label}<Glyph name="chevron" size={12} /></button>)}</article>)}</div>}</div>
      <form className={styles.composer} onSubmit={event => { event.preventDefault(); send(draft); }}><div className={styles.context}><button type="button" onClick={() => { setSearch(''); setPicker(true); }}><Glyph name="attach" size={16} /><span>{label}</span><Glyph name="down" size={14} /></button>{context && <button type="button" aria-label="질문 대상 연결 해제" onClick={() => onContext(null)}><Glyph name="close" size={15} /></button>}</div><textarea ref={input} aria-label="BUDDY AI에게 질문" value={draft} maxLength={2000} rows={2} onChange={event => setDraft(event.target.value)} placeholder="BUDDY에게 물어보세요" disabled={messages.length >= 200} onKeyDown={event => { if(event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault();send(draft); } }} /><div className={styles.sendRow}><small>{messages.length >= 200 ? '새 대화를 시작해 주세요' : 'Enter 전송 · Shift + Enter 줄바꿈'}</small><button type="submit" aria-label="질문 보내기" disabled={!draft.trim() || messages.length >= 200}><Glyph name="send" size={19} /></button></div></form>
    </div>
    {picker && <Modal title="질문 대상 선택" onClose={() => setPicker(false)}><div className={styles.picker}><input autoFocus aria-label="질문 대상 검색" placeholder="학생 이름, 접수번호 또는 문서명 검색" value={search} onChange={event => setSearch(event.target.value)} /><button onClick={() => { onContext(null); setPicker(false); }}>전체 장학 업무</button><div>{choices.map(choice => <button key={`${choice.kind}:${choice.id}`} onClick={() => { onContext({ kind:choice.kind,id:choice.id });setPicker(false); }}><Glyph name={choice.kind === 'case' ? 'user' : 'file'} size={17} /><span>{choice.label}<small>{choice.sub}</small></span></button>)}</div><small>유형별 최대 20개 표시 · 검색으로 범위를 좁혀 주세요</small></div></Modal>}
  </section>;
}
