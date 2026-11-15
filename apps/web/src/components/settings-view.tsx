"use client";

import { type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { AI_PERMISSIONS, DEPARTMENTS, HUMAN_ROLES, seatLabel, roleInfo, type AiLevel } from '@/lib/core/roles.ts';
import { WORK_FIELDS, type DepartmentId, type RoleCode, type Settings } from '@/lib/core/types.ts';
import { Avatar, Checkbox, Icon, RadioGroup, Segmented, Switch, type IconName } from './ui';
import { useWorkspace } from './workspace-context';

const LEVEL_LABELS: Record<AiLevel, string> = { auto: '자동 허용', approve: '실행 전 승인', never: '항상 금지' };
const LEVEL_ICONS: Record<AiLevel, IconName> = { auto: 'check', approve: 'inbox', never: 'lock' };
const MODULE_LABELS: Record<string, string> = { scholarship: '장학', approvals: '결재 기록' };
type Tab = 'profile' | 'card' | 'ai' | 'data';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'profile', label: '프로필·부서', icon: 'user' },
  { id: 'card', label: '업무 카드', icon: 'board' },
  { id: 'ai', label: 'AI 권한', icon: 'shield' },
  { id: 'data', label: '데이터', icon: 'database' },
];

export function SettingsView({ onReset }: { onReset: () => void }) {
  const { data, role, me, department, setRole, updateSettings } = useWorkspace();
  const settings = data.settings;
  const info = roleInfo(role);
  const change = (patch: Partial<Settings>) => void updateSettings({ ...settings, ...patch });

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">설정</h1>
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
          <Group id="settings-profile" title="프로필·부서">
            <div className="flex items-center gap-3 px-5 py-4">
              <Avatar name={me.name} size={44} accent />
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">{me.name}</span>
                <span className="block text-xs text-muted">{department.label} · {seatLabel(role, department.id)} · 합성 계정</span>
              </span>
            </div>
            <Row title="부서" note="부서를 고르면 그 부서의 전용 기능이 메뉴에 붙어요" stacked>
              <RadioGroup<DepartmentId> label="부서" name="settings-department" value={settings.department} onChange={id => change({ department: id })}
                options={DEPARTMENTS.map(item => ({ id: item.id, label: item.label, description: item.modules.length ? `전용 기능 · ${item.modules.map(module => MODULE_LABELS[module] ?? module).join(' · ')}` : '전용 기능 없음 · 공통 기능 사용' }))} />
            </Row>
            <Row title="역할 미리보기" note="화면 미리보기이며 접근 통제가 아니에요" stacked>
              <RadioGroup<RoleCode> label="역할" name="settings-role" value={role} onChange={setRole}
                options={HUMAN_ROLES.map(item => ({ id: item.code, label: seatLabel(item.code, department.id), description: department.id === 'student-support' || item.code === 'IT_ADMIN' ? item.scope : '공통 기능 사용' }))} />
            </Row>
          </Group>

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

          <Group id="settings-ai" title="AI 권한">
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
            <Row title="저장 위치" note="서버 저장 없음"><span className="text-sm">이 브라우저</span></Row>
            <Row title="외부 전송" note="AI 호출 없음"><span className="tabular text-sm">0건</span></Row>
            <Row title="AI 학습 사용"><span className="text-sm">없음</span></Row>
            <Row title="자료" note="실제 학생 정보 금지"><span className="text-sm">합성자료만</span></Row>
            <Row title="초대 링크" note="서버가 없어 같은 브라우저에서만 열려요"><span className="text-sm">이 브라우저</span></Row>
            <Row title="결재·지급" note="결과 기록과 모의 명세까지만"><span className="text-sm">프로그램 밖</span></Row>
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
      <div className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface">{children}</div>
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
