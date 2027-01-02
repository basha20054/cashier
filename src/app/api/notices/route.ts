import { getSessionUser } from "@/lib/session";
import { listNoticesForBranch } from "@/lib/notices";

/** The platform owner's messages for the signed-in shop (the bell on the website). */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (user.role === "FIELD_MARKETER" || user.role === "SUPER_ADMIN") return Response.json({ notices: [] });
  const notices = await listNoticesForBranch(user.branchId);
  return Response.json({ notices }, { headers: { "Cache-Control": "private, no-store" } });
}
