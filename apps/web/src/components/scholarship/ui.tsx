"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "./workspace.module.css";

const paths = {
  folder: "M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z",
  file: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8M8 17h5",
  search: "m21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  download: "M12 3v13m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3",
  check: "m5 12 4 4L19 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  warning: "m12 3 10 18H2ZM12 9v5M12 17v.1",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
  spark: "m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z",
  close: "m6 6 12 12M6 18 18 6",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  down: "m6 9 6 6 6-6",
  chevron: "m9 5 7 7-7 7",
  plus: "M12 5v14M5 12h14",
  menu: "M4 6h16M4 12h16M4 18h16",
  shield: "m12 3-9 4v5c0 5 9 10 9 10s9-5 9-10V7Zm-4 9 3 3 5-5",
  restore: "M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v5l3 2",
  attach: "m8 12 7-7a4 4 0 0 1 6 6L10 22a6 6 0 0 1-8-8L13 3m-8 13 10-10",
  send: "M12 20V4m-6 6 6-6 6 6",
  list: "M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1",
  grid: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
  settings: "M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6",
  message: "M4 4h16v13H9l-5 4Z",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2",
  dots: "M5 12h.1M12 12h.1M19 12h.1",
  edit: "m16 3 5 5L8 21H3v-5ZM14 5l5 5",
  up: "m6 15 6-6 6 6",
  back: "M19 12H5m6-6-6 6 6 6",
} as const;
export type GlyphName = keyof typeof paths;
export function Glyph({ name, size = 20 }: { name: GlyphName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); previouslyFocused?.focus(); };
  }, []);
  return <dialog ref={ref} className={`${styles.modal} ${wide ? styles.wideModal : ""}`} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header className={styles.modalHeader}><h2>{title}</h2><button type="button" className={styles.iconButton} aria-label="닫기" onClick={onClose}><Glyph name="close" /></button></header>
    {children}
  </dialog>;
}

export function FileMark({ extension }: { extension: string }) {
  const tone = extension === "pdf" ? "red" : ["csv", "xlsx"].includes(extension) ? "green" : ["jpg", "png", "jpeg", "webp"].includes(extension) ? "purple" : "blue";
  return <span className={styles.fileMark} data-tone={tone} aria-hidden="true"><Glyph name="file" size={24} /></span>;
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={styles.status} data-status={status}><Glyph name={status === "검토 완료" ? "check" : status === "보완 필요" ? "warning" : "clock"} size={14} />{status}</span>;
}
