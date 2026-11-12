"use client";

import { type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { AI_PERMISSIONS, HUMAN_ROLES, roleInfo, type AiLevel } from '@/lib/core/roles.ts';
import type { RoleCode, Settings } from '@/lib/core/types.ts';
import { Icon, inputClass, PageHeader, Segmented, type IconName } from './ui';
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
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="설정 항목" className="flex gap-1 lg:sticky lg:top-20 lg:flex-col lg:self-start">
          {TABS.map(item => (
            <a key={item.id} href={`#settings-${item.id}`} onClick={event => { event.preventDefault(); document.getElementById(`settings-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
              className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm text-foreground/80 outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-accent">
              <Icon name={item.icon} size={16} className="text-muted" />{item.label}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-5">
          {(
            <Group id="settings-general" title="일반">
              <Row title="역할 미리보기" note={info.scope}>
                <select aria-label="역할" value={role} onChange={event => setRole(event.target.value as RoleCode)} className={`${inputClass} sm:w-56`}>
                  {HUMAN_ROLES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
                </select>
              </Row>
              <Row title="홈 브리핑" note="홈의 할 일·일정 표시 범위">
                <Segmented label="홈 브리핑 범위" value={settings.briefing} onChange={value => change({ briefing: value })} options={[{ id: 'all', label: '전체' }, { id: 'deadlines', label: '마감만' }, { id: 'off', label: '끄기' }]} />
              </Row>
              {info.canUseAssistant && (
                <Row title="업무 등록" note="AI 계획을 바로 만들지, 확인 후 만들지">
                  <Segmented label="업무 등록 방식" value={settings.planMode} onChange={value => change({ planMode: value })} options={[{ id: 'approve', label: '실행 전 승인' }, { id: 'auto', label: '자동 허용' }]} />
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
                    <span className={`inline-flex items-center gap-1.5 text-sm ${level === 'never' ? 'text-muted' : level === 'approve' ? 'text-accent' : ''}`}><Icon name={LEVEL_ICONS[level]} size={14} />{LEVEL_LABELS[level]}</span>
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
                <Row title="결재·지급" note="실제 승인·송금 아님"><span className="text-sm">모의</span></Row>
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
    <section id={id} className="flex scroll-mt-20 flex-col rounded-2xl bg-block p-2">
      {title && <h2 className="px-3 pb-1 pt-2 text-sm font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

function Row({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl px-3 py-3 [&+&]:border-t [&+&]:border-border/70">
      <span className="min-w-0"><span className="block text-[15px]">{title}</span>{note && <span className="block text-xs text-muted">{note}</span>}</span>
      {children}
    </div>
  );
}
