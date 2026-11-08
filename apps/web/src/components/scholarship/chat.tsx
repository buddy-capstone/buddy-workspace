"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatReply, DocumentRecord } from "@/lib/scholarship-documents";
import { Glyph } from "./ui";
import styles from "./workspace.module.css";

export type ChatMessage = ChatReply & { id: string; role: "user" | "assistant" };
export function DocumentChat({ messages, documents, attachmentId, onAttachment, onSend, onSource, onClear }: {
  messages: ChatMessage[]; documents: DocumentRecord[]; attachmentId: string | null;
  onAttachment: (id: string | null) => void; onSend: (text: string) => void;
  onSource: (id: string) => void; onClear: () => void;
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const liveDocuments = documents.filter(document => !document.deletedAt);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);
  function send(text: string) { if (text.trim()) { onSend(text.trim()); setDraft(""); } }
  return <div className={styles.chat}>
    <div className={styles.chatHeader}><span className={styles.aiLogo}><Glyph name="spark" size={22} /></span><div><h2>BUDDY AI</h2></div><button className={styles.iconButton} title="대화 지우기" aria-label="대화 지우기" disabled={!messages.length} onClick={onClear}><Glyph name="plus" size={19} /></button></div>
    <div className={styles.chatScroll}>
      {messages.length === 0 && <div className={styles.chatWelcome}><span className={styles.sparkTile}><Glyph name="spark" size={27} /></span><h3>문서에 대해 물어보세요</h3></div>}
      <div className={styles.suggestions}>{["누락된 서류를 알려줘", "문서 분류 현황 보여줘", "검토 현황 정리해줘"].map(prompt => <button key={prompt} onClick={() => send(prompt)}>{prompt}<Glyph name="arrow" size={15} /></button>)}</div>
      <div className={styles.messages} role="log" aria-live="polite" aria-label="문서 채팅">{messages.map(message => <div key={message.id} className={message.role === "user" ? styles.userMessage : styles.assistantMessage}>{message.role === "assistant" && <strong><Glyph name="spark" size={13} /> BUDDY</strong>}<p>{message.text}</p>{message.sources.map(source => <button key={source.id} className={styles.source} onClick={() => onSource(source.id)}><Glyph name="file" size={14} /><span>{source.label}</span><Glyph name="chevron" size={12} /></button>)}</div>)}<div ref={endRef} /></div>
    </div>
    <form className={styles.composer} onSubmit={event => { event.preventDefault(); send(draft); }}>
      <label className={styles.attachment}><Glyph name="attach" size={16} /><select aria-label="채팅에 연결할 문서" value={attachmentId ?? ""} onChange={event => onAttachment(event.target.value || null)}><option value="">전체 문서에서 질문하기</option>{liveDocuments.map(document => <option key={document.id} value={document.id}>{document.name}</option>)}</select></label>
      <div className={styles.composeBox}><textarea aria-label="AI에게 질문" rows={3} maxLength={2000} value={draft} onChange={event => setDraft(event.target.value)} placeholder="서류에 대해 궁금한 점을 물어보세요" onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(draft); } }} /><div><small>Shift + Enter 줄바꿈</small><button type="submit" aria-label="질문 보내기" disabled={!draft.trim()}><Glyph name="send" size={19} /></button></div></div>
      <p>로컬 도우미</p>
    </form>
  </div>;
}
