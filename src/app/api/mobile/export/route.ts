import { exportResponse } from "@/lib/exports";
import { authenticateMobileBearer, MOBILE_CORS_HEADERS, mobileJson, mobileOptions } from "@/lib/mobile-auth";

export function OPTIONS() {
  return mobileOptions();
}

// The same Excel file as the website, for the signed-in app
export async function GET(req: Request) {
  const auth = await authenticateMobileBearer(req);
  if (auth instanceof Response) return auth;
  if (auth.role === "WAITER") return mobileJson({ error: "التقارير للمدير فقط" }, 403);
  return exportResponse(auth.branchId, new URL(req.url).searchParams, MOBILE_CORS_HEADERS);
}
