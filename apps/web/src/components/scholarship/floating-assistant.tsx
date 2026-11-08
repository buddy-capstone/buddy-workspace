"use client";

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Glyph } from './ui';
import styles from './workspace-controls.module.css';

export function FloatingAssistant({ children, open, onOpenChange, enabled = true }: { children: ReactNode; open?: boolean; onOpenChange?: (value: boolean) => void; enabled?: boolean }) {
  const [localOpen, setLocalOpen] = useState(false);
  const active = open ?? localOpen;
  const change = onOpenChange ?? setLocalOpen;
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!active || !enabled) return;
    panel.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) { change(false); trigger.current?.focus(); } };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [active, enabled, change]);
  return <div hidden={!enabled}>
    <section ref={panel} hidden={!active} className={styles.chatPanel} role="dialog" aria-label="BUDDY AI 채팅">
      <button className={styles.chatClose} aria-label="AI 채팅 닫기" onClick={() => { change(false); trigger.current?.focus(); }}><Glyph name="close" size={19} /></button>
      <div className={styles.chatContent}>{children}</div>
    </section>
    <button ref={trigger} className={styles.aiLauncher} aria-label={active ? 'AI 채팅 닫기' : 'AI 채팅 열기'} aria-expanded={active} onClick={() => change(!active)}><Glyph name={active ? 'close' : 'spark'} size={25} /></button>
  </div>;
}
