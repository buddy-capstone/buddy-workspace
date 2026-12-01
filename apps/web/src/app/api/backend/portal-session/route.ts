import { cookies } from "next/headers";
import { callPortal, PORTAL_COOKIE, portalAccount } from "@/lib/backend";

export const dynamic = "force-dynamic";

/** Picks a mock-portal account. No password: the accounts are made up and this is not authentication. */
export async function POST(request: Request) {
  let account = "";
  try {
    const body: unknown = await request.json();
    account = portalAccount(typeof body === "object" && body !== null ? String((body as { account?: unknown }).account ?? "") : "");
  } catch { /* handled below */ }
  if (!account) return Response.json({ error: { code: "INVALID_REQUEST", message: "계정을 선택해 주세요.", details: null, request_id: "" } }, { status: 400 });
  // Only remember an account the API knows.
  const checked = await callPortal(["me"], new URLSearchParams(), account);
  if (checked.ok) {
    (await cookies()).set(PORTAL_COOKIE, account, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 8 });
  }
  return checked;
}

export async function DELETE() {
  (await cookies()).delete(PORTAL_COOKIE);
  return Response.json({ ok: true });
}
