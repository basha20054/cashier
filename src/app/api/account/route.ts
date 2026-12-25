import { getSessionUser } from "@/lib/session";
import { changeOwnPassword, updateOwnProfile } from "@/lib/account-service";

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "يرجى تسجيل الدخول" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "طلب غير صالح" }, { status: 400 });
  }

  const res = await updateOwnProfile({ userId: user.id, branchId: user.branchId, role: user.role }, body);
  if (!res.ok) return Response.json({ error: res.error }, { status: res.status });
  return Response.json(res);
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "يرجى تسجيل الدخول" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "طلب غير صالح" }, { status: 400 });
  }

  const res = await changeOwnPassword({ userId: user.id, branchId: user.branchId }, body);
  if (!res.ok) return Response.json({ error: res.error }, { status: res.status });
  return Response.json({ ok: true });
}
