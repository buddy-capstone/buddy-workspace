import "server-only";

export async function callBackend(path: "/health" | "/work-profiles/preview", body?: unknown) {
  const configured = process.env.API_INTERNAL_BASE_URL;
  const base = configured ?? (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8000" : undefined);
  if (!base) return Response.json({ error: "API 연결 주소가 설정되지 않았습니다." }, { status: 503 });
  try {
    const url = new URL(base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid upstream");
    const upstream = await fetch(new URL(path, url), {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!upstream.ok) {
      const status = upstream.status === 422 ? 422 : 502;
      return Response.json({ error: status === 422 ? "허용된 업무와 서류 종류를 선택해주세요." : "API 응답을 확인하지 못했습니다." }, { status });
    }
    return Response.json(await upstream.json(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "API에 연결하지 못했습니다. API 서버 실행 상태를 확인해주세요." }, { status: 502 });
  }
}
