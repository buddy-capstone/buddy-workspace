"use client";

import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { CHOICES, whoDoes, WORK_FIELDS, type Settings } from '@/lib/core/types.ts';
import { Avatar, Checkbox, Icon, Segmented, type IconName } from './ui';
import { useWorkspace } from './workspace-context';

type Tab = 'profile' | 'link' | 'card' | 'ai' | 'data';
type Interface = { interface: string; label: string; reads: number; last_rows: number | null; last_at: string | null };
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'profile', label: '계정', icon: 'user' },
  { id: 'link', label: '포털 연계', icon: 'link' },
  { id: 'card', label: '업무 카드', icon: 'board' },
  { id: 'ai', label: '권한', icon: 'shield' },
  { id: 'data', label: '데이터', icon: 'database' },
];

export function SettingsView({ onReset }: { onReset: () => void }) {
  const { data, seat, me, department, signOut, updateSettings } = useWorkspace();
  const settings = data.settings;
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
            <Row title="계정"><span className="text-sm">포털 계정 <span className="tabular text-muted">{seat.account.id}</span> · 시연용</span></Row>
            <Row title="부서·역할"><span className="text-sm">{department.label} · {seat.label}</span></Row>
            <Row title="로그아웃"><Button variant="secondary" onPress={signOut}>로그아웃</Button></Row>
          </Group>

          {linked && (
            <Group id="settings-link" title="포털 연계">
              {interfaces.filter(item => item.reads > 0).map(item => (
                <Row key={item.interface} title={`${item.interface} ${item.label}`} note={item.last_at ? `마지막 ${new Date(item.last_at).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}` : undefined}>
                  <span className="tabular text-sm">{(item.last_rows ?? 0).toLocaleString('ko-KR')}건 · {item.reads.toLocaleString('ko-KR')}회</span>
                </Row>
              ))}
            </Group>
          )}

          <Group id="settings-card" title="업무 카드">
            <Row title="새 카드 항목" stacked>
              <div className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
                {WORK_FIELDS.map(field => (
                  <Checkbox key={field.key} label={field.label} checked={settings.workFields.includes(field.key)}
                    onChange={on => change({ workFields: on ? [...settings.workFields, field.key] : settings.workFields.filter(key => key !== field.key) })} />
                ))}
              </div>
            </Row>
            <Row title="홈 브리핑">
              <Segmented label="홈 브리핑 범위" value={settings.briefing} onChange={value => change({ briefing: value })} options={[{ id: 'all', label: '전체' }, { id: 'deadlines', label: '마감만' }, { id: 'off', label: '끄기' }]} />
            </Row>
            <Row title="단축키">
              <span className="tabular text-sm text-muted">Ctrl K 검색 · Ctrl , 설정</span>
            </Row>
          </Group>

          <Group id="settings-ai" title="권한">
            {CHOICES.filter(choice => !choice.office || linked).map(choice => (
              <Row key={choice.key} title={choice.label}>
                <Segmented label={choice.label} value={whoDoes(settings, choice.key)} options={[{ id: 'ai', label: 'AI' }, { id: 'user', label: '사용자' }]}
                  onChange={value => change(choice.key === 'card' ? { planMode: value === 'ai' ? 'auto' : 'approve' } : { who: { ...settings.who, [choice.key]: value } })} />
              </Row>
            ))}
          </Group>

          <Group id="settings-data" title="데이터">
            <Row title="저장"><span className="text-sm">부서 공용 · 데모 DB</span></Row>
            <Row title="자료"><span className="text-sm">합성자료</span></Row>
            <Row title="초기화"><Button variant="danger-soft" onPress={onReset}>초기화</Button></Row>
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
