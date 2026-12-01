import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { callApi, crossSite, PORTAL_COOKIE, portalAccount, readBody } from "@/lib/backend";

export const dynamic = "force-dynamic";

/** Link layer reads (R1-R7): what BUDDY takes from the mock portal. */
export async function GET(request: NextRequest, context: RouteContext<"/api/backend/link/[...path]">) {
  const { path } = await context.params;
  return callApi("link", path, request.nextUrl.searchParams, portalAccount((await cookies()).get(PORTAL_COOKIE)?.value));
}

/** Link layer upload drafts (W1): BUDDY puts a roster in the portal's inbox. The key keeps a repeated send from making a second draft. */
export async function POST(request: NextRequest, context: RouteContext<"/api/backend/link/[...path]">) {
  const { path } = await context.params;
  const refused = crossSite(request);
  if (refused) return refused;
  const key = request.headers.get("idempotency-key") ?? "";
  const body = await readBody(request, 2 * 1024 * 1024);
  if (body === null) return Response.json({ error: { code: "TOO_LARGE", message: "명단이 너무 큽니다.", details: null, request_id: "" } }, { status: 413 });
  return callApi("link", path, request.nextUrl.searchParams, portalAccount((await cookies()).get(PORTAL_COOKIE)?.value), body,
    /^[A-Za-z0-9-]{8,64}$/.test(key) ? { "Idempotency-Key": key } : {});
}
