import type { RoleCode } from './types.ts';

export type ViewId = 'home' | 'assistant' | 'tasks' | 'calendar' | 'documents' | 'scholarship' | 'approvals' | 'audit' | 'settings';

export interface RoleInfo { code: RoleCode; label: string; scope: string; views: ViewId[]; canUseAssistant: boolean }

/**
 * Roles of the student support team (docs/planning/10). What each role sees
 * here is a screen preview only; real access control needs server-side checks.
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

export type AiLevel = 'auto' | 'approve' | 'never';

export interface AiPermission { action: string; level: AiLevel; note: string; adjustable?: boolean }

/** AI permission table (spec 03 §8). `never` cannot be unlocked by approval. */
export const AI_PERMISSIONS: AiPermission[] = [
  { action: '문서 분류·필드 추출', level: 'auto', note: '승인된 항목만, 결과는 초안' },
  { action: '업무 카드·일정·폴더 생성', level: 'approve', note: '계획을 확인한 뒤 생성', adjustable: true },
  { action: '보완 요청·검토 요약 초안', level: 'auto', note: '발송은 하지 않음' },
  { action: '문서 이동·이름 변경', level: 'approve', note: '대상 폴더 권한 재확인' },
  { action: '다운로드·내보내기', level: 'approve', note: '모의 지급명세 포함' },
  { action: '외부 알림·메일 발송', level: 'approve', note: '이 데모에는 발송 기능 없음' },
  { action: '원문 수정·삭제', level: 'never', note: '원본은 버전으로 보존' },
  { action: '선정·미선정 결정', level: 'never', note: '담당자와 학교 결재만' },
  { action: '결재·지급·송금', level: 'never', note: '프로그램 밖에서 진행' },
  { action: '권한·규정 변경', level: 'never', note: '초안 작성만 가능' },
  { action: '학생 정보 외부 AI 전송', level: 'never', note: '외부 호출 0건' },
];
