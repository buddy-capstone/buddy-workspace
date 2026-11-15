"use client";

import { useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Dropdown } from '@heroui/react';
import { dueLabel, formatDay } from '@/lib/core/dates.ts';
import { suggestStructure, type ActionPlan } from '@/lib/core/planner.ts';
import { memberById, MEMBERS } from '@/lib/core/roles.ts';
import { WORK_FIELDS, WORK_KIND_LABELS, type CustomField, type Requirement, type WorkFieldKey, type WorkKind } from '@/lib/core/types.ts';
import { FileGlyph, FolderGlyph } from './file-glyph';
import { Avatar, Checkbox, Icon, inlineBase, inlineInput, Switch, type IconName } from './ui';

/*
 * The BUDDY work card: one sheet of labelled rows that a person fills in,
 * hides or extends. The same rows show a draft (AI or hand-typed) and a
 * created work, so a card looks the same before and after it is made.
 */

/** Text field that keeps typing local and reports the value on blur or Enter (`live`: on every change). */
export function CommitInput({ value, onCommit, label, placeholder, className, maxLength = 80, autoFocus, live = false }: { value: string; onCommit: (value: string) => void; label: string; placeholder?: string; className?: string; maxLength?: number; autoFocus?: boolean; live?: boolean }) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); setDraft(value); }
  return (
    <input aria-label={label} value={draft} placeholder={placeholder} maxLength={maxLength} autoFocus={autoFocus}
      onChange={event => { setDraft(event.target.value); if (live) { setSeen(event.target.value); onCommit(event.target.value); } }}
      onBlur={() => { if (draft !== value) onCommit(draft); }}
      onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur(); }}
      className={className ?? `${inlineInput} w-full`} />
  );
}

function CommitArea({ value, onCommit, label, placeholder }: { value: string; onCommit: (value: string) => void; label: string; placeholder?: string }) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); setDraft(value); }
  return (
    <textarea aria-label={label} value={draft} placeholder={placeholder} maxLength={300} rows={2}
      onChange={event => setDraft(event.target.value)} onBlur={() => { if (draft !== value) onCommit(draft); }}
      className={`${inlineInput} h-auto w-full resize-none py-2 leading-relaxed [field-sizing:content]`} />
  );
}

/** One-line "type and press Enter" field for adding to a list. */
function AddInput({ label, placeholder, onAdd }: { label: string; placeholder: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState('');
  const add = () => { const value = text.trim(); if (value) { onAdd(value); setText(''); } };
  return (
    <input aria-label={label} value={text} placeholder={placeholder} maxLength={80}
      onChange={event => setText(event.target.value)} onBlur={add}
      onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); add(); } }}
      className={`${inlineInput} w-full`} />
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <button type="button" aria-label={label} onClick={onPress} className="grid size-7 shrink-0 place-items-center rounded-full text-muted outline-none transition-colors hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"><Icon name="close" size={14} /></button>;
}

