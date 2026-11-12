"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from '@heroui/react';
import { todayISO } from '@/lib/core/dates.ts';
import { answer, type Answer } from '@/lib/core/assistant.ts';
import { applyPlan, draftPlan, type ActionPlan } from '@/lib/core/planner.ts';
import { roleInfo, type ViewId } from '@/lib/core/roles.ts';
import type { AuditEvent, CalendarEvent, RoleCode, Settings, TaskCard, TaskStatus } from '@/lib/core/types.ts';
import { readUpload, type DocRecord } from '@/lib/documents.ts';
import { extractDocument } from '@/lib/scholarship/extract.ts';
import { followUps } from '@/lib/scholarship/followups.ts';
import { buildImportedCases, previewNominations } from '@/lib/scholarship/import.ts';
import { ACTIONS, applyAction, DOC_TYPE_LABELS, STATE_LABELS, type ActionContext, type CaseAction, type DocType, type PayoutChannel, type Program, type ScholarshipCase } from '@/lib/scholarship/model.ts';
import { RULE_VERSION } from '@/lib/scholarship/rules.ts';
import { loadWorkspace, resetWorkspace, saveChanges, type Changes, type WorkspaceData } from '@/lib/store.ts';

type Result = { ok: true } | { ok: false; error: string };
type UploadTarget = { folderId: string | null; workId: string | null };
export interface ScholarshipPreset { phase?: 'all' | 'intake' | 'review' | 'approval' | 'statement' | 'done'; attention?: boolean }
export interface ChatMessage { id: string; from: 'user' | 'assistant'; text: string; answer?: Answer; planId?: string }

interface WorkspaceValue {
  data: WorkspaceData;
  today: string;
  role: RoleCode;
  view: ViewId;
  openWorkId: string | null;
  openCaseId: string | null;
  planDraft: ActionPlan | null;
  commandOpen: boolean;
  chat: ChatMessage[];
  sendChat: (text: string) => void;
  clearChat: () => void;
  setView: (view: ViewId, preset?: ScholarshipPreset) => void;
  scholarshipPreset: ScholarshipPreset | null;
  setRole: (role: RoleCode) => void;
  openWork: (id: string | null) => void;
  openCase: (id: string | null) => void;
  setCommandOpen: (open: boolean) => void;
  setPlanDraft: (plan: ActionPlan | null) => void;
  proposePlan: (input: string) => ActionPlan | null;
  approvePlan: (plan: ActionPlan) => Promise<Result>;
  discardPlan: (plan: ActionPlan) => Promise<void>;
  addTask: (title: string, dueDate: string | null, workId: string | null) => Promise<Result>;
  setTaskStatus: (id: string, status: TaskStatus) => Promise<void>;
  addEvent: (title: string, date: string, time: string | null, workId: string | null) => Promise<Result>;
  uploadFiles: (files: File[], target: UploadTarget) => Promise<void>;
  runCaseAction: (caseId: string, action: CaseAction) => Promise<Result>;
  attachCaseFile: (caseId: string, docType: DocType, file: File) => Promise<Result>;
  addNomination: (input: { alias: string; studentNo: string; department: string; amount: number; channel: PayoutChannel }) => Promise<Result>;
  importNominations: (csv: string, fileName: string) => Promise<Result>;
  exportStatement: (programId: string) => Promise<{ ok: true; cases: ScholarshipCase[] } | { ok: false; error: string }>;
  updateSettings: (settings: Settings) => Promise<void>;
  reset: () => Promise<void>;
  caseContext: (record: ScholarshipCase) => ActionContext;
}

const Context = createContext<WorkspaceValue | null>(null);

export function useWorkspace(): WorkspaceValue {
  const value = useContext(Context);
  if (!value) throw new Error('WorkspaceProvider is missing');
  return value;
}

/** One write at a time: a second action waits for the user to retry instead of racing. */
let saving = false;

const VIEW_IDS: ViewId[] = ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'approvals', 'audit', 'settings'];

