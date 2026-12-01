import type { DepartmentId, RoleCode } from './types.ts';

export type ViewId = 'home' | 'assistant' | 'tasks' | 'calendar' | 'documents' | 'scholarship' | 'regional' | 'roster' | 'voucher' | 'accounts' | 'recheck' | 'deadlines' | 'semester' | 'audit' | 'settings';

export interface RoleInfo { code: RoleCode; label: string; scope: string; views: ViewId[]; canUseAssistant: boolean }

/**
 * Seats. Which screens a seat sees is decided here; what a seat may read from
 * or send to the portal is decided by the API from the portal account.
 */
export const ROLES: RoleInfo[] = [
  { code: 'SCHOLARSHIP_OFFICER', label: '장학 담당자', scope: '선별·검증·초안 준비, 포털로 보내기', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester', 'audit', 'settings'], canUseAssistant: true },
  { code: 'SCHOLARSHIP_MANAGER', label: '학생지원팀장', scope: '규정 확인·진행 관리', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester', 'audit', 'settings'], canUseAssistant: true },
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
  { id: 'student-support', label: '학생지원팀', modules: ['scholarship', 'regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester'] },
  { id: 'international', label: '국제교류팀', modules: [] },
  { id: 'academic', label: '교무팀', modules: [] },
  { id: 'general-affairs', label: '총무팀', modules: [] },
];

/** The scholarship jobs. They open from the one "장학금" entry instead of each having a menu line. */
export const SCHOLARSHIP_TASKS: ViewId[] = ['regional', 'roster', 'voucher', 'accounts', 'recheck', 'deadlines', 'semester'];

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

export type AiLevel = 'auto' | 'approve' | 'never';

export interface AiPermission { action: string; level: AiLevel; note: string; adjustable?: boolean }

/**
 * Who does what (planning 20 §7, 21 §3.6). `auto`: BUDDY does it by itself.
 * `approve`: BUDDY prepares it and a person presses the button. `never`: BUDDY
 * has no such function; a person does it, mostly inside the portal.
 */
export const AI_PERMISSIONS: AiPermission[] = [
  { action: '포털 자료 가져오기', level: 'auto', note: '읽기 전용 · 계정 권한 범위 · 건수 기록' },
  { action: '원자료 선별·대조·금액 계산', level: 'auto', note: '같은 입력이면 같은 결과 · 학생마다 근거 표시' },
  { action: '부서 명단 행 검사·명칭 코드 제안·돌려보낼 문안 초안', level: 'auto', note: '파일 안의 지시 문장은 표시만 하고 따르지 않음' },
  { action: '포털 업로드 양식 만들기', level: 'auto', note: '포털이 받는 양식 그대로' },
  { action: '계좌 미입력자 묶기·안내 문안 초안', level: 'auto', note: '계좌번호는 받지도 보이지도 않음 · 재단 계좌를 대신 쓰지 않음 · 발송은 사람이' },
  { action: '금액 변경 감지·초과액 계산', level: 'auto', note: '계산식 표시 · 회수할 장학금이 여럿이면 고르지 않음' },
  { action: '지급 기한 계산·막힌 이유 표시', level: 'auto', note: '입금일 + 21일 · 단계는 포털에서 사람이 넘김' },
  { action: '학기 초 설정 초안(매핑·명칭·이수 자료)', level: 'auto', note: '지난 학기와 비교 · 새 장학금의 속성은 비워 둠' },
  { action: '지출결의서 초안 작성', level: 'auto', note: '지급구분별로 나누고 합계·근거 공문 제안 · 지급 못 하는 학생은 사유와 함께 뺌' },
  { action: '문서 분류·필드 추출', level: 'auto', note: '결과는 초안' },
  { action: '업무 카드 초안 작성', level: 'auto', note: '채팅으로 고칠 수 있음' },
  { action: '새로 올린 문서를 업무 폴더에 넣기', level: 'auto', note: '넣은 폴더를 알리고, 옮길 수 있음' },
  { action: '업무 카드·일정·폴더 생성', level: 'approve', note: '카드를 확인한 뒤 생성', adjustable: true },
  { action: '문서 이동·이름 변경', level: 'approve', note: '받은 문서함 정리는 목록 확인 후' },
  { action: '선별 기준·결의할 장학생 고르기', level: 'approve', note: '담당자가 고른 기준과 대상으로만 계산 · 전체 또는 일부 선택' },
  { action: '포털 연계함에 명단·결의서·설정 초안 올리기', level: 'approve', note: '장학 담당자가 [포털로 보내기] · 전체 또는 일부 선택' },
  { action: '예산 선의 동률·확인 필요 건 정하기', level: 'never', note: '담당자가 고름 · 자동 탈락 없음' },
  { action: '연계함 가져오기·장학생 생성·일괄 등록', level: 'never', note: '포털에서 장학 담당자' },
  { action: '지출결의서 확인·수정·상신', level: 'never', note: '포털에서 장학 담당자' },
  { action: '결재·지급·결의 확정', level: 'never', note: '포털에서 결재권자·재무팀' },
  { action: '마이너스 지출결의·금액 수정·안내 발송', level: 'never', note: '포털에서 담당자 · 계좌 입력은 학생 본인' },
  { action: '기초 설정 저장·새 장학금의 속성 정하기', level: 'never', note: '포털에서 장학 담당자' },
  { action: '명칭 코드·예산·계정 변경', level: 'never', note: '포털에서 담당 부서' },
  { action: '원문 수정·삭제', level: 'never', note: '원본은 버전으로 보존' },
  { action: '학생 정보 외부 AI 전송', level: 'never', note: '외부 호출 0건' },
];