function Prop({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[108px_minmax(0,1fr)] items-start gap-x-2">
      <span className="flex h-9 items-center gap-2 text-[13px] text-muted"><Icon name={icon} size={16} />{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Menu that shows or hides card rows and adds a row of the user's own. */
export function FieldMenu({ fields, onChange, onAddCustom }: { fields: WorkFieldKey[]; onChange: (fields: WorkFieldKey[]) => void; onAddCustom: () => void }) {
  return (
    <Dropdown>
      <Button size="sm" variant="ghost" aria-label="카드 항목 고르기"><Icon name="settings" size={16} />항목</Button>
      <Dropdown.Popover placement="bottom end" className="min-w-[220px]">
        <Dropdown.Menu aria-label="카드 항목" onAction={key => {
          if (key === 'custom') onAddCustom();
          else onChange(fields.includes(key as WorkFieldKey) ? fields.filter(item => item !== key) : [...fields, key as WorkFieldKey]);
        }}>
          {WORK_FIELDS.map(field => (
            <Dropdown.Item key={field.key} id={field.key} textValue={field.label}>
              <span className="flex-1">{field.label}</span>
              {fields.includes(field.key) && <Icon name="check" size={16} className="text-accent" />}
            </Dropdown.Item>
          ))}
          <Dropdown.Item id="custom" textValue="직접 입력 항목 추가"><Icon name="plus" size={16} className="text-muted" />직접 입력 항목 추가</Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

export interface CardValue {
  kind: WorkKind;
  dueDate: string | null;
  /** Omitted where the card has no time of day. */
  time?: string | null;
  requester: string;
  requirements: Requirement[];
  /** Shown in order; the owner comes first and cannot be removed. */
  memberIds: string[];
  ownerId: string;
  customFields: CustomField[];
  fields: WorkFieldKey[];
  description: string;
}

export const newCustomField = (): CustomField => ({ id: `cf-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, label: '', value: '' });

/** The labelled rows of a card. `summary` is a short line for the history. */
export function CardFields({ value, onPatch, today, documents, membersExtra, checkable = false }: {
  value: CardValue; onPatch: (patch: Partial<CardValue>, summary: string) => void; today: string; documents?: ReactNode; membersExtra?: ReactNode; checkable?: boolean;
}) {
  const has = (key: WorkFieldKey) => value.fields.includes(key);
  const candidates = MEMBERS.filter(member => !value.memberIds.includes(member.id));
  return (
    <div className="flex flex-col gap-0.5">
      <Prop icon="tag" label="종류">
        <Dropdown>
          <Button size="sm" variant="ghost" className="justify-start px-2.5 font-medium">{WORK_KIND_LABELS[value.kind]}</Button>
          <Dropdown.Popover placement="bottom start">
            <Dropdown.Menu aria-label="업무 종류" selectionMode="single" selectedKeys={new Set([value.kind])} onAction={key => onPatch({ kind: key as WorkKind }, '종류 변경')}>
              {(Object.keys(WORK_KIND_LABELS) as WorkKind[]).map(kind => <Dropdown.Item key={kind} id={kind} textValue={WORK_KIND_LABELS[kind]}>{WORK_KIND_LABELS[kind]}<Dropdown.ItemIndicator /></Dropdown.Item>)}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      </Prop>

      {has('due') && (
        <Prop icon="calendar" label="기한">
          <div className="flex flex-wrap items-center gap-1">
            <input type="date" aria-label="기한" value={value.dueDate ?? ''} onChange={event => onPatch({ dueDate: event.target.value || null }, '기한 변경')} className={`${inlineInput} tabular w-40`} />
            {value.time !== undefined && <input type="time" aria-label="시간" value={value.time ?? ''} onChange={event => onPatch({ time: event.target.value || null }, '시간 변경')} className={`${inlineInput} tabular w-32`} />}
            {value.dueDate && <span className="tabular px-1 text-xs text-muted">{formatDay(value.dueDate)} · {dueLabel(value.dueDate, today)}</span>}
          </div>
        </Prop>
      )}

      {has('requester') && (
        <Prop icon="user" label="요청자">
          <CommitInput label="요청자" value={value.requester} placeholder="업무를 준 사람" maxLength={30} onCommit={requester => onPatch({ requester }, '요청자 변경')} />
        </Prop>
      )}

      {has('members') && (
        <Prop icon="users" label="함께하는 사람">
          <div className="flex min-h-9 flex-wrap items-center gap-1.5 px-1">
            {value.memberIds.map(id => {
              const member = memberById(id);
              if (!member) return null;
              return (
                <span key={id} className="flex h-7 items-center gap-1.5 rounded-full bg-block py-0.5 pl-0.5 pr-1 text-[13px]">
                  <Avatar name={member.name} size={22} accent={id === value.ownerId} />
                  <span className="font-medium">{member.name}</span>
                  <span className="text-xs text-muted">{member.team}</span>
                  {id === value.ownerId ? <span className="pr-1.5" /> : <button type="button" aria-label={`${member.name} 빼기`} onClick={() => onPatch({ memberIds: value.memberIds.filter(item => item !== id) }, '함께하는 사람 빼기')} className="grid size-5 place-items-center rounded-full text-muted outline-none hover:bg-stat hover:text-accent focus-visible:ring-2 focus-visible:ring-accent"><Icon name="close" size={14} /></button>}
                </span>
              );
            })}
            {candidates.length > 0 && (
              <Dropdown>
                <Button isIconOnly size="sm" variant="ghost" aria-label="함께하는 사람 추가" className="size-7 w-7"><Icon name="plus" size={16} /></Button>
                <Dropdown.Popover placement="bottom start" className="min-w-[240px]">
                  <Dropdown.Menu aria-label="BUDDY 계정" onAction={key => onPatch({ memberIds: [...value.memberIds, String(key)] }, '함께하는 사람 추가')}>
                    {candidates.map(member => (
                      <Dropdown.Item key={member.id} id={member.id} textValue={member.name}>
                        <Avatar name={member.name} size={24} />
                        <span className="flex-1 font-medium">{member.name}</span>
                        <span className="text-xs text-muted">{member.team} · {member.title}</span>
                      </Dropdown.Item>
                    ))}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
            )}
            {membersExtra}
          </div>
        </Prop>
      )}

      {has('requirements') && (
        <Prop icon="flag" label="필수 조건">
          <ul className="flex flex-col">
            {value.requirements.map(requirement => (
              <li key={requirement.id} className="flex min-h-9 items-center gap-2 pl-2.5">
                {checkable
                  ? <span className={`min-w-0 flex-1 ${requirement.done ? '[&_span]:text-muted' : ''}`}><Checkbox label={requirement.text} checked={requirement.done} onChange={done => onPatch({ requirements: value.requirements.map(item => (item.id === requirement.id ? { ...item, done } : item)) }, done ? '필수 조건 확인' : '필수 조건 확인 취소')} /></span>
                  : <><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" /><span className="min-w-0 flex-1 text-sm">{requirement.text}</span></>}
                <RemoveButton label={`${requirement.text} 빼기`} onPress={() => onPatch({ requirements: value.requirements.filter(item => item.id !== requirement.id) }, '필수 조건 빼기')} />
              </li>
            ))}
            <li><AddInput label="필수 조건 추가" placeholder="조건 추가" onAdd={text => onPatch({ requirements: [...value.requirements, { id: `req-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, text, done: false }] }, '필수 조건 추가')} /></li>
          </ul>
        </Prop>
      )}

      {has('documents') && documents && <Prop icon="clip" label="문서">{documents}</Prop>}

      {has('description') && (
        <Prop icon="text" label="설명">
          <CommitArea label="설명" value={value.description} placeholder="메모" onCommit={description => onPatch({ description }, '설명 변경')} />
        </Prop>
      )}

      {value.customFields.map(field => (
        <div key={field.id} className="grid grid-cols-[108px_minmax(0,1fr)_auto] items-center gap-x-2">
          <CommitInput label="항목 이름" value={field.label} placeholder="항목 이름" maxLength={12} autoFocus={!field.label}
            onCommit={label => onPatch({ customFields: value.customFields.map(item => (item.id === field.id ? { ...item, label: label.trim() } : item)) }, '직접 입력 항목 변경')}
            className={`${inlineInput} w-full px-1.5 text-[13px] text-muted`} />
          <CommitInput label={field.label || '값'} value={field.value} placeholder="비어 있음"
            onCommit={next => onPatch({ customFields: value.customFields.map(item => (item.id === field.id ? { ...item, value: next } : item)) }, '직접 입력 항목 변경')} />
          <RemoveButton label={`${field.label || '항목'} 빼기`} onPress={() => onPatch({ customFields: value.customFields.filter(item => item.id !== field.id) }, '직접 입력 항목 빼기')} />
        </div>
      ))}
    </div>
  );
}

