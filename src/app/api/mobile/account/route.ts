import { authenticateMobileBearer, mobileJson, mobileOptions } from "@/lib/mobile-auth";
import { changeOwnPassword, updateOwnProfile } from "@/lib/account-service";

export function OPTIONS() {
  return mobileOptions();
}

export async function PATCH(req: Request) {
  const auth = await authenticateMobileBearer(req);
  if (auth instanceof Response) return auth;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return mobileJson({ error: "طلب غير صالح" }, 400);
  }

  const res = await updateOwnProfile({ userId: auth.id, branchId: auth.branchId, role: auth.role }, body);
  if (!res.ok) return mobileJson({ error: res.error }, res.status);
  return mobileJson(res);
}

export async function POST(req: Request) {
  const auth = await authenticateMobileBearer(req);
  if (auth instanceof Response) return auth;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return mobileJson({ error: "طلب غير صالح" }, 400);
  }

  const res = await changeOwnPassword({ userId: auth.id, branchId: auth.branchId }, body);
  if (!res.ok) return mobileJson({ error: res.error }, res.status);
  return mobileJson({ ok: true });
}
