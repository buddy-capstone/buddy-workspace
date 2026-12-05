import type { DepartmentId, RoleCode } from './types.ts';

export type ViewId = 'home' | 'assistant' | 'tasks' | 'calendar' | 'documents' | 'scholarship' | 'regional' | 'roster' | 'voucher' | 'accounts' | 'recheck' | 'deadlines' | 'semester' | 'allocation' | 'audit' | 'settings';

export interface RoleInfo { code: RoleCode; label: string; scope: string; views: ViewId[]; canUseAssistant: boolean }

/**
 * Seats. Which screens a seat sees is decided here; what a seat may read from
 * or send to the portal is decided by the API from the portal account.
 */
export const ROLES: RoleInfo[] = [
  { code: 'SCHOLARSHIP_OFFICER', label: '장학 담당자', scope: '선별·검증·초안 준비, 포털로 보내기', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester', 'allocation', 'audit', 'settings'], canUseAssistant: true },
  { code: 'SCHOLARSHIP_MANAGER', label: '학생지원팀장', scope: '규정 확인·진행 관리', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester', 'allocation', 'audit', 'settings'], canUseAssistant: true },
  { code: 'STAFF', label: '담당자', scope: '공통 업무 공간', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'audit', 'settings'], canUseAssistant: true },
  { code: 'IT_ADMIN', label: '시스템 관리자', scope: '계정·접근정책 (학생 자료 열람 없음)', views: ['audit', 'settings'], canUseAssistant: false },
  { code: 'AI_SERVICE', label: 'AI 보조', scope: '분류·추출·요약·초안', views: [], canUseAssistant: false },
];

/** Seats a person can hold. AI_SERVICE is a system actor, not a seat. */
export const HUMAN_ROLES = ROLES.filter(role => role.code !== 'AI_SERVICE');

export function roleInfo(code: RoleCode): RoleInfo {
  return ROLES.find(role => role.code === code) ?? ROLES[0];
}

/** Screens every department uses. Department tools sit apart from these. */
export const COMMON_VIEWS: ViewId[] = ['home', 'assistant', 'tasks', 'calendar', 'documents'];

export interface Department { id: DepartmentId | 'unit'; label: string; modules: ViewId[] }

/**
 * Departments and the tools built for each. Only the student support team has
 * its own tools so far; the others work with the common screens.
 */
export const DEPARTMENTS: Department[] = [
  { id: 'student-support', label: '학생지원팀', modules: ['scholarship', 'regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester', 'allocation'] },
  { id: 'international', label: '국제교류팀', modules: [] },
  { id: 'academic', label: '교무팀', modules: [] },
  { id: 'general-affairs', label: '총무팀', modules: [] },
];

/** The scholarship jobs. They open from the one "장학금" entry instead of each having a menu line. */
export const SCHOLARSHIP_TASKS: ViewId[] = ['allocation', 'regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester'];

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

export interface Member { id: string; name: string; team: string; title: string; account?: string }

/**
 * People in the collaborator picker: the staff accounts of the mock portal.
 * These are the ones the demo data starts with; accounts added in the portal
 * join the list when BUDDY loads (`registerMembers`). None is a real person.
 */
export const MEMBERS: Member[] = [
  { id: 'm-officer', name: '김하늘', team: '학생지원팀', title: '장학 담당', account: 'U-OFFICER' },
  { id: 'm-manager', name: '박서준', team: '학생지원팀', title: '팀장', account: 'U-MANAGER' },
  { id: 'm-admin', name: '오지안', team: '전산소', title: '전산 관리자', account: 'U-IT' },
  { id: 'm-lee', name: '이도윤', team: '학생지원팀', title: '국가장학 담당', account: 'U-NATIONAL' },
  { id: 'm-choi', name: '최유진', team: '국제교류팀', title: '부서 담당', account: 'U-INTL' },
  { id: 'm-jung', name: '정민서', team: '취창업진로지원팀', title: '부서 담당', account: 'U-CAREER' },
  { id: 'm-han', name: '한지우', team: 'HRC운영팀', title: '부서 담당', account: 'U-DORM' },
];

const SEAT_MEMBER: Record<RoleCode, string> = { SCHOLARSHIP_OFFICER: 'm-officer', SCHOLARSHIP_MANAGER: 'm-manager', STAFF: 'm-choi', IT_ADMIN: 'm-admin', AI_SERVICE: 'm-officer' };

/** The starting account of a seat, for seeded records. */
export function memberOf(role: RoleCode): Member {
  return MEMBERS.find(member => member.id === SEAT_MEMBER[role]) ?? MEMBERS[0];
}

/** An account of the mock portal, as its API lists it. */
export interface PortalAccount { id: string; name: string; role: string; role_label: string; unit: string }

/** Who is using BUDDY: a portal account and the seat it maps onto. */
export interface Seat { account: PortalAccount; role: RoleCode; label: string; department: Department; member: Member; views: ViewId[]; canSend: boolean }

const PORTAL_SEATS: Record<string, RoleCode> = {
  SCHOLARSHIP_OFFICER: 'SCHOLARSHIP_OFFICER', NATIONAL_AID_OFFICER: 'SCHOLARSHIP_OFFICER', TEAM_MANAGER: 'SCHOLARSHIP_MANAGER',
  UNIT_STAFF: 'STAFF', FINANCE: 'STAFF', IT_ADMIN: 'IT_ADMIN',
};

const memberOfAccount = (account: PortalAccount): Member =>
  MEMBERS.find(member => member.account === account.id) ?? { id: account.id, name: account.name, team: account.unit, title: account.role_label, account: account.id };

/**
 * The BUDDY seat of a portal account. Everyone who works at the university gets
 * one; a student account gets none. Name, unit and role all come from the portal.
 */
export function seatOf(account: PortalAccount): Seat | null {
  const role = PORTAL_SEATS[account.role];
  if (!role) return null;
  const office = role === 'SCHOLARSHIP_OFFICER' || role === 'SCHOLARSHIP_MANAGER';
  const department: Department = office ? DEPARTMENTS[0] : { id: 'unit', label: account.unit, modules: [] };
  const views = roleInfo(role).views.filter(view => !MODULE_VIEWS.includes(view) || department.modules.includes(view));
  // Putting a roster in the portal's inbox is the officers' call; the manager only reads.
  return { account, role, label: account.role_label, department, member: memberOfAccount(account), views, canSend: role === 'SCHOLARSHIP_OFFICER' };
}

/** Adds portal staff accounts that are not in the list yet, so they can be picked as collaborators. */
export function registerMembers(accounts: PortalAccount[]): void {
  for (const account of accounts) {
    if (!PORTAL_SEATS[account.role] || MEMBERS.some(member => member.account === account.id)) continue;
    MEMBERS.push(memberOfAccount(account));
  }
}

export function memberById(id: string): Member | undefined {
  return MEMBERS.find(member => member.id === id);
}