/** Small file button that opens the system file picker. */
export function AttachButton({ label = '파일 추가', onFiles }: { label?: string; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" multiple hidden onChange={event => { const files = [...(event.target.files ?? [])]; event.target.value = ''; if (files.length) onFiles(files); }} />
      <button type="button" onClick={() => input.current?.click()} className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted outline-none transition-colors hover:bg-block hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent"><Icon name="plus" size={16} />{label}</button>
    </>
  );
}

function StructureList({ icon, title, items, onRemove, onAdd, addLabel }: { icon: ReactNode; title: string; items: { key: string; title: string; meta?: string }[]; onRemove: (key: string) => void; onAdd?: (text: string) => void; addLabel?: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-block p-1.5">
      <div className="flex h-8 items-center gap-2 px-2 text-[13px] font-medium">{icon}{title}<span className="tabular ml-auto text-xs text-muted">{items.length}</span></div>
      <ul className="flex flex-col gap-1">
        {items.map(item => (
          <li key={item.key} className="flex items-center gap-1 rounded-lg bg-surface py-1.5 pl-2.5 pr-1">
            <span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{item.title}</span>{item.meta && <span className="tabular block text-xs text-muted">{item.meta}</span>}</span>
            <RemoveButton label={`${item.title} 빼기`} onPress={() => onRemove(item.key)} />
          </li>
        ))}
      </ul>
      {onAdd && <AddInput label={addLabel ?? `${title} 추가`} placeholder="추가" onAdd={onAdd} />}
    </div>
  );
}

