import { apiAuthorize } from "@/lib/auth";

// Admin-only test endpoint: a waiter gets 403, a signed-out visitor gets 401.
export async function GET() {
  const result = await apiAuthorize("users:manage");
  if (result instanceof Response) return result;
  return Response.json({ ok: true, role: result.role });
}
