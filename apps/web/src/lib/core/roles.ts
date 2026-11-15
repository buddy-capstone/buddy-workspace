import type { DepartmentId, RoleCode } from './types.ts';

export type ViewId = 'home' | 'assistant' | 'tasks' | 'calendar' | 'documents' | 'scholarship' | 'approvals' | 'audit' | 'settings';

export interface RoleInfo { code: RoleCode; label: string; scope: string; views: ViewId[]; canUseAssistant: boolean }

/**
 * Seats (docs/planning/10). What each seat sees here is a screen preview
 * only; real access control needs server-side checks.
 */
export const ROLES: RoleInfo[] = [
  { code: 'SCHOLARSHIP_OFFICER', label: '장학 담당자', scope: '등록·검토·명단 확정·명세 작성', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'approvals', 'audit', 'settings'], canUseAssistant: true },
  { code: 'SCHOLARSHIP_MANAGER', label: '학생지원팀장', scope: '규정 확인·진행 관리', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'approvals', 'audit', 'settings'], canUseAssistant: true },
  { code: 'IT_ADMIN', label: '시스템 관리자', scope: '계정·접근정책 (학생 자료 열람 없음)', views: ['audit', 'settings'], canUseAssistant: false },
  { code: 'AI_SERVICE', label: 'AI 보조', scope: '분류·추출·요약·초안', views: [], canUseAssistant: false },
];

/** Roles a person can preview. AI_SERVICE is a system actor, not a seat. */
export const HUMAN_ROLES = ROLES.filter(role => role.code !== 'AI_SERVICE');

export function roleInfo(code: RoleCode): RoleInfo {
  return ROLES.find(role => role.code === code) ?? ROLES[0];
}

/** Screens every department uses. Department tools sit apart from these. */
export const COMMON_VIEWS: ViewId[] = ['home', 'assistant', 'tasks', 'calendar', 'documents'];

export interface Department { id: DepartmentId; label: string; modules: ViewId[] }

/**
 * Departments and the tools built for each. Only the student support team has
 * its own tools so far; the others work with the common screens.
 */
export const DEPARTMENTS: Department[] = [
  { id: 'student-support', label: '학생지원팀', modules: ['scholarship', 'approvals'] },
  { id: 'international', label: '국제교류팀', modules: [] },
  { id: 'academic', label: '교무팀', modules: [] },
  { id: 'general-affairs', label: '총무팀', modules: [] },
];

export const MODULE_VIEWS: ViewId[] = DEPARTMENTS.flatMap(department => department.modules);

export function departmentInfo(id: DepartmentId): Department {
  return DEPARTMENTS.find(department => department.id === id) ?? DEPARTMENTS[0];
}

/** Screens a seat sees in a department: its own views minus other departments' tools. */
export function visibleViews(role: RoleCode, department: DepartmentId): ViewId[] {
  const modules = departmentInfo(department).modules;
  return roleInfo(role).views.filter(view => !MODULE_VIEWS.includes(view) || modules.includes(view));
}

/** Seat name as shown. Scholarship wording only applies inside the student support team. */
export function seatLabel(role: RoleCode, department: DepartmentId): string {
  if (department === 'student-support' || role === 'IT_ADMIN' || role === 'AI_SERVICE') return roleInfo(role).label;
  return role === 'SCHOLARSHIP_MANAGER' ? `${departmentInfo(department).label}장` : `${departmentInfo(department).label} 담당자`;
}

export interface Member { id: string; name: string; team: string; title: string }

/** Synthetic accounts for the collaborator picker. None of them is a real person. */
export const MEMBERS: Member[] = [
  { id: 'm-officer', name: '김하늘', team: '학생지원팀', title: '담당' },
  { id: 'm-manager', name: '박서준', team: '학생지원팀', title: '팀장' },
  { id: 'm-admin', name: '오지안', team: '정보전산팀', title: '관리자' },
  { id: 'm-lee', name: '이도윤', team: '학생지원팀', title: '주무관' },
  { id: 'm-choi', name: '최유진', team: '국제교류팀', title: '담당' },
  { id: 'm-jung', name: '정민서', team: '교무팀', title: '담당' },
  { id: 'm-han', name: '한지우', team: '총무팀', title: '담당' },
];

const SEAT_MEMBER: Record<RoleCode, string> = { SCHOLARSHIP_OFFICER: 'm-officer', SCHOLARSHIP_MANAGER: 'm-manager', IT_ADMIN: 'm-admin', AI_SERVICE: 'm-officer' };

/** The synthetic account behind the previewed seat. */
export function memberOf(role: RoleCode): Member {
  return MEMBERS.find(member => member.id === SEAT_MEMBER[role]) ?? MEMBERS[0];
}

export function memberById(id: string): Member | undefined {
  return MEMBERS.find(member => member.id === id);
}

export type AiLevel = 'auto' | 'approve' | 'never';

export interface AiPermission { action: string; level: AiLevel; note: string; adjustable?: boolean }

/** AI permission table (spec 03 §8). `never` cannot be unlocked by approval. */
export const AI_PERMISSIONS: AiPermission[] = [
  { action: '문서 분류·필드 추출', level: 'auto', note: '승인된 항목만, 결과는 초안' },
  { action: '업무 카드 초안 작성', level: 'auto', note: '채팅으로 고칠 수 있음' },
  { action: '업무 카드·일정·폴더 생성', level: 'approve', note: '카드를 확인한 뒤 생성', adjustable: true },
  { action: '새로 올린 문서를 업무 폴더에 넣기', level: 'auto', note: '넣은 폴더를 알리고, 옮길 수 있음' },
  { action: '보완 요청·검토 요약 초안', level: 'auto', note: '발송은 하지 않음' },
  { action: '문서 이동·이름 변경', level: 'approve', note: '받은 문서함 정리는 목록 확인 후' },
  { action: '다운로드·내보내기', level: 'approve', note: '모의 지급명세 포함' },
  { action: '외부 알림·메일 발송', level: 'approve', note: '이 데모에는 발송 기능 없음' },
  { action: '원문 수정·삭제', level: 'never', note: '원본은 버전으로 보존' },
  { action: '선정·미선정 결정', level: 'never', note: '담당자와 학교 결재만' },
  { action: '결재·지급·송금', level: 'never', note: '프로그램 밖에서 진행' },
  { action: '권한·규정 변경', level: 'never', note: '초안 작성만 가능' },
  { action: '학생 정보 외부 AI 전송', level: 'never', note: '외부 호출 0건' },
];
