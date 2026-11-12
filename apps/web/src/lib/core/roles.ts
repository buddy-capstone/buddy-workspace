import type { RoleCode } from './types.ts';

export type ViewId = 'home' | 'assistant' | 'tasks' | 'calendar' | 'documents' | 'scholarship' | 'approvals' | 'audit' | 'settings';

export interface RoleInfo { code: RoleCode; label: string; scope: string; views: ViewId[]; canUseAssistant: boolean }

/**
 * Ten role codes from the scholarship spec. What each role sees here is a
 * screen preview only; real access control needs server-side checks.
 */
export const ROLES: RoleInfo[] = [
  { code: 'SCHOLARSHIP_OFFICER', label: '장학 담당자', scope: '접수·검토·지급안 작성', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'approvals', 'audit', 'settings'], canUseAssistant: true },
  { code: 'SCHOLARSHIP_MANAGER', label: '장학 사업 관리자', scope: '규정·예산·업무 배정', views: ['home', 'assistant', 'tasks', 'calendar', 'documents', 'scholarship', 'approvals', 'audit', 'settings'], canUseAssistant: true },
  { code: 'DEPT_NOMINATOR', label: '학과 추천 담당', scope: '소속 학과 추천·보완', views: ['home', 'assistant', 'tasks', 'calendar', 'scholarship', 'settings'], canUseAssistant: true },
  { code: 'STUDENT', label: '학생', scope: '본인 신청·증빙·결과', views: ['scholarship', 'settings'], canUseAssistant: false },
  { code: 'COMMITTEE_MEMBER', label: '심의위원', scope: '배정 안건 열람·의견', views: ['scholarship', 'settings'], canUseAssistant: false },
  { code: 'FINAL_APPROVER', label: '최종 결재권자 (모의)', scope: '결재선에 따른 승인·반려', views: ['home', 'tasks', 'scholarship', 'approvals', 'settings'], canUseAssistant: false },
  { code: 'FINANCE_OFFICER', label: '재무 담당자', scope: '지급명세 검증·결과 대사', views: ['home', 'tasks', 'calendar', 'scholarship', 'settings'], canUseAssistant: false },
  { code: 'AUDITOR', label: '감사자', scope: '이력 조회만', views: ['audit', 'settings'], canUseAssistant: false },
  { code: 'IT_ADMIN', label: 'IT 관리자', scope: '계정·접근정책 (원문 열람 없음)', views: ['audit', 'settings'], canUseAssistant: false },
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
  { action: '선발·승인·반려 결정', level: 'never', note: '권한 있는 사람만' },
  { action: '실제 지급·송금', level: 'never', note: '기능 자체가 없음' },
  { action: '권한·규정 변경', level: 'never', note: '초안 작성만 가능' },
  { action: '학생 정보 외부 AI 전송', level: 'never', note: '외부 호출 0건' },
];
