"use client";

import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { AI_PERMISSIONS, roleInfo, type AiLevel } from '@/lib/core/roles.ts';
import { WORK_FIELDS, type Settings } from '@/lib/core/types.ts';
import { Avatar, Checkbox, Icon, Segmented, Switch, type IconName } from './ui';
import { useWorkspace } from './workspace-context';

const LEVEL_LABELS: Record<AiLevel, string> = { auto: 'BUDDY가 자동으로', approve: '담당자가 눌러야', never: '사람만' };
const LEVEL_ICONS: Record<AiLevel, IconName> = { auto: 'check', approve: 'inbox', never: 'lock' };
type Tab = 'profile' | 'link' | 'card' | 'ai' | 'data';
type Interface = { interface: string; label: string; reads: number; last_rows: number | null; last_at: string | null };
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'profile', label: '계정', icon: 'user' },
  { id: 'link', label: '포털 연계', icon: 'link' },
  { id: 'card', label: '업무 카드', icon: 'board' },
  { id: 'ai', label: '자동화 범위', icon: 'shield' },
  { id: 'data', label: '데이터', icon: 'database' },
];

export function SettingsView({ onReset }: { onReset: () => void }) {
  const { data, role, seat, me, department, signOut, updateSettings } = useWorkspace();
  const settings = data.settings;
  const info = roleInfo(role);
  const linked = seat.views.includes('regional');
  const [interfaces, setInterfaces] = useState<Interface[]>([]);
  useEffect(() => {
    if (!linked) return;
    fetch('/api/backend/link/status', { cache: 'no-store' }).then(response => (response.ok ? response.json() : { interfaces: [] }))
      .then((body: { interfaces: Interface[] }) => setInterfaces(body.interfaces)).catch(() => undefined);
  }, [linked]);
  const change = (patch: Partial<Settings>) => void updateSettings({ ...settings, ...patch });

  return (
    <>
      <h1 className="mb-6 ios-title">설정</h1>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="설정 항목" className="flex gap-1 overflow-x-auto lg:sticky lg:top-8 lg:flex-col lg:self-start">
          {TABS.map(item => (
            <a key={item.id} href={`#settings-${item.id}`} onClick={event => { event.preventDefault(); document.getElementById(`settings-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
              className="flex h-10 shrink-0 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted outline-none transition-colors hover:bg-block-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent">
              <Icon name={item.icon} size={18} />{item.label}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 max-w-[760px] flex-col gap-6">
          <Group id="settings-profile" title="계정">
            <div className="flex items-center gap-3 px-5 py-4">
              <Avatar name={me.name} size={44} accent />
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">{me.name}</span>
                <span className="block text-xs text-muted">{department.label} · {seat.label}</span>
              </span>
            </div>
            <Row title="로그인" note="시연용 계정 · 비밀번호 없음 · 실제 인증 아님"><span className="text-sm">머전대학교 포털 계정 <span className="tabular text-muted">{seat.account.id}</span></span></Row>
            <Row title="부서·역할" note="포털의 계정·권한 관리에서 정해요"><span className="text-sm">{department.label} · {seat.label}</span></Row>
            <Row title="장학 자료" note="포털 권한을 넘지 않아요"><span className="text-sm">{seat.canSend ? '읽기 · 연계함에 올리기' : seat.role === 'SCHOLARSHIP_MANAGER' ? '읽기' : '없음'}</span></Row>
            <Row title="로그아웃" note="포털에서도 함께 로그아웃돼요"><Button variant="secondary" onPress={signOut}>로그아웃</Button></Row>
          </Group>

          {linked && (
            <Group id="settings-link" title="포털 연계">
              <Row title="방식" note="읽기 전용 · 결과는 연계함으로 · 저장은 포털에서 사람이"><span className="text-sm">모의 포털 연계</span></Row>
              {interfaces.filter(item => item.reads > 0).map(item => (
                <Row key={item.interface} title={`${item.interface} ${item.label}`} note={item.last_at ? `마지막 ${new Date(item.last_at).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}` : undefined}>
                  <span className="tabular text-sm">{(item.last_rows ?? 0).toLocaleString('ko-KR')}건 · {item.reads.toLocaleString('ko-KR')}회</span>
                </Row>
              ))}
            </Group>
          )}

          <Group id="settings-card" title="업무 카드">
            <Row title="새 카드의 기본 항목" note="카드마다 '항목'에서 다시 고를 수 있어요" stacked>
              <div className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
                {WORK_FIELDS.map(field => (
                  <Checkbox key={field.key} label={field.label} checked={settings.workFields.includes(field.key)}
                    onChange={on => change({ workFields: on ? [...settings.workFields, field.key] : settings.workFields.filter(key => key !== field.key) })} />
                ))}
              </div>
            </Row>
            {info.canUseAssistant && (
              <Row title="AI 초안 바로 만들기" note="끄면 카드를 확인한 뒤에 만들어요">
                <Switch label="자동 허용" checked={settings.planMode === 'auto'} onChange={on => change({ planMode: on ? 'auto' : 'approve' })} />
              </Row>
            )}
            <Row title="홈 브리핑" note="홈의 할 일·일정 표시 범위">
              <Segmented label="홈 브리핑 범위" value={settings.briefing} onChange={value => change({ briefing: value })} options={[{ id: 'all', label: '전체' }, { id: 'deadlines', label: '마감만' }, { id: 'off', label: '끄기' }]} />
            </Row>
            <Row title="단축키">
              <span className="tabular text-sm text-muted">Ctrl K 검색 · Ctrl , 설정</span>
            </Row>
          </Group>

          <Group id="settings-ai" title="자동화 범위">
            {AI_PERMISSIONS.map(permission => {
              const level: AiLevel = permission.adjustable ? (settings.planMode === 'auto' ? 'auto' : 'approve') : permission.level;
              return (
                <Row key={permission.action} title={permission.action} note={permission.note}>
                  <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${level === 'never' ? 'text-muted' : level === 'approve' ? 'text-accent' : ''}`}><Icon name={LEVEL_ICONS[level]} size={14} />{LEVEL_LABELS[level]}</span>
                </Row>
              );
            })}
          </Group>

          <Group id="settings-data" title="데이터">
            <Row title="저장 위치" note="같은 부서 계정이 함께 봐요"><span className="text-sm">데모 DB(SQLite)</span></Row>
            <Row title="외부 전송" note="AI 호출 없음"><span className="tabular text-sm">0건</span></Row>
            <Row title="AI 학습 사용"><span className="text-sm">없음</span></Row>
            <Row title="자료" note="실제 학생 정보 금지"><span className="text-sm">합성자료만</span></Row>
            <Row title="초대 링크" note="같은 부서 계정으로 열려요"><span className="text-sm">부서 안</span></Row>
            <Row title="확정·결의·결재·지급" note="BUDDY에는 기능이 없어요"><span className="text-sm">포털에서 사람이</span></Row>
            <Row title="문서 분류·추출·업무 카드 초안" note="모델 아님"><span className="text-sm">로컬 규칙</span></Row>
            <Row title="데모 데이터 초기화" note="업무·문서·이력을 처음 상태로">
              <Button variant="danger-soft" onPress={onReset}>초기화</Button>
            </Row>
          </Group>
        </div>
      </div>
    </>
  );
}

function Group({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="mb-2 text-[15px] font-semibold">{title}</h2>
      <div className="flex flex-col overflow-hidden ios-card">{children}</div>
    </section>
  );
}

function Row({ title, note, stacked = false, children }: { title: string; note?: string; stacked?: boolean; children: ReactNode }) {
  return (
    <div className={`flex min-h-14 gap-x-4 gap-y-3 px-5 py-3 [&+&]:border-t [&+&]:border-border/70 ${stacked ? 'flex-col' : 'flex-wrap items-center justify-between'}`}>
      <span className="min-w-0"><span className="block text-sm font-medium">{title}</span>{note && <span className="block text-xs text-muted">{note}</span>}</span>
      {children}
    </div>
  );
}
