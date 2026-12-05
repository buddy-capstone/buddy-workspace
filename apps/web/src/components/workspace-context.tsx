"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from '@heroui/react';
import { answer, type Answer, type AnswerBlock, type CardSpec } from '@/lib/core/assistant.ts';
import { alive, applyOps, workspaceIndex, type Op, type Tags } from '@/lib/core/ops.ts';
import { suggestFolder } from '@/lib/core/filing.ts';
import { applyPlan, blankPlan, draftPlan, fileIntoFolders, planFromSpec, revisePlan, type ActionPlan } from '@/lib/core/planner.ts';
import { MEMBERS, roleInfo, type Department, type Member, type Seat, type ViewId } from '@/lib/core/roles.ts';
import { whoDoes, type AuditEvent, type CalendarEvent, type EventKind, type Folder, type RoleCode, type Settings, type TaskCard, type TaskStatus, type Work, type WorkTool } from '@/lib/core/types.ts';
import { INBOX_FOLDER_ID, readUpload, type DocKind, type DocRecord } from '@/lib/documents.ts';
import { DEMO_DATE } from '@/lib/core/seed.ts';
import { loadWorkspace, saveChanges, type Changes, type WorkspaceData } from '@/lib/store.ts';

type Result = { ok: true } | { ok: false; error: string };
type UploadTarget = { folderId: string | null; workId: string | null };
type Meta = { settings?: Settings };
type Recheck = { rows: { student_no: string; card_title: string }[]; resolved: string[] };
/** What the server read from a notice: the reading, a card design and the tool that fits. */
type Intake = { kind: 'fund' | 'general'; doc_no: string | null; source: 'ai' | 'rules'; model: string | null; title: string; deadline: string | null;
  conditions: { label: string; value: string; quote: string }[]; ignored: string[]; notes: string[]; card: CardSpec; tool: WorkTool | null; text: string };
/** A pasted text long and formal enough to be a notice rather than a question. */
const looksLikeNotice = (text: string) => text.length >= 120 && text.split('\n').filter(line => line.trim()).length >= 3 && /제\s*목|수\s*신|기한|까지|바랍니다|통보|요청/.test(text);
export const GENERAL_THREAD = 'general';
const NO_CHAT: ChatMessage[] = [];
export interface ChatMessage { id: string; from: 'user' | 'assistant'; text: string; at: string; answer?: Answer; planId?: string; files?: string[];
  /** Which server functions stood behind this answer and what they returned (counts only). Sent back as history, never shown. */
  trace?: string }
/** Where the documents screen should open: a folder, or the folder of a file with that file selected. */
export interface DocTarget { folderId?: string | null; documentId?: string }
export type WorkPatch = Partial<Pick<Work, 'title' | 'kind' | 'dueDate' | 'description' | 'requester' | 'requirements' | 'memberIds' | 'customFields' | 'fields' | 'closedAt'>>;

interface WorkspaceValue {
  data: WorkspaceData;
  today: string;
  role: RoleCode;
  /** The portal account in use and the seat it maps onto. */
  seat: Seat;
  signOut: () => void;
  me: Member;
  department: Department;
  /** Screens this seat sees in this department. */
  views: ViewId[];
  view: ViewId;
  openWorkId: string | null;
  /** The work card open in the dialog: a hand-typed one or a saved draft. */
  planDraft: ActionPlan | null;
  commandOpen: boolean;
  chat: ChatMessage[];
  /** The conversation in view: the general one or a work's own. */
  thread: string;
  /** Threads that have messages, by id. */
  threads: string[];
  openThread: (id: string) => void;
  /** Reads a notice the link carries and puts its project draft in the chat. */
  takeNotice: (docNo: string) => Promise<void>;
  /** Which notice the allocation tool is working on. */
  toolRef: string | null;
  openTool: (ref: string | null) => void;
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
  /** Puts back what one batch of the assistant's changes did. False when that batch is no longer remembered. */
  undoOps: (undoId: string) => Promise<boolean>;
  canUndo: (undoId: string) => boolean;
  setView: (view: ViewId) => void;
  openWork: (id: string | null) => void;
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
  addEvent: (title: string, date: string, time: string | null, workId: string | null, options?: { endDate?: string | null; kind?: EventKind }) => Promise<Result>;
  setDocumentKind: (id: string, kind: DocKind) => Promise<Result>;
  uploadFiles: (files: File[], target: UploadTarget) => Promise<void>;
  createFolder: (name: string, parentId: string | null) => Promise<Result>;
  renameFolder: (id: string, name: string) => Promise<Result>;
  renameDocument: (id: string, name: string) => Promise<Result>;
  moveDocuments: (moves: { documentId: string; folderId: string | null }[], byAi?: boolean) => Promise<Result>;
  logDownload: (targetId: string, summary: string) => void;
  updateSettings: (settings: Settings) => Promise<void>;
  reset: () => Promise<void>;
}

