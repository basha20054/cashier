import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import type { Role } from "@/lib/permissions";

const profileSchema = z.object({
  name: z.string().trim().min(2, "الاسم الكامل يجب أن يكون حرفين فأكثر").max(60),
  phone: z.string().trim().max(30).optional().nullable(),
  shopName: z.string().trim().min(2, "اسم المحل يجب أن يكون حرفين فأكثر").max(60).optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, "أدخل كلمة المرور الحالية"),
  newPassword: z.string().min(8, "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل").max(200),
  confirmPassword: z.string().min(1, "أكد كلمة المرور الجديدة"),
});

export async function updateOwnProfile(
  auth: { userId: string; branchId: string; role: Role },
  body: unknown,
) {
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false as const, status: 400, error: parsed.error.issues[0]?.message ?? "بيانات غير صالحة" };
  }

  const { name, phone, shopName } = parsed.data;
  const cleanPhone = phone?.trim() || null;

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: auth.userId },
      data: { name, phone: cleanPhone },
    });
    if (shopName && (auth.role === "ADMIN" || auth.role === "SUPER_ADMIN")) {
      await tx.branch.update({
        where: { id: auth.branchId },
        data: { name: shopName },
      });
    }
    await tx.activityLog.create({
      data: {
        branchId: auth.branchId,
        userId: auth.userId,
        action: "ACCOUNT_PROFILE_UPDATED",
        entity: "User",
        entityId: auth.userId,
      },
    });
  });

  const updated = await db.user.findUnique({
    where: { id: auth.userId },
    select: {
      name: true,
      phone: true,
      branch: { select: { name: true } },
    },
  });

  return {
    ok: true as const,
    name: updated?.name ?? name,
    phone: updated?.phone ?? cleanPhone,
    shopName: updated?.branch.name ?? shopName ?? "",
  };
}

export async function changeOwnPassword(
  auth: { userId: string; branchId: string },
  body: unknown,
) {
  const parsed = passwordSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false as const, status: 400, error: parsed.error.issues[0]?.message ?? "تحقق من الحقول" };
  }

  const { currentPassword, newPassword, confirmPassword } = parsed.data;
  if (newPassword !== confirmPassword) {
    return { ok: false as const, status: 400, error: "كلمة المرور الجديدة وتأكيدها غير متطابقتين" };
  }

  const user = await db.user.findUnique({
    where: { id: auth.userId },
    select: { passwordHash: true, active: true, deleted: true },
  });
  if (!user || !user.active || user.deleted) {
    return { ok: false as const, status: 401, error: "الحساب غير متاح" };
  }

  const valid = await verifyPassword(user.passwordHash, currentPassword);
  if (!valid) {
    return { ok: false as const, status: 400, error: "كلمة المرور الحالية غير صحيحة" };
  }

  const nextHash = await hashPassword(newPassword);
  await db.$transaction([
    db.user.update({ where: { id: auth.userId }, data: { passwordHash: nextHash } }),
    db.activityLog.create({
      data: {
        branchId: auth.branchId,
        userId: auth.userId,
        action: "OWN_PASSWORD_CHANGED",
        entity: "User",
        entityId: auth.userId,
      },
    }),
  ]);

  return { ok: true as const };
}
