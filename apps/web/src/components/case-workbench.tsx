"use client";

import { useRef, useState } from 'react';
import { Alert, Button, Chip, toast } from '@heroui/react';
import { addDays, formatDateTime } from '@/lib/core/dates.ts';
import { roleInfo } from '@/lib/core/roles.ts';
import type { RoleCode } from '@/lib/core/types.ts';
import { downloadDocument } from '@/lib/documents.ts';
import { effectiveValue, EXTRACTOR_VERSION } from '@/lib/scholarship/extract.ts';
import { correctionDraft, reviewSummary } from '@/lib/scholarship/import.ts';
import { ACTIONS, availableActions, DOC_TYPE_LABELS, PAYOUT_LABELS, PHASES, phaseOf, STATE_LABELS, type ActionType, type DocType, type ExtractedField, type ScholarshipCase } from '@/lib/scholarship/model.ts';
import { OUTCOME_LABELS, type Outcome } from '@/lib/scholarship/rules.ts';
import { maskStudentNo } from './scholarship-view';
import { Dialog, Icon, inputBase, inputClass, StateChip, won } from './ui';
import { useWorkspace } from './workspace-context';

const DOC_VIEWERS: RoleCode[] = ['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER', 'DEPT_NOMINATOR', 'FINAL_APPROVER', 'STUDENT'];
const REVIEW_VIEWERS: RoleCode[] = ['SCHOLARSHIP_OFFICER', 'SCHOLARSHIP_MANAGER', 'COMMITTEE_MEMBER', 'FINAL_APPROVER', 'FINANCE_OFFICER'];
const OUTCOME_CLASS: Record<Outcome, string> = { PASS: 'text-muted', FAIL: 'text-danger', REVIEW_REQUIRED: 'text-accent', NOT_APPLICABLE: 'text-muted' };

export function CaseWorkbench({ caseId, onClose }: { caseId: string | null; onClose: () => void }) {
  const { data, role } = useWorkspace();
  const record = data.cases.find(item => item.id === caseId) ?? null;
  return (
    <Dialog title={record ? `${record.id} · ${record.studentAlias}` : '신청 건'} open={record !== null} onClose={onClose} size="cover">
      {record && <Workbench key={`${record.id}:${role}`} record={record} />}
    </Dialog>
  );
}

