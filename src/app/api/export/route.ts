import { apiAuthorize } from "@/lib/auth";
import { exportResponse } from "@/lib/exports";

// Admin only (permission reports:export). A waiter gets 403, a signed-out visitor 401.
export async function GET(req: Request) {
  const user = await apiAuthorize("reports:export");
  if (user instanceof Response) return user;
  return exportResponse(user.branchId, new URL(req.url).searchParams);
}
