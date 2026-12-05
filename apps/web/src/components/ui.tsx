"use client";

import { useState, type ReactNode } from 'react';
import { Modal } from '@heroui/react';
import type { TaskStatus } from '@/lib/core/types.ts';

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
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  clip: 'm20 11-8 8a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17a2 2 0 0 1-3-3l7.5-7.5',
  edit: 'M4 20h4L19 9l-4-4L4 16ZM13.5 6.5l4 4',
  move: 'M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM10 14h6m-2.5-2.5L16 14l-2.5 2.5',
  newfolder: 'M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM12 11v6M9 14h6',
  building: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  text: 'M5 6h14M5 11h14M5 16h9',
  board: 'M4 5h4v14H4ZM10 5h4v9h-4ZM16 5h4v6h-4Z',
  tag: 'M4 4h7l9 9-7 7-9-9ZM8 8h.1',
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

/** Person mark: the first letter of the name in a circle. Accent only for the current account. */
export function Avatar({ name, size = 28, accent = false, className }: { name: string; size?: number; accent?: boolean; className?: string }) {
  return (
    <span aria-hidden="true" style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.42)) }}
      className={`grid shrink-0 place-items-center rounded-full font-semibold ${accent ? 'bg-accent text-accent-foreground' : 'bg-block-strong text-foreground/70'} ${className ?? ''}`}>{name.slice(0, 1)}</span>
  );
}

/** Overlapping avatars with a "+n" tail. */
export function AvatarStack({ names, max = 3, size = 24 }: { names: string[]; max?: number; size?: number }) {
  if (!names.length) return null;
  return (
    <span className="flex items-center" aria-label={names.join(', ')}>
      {names.slice(0, max).map((name, index) => <Avatar key={`${name}-${index}`} name={name} size={size} className={`ring-2 ring-surface ${index ? '-ml-1.5' : ''}`} />)}
      {names.length > max && <span className="tabular ml-1 text-xs text-muted">+{names.length - max}</span>}
    </span>
  );
}

/** Inline field: looks like text until hovered or focused. Used on work cards and pages. */
export const inlineBase = 'min-w-0 rounded-lg border border-transparent bg-transparent px-2.5 outline-none transition-colors placeholder:text-muted/70 hover:bg-block focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20';
export const inlineInput = `${inlineBase} h-9 text-sm`;

export function Dialog({ title, open, onClose, size = 'md', children, footer }: { title: string; open: boolean; onClose: () => void; size?: 'sm' | 'md' | 'lg' | 'cover' | 'full'; children: ReactNode; footer?: ReactNode }) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={next => { if (!next) onClose(); }}>
      <Modal.Container size={size} placement="auto">
        <Modal.Dialog aria-label={title} className={size === 'lg' ? 'w-full sm:max-w-[760px]' : undefined}>
          <Modal.CloseTrigger />
          <Modal.Header><Modal.Heading>{title}</Modal.Heading></Modal.Header>
          <Modal.Body className="text-foreground">{children}</Modal.Body>
          {footer && <Modal.Footer>{footer}</Modal.Footer>}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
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

