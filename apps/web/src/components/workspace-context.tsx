"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from '@heroui/react';
import { todayISO } from '@/lib/core/dates.ts';
import { answer, type Answer } from '@/lib/core/assistant.ts';
import { suggestFolder } from '@/lib/core/filing.ts';
import { applyPlan, blankPlan, draftPlan, fileIntoFolders, revisePlan, type ActionPlan } from '@/lib/core/planner.ts';
import { departmentInfo, memberOf, MEMBERS, roleInfo, visibleViews, type Department, type Member, type ViewId } from '@/lib/core/roles.ts';
import type { AuditEvent, CalendarEvent, Folder, RoleCode, Settings, TaskCard, TaskStatus, Work } from '@/lib/core/types.ts';
import { INBOX_FOLDER_ID, readUpload, type DocRecord } from '@/lib/documents.ts';
import { extractDocument } from '@/lib/scholarship/extract.ts';
import { followUps } from '@/lib/scholarship/followups.ts';
import { buildImportedCases, previewNominations } from '@/lib/scholarship/import.ts';
import { ACTIONS, applyAction, DOC_TYPE_LABELS, STATE_LABELS, type ActionContext, type CaseAction, type DocType, type PayoutChannel, type Program, type ScholarshipCase } from '@/lib/scholarship/model.ts';
import { RULE_VERSION } from '@/lib/scholarship/rules.ts';
import { loadWorkspace, resetWorkspace, saveChanges, type Changes, type WorkspaceData } from '@/lib/store.ts';

type Result = { ok: true } | { ok: false; error: string };
type UploadTarget = { folderId: string | null; workId: string | null };
type Meta = { settings?: Settings; role?: RoleCode };
export interface ScholarshipPreset { phase?: 'all' | 'intake' | 'review' | 'approval' | 'statement' | 'done'; attention?: boolean }
export interface ChatMessage { id: string; from: 'user' | 'assistant'; text: string; at: string; answer?: Answer; planId?: string; files?: string[] }
/** Where the documents screen should open: a folder, or the folder of a file with that file selected. */
export interface DocTarget { folderId?: string | null; documentId?: string }
export type WorkPatch = Partial<Pick<Work, 'title' | 'kind' | 'dueDate' | 'description' | 'requester' | 'requirements' | 'memberIds' | 'customFields' | 'fields' | 'closedAt'>>;

