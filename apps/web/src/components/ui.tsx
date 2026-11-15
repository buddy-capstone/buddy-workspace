"use client";

import type { ReactNode } from 'react';
import { Modal } from '@heroui/react';
import type { TaskStatus } from '@/lib/core/types.ts';
import { PHASES, phaseOf, STATE_LABELS, type AppState } from '@/lib/scholarship/model.ts';

const ICONS = {
  home: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z',
  chat: 'M4 5h16v11H9l-5 4Z',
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
  updown: 'm8 9 4-4 4 4M8 15l4 4 4-4',
  back: 'M19 12H5m6-6-6 6 6 6',
  send: 'M12 19V5m-6 6 6-6 6 6',
  search: 'm21 21-4.5-4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
  upload: 'M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  download: 'M12 4v12m-5-5 5 5 5-5M4 19h16',
  file: 'M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7Zm0 0v4h4',
  warning: 'M12 4 2.5 20h19ZM12 10v4M12 17v.1',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 0 1 16 0',
  users: 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21a8 8 0 0 1 14 0M16 4a4 4 0 0 1 0 8M18 15a7 7 0 0 1 4 6',
  lock: 'M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  shield: 'M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6Z',
  reset: 'M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4',
  database: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1',
  grid: 'M4 4h7v7H4ZM13 4h7v7h-7ZM4 13h7v7H4ZM13 13h7v7h-7Z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  close: 'm6 6 12 12M6 18 18 6',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
  panel: 'M4 5h16v14H4ZM15 5v14',
  up: 'M12 19V5m-6 6 6-6 6 6',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4',
  details: 'M4 5h16v14H4ZM14 9h3M14 12h3M14 15h3',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className ?? ''}`}>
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

const RING = 2 * Math.PI * 6;

/**
 * Pipeline position as a ring (Linear-style status icon): the arc grows with
 * each phase, a filled check means handed over, a cross means not selected and two
 * bars mean the case is waiting on someone (correction or payment hold).
 */
export function StateIcon({ state, size = 15 }: { state: AppState; size?: number }) {
  if (state === 'STATEMENT_EXPORTED') {
    return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0"><circle cx="8" cy="8" r="7" fill="var(--accent)" /><path d="m5 8.2 2.1 2.1L11 6.2" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  if (state === 'REJECTED') {
    return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 text-muted"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="m6 6 4 4m0-4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
  }
  const index = PHASES.findIndex(phase => phase.id === phaseOf(state));
  const fraction = (index + 1) / PHASES.length;
  const paused = state === 'NEEDS_CORRECTION' || state === 'STATEMENT_ON_HOLD';
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="6" fill="none" stroke="var(--border)" strokeWidth="2" />
      {fraction > 0 && <circle cx="8" cy="8" r="6" fill="none" stroke="var(--accent)" strokeWidth="2" strokeDasharray={`${RING * fraction} ${RING}`} transform="rotate(-90 8 8)" />}
      {paused && <path d="M6.6 5.8v4.4M9.4 5.8v4.4" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" />}
    </svg>
  );
}

export function StateLabel({ state, className }: { state: AppState; className?: string }) {
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className ?? ''}`}><StateIcon state={state} />{STATE_LABELS[state]}</span>;
}

/** Task status icon: empty circle, half-filled circle, filled check. */
export function TaskStatusIcon({ status, size = 16 }: { status: TaskStatus; size?: number }) {
  if (status === 'done') {
    return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0"><circle cx="8" cy="8" r="7" fill="var(--accent)" /><path d="m5 8.2 2.1 2.1L11 6.2" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <circle cx="8" cy="8" r="6.2" fill="none" stroke={status === 'doing' ? 'var(--accent)' : 'currentColor'} strokeWidth="1.6" className={status === 'doing' ? '' : 'text-muted/60'} />
      {status === 'doing' && <path d="M8 4a4 4 0 0 1 0 8Z" fill="var(--accent)" />}
    </svg>
  );
}

/** White rounded panel with the soft shadow; the base surface of every screen. */
export const cardClass = 'rounded-3xl bg-surface shadow-soft';
/** List row in the nav-item shape: 44px pill that tints purple on hover. */
export const rowClass = 'flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm outline-none transition-colors hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent';
/** Bordered list box: rows split by divider lines so each one reads as its own cell. */
export const listClass = 'divide-y divide-border overflow-hidden rounded-2xl border border-border';

