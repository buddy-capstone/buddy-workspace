import "server-only";

const NO_STORE = { "Cache-Control": "no-store" };

function upstreamBase(): URL | null {
  const configured = process.env.API_INTERNAL_BASE_URL;
  const base = configured ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8000" : undefined);
  if (!base) return null;
  const url = new URL(base);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid upstream");
  return url;
}

export async function callBackend(path: "/health", body?: unknown) {
  try {
    const url = upstreamBase();
    if (!url) return Response.json({ error: "API 연결 주소가 설정되지 않았습니다." }, { status: 503 });
    const upstream = await fetch(new URL(path, url), {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!upstream.ok) {
      return Response.json({ error: "API 응답을 확인하지 못했습니다." }, { status: 502 });
    }
    return Response.json(await upstream.json(), { headers: NO_STORE });
  } catch {
    return Response.json({ error: "API에 연결하지 못했습니다. API 서버 실행 상태를 확인해주세요." }, { status: 502 });
  }
}

/** Cookie that remembers which mock-portal account was picked. It is not authentication. */
export const PORTAL_COOKIE = "mj_portal_user";
const ACCOUNT_ID = /^U-[A-Z0-9]{1,12}$/;

export function portalAccount(value: string | undefined): string {
  return value && ACCOUNT_ID.test(value) ? value : "";
}

function portalError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message, details: null, request_id: "" } }, { status, headers: NO_STORE });
}

export type ApiArea = "portal" | "link" | "buddy";

/**
 * Forwards a request to one area of the API with the picked account. The API
 * decides what that account may see; its status and error body pass through.
 */
export async function callApi(area: ApiArea, segments: string[], search: URLSearchParams, account: string, post?: string, extra: Record<string, string> = {}) {
  if (!segments.length || segments.length > 5 || segments.some(part => !part || part === "." || part === ".." || part.length > 80 || /[\\/?#]/.test(part))) {
    return portalError(400, "INVALID_REQUEST", "요청 형식을 확인해 주세요.");
  }
  try {
    const url = upstreamBase();
    if (!url) return portalError(503, "API_NOT_CONFIGURED", "API 연결 주소가 설정되지 않았습니다.");
    const target = new URL(`/api/v1/${area}/${segments.map(encodeURIComponent).join("/")}`, url);
    target.search = search.toString();
    const upstream = await fetch(target, {
      method: post === undefined ? "GET" : "POST",
      headers: { ...extra, "X-Portal-User": account, ...(post === undefined ? {} : { "Content-Type": "application/json" }) },
      body: post,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(post === undefined ? 15_000 : 60_000),
    });
    return Response.json(await upstream.json(), { status: upstream.status, headers: NO_STORE });
  } catch {
    return portalError(502, "API_UNAVAILABLE", "API에 연결하지 못했습니다. API 서버(pnpm dev:api)가 켜져 있는지 확인해 주세요.");
  }
}

export const callPortal = (segments: string[], search: URLSearchParams, account: string) => callApi("portal", segments, search, account);

/** A write coming from another site is refused: the account cookie must not be usable from elsewhere. */
export function crossSite(request: Request): Response | null {
  return request.headers.get("sec-fetch-site") === "cross-site" ? portalError(403, "FORBIDDEN", "같은 화면에서 실행해 주세요.") : null;
}

/** Reads a JSON request body as text with a size limit, for forwarding. */
export async function readBody(request: Request, limit: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
