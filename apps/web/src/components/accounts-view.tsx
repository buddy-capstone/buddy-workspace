"use client";

import { useState } from 'react';
import { Button, toast } from '@heroui/react';
import { Empty, Fold, Hero, Icon, Segmented } from './ui';
import { useLinked } from './linked';

/*
 * Students who cannot be paid because the portal has no account for them
 * (feature 3). Pick a department, copy the notice: that is the whole job.
 * No account number reaches this screen, the account a student gave the
 * foundation is not used in its place, and nothing is sent from here.
 */

type Student = { student_no: string; name: string; year_level: number; awarded: number; has_foundation_account: boolean };
type Group = { dept: string; count: number; payees: number; with_foundation: number; students: Student[]; notices: { office: string; student: string } };
type Tracked = { total: number; payees: number; with_foundation: number; groups: Group[]; term: string; deadline: { id: string; date: string; days_left: number } | null };
type Audience = 'office' | 'student';

export function AccountsView() {
  const { data, problem } = useLinked<Tracked>('/api/backend/buddy/accounts');
  const [openDept, setOpenDept] = useState<string | null>(null);
  const [audience, setAudience] = useState<Audience>('office');

  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">포털에서 가져오는 중</p>;
  const group = data.groups.find(item => item.dept === openDept) ?? null;

  if (!group) {
    return (
      <div className="mx-auto max-w-[760px]">
        <Hero label="포털에 계좌가 없어 지급할 수 없어요" title="계좌 미입력" value={`${data.total}명`}>
          {data.total ? <>학과를 고르면 안내 문안이 나와요{data.deadline && <> · 가장 가까운 지급 기한까지 <b>{data.deadline.days_left}일</b></>}</> : '모두 계좌를 입력했어요'}
        </Hero>
        {data.groups.length > 0 && (
          <ul className="overflow-hidden ios-card">
            {data.groups.map(item => (
              <li key={item.dept} className="border-b border-border last:border-b-0">
                <button type="button" onClick={() => { setOpenDept(item.dept); setAudience('office'); }} className="flex w-full items-center gap-4 px-6 py-3.5 text-left outline-none transition-colors hover:bg-block focus-visible:bg-block">
                  <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">{item.dept}</span>
                  <span className="tabular shrink-0 text-[16px] font-semibold">{item.count}명</span>
                  <Icon name="chevron" size={14} className="shrink-0 text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const text = group.notices[audience];
  return (
    <div className="mx-auto max-w-[760px]">
      <button type="button" onClick={() => setOpenDept(null)} className="mb-3 flex items-center gap-1.5 text-sm font-medium text-muted outline-none hover:text-foreground focus-visible:underline">
        <Icon name="back" size={16} />학과 목록
      </button>
      <Hero label="계좌 미입력" title={group.dept} value={`${group.count}명`}
        aside={<Button variant="primary" size="lg" onPress={() => void navigator.clipboard.writeText(text).then(() => toast.success('문안을 복사했어요'))}>안내 문안 복사</Button>}>
        학생이 포털에 입력하면 이 목록에서 빠져요
      </Hero>

      <section className="mb-4 overflow-hidden ios-card text-sm">
        <div className="flex items-center justify-between gap-3 px-6 py-3">
          <span className="text-[13px] font-medium text-muted">받는 쪽</span>
          <Segmented label="받는 쪽" value={audience} onChange={setAudience} options={[{ id: 'office', label: '학과 사무실' }, { id: 'student', label: '학생' }]} />
        </div>
        <pre className="whitespace-pre-wrap border-t border-border px-6 py-4 font-sans leading-relaxed text-foreground">{text}</pre>
      </section>
      <p className="mb-3 px-2 text-xs text-muted">보내는 것은 담당자가 해요. BUDDY는 발송하지 않아요</p>

      <Fold label={`학생 ${group.count}명 보기`}>
        <ul className="overflow-hidden ios-card text-sm">
          {group.students.map(student => (
            <li key={student.student_no} className="flex items-center gap-4 border-b border-border px-6 py-2.5 last:border-b-0">
              <span className="tabular w-24 text-muted">{student.student_no}</span>
              <span className="min-w-0 flex-1 truncate">{student.name}</span>
              <span className="text-muted">{student.has_foundation_account ? '재단 계좌는 있음' : ''}</span>
            </li>
          ))}
        </ul>
      </Fold>
    </div>
  );
}
