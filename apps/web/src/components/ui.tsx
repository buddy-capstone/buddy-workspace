"use client";

import type { ReactNode } from 'react';
import { Chip, Modal } from '@heroui/react';
import { STATE_LABELS, type AppState } from '@/lib/scholarship/model.ts';

const ICONS = {
  home: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z',
  tasks: 'M4 5h16v14H4ZM4 10h16M9 5v14',
  calendar: 'M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm-3.5-1L7 21l5-3 5 3-1.5-7',
  inbox: 'M4 13h4l1.5 3h5L16 13h4M4 13l2.5-8h11L20 13v6H4Z',
  history: 'M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v5l3 2',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5',
  spark: 'm12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12 4.5 4.5L19 7',
  chevron: 'm9 5 7 7-7 7',
  back: 'M19 12H5m6-6-6 6 6 6',
  search: 'm21 21-4.5-4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
  upload: 'M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  download: 'M12 4v12m-5-5 5 5 5-5M4 19h16',
  file: 'M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7Zm0 0v4h4',
  warning: 'M12 4 2.5 20h19ZM12 10v4M12 17v.1',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 0 1 16 0',
  lock: 'M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1',
  grid: 'M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM13 13h7v7h-7Z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  close: 'm6 6 12 12M6 18 18 6',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className ?? ''}`}>
      <path d={ICONS[name]} />
    </svg>
  );
}

export const won = (value: number) => `${value.toLocaleString('ko-KR')}원`;

export function Dialog({ title, open, onClose, size = 'md', children, footer }: { title: string; open: boolean; onClose: () => void; size?: 'sm' | 'md' | 'lg' | 'cover' | 'full'; children: ReactNode; footer?: ReactNode }) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={next => { if (!next) onClose(); }}>
      <Modal.Container size={size} placement="auto">
        <Modal.Dialog aria-label={title} className={size === 'lg' ? 'w-full sm:max-w-[760px]' : undefined}>
          <Modal.CloseTrigger />
          <Modal.Header><Modal.Heading>{title}</Modal.Heading></Modal.Header>
          <Modal.Body>{children}</Modal.Body>
          {footer && <Modal.Footer>{footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

const STATE_COLORS: Partial<Record<AppState, 'success' | 'warning' | 'danger' | 'accent'>> = {
  RECONCILED: 'success', APPROVED: 'accent', REJECTED: 'danger', NEEDS_CORRECTION: 'warning', PAYMENT_ON_HOLD: 'warning',
};

export function StateChip({ state }: { state: AppState }) {
  return <Chip size="sm" variant="soft" color={STATE_COLORS[state] ?? 'default'}>{STATE_LABELS[state]}</Chip>;
}

/** Toggle row: caret + label chip with its count. Expands into `children`. */
export function ToggleSection({ label, count, open, onToggle, children }: { label: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section>
      <button type="button" aria-expanded={open} onClick={onToggle} className="group flex min-h-11 items-center gap-3 rounded-lg px-1.5 outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <span aria-hidden="true" className={`ml-1 size-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-foreground/70 transition-transform ${open ? 'rotate-90' : ''}`} />
        <span className="flex items-center gap-2.5 rounded-md border border-accent/15 bg-accent-soft py-1 pl-3 pr-1.5 text-[15px] font-semibold text-accent-soft-foreground group-hover:border-accent/30">
          {label}
          <span className="tabular min-w-6 rounded bg-surface px-1.5 text-center text-[13px] font-semibold leading-[22px] text-muted">{count}</span>
        </span>
      </button>
      {open && <div className="pb-4 pl-8 pt-2">{children}</div>}
    </section>
  );
}

export function Empty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-surface px-4 py-12 text-sm text-muted">
      <Icon name={icon} size={22} />
      <span>{children}</span>
    </div>
  );
}

export function PageHeader({ title, meta, actions }: { title: string; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight md:text-[28px]">{title}</h1>
        {meta && <p className="mt-1 text-sm text-muted">{meta}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Segmented control, iOS-style. */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string; count?: number }[]; onChange: (id: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex w-fit max-w-full gap-0.5 self-start overflow-x-auto rounded-lg bg-default p-0.5">
      {options.map(option => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}
          className={`flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent ${value === option.id ? 'bg-surface font-semibold text-foreground shadow-sm' : 'text-muted hover:text-foreground'}`}>
          {option.label}
          {option.count != null && <span className={`tabular text-xs ${value === option.id ? 'text-accent' : ''}`}>{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Field look without size, for inputs that set their own width or height. */
export const inputBase = 'rounded-lg border border-border bg-surface px-3 text-[15px] outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20';
export const inputClass = `${inputBase} h-10 w-full`;
