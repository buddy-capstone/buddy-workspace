"use client";

import { useState } from 'react';
import { Button, Card, Chip } from '@heroui/react';
import { AI_PERMISSIONS, HUMAN_ROLES, roleInfo, type AiLevel } from '@/lib/core/roles.ts';
import type { RoleCode, Settings } from '@/lib/core/types.ts';
import { Dialog, Icon, inputClass, PageHeader, Segmented } from './ui';
import { useWorkspace } from './workspace-context';

const LEVEL_LABELS: Record<AiLevel, string> = { auto: '자동 허용', approve: '실행 전 승인', never: '항상 금지' };
const LEVEL_COLORS: Record<AiLevel, 'default' | 'accent'> = { auto: 'default', approve: 'accent', never: 'default' };

export function SettingsView() {
  const { data, role, setRole, updateSettings, reset } = useWorkspace();
  const [confirming, setConfirming] = useState(false);
  const settings = data.settings;
  const info = roleInfo(role);
  const change = (patch: Partial<Settings>) => void updateSettings({ ...settings, ...patch });

  return (
    <>
      <PageHeader title="설정" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <Card.Header><Card.Title>역할 미리보기</Card.Title><Card.Description>로그인이 아니에요. 역할별 화면만 바꿔 봅니다.</Card.Description></Card.Header>
          <Card.Content className="flex flex-col gap-3">
            <select aria-label="역할" value={role} onChange={event => setRole(event.target.value as RoleCode)} className={inputClass}>
              {HUMAN_ROLES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
            </select>
            <p className="text-sm text-muted">{info.scope}</p>
          </Card.Content>
        </Card>

        <Card>
          <Card.Header><Card.Title>브리핑</Card.Title></Card.Header>
          <Card.Content>
            <Segmented label="홈 브리핑 범위" value={settings.briefing} onChange={value => change({ briefing: value })}
              options={[{ id: 'all', label: '전체' }, { id: 'deadlines', label: '마감만' }, { id: 'off', label: '끄기' }]} />
          </Card.Content>
        </Card>

        <Card className="lg:col-span-2">
          <Card.Header><Card.Title>AI 권한</Card.Title><Card.Description>항상 금지는 승인으로도 풀리지 않아요.</Card.Description></Card.Header>
          <Card.Content>
            <ul className="divide-y divide-border/60">
              {AI_PERMISSIONS.map(permission => {
                const level: AiLevel = permission.adjustable ? (settings.planMode === 'auto' ? 'auto' : 'approve') : permission.level;
                return (
                  <li key={permission.action} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                    <span className="min-w-0 flex-1"><span className="block text-[15px]">{permission.action}</span><span className="block text-xs text-muted">{permission.note}</span></span>
                    {permission.adjustable && info.canUseAssistant
                      ? <Segmented label={`${permission.action} 권한`} value={settings.planMode} onChange={value => change({ planMode: value })} options={[{ id: 'approve', label: '실행 전 승인' }, { id: 'auto', label: '자동 허용' }]} />
                      : <Chip size="sm" variant="soft" color={LEVEL_COLORS[level]}>{level === 'never' && <Icon name="lock" size={12} />}{LEVEL_LABELS[level]}</Chip>}
                  </li>
                );
              })}
            </ul>
          </Card.Content>
        </Card>

        <Card className="lg:col-span-2">
          <Card.Header><Card.Title>데이터</Card.Title></Card.Header>
          <Card.Content className="flex flex-col gap-3">
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              <li className="rounded-lg bg-default px-3 py-2.5">저장 위치 · 이 브라우저 (서버 저장 없음)</li>
              <li className="rounded-lg bg-default px-3 py-2.5">외부 전송 · 0건 (AI 호출 없음)</li>
              <li className="rounded-lg bg-default px-3 py-2.5">AI 학습 사용 · 없음</li>
              <li className="rounded-lg bg-default px-3 py-2.5">자료 · 합성자료만 (실제 학생 정보 금지)</li>
              <li className="rounded-lg bg-default px-3 py-2.5">결재·지급 · 모의 (실제 승인·송금 아님)</li>
              <li className="rounded-lg bg-default px-3 py-2.5">문서 분류·추출 · 로컬 규칙 (모델 아님)</li>
            </ul>
            <div><Button variant="danger-soft" onPress={() => setConfirming(true)}>데모 데이터 초기화</Button></div>
          </Card.Content>
        </Card>
      </div>

      <Dialog title="데모 데이터 초기화" open={confirming} onClose={() => setConfirming(false)} size="sm"
        footer={<><Button variant="tertiary" onPress={() => setConfirming(false)}>취소</Button><Button variant="danger" onPress={() => void reset()}>초기화</Button></>}>
        <p className="text-sm">이 브라우저에 저장된 업무·문서·이력을 모두 지우고 처음 상태로 되돌려요. 되돌릴 수 없어요.</p>
      </Dialog>
    </>
  );
}
