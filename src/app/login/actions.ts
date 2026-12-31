"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { loginGuard } from "@/lib/login-guard";
import { DUMMY_HASH, verifyPassword } from "@/lib/password";
import { createSession, destroySession, getOrCreateDeviceId, getSessionUser } from "@/lib/session";

const schema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(50),
  password: z.string().min(1).max(200),
});

export type LoginState = { error?: string } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({ username: formData.get("username"), password: formData.get("password") });
  if (!parsed.success) return { error: "أدخل اسم المستخدم وكلمة المرور" };
  const { username, password } = parsed.data;

  // Brute-force guard: per username and network, so a stranger cannot lock the owner out.
  const guard = await loginGuard();
  if (await guard.isBlocked(username)) return { error: "محاولات كثيرة. حاول بعد 15 دقيقة" };

  const user = await db.user.findUnique({ where: { username }, include: { branch: { select: { isActive: true } } } });
  const passwordOk = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, password);
  if (!user || !user.active || user.deleted || !passwordOk) {
    await guard.recordFailure(username, user ? { id: user.id, branchId: user.branchId } : null);
    return { error: "اسم المستخدم أو كلمة المرور غير صحيحة" };
  }

  if (user.role !== "SUPER_ADMIN" && !user.branch.isActive) {
    return { error: "هذا الحساب موقوف. تواصل مع الإدارة لإعادة تفعيله." };
  }

  const deviceId = await getOrCreateDeviceId();
  if (user.role !== "SUPER_ADMIN") {
    const now = new Date();
    const activeSessions = await db.session.findMany({
      where: { userId: user.id, expiresAt: { gte: now } },
      select: { id: true, deviceId: true },
    });
    const otherDevices = new Set(
      activeSessions
        .filter((s) => s.deviceId !== deviceId)
        .map((s) => s.deviceId ?? s.id),
    );
    if (otherDevices.size >= user.maxDevices) {
      return {
        error: `تم الوصول للحد الأقصى للأجهزة المسموح بها لهذا الحساب (${user.maxDevices}). تواصل مع المدير أو سجّل الخروج من جهاز آخر.`,
      };
    }
  }

  await createSession(user.id, deviceId);
  await db.activityLog.create({
    data: { branchId: user.branchId, userId: user.id, action: "LOGIN", entity: "auth", entityId: username },
  });
  redirect(
    user.role === "SUPER_ADMIN"
      ? "/admin/users"
      : user.role === "FIELD_MARKETER"
        ? "/marketer"
        : "/",
  );
}

export async function logout() {
  const user = await getSessionUser();
  await destroySession();
  if (user) {
    await db.activityLog.create({ data: { branchId: user.branchId, userId: user.id, action: "LOGOUT", entity: "auth", entityId: user.username } });
  }
  redirect("/login");
}