function Workbench({ record }: { record: ScholarshipCase }) {
  const { data, role, today, runCaseAction, attachCaseFile, caseContext } = useWorkspace();
  const context = caseContext(record);
  const { program } = context;
  const student = role === 'STUDENT';
  const docTypes = student ? program.requiredDocs.filter(type => type === 'AWARD_CERTIFICATE') : program.requiredDocs;
  const [docType, setDocType] = useState<DocType>(docTypes[0]);
  const [reason, setReason] = useState('');
  const [observed, setObserved] = useState(String(record.payment?.plannedAmount ?? record.amount));
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const evidence = record.evidence[docType];
  const document = evidence ? data.documents.find(item => item.id === evidence.documentId) : undefined;
  const fields = Object.entries(record.fields).filter(([key]) => key.startsWith(`${docType}.`));
  const actions = availableActions(record, role, context);
  const can = (type: ActionType) => ACTIONS.some(def => def.type === type && def.roles.includes(role) && def.states.includes(record.state));
  const showDocs = DOC_VIEWERS.includes(role);
  const showReview = REVIEW_VIEWERS.includes(role);
  const phase = phaseOf(record.state);

  const run = async (type: ActionType, extra: { docType?: DocType; fieldKey?: string; value?: string; issueId?: string; reason?: string } = {}) => {
    setPending(true);
    const result = await runCaseAction(record.id, { type, reason: extra.reason ?? reason, observedAmount: type === 'confirm_result' ? Number(observed) : undefined, ...extra });
    setPending(false);
    if (result.ok) { setError(''); setReason(''); toast.success(`${ACTIONS.find(def => def.type === type)?.label ?? ''} 기록`); }
    else setError(result.error);
  };
  const attach = async (file: File | undefined) => {
    if (!file) return;
    setPending(true);
    const result = await attachCaseFile(record.id, docType, file);
    setPending(false);
    if (result.ok) { setError(''); toast.success('증빙을 연결했어요'); } else setError(result.error);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <StateChip state={record.state} />
        <span className="tabular text-muted">{maskStudentNo(record.studentNo, role)}</span>
        <span className="text-muted">{record.department}</span>
        <span className="tabular font-semibold">{won(record.amount)}</span>
        <span className="text-muted">{PAYOUT_LABELS[record.payoutChannel]}</span>
      </div>

      <ol className="grid grid-cols-5 gap-1" aria-label="진행 단계">
        {PHASES.map((item, index) => {
          const position = PHASES.findIndex(entry => entry.id === phase);
          return (
            <li key={item.id} aria-current={item.id === phase ? 'step' : undefined} className="flex flex-col gap-1.5">
              <span className={`h-1 rounded-full ${index <= position ? 'bg-accent' : 'bg-default'}`} />
              <span className={`truncate text-xs ${item.id === phase ? 'font-semibold text-accent' : 'text-muted'}`}>{item.label}</span>
            </li>
          );
        })}
      </ol>

      {record.correctionNote && <Alert status="warning"><Alert.Indicator /><Alert.Content><Alert.Title>보완 요청</Alert.Title><Alert.Description>{record.correctionNote}</Alert.Description></Alert.Content></Alert>}
      {record.holds.length > 0 && record.state === 'PAYMENT_ON_HOLD' && <Alert status="warning"><Alert.Indicator /><Alert.Content><Alert.Title>지급 보류</Alert.Title><Alert.Description>{record.holds.join(' · ')}</Alert.Description></Alert.Content></Alert>}

      <div className={`grid grid-cols-1 gap-4 ${showDocs && showReview && !student ? 'lg:grid-cols-3' : showDocs && !student ? 'lg:grid-cols-2' : ''}`}>
        {showDocs && (
          <section className="flex min-w-0 flex-col rounded-xl border border-border">
            <div className="flex gap-1 border-b border-border p-1.5">
              {docTypes.map(type => (
                <button key={type} type="button" aria-pressed={docType === type} onClick={() => setDocType(type)}
                  className={`flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-sm ${docType === type ? 'bg-accent-soft font-semibold text-accent-soft-foreground' : 'text-muted hover:bg-default'}`}>
                  {DOC_TYPE_LABELS[type]}
                  {record.evidence[type]?.verifiedBy ? <Icon name="check" size={14} /> : !record.evidence[type] && <span className="size-1.5 rounded-full bg-danger" aria-label="누락" />}
                </button>
              ))}
            </div>
            <div className="flex flex-1 flex-col gap-3 p-3">
              {document ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="tabular">v{evidence?.version}</span>
                    <span>{evidence?.verifiedBy ? `${roleInfo(evidence.verifiedBy).label} 확인` : '확인 전'}</span>
                    <button type="button" onClick={() => downloadDocument(document)} className="ml-auto flex items-center gap-1 font-medium text-accent hover:underline"><Icon name="download" size={13} />원본</button>
                  </div>
                  <SourceText text={document.text} highlights={fields.map(([, field]) => field.evidenceText).filter((value): value is string => Boolean(value))} />
                </>
              ) : <p className="rounded-lg bg-default p-6 text-center text-sm text-muted">연결된 {DOC_TYPE_LABELS[docType]} 없음</p>}
              <div className="mt-auto flex flex-wrap gap-2">
                {can('attach_document') && (!student || docType === 'AWARD_CERTIFICATE') && <>
                  <input ref={picker} type="file" hidden onChange={event => { void attach(event.target.files?.[0]); event.target.value = ''; }} />
                  <Button size="sm" variant="outline" isDisabled={pending} onPress={() => picker.current?.click()}><Icon name="upload" size={14} />{document ? '새 버전' : '증빙 연결'}</Button>
                </>}
                {can('verify_document') && document && !evidence?.verifiedBy && <Button size="sm" variant="secondary" isDisabled={pending} onPress={() => void run('verify_document', { docType })}><Icon name="check" size={14} />서류 확인</Button>}
              </div>
            </div>
          </section>
        )}

        {showDocs && !student && (
          <section className="min-w-0 rounded-xl border border-border">
            <h3 className="flex items-center justify-between border-b border-border px-3 py-2.5 text-sm font-semibold">추출값<Chip size="sm" variant="soft">AI 보조 · 초안</Chip></h3>
            <ul>
              {fields.map(([key, field]) => <FieldRow key={key} fieldKey={key} field={field} record={record} editable={can('correct_field')} onCorrect={(value, why) => void run('correct_field', { fieldKey: key, value, reason: why })} />)}
              {!fields.length && <li className="p-6 text-center text-sm text-muted">추출한 항목이 없어요</li>}
            </ul>
            <p className="border-t border-border px-3 py-2 text-xs text-muted">{EXTRACTOR_VERSION} · 판정 없음 (decision: null)</p>
          </section>
        )}

        {showReview && (
          <section className="flex min-w-0 flex-col gap-3">
            <div className="rounded-xl border border-border">
              <h3 className="flex items-center justify-between border-b border-border px-3 py-2.5 text-sm font-semibold">규칙 판정{record.evaluation && <span className={`text-sm ${OUTCOME_CLASS[record.evaluation.outcome]}`}>{OUTCOME_LABELS[record.evaluation.outcome]}</span>}</h3>
              {record.evaluation ? (
                <>
                  <ul>
                    {record.evaluation.trace.map(item => (
                      <li key={item.rule} className="flex items-start justify-between gap-3 border-b border-border/60 px-3 py-2 text-sm last:border-0">
                        <span className="min-w-0"><span className="block">{item.label}</span><span className="tabular block text-xs text-muted">{item.detail}</span></span>
                        <span className={`shrink-0 text-xs font-semibold ${OUTCOME_CLASS[item.outcome]}`}>{OUTCOME_LABELS[item.outcome]}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="tabular border-t border-border px-3 py-2 text-xs text-muted">{record.evaluation.ruleVersion} · 자료 시점 {formatDateTime(record.evaluation.snapshotAt)} · 출처 {record.snapshot.source}</p>
                </>
              ) : <p className="p-5 text-center text-sm text-muted">아직 판정하지 않았어요</p>}
            </div>

            {record.issues.length > 0 && (
              <div className="rounded-xl border border-border">
                <h3 className="border-b border-border px-3 py-2.5 text-sm font-semibold">이슈 <span className="tabular text-muted">{record.issues.filter(issue => !issue.resolvedBy).length}/{record.issues.length}</span></h3>
                <ul>
                  {record.issues.map(issue => <IssueRow key={issue.id} issue={issue} editable={can('resolve_issue')} onResolve={why => void run('resolve_issue', { issueId: issue.id, reason: why })} />)}
                </ul>
                {can('confirm_enrollment') && record.snapshot.enrollment !== 'ENROLLED' && (
                  <div className="border-t border-border p-3"><ReasonAction label="재학 확인 기록" placeholder="확인 근거" onSubmit={why => void run('confirm_enrollment', { reason: why })} /></div>
                )}
              </div>
            )}
            {!record.issues.length && can('confirm_enrollment') && record.snapshot.enrollment !== 'ENROLLED' && (
              <div className="rounded-xl border border-border p-3"><ReasonAction label="재학 확인 기록" placeholder="확인 근거" onSubmit={why => void run('confirm_enrollment', { reason: why })} /></div>
            )}

            {(record.award || record.payment) && (
              <div className="rounded-xl border border-border">
                <h3 className="flex items-center justify-between border-b border-border px-3 py-2.5 text-sm font-semibold">지급<Chip size="sm" variant="soft">모의</Chip></h3>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 p-3 text-sm">
                  <dt className="text-muted">승인 금액</dt><dd className="tabular text-right">{record.award ? won(record.award.decidedAmount) : '-'}</dd>
                  <dt className="text-muted">결과 금액</dt><dd className="tabular text-right">{record.payment?.observedAmount != null ? won(record.payment.observedAmount) : '-'}</dd>
                  {record.payment?.observedAmount != null && record.payment.observedAmount !== record.payment.plannedAmount && <><dt className="font-semibold text-danger">불일치</dt><dd className="tabular text-right font-semibold text-danger">{won(Math.abs(record.payment.plannedAmount - record.payment.observedAmount))}</dd></>}
                  {record.payment && <><dt className="text-muted">모의 요청키</dt><dd className="tabular truncate text-right text-xs">{record.payment.idempotencyKey}</dd></>}
                </dl>
                {record.postEvents.map(event => <p key={event.id} className="border-t border-border px-3 py-2 text-sm"><strong>환수 검토</strong> · {event.reason}</p>)}
              </div>
            )}

            {record.evaluation && (
              <details className="rounded-xl border border-border" open={role === 'FINAL_APPROVER' || role === 'COMMITTEE_MEMBER' ? true : undefined}>
                <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold">검토 요약 <span className="font-normal text-muted">초안</span></summary>
                <ul className="list-disc border-t border-border py-2.5 pl-8 pr-3 text-sm leading-relaxed">{reviewSummary(record, program).map(line => <li key={line}>{line}</li>)}</ul>
              </details>
            )}

            <details className="rounded-xl border border-border">
              <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold">처리 이력 <span className="tabular text-muted">{record.history.length}</span></summary>
              <ul className="border-t border-border">
                {[...record.history].reverse().map(entry => (
                  <li key={entry.id} className="border-b border-border/60 px-3 py-2 text-sm last:border-0">
                    <span className="flex items-center justify-between gap-2"><span className="font-medium">{entry.label}</span><span className="tabular text-xs text-muted">{formatDateTime(entry.at)}</span></span>
                    <span className="block text-xs text-muted">{roleInfo(entry.role).label}{entry.from !== entry.to ? ` · ${STATE_LABELS[entry.from]} → ${STATE_LABELS[entry.to]}` : ''}{entry.reason ? ` · ${entry.reason}` : ''}</span>
                  </li>
                ))}
              </ul>
            </details>
          </section>
        )}
      </div>

      {student && (record.state === 'APPROVED' || record.state === 'REJECTED' || phase === 'payment' || record.state === 'RECONCILED') && (
        <p className="rounded-xl bg-default p-4 text-sm">결과 · <strong>{record.state === 'REJECTED' ? '반려' : '선정 (모의)'}</strong></p>
      )}

      {actions.length > 0 && (
        <div className="sticky bottom-0 flex flex-col gap-2 rounded-xl border border-border bg-surface p-3">
          {actions.some(action => action.type === 'request_correction') && !reason && <button type="button" onClick={() => setReason(correctionDraft(record, program, addDays(today, 7)))} className="self-start text-xs font-medium text-accent hover:underline">보완 요청 초안 넣기</button>}
          {actions.some(action => action.needsReason) && <input aria-label="사유" placeholder="사유 (승인·반려·보완 요청 등에 필요)" maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} className={inputClass} />}
          {actions.some(action => action.type === 'confirm_result') && (
            <label className="flex items-center gap-2 text-sm">결과 금액 (원)<input aria-label="결과 금액" type="number" min={0} step={1} value={observed} onChange={event => setObserved(event.target.value)} className={`${inputBase} tabular h-10 w-40`} /></label>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {actions.map(action => (
              <Button key={action.type} variant={action.type === 'reject' ? 'danger-soft' : action.primary ? 'primary' : 'outline'} isDisabled={pending || Boolean(action.blockedBy) || (action.needsReason && !reason.trim())} onPress={() => void run(action.type)}>{action.label}</Button>
            ))}
          </div>
          {actions.filter(action => action.blockedBy).map(action => <p key={action.type} className="text-xs text-muted"><Icon name="lock" size={12} className="mr-1 inline align-[-1px]" />{action.label} · {action.blockedBy}</p>)}
          {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        </div>
      )}
      {!actions.length && error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

function SourceText({ text, highlights }: { text: string; highlights: string[] }) {
  if (!text) return <p className="rounded-lg bg-default p-4 text-sm text-muted">미리보기를 지원하지 않는 형식이에요. 원본을 내려받아 확인해 주세요.</p>;
  return (
    <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-default p-3 font-sans text-sm leading-relaxed">
      {text.split('\n').map((line, index) => (
        <span key={index} className={`block ${highlights.some(mark => line.includes(mark)) ? 'rounded bg-accent-soft px-1 text-accent-soft-foreground' : ''}`}>{line || ' '}</span>
      ))}
    </pre>
  );
}

function expectedValue(key: string, record: ScholarshipCase): string | null {
  if (key.endsWith('.student_no')) return record.studentNo;
  if (key.endsWith('.student_name')) return record.studentAlias;
  if (key.endsWith('.amount')) return String(record.amount);
  return null;
}

function FieldRow({ fieldKey, field, record, editable, onCorrect }: { fieldKey: string; field: ExtractedField; record: ScholarshipCase; editable: boolean; onCorrect: (value: string, reason: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const current = effectiveValue(field);
  const expected = expectedValue(fieldKey, record);
  const mismatch = current !== null && expected !== null && current.replace(/,/g, '') !== expected;
  return (
    <li className="border-b border-border/60 px-3 py-2.5 last:border-0">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-xs text-muted">{field.label}</span>
          <span className={`tabular block truncate text-sm font-medium ${current === null ? 'text-muted' : ''}`}>{current ?? '찾지 못함'}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
          {field.correctedBy ? <span className="font-semibold text-accent">정정됨</span> : <span className="tabular">{Math.round(field.confidence * 100)}%</span>}
          {editable && !editing && <button type="button" onClick={() => { setValue(current ?? ''); setEditing(true); }} className="font-medium text-accent hover:underline">정정</button>}
        </span>
      </div>
      {field.correctedBy && <p className="tabular mt-1 text-xs text-muted">AI 추출값 · {field.aiValue ?? '없음'}</p>}
      {mismatch && <p className="mt-1 text-xs font-medium text-danger">신청 정보와 달라요 · {expected}</p>}
      {editing && (
        <form className="mt-2 flex gap-2" onSubmit={event => { event.preventDefault(); if (value.trim()) { onCorrect(value, '원문 대조 후 정정'); setEditing(false); } }}>
          <input aria-label={`${field.label} 정정값`} autoFocus value={value} onChange={event => setValue(event.target.value)} className={`${inputBase} tabular h-9 w-full`} />
          <Button type="submit" size="sm" variant="secondary" isDisabled={!value.trim()}>저장</Button>
        </form>
      )}
    </li>
  );
}

function IssueRow({ issue, editable, onResolve }: { issue: ScholarshipCase['issues'][number]; editable: boolean; onResolve: (reason: string) => void }) {
  return (
    <li className="border-b border-border/60 px-3 py-2.5 last:border-0">
      <div className="flex items-start justify-between gap-3 text-sm">
        <span className="min-w-0"><span className="block font-medium">{issue.label}</span><span className="block text-xs text-muted">{issue.detail}</span></span>
        <span className={`shrink-0 text-xs font-semibold ${issue.resolvedBy ? 'text-muted' : 'text-accent'}`}>{issue.resolvedBy ? '해결' : '미해결'}</span>
      </div>
      {issue.resolvedBy && <p className="mt-1 text-xs text-muted">{roleInfo(issue.resolvedBy).label} · {issue.resolution}</p>}
      {!issue.resolvedBy && editable && <div className="mt-2"><ReasonAction label="해결" placeholder="확인한 근거" onSubmit={onResolve} /></div>}
    </li>
  );
}

function ReasonAction({ label, placeholder, onSubmit }: { label: string; placeholder: string; onSubmit: (reason: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <form className="flex gap-2" onSubmit={event => { event.preventDefault(); if (value.trim()) { onSubmit(value); setValue(''); } }}>
      <input aria-label={`${label} 사유`} placeholder={placeholder} maxLength={1000} value={value} onChange={event => setValue(event.target.value)} className={`${inputBase} h-9 w-full`} />
      <Button type="submit" size="sm" variant="secondary" isDisabled={!value.trim()} className="shrink-0">{label}</Button>
    </form>
  );
}