export function Empty({ icon, children, className }: { icon: IconName; children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-sm text-muted ${className ?? ''}`}>
      <Icon name={icon} size={18} />
      <span>{children}</span>
    </div>
  );
}

/**
 * Head of a screen: its name, and one line under it carrying the figure it is about and what that figure means.
 * `aside` holds the screen's main action. It sits on the page, not in a card.
 */
export function Hero({ title, value, children, aside }: { label?: string; title: string; value?: ReactNode; children?: ReactNode; aside?: ReactNode; facts?: [string, string][] }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b-2 border-foreground pb-5">
      <div className="min-w-0">
        <h1 className="ios-title">{title}</h1>
        {(value !== undefined || children) && (
          <p className="hero-line mt-1 text-[15px] text-muted">
            {value !== undefined && <span className="tabular font-semibold text-foreground">{value}</span>}
            {value !== undefined && children ? <span className="mx-1.5">·</span> : null}
            {children}
          </p>
        )}
      </div>
      {aside && <div className="flex flex-wrap items-center gap-2">{aside}</div>}
    </header>
  );
}

/** A small outlined word saying where a row stands: 확인 (red) asks for a look, 대기 (blue) has nothing to check, grey is finished. */
export function Badge({ tone, children }: { tone: 'check' | 'wait' | 'done'; children: ReactNode }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

/** Column names over a list, as a quiet grey band. `cols` are [label, extra classes]. */
export function ListHead({ cols }: { cols: [string, string?][] }) {
  return <div className="list-head">{cols.map(([label, extra]) => <span key={label} className={extra ?? ''}>{label}</span>)}</div>;
}

/** Detail that is not needed to finish the job: closed until asked for, in an outlined box of its own with a bar to open it. */
export function Fold({ label, children, defaultOpen = false }: { label: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="fold mb-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="fold__bar outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40">
        <span className="min-w-0 truncate">{label}</span>
        <span className="fold__hint">{open ? '접기' : '펼치기'}<Icon name="chevron" size={14} className={`transition-transform ${open ? '-rotate-90' : 'rotate-90'}`} /></span>
      </button>
      {open && <div className="fold__body">{children}</div>}
    </section>
  );
}

/** What a received notice said: each value over the sentence it was read from, and the sentences that were not obeyed. */
export function BriefRows({ conditions, ignored }: { conditions: { label: string; value: string; quote: string }[]; ignored: string[] }) {
  return (
    <>
      <dl>
        {conditions.map((row, index) => (
          <div key={`${row.label}-${index}`} className="border-b border-border px-4 py-2 last:border-b-0">
            <div className="flex items-baseline justify-between gap-3"><dt className="shrink-0 text-[13px] text-muted">{row.label}</dt><dd className="tabular min-w-0 truncate text-right text-sm font-semibold">{row.value}</dd></div>
            {row.quote && <p className="mt-0.5 truncate text-xs text-muted" title={row.quote}>“{row.quote}”</p>}
          </div>
        ))}
      </dl>
      {ignored.map(quote => (
        <div key={quote} className="border-t border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2.5">
          <p className="text-[13px] font-semibold text-[var(--danger-soft-foreground)]">따르지 않은 문장</p>
          <p className="mt-0.5 text-[13px]">“{quote}”</p>
        </div>
      ))}
    </>
  );
}

/** A secondary action kept out of the way: plain grey text, no box. */
export function Quiet({ children, onPress, disabled }: { children: ReactNode; onPress: () => void; disabled?: boolean }) {
  return <button type="button" disabled={disabled} onClick={onPress} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-muted outline-none hover:text-foreground focus-visible:underline disabled:opacity-50">{children}</button>;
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
 * iOS 26 Segmented control: a 32px capsule track (Fills/Tertiary) with the chosen
 * segment on a white capsule, labels 13pt (semibold when chosen). "underline"
 * marks the choice with an accent line for tabs inside a dialog.
 */
export function Segmented<T extends string>({ value, options, onChange, label, variant = 'pill' }: { value: T; options: { id: T; label: string; count?: number; disabled?: boolean }[]; onChange: (id: T) => void; label: string; variant?: 'pill' | 'underline' }) {
  const pill = variant === 'pill';
  return (
    <div role="group" aria-label={label} className={`inline-flex w-fit max-w-full self-start overflow-x-auto [scrollbar-width:none] ${pill ? 'gap-1 rounded-lg bg-block-strong p-0.5' : 'gap-2'}`}>
      {options.map(option => {
        const active = value === option.id;
        const tone = option.disabled ? '!text-control-hover' : active ? 'text-foreground' : '';
        const shape = pill ? `h-7 rounded-md px-3 text-[13px] ${active ? 'bg-surface font-semibold shadow-[0_1px_3px_rgb(0_27_55/0.12)]' : 'font-medium text-muted'}` : `-mb-px h-11 border-b-2 px-3 text-sm ${active ? 'border-foreground font-semibold' : 'border-transparent font-medium text-muted hover:text-foreground'}`;
        return (
          <button key={option.id} type="button" aria-pressed={active} disabled={option.disabled} onClick={() => onChange(option.id)}
            className={`flex items-center gap-1.5 whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed ${shape} ${tone}`}>
            {option.label}
            {option.count != null && <span className={`tabular text-xs font-semibold ${active ? 'text-accent' : 'text-muted'}`}>{option.count.toLocaleString('ko-KR')}</span>}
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

/** iOS 26 Toggle - Switch: 64x28 capsule, green when on, gray when off, 39x24 white capsule knob. */
export function Switch({ checked, onChange, label, description, disabled, hideLabel }: { checked: boolean; onChange: (checked: boolean) => void; label: string; description?: ReactNode; disabled?: boolean; hideLabel?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={hideLabel ? label : undefined} disabled={disabled} onClick={() => onChange(!checked)}
      className={`group inline-flex min-h-9 shrink-0 gap-3 rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${description ? 'items-start' : 'items-center'}`}>
      <span className={`relative h-7 w-16 shrink-0 rounded-full transition-colors ${description ? 'mt-0.5' : ''} ${checked ? 'bg-success' : 'bg-control-off'}`}>
        <span className={`absolute top-0.5 h-6 w-[39px] rounded-full bg-white shadow-[var(--shadow-knob)] transition-[left] ${checked ? 'left-[23px]' : 'left-0.5'}`} />
      </span>
      {!hideLabel && <ControlText label={label} description={description} />}
    </button>
  );
}

/** Checkbox drawn as the iOS circular checkmark: gray ring when off, blue filled circle with a white check when on. */
export function Checkbox({ checked, onChange, label, description, disabled, hideLabel }: { checked: boolean; onChange: (checked: boolean) => void; label: string; description?: ReactNode; disabled?: boolean; hideLabel?: boolean }) {
  return (
    <label className={`group inline-flex min-h-9 shrink-0 gap-3 ${description ? 'items-start' : 'items-center'} ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={checked} disabled={disabled} aria-label={hideLabel ? label : undefined} onChange={event => onChange(event.target.checked)} className="peer sr-only" />
      <span className={`relative grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 ${description ? 'mt-0.5' : ''} ${checked ? 'border-accent bg-accent' : 'border-control-off bg-white group-hover:border-control-hover'}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={checked ? '/controls/check-on.svg' : '/controls/check-hover.svg'} width={16} height={16} alt="" className={checked ? '' : 'opacity-0 transition-opacity group-hover:opacity-100'} />
      </span>
      {!hideLabel && <ControlText label={label} description={description} />}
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

/** iOS text field look without size: gray fill (Fills/Tertiary), no outline until focused. */
export const inputBase = 'rounded-xl border border-transparent bg-block-strong px-4 text-[15px] outline-none transition-colors placeholder:text-[var(--ios-label-3)] focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20';
export const inputClass = `${inputBase} h-11 w-full`;
/** Multi-line field: same look. */
export const textareaClass = 'w-full rounded-xl border border-transparent bg-block-strong p-4 text-[15px] outline-none transition-colors placeholder:text-[var(--ios-label-3)] focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20';

/** Search field with the icon inside the pill. */
export function SearchField({ label, placeholder, value, onChange, className }: { label: string; placeholder: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <label className={`relative block ${className ?? ''}`}>
      <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-[13px] text-muted" />
      <input aria-label={label} type="search" placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} className={`${inputClass} rounded-lg pl-11`} />
    </label>
  );
}