const Context = createContext<WorkspaceValue | null>(null);

export function useWorkspace(): WorkspaceValue {
  const value = useContext(Context);
  if (!value) throw new Error('WorkspaceProvider is missing');
  return value;
}

/** One write at a time: a second action waits for the user to retry instead of racing. */
let saving = false;

const VIEW_IDS: ViewId[] = ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester', 'allocation', 'audit', 'settings'];
const NEW_WORK = /새\s*업무|새로운|준비|시작|접수|들어왔|받았|생겼|등록해|만들어/;

function merge(previous: WorkspaceData, changes: Changes, meta?: Meta): WorkspaceData {
  const next = { ...previous };
  for (const [name, records] of Object.entries(changes) as [keyof Changes, { id: string }[]][]) {
    const merged = new Map((previous[name] as { id: string }[]).map(record => [record.id, record]));
    for (const record of records) merged.set(record.id, record);
    (next as Record<string, unknown>)[name] = alive([...merged.values()] as { id: string; deletedAt?: string | null }[]);
  }
  if (changes.audit) next.audit = [...next.audit].sort((a, b) => b.at.localeCompare(a.at));
  if (meta?.settings) next.settings = meta.settings;
  return next;
}

const inviteCodeOf = (hash: string) => hash.match(/^#\/invite\/([a-z0-9]{4,24})$/i)?.[1] ?? null;

export function WorkspaceProvider({ seat, signOut, children, fallback }: { seat: Seat; signOut: () => void; children: ReactNode; fallback: (state: { error: string | null }) => ReactNode }) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setViewState] = useState<ViewId>('home');
  const [openWorkId, setOpenWorkId] = useState<string | null>(null);
  const [manualDraft, setManualDraft] = useState<ActionPlan | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  // Conversations stay for this browser tab (sessionStorage), one set for each portal account.
  const chatKey = `buddy:chats:${seat.account.id}`;
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>(() => {
    try { return JSON.parse(window.sessionStorage.getItem(chatKey) ?? '{}') as Record<string, ChatMessage[]>; } catch { return {}; }
  });
  useEffect(() => { try { window.sessionStorage.setItem(chatKey, JSON.stringify(chats)); } catch { /* storage full or off: the chat stays in memory */ } }, [chatKey, chats]);
  // The demo was put back (here, in the portal tab or on the command line): conversations about the old data go too.
  // Checked on load and whenever this tab is looked at again, so a reset pressed in the portal tab empties this one.
  useEffect(() => {
    const check = () => {
      fetch('/api/backend/buddy/demo/state', { cache: 'no-store' }).then(response => (response.ok ? response.json() as Promise<{ reset_at: string }> : null)).then(state => {
        if (!state) return;
        const seen = window.sessionStorage.getItem('buddy:reset');
        window.sessionStorage.setItem('buddy:reset', state.reset_at);
        if (seen === null || seen === state.reset_at) return;
        window.sessionStorage.removeItem(chatKey);
        window.location.hash = '#/assistant';
        window.location.reload();
      }).catch(() => undefined);
    };
    const onShow = () => { if (document.visibilityState === 'visible') check(); };
    check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onShow);
    return () => { window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', onShow); };
  }, [chatKey]);
  const [thread, setThread] = useState(GENERAL_THREAD);
  const [toolRef, setToolRef] = useState<string | null>(null);
  // What each batch of the assistant's changes replaced, kept while the page is open so it can be put back.
  const [undos, setUndos] = useState<Record<string, Changes>>({});
  const chat = chats[thread] ?? NO_CHAT;
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [docTarget, setDocTarget] = useState<DocTarget | null>(null);
  const [today, setToday] = useState('');

  useEffect(() => {
    let live = true;
    loadWorkspace(seat.department.id === 'student-support')
      .then(loaded => {
        if (!live) return;
        const code = inviteCodeOf(window.location.hash);
        const fromHash = window.location.hash.replace('#/', '') as ViewId;
        const allowed = seat.views;
        setToday(DEMO_DATE);
        setViewState(VIEW_IDS.includes(fromHash) && allowed.includes(fromHash) ? fromHash : allowed[0]);
        if (code) setInviteCode(code);
        setData(loaded);
      })
      .catch(() => { if (live) setError('업무 공간을 불러오지 못했어요. API 서버가 켜져 있는지 확인한 뒤 다시 불러와 주세요.'); });
    return () => { live = false; };
  }, [seat]);

  useEffect(() => {
    const onHash = () => {
      const code = inviteCodeOf(window.location.hash);
      if (code) { setInviteCode(code); return; }
      const next = window.location.hash.replace('#/', '') as ViewId;
      if (VIEW_IDS.includes(next) && seat.views.includes(next)) { setViewState(next); setOpenWorkId(null); }
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setCommandOpen(true); }
      if ((event.ctrlKey || event.metaKey) && event.key === ',') { event.preventDefault(); setViewState('settings'); setOpenWorkId(null); window.history.replaceState(null, '', '#/settings'); }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('keydown', onKey); };
  }, [seat]);

  const role = seat.role;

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

  // Feature 4: a changed national-aid amount that pushes a student past tuition becomes a card; it closes when
  // the portal no longer shows an excess. The title carries the amount and the student number only.
  const loaded = data !== null;
  const tracksRecheck = seat.canSend && seat.views.includes('recheck') && (data ? whoDoes(data.settings, 'recheck') === 'ai' : false);
  const tasksRef = useRef<TaskCard[]>([]);
  useEffect(() => { tasksRef.current = data?.tasks ?? []; }, [data]);
  useEffect(() => {
    if (!loaded || !tracksRecheck) return;
    let live = true;
    const sync = (found: Recheck | null) => {
      if (!live || !found) return;
      const at = new Date().toISOString();
      const byId = new Map(tasksRef.current.map(task => [task.id, task]));
      const tasks: TaskCard[] = [];
      for (const row of found.rows) {
        const existing = byId.get(`task-recheck-${row.student_no}`);
        if (!existing) tasks.push({ id: `task-recheck-${row.student_no}`, workId: null, title: row.card_title, status: 'todo', dueDate: DEMO_DATE, ownerRole: role, source: 'system', createdAt: at, doneAt: null });
        else if (existing.status !== 'done' && existing.title !== row.card_title) tasks.push({ ...existing, title: row.card_title });
      }
      for (const number of found.resolved) {
        const existing = byId.get(`task-recheck-${number}`);
        if (existing && existing.status !== 'done') tasks.push({ ...existing, status: 'done', doneAt: at });
      }
      if (tasks.length) void commitQuietly({ tasks, audit: [audit({ action: 'task.recheck', targetType: 'task', targetId: tasks[0].id, summary: `금액 변경 재처리 카드 ${tasks.length}건 갱신`, result: 'ok' }, at)] });
    };
    const read = () => fetch('/api/backend/buddy/recheck', { cache: 'no-store' }).then(response => (response.ok ? response.json() : null)).then(sync).catch(() => undefined);
    void read();
    const timer = window.setInterval(() => { if (!document.hidden) void read(); }, 20_000);
    window.addEventListener('focus', read);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener('focus', read); };
  }, [loaded, tracksRecheck, role, audit, commitQuietly]);

  const value = useMemo<WorkspaceValue | null>(() => {
    if (!data) return null;
    const now = () => new Date().toISOString();
    const me = seat.member;
    const department: Department = seat.department;
    const views = seat.views;
    const canWork = roleInfo(role).canUseAssistant;
    const planDraft = manualDraft ?? data.plans.find(plan => plan.id === planId) ?? null;

    const setView = (next: ViewId) => {
      if (!views.includes(next)) return;
      setViewState(next); setOpenWorkId(null);
      window.history.replaceState(null, '', `#/${next}`);
    };

    /** Reads files into the inbox. They move into a work's folders when its card is confirmed. */
    const toInbox = async (files: File[]): Promise<DocRecord[]> => {
      let documents = data.documents;
      const added: DocRecord[] = [];
      const changed: DocRecord[] = [];
      for (const file of files) {
        try {
          const { record, superseded } = await readUpload(file, { folderId: INBOX_FOLDER_ID, workId: null }, role, documents);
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

    const setChat = (update: (previous: ChatMessage[]) => ChatMessage[]) => setChats(all => ({ ...all, [thread]: update(all[thread] ?? []) }));

    // A notice in, a project draft out. The server reads the notice; the card is drawn here in the usual way.
    const readNotice = async (body: { text?: string; doc_no?: string; name?: string }, files: { documentId: string; name: string; text: string }[] = []) => {
      const found = await fetch('/api/backend/buddy/intake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(response => (response.ok ? response.json() as Promise<Intake> : null)).catch(() => null);
      if (!found) return null;
      const at = now();
      const base = planFromSpec(found.card, found.title, today, at, data.settings.workFields, role);
      const plan: ActionPlan = {
        ...base, requirements: found.card.checklist, checklist: [], fields: base.fields.includes('requirements') ? base.fields : [...base.fields, 'requirements'], tool: found.tool, brief: { docNo: found.doc_no, source: found.source, conditions: found.conditions, ignored: found.ignored },
        files: fileIntoFolders(files, base.folders),
      };
      if (files.length && !plan.fields.includes('documents')) plan.fields = [...plan.fields, 'documents'];
      await commitQuietly({ plans: [plan], audit: [audit({ action: 'plan.draft', targetType: 'plan', targetId: plan.id, summary: '프로젝트 초안 · 받은 공문', result: 'ok' }, at)] });
      if (data.settings.planMode === 'auto' && !plan.unresolved.length) void approvePlan(plan);
      const reply: Answer = { intent: 'plan', text: found.text, items: [], lines: found.notes, suggestions: [], source: found.source === 'ai' ? 'openai' : 'local',
        blocks: [{ type: 'brief', source: found.source, model: found.model, conditions: found.conditions, ignored: found.ignored }] };
      return { reply, planId: plan.id };
    };

    // The assistant's changes to the workspace: run here, where the records are; saved; remembered for one-press undo.
    const runOps = async (ops: Op[], tags: Tags): Promise<AnswerBlock> => {
      const at = now();
      const result = applyOps(data, ops, tags, { at, role, ownerId: me.id });
      if (!result.lines.length) return { type: 'done', lines: [], failed: result.failed.length ? result.failed : ['바꾼 것이 없어요'], undoId: null };
      const saved = await commitQuietly({ ...(result.changes as Changes), audit: result.lines.slice(0, 30).map((line, index) => audit({ action: 'ai.change', targetType: 'work', targetId: 'workspace', summary: `AI: ${line}`.slice(0, 120), result: 'ok' }, at, index)) });
      if (!saved) return { type: 'done', lines: [], failed: ['저장하지 못했어요'], undoId: null };
      const undoId = `undo-${Date.parse(at)}`;
      setUndos(previous => ({ ...previous, [undoId]: result.undo as Changes }));
      return { type: 'done', lines: result.lines, failed: result.failed, undoId };
    };
    const undoOps = async (undoId: string) => {
      const kept = undos[undoId];
      if (!kept) return false;
      const at = now();
      if (!await commitQuietly({ ...kept, audit: [audit({ action: 'ai.undo', targetType: 'work', targetId: 'workspace', summary: 'AI가 바꾼 것 되돌림', result: 'ok' }, at)] })) return false;
      setUndos(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => id !== undoId)));
      return true;
    };

    const takeNotice = async (docNo: string) => {
      if (!canWork) return;
      const at = now();
      const read = await readNotice({ doc_no: docNo });
      if (!read) { toast.danger('공문을 읽지 못했어요.'); return; }
      setChat(previous => [...previous,
        { id: `chat-${Date.parse(at)}-u`, from: 'user', text: `공문 ${docNo}`, at },
        { id: `chat-${Date.parse(at)}-a`, from: 'assistant', text: read.reply.text, at: now(), answer: read.reply, planId: read.planId }]);
    };

    const sendChat = async (input: string, files: File[] = []) => {
      const raw = input.trim();
      const text = raw.slice(0, 500);
      if (!text && !files.length) return;
      const at = now();
      const stamp = Date.parse(at);
      const push = (reply: Answer, replyPlanId?: string, trace?: string) => setChat(previous => [...previous,
        { id: `chat-${stamp}-u`, from: 'user', text, at, files: files.map(file => file.name) },
        { id: `chat-${stamp}-a`, from: 'assistant', text: reply.text, at: now(), answer: reply, planId: replyPlanId, ...(trace ? { trace } : {}) },
      ]);
      if (!canWork) { push(answer(text || '문서', data, role, today)); return; }

      const activeId = [...chat].reverse().find(message => message.planId)?.planId;
      const active = data.plans.find(plan => plan.id === activeId && plan.status === 'draft');
      const added = files.length ? await toInbox(files) : [];
      const fileRefs = added.map(record => ({ documentId: record.id, name: record.name, text: record.text }));

      // A pasted or uploaded notice becomes a project draft with what the notice says.
      const noticeText = [raw, ...fileRefs.map(file => file.text ?? '')].find(looksLikeNotice);
      if (noticeText) {
        const read = await readNotice({ text: noticeText.slice(0, 6000), name: fileRefs[0]?.name }, fileRefs);
        if (read) { push(read.reply, read.planId); return; }
      }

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

      // BUDDY AI on the server: a language model when a key is set, otherwise rules for the scholarship questions.
      // It answers with a sentence plus things to put on the screen; when it does not take the sentence, the rules below do.
      if (text && !fileRefs.length) {
        // In a project's own conversation the model is told which project, and sees that project's tasks.
        const project = data.works.find(work => work.id === thread);
        const index = workspaceIndex(data, today, project?.id ?? null);
        const served = await fetch('/api/backend/buddy/assistant', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, digest: index.text.slice(0, 8800),
            history: chat.slice(-8).map(message => ({ role: message.from, text: `${message.text.slice(0, 1000)}${message.trace ? `\n[함수 기록]\n${message.trace.slice(0, 2800)}` : ''}` })).filter(turn => turn.text) }),
        }).then(response => (response.ok ? response.json() as Promise<{ handled: boolean; source: 'openai' | 'local'; text: string; blocks: AnswerBlock[]; suggestions: string[]; trace?: string }> : null)).catch(() => null);
        if (served?.handled) {
          const design = served.blocks.find(block => block.type === 'plan');
          const blocks: AnswerBlock[] = [];
          let noticePlan: string | undefined;
          for (const block of served.blocks) {
            if (block.type === 'plan') continue;
            if (block.type === 'ops') blocks.push(await runOps(block.ops, index.tags));
            else if (block.type === 'take_notice') {
              const read = await readNotice({ doc_no: block.doc_no });
              if (read) { blocks.push(...(read.reply.blocks ?? [])); noticePlan = read.planId; }
            } else blocks.push(block);
          }
          // What the screen actually did goes into the record too, so the model's next turn stands on it.
          const done = blocks.flatMap(block => (block.type === 'done' ? [...block.lines, ...block.failed.map(line => `실패: ${line}`)] : []));
          const trace = [served.trace ?? '', ...(done.length ? [`화면 실행 결과: ${done.join(' / ')}`] : [])].filter(Boolean).join('\n');
          if (noticePlan) { push({ intent: 'plan', text: served.text, items: [], lines: [], suggestions: served.suggestions, blocks, source: served.source }, noticePlan, trace); return; }
          if (design?.type === 'plan') {
            const plan = planFromSpec(design.spec, text, today, at, data.settings.workFields, role);
            await commitQuietly({ plans: [plan], audit: [audit({ action: 'plan.draft', targetType: 'plan', targetId: plan.id, summary: '업무 카드 초안 · AI 설계', result: 'ok' }, at)] });
            const auto = data.settings.planMode === 'auto' && !plan.unresolved.length;
            push({ intent: 'plan', text: served.text, items: [], lines: [], suggestions: auto ? [] : ['기한을 바꿔줘', '할 일 하나 추가해줘'], blocks, source: served.source }, plan.id, trace);
            if (auto) void approvePlan(plan);
            return;
          }
          push({ intent: 'list', text: served.text, items: [], lines: [], suggestions: served.suggestions, blocks, source: served.source }, undefined, trace);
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
      const task: TaskCard = { id: `task-${Date.parse(at)}-${Math.random().toString(36).slice(2, 6)}`, workId, title: name.slice(0, 80), status: 'todo', dueDate, ownerRole: role, source: 'manual', createdAt: at, doneAt: null };
      await commit({ tasks: [task], audit: [audit({ action: 'task.create', targetType: 'task', targetId: task.id, summary: '카드 추가', result: 'ok' }, at)] });
      return { ok: true };
    });

    const setTaskStatus = async (id: string, status: TaskStatus) => {
      const task = data.tasks.find(item => item.id === id);
      if (!task || task.status === status) return;
      const at = now();
      await commitQuietly({ tasks: [{ ...task, status, doneAt: status === 'done' ? at : null }], audit: [audit({ action: 'task.status', targetType: 'task', targetId: id, summary: `카드 상태: ${task.status} → ${status}`, result: 'ok' }, at)] });
    };

    const addEvent = (title: string, date: string, time: string | null, workId: string | null, options: { endDate?: string | null; kind?: EventKind } = {}) => guarded(async () => {
      const name = title.trim();
      if (!name || !date) return { ok: false, error: '일정 이름과 날짜를 입력해 주세요.' };
      const endDate = options.endDate && options.endDate !== date ? options.endDate : null;
      if (endDate && endDate < date) return { ok: false, error: '끝나는 날이 시작하는 날보다 빨라요.' };
      const at = now();
      const event: CalendarEvent = { id: `event-${Date.parse(at)}-${Math.random().toString(36).slice(2, 6)}`, workId, title: name.slice(0, 80), date, endDate, time: endDate ? null : time, kind: options.kind ?? 'milestone', createdAt: at };
      await commit({ events: [event], audit: [audit({ action: 'event.create', targetType: 'event', targetId: event.id, summary: endDate ? '기간 일정 추가' : '일정 추가', result: 'ok' }, at)] });
      return { ok: true };
    });

    /** A person corrects the kind the rules gave a file; every version follows. */
    const setDocumentKind = (id: string, kind: DocKind) => guarded(async () => {
      const document = data.documents.find(item => item.id === id);
      if (!document) return { ok: false, error: '문서를 찾지 못했어요.' };
      if (document.kind === kind) return { ok: true };
      const at = now();
      const versions = data.documents.filter(item => item.name === document.name && item.folderId === document.folderId);
      await commit({ documents: versions.map(item => ({ ...item, kind, classification: { confidence: 1, reason: '사용자가 지정' } })), audit: [audit({ action: 'document.kind', targetType: 'document', targetId: id, summary: '문서 종류 바꾸기', result: 'ok' }, at)] });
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
      // Dropping on a work's top folder: each file goes to the sub-folder that fits its name.
      const children = folder && folder.workId && folder.parentId === null ? data.folders.filter(item => item.parentId === folder.id) : [];
      for (const file of files) {
        try {
          const hit = children.length && whoDoes(data.settings, 'filing') === 'ai' ? suggestFolder(file.name, '', children) : null;
          const folderId = hit ? children[hit.index].id : target.folderId;
          const { record, superseded } = await readUpload(file, { folderId, workId }, role, documents);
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
    const versionsOf = (document: DocRecord) => data.documents.filter(item => item.name === document.name && item.folderId === document.folderId);

    const renameDocument = (id: string, name: string) => guarded(async () => {
      const document = data.documents.find(item => item.id === id);
      if (!document) return { ok: false, error: '문서를 찾지 못했어요.' };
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

    const updateSettings = async (settings: Settings) => {
      const at = now();
      await commitQuietly({ audit: [audit({ action: 'settings.update', targetType: 'setting', targetId: 'settings', summary: '설정 변경', result: 'ok' }, at)] }, { settings });
    };

    const invite = inviteCode ? data.works.find(work => work.inviteCode === inviteCode) ?? null : null;
    const openInDocuments = (target: DocTarget) => {
      if (!views.includes('documents')) return;
      setDocTarget(target); setViewState('documents'); setOpenWorkId(null);
      window.history.replaceState(null, '', '#/documents');
    };

    // The whole demo back to where a rehearsal starts: the mock portal's data, every unit's BUDDY workspace, and this tab's conversations.
    const reset = async () => {
      const done = await fetch('/api/backend/buddy/demo/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(response => response.ok).catch(() => false);
      if (!done) { toast.danger('되돌리지 못했어요. API 서버를 확인해 주세요.'); return; }
      for (const key of Object.keys(window.sessionStorage)) if (key.startsWith('buddy:')) window.sessionStorage.removeItem(key);
      window.location.hash = '#/assistant'; window.location.reload();
    };

    return {
      data, today, role, seat, signOut, me, department, views, view, openWorkId, planDraft, commandOpen, chat,
      invite, inviteMissing: Boolean(inviteCode) && !invite, docTarget, openInDocuments, clearDocTarget: () => setDocTarget(null),
      sendChat, askAssistant, clearChat: () => setChat(() => []), undoOps, canUndo: (undoId: string) => undoId in undos,
      thread, threads: Object.keys(chats).filter(id => chats[id].length > 0),
      openThread: (id: string) => { setThread(id); if (views.includes('assistant')) setView('assistant'); },
      takeNotice, toolRef, openTool: (ref: string | null) => { setToolRef(ref); setView('allocation'); },
      setView, openWork: setOpenWorkId, setCommandOpen,
      startManual: () => { if (canWork) { setPlanId(null); setManualDraft(blankPlan(now(), data.settings.workFields)); } },
      openPlan: (id: string) => { setManualDraft(null); setPlanId(id); }, closePlan: () => { setManualDraft(null); setPlanId(null); },
      editPlan, attachToPlan, approvePlan, discardPlan, updateWork, joinWork,
      dismissInvite: () => { setInviteCode(null); window.history.replaceState(null, '', `#/${view}`); },
      addTask, setTaskStatus, addEvent, setDocumentKind, uploadFiles, createFolder, renameFolder, renameDocument, moveDocuments, logDownload,
      updateSettings, reset,
    };
  }, [data, today, role, seat, signOut, view, openWorkId, manualDraft, planId, commandOpen, chat, chats, thread, toolRef, undos, inviteCode, docTarget, audit, commit, commitQuietly, commitNow, guarded]);

  if (!value) return <>{fallback({ error })}</>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
