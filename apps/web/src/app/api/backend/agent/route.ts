import { agentAccess, agentError, callAgent, readAgentBody } from '@/lib/agent-server';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(request: Request) {
  const denied = agentAccess(request);
  if (denied) return denied;
  const operation = new URL(request.url).searchParams.get('operation') ?? 'status';
  if (!['status', 'tasks'].includes(operation)) return agentError('지원하지 않는 조회입니다.', 400);
  return callAgent(`/agent/${operation}`, request);
}

export async function POST(request: Request) {
  const denied = agentAccess(request);
  if (denied) return denied;
  try {
    const body = await readAgentBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return agentError('요청 형식을 확인해 주세요.', 400);
    const input = body as Record<string, unknown>;
    if (input.operation === 'run') {
      if (Object.keys(input).some(key => !['operation', 'message', 'application_ids', 'allow_drafts', 'history'].includes(key))) return agentError('허용되지 않은 요청 항목입니다.', 400);
      const { message, application_ids, allow_drafts, history } = input;
      return callAgent('/agent/runs', request, { message, application_ids, allow_drafts, history });
    }
    if (input.operation === 'approve' && Object.keys(input).length === 2 && typeof input.task_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.task_id)) {
      return callAgent(`/agent/tasks/${input.task_id}/approve`, request, {});
    }
    return agentError('지원하지 않는 실행 요청입니다.', 400);
  } catch (error) {
    return agentError(error instanceof Error && error.message === 'BODY_TOO_LARGE' ? '요청 크기가 제한을 초과했습니다.' : '올바른 JSON 요청이 필요합니다.', error instanceof Error && error.message === 'BODY_TOO_LARGE' ? 413 : 400);
  }
}