export function WorkspaceProvider({ children, fallback }: { children: ReactNode; fallback: (state: { error: string | null }) => ReactNode }) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setViewState] = useState<ViewId>('home');
  const [scholarshipPreset, setScholarshipPreset] = useState<ScholarshipPreset | null>(null);
  const [openWorkId, setOpenWorkId] = useState<string | null>(null);
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [planDraft, setPlanDraft] = useState<ActionPlan | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [today, setToday] = useState('');

  useEffect(() => {
    let live = true;
    loadWorkspace()
      .then(loaded => {
        if (!live) return;
        const fromHash = window.location.hash.replace('#/', '') as ViewId;
        const allowed = roleInfo(loaded.role).views;
        setToday(todayISO());
        setViewState(VIEW_IDS.includes(fromHash) && allowed.includes(fromHash) ? fromHash : allowed[0]);
        setData(loaded);
      })
      .catch(() => { if (live) setError('이 브라우저의 저장소를 열지 못했어요. 사이트 데이터 설정을 확인한 뒤 다시 불러와 주세요.'); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const onHash = () => {
      const next = window.location.hash.replace('#/', '') as ViewId;
      if (VIEW_IDS.includes(next)) { setViewState(next); setOpenWorkId(null); }
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setCommandOpen(true); }
      if ((event.ctrlKey || event.metaKey) && event.key === ',') { event.preventDefault(); setViewState('settings'); setOpenWorkId(null); window.history.replaceState(null, '', '#/settings'); }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('keydown', onKey); };
  }, []);

  const role = data?.role ?? 'SCHOLARSHIP_OFFICER';

  const audit = useCallback((entry: Omit<AuditEvent, 'id' | 'at' | 'role'>, at: string, index = 0): AuditEvent => ({
    ...entry, id: `audit-${Date.parse(at)}-${index}-${Math.random().toString(36).slice(2, 7)}`, at, role,
  }), [role]);

  /** Saves first, then updates the screen, so the UI never shows unsaved state. */
  const commit = useCallback(async (changes: Changes, meta?: { settings?: Settings; role?: RoleCode }) => {
    await saveChanges(changes, meta);
    setData(previous => {
      if (!previous) return previous;
      const next = { ...previous };
      for (const [name, records] of Object.entries(changes) as [keyof Changes, { id: string }[]][]) {
        const merged = new Map((previous[name] as { id: string }[]).map(record => [record.id, record]));
        for (const record of records) merged.set(record.id, record);
        (next as Record<string, unknown>)[name] = [...merged.values()];
      }
      if (changes.audit) next.audit = [...next.audit].sort((a, b) => b.at.localeCompare(a.at));
      if (meta?.settings) next.settings = meta.settings;
      if (meta?.role) next.role = meta.role;
      return next;
    });
  }, []);

  /** For background writes: a failed save is reported instead of thrown. */
  const commitQuietly = useCallback(async (changes: Changes, meta?: { settings?: Settings; role?: RoleCode }) => {
    try { await commit(changes, meta); return true; }
    catch { toast.danger('저장하지 못했어요. 다시 시도해 주세요.'); return false; }
  }, [commit]);

  const guarded = useCallback(async (work: () => Promise<Result>): Promise<Result> => {
    if (saving) return { ok: false, error: '앞선 작업을 저장하고 있어요.' };
    saving = true;
    try { return await work(); }
    catch (caught) { return { ok: false, error: caught instanceof Error ? caught.message : '저장하지 못했어요. 다시 시도해 주세요.' }; }
    finally { saving = false; }
  }, []);

  const value = useMemo<WorkspaceValue | null>(() => {
    if (!data) return null;
    const now = () => new Date().toISOString();
    const programOf = (record: ScholarshipCase): Program => data.programs.find(program => program.id === record.programId) ?? data.programs[0];
    const caseContext = (record: ScholarshipCase): ActionContext => ({
      program: programOf(record),
      approvedTotal: data.cases.filter(item => item.programId === record.programId && item.id !== record.id && item.award).reduce((sum, item) => sum + (item.award?.decidedAmount ?? 0), 0),
    });

    const setView = (next: ViewId, preset?: ScholarshipPreset) => {
      setViewState(next); setOpenWorkId(null); setScholarshipPreset(preset ?? null);
      window.history.replaceState(null, '', `#/${next}`);
    };

    const approvePlan = (plan: ActionPlan) => guarded(async () => {
      if (!roleInfo(role).canUseAssistant) return { ok: false, error: '이 역할에서는 업무를 등록할 수 없어요.' };
      const at = now();
      const result = applyPlan(plan, at);
      const approved: ActionPlan = { ...plan, status: 'approved', decidedAt: at, decidedBy: role };
      await commit({
        plans: [approved], works: [result.work], folders: result.folders, tasks: result.tasks, events: result.events,
        audit: [audit({ action: 'plan.approve', targetType: 'plan', targetId: plan.id, summary: `계획 승인: 폴더 ${result.folders.length} · 카드 ${result.tasks.length} · 일정 ${result.events.length}`, result: 'ok' }, at)],
      });
      setPlanDraft(null);
      toast.success(`'${plan.title}' 업무를 만들었어요.`);
      return { ok: true };
    });

    const proposePlan = (input: string): ActionPlan | null => {
      const text = input.trim();
      if (!text) return null;
      if (!roleInfo(role).canUseAssistant) { toast.danger('이 역할에서는 업무를 등록할 수 없어요.'); return null; }
      const plan = draftPlan(text, today);
      setCommandOpen(false);
      void commitQuietly({ plans: [plan], audit: [audit({ action: 'plan.draft', targetType: 'plan', targetId: plan.id, summary: plan.blocked.length ? `계획 초안 · 거절 ${plan.blocked.length}건` : '계획 초안', result: plan.blocked.length ? 'blocked' : 'ok' }, plan.createdAt)] });
      if (data.settings.planMode === 'auto' && !plan.blocked.length && !plan.unresolved.length) void approvePlan(plan);
      else setPlanDraft(plan);
      return plan;
    };

    const sendChat = (input: string) => {
      const text = input.trim().slice(0, 500);
      if (!text) return;
      const at = Date.now();
      const reply = answer(text, data, role, today);
      const plan = reply.intent === 'plan' ? proposePlan(text) : null;
      setChat(previous => [...previous,
        { id: `chat-${at}-u`, from: 'user', text },
        { id: `chat-${at}-a`, from: 'assistant', text: reply.text, answer: reply, planId: plan?.id },
      ]);
    };

    const discardPlan = async (plan: ActionPlan) => {
      const at = now();
      await commitQuietly({ plans: [{ ...plan, status: 'discarded', decidedAt: at, decidedBy: role }], audit: [audit({ action: 'plan.discard', targetType: 'plan', targetId: plan.id, summary: '계획 버림', result: 'ok' }, at)] });
      setPlanDraft(null);
    };

    const addTask = (title: string, dueDate: string | null, workId: string | null) => guarded(async () => {
      const name = title.trim();
      if (!name) return { ok: false, error: '카드 이름을 입력해 주세요.' };
      const at = now();
      const task: TaskCard = { id: `task-${Date.parse(at)}-${Math.random().toString(36).slice(2, 6)}`, workId, caseId: null, title: name.slice(0, 80), status: 'todo', dueDate, ownerRole: role, source: 'manual', createdAt: at, doneAt: null };
      await commit({ tasks: [task], audit: [audit({ action: 'task.create', targetType: 'task', targetId: task.id, summary: '카드 추가', result: 'ok' }, at)] });
      return { ok: true };
    });

    const setTaskStatus = async (id: string, status: TaskStatus) => {
      const task = data.tasks.find(item => item.id === id);
      if (!task || task.status === status) return;
      const at = now();
      await commitQuietly({ tasks: [{ ...task, status, doneAt: status === 'done' ? at : null }], audit: [audit({ action: 'task.status', targetType: 'task', targetId: id, summary: `카드 상태: ${task.status} → ${status}`, result: 'ok' }, at)] });
    };

    const addEvent = (title: string, date: string, time: string | null, workId: string | null) => guarded(async () => {
      const name = title.trim();
      if (!name || !date) return { ok: false, error: '일정 이름과 날짜를 입력해 주세요.' };
      const at = now();
      const event: CalendarEvent = { id: `event-${Date.parse(at)}-${Math.random().toString(36).slice(2, 6)}`, workId, title: name.slice(0, 80), date, time, kind: 'milestone', createdAt: at };
      await commit({ events: [event], audit: [audit({ action: 'event.create', targetType: 'event', targetId: event.id, summary: '일정 추가', result: 'ok' }, at)] });
      return { ok: true };
    });

    const uploadFiles = async (files: File[], target: UploadTarget) => {
      let documents = data.documents;
      const added: DocRecord[] = [];
      const changed: DocRecord[] = [];
      const errors: string[] = [];
      const scholarship = data.works.find(work => work.id === target.workId)?.kind === 'scholarship';
      for (const file of files) {
        try {
          const { record, superseded } = await readUpload(file, { ...target, caseId: null, scholarship }, role, documents);
          added.push(record); changed.push(...superseded);
          documents = [...documents.filter(document => !superseded.some(old => old.id === document.id)), ...superseded, record];
        } catch (caught) { errors.push(caught instanceof Error ? caught.message : `읽지 못했어요: ${file.name}`); }
      }
      if (added.length) {
        const at = now();
        if (!await commitQuietly({ documents: [...changed, ...added], audit: added.map((record, index) => audit({ action: 'document.upload', targetType: 'document', targetId: record.id, summary: `문서 등록 v${record.version}`, result: 'ok' }, at, index)) })) return;
        toast.success(`문서 ${added.length}건을 등록했어요.`);
      }
      errors.forEach(message => toast.danger(message));
    };

    const runCaseAction = (caseId: string, action: CaseAction) => guarded(async () => {
      const record = data.cases.find(item => item.id === caseId);
      if (!record) return { ok: false, error: '신청 건을 찾지 못했어요.' };
      const at = now();
      const result = applyAction(record, { ...action, at }, role, caseContext(record));
      const label = ACTIONS.find(item => item.type === action.type)?.label ?? action.type;
      if (!result.ok) {
        await commit({ audit: [audit({ action: `case.${action.type}`, targetType: 'case', targetId: caseId, summary: `${label} 차단`, result: 'blocked' }, at)] });
        return result;
      }
      if (result.record === record) return { ok: true };
      const follow = followUps(result.record, action.type, programOf(record).workId, today, at);
      const closed = data.tasks.filter(task => follow.closeIds.includes(task.id) && task.status !== 'done').map(task => ({ ...task, status: 'done' as const, doneAt: at }));
      const changed = record.state !== result.record.state ? `${STATE_LABELS[record.state]} → ${STATE_LABELS[result.record.state]}` : STATE_LABELS[record.state];
      await commit({
        cases: [result.record], tasks: [...closed, ...follow.open],
        audit: [audit({ action: `case.${action.type}`, targetType: 'case', targetId: caseId, summary: `${label}: ${changed}`, result: 'ok' }, at)],
      });
      return { ok: true };
    });

    const attachCaseFile = (caseId: string, docType: DocType, file: File) => guarded(async () => {
      const record = data.cases.find(item => item.id === caseId);
      if (!record) return { ok: false, error: '신청 건을 찾지 못했어요.' };
      const program = programOf(record);
      const folder = data.folders.find(item => item.workId === program.workId && item.id.endsWith(docType));
      const upload = await readUpload(file, { folderId: folder?.id ?? null, workId: program.workId, caseId, scholarship: true }, role, data.documents);
      const at = now();
      // The uploader's chosen type is used for linking; the automatic classification stays visible for review.
      const document: DocRecord = { ...upload.record, kind: docType, classification: upload.record.kind === docType ? upload.record.classification : { confidence: upload.record.classification.confidence, reason: `직접 지정. 자동 분류: ${upload.record.classification.reason}` } };
      const result = applyAction(record, { type: 'attach_document', docType, documentId: document.id, documentVersion: document.version, at }, role, caseContext(record));
      if (!result.ok) return result;
      Object.assign(result.record.fields, extractDocument(`${DOC_TYPE_LABELS[docType]}.txt`, document.text).fields);
      await commit({
        documents: [...upload.superseded, document], cases: [result.record],
        audit: [audit({ action: 'case.attach_document', targetType: 'case', targetId: caseId, summary: `증빙 연결 v${document.version}`, result: 'ok' }, at)],
      });
      return { ok: true };
    });

    const addNomination = (input: { alias: string; studentNo: string; department: string; amount: number; channel: PayoutChannel }) => guarded(async () => {
      if (role !== 'SCHOLARSHIP_OFFICER') return { ok: false, error: '장학 담당자 역할에서 등록해 주세요.' };
      if (!input.alias.trim() || !/^DEMO-[A-Z0-9-]{4,16}$/.test(input.studentNo.trim())) return { ok: false, error: '합성 이름과 DEMO-로 시작하는 가상 학번을 입력해 주세요.' };
      if (!input.department.trim()) return { ok: false, error: '추천 부서를 입력해 주세요.' };
      if (!Number.isSafeInteger(input.amount) || input.amount <= 0) return { ok: false, error: '금액을 확인해 주세요.' };
      const program = data.programs[0];
      if (data.cases.some(item => item.programId === program.id && item.studentNo === input.studentNo.trim())) return { ok: false, error: '같은 학번의 추천 건이 이미 있어요.' };
      const number = data.cases.reduce((max, item) => Math.max(max, Number(item.id.split('-').pop()) || 0), 0) + 1;
      const at = now();
      const id = `APP-2026-${String(number).padStart(3, '0')}`;
      const record: ScholarshipCase = {
        id, programId: program.id, studentId: `S-${String(number).padStart(3, '0')}`, studentAlias: input.alias.trim().slice(0, 30), studentNo: input.studentNo.trim(),
        department: input.department.trim().slice(0, 30), state: 'SUBMITTED', amount: input.amount, payoutChannel: input.channel, departmentApproved: true,
        snapshot: { enrollment: null, tuitionRequired: null, priorTuitionAid: null, duplicateSuspect: false, capturedAt: at, source: 'MOCK' },
        evidence: {}, fields: {}, evaluation: null, issues: [], correctionNote: null, award: null, holds: [], statement: null,
        history: [{ id: `${id}-h1`, at, role, action: 'create', label: '추천 건 등록', from: 'SUBMITTED', to: 'SUBMITTED', reason: `추천 부서 ${input.department.trim().slice(0, 30)}`, ruleVersion: RULE_VERSION }],
        rowVersion: 1,
      };
      await commit({ cases: [record], audit: [audit({ action: 'case.create', targetType: 'case', targetId: id, summary: '추천 건 등록', result: 'ok' }, at)] });
      setOpenCaseId(id);
      return { ok: true };
    });

    const importNominations = (csv: string, fileName: string) => guarded(async () => {
      if (role !== 'SCHOLARSHIP_OFFICER') return { ok: false, error: '이 역할에서는 명단을 반입할 수 없어요.' };
      const program = data.programs[0];
      // Checked again at commit time: the preview on screen is never trusted as-is.
      const preview = previewNominations(csv, data.cases, program);
      if (preview.error) return { ok: false, error: preview.error };
      if (!preview.counts.new) return { ok: false, error: '새로 반입할 행이 없어요.' };
      const at = now();
      const folderId = data.folders.find(item => item.workId === program.workId && item.id.endsWith('NOMINATION_LIST'))?.id ?? null;
      const name = fileName.trim() || '추천 명단 반입.csv';
      const same = data.documents.filter(item => item.name === name && item.folderId === folderId && item.caseId === null);
      const document: DocRecord = {
        id: `doc-import-${Date.parse(at)}`, name, extension: 'csv', bytes: new TextEncoder().encode(csv).length, blob: null, text: csv.slice(0, 20_000),
        folderId, workId: program.workId, caseId: null, kind: 'NOMINATION_LIST', classification: { confidence: 1, reason: '명단 반입으로 등록' },
        version: same.reduce((max, item) => Math.max(max, item.version), 0) + 1, isLatest: true, sha256: `import-${Date.parse(at)}`, uploadedBy: role, createdAt: at, synthetic: true,
      };
      const lastNumber = data.cases.reduce((max, item) => Math.max(max, Number(item.id.split('-').pop()) || 0), 0);
      const created = buildImportedCases(preview, program, lastNumber, document, at).map(record => ({ ...record, history: record.history.map(entry => ({ ...entry, role })) }));
      await commit({
        documents: [...same.filter(item => item.isLatest).map(item => ({ ...item, isLatest: false })), document], cases: created,
        audit: [audit({ action: 'case.import', targetType: 'case', targetId: program.id, summary: `명단 반입: 신규 ${preview.counts.new} · 중복 ${preview.counts.duplicate} · 오류 ${preview.counts.error}`, result: 'ok' }, at)],
      });
      toast.success(`${created.length}건을 반입했어요.`);
      return { ok: true };
    });

    /** Marks every ready case of the program as handed over and returns them for the mock file. Held cases stay out. */
    const exportStatement = async (programId: string): Promise<{ ok: true; cases: ScholarshipCase[] } | { ok: false; error: string }> => {
      const at = now();
      const ready = data.cases.filter(item => item.programId === programId && item.state === 'STATEMENT_READY');
      if (!ready.length) return { ok: false, error: '명세에 넣을 건이 없어요.' };
      const exported: ScholarshipCase[] = [];
      for (const record of ready) {
        const result = applyAction(record, { type: 'export_statement', at }, role, caseContext(record));
        if (!result.ok) {
          await commit({ audit: [audit({ action: 'statement.export_mock', targetType: 'case', targetId: programId, summary: '모의 지급명세 내보내기 차단', result: 'blocked' }, at)] });
          return result;
        }
        exported.push(result.record);
      }
      const total = exported.reduce((sum, record) => sum + (record.statement?.amount ?? 0), 0);
      if (!await commitQuietly({ cases: exported, audit: [audit({ action: 'statement.export_mock', targetType: 'case', targetId: programId, summary: `모의 지급명세 내보내기 ${exported.length}건 · ${total.toLocaleString('ko-KR')}원`, result: 'ok' }, at)] })) return { ok: false, error: '저장하지 못했어요.' };
      return { ok: true, cases: exported };
    };

    const setRole = (next: RoleCode) => {
      const at = now();
      void commitQuietly({ audit: [{ id: `audit-${Date.parse(at)}-role`, at, role: next, action: 'role.preview', targetType: 'setting', targetId: 'role', summary: `역할 미리보기: ${roleInfo(next).label}`, result: 'ok' }] }, { role: next });
      setOpenCaseId(null); setOpenWorkId(null); setPlanDraft(null); setChat([]);
      const allowed = roleInfo(next).views;
      const target = allowed.includes(view) ? view : allowed[0];
      setViewState(target);
      window.history.replaceState(null, '', `#/${target}`);
    };

    const updateSettings = async (settings: Settings) => {
      const at = now();
      await commitQuietly({ audit: [audit({ action: 'settings.update', targetType: 'setting', targetId: 'settings', summary: `설정 변경: 계획 ${settings.planMode} · 브리핑 ${settings.briefing}`, result: 'ok' }, at)] }, { settings });
    };

    const reset = async () => { await resetWorkspace(); window.location.reload(); };

    return {
      data, today, role, view, scholarshipPreset, openWorkId, openCaseId, planDraft, commandOpen, chat, sendChat, clearChat: () => setChat([]),
      setView, setRole, openWork: setOpenWorkId, openCase: setOpenCaseId, setCommandOpen, setPlanDraft,
      proposePlan, approvePlan, discardPlan, addTask, setTaskStatus, addEvent, uploadFiles, runCaseAction, attachCaseFile,
      addNomination, importNominations, exportStatement, updateSettings, reset, caseContext,
    };
  }, [data, today, role, view, scholarshipPreset, openWorkId, openCaseId, planDraft, commandOpen, chat, audit, commit, commitQuietly, guarded]);

  if (!value) return <>{fallback({ error })}</>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
