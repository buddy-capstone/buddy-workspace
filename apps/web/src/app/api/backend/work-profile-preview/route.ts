import { callBackend } from "@/lib/backend";

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > 4096) {
    return Response.json({ error: "요청이 너무 큽니다." }, { status: 413 });
  }
  const raw = await request.text();
  if (raw.length > 4096) return Response.json({ error: "요청이 너무 큽니다." }, { status: 413 });
  try {
    return callBackend("/work-profiles/preview", JSON.parse(raw));
  } catch {
    return Response.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }
}
