import type { AgentStep } from './agent-contract';

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function words(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/** Translate verified results into user-facing evidence without raw JSON. */
export function describeAgentStep(step: AgentStep): string[] {
  const result = record(step.result);
  if (step.status === 'denied') return [typeof result.message === 'string' ? result.message : '허용된 업무 범위를 벗어나 실행하지 않았어요.'];
  if (step.tool === 'list_applications' && Array.isArray(step.result)) {
    return ['합성 신청 ' + step.result.length + '건을 조회했어요.', ...step.result.map(value => {
      const item = record(value);
      return String(item.id ?? '') + ': ' + String(item.student ?? '합성 신청') + '의 등록 자료를 확인했어요.';
    })];
  }
  const application = record(result.application ?? result);
  const id = typeof application.id === 'string' ? application.id : typeof result.application_id === 'string' ? result.application_id : '';
  if (step.tool === 'get_application' || step.tool === 'review_application') {
    const submitted = words(application.submitted_documents);
    const lines = [id + '에 등록된 서류는 ' + (submitted.length ? submitted.join(', ') : '없음') + '입니다.'];
    if (Array.isArray(result.findings)) {
      const findings = result.findings.map(value => record(value).detail).filter((value): value is string => typeof value === 'string');
      lines.push(...findings);
      if (!findings.length) lines.push('예시 검사 항목에서 이상은 발견되지 않았어요. 실제 장학금 지급 자격을 판정한 결과는 아닙니다.');
    }
    if (typeof application.approved_amount === 'number' && typeof application.payment_amount === 'number') {
      lines.push('모의 승인액은 ' + application.approved_amount.toLocaleString('ko-KR') + '원, 모의 지급액은 ' + application.payment_amount.toLocaleString('ko-KR') + '원입니다.');
    }
    return lines;
  }
  if (step.tool === 'draft_supplement_task') {
    if (result.status === 'not_needed') return ['등록 자료에서 누락 서류가 없어 보완 업무 초안을 만들지 않았어요.'];
    return [id + '의 ' + words(result.missing_documents).join(', ') + ' 보완 업무를 ' + (result.status === 'saved' ? '이미 저장했어요.' : '초안으로 준비했어요. 보완 업무 목록에서 내용을 확인하고 저장해 주세요.')];
  }
  return ['허용된 업무 범위에서 자료를 확인했어요.'];
}
