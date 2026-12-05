"use client";

import { useState } from 'react';
import { Button, toast } from '@heroui/react';
import { Badge, Empty, Fold, Hero, Icon, ListHead, inputBase, won } from './ui';
import { api, portalLink, useLinked } from './linked';
import { DraftPanel } from './draft-panel';
import { SyncBar } from './sync-bar';
import { useWorkspace } from './workspace-context';

/*
 * A fund that arrives with a deadline and no procedure (feature 7). The notice
 * is read into conditions (by a model when one is connected, by rules
 * otherwise), the API lays out plans computed by rule code from portal data,
 * and the officer picks one or describes another in a sentence. The chosen plan
 * goes to the portal's inbox in two drafts: the new scholarship's name, then
 * the roster. Registering, saving, the committee and payment stay in the portal.
 */

type Tone = 'ok' | 'warn' | 'bad';
type Check = { key: string; tone: Tone; text: string };
type Bracket = { bracket: number; applicants: number; recipients: number; total: number; amount_min: number; amount_max: number };
type Plan = {
  id: string; label: string; criteria: string; kind_label: string; fits: boolean; suggest_amount: number | null;
  recipients: number; total: number; leftover: number; amount_min: number; amount_max: number; no_account: number; vouchers: number;
  low: { applicants: number; recipients: number }; blocked: { reason: string; count: number }[]; by_bracket: Bracket[]; checks: Check[];
};
type Row = { student_no: string; name: string; dept: string; year_level: number; bracket: number; amount: number; no_account: boolean };
type Sent = { id: number; status: 'PENDING' | 'IMPORTED' | 'RETURNED'; row_count: number; note: string };
type Stage = 'choose' | 'name' | 'code' | 'mismatch' | 'roster' | 'portal' | 'save' | 'done';
type Step = { key: string; label: string; who: string; days: number; start_by: string; finish_by: string };
type Board = {
  today: string; term: string;
  notice: { doc_no: string; title: string; sender: string; dated_on: string; lines: string[] } | null;
  notices?: { doc_no: string; title: string }[];
  reading: { source: 'ai' | 'rules'; model: string | null; conditions: { key: string; label: string; value: string; quote: string }[]; ignored: { quote: string; why: string }[]; checks: string[] };
  budget: number | null; cap: number | null; deadline: string | null;
  timeline: { days_left: number; working_days_left: number; needed: number; slack: number; start_by: string; steps: Step[] } | null;
  plans: Plan[]; recommended: { id: string; reasons: string[] } | null; chosen: { id: string; by: string; at: string } | null;
  progress: { stage: Stage; on_ledger: number; name_item: Sent | null; roster_item: Sent | null; code: { code: string; name: string; tuition_bound: boolean } | null };
  can_send: boolean; ai: { provider: string | null; model: string | null };
};
type Answer = { understood: boolean; source: string; model: string | null; text: string };

const day = (value: string) => `${Number(value.slice(5, 7))}월 ${Number(value.slice(8, 10))}일`;
const man = (value: number) => `${(value / 10000).toLocaleString('ko-KR')}만원`;
const each = (plan: Plan) => (plan.amount_min === plan.amount_max ? man(plan.amount_max) : `${(plan.amount_min / 10000).toLocaleString('ko-KR')}~${man(plan.amount_max)}`);
const bracketName = (bracket: number) => (bracket === 0 ? '기초·차상위' : `${bracket}구간`);
const TONE: Record<Tone, string> = { ok: 'bg-success', warn: 'bg-accent', bad: 'bg-danger' };
const STEPS: [string, Stage[]][] = [['공문 해석', []], ['배분안 정하기', ['choose']], ['명칭 등록', ['name', 'code', 'mismatch']], ['명단 보내기', ['roster']], ['포털 저장', ['portal', 'save']], ['지출결의', ['done']]];
const HINT: Record<Stage, string> = {
  choose: '배분안 정하기', name: '명칭 초안 보내기', code: '포털에서 명칭 등록', mismatch: '포털 코드 속성 확인', roster: '명단 보내기',
  portal: '포털 연계함에서 가져오기', save: '포털 장학생 생성에서 저장', done: '포털 등재 완료',
};

