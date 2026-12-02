"use client";

import { useState } from 'react';
import { Button } from '@heroui/react';
import { Empty, Fold, Hero, Icon, ListHead } from './ui';
import { DraftPanel } from './draft-panel';
import { useLinked } from './linked';
import { SyncBar } from './sync-bar';

/*
 * Students who cannot be paid because the portal has no account for them
 * (feature 3). Pick a department, open the notice, edit and copy it. The API
 * writes the notice from the portal's data each time, so a student who enters
 * an account drops out of it within seconds.
 * No account number reaches this screen, the account a student gave the
 * foundation is not used in its place, and nothing is sent from here.
 */

type Student = { student_no: string; name: string; year_level: number; awarded: number; has_foundation_account: boolean };
type Group = { dept: string; count: number; payees: number; with_foundation: number; students: Student[]; notices: { office: string; student: string } };
type Tracked = { total: number; payees: number; with_foundation: number; groups: Group[]; term: string; deadline: { id: string; date: string; days_left: number } | null };
type Audience = 'office' | 'student';

export function AccountsView() {
  const { data, problem, reload, syncedAt } = useLinked<Tracked>('/api/backend/buddy/accounts');
  const [openDept, setOpenDept] = useState<string | null>(null);
  const [drafting, setDrafting] = useState<Audience | null>(null);

  if (!data) return problem ? <Empty icon="warning">{problem}</Empty> : <p className="py-16 text-center text-sm text-muted">불러오는 중</p>;
  const group = data.groups.find(item => item.dept === openDept) ?? null;

  if (!group) {
    return (
      <div className="mx-auto max-w-[1440px]">
        <Hero label="포털에 계좌 없음" title="계좌 미입력" value={`${data.total}명`}>
          {data.total ? <>{data.groups.length}개 학과{data.deadline && <> · 지급 기한까지 <b>{data.deadline.days_left}일</b></>}</> : '없음'}
        </Hero>
        <SyncBar at={syncedAt} failed={Boolean(problem)} onRefresh={reload} count={`${data.total}명`} />
        {data.groups.length > 0 && (
          <div className="overflow-hidden ios-card">
            <ListHead cols={[['학과 · 미입력 인원', 'flex-1'], [`재단 계좌 있음 ${data.with_foundation}명`, 'text-right']]} />
            <ul className="grid sm:grid-cols-2 xl:grid-cols-3">
            {data.groups.map(item => (
              <li key={item.dept} className="border-b border-r border-border">
                <button type="button" onClick={() => { setOpenDept(item.dept); setDrafting(null); }} className="flex w-full items-center gap-3 px-5 py-2.5 text-left outline-none transition-colors hover:bg-block focus-visible:bg-block">
                  <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{item.dept}</span>
                  <span className="tabular shrink-0 text-right text-[15px] font-semibold text-danger">{item.count}명</span>
                  <Icon name="chevron" size={14} className="shrink-0 text-muted" />
                </button>
              </li>
            ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px]">
      <button type="button" onClick={() => setOpenDept(null)} className="mb-3 flex items-center gap-1.5 text-sm font-medium text-muted outline-none hover:text-foreground focus-visible:underline">
        <Icon name="back" size={16} />학과 목록
      </button>
      <Hero label="계좌 미입력" title={group.dept} value={`${group.count}명`}
        aside={<Button variant="primary" size="lg" onPress={() => setDrafting('office')}>안내 문안 열기</Button>}>
        안내 문안 2개 준비됨
      </Hero>

      <ul className="mb-4 overflow-hidden ios-card">
        {([['office', '학과 사무실', '명단 포함'], ['student', '학생', '이름 없이']] as const).map(([id, label, note]) => (
          <li key={id} className="flex items-center gap-3 border-b border-border px-5 py-2.5 last:border-b-0">
            <Icon name="file" size={18} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{label} 안내</span><span className="block text-[13px] text-muted">{note}</span></span>
            <Button size="sm" variant={id === 'office' ? 'primary' : 'secondary'} onPress={() => setDrafting(id)}>초안 열기</Button>
          </li>
        ))}
      </ul>
      {drafting && <DraftPanel kind={drafting === 'office' ? 'account-office' : 'account-student'} refId={group.dept} onClose={() => setDrafting(null)} />}

      <Fold label={`학생 ${group.count}명 보기`}>
        <ul className="grid overflow-hidden ios-card text-sm sm:grid-cols-2 xl:grid-cols-3">
          {group.students.map(student => (
            <li key={student.student_no} className="flex items-center gap-3 border-b border-r border-border px-5 py-2">
              <span className="tabular w-24 text-muted">{student.student_no}</span>
              <span className="min-w-0 flex-1 truncate">{student.name}</span>
              <span className="text-muted">{student.has_foundation_account ? '재단 계좌 있음' : ''}</span>
            </li>
          ))}
        </ul>
      </Fold>
    </div>
  );
}
