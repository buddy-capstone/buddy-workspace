import 'server-only';

const headers = { 'Cache-Control': 'no-store' };
export function agentError(error: string, status: number, code = 'AGENT_UNAVAILABLE') {
  return Response.json({ error, code }, { status, headers });
}

export function agentAccess(request: Request) {
  const url = new URL(request.url);
  // Cloud Shell's account-protected preview is opt-in and origin-exact.
  const configured = process.env.BUDDY_CLOUD_SHELL_ORIGIN;
  const cloudOrigin = configured && /^https:\/\/3000-[a-z0-9.-]+\.cloudshell\.dev$/.test(configured) ? new URL(configured) : null;
  const cloudRequest = cloudOrigin !== null && [url.host, request.headers.get('host'), request.headers.get('x-forwarded-host')].includes(cloudOrigin.host);
  const localRequest = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (process.env.BUDDY_AGENT_ENABLED !== 'true' || (!localRequest && !cloudRequest)) {
    return agentError('로컬 에이전트가 비활성화돼 있습니다. 로컬 실행 설정을 확인해 주세요.', 503, 'AGENT_DISABLED');
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') return agentError('다른 사이트의 요청은 허용하지 않습니다.', 403);
  if (request.method === 'POST' && request.headers.get('origin') !== (cloudRequest ? cloudOrigin!.origin : url.origin)) return agentError('같은 웹 화면에서 실행해 주세요.', 403);
  return null;
}

export async function callAgent(path: string, request: Request, body?: unknown) {
  const token = process.env.BUDDY_AGENT_TOKEN;
  const base = process.env.API_INTERNAL_BASE_URL ?? 'http://127.0.0.1:8000';
  if (!token || token.length < 32) return agentError('웹과 API의 서버 간 연결 설정이 필요합니다.', 503, 'AGENT_NOT_CONFIGURED');
  try {
    const url = new URL(base);
    if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password) {
      return agentError('로컬 API 주소를 사용해 주세요.', 503);
    }
    const upstream = await fetch(new URL(path, url), {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Buddy-Agent-Token': token },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store', redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(110_000)]),
    });
    const result = await upstream.json();
    if (!upstream.ok) {
      const detail = result?.detail;
      return agentError(typeof detail?.message === 'string' ? detail.message : '요청을 처리하지 못했습니다. 입력과 서버 상태를 확인해 주세요.', upstream.status, typeof detail?.code === 'string' ? detail.code : 'AGENT_REQUEST_FAILED');
    }
    return Response.json(result, { headers });
  } catch {
    return agentError('로컬 API 응답을 받지 못했습니다. API 실행 상태를 확인하고 업무 초안 목록을 새로고침해 주세요.', 502);
  }
}

export async function readAgentBody(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.includes('application/json')) throw new Error('JSON_REQUIRED');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('EMPTY_BODY');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32768) { await reader.cancel(); throw new Error('BODY_TOO_LARGE'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(all));
}