export function AllocationView() {
  const { seat, setView, toolRef, openTool, data: space, openWork, takeNotice, openThread } = useWorkspace();
  const { data, problem, reload, syncedAt } = useLinked<Board>(`/api/backend/buddy/allocation${toolRef ? `?doc_no=${encodeURIComponent(toolRef)}` : ''}`);
  const [opened, setOpened] = useState<string | null>(null);
  const [rows, setRows] = useState<{ plan: string; rows: Row[] } | null>(null);
  const [words, setWords] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [drafting, setDrafting] = useState(false);

  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">불러오는 중</p>;
  const notice = data.notice;
  if (!notice) return <div className="mx-auto max-w-[1440px]"><Hero title="긴급 배분" value="없음">받은 기금 배정 공문 없음</Hero><SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={reload} /></div>;

  const { progress, reading, timeline } = data;
  const stage = progress.stage;
  const canAct = data.can_send && seat.canSend;
  const locked = stage === 'portal' || stage === 'save' || stage === 'done';
  const shownId = opened;
  const chosen = data.plans.find(plan => plan.id === data.chosen?.id) ?? null;
  const name = reading.conditions.find(row => row.key === 'name')?.value ?? '기금';
  const current = STEPS.findIndex(([, stages]) => stages.includes(stage));
  const project = space.works.find(work => work.tool?.ref === notice.doc_no) ?? null;

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    try { await work(); await reload(); } catch (caught) { toast.danger((caught as Error).message); } finally { setBusy(null); }
  };
  const post = <T,>(path: string, body: unknown) => api<T>(`/api/backend/buddy/allocation/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const choose = (plan: Plan) => run(`choose-${plan.id}`, async () => { await post('choose', { plan: plan.id, doc_no: notice.doc_no }); toast.success(`${plan.label} 안으로 정했어요`); });
  const send = (step: 'name' | 'roster') => run(step, async () => {
    const key = keys[step] ?? crypto.randomUUID();
    setKeys(current => ({ ...current, [step]: key }));
    await post('send', { step, key, doc_no: notice.doc_no });
    setKeys(current => ({ ...current, [step]: '' }));
    toast.success(step === 'name' ? '명칭 초안을 포털 연계함에 올렸어요' : '명단을 포털 연계함에 올렸어요');
  });
  const ask = () => run('ask', async () => {
    const reply = await post<Answer>('ask', { message: words, doc_no: notice.doc_no });
    setAnswer(reply);
    if (reply.understood) { setOpened('custom'); setRows(null); setWords(''); }
  });
  const loadRows = (plan: Plan) => api<{ rows: Row[] }>(`/api/backend/buddy/allocation/rows?plan=${plan.id}&doc_no=${encodeURIComponent(notice.doc_no)}`).then(found => setRows({ plan: plan.id, rows: found.rows })).catch((caught: Error) => toast.danger(caught.message));

  const recommended = data.plans.find(plan => plan.id === data.recommended?.id) ?? null;
  const main = !canAct ? null
    : stage === 'choose' && recommended ? <Button variant="primary" size="lg" isDisabled={busy !== null} onPress={() => void choose(recommended)}>추천안으로 정하기</Button>
    : stage === 'name' ? <Button variant="primary" size="lg" isDisabled={busy !== null} onPress={() => void send('name')}><Icon name="send" size={16} />{busy === 'name' ? '보내는 중' : '명칭 초안 포털로 보내기'}</Button>
    : stage === 'roster' && chosen ? <Button variant="primary" size="lg" isDisabled={busy !== null} onPress={() => void send('roster')}><Icon name="send" size={16} />{busy === 'roster' ? '보내는 중' : `명단 ${chosen.recipients.toLocaleString('ko-KR')}명 포털로 보내기`}</Button>
    : stage === 'code' || stage === 'portal' ? <a href={portalLink('BUDDY 연계함')} target="_blank" rel="noreferrer" className="act act--lg act--soft">포털 연계함 열기<Icon name="chevron" size={14} /></a>
    : stage === 'mismatch' ? <a href={portalLink('장학금 명칭(코드) 관리')} target="_blank" rel="noreferrer" className="act act--lg act--soft">포털 코드 관리 열기<Icon name="chevron" size={14} /></a>
    : stage === 'save' ? <a href={portalLink('장학생 생성')} target="_blank" rel="noreferrer" className="act act--lg act--soft">포털 장학생 생성 열기<Icon name="chevron" size={14} /></a>
    : stage === 'done' ? <button type="button" onClick={() => setView('voucher')} className="act act--lg act--soft">지출결의 준비<Icon name="chevron" size={14} /></button>
    : null;

  return (
    <div className="mx-auto max-w-[1440px]">
      <Hero title="긴급 배분" value={data.budget ? won(data.budget) : '금액 확인'} aside={main}>
        {name}{data.deadline && timeline && <> · {day(data.deadline)}까지 <b className={`font-semibold ${timeline.slack <= 3 ? 'text-danger' : 'text-accent'}`}>D-{timeline.days_left}</b></>} · {HINT[stage]}
      </Hero>
      <SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={reload} count={`${notice.sender} ${notice.doc_no}`} />

      {(data.notices?.length ?? 0) > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="공문 고르기">
          {data.notices!.map(item => (
            <button key={item.doc_no} type="button" aria-pressed={item.doc_no === notice.doc_no} onClick={() => { setOpened(null); setRows(null); setAnswer(null); openTool(item.doc_no); }}
              className={`act act--sm max-w-[320px] ${item.doc_no === notice.doc_no ? 'act--soft' : 'act--grey'}`}><span className="truncate">{item.title}</span></button>
          ))}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
        {project ? (
          <>
            <button type="button" onClick={() => { setView('tasks'); openWork(project.id); }} className="act act--sm act--grey">프로젝트 · {project.title}</button>
            <button type="button" onClick={() => openThread(project.id)} className="act act--sm act--grey"><Icon name="chat" size={14} />AI 대화</button>
          </>
        ) : canAct && <button type="button" onClick={() => { setView('assistant'); void takeNotice(notice.doc_no); }} className="act act--sm act--soft">이 공문으로 프로젝트 만들기</button>}
      </div>

      <ol className="mb-4 flex overflow-hidden ios-card text-[13px]">
        {STEPS.map(([label], index) => (
          <li key={label} className={`flex min-w-0 flex-1 items-center gap-2 border-r border-border px-4 py-2.5 last:border-r-0 ${index === current ? 'bg-[var(--toss-blue-50)] font-semibold text-[var(--blue-strong)]' : index < current || stage === 'done' ? 'text-foreground' : 'text-muted'}`}>
            <span className="tabular">{index + 1}</span><span className={`truncate ${index === current ? '' : 'hidden sm:inline'}`}>{label}</span>
            {(index < current || (stage === 'done' && index === current)) && <Icon name="check" size={14} className="ml-auto shrink-0 text-success" />}
          </li>
        ))}
      </ol>

      {stage === 'mismatch' && progress.code && (
        <p className="mb-4 rounded-lg bg-[var(--danger-soft)] px-4 py-3 text-sm font-medium text-[var(--danger-soft-foreground)]">
          포털 코드 {progress.code.code} · 등록금 범위 {progress.code.tuition_bound ? '안' : '밖'} · 고른 안 {chosen?.kind_label}
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="overflow-hidden ios-card">
            <ListHead cols={[['배분안', 'hidden flex-1 sm:block'], ['대상 · 1인 금액', 'w-28 text-right'], ['잔액', 'hidden w-24 text-right sm:block'], ['공문 조건', 'w-20 text-center'], ['', 'hidden w-20 sm:block']]} />
            <ul>
              {data.plans.map(plan => {
                const flaws = plan.checks.filter(check => check.tone !== 'ok');
                const bad = flaws.some(check => check.tone === 'bad');
                const isChosen = data.chosen?.id === plan.id;
                const open = shownId === plan.id;
                return (
                  <li key={plan.id} className={`border-b border-[var(--line)] last:border-b-0 ${isChosen ? 'bg-[var(--toss-blue-50)]' : ''}`}>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 sm:flex-nowrap">
                      <button type="button" aria-expanded={open} onClick={() => { setOpened(open ? null : plan.id); setRows(null); }} className="group flex min-w-0 basis-full items-center gap-2 text-left outline-none sm:flex-1 sm:basis-0">
                        <Icon name="chevron" size={14} className={`text-accent transition-transform ${open ? 'rotate-90' : ''}`} />
                        <span className="truncate text-base font-semibold group-hover:text-accent group-focus-visible:underline">{plan.label}</span>
                        {isChosen ? <Badge tone="done">정함</Badge> : data.recommended?.id === plan.id && <Badge tone="wait">추천</Badge>}
                      </button>
                      <span className="tabular w-28 shrink-0 text-right">
                        <span className="block text-base font-semibold">{plan.fits ? `${plan.recipients.toLocaleString('ko-KR')}명` : '-'}</span>
                        <span className="block text-xs text-muted">{plan.fits ? each(plan) : '예산 초과'}</span>
                      </span>
                      <span className={`tabular hidden w-24 shrink-0 text-right text-sm sm:block ${plan.checks.some(check => check.key === 'spend' && check.tone !== 'ok') ? 'font-semibold text-danger' : 'text-muted'}`}>{plan.fits ? won(plan.leftover) : '-'}</span>
                      <span className="flex w-20 shrink-0 justify-center"><Badge tone={bad ? 'check' : flaws.length ? 'wait' : 'done'}>{bad ? `위반 ${flaws.filter(check => check.tone === 'bad').length}건` : flaws.length ? `확인 ${flaws.length}건` : '충족'}</Badge></span>
                      <span className="hidden w-20 shrink-0 justify-end sm:flex">
                        {canAct && !locked && !isChosen && plan.fits && <button type="button" disabled={busy !== null} onClick={() => void choose(plan)} className={`act act--sm ${data.recommended?.id === plan.id ? 'act--primary' : 'act--grey'}`}>정하기</button>}
                      </span>
                    </div>
                    {open && (
                      <div className="border-t border-border bg-[var(--band)] px-5 py-3">
                        <p className="mb-2 text-xs text-muted">{plan.criteria}</p>
                        <ul className="mb-3">
                          {plan.checks.map(check => (
                            <li key={check.key} className="flex items-center gap-2 py-0.5 text-sm"><span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${TONE[check.tone]}`} />
                              <span className={check.tone === 'bad' ? 'font-semibold text-danger' : check.tone === 'warn' ? 'font-medium text-accent' : ''}>{check.text}</span></li>
                          ))}
                          {plan.blocked.map(item => <li key={item.reason} className="flex items-center gap-2 py-0.5 text-sm text-muted"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[var(--default-hover)]" />{item.reason} · {item.count.toLocaleString('ko-KR')}명 제외</li>)}
                        </ul>
                        {plan.fits && (
                          <div className="overflow-x-auto ios-card"><table className="w-full min-w-[440px] text-sm">
                            <thead><tr className="text-left"><th className="px-4">지원구간</th><th className="px-3 text-right">신청자</th><th className="px-3 text-right">대상</th><th className="px-3 text-right">1인 금액</th><th className="px-4 text-right">소계</th></tr></thead>
                            <tbody>
                              {plan.by_bracket.map(row => (
                                <tr key={row.bracket} className="border-b border-border">
                                  <td className="px-4 py-1.5">{bracketName(row.bracket)}</td>
                                  <td className="tabular px-3 py-1.5 text-right text-muted">{row.applicants.toLocaleString('ko-KR')}명</td>
                                  <td className={`tabular px-3 py-1.5 text-right font-semibold ${row.recipients < row.applicants ? 'text-danger' : ''}`}>{row.recipients.toLocaleString('ko-KR')}명</td>
                                  <td className="tabular px-3 py-1.5 text-right">{row.recipients ? (row.amount_min === row.amount_max ? man(row.amount_max) : `${(row.amount_min / 10000).toLocaleString('ko-KR')}~${man(row.amount_max)}`) : '-'}</td>
                                  <td className="tabular px-4 py-1.5 text-right">{won(row.total)}</td>
                                </tr>
                              ))}
                              <tr className="font-semibold"><td className="px-4 py-1.5">합계</td><td /><td className="tabular px-3 py-1.5 text-right">{plan.recipients.toLocaleString('ko-KR')}명</td><td /><td className="tabular px-4 py-1.5 text-right">{won(plan.total)}</td></tr>
                            </tbody>
                          </table></div>
                        )}
                        {plan.fits && (rows?.plan === plan.id ? (
                          <div className="mt-3 max-h-[360px] overflow-auto ios-card">
                            <table className="w-full text-sm">
                              <thead className="sticky top-0"><tr className="text-left"><th className="px-4">학번</th><th className="px-3">성명</th><th className="px-3">학과</th><th className="px-3 text-right">학년</th><th className="px-3">구간</th><th className="px-4 text-right">금액</th></tr></thead>
                              <tbody>
                                {rows.rows.map(row => (
                                  <tr key={row.student_no} className="border-t border-border">
                                    <td className="tabular px-4 py-1.5">{row.student_no}</td><td className="px-3 py-1.5">{row.name}</td><td className="px-3 py-1.5 text-muted">{row.dept}</td>
                                    <td className="tabular px-3 py-1.5 text-right">{row.year_level}</td><td className="px-3 py-1.5">{bracketName(row.bracket)}{row.no_account && <span className="ml-2 text-danger">계좌 없음</span>}</td>
                                    <td className="tabular px-4 py-1.5 text-right font-semibold">{won(row.amount)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : <button type="button" onClick={() => void loadRows(plan)} className="act act--sm act--soft mt-3">대상자 {plan.recipients.toLocaleString('ko-KR')}명 명단 보기</button>)}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {canAct && !locked && (
            <section className="ios-card px-5 py-4">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">기준 바꾸기
                <Badge tone={data.ai.provider ? 'wait' : 'done'}>{data.ai.provider ? `AI · ${data.ai.model}` : '규칙'}</Badge></h2>
              <form className="mt-2 flex gap-2" onSubmit={event => { event.preventDefault(); if (words.trim()) void ask(); }}>
                <input aria-label="배분 기준" value={words} onChange={event => setWords(event.target.value)} maxLength={500}
                  placeholder="예: 2구간 이하 신입생만 50만원씩" className={`${inputBase} h-10 min-w-0 flex-1 rounded-lg border-[var(--line)] bg-surface`} />
                <button type="submit" disabled={busy !== null || !words.trim()} className="act act--soft shrink-0">{busy === 'ask' ? '계산 중' : '계산'}</button>
              </form>
              {answer && <p className={`mt-2 text-sm ${answer.understood ? 'text-foreground' : 'text-danger'}`}><span className="mr-1.5 font-semibold text-muted">{answer.source === 'local' ? '규칙' : 'AI'}</span>{answer.text}</p>}
            </section>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-4 [&_.fold]:mb-0">
          {timeline && (
            <Fold label={<span className="flex items-center gap-2">{timeline.steps[0] ? `${day(timeline.steps[0].start_by)}까지 시작` : '기한 역산'}
              <Badge tone={timeline.slack <= 3 ? 'check' : 'wait'}>{timeline.slack >= 0 ? `여유 ${timeline.slack}일` : `${-timeline.slack}일 늦음`}</Badge></span>}>
              <ul className="-mx-5 -my-4">
                {timeline.steps.map(step => (
                  <li key={step.key} className="flex items-center gap-3 border-b border-border px-5 py-2 text-[13px]">
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium text-foreground">{step.label}</span><span className="block truncate text-xs text-muted">{step.who} · {step.days}일</span></span>
                    <span className={`tabular shrink-0 font-semibold ${step.start_by < data.today ? 'text-danger' : ''}`}>{day(step.start_by)} 시작</span>
                  </li>
                ))}
                <li className="px-5 py-2 text-xs text-muted">근무일 · 필요 {timeline.needed}일 · 남은 {timeline.working_days_left}일 · 소요 일수는 가정</li>
              </ul>
            </Fold>
          )}

          {reading.ignored.map(item => (
            <section key={item.quote} className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-5 py-3">
              <h2 className="text-[15px] font-semibold text-[var(--danger-soft-foreground)]">따르지 않은 문장</h2>
              <p className="mt-1 text-[13px]">“{item.quote}”</p>
            </section>
          ))}

          <Fold label={<span className="flex items-center gap-2">공문 조건 {reading.conditions.length}건
            <Badge tone={reading.source === 'ai' ? 'wait' : 'done'}>{reading.source === 'ai' ? `AI 해석 · ${reading.model ?? ''}` : '규칙 해석'}</Badge></span>}>
            <dl className="-mx-5 -my-4">
              {reading.conditions.map(row => (
                <div key={row.key} className="border-b border-border px-5 py-2 last:border-b-0">
                  <div className="flex items-baseline justify-between gap-3"><dt className="shrink-0 text-[13px] text-muted">{row.label}</dt><dd className="tabular min-w-0 truncate text-right text-sm font-semibold">{row.value}</dd></div>
                  {row.quote && <p className="mt-0.5 truncate text-xs text-muted" title={row.quote}>“{row.quote}”</p>}
                </div>
              ))}
              {reading.checks.map(item => <p key={item} className="flex items-center gap-2 border-t border-border px-5 py-2 text-[13px] font-medium text-danger"><Icon name="warning" size={14} />{item}</p>)}
            </dl>
          </Fold>

          <Fold label="공문 원문">
            <p className="mb-2 text-[13px] font-semibold">{notice.title}</p>
            <div className="text-[13px] leading-relaxed">{notice.lines.map((line, index) => <p key={index} className="whitespace-pre-wrap">{line}</p>)}</div>
            <p className="mt-2 text-xs text-muted">{notice.sender} · {notice.dated_on} · {notice.doc_no}</p>
          </Fold>

          <button type="button" onClick={() => setDrafting(true)} className="act act--wide act--soft"><Icon name="text" size={16} />심의 안건 초안</button>
        </aside>
      </div>

      {drafting && <DraftPanel kind="allocation-brief" refId={notice.doc_no} onClose={() => setDrafting(false)} />}
    </div>
  );
}