const nextKey = (prefix: string, keys: string[]) => `${prefix}${keys.reduce((max, key) => Math.max(max, Number(key.slice(prefix.length)) || 0), 0) + 1}`;

/**
 * A draft work card that can be edited in place. `onAttach` uploads files to
 * the inbox and adds them to the card; `onFields` reports a changed row set so
 * the caller can keep it as the default for new cards.
 */
export function WorkCardEditor({ plan, ownerId, today, onChange, onAttach, onFields }: { plan: ActionPlan; ownerId: string; today: string; onChange: (plan: ActionPlan) => void; onAttach: (files: File[]) => void; onFields?: (fields: WorkFieldKey[]) => void }) {
  const manual = plan.source === 'manual';
  const structured = plan.folders.length + plan.tasks.length + plan.events.length > 0;
  const value: CardValue = {
    kind: plan.kind, dueDate: plan.dueDate, time: plan.time, requester: plan.requester,
    requirements: plan.requirements.map((text, index) => ({ id: `r${index}`, text, done: false })),
    memberIds: [ownerId, ...plan.memberIds.filter(id => id !== ownerId)], ownerId, customFields: plan.customFields, fields: plan.fields, description: plan.description,
  };
  const patch = (next: Partial<CardValue>) => {
    const { requirements, memberIds, ...rest } = next;
    onChange({
      ...plan, ...rest,
      ...(requirements ? { requirements: requirements.map(item => item.text) } : {}),
      ...(memberIds ? { memberIds: memberIds.filter(id => id !== ownerId) } : {}),
    });
  };
  const setFields = (fields: WorkFieldKey[]) => { onChange({ ...plan, fields }); onFields?.(fields); };
  const folderName = (key: string | null) => plan.folders.find(folder => folder.key === key)?.name ?? '업무 폴더';

  const documents = (
    <div className="flex flex-col">
      {plan.files.map(file => (
        <div key={file.documentId} className="flex min-h-9 items-center gap-2 pl-2.5">
          <FileGlyph extension={file.name.slice(file.name.lastIndexOf('.') + 1)} size={20} />
          <span className="min-w-0 flex-1 truncate text-sm" title={file.name}>{file.name}</span>
          <Dropdown>
            <Button size="sm" variant="ghost" aria-label={`${file.name} 넣을 폴더`} className="h-7 shrink-0 gap-1 px-2 text-xs text-muted"><FolderGlyph size={14} />{folderName(file.folderKey)}</Button>
            <Dropdown.Popover placement="bottom end">
              <Dropdown.Menu aria-label="넣을 폴더" onAction={key => onChange({ ...plan, files: plan.files.map(item => (item.documentId === file.documentId ? { ...item, folderKey: key === 'root' ? null : String(key), reason: '직접 지정' } : item)) })}>
                <Dropdown.Item id="root" textValue="업무 폴더">업무 폴더</Dropdown.Item>
                {plan.folders.map(folder => <Dropdown.Item key={folder.key} id={folder.key} textValue={folder.name}>{folder.name}</Dropdown.Item>)}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
          <RemoveButton label={`${file.name} 빼기`} onPress={() => onChange({ ...plan, files: plan.files.filter(item => item.documentId !== file.documentId) })} />
        </div>
      ))}
      <AttachButton onFiles={onAttach} />
    </div>
  );

  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-surface text-left">
      <header className="flex h-11 items-center gap-2 border-b border-border pl-4 pr-1.5">
        <span aria-hidden="true" className="grid size-5 place-items-center rounded-md bg-accent text-[10px] font-semibold text-accent-foreground">b</span>
        <span className="text-[13px] font-medium">업무 카드</span>
        <span className="text-xs text-muted">{manual ? '직접 작성' : 'AI 초안'}</span>
        <span className="ml-auto"><FieldMenu fields={plan.fields} onChange={setFields} onAddCustom={() => onChange({ ...plan, customFields: [...plan.customFields, newCustomField()] })} /></span>
      </header>

      <div className="flex flex-col gap-3 p-4">
        <CommitInput live label="업무 이름" value={plan.title} placeholder="업무 이름" maxLength={60} autoFocus={manual && !plan.title}
          onCommit={title => onChange(manual && structured ? suggestStructure({ ...plan, title }, today, true) : { ...plan, title })}
          className={`${inlineBase} h-11 w-full text-lg font-semibold`} />

        {plan.blocked.map(message => <Alert key={message} status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{message}</Alert.Description></Alert.Content></Alert>)}
        {plan.unresolved.map(message => <Alert key={message} status="warning"><Alert.Indicator /><Alert.Content><Alert.Description>{message}</Alert.Description></Alert.Content></Alert>)}

        <CardFields value={value} today={today} documents={documents} onPatch={next => patch(next)} />

        <div className="flex flex-col gap-2 border-t border-border pt-3">
          {manual && (
            <Switch label="AI 구성 제안" description="이름과 기한으로 폴더·할 일·일정을 채워요" checked={structured}
              onChange={on => onChange(suggestStructure(plan, today, on))} />
          )}
          {(structured || !manual) && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <StructureList icon={<Icon name="check" size={16} className="text-accent" />} title="할 일"
                items={plan.tasks.map(task => ({ key: task.key, title: task.title, meta: task.dueDate ? formatDay(task.dueDate) : '기한 없음' }))}
                onRemove={key => onChange({ ...plan, tasks: plan.tasks.filter(task => task.key !== key) })}
                onAdd={title => onChange({ ...plan, tasks: [...plan.tasks, { key: nextKey('t', plan.tasks.map(task => task.key)), title, dueDate: plan.dueDate, ownerRole: 'SCHOLARSHIP_OFFICER' }] })} />
              <StructureList icon={<Icon name="calendar" size={16} className="text-accent" />} title="일정"
                items={plan.events.map(event => ({ key: event.key, title: event.title.split(' · ').pop() || event.title, meta: `${formatDay(event.date)}${event.time ? ` ${event.time}` : ''}` }))}
                onRemove={key => onChange({ ...plan, events: plan.events.filter(event => event.key !== key) })} />
              <StructureList icon={<FolderGlyph size={16} />} title="폴더"
                items={plan.folders.map(folder => ({ key: folder.key, title: folder.name, meta: plan.files.filter(file => file.folderKey === folder.key).length ? `문서 ${plan.files.filter(file => file.folderKey === folder.key).length}건` : undefined }))}
                onRemove={key => onChange({ ...plan, folders: plan.folders.filter(folder => folder.key !== key), files: plan.files.map(file => (file.folderKey === key ? { ...file, folderKey: null, reason: '업무 폴더에 둠' } : file)) })}
                onAdd={name => onChange({ ...plan, folders: [...plan.folders, { key: nextKey('f', plan.folders.map(folder => folder.key)), name: name.slice(0, 30) }] })} />
            </div>
          )}
          {plan.checklist.length > 0 && <p className="px-1 text-xs text-muted">필수 서류 · {plan.checklist.join(' · ')}</p>}
        </div>
      </div>
    </article>
  );
}

/** A card that is no longer a draft: what it was and what became of it. */
export function WorkCardSummary({ plan, action }: { plan: ActionPlan; action?: { label: string; run: () => void } }) {
  return (
    <article className="flex items-center gap-3 rounded-2xl border border-border bg-surface py-3 pl-4 pr-3 text-left">
      <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-md bg-accent text-[10px] font-semibold text-accent-foreground">b</span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm font-semibold ${plan.status === 'discarded' ? 'text-muted line-through' : ''}`}>{plan.title || '이름 없는 업무'}</span>
        <span className="tabular block truncate text-xs text-muted">{WORK_KIND_LABELS[plan.kind]}{plan.dueDate ? ` · ${formatDay(plan.dueDate)}` : ''} · 할 일 {plan.tasks.length} · 일정 {plan.events.length} · 문서 {plan.files.length}</span>
      </span>
      {action
        ? <Button size="sm" variant="outline" onPress={action.run}>{action.label}</Button>
        : <span className="shrink-0 px-2 text-xs font-medium text-muted">{plan.status === 'approved' ? '만듦' : plan.status === 'discarded' ? '버림' : '초안'}</span>}
    </article>
  );
}