/** Row order number at the start of a list row. */
export function RowNumber({ n }: { n: number }) {
  return <span className="tabular w-5 shrink-0 text-right text-[13px] text-muted">{n}</span>;
}

/** Small link in a panel header. */
export const linkClass = 'flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-medium text-muted outline-none transition-colors hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent';

/** Group header: a pill that holds the caret, the name and its count. */
export function ToggleSection({ label, count, open, onToggle, children }: { label: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="mb-2">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex h-11 w-full items-center gap-3 rounded-full bg-surface px-4 text-left shadow-soft outline-none transition-colors hover:bg-stat focus-visible:ring-2 focus-visible:ring-accent">
        <Icon name="chevron" size={14} className={`text-muted transition-transform ${open ? 'rotate-90' : ''}`} />
        <span className="text-sm font-medium">{label}</span>
        <span className="tabular text-[13px] text-muted">{count}</span>
      </button>
      {open && <div className="pb-4 pt-4">{children}</div>}
    </section>
  );
}

export function Empty({ icon, children, className }: { icon: IconName; children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-sm text-muted ${className ?? ''}`}>
      <Icon name={icon} size={18} />
      <span>{children}</span>
    </div>
  );
}

/** Section: a white rounded panel with its title on top and pill rows inside. */
export function Panel({ title, count, action, children, className, bodyClassName }: { title?: ReactNode; count?: number; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={`flex min-w-0 flex-col p-2 ${cardClass} ${className ?? ''}`}>
      {title && (
        <header className="flex h-14 shrink-0 items-center gap-2.5 pl-4 pr-1">
          <h2 className="text-lg font-medium">{title}</h2>
          {count != null && <CountPill value={count} />}
          {action && <div className="ml-auto flex items-center gap-1">{action}</div>}
        </header>
      )}
      <div className={`min-h-0 flex-1 ${bodyClassName ?? ''}`}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, meta, actions }: { title: string; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold leading-tight">{title}</h1>
        {meta && <div className="mt-1.5 text-sm font-medium text-muted">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Gray number pill from the InsureTech Notification card. */
export function CountPill({ value, className }: { value: ReactNode; className?: string }) {
  return <span className={`tabular inline-flex h-7 min-w-10 items-center justify-center rounded-lg bg-chip px-2.5 text-[13px] font-medium text-foreground ${className ?? ''}`}>{value}</span>;
}

/** Inline facts separated by dots instead of tag boxes. */
export function Meta({ items }: { items: ReactNode[] }) {
  const shown = items.filter(item => item !== null && item !== undefined && item !== false && item !== '');
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {shown.map((item, index) => <span key={index} className="inline-flex items-center gap-2">{index > 0 && <span aria-hidden="true" className="text-border">·</span>}{item}</span>)}
    </span>
  );
}

/**
 * Toggle group from the Toggles UI kit: "pill" puts the chosen option on a white pill over a gray track,
 * "underline" marks it with an accent line (tabs inside a dialog). Idle options are gray, disabled lighter.
 */
export function Segmented<T extends string>({ value, options, onChange, label, variant = 'pill' }: { value: T; options: { id: T; label: string; count?: number; disabled?: boolean }[]; onChange: (id: T) => void; label: string; variant?: 'pill' | 'underline' }) {
  const pill = variant === 'pill';
  return (
    <div role="group" aria-label={label} className={`inline-flex w-fit max-w-full self-start overflow-x-auto [scrollbar-width:none] ${pill ? 'gap-1 rounded-full bg-block-strong p-1' : 'gap-2'}`}>
      {options.map(option => {
        const active = value === option.id;
        const tone = option.disabled ? 'text-control-hover' : active ? 'text-foreground' : 'text-muted hover:text-foreground';
        const shape = pill ? `h-9 rounded-full px-4 ${active ? 'bg-surface' : ''}` : `h-10 rounded-[4px] border-b-2 px-3 ${active ? 'border-accent' : 'border-transparent'}`;
        return (
          <button key={option.id} type="button" aria-pressed={active} disabled={option.disabled} onClick={() => onChange(option.id)}
            className={`flex items-center gap-1.5 whitespace-nowrap text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed ${shape} ${tone}`}>
            {option.label}
            {option.count != null && <span className="tabular text-xs">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Label with an optional second line, shared by the switch, checkbox and radio rows. */
function ControlText({ label, description }: { label: ReactNode; description?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {description && <span className="text-xs text-muted">{description}</span>}
    </span>
  );
}

/** On/off switch (Toggles UI kit, small 36x20): gray track when off, accent track when on, white knob with a light shadow. */
export function Switch({ checked, onChange, label, description, disabled, hideLabel }: { checked: boolean; onChange: (checked: boolean) => void; label: string; description?: ReactNode; disabled?: boolean; hideLabel?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={hideLabel ? label : undefined} disabled={disabled} onClick={() => onChange(!checked)}
      className={`group inline-flex min-h-9 shrink-0 gap-3 rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${description ? 'items-start' : 'items-center'}`}>
      <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${description ? 'mt-0.5' : ''} ${checked ? 'bg-accent' : 'bg-control-off'}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-[var(--shadow-knob)] transition-[left] ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </span>
      {!hideLabel && <ControlText label={label} description={description} />}
    </button>
  );
}

/** Checkbox (Toggles UI kit, small 20px): white box with a gray line, a gray check preview on hover, accent fill with a white check when on. */
export function Checkbox({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: string; description?: ReactNode; disabled?: boolean }) {
  return (
    <label className={`group inline-flex min-h-9 shrink-0 gap-3 ${description ? 'items-start' : 'items-center'} ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} className="peer sr-only" />
      <span className={`relative grid size-5 shrink-0 place-items-center rounded-[4px] border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 ${description ? 'mt-0.5' : ''} ${checked ? 'border-accent bg-accent' : 'border-control-off bg-white group-hover:border-control-hover'}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={checked ? '/controls/check-on.svg' : '/controls/check-hover.svg'} width={16} height={16} alt="" className={checked ? '' : 'opacity-0 transition-opacity group-hover:opacity-100'} />
      </span>
      <ControlText label={label} description={description} />
    </label>
  );
}

/** Radio list (Toggles UI kit, small 20px): gray ring when idle, gray dot preview on hover, accent fill with a white dot when chosen. */
export function RadioGroup<T extends string>({ value, options, onChange, label, name, direction = 'column' }: { value: T; options: { id: T; label: string; description?: ReactNode; disabled?: boolean }[]; onChange: (id: T) => void; label: string; name: string; direction?: 'row' | 'column' }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex ${direction === 'row' ? 'flex-wrap gap-x-5 gap-y-1' : 'flex-col gap-1'}`}>
      {options.map(option => {
        const active = value === option.id;
        return (
          <label key={option.id} className={`group inline-flex min-h-9 gap-2 ${option.description ? 'items-start' : 'items-center'} ${option.disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
            <input type="radio" name={name} value={option.id} checked={active} disabled={option.disabled} onChange={() => onChange(option.id)} className="peer sr-only" />
            <span className={`relative grid size-5 shrink-0 place-items-center rounded-full border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 ${option.description ? 'mt-0.5' : ''} ${active ? 'border-accent bg-accent' : 'border-control-off bg-white group-hover:border-control-hover'}`}>
              <span className={`size-2.5 rounded-full transition-opacity ${active ? 'bg-white' : 'bg-control-off opacity-0 group-hover:opacity-100'}`} />
            </span>
            <ControlText label={option.label} description={option.description} />
          </label>
        );
      })}
    </div>
  );
}

/** Field look without size, for inputs that set their own width or height. */
export const inputBase = 'rounded-full border border-border bg-surface px-4 text-sm outline-none transition-colors placeholder:text-muted hover:border-foreground/20 focus:border-accent focus:ring-2 focus:ring-accent/20';
export const inputClass = `${inputBase} h-11 w-full`;
/** Multi-line field: same look with 16px corners. */
export const textareaClass = 'w-full rounded-2xl border border-border bg-surface p-4 text-sm outline-none transition-colors placeholder:text-muted hover:border-foreground/20 focus:border-accent focus:ring-2 focus:ring-accent/20';

/** Search field with the icon inside the pill. */
export function SearchField({ label, placeholder, value, onChange, className }: { label: string; placeholder: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <label className={`relative block ${className ?? ''}`}>
      <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-[13px] text-muted" />
      <input aria-label={label} type="search" placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} className={`${inputClass} border-transparent pl-11 shadow-soft`} />
    </label>
  );
}
