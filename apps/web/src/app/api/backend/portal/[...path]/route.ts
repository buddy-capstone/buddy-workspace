import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { callApi, callPortal, crossSite, PORTAL_COOKIE, portalAccount, readBody } from "@/lib/backend";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: RouteContext<"/api/backend/portal/[...path]">) {
  const { path } = await context.params;
  const account = portalAccount((await cookies()).get(PORTAL_COOKIE)?.value);
  return callPortal(path, request.nextUrl.searchParams, account);
}

/** Buttons a person presses inside the mock portal (import, save, register, add an account). */
export async function POST(request: NextRequest, context: RouteContext<"/api/backend/portal/[...path]">) {
  const { path } = await context.params;
  const refused = crossSite(request);
  if (refused) return refused;
  const body = await readBody(request, 64 * 1024);
  return callApi("portal", path, request.nextUrl.searchParams, portalAccount((await cookies()).get(PORTAL_COOKIE)?.value), body || "{}");
}
