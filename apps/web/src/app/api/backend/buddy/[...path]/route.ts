import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { callApi, PORTAL_COOKIE, portalAccount, readBody } from "@/lib/backend";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
// Spreadsheets travel inside the JSON body as base64.
const BODY_LIMIT = 24 * 1024 * 1024;

export async function GET(request: NextRequest, context: RouteContext<"/api/backend/buddy/[...path]">) {
  const { path } = await context.params;
  return callApi("buddy", path, request.nextUrl.searchParams, portalAccount((await cookies()).get(PORTAL_COOKIE)?.value));
}

export async function POST(request: NextRequest, context: RouteContext<"/api/backend/buddy/[...path]">) {
  const { path } = await context.params;
  if (request.headers.get("sec-fetch-site") === "cross-site") return Response.json({ error: { code: "FORBIDDEN", message: "같은 화면에서 실행해 주세요.", details: null, request_id: "" } }, { status: 403 });
  const body = await readBody(request, BODY_LIMIT);
  if (body === null) return Response.json({ error: { code: "TOO_LARGE", message: "파일이 너무 큽니다.", details: null, request_id: "" } }, { status: 413 });
  return callApi("buddy", path, request.nextUrl.searchParams, portalAccount((await cookies()).get(PORTAL_COOKIE)?.value), body);
}