interface WorkspaceValue {
  data: WorkspaceData;
  today: string;
  role: RoleCode;
  /** The synthetic account behind the previewed seat. */
  me: Member;
  department: Department;
  /** Screens this seat sees in this department. */
  views: ViewId[];
  view: ViewId;
  openWorkId: string | null;
  openCaseId: string | null;
  /** The work card open in the dialog: a hand-typed one or a saved draft. */
  planDraft: ActionPlan | null;
  commandOpen: boolean;
  chat: ChatMessage[];
  /** Work the opened invite link points at. */
  invite: Work | null;
  /** An invite link was opened but its work is not in this browser's data. */
  inviteMissing: boolean;
  docTarget: DocTarget | null;
  openInDocuments: (target: DocTarget) => void;
  clearDocTarget: () => void;
  sendChat: (text: string, files?: File[]) => Promise<void>;
  askAssistant: (text: string) => void;
  clearChat: () => void;
  setView: (view: ViewId, preset?: ScholarshipPreset) => void;
  scholarshipPreset: ScholarshipPreset | null;
  setRole: (role: RoleCode) => void;
  openWork: (id: string | null) => void;
  openCase: (id: string | null) => void;
  setCommandOpen: (open: boolean) => void;
  startManual: () => void;
  openPlan: (id: string) => void;
  closePlan: () => void;
  editPlan: (plan: ActionPlan) => void;
  attachToPlan: (plan: ActionPlan, files: File[]) => Promise<void>;
  approvePlan: (plan: ActionPlan) => Promise<Result>;
  discardPlan: (plan: ActionPlan) => Promise<void>;
  updateWork: (id: string, patch: WorkPatch, summary: string) => Promise<Result>;
  joinWork: (work: Work) => Promise<void>;
  dismissInvite: () => void;
  addTask: (title: string, dueDate: string | null, workId: string | null) => Promise<Result>;
  setTaskStatus: (id: string, status: TaskStatus) => Promise<void>;
  addEvent: (title: string, date: string, time: string | null, workId: string | null) => Promise<Result>;
  uploadFiles: (files: File[], target: UploadTarget) => Promise<void>;
  createFolder: (name: string, parentId: string | null) => Promise<Result>;
  renameFolder: (id: string, name: string) => Promise<Result>;
  renameDocument: (id: string, name: string) => Promise<Result>;
  moveDocuments: (moves: { documentId: string; folderId: string | null }[], byAi?: boolean) => Promise<Result>;
  logDownload: (targetId: string, summary: string) => void;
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
const NEW_WORK = /새\s*업무|새로운|준비|시작|접수|들어왔|받았|생겼|등록해|만들어/;

function merge(previous: WorkspaceData, changes: Changes, meta?: Meta): WorkspaceData {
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
}

const inviteCodeOf = (hash: string) => hash.match(/^#\/invite\/([a-z0-9]{4,24})$/i)?.[1] ?? null;

export function WorkspaceProvider({ children, fallback }: { children: ReactNode; fallback: (state: { error: string | null }) => ReactNode }) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setViewState] = useState<ViewId>('home');
  const [scholarshipPreset, setScholarshipPreset] = useState<ScholarshipPreset | null>(null);
  const [openWorkId, setOpenWorkId] = useState<string | null>(null);
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);
  const [manualDraft, setManualDraft] = useState<ActionPlan | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [docTarget, setDocTarget] = useState<DocTarget | null>(null);
  const [today, setToday] = useState('');

  useEffect(() => {
    let live = true;
    loadWorkspace()
      .then(loaded => {
        if (!live) return;
        const code = inviteCodeOf(window.location.hash);
        const fromHash = window.location.hash.replace('#/', '') as ViewId;
        const allowed = visibleViews(loaded.role, loaded.settings.department);
        setToday(todayISO());
        setViewState(VIEW_IDS.includes(fromHash) && allowed.includes(fromHash) ? fromHash : allowed[0]);
        if (code) setInviteCode(code);
        setData(loaded);
      })
      .catch(() => { if (live) setError('이 브라우저의 저장소를 열지 못했어요. 사이트 데이터 설정을 확인한 뒤 다시 불러와 주세요.'); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const onHash = () => {
      const code = inviteCodeOf(window.location.hash);
      if (code) { setInviteCode(code); return; }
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
  const commit = useCallback(async (changes: Changes, meta?: Meta) => {
    await saveChanges(changes, meta);
    setData(previous => (previous ? merge(previous, changes, meta) : previous));
  }, []);

  /** For background writes: a failed save is reported instead of thrown. */
  const commitQuietly = useCallback(async (changes: Changes, meta?: Meta) => {
    try { await commit(changes, meta); return true; }
    catch { toast.danger('저장하지 못했어요. 다시 시도해 주세요.'); return false; }
  }, [commit]);

  /** For typing into a draft card: the screen updates at once and the save follows. */
  const commitNow = useCallback((changes: Changes) => {
    setData(previous => (previous ? merge(previous, changes) : previous));
    saveChanges(changes).catch(() => toast.danger('저장하지 못했어요. 다시 시도해 주세요.'));
  }, []);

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
    const me = memberOf(role);
    const department = departmentInfo(data.settings.department);
    const views = visibleViews(role, department.id);
    const canWork = roleInfo(role).canUseAssistant;
    const programOf = (record: ScholarshipCase): Program => data.programs.find(program => program.id === record.programId) ?? data.programs[0];
    const caseContext = (record: ScholarshipCase): ActionContext => ({
      program: programOf(record),
      approvedTotal: data.cases.filter(item => item.programId === record.programId && item.id !== record.id && item.award).reduce((sum, item) => sum + (item.award?.decidedAmount ?? 0), 0),
    });
    const planDraft = manualDraft ?? data.plans.find(plan => plan.id === planId) ?? null;

    const setView = (next: ViewId, preset?: ScholarshipPreset) => {
      if (!views.includes(next)) return;
      setViewState(next); setOpenWorkId(null); setScholarshipPreset(preset ?? null);
      window.history.replaceState(null, '', `#/${next}`);
    };

    /** Reads files into the inbox. They move into a work's folders when its card is confirmed. */
    const toInbox = async (files: File[]): Promise<DocRecord[]> => {
      let documents = data.documents;
      const added: DocRecord[] = [];
      const changed: DocRecord[] = [];
      for (const file of files) {
        try {
          const { record, superseded } = await readUpload(file, { folderId: INBOX_FOLDER_ID, workId: null, caseId: null, scholarship: false }, role, documents);
          added.push(record); changed.push(...superseded);
          documents = [...documents.filter(document => !superseded.some(old => old.id === document.id)), ...superseded, record];
        } catch (caught) { toast.danger(caught instanceof Error ? caught.message : `읽지 못했어요: ${file.name}`); }
      }
      if (added.length) {
        const at = now();
        if (!await commitQuietly({ documents: [...changed, ...added], audit: added.map((record, index) => audit({ action: 'document.upload', targetType: 'document', targetId: record.id, summary: `문서 등록 v${record.version} · 받은 문서함`, result: 'ok' }, at, index)) })) return [];
      }
      return added;
    };

    const editPlan = (plan: ActionPlan) => {
      if (manualDraft?.id === plan.id) setManualDraft(plan);
      else commitNow({ plans: [plan] });
    };

    const attachToPlan = async (plan: ActionPlan, files: File[]) => {
      const added = await toInbox(files);
      if (!added.length) return;
      const fresh = fileIntoFolders(added.map(record => ({ documentId: record.id, name: record.name, text: record.text })), plan.folders);
      editPlan({ ...plan, files: [...plan.files, ...fresh], fields: plan.fields.includes('documents') ? plan.fields : [...plan.fields, 'documents'] });
    };

    const approvePlan = (plan: ActionPlan) => guarded(async () => {
      if (!canWork) return { ok: false, error: '이 역할에서는 업무를 등록할 수 없어요.' };
      if (!plan.title.trim()) return { ok: false, error: '업무 이름을 입력해 주세요.' };
      const at = now();
      const result = applyPlan(plan, at, me.id);
      const approved: ActionPlan = { ...plan, status: 'approved', decidedAt: at, decidedBy: role };
      const moved = result.moves.flatMap(move => {
        const document = data.documents.find(item => item.id === move.documentId);
        return document ? [{ ...document, folderId: move.folderId, workId: result.work.id }] : [];
      });
      await commit({
        plans: [approved], works: [result.work], folders: result.folders, tasks: result.tasks, events: result.events, documents: moved,
        audit: [audit({ action: plan.source === 'manual' ? 'work.create' : 'plan.approve', targetType: plan.source === 'manual' ? 'work' : 'plan', targetId: plan.source === 'manual' ? result.work.id : plan.id, summary: `업무 만들기${plan.source === 'ai' ? ' (AI 초안 확인)' : ''}: 폴더 ${result.folders.length} · 카드 ${result.tasks.length} · 일정 ${result.events.length} · 문서 ${moved.length}`, result: 'ok' }, at)],
      });
      const wasDialog = planDraft?.id === plan.id;
      setManualDraft(null); setPlanId(null);
      toast.success(`'${result.work.title}' 업무를 만들었어요.`);
      if (wasDialog && views.includes('tasks')) { setViewState('tasks'); setOpenWorkId(result.work.id); window.history.replaceState(null, '', '#/tasks'); }
      return { ok: true };
    });

    const discardPlan = async (plan: ActionPlan) => {
      if (manualDraft?.id === plan.id) { setManualDraft(null); return; }
      const at = now();
      await commitQuietly({ plans: [{ ...plan, status: 'discarded', decidedAt: at, decidedBy: role }], audit: [audit({ action: 'plan.discard', targetType: 'plan', targetId: plan.id, summary: '업무 카드 초안 버림', result: 'ok' }, at)] });
      setPlanId(null);
    };

    const sendChat = async (input: string, files: File[] = []) => {
      const text = input.trim().slice(0, 500);
      if (!text && !files.length) return;
      const at = now();
      const stamp = Date.parse(at);
      const push = (reply: Answer, replyPlanId?: string) => setChat(previous => [...previous,
        { id: `chat-${stamp}-u`, from: 'user', text, at, files: files.map(file => file.name) },
        { id: `chat-${stamp}-a`, from: 'assistant', text: reply.text, at: now(), answer: reply, planId: replyPlanId },
      ]);
      if (!canWork) { push(answer(text || '문서', data, role, today)); return; }

      const activeId = [...chat].reverse().find(message => message.planId)?.planId;
      const active = data.plans.find(plan => plan.id === activeId && plan.status === 'draft');
      const added = files.length ? await toInbox(files) : [];
      const fileRefs = added.map(record => ({ documentId: record.id, name: record.name, text: record.text }));

      // An open draft card: the sentence edits that card unless it describes another work.
      if (active && !NEW_WORK.test(text)) {
        const revised = text ? revisePlan(active, text, today, MEMBERS) : { plan: active, changes: [] as string[], understood: false };
        if (revised.understood || fileRefs.length) {
          const withFiles = fileRefs.length ? { ...revised.plan, files: [...revised.plan.files, ...fileIntoFolders(fileRefs, revised.plan.folders)], fields: revised.plan.fields.includes('documents') ? revised.plan.fields : [...revised.plan.fields, 'documents' as const] } : revised.plan;
          commitNow({ plans: [withFiles] });
          const lines = [...revised.changes, ...(fileRefs.length ? [`문서 ${fileRefs.length}건을 카드에 넣었어요.`] : [])];
          push({ intent: 'plan', text: lines.length ? '카드를 고쳤어요.' : '카드에서 그 항목을 찾지 못했어요. 카드에 적힌 이름으로 말해 주세요.', items: [], lines, suggestions: [] }, withFiles.id);
          return;
        }
      }

      const reply = answer(text || '업무 만들어줘', data, role, today);
      if (reply.intent !== 'plan' && !(fileRefs.length && reply.intent === 'help')) {
        push(fileRefs.length ? { ...reply, lines: [...reply.lines, `문서 ${fileRefs.length}건은 받은 문서함에 넣었어요.`] } : reply);
        return;
      }
      const plan = draftPlan(text || fileRefs.map(file => file.name.replace(/\.[^.]+$/, '')).join(', '), today, at, { fields: data.settings.workFields, members: MEMBERS, files: fileRefs });
      await commitQuietly({ plans: [plan], audit: [audit({ action: 'plan.draft', targetType: 'plan', targetId: plan.id, summary: plan.blocked.length ? `업무 카드 초안 · 거절 ${plan.blocked.length}건` : '업무 카드 초안', result: plan.blocked.length ? 'blocked' : 'ok' }, at)] });
      const auto = data.settings.planMode === 'auto' && !plan.blocked.length && !plan.unresolved.length;
      push({ intent: 'plan', text: auto ? '업무 카드를 만들고 바로 등록했어요.' : '업무 카드 초안이에요. 카드에서 직접 고치거나 채팅으로 말해 주세요.', items: [], lines: [], suggestions: auto ? [] : ['기한을 하루 미뤄줘', "필수 조건에 '팀장 사전 검토' 추가", '박서준 팀장과 함께'] }, plan.id);
      if (auto) void approvePlan(plan);
    };

    const askAssistant = (text: string) => {
      setCommandOpen(false);
      if (!views.includes('assistant')) return;
      setView('assistant');
      void sendChat(text);
    };

    const updateWork = (id: string, patch: WorkPatch, summary: string) => guarded(async () => {
      const work = data.works.find(item => item.id === id);
      if (!work) return { ok: false, error: '업무를 찾지 못했어요.' };
      if (patch.title !== undefined && !patch.title.trim()) return { ok: false, error: '업무 이름을 입력해 주세요.' };
      const at = now();
      const next: Work = { ...work, ...patch, memberIds: patch.memberIds ? [...new Set([work.ownerId, ...patch.memberIds])] : work.memberIds };
      await commit({ works: [next], audit: [audit({ action: 'work.update', targetType: 'work', targetId: id, summary, result: 'ok' }, at)] });
      return { ok: true };
    });

    const joinWork = async (work: Work) => {
      const at = now();
      if (!work.memberIds.includes(me.id)) {
        if (!await commitQuietly({ works: [{ ...work, memberIds: [...work.memberIds, me.id] }], audit: [audit({ action: 'work.join', targetType: 'work', targetId: work.id, summary: '초대 링크로 참여', result: 'ok' }, at)] })) return;
        toast.success(`'${work.title}' 업무에 참여했어요.`);
      }
      setInviteCode(null);
      if (views.includes('tasks')) { setViewState('tasks'); setOpenWorkId(work.id); }
      window.history.replaceState(null, '', '#/tasks');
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
      const filed: string[] = [];
      const folder = data.folders.find(item => item.id === target.folderId);
      const workId = folder?.workId ?? target.workId;
      const scholarship = data.works.find(work => work.id === workId)?.kind === 'scholarship';
      // Dropping on a work's top folder: each file goes to the sub-folder that fits its name.
      const children = folder && folder.workId && folder.parentId === null ? data.folders.filter(item => item.parentId === folder.id) : [];
      for (const file of files) {
        try {
          const hit = children.length ? suggestFolder(file.name, '', children) : null;
          const folderId = hit ? children[hit.index].id : target.folderId;
          const { record, superseded } = await readUpload(file, { folderId, workId, caseId: null, scholarship }, role, documents);
          added.push(record); changed.push(...superseded);
          if (hit) filed.push(children[hit.index].name);
          documents = [...documents.filter(document => !superseded.some(old => old.id === document.id)), ...superseded, record];
        } catch (caught) { errors.push(caught instanceof Error ? caught.message : `읽지 못했어요: ${file.name}`); }
      }
      if (added.length) {
        const at = now();
        if (!await commitQuietly({ documents: [...changed, ...added], audit: added.map((record, index) => audit({ action: 'document.upload', targetType: 'document', targetId: record.id, summary: `문서 등록 v${record.version}`, result: 'ok' }, at, index)) })) return;
        toast.success(filed.length ? `문서 ${added.length}건 등록 · ${[...new Set(filed)].map(name => `'${name}'`).join(', ')} 폴더에 넣었어요.` : `문서 ${added.length}건을 등록했어요.`);
      }
      errors.forEach(message => toast.danger(message));
    };

    const cleanName = (value: string) => value.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

    const createFolder = (name: string, parentId: string | null) => guarded(async () => {
      const label = cleanName(name);
      if (!label) return { ok: false, error: '폴더 이름을 입력해 주세요.' };
      if (data.folders.some(folder => folder.parentId === parentId && folder.name === label)) return { ok: false, error: '같은 이름의 폴더가 이미 있어요.' };
      const at = now();
      const parent = data.folders.find(folder => folder.id === parentId);
      const folder: Folder = { id: `folder-${Date.parse(at)}-${Math.random().toString(36).slice(2, 6)}`, name: label, parentId, workId: parent?.workId ?? null, createdAt: at };
      await commit({ folders: [folder], audit: [audit({ action: 'folder.create', targetType: 'document', targetId: folder.id, summary: '폴더 만들기', result: 'ok' }, at)] });
      return { ok: true };
    });

    const renameFolder = (id: string, name: string) => guarded(async () => {
      const folder = data.folders.find(item => item.id === id);
      const label = cleanName(name);
      if (!folder || id === INBOX_FOLDER_ID) return { ok: false, error: '이 폴더는 이름을 바꿀 수 없어요.' };
      if (!label) return { ok: false, error: '폴더 이름을 입력해 주세요.' };
      if (data.folders.some(item => item.id !== id && item.parentId === folder.parentId && item.name === label)) return { ok: false, error: '같은 이름의 폴더가 이미 있어요.' };
      const at = now();
      await commit({ folders: [{ ...folder, name: label }], audit: [audit({ action: 'folder.rename', targetType: 'document', targetId: id, summary: '폴더 이름 바꾸기', result: 'ok' }, at)] });
      return { ok: true };
    });

    /** Every version of one file, so a rename or move never splits its history. */
    const versionsOf = (document: DocRecord) => data.documents.filter(item => item.name === document.name && item.folderId === document.folderId && item.caseId === document.caseId);

    const renameDocument = (id: string, name: string) => guarded(async () => {
      const document = data.documents.find(item => item.id === id);
      if (!document) return { ok: false, error: '문서를 찾지 못했어요.' };
      if (document.caseId) return { ok: false, error: '신청 건에 연결된 서류는 이름을 바꿀 수 없어요.' };
      const base = cleanName(name.replace(new RegExp(`\\.${document.extension}$`, 'i'), ''));
      if (!base) return { ok: false, error: '파일 이름을 입력해 주세요.' };
      const label = document.extension ? `${base}.${document.extension}` : base;
      if (label === document.name) return { ok: true };
      if (data.documents.some(item => item.folderId === document.folderId && item.name === label)) return { ok: false, error: '같은 이름의 파일이 이미 있어요.' };
      const at = now();
      await commit({ documents: versionsOf(document).map(item => ({ ...item, name: label })), audit: [audit({ action: 'document.rename', targetType: 'document', targetId: id, summary: '파일 이름 바꾸기', result: 'ok' }, at)] });
      return { ok: true };
    });

    const moveDocuments = (moves: { documentId: string; folderId: string | null }[], byAi = false) => guarded(async () => {
      const changed: DocRecord[] = [];
      for (const move of moves) {
        const document = data.documents.find(item => item.id === move.documentId);
        if (!document || document.folderId === move.folderId) continue;
        if (document.caseId) return { ok: false, error: '신청 건에 연결된 서류는 옮길 수 없어요.' };
        if (data.documents.some(item => item.folderId === move.folderId && item.name === document.name)) return { ok: false, error: `옮길 곳에 같은 이름의 파일이 있어요: ${document.name}` };
        const workId = data.folders.find(folder => folder.id === move.folderId)?.workId ?? null;
        changed.push(...versionsOf(document).map(item => ({ ...item, folderId: move.folderId, workId })));
      }
      if (!changed.length) return { ok: true };
      const at = now();
      const count = new Set(changed.map(item => item.name)).size;
      await commit({ documents: changed, audit: [audit({ action: byAi ? 'document.autofile' : 'document.move', targetType: 'document', targetId: changed[0].id, summary: byAi ? `AI 정리 제안 확인 후 이동 ${count}건` : `문서 이동 ${count}건`, result: 'ok' }, at)] });
      toast.success(`문서 ${count}건을 옮겼어요.`);
      return { ok: true };
    });

    const logDownload = (targetId: string, summary: string) => {
      const at = now();
      void commitQuietly({ audit: [audit({ action: 'document.download', targetType: 'document', targetId, summary, result: 'ok' }, at)] });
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

    const landOn = (allowed: ViewId[]) => {
      const target = allowed.includes(view) ? view : allowed[0];
      setViewState(target);
      window.history.replaceState(null, '', `#/${target}`);
    };

    const setRole = (next: RoleCode) => {
      const at = now();
      void commitQuietly({ audit: [{ id: `audit-${Date.parse(at)}-role`, at, role: next, action: 'role.preview', targetType: 'setting', targetId: 'role', summary: `역할 미리보기: ${roleInfo(next).label}`, result: 'ok' }] }, { role: next });
      setOpenCaseId(null); setOpenWorkId(null); setManualDraft(null); setPlanId(null); setChat([]);
      landOn(visibleViews(next, department.id));
    };

    const updateSettings = async (settings: Settings) => {
      const at = now();
      const moved = settings.department !== data.settings.department;
      await commitQuietly({ audit: [audit({ action: 'settings.update', targetType: 'setting', targetId: 'settings', summary: moved ? `부서 변경: ${departmentInfo(settings.department).label}` : '설정 변경', result: 'ok' }, at)] }, { settings });
      if (moved) { setOpenCaseId(null); landOn(visibleViews(role, settings.department)); }
    };

    const invite = inviteCode ? data.works.find(work => work.inviteCode === inviteCode) ?? null : null;
    const openInDocuments = (target: DocTarget) => {
      if (!views.includes('documents')) return;
      setDocTarget(target); setViewState('documents'); setOpenWorkId(null);
      window.history.replaceState(null, '', '#/documents');
    };

    const reset = async () => { await resetWorkspace(); window.location.hash = ''; window.location.reload(); };

    return {
      data, today, role, me, department, views, view, scholarshipPreset, openWorkId, openCaseId, planDraft, commandOpen, chat,
      invite, inviteMissing: Boolean(inviteCode) && !invite, docTarget, openInDocuments, clearDocTarget: () => setDocTarget(null),
      sendChat, askAssistant, clearChat: () => setChat([]),
      setView, setRole, openWork: setOpenWorkId, openCase: setOpenCaseId, setCommandOpen,
      startManual: () => { if (canWork) { setPlanId(null); setManualDraft(blankPlan(now(), data.settings.workFields)); } },
      openPlan: (id: string) => { setManualDraft(null); setPlanId(id); }, closePlan: () => { setManualDraft(null); setPlanId(null); },
      editPlan, attachToPlan, approvePlan, discardPlan, updateWork, joinWork,
      dismissInvite: () => { setInviteCode(null); window.history.replaceState(null, '', `#/${view}`); },
      addTask, setTaskStatus, addEvent, uploadFiles, createFolder, renameFolder, renameDocument, moveDocuments, logDownload,
      runCaseAction, attachCaseFile, addNomination, importNominations, exportStatement, updateSettings, reset, caseContext,
    };
  }, [data, today, role, view, scholarshipPreset, openWorkId, openCaseId, manualDraft, planId, commandOpen, chat, inviteCode, docTarget, audit, commit, commitQuietly, commitNow, guarded]);

  if (!value) return <>{fallback({ error })}</>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
