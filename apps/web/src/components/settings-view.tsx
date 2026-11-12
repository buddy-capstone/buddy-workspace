"use client";

import { type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { AI_PERMISSIONS, HUMAN_ROLES, roleInfo, type AiLevel } from '@/lib/core/roles.ts';
import type { RoleCode, Settings } from '@/lib/core/types.ts';
import { Icon, PageHeader, RadioGroup, Segmented, Switch, type IconName } from './ui';
import { useWorkspace } from './workspace-context';

const LEVEL_LABELS: Record<AiLevel, string> = { auto: '자동 허용', approve: '실행 전 승인', never: '항상 금지' };
const LEVEL_ICONS: Record<AiLevel, IconName> = { auto: 'check', approve: 'inbox', never: 'lock' };
type Tab = 'general' | 'ai' | 'data';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'general', label: '일반', icon: 'user' },
  { id: 'ai', label: 'AI 권한', icon: 'shield' },
  { id: 'data', label: '데이터', icon: 'database' },
];

export function SettingsView({ onReset }: { onReset: () => void }) {
  const { data, role, setRole, updateSettings } = useWorkspace();
  const settings = data.settings;
  const info = roleInfo(role);
  const change = (patch: Partial<Settings>) => void updateSettings({ ...settings, ...patch });

  return (
    <>
      <PageHeader title="설정" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[216px_minmax(0,1fr)]">
        <nav aria-label="설정 항목" className="flex gap-1 rounded-3xl bg-surface p-2 shadow-soft lg:sticky lg:top-8 lg:flex-col lg:self-start">
          {TABS.map(item => (
            <a key={item.id} href={`#settings-${item.id}`} onClick={event => { event.preventDefault(); document.getElementById(`settings-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
              className="flex h-11 items-center gap-3 rounded-full px-4 text-sm font-medium text-muted outline-none transition-colors hover:bg-stat hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent">
              <Icon name={item.icon} size={18} />{item.label}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          {(
            <Group id="settings-general" title="일반">
              <Row title="역할 미리보기">
                <RadioGroup<RoleCode> label="역할" name="settings-role" value={role} onChange={setRole}
                  options={HUMAN_ROLES.map(item => ({ id: item.code, label: item.label, description: item.scope }))} />
              </Row>
              <Row title="홈 브리핑" note="홈의 할 일·일정 표시 범위">
                <Segmented label="홈 브리핑 범위" value={settings.briefing} onChange={value => change({ briefing: value })} options={[{ id: 'all', label: '전체' }, { id: 'deadlines', label: '마감만' }, { id: 'off', label: '끄기' }]} />
              </Row>
              {info.canUseAssistant && (
                <Row title="업무 등록" note="AI 계획을 바로 만들지, 확인 후 만들지">
                  <Switch label="자동 허용" checked={settings.planMode === 'auto'} onChange={on => change({ planMode: on ? 'auto' : 'approve' })} />
                </Row>
              )}
              <Row title="단축키">
                <span className="tabular text-sm text-muted">Ctrl K 검색·업무 등록 · Ctrl , 설정</span>
              </Row>
            </Group>
          )}

          {(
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
          )}

          {(
            <>
              <Group id="settings-data" title="데이터">
                <Row title="저장 위치" note="서버 저장 없음"><span className="text-sm">이 브라우저</span></Row>
                <Row title="외부 전송" note="AI 호출 없음"><span className="tabular text-sm">0건</span></Row>
                <Row title="AI 학습 사용"><span className="text-sm">없음</span></Row>
                <Row title="자료" note="실제 학생 정보 금지"><span className="text-sm">합성자료만</span></Row>
                <Row title="결재·지급" note="결과 기록과 모의 명세까지만"><span className="text-sm">프로그램 밖</span></Row>
                <Row title="문서 분류·추출" note="모델 아님"><span className="text-sm">로컬 규칙</span></Row>
              </Group>
              <Group>
                <Row title="데모 데이터 초기화" note="업무·문서·이력을 처음 상태로">
                  <Button variant="danger-soft" onPress={onReset}>초기화</Button>
                </Row>
              </Group>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Group({ id, title, children }: { id?: string; title?: string; children: ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-20 flex-col rounded-3xl bg-surface p-2 shadow-soft">
      {title && <h2 className="flex h-12 items-center px-4 text-[15px] font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

function Row({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 [&+&]:border-t [&+&]:border-border/60">
      <span className="min-w-0"><span className="block text-sm font-medium">{title}</span>{note && <span className="block text-xs text-muted">{note}</span>}</span>
      {children}
    </div>
  );
}
